import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pwaManifest = {
  id: '/',
  name: 'سجل المدرس الإلكتروني',
  short_name: 'سجل المدرس',
  description: 'سجل إلكتروني متكامل للمدرس لإدارة درجات الطلاب وحساب المعدلات تلقائياً وتصدير السجل بتنسيق PDF دون الحاجة لإنترنت',
  theme_color: '#1e3a8a',
  background_color: '#0f172a',
  display: 'standalone' as const,
  orientation: 'any' as const,
  dir: 'rtl' as const,
  lang: 'ar',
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
};

const NO_WS_VITE_CLIENT = `
class ErrorOverlay extends HTMLElement {
  constructor() { super(); }
  close() { this.parentNode?.removeChild(this); }
}
if (typeof globalThis !== 'undefined' && globalThis.customElements && !globalThis.customElements.get('vite-error-overlay')) {
  globalThis.customElements.define('vite-error-overlay', ErrorOverlay);
}
const sheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    const id = el.getAttribute('data-vite-dev-id');
    if (id) sheetsMap.set(id, el);
  });
}
const cspNonce = typeof document !== 'undefined' ? document.querySelector('meta[property=csp-nonce]')?.nonce : undefined;
let lastInsertedStyle;
function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (cspNonce) style.setAttribute('nonce', cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`;

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'ai-studio-stable-dev-server',
        apply: 'serve' as const,
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (urlPath === '/manifest.webmanifest') {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
              res.end(JSON.stringify(pwaManifest));
              return;
            }
            if (
              urlPath === '/@vite/client' &&
              (process.env.DISABLE_HMR === 'true' || server.config.server.hmr === false)
            ) {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.end(NO_WS_VITE_CLIENT);
              return;
            }
            next();
          });
        },
      },
      {
        name: 'disable-dev-pwa-entry-point',
        enforce: 'pre' as const,
        resolveId(id: string) {
          if (id.includes('pwa-entry-point-loaded')) {
            return '\0empty-dev-pwa-entry-point';
          }
        },
        load(id: string) {
          if (id === '\0empty-dev-pwa-entry-point') {
            return 'export default function registerDevSW() {};';
          }
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.png',
          'apple-touch-icon.png',
          'icon.svg',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'fonts/cairo-arabic.woff2',
          'fonts/scheherazade-new-arabic-400.woff2',
          'fonts/scheherazade-new-latin-400.woff2',
          'fonts/scheherazade-new-arabic-700.woff2',
          'fonts/scheherazade-new-latin-700.woff2',
          'fonts/lateef-arabic-700.woff2',
          'fonts/lateef-latin-700.woff2',
        ],
        manifest: pwaManifest,
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
