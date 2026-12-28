// Estadísticas de Pinta Guys.
// Cada turno terminado es un archivo propio en Vercel Blob y todos los datos van en el nombre:
//   ev/<día>/<fecha>_<jugadores>_<segundos>_<pintas>_<propinas>_<b0-b1-b2-b3-b4>_<m|d>.json
// No se guarda nada de quién jugó: solo números del turno.
import { put, list } from '@vercel/blob';

const PREFIX = 'ev/';
const MAX_TIP = 500;      // propina máxima por pinta en el juego
const MAX_PINTS = 600;    // tope holgado de pintas en un turno
const AR = 3 * 3600e3;    // la hora del bar: Argentina, UTC-3

let access = process.env.BLOB_ACCESS || null;

const dayOf = ts => new Date(ts - AR).toISOString().slice(0, 10);
const hourOf = ts => new Date(ts - AR).getUTCHours();

function parse(pathname) {
  const m = /^ev\/(\d{4}-\d{2}-\d{2})\/(\d{10,16})_([1-4])_(\d{1,4})_(\d{1,3})_(\d{1,6})_(\d{1,3})-(\d{1,3})-(\d{1,3})-(\d{1,3})-(\d{1,3})_([md])\.json$/.exec(pathname);
  if (!m) return null;
  return { day: m[1], ts: +m[2], np: +m[3], tm: +m[4], sv: +m[5], tp: +m[6], b: [+m[7], +m[8], +m[9], +m[10], +m[11]], dev: m[12] };
}

async function readAll() {
  const out = [];
  let cursor;
  for (let i = 0; i < 10; i++) {
    const r = await list({ prefix: PREFIX, limit: 1000, cursor });
    for (const b of r.blobs) { const e = parse(b.pathname); if (e) out.push(e); }
    if (!r.hasMore) break;
    cursor = r.cursor;
  }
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

function summary(all, now) {
  const s = { turns: all.length, solo: 0, multi: 0, pints: 0, tips: 0, secs: 0, avg: 0, bestSolo: 0, bestMulti: 0, beers: [0, 0, 0, 0, 0], mobile: 0, desktop: 0, hours: Array(24).fill(0), days: [], first: null };
  const byDay = new Map();
  for (const e of all) {
    if (e.np > 1) { s.multi++; s.bestMulti = Math.max(s.bestMulti, e.tm); } else { s.solo++; s.bestSolo = Math.max(s.bestSolo, e.tm); }
    s.pints += e.sv; s.tips += e.tp; s.secs += e.tm;
    for (let i = 0; i < 5; i++) s.beers[i] += e.b[i];
    if (e.dev === 'm') s.mobile++; else s.desktop++;
    s.hours[hourOf(e.ts)]++;
    const d = byDay.get(e.day) || { n: 0, p: 0 }; d.n++; d.p += e.sv; byDay.set(e.day, d);
    if (!s.first || e.day < s.first) s.first = e.day;
  }
  s.avg = all.length ? Math.round(s.secs / all.length) : 0;
  // Últimos 30 días, con los días sin turnos en cero para que el gráfico no salte fechas.
  for (let i = 29; i >= 0; i--) { const k = dayOf(now - i * 86400e3), d = byDay.get(k); s.days.push({ d: k, n: d ? d.n : 0, p: d ? d.p : 0 }); }
  return s;
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600');
      return res.status(200).json(summary(await readAll(), Date.now()));
    }
    if (req.method === 'POST') {
      res.setHeader('Cache-Control', 'no-store');
      let body = req.body;
      if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
      const int = v => Number.isInteger(v) ? v : NaN;
      const np = int(body && body.np), tm = int(body && body.tm), sv = int(body && body.sv), tp = int(body && body.tp);
      const b = body && Array.isArray(body.b) && body.b.length === 5 ? body.b.map(int) : null;
      const dev = body && body.dev === 'm' ? 'm' : 'd';
      // Solo se aceptan turnos que el juego puede producir de verdad.
      const ok = np >= 1 && np <= 4 && tm >= 10 && tm <= 3600 && sv >= 0 && sv <= MAX_PINTS && tp >= 0 && tp % 10 === 0 && tp <= sv * MAX_TIP
        && b && b.every(v => v >= 0 && v <= MAX_PINTS) && b.reduce((a, v) => a + v, 0) === sv;
      if (!ok) return res.status(400).json({ error: 'Turno inválido' });
      const ts = Date.now();
      await save(`${PREFIX}${dayOf(ts)}/${ts}_${np}_${tm}_${sv}_${tp}_${b.join('-')}_${dev}.json`, '1');
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Método no permitido' });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'Las estadísticas no están disponibles' });
  }
}
