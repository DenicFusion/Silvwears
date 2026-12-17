import { createRequire } from 'module';

const require = createRequire(import.meta.url);

let cachedHandler = null;
let loadError = null;

try {
  const mod = require('./_app.cjs');
  cachedHandler = mod && typeof mod.default === 'function' ? mod.default : mod;
  if (mod && typeof mod.registerWebPushLoader === 'function') {
    mod.registerWebPushLoader(() => import('web-push'));
  }
} catch (err) {
  loadError = err;
}

export default function handler(req, res) {
  if (loadError || typeof cachedHandler !== 'function') {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        error: loadError
          ? loadError.message
          : 'Silv Wears API failed to initialize.',
        code: 'API_BOOT_ERROR',
      })
    );
    return;
  }
  return cachedHandler(req, res);
}
