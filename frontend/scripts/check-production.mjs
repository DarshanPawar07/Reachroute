import { normalizeApiBase } from '../src/lib/apiBase.js';
import { loadEnv } from 'vite';
import { siteOrigin } from './prerender-lib.mjs';

const env = { ...loadEnv('production', process.cwd(), 'VITE_'), ...process.env };
for (const [key, value] of Object.entries({ VITE_API_URL: normalizeApiBase(env.VITE_API_URL), VITE_SITE_URL: siteOrigin(env).origin })) {
  let url;
  try { url = new URL(value); } catch {}
  if (!url || url.protocol !== 'https:' || /(^|\.)(localhost|example\.com)$|^127\.|^\[::1\]$/.test(url.hostname)
      || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Set ' + key + ' to a deployed HTTPS origin before building. Use npm run build:local for local previews.');
  }
}
