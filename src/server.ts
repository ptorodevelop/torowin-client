import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
// No anunciar la tecnología del servidor en las respuestas.
app.disable('x-powered-by');

/**
 * Content-Security-Policy en modo de solo aviso: no bloquea nada, solo informa
 * en la consola del navegador lo que la política bloquearía. Cuando no aparezcan
 * avisos, se cambia el nombre del encabezado a Content-Security-Policy.
 */
const API = 'https://api.sobrefortunadigital.com';
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-hashes' 'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc=' https://checkout.wompi.co",
  "style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://fonts.googleapis.com",
  "font-src 'self' data: https://cdnjs.cloudflare.com https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${API}`,
  `connect-src 'self' ${API} wss://api.sobrefortunadigital.com`,
  'frame-src https://checkout.wompi.co https://*.wompi.co',
  "form-action 'self' https://checkout.wompi.co",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy-Report-Only', CSP);
  next();
});

/** security.txt (RFC 9116): a quién reportar fallas de seguridad. */
app.use('/.well-known', express.static(join(browserDistFolder, '.well-known'), { maxAge: '1d' }));
// nginx, en el mismo servidor, envía la IP del visitante y el protocolo. Sin
// confiar en ellos, Angular no arma la página en el servidor (pasa a CSR).
// X-Forwarded-Host no se incluye: el host lo valida security.allowedHosts.
const angularApp = new AngularNodeAppEngine({
  trustProxyHeaders: ['x-forwarded-for', 'x-forwarded-proto'],
});

/**
 * Example Express Rest API endpoints can be defined here.
 * Uncomment and define endpoints as necessary.
 *
 * Example:
 * ```ts
 * app.get('/api/{*splat}', (req, res) => {
 *   // Handle API request
 * });
 * ```
 */

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
