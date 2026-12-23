// Fayozov UC sayti: https://fayozov.uz/ (2026-12-01 dan; avval https://giftol.uz/fayozovuc/) — nginx → 127.0.0.1:SITE_PORT (3701).
// Ikkala manzil ham shu serverga keladi: /fayozovuc/ bilan boshlangan so'rov — eski manzil (giftol.uz), qolgani — fayozov.uz.
// Yangi domen ishlayotgani tasdiqlangach (c.live()) eski manzil 301 bilan fayozov.uz ga yo'naltiriladi.
// Kirish: bot'dagi «Saytni ochish» — Telegram Login URL (?id&first_name&...&hash, imzo bot tokeni bilan tekshiriladi, bir marta)
//   yoki bir martalik ?t=<token> (BotFather /setdomain qilinmaguncha). Sessiya — httpOnly cookie, 30 kun; POST'da x-fz: 1 sarlavhasi (CSRF).
// Statik fayllar faqat web/ papkasidan (.env va kod tashqariga chiqmaydi).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const COOKIE = 'fz_s';

export function startSite(c) {
  const OLD = '/fayozovuc/';
  const SECRET = crypto.createHash('sha256').update(c.TOKEN).digest();
  const checks = new Map(); // uid → { playerId, name, at } — oxirgi tekshirilgan ID (nik)
  const rate = new Map(); // uid → [vaqtlar] — /character kvotasini (0.25 so'rov) himoya qilish

  const json = (res, code, data, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(data)); };
  const redirect = (res, to, headers = {}, code = 302) => { res.writeHead(code, { location: to, 'cache-control': 'no-store', ...headers }); res.end(); };
  const cookieOf = (req) => (String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`)) || [])[1];
  const readBody = (req, max = 64 * 1024) => new Promise((ok, bad) => {
    let size = 0; const chunks = [];
    req.on('data', (d) => { size += d.length; if (size > max) { bad(new Error('Juda katta')); req.destroy(); } else chunks.push(d); });
    req.on('end', () => ok(Buffer.concat(chunks))); req.on('error', bad);
  });

  async function newSession(res, uid, to, P) {
    const t = crypto.randomBytes(32).toString('hex');
    await c.q('INSERT INTO sessions(token, user_id, created_at, expires_at) VALUES(?,?,?,?)', [sha(t), uid, c.now(), c.now() + 30 * 86400]);
    return redirect(res, to, { 'set-cookie': `${COOKIE}=${t}; Path=${P}; Max-Age=${30 * 86400}; HttpOnly; Secure; SameSite=Lax` });
  }
  async function userOf(req) {
    const t = cookieOf(req);
    if (!t) return null;
    const s = await c.one('SELECT user_id FROM sessions WHERE token = ? AND expires_at > ?', [sha(t), c.now()]);
    return s ? c.one('SELECT * FROM users WHERE id = ?', [s.user_id]) : null;
  }
  // Telegram Login URL / Widget imzosi: data_check_string (hash'siz, alifbo bo'yicha) → HMAC-SHA256(SHA256(bot token))
  function tgLogin(qs) {
    const hash = qs.get('hash');
    if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return null;
    const dcs = [...qs.entries()].filter(([k]) => k !== 'hash').sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
    const h = crypto.createHmac('sha256', SECRET).update(dcs).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(h), Buffer.from(hash))) return null;
    if (c.now() - Number(qs.get('auth_date')) > 86400) return null;
    return { id: Number(qs.get('id')), first_name: qs.get('first_name'), username: qs.get('username'), photo_url: qs.get('photo_url'), hash };
  }

  const pub = (u) => ({ id: u.id, name: u.first_name || '', username: u.username || null, photo: u.photo_url || null, balance: Number(u.balance) });
  const ORDER = (o) => ({ id: o.id, kind: o.kind, title: o.title, uc: o.uc, player_id: o.player_id, player_name: o.player_name, details: o.details, price: Number(o.price), refunded: Number(o.refunded), status: o.status, created_at: o.created_at, done_at: o.done_at });

  const API = {
    'GET me': async (u) => {
      const S = c.getS(), pend = await c.one("SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS s FROM topups WHERE user_id = ? AND status = 'pending'", [u.id]);
      const ord = await c.one('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?', [u.id]);
      return { orders: Number(ord.n), user: pub(u), pay: { card: S.card || null, name: S.card_name || null, min: c.minTopup() }, pending: { n: Number(pend.n), sum: Number(pend.s) }, support: S.support || null, news: c.NEWS };
    },
    'GET packs': async () => {
      let stock = null;
      try { stock = await c.inventory(); } catch {}
      return { packs: c.packs().map(([uc, price]) => ({ uc, price, ok: stock ? !!c.split(uc, stock) : true })) };
    },
    'POST check': async (u, b) => {
      const id = String(b.playerId || '').replace(/\s+/g, '');
      if (!/^\d{5,15}$/.test(id)) return { error: "O'yinchi ID faqat raqamlardan iborat (5–15 ta)" };
      const prev = checks.get(u.id);
      if (prev && prev.playerId === id && Date.now() - prev.at < 600_000) return { name: prev.name };
      const r = (rate.get(u.id) || []).filter((t) => Date.now() - t < 3600_000);
      if (r.length >= 20) return { error: "Juda ko'p tekshiruv — birozdan keyin urinib ko'ring" };
      rate.set(u.id, [...r, Date.now()]);
      const ch = await c.character(id);
      if (ch.notFound) return { error: "Bu ID raqamli o'yinchi topilmadi — ID'ni tekshiring" };
      checks.set(u.id, { playerId: id, name: ch.ok ? ch.name : null, at: Date.now() });
      return { name: ch.ok ? ch.name : null, unchecked: !ch.ok };
    },
    'POST uc': async (u, b) => {
      const id = String(b.playerId || '').replace(/\s+/g, '');
      const ch = checks.get(u.id);
      const r = await c.createUcOrder(u.id, Number(b.uc), id, ch?.playerId === id ? ch.name : null, 'site');
      return { order: r.id };
    },
    // Hamma yoqiq xizmatlar: narxli variantlar — saytda to'lov bilan; narxi yo'q — «Telegram orqali buyurtma» (bot ?start=svc_<key>, admin narx aytadi)
    'GET services': async () => ({ bot: await botName(), services: c.services().filter((s) => s.on)
      .map((s) => ({ key: s.key, name: s.name, info: s.info, ask: s.ask, variants: s.variants.map((v, i) => ({ i, name: v.name, price: v.price })).filter((v) => v.price > 0) })) }),
    'POST svc': async (u, b) => ({ order: (await c.createSvcOrder(u, String(b.key), Number(b.i), b.details, 'site')).id }),
    'GET orders': async (u) => ({ orders: (await c.q('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 30', [u.id])).map(ORDER),
      topups: await c.q('SELECT id, amount, status, created_at FROM topups WHERE user_id = ? ORDER BY id DESC LIMIT 10', [u.id]) }),
    'GET order': async (u, b, qs) => { const o = await c.one('SELECT * FROM orders WHERE id = ? AND user_id = ?', [Number(qs.get('id')), u.id]); return o ? { order: ORDER(o) } : { error: 'Topilmadi' }; },
    // Tarix: balans harakatlari (to'ldirish, buyurtma, qaytarish, admin tuzatishi)
    'GET history': async (u) => ({ items: (await c.q(`SELECT l.id, l.amount, l.reason, l.ref, l.created_at, o.title FROM ledger l
      LEFT JOIN orders o ON o.id = l.ref AND l.reason IN ('order', 'refund') WHERE l.user_id = ? ORDER BY l.id DESC LIMIT 50`, [u.id])).map((r) => ({ ...r, amount: Number(r.amount) })) }),
    'POST logout': async (u, b, qs, req) => { const t = cookieOf(req); if (t) await c.q('DELETE FROM sessions WHERE token = ?', [sha(t)]); return { ok: true }; },
  };

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      // 2026-12-01: sog'liq tekshiruvi — bot shu orqali https://fayozov.uz/ haqiqatan shu serverga kelishini biladi
      if (url.pathname === '/__fz') { res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }); return res.end(c.instance); }
      const P = url.pathname.startsWith(OLD) ? OLD : '/';
      const rel = url.pathname.slice(P.length);
      if (P === OLD && c.live()) return redirect(res, c.NEW_SITE + rel + url.search, {}, 301);
      // Kirish
      if (rel === 'auth') {
        const t = url.searchParams.get('t');
        if (t && /^[a-f0-9]{48}$/.test(t)) {
          const r = await c.q('UPDATE login_tokens SET used = 1 WHERE token = ? AND used = 0 AND expires_at > ?', [sha(t), c.now()]);
          const row = r.affectedRows ? await c.one('SELECT user_id FROM login_tokens WHERE token = ?', [sha(t)]) : null;
          if (!row) return redirect(res, `${P}?e=expired`);
          await c.q('UPDATE users SET site_at = ? WHERE id = ?', [c.now(), row.user_id]);
          return newSession(res, row.user_id, P, P);
        }
        const d = tgLogin(url.searchParams);
        if (!d) return redirect(res, `${P}?e=auth`);
        const fresh = await c.q('INSERT IGNORE INTO login_used(hash, at) VALUES(?, ?)', [d.hash, c.now()]);
        if (!fresh.affectedRows && (await userOf(req))?.id === d.id) return redirect(res, P); // sahifa yangilandi — sessiya bor
        if (!fresh.affectedRows) return redirect(res, `${P}?e=expired`);
        await c.upsertUser(d);
        return newSession(res, d.id, P, P);
      }
      // API
      if (rel.startsWith('api/')) {
        const name = rel.slice(4);
        // Kirish sahifasi uchun (ochiq): Telegram Login Widget faqat BotFather /setdomain qilingan domenda (fayozov.uz) ishlaydi
        if (name === 'config') return json(res, 200, { bot: await botName(), widget: c.widget() && P === '/' });
        const u = await userOf(req);
        if (!u) return json(res, 401, { error: 'Kirish kerak', login: `https://t.me/${(await botName())}?start=login` });
        if (req.method === 'POST' && req.headers['x-fz'] !== '1') return json(res, 403, { error: "Ruxsat yo'q" });
        if (name === 'topup' && req.method === 'POST') {
          const buf = await readBody(req, 8 * 1024 * 1024);
          const form = await new Request('http://x', { method: 'POST', headers: { 'content-type': req.headers['content-type'] || '' }, body: buf }).formData();
          const f = form.get('file');
          if (!f || typeof f === 'string' || !f.size) return json(res, 400, { error: 'Chek rasmini tanlang' });
          if (!/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(f.type)) return json(res, 400, { error: 'Faqat rasm (JPG/PNG) yoki PDF' });
          try { return json(res, 200, { topup: await c.createTopup(u, Number(form.get('amount')), { buf: Buffer.from(await f.arrayBuffer()), mime: f.type }) }); } catch (e) { return json(res, 400, { error: e.user ? e.message : 'Xatolik' }); }
        }
        const h = API[`${req.method} ${name}`];
        if (!h) return json(res, 404, { error: 'Topilmadi' });
        const b = req.method === 'POST' ? JSON.parse((await readBody(req)).toString() || '{}') : {};
        try {
          const out = await h(u, b, url.searchParams, req);
          return json(res, out?.error ? 400 : 200, out, name === 'logout' ? { 'set-cookie': `${COOKIE}=; Path=${P}; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } : {});
        } catch (e) { if (!e.user) console.error('site api', name, e); return json(res, 400, { error: e.user ? e.message : 'Xatolik — qaytadan urinib koʻring', code: e.code || null }); }
      }
      // Statik
      const file = path.normalize(path.join(DIR, rel || 'index.html'));
      if (!file.startsWith(DIR + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        if (/\.[^/]*$/.test(rel)) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
        const idx = path.join(DIR, 'index.html');
        res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-cache' }); return res.end(fs.readFileSync(idx));
      }
      const ext = path.extname(file);
      res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': ext === '.html' ? 'no-cache' : 'public, max-age=3600', 'x-content-type-options': 'nosniff' });
      fs.createReadStream(file).pipe(res);
    } catch (e) { console.error('site', e); if (!res.headersSent) json(res, 500, { error: 'Server xatosi' }); }
  });
  let bn = null;
  const botName = async () => bn || (bn = (await (await fetch(`${process.env.TG_API || 'https://api.telegram.org'}/bot${c.TOKEN}/getMe`)).json()).result?.username || 'FayozovUc_Bot');
  const port = Number(process.env.SITE_PORT) || 3701;
  server.listen(port, '127.0.0.1', () => console.log(`sayt: 127.0.0.1:${port} → ${c.NEW_SITE}`));
  // Eski sessiya/kirish yozuvlarini tozalash
  setInterval(() => { c.q('DELETE FROM sessions WHERE expires_at < ?', [c.now()]).catch(() => {}); c.q('DELETE FROM login_used WHERE at < ?', [c.now() - 2 * 86400]).catch(() => {}); c.q('DELETE FROM login_tokens WHERE expires_at < ?', [c.now() - 86400]).catch(() => {}); }, 3600_000);
  return server;
}
