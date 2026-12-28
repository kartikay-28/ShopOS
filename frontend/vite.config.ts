/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Writes dist/_headers at build time, because the API origin differs per deployment. */
function cloudflareHeaders(apiOrigin: string): Plugin {
  return {
    name: 'shopos-cloudflare-headers',
    apply: 'build',
    generateBundle() {
      const csp = [
        "default-src 'self'",
        "script-src 'self' 'wasm-unsafe-eval'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://res.cloudinary.com",
        "media-src 'self' blob:",
        "font-src 'self'",
        `connect-src 'self' ${apiOrigin} https://api.cloudinary.com`,
        "worker-src 'self'",
        "manifest-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; ');

      const source = `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=()
  Cross-Origin-Opener-Policy: same-origin

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/bill/*
  X-Robots-Tag: noindex, nofollow
  ! Referrer-Policy
  Referrer-Policy: no-referrer
`;
      this.emitFile({ type: 'asset', fileName: '_headers', source });
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiBase = env.VITE_API_BASE_URL;
  if (command === 'build' && !apiBase) throw new Error('VITE_API_BASE_URL is required for a build');

  return {
    plugins: [react(), tailwindcss(), ...(apiBase ? [cloudflareHeaders(new URL(apiBase).origin)] : [])],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { port: 5173, strictPort: true },
    optimizeDeps: { exclude: ['@jsquash/webp'] },
    build: {
      target: ['chrome120', 'edge120', 'firefox120', 'safari16'],
      sourcemap: false,
      assetsInlineLimit: (filePath) => (filePath.endsWith('.woff2') ? false : undefined),
    },
    test: { environment: 'jsdom' },
  };
});
