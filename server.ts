import 'dotenv/config';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';

const PORT = Number(process.env.PORT || 3000);
const PY_HOST = process.env.AMR_BACKEND_HOST || '127.0.0.1';
const PY_PORT = process.env.AMR_BACKEND_PORT || '8001';
const PY_BASE_URL = `http://${PY_HOST}:${PY_PORT}`;
const IS_PROD = process.env.NODE_ENV === 'production';

let pythonProc: ChildProcess | null = null;
let isShuttingDown = false;

function startPythonBackend(): ChildProcess {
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

  child.on('exit', (code, signal) => {
    if (!isShuttingDown) {
      console.error(`Python backend exited unexpectedly (code=${code}, signal=${signal})`);
    }
  });

  return child;
}

async function waitForPythonReady(timeoutMs = 15000): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const res = await fetch(`${PY_BASE_URL}/health`, {
        headers: { Accept: 'application/json' },
      });
      if (res.ok) {
        const body = (await res.json()) as { status?: string; service?: string };
        if (body?.status === 'ok' && body?.service === 'amr-nexus-python-api') {
          return;
        }
      }
    } catch {
      // Wait and retry
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Python backend did not become ready on ${PY_BASE_URL} within ${timeoutMs}ms`);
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

async function proxyToPython(req: Request, res: Response, _next: NextFunction): Promise<void> {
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

async function bootstrap(): Promise<void> {
  pythonProc = startPythonBackend();
  await waitForPythonReady();

  const app = express();
  app.disable('x-powered-by');

  app.all('/health', (req, res, next) => void proxyToPython(req, res, next));
  app.all('/ready', (req, res, next) => void proxyToPython(req, res, next));
  app.use('/api', (req, res, next) => void proxyToPython(req, res, next));

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.use((_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`AMR Nexus gateway listening on http://0.0.0.0:${PORT} -> Python API ${PY_BASE_URL}`);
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
