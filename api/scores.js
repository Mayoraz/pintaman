// Ranking compartido de "Turno de barra".
// Cada puntaje es un archivo propio en Vercel Blob y todos los datos van en el nombre:
//   s/<propinas>_<pintas>_<fecha>_<nombre en base64url>.json
// Así no hay un archivo único que dos jugadores puedan pisarse al terminar a la vez.
import { put, list, del } from '@vercel/blob';

const PREFIX = 's/';
const KEEP = 200;        // puntajes que se conservan guardados
const TOP = 10;          // puntajes que se devuelven al juego
const MAX_TIP = 500;     // propina máxima por pinta en el juego
const MAX_PINTS = 600;   // tope holgado de pintas en un turno de supervivencia

let access = process.env.BLOB_ACCESS || null;   // 'public' o 'private', según cómo se creó el almacenamiento

const b64 = s => Buffer.from(s, 'utf8').toString('base64url');
const unb64 = s => Buffer.from(s, 'base64url').toString('utf8');

function cleanName(raw) {
  const s = String(raw == null ? '' : raw).normalize('NFC').replace(/[^\p{L}\p{N} ._\-!]/gu, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, 10).join('') || 'Anónimo';
}

function parse(pathname) {
  const m = /^s\/(\d{1,6})_(\d{1,3})_(\d{10,16})_([A-Za-z0-9_-]{1,80})\.json$/.exec(pathname);
  if (!m) return null;
  try { return { t: +m[1], p: +m[2], d: +m[3], n: cleanName(unb64(m[4])), pathname }; } catch (e) { return null; }
}

async function readAll() {
  const out = [];
  let cursor;
  for (let i = 0; i < 5; i++) {
    const r = await list({ prefix: PREFIX, limit: 1000, cursor });
    for (const b of r.blobs) { const e = parse(b.pathname); if (e) out.push(Object.assign(e, { url: b.url })); }
    if (!r.hasMore) break;
    cursor = r.cursor;
  }
  out.sort((a, b) => b.t - a.t || a.d - b.d);
  return out;
}

async function save(pathname, body) {
  const tries = access ? [access] : ['public', 'private'];
  let err;
  for (const a of tries) {
    try { await put(pathname, body, { access: a, contentType: 'application/json', addRandomSuffix: false }); access = a; return; }
    catch (e) { err = e; }
  }
  throw err;
}

const view = all => all.slice(0, TOP).map(e => ({ n: e.n, t: e.t, p: e.p }));

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    if (req.method === 'GET') {
      // Respuesta cacheada medio minuto para no consultar el almacenamiento en cada visita.
      res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=300');
      return res.status(200).json({ scores: view(await readAll()) });
    }
    if (req.method === 'POST') {
      res.setHeader('Cache-Control', 'no-store');
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
      const t = body && Number(body.t), p = body && Number(body.p);
      // Solo se aceptan puntajes que el juego puede producir de verdad.
      const ok = Number.isInteger(t) && Number.isInteger(p) && p >= 1 && p <= MAX_PINTS && t > 0 && t % 10 === 0 && t <= p * MAX_TIP;
      if (!ok) return res.status(400).json({ error: 'Puntaje inválido' });
      const n = cleanName(body.n);
      const d = Date.now();
      await save(`${PREFIX}${t}_${p}_${d}_${b64(n)}.json`, JSON.stringify({ n, t, p, d }));
      const all = await readAll();
      if (!all.some(e => e.d === d && e.t === t)) { all.push({ n, t, p, d }); all.sort((a, b) => b.t - a.t || a.d - b.d); }
      // Limpieza: se borran los puntajes más bajos cuando se junta de más.
      const extra = all.slice(KEEP).map(e => e.url).filter(Boolean);
      if (extra.length) { try { await del(extra.slice(0, 100)); } catch (e) { /* la limpieza puede fallar sin romper nada */ } }
      const rank = all.findIndex(e => e.d === d && e.t === t) + 1;
      return res.status(200).json({ scores: view(all), rank });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido' });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'El ranking no está disponible' });
  }
}
