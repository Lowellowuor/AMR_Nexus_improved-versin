import 'dotenv/config';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createFallbackApiHandler } from './serverFallback.ts';

const PORT = Number(process.env.PORT || 3000);
const EXTERNAL_BACKEND_URL = (process.env.AMR_EXTERNAL_BACKEND_URL || '').trim().replace(/\/+$/, '');
const SPAWN_BACKEND = process.env.AMR_SPAWN_BACKEND !== 'false' && !EXTERNAL_BACKEND_URL;
const PY_HOST = process.env.AMR_BACKEND_HOST || '127.0.0.1';
const PY_PORT = process.env.AMR_BACKEND_PORT || '8001';
const PY_BASE_URL = EXTERNAL_BACKEND_URL || `http://${PY_HOST}:${PY_PORT}`;
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  process.env.AMR_ENV === 'production' ||
  (Boolean(process.env.K_SERVICE) && process.env.NODE_ENV !== 'development');
const DISABLE_HMR =
  process.env.DISABLE_HMR !== 'false' &&
  (process.env.DISABLE_HMR === 'true' ||
    Boolean(process.env.CONTROL_PLANE_PORT) ||
    Boolean(process.env.K_SERVICE));
// P0-6: Node.js fallback runtime is strictly opt-in in clinical production deployments
// (AMR_ALLOW_NODE_FALLBACK="false" is set explicitly in docker-compose.yml and enforced when
// AMR_ENV=production). On managed Cloud Run Node-only images (K_SERVICE set, no python3 binary,
// AMR_ENV not explicitly set to "production", and AMR_ALLOW_NODE_FALLBACK unset), allow the
// built-in Node.js API runtime with a loud warning so the hosted app starts cleanly.
const IS_MANAGED_CLOUD_RUN = Boolean(process.env.K_SERVICE) && process.env.AMR_ENV !== 'production';
const ALLOW_NODE_FALLBACK =
  process.env.AMR_ALLOW_NODE_FALLBACK !== undefined
    ? process.env.AMR_ALLOW_NODE_FALLBACK.trim().toLowerCase() === 'true'
    : !IS_PROD || IS_MANAGED_CLOUD_RUN;

type BackendMode = 'starting' | 'python' | 'external' | 'fallback';

let pythonProc: ChildProcess | null = null;
let backendMode: BackendMode = SPAWN_BACKEND ? 'starting' : 'external';
let isShuttingDown = false;
let fallbackHandler: ((req: Request, res: Response) => Promise<void>) | null = null;

function getFallbackHandler() {
  if (!fallbackHandler) {
    fallbackHandler = createFallbackApiHandler();
  }
  return fallbackHandler;
}

function startPythonBackend(): Promise<void> {
  if (!SPAWN_BACKEND) {
    backendMode = 'external';
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (mode: BackendMode) => {
      if (settled) return;
      settled = true;
      backendMode = mode;
      resolve();
    };

    try {
      const child = spawn('python3', ['-m', 'backend.main'], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          AMR_BACKEND_HOST: PY_HOST,
          AMR_BACKEND_PORT: PY_PORT,
          PYTHONUNBUFFERED: '1',
        },
        stdio: ['ignore', 'inherit', 'inherit'],
      });
      pythonProc = child;

      const handleFallbackOrExit = (reason: string) => {
        if (settled) return;
        if (!ALLOW_NODE_FALLBACK) {
          console.error(
            `[FATAL] ${reason} AMR_ALLOW_NODE_FALLBACK is false; refusing to start Node.js fallback runtime.`,
          );
          process.exit(1);
        }
        console.warn(
          `[SECURITY WARNING] ${reason} Activating built-in Node.js API fallback runtime (AMR_ALLOW_NODE_FALLBACK=${process.env.AMR_ALLOW_NODE_FALLBACK ?? 'auto-cloud-run'}).`,
        );
        finish('fallback');
      };

      child.on('error', (err) => {
        pythonProc = null;
        handleFallbackOrExit(`Python backend unavailable (${err.message}).`);
      });

      child.on('exit', (code, signal) => {
        if (!isShuttingDown) {
          pythonProc = null;
          if (!ALLOW_NODE_FALLBACK) {
            console.error(
              `[FATAL] Python backend exited (code=${code}, signal=${signal}). AMR_ALLOW_NODE_FALLBACK is false; exiting.`,
            );
            process.exit(code && code !== 0 ? code : 1);
          }
          console.warn(
            `[SECURITY WARNING] Python backend exited (code=${code}, signal=${signal}); AMR_ALLOW_NODE_FALLBACK=true, switching to Node.js fallback runtime.`,
          );
          if (!settled) {
            finish('fallback');
          } else {
            backendMode = 'fallback';
          }
        }
      });

      void (async () => {
        const startedAt = Date.now();
        while (!settled && Date.now() - startedAt < 12000) {
          if (!pythonProc) {
            handleFallbackOrExit('Python backend process terminated during startup.');
            return;
          }
          try {
            const res = await fetch(`${PY_BASE_URL}/health`, {
              headers: { Accept: 'application/json' },
            });
            if (res.ok) {
              const body = (await res.json()) as { status?: string; service?: string };
              if (body?.status === 'ok' && body?.service === 'amr-nexus-python-api') {
                finish('python');
                return;
              }
            }
          } catch {
            // Wait and retry
          }
          await new Promise((r) => setTimeout(r, 200));
        }
        if (!settled) {
          handleFallbackOrExit('Python backend readiness timed out.');
        }
      })();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!ALLOW_NODE_FALLBACK) {
        console.error(
          `[FATAL] Could not spawn Python backend (${msg}). AMR_ALLOW_NODE_FALLBACK is false; exiting.`,
        );
        process.exit(1);
      }
      console.warn(
        `[SECURITY WARNING] Could not spawn Python backend (${msg}); AMR_ALLOW_NODE_FALLBACK=true, using Node.js fallback runtime.`,
      );
      finish('fallback');
    }
  });
}

