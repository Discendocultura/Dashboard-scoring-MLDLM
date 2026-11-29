// Cloudflare Pages Functions: página propia de la encuesta (formulario de AlquimIA).
import { route } from '../lib/router.js';

export const onRequest = (context) => route(context.request, context.env, context);
