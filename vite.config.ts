import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({mode}) => {
  const hmrDisabled =
    process.env.DISABLE_HMR !== 'false' &&
    (process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.CONTROL_PLANE_PORT) ||
      Boolean(process.env.K_SERVICE));

  return {
    plugins: [
      react(),
      tailwindcss(),
      // When HMR/WebSockets are disabled in AI Studio / Cloud Run preview mode,
      // Vite 8 still injects /@vite/client which attempts a WebSocket connection
      // (and throws on close or undefined ws.send). Keep updateStyle/removeStyle
      // intact while neutering the dead WebSocket connect/send calls.
      ...(mode === 'development' && hmrDisabled
        ? [
            {
              name: 'disable-hmr-client-ws',
              apply: 'serve' as const,
              enforce: 'post' as const,
              transform(code: string, id: string) {
                if (!id.includes('vite/dist/client/client.mjs')) {
                  return null;
                }
                const next = code
                  .replace(
                    'else throw new SendBeforeConnectError("send was called before connect");',
                    'else return;',
                  )
                  .replace(
                    'ws.send(JSON.stringify(data));',
                    'if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(data));',
                  )
                  .replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* WebSocket disabled when HMR is off */',
                  );
                return next === code ? null : {code: next, map: null};
              },
            },
          ]
        : []),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'AMR Nexus: National AMR Surveillance',
          short_name: 'AMR Nexus',
          description: 'Kenya One Health Antimicrobial Resistance surveillance, CLSI antibiograms, and MDR decision support.',
          theme_color: '#070d18',
          background_color: '#070d18',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/health$/, /^\/ready$/, /^\/images\//, /^\/assets\//, /^\/docs\//, /\.pdf$/i],
          runtimeCaching: [
            {
              urlPattern: /^\/api\/(analytics|guidance|ml)\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'amr-api-reference-cache',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: mode === 'development' && !hmrDisabled,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify. File watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      proxy: {
        '/api': {
          target: process.env.VITE_BACKEND_URL || process.env.AMR_BACKEND_URL || 'http://127.0.0.1:8001',
          changeOrigin: true,
        },
        '/health': {
          target: process.env.VITE_BACKEND_URL || process.env.AMR_BACKEND_URL || 'http://127.0.0.1:8001',
          changeOrigin: true,
        },
        '/ready': {
          target: process.env.VITE_BACKEND_URL || process.env.AMR_BACKEND_URL || 'http://127.0.0.1:8001',
          changeOrigin: true,
        },
      },
    },
  };
});
