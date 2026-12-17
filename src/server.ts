import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { environment } from './environments/environment';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
// No anunciar la tecnología del servidor en las respuestas.
app.disable('x-powered-by');

/**
 * Content-Security-Policy: el navegador solo ejecuta nuestros scripts.
 * Los scripts en línea que arma Angular (repetir clics mientras carga la página) llevan un
 * nonce aleatorio por respuesta; el hash permite el onload="this.media='all'" de los estilos.
 * En producción (node server.mjs) bloquea; con ng serve solo avisa, para no romper el desarrollo.
 */
const ENFORCE = isMainModule(import.meta.url) || !!process.env['pm_id'];
/** Orígenes del API y del tiempo real según el entorno del build (prod o tu máquina). */
const originOf = (url: string | undefined) => { try { return url ? new URL(url).origin : ''; } catch { return ''; } };
const API = originOf(environment.apiUrl) || 'https://api.sobrefortunadigital.com';
const WS_HOST = environment.reverb?.wsHost
  ? `${environment.reverb.forceTLS ? 'wss' : 'ws'}://${environment.reverb.wsHost}:${environment.reverb.forceTLS ? environment.reverb.wssPort : environment.reverb.wsPort}`
  : 'wss://api.sobrefortunadigital.com';
const CONNECT = [...new Set([API, WS_HOST, WS_HOST.replace(/:(443|80)$/, ''), originOf(environment.wsUrl)].filter(Boolean))].join(' ');
const cspFor = (nonce: string) => [
  "default-src 'self'",
  `script-src 'self' 'nonce-${nonce}' 'unsafe-hashes' 'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc=' https://checkout.wompi.co`,
  "style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://fonts.googleapis.com",
  "font-src 'self' data: https://cdnjs.cloudflare.com https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${API}`,
  `connect-src 'self' ${CONNECT}`,
  'frame-src https://checkout.wompi.co https://*.wompi.co',
  "form-action 'self' https://checkout.wompi.co",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "object-src 'none'",
].join('; ');
const CSP_HEADER = ENFORCE ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';

/** Pone el nonce en los <script> en línea que generó Angular. Solo toca HTML nuestro, nunca datos del usuario. */
function withNonce(html: string, nonce: string): string {
  return html.replace(/<script(?![^>]*\bnonce=)(?![^>]*\bsrc=)/g, `<script nonce="${nonce}"`);
}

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
  const nonce = randomBytes(16).toString('base64');
  res.setHeader(CSP_HEADER, cspFor(nonce));

  angularApp
    .handle(req)
    .then(async (response) => {
      if (!response) return next();
      if (!(response.headers.get('content-type') ?? '').includes('text/html')) {
        return writeResponseToNodeResponse(response, res);
      }
      const headers = new Headers(response.headers);
      headers.delete('content-length');
      const html = withNonce(await response.text(), nonce);
      return writeResponseToNodeResponse(new Response(html, { status: response.status, statusText: response.statusText, headers }), res);
    })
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
