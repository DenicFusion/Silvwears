import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from './app.js';
export { registerWebPushLoader } from './mail/pushService.js';

let cachedApp: ((req: IncomingMessage, res: ServerResponse) => unknown) | null =
  null;

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp(req, res);
}