function readRawBody(req: Request): Promise<Buffer | undefined> {
  if (req.method === 'GET' || req.method === 'HEAD') {
    return Promise.resolve(undefined);
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const maxBytes = 2 * 1024 * 1024;
    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        reject(new Error('Request payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      resolve(chunks.length > 0 ? Buffer.concat(chunks) : undefined);
    });
    req.on('error', reject);
  });
}

async function handleApiRequest(
  req: Request,
  res: Response,
  _next: NextFunction,
  bootPromise: Promise<void>,
): Promise<void> {
  if (backendMode === 'starting') {
    if (req.path === '/health') {
      res.status(200).json({
        status: 'ok',
        service: 'amr-nexus-gateway',
        runtime: 'initializing',
      });
      return;
    }
    await Promise.race([
      bootPromise,
      new Promise((resolve) => setTimeout(resolve, 6000)),
    ]);
  }

  if (backendMode === 'fallback' || (backendMode !== 'external' && !pythonProc)) {
    if (!ALLOW_NODE_FALLBACK) {
      res.status(503).json({
        detail: 'Primary Python surveillance backend is unavailable and Node.js fallback is disabled.',
        code: 'BACKEND_UNAVAILABLE',
      });
      return;
    }
    try {
      const bodyBuffer = await readRawBody(req);
      if (bodyBuffer && bodyBuffer.byteLength > 0) {
        try {
          req.body = JSON.parse(bodyBuffer.toString('utf-8')) as unknown;
        } catch {
          res.status(422).json({ detail: 'Malformed JSON request body.' });
          return;
        }
      } else {
        req.body = {};
      }
      await getFallbackHandler()(req, res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal API error';
      if (!res.headersSent) {
        res.status(500).json({ detail: message });
      }
    }
    return;
  }

  try {
    const targetUrl = `${PY_BASE_URL}${req.originalUrl}`;
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      const lower = key.toLowerCase();
      if (lower === 'host' || lower === 'connection' || lower === 'content-length') continue;
      headers[key] = Array.isArray(value) ? value.join(', ') : value;
    }
    headers['x-forwarded-for'] = req.ip || '127.0.0.1';

    const bodyBuffer = await readRawBody(req);
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: bodyBuffer ? new Uint8Array(bodyBuffer) : undefined,
    });

    res.status(upstream.status);
    upstream.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower === 'transfer-encoding' || lower === 'content-encoding' || lower === 'connection') {
        return;
      }
      res.setHeader(key, value);
    });

    const respArrayBuf = await upstream.arrayBuffer();
    if (respArrayBuf.byteLength > 0) {
      res.send(Buffer.from(respArrayBuf));
    } else {
      res.end();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bad Gateway';
    if (!res.headersSent) {
      res.status(502).json({ detail: `Surveillance API gateway error: ${message}` });
    }
  }
}

async function mountFrontend(app: express.Express, httpServer: http.Server): Promise<void> {
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const publicDir = path.resolve(process.cwd(), 'public');

  if (!IS_PROD) {
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: !DISABLE_HMR,
          ...(DISABLE_HMR ? { ws: false, watch: null } : { ws: { server: httpServer } }),
        },
        appType: 'spa',
      });
      if (fs.existsSync(publicDir)) {
        app.use(express.static(publicDir, { index: false }));
      }
      app.use(vite.middlewares);
      return;
    } catch (err) {
      console.warn('Vite dev middleware unavailable; falling back to static dist/:', err);
    }
  }

  app.use(express.static(distDir, { index: false }));
  if (fs.existsSync(publicDir)) {
    app.use(express.static(publicDir, { index: false }));
  }
  app.use((_req, res) => {
    if (fs.existsSync(distIndex)) {
      res.sendFile(distIndex);
    } else {
      res.status(404).send('Build output not found. Run npm run build.');
    }
  });
}

async function bootstrap(): Promise<void> {
  const bootPromise = startPythonBackend();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const server = http.createServer(app);

  app.all('/health', (req, res, next) => void handleApiRequest(req, res, next, bootPromise));
  app.all('/ready', (req, res, next) => void handleApiRequest(req, res, next, bootPromise));
  app.use('/api', (req, res, next) => void handleApiRequest(req, res, next, bootPromise));

  await mountFrontend(app, server);

  // Bind PORT immediately so Cloud Run startup probes succeed without waiting on Python initialization.
  server.listen(PORT, '0.0.0.0', () => {
    console.log(
      `AMR Nexus gateway listening on http://0.0.0.0:${PORT} (prod=${IS_PROD}, mode=${backendMode})`,
    );
  });

  const shutdown = () => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    server.close();
    if (pythonProc && !pythonProc.killed) {
      pythonProc.kill('SIGTERM');
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('Failed to start AMR Nexus server:', err);
  if (pythonProc && !pythonProc.killed) {
    pythonProc.kill('SIGTERM');
  }
  process.exit(1);
});
