// Página propia de la encuesta: /encuesta?l=<código>[&c=<cliente>]&cid={{contact.id}} (para un botón de email, WhatsApp
// o una redirección de GHL). Es solo el marco: el formulario lo pinta /encuesta.js a pantalla completa.
import { escapeHtml } from '../lib/http.js';

export function GET(request) {
  const url = new URL(request.url);
  const l = (url.searchParams.get('l') || '').replace(/[^\w-]/g, '').slice(0, 40);
  const c = (url.searchParams.get('c') || '').replace(/[^\w-]/g, '').slice(0, 40);
  const src = `/encuesta.js?l=${encodeURIComponent(l)}${c ? `&c=${encodeURIComponent(c)}` : ''}`;
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><title>Encuesta</title>
<style>html,body{margin:0;min-height:100%;background:#faf7f4}body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}</style>
</head><body><div data-lsd-encuesta data-pantalla="completa"></div><script src="${escapeHtml(src)}" defer></script></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' } });
}
