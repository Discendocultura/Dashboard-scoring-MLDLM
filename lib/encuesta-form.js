// Formularios de encuesta de AlquimIA (ver public/js/encuesta-form.js): dónde se guarda cada uno (por lanzamiento) y
// lo que se recibe (las últimas 2000 respuestas, para el panel; las de verdad van a los campos de GHL).
import { leerJSON, guardarJSON, reintentando } from './store.js';
import { listAllFields } from './ghl.js';
import { leerMarca } from './marca.js';
import { getConfig } from './config-store.js';
import { preguntasDe } from '../public/js/encuesta.js';
import { sanitizeForm, formPorDefecto, tipoDeCampo } from '../public/js/encuesta-form.js';

const CLAVE = (code) => `lsd_encform_${code}`;
const CLAVE_ENV = (code) => `lsd_encform_env_${code}`;
const MAX_ENVIOS = 2000;
export const codigoValido = (c) => /^[a-z0-9_-]{1,40}$/i.test(String(c || ''));

// Campos de GHL que pueden ser preguntas (con su tipo y sus opciones).
export async function camposEncuesta() {
  return (await listAllFields()).filter((c) => tipoDeCampo(c.tipo));
}

// El formulario del lanzamiento (el guardado o, si aún no hay, uno con las preguntas de su encuesta). null si no existe.
export async function leerForm(code, { campos = null, config = null } = {}) {
  if (!codigoValido(code)) return null;
  const cfg = config || await getConfig();
  const launch = cfg.launches?.[code];
  if (!launch) return null;
  const cs = campos || await camposEncuesta().catch(() => []);
  const guardado = await leerJSON(CLAVE(code), () => null);
  const form = guardado ? sanitizeForm(guardado, cs) : formPorDefecto(preguntasDe(cfg, launch), cs);
  return { form, launch, config: cfg, campos: cs, nuevo: !guardado };
}

export async function guardarForm(code, f, por) {
  const cs = await camposEncuesta();
  const form = sanitizeForm({ ...f, actualizado: new Date().toISOString(), por }, cs);
  await guardarJSON(CLAVE(code), form, { motivo: `Formulario de encuesta «${code}»` });
  return form;
}

export const leerEnvios = async (code) => ((await leerJSON(CLAVE_ENV(code), () => ({ envios: [] }))) || { envios: [] }).envios || [];
export async function anotarEnvio(code, envio) {
  return reintentando(async () => {
    const dato = (await leerJSON(CLAVE_ENV(code), () => ({ envios: [] }))) || { envios: [] };
    const envios = (dato.envios || []).filter((e) => !envio.cid || e.cid !== envio.cid); // quien repite: cuenta su última
    envios.push(envio);
    await guardarJSON(CLAVE_ENV(code), { envios: envios.slice(-MAX_ENVIOS) }, { motivo: `Encuesta «${code}»: respuesta` });
  });
}

// Colores, tipografías y logo de la marca (Equipo → Marca) para el tema del formulario.
export async function marcaParaForm() {
  try {
    const r = (await leerMarca())?.respuestas || {};
    return { color1: r.color1, color2: r.color2, color3: r.color3, colorFondo: r.colorFondo, colorTexto: r.colorTexto, fuenteTitulos: r.fuenteTitulos, fuenteTexto: r.fuenteTexto, logo: r.logo, nombre: r.nombre || '' };
  } catch { return {}; }
}
