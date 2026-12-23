// Fayozov UC (@FayozovUc_Bot) — faqat PUBG Mobile xizmatlari boti (2026-11-29)
//  • UC — avtomatik: Kokos Activator (https://docs.kokos.cc) bazasidagi kodlar o'yinchi ID'siga faollashtiriladi.
//    Paket kodlardan yig'iladi: kodlar faqat 60/325/660/1800/3850/8100 (masalan 985 = 660 + 325). Har kod = 1 so'rov (kuniga 300).
//  • Korea UC, Prime Plus, Growth Pack, Populyarnost, 10 Lvl Clan — admin orqali (variant va narxlarni admin bot ichida qo'yadi).
//  • To'lov: balans — karta o'tkazmasi + chek rasmi, admin tasdiqlaydi.
// Ishga tushirish: pm2 start bot.js --name FayozovUC (.env shu papkada). Sinov: TG_API / KOKOS_API — soxta serverlar (haqiqiy kod ishlatilmaydi).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import crypto from 'node:crypto';
import { startSite } from './site.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
for (const l of (fs.existsSync(path.join(DIR, '.env')) ? fs.readFileSync(path.join(DIR, '.env'), 'utf8') : '').split('\n')) {
  const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
}
const TOKEN = process.env.BOT_TOKEN, KOKOS_KEY = process.env.KOKOS_KEY;
const TG = `${process.env.TG_API || 'https://api.telegram.org'}/bot${TOKEN}`;
const KOKOS = process.env.KOKOS_API || 'https://api.kokos.cc';
const ADMINS = String(process.env.ADMIN_IDS || '').split(',').map((x) => Number(x.trim())).filter(Boolean);
const isAdmin = (id) => ADMINS.includes(Number(id));
// 2026-12-01: sayt https://fayozov.uz/ ga ko'chdi (kod /var/www/fayozov.uz). DNS/Cloudflare tayyor bo'lmaguncha eski manzil ishlaydi:
// har 2 daqiqada https://fayozov.uz/__fz shu jarayonning o'zi javob berishi tekshiriladi — ha bo'lsa tugmalar yangi domenga,
// eski giftol.uz/fayozovuc/ esa 301 bilan yangi domenga. Ketma-ket 3 marta javob bo'lmasa — yana eski manzil.
const NEW_SITE = process.env.SITE_URL || 'https://fayozov.uz/';
const OLD_SITE = 'https://giftol.uz/fayozovuc/';
const INSTANCE = crypto.randomBytes(8).toString('hex');
let siteLive = false, siteFails = 0;
const site = () => (siteLive ? NEW_SITE : OLD_SITE);
async function checkSite() {
  let ok = false;
  try { const r = await fetch(`${NEW_SITE}__fz`, { signal: AbortSignal.timeout(8000) }); ok = r.ok && (await r.text()) === INSTANCE; } catch {}
  siteFails = ok ? 0 : siteFails + 1;
  const live = ok || (siteLive && siteFails < 3);
  if (live !== siteLive) console.log(live ? `sayt: ${NEW_SITE} ishlayapti — tugmalar yangi domenga` : `sayt: ${NEW_SITE} javob bermayapti — eski manzil ${OLD_SITE}`);
  siteLive = live;
  // Birinchi marta ulanganda adminlarga xabar (settings site_live_at — qayta ishga tushganda takrorlanmaydi)
  if (live && !S.site_live_at) {
    await setS('site_live_at', now());
    for (const a of ADMINS) send(a, `✅ <b>${NEW_SITE.replace(/^https:\/\/|\/$/g, '')} ulandi!</b>\n\nBotdagi «Saytni ochish» endi yangi domenni ochadi (Telegram ruxsat oynasi bilan), saytda Telegram orqali kirish tugmasi ishlaydi, eski giftol.uz/fayozovuc havolalari yangi domenga yo'naltiriladi.\n\nTekshirish: /start`).catch(() => {});
  }
}
const NEWS = process.env.NEWS_CHANNEL || 'FayozovUC';

const pool = mysql.createPool({ host: process.env.DB_HOST || 'localhost', user: process.env.DB_USER, password: process.env.DB_PASS, database: process.env.DB_NAME, connectionLimit: 8, charset: 'utf8mb4', supportBigNumbers: true, bigNumberStrings: false });
const q = async (sql, p = []) => (await pool.query(sql, p))[0];
const one = async (sql, p = []) => (await q(sql, p))[0] || null;
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (n) => `${Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so'm`;
const num = (n) => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// ── Baza ──────────────────────────────────────────────────
async function migrate() {
  await q(`CREATE TABLE IF NOT EXISTS users (id BIGINT PRIMARY KEY, first_name VARCHAR(255), username VARCHAR(64), balance BIGINT NOT NULL DEFAULT 0,
    blocked TINYINT NOT NULL DEFAULT 0, created_at INT, last_seen INT) DEFAULT CHARSET = utf8mb4`);
  await q(`CREATE TABLE IF NOT EXISTS ledger (id INT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT, amount BIGINT, reason VARCHAR(16), ref INT NULL, note VARCHAR(255) NULL,
    created_at INT, KEY ix_user (user_id)) DEFAULT CHARSET = utf8mb4`);
  // status: processing → done | check (admin tekshiradi) | refunded; xizmatlar: manual → done | refunded
  await q(`CREATE TABLE IF NOT EXISTS orders (id INT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT, kind VARCHAR(8), title VARCHAR(128), uc INT NULL,
    player_id VARCHAR(32) NULL, player_name VARCHAR(128) NULL, details TEXT NULL, price BIGINT, refunded BIGINT NOT NULL DEFAULT 0, status VARCHAR(16),
    note TEXT NULL, created_at INT, done_at INT NULL, KEY ix_user (user_id), KEY ix_status (status)) DEFAULT CHARSET = utf8mb4`);
  // Har bir kod faollashtirish: pending → ok | error | unknown (javob kelmadi — Kokos tarixida tekshirish kerak)
  await q(`CREATE TABLE IF NOT EXISTS activations (id INT AUTO_INCREMENT PRIMARY KEY, order_id INT, denom INT, status VARCHAR(12) NOT NULL DEFAULT 'pending',
    receipt_id INT NULL, error_code VARCHAR(40) NULL, error_msg VARCHAR(255) NULL, tries INT NOT NULL DEFAULT 0, updated_at INT, KEY ix_order (order_id)) DEFAULT CHARSET = utf8mb4`);
  await q(`CREATE TABLE IF NOT EXISTS topups (id INT AUTO_INCREMENT PRIMARY KEY, user_id BIGINT, amount BIGINT, status VARCHAR(12) NOT NULL DEFAULT 'pending',
    photo VARCHAR(255) NULL, admin_id BIGINT NULL, created_at INT, done_at INT NULL, KEY ix_status (status)) DEFAULT CHARSET = utf8mb4`);
  await q(`CREATE TABLE IF NOT EXISTS settings (k VARCHAR(64) PRIMARY KEY, v MEDIUMTEXT) DEFAULT CHARSET = utf8mb4`);
  // Sayt (2026-11-29): sessiya cookie (sha256), Telegram Login URL imzosi bir marta, zaxira kirish tokeni (login_url ishlamasa)
  await q(`CREATE TABLE IF NOT EXISTS sessions (token CHAR(64) PRIMARY KEY, user_id BIGINT, created_at INT, expires_at INT, KEY ix_user (user_id)) DEFAULT CHARSET = utf8mb4`);
  await q(`CREATE TABLE IF NOT EXISTS login_used (hash CHAR(64) PRIMARY KEY, at INT) DEFAULT CHARSET = utf8mb4`);
  await q(`CREATE TABLE IF NOT EXISTS login_tokens (token CHAR(64) PRIMARY KEY, user_id BIGINT, expires_at INT, used TINYINT NOT NULL DEFAULT 0) DEFAULT CHARSET = utf8mb4`);
  await q('ALTER TABLE users ADD COLUMN photo_url VARCHAR(512) NULL, ADD COLUMN site_at INT NULL').catch((e) => { if (e.code !== 'ER_DUP_FIELDNAME') throw e; });
  await q('ALTER TABLE orders ADD COLUMN via VARCHAR(8) NULL').catch((e) => { if (e.code !== 'ER_DUP_FIELDNAME') throw e; });
}
const DEFAULT_PACKS = [[60, 13000], [120, 26000], [180, 39000], [240, 52000], [325, 60000], [385, 73000], [445, 85000], [505, 99000], [660, 118000], [720, 131000],
  [780, 144000], [985, 177000], [1320, 236000], [1800, 300000], [2125, 360000], [2460, 418000], [3850, 575000], [4175, 635000], [4510, 693000], [5650, 875000],
  [8100, 1125000], [9900, 1425000], [11950, 1700000], [16200, 2240000], [20050, 2815000], [24300, 3360000], [32400, 4480000], [40500, 5600000], [48600, 6720000], [56700, 7840000]];
// Admin orqali xizmatlar: ask — mijozdan so'raladigan ma'lumot; variantlar va narxlarni admin qo'yadi (narxsiz xizmat mijozga ko'rinmaydi)
const DEFAULT_SERVICES = [
  { key: 'korea', name: '🇰🇷 Korea UC', on: 1, ask: "PUBG Mobile KR (Koreya versiyasi) o'yinchi ID raqamingizni va nikingizni yuboring", info: "Koreya versiyasi uchun UC. Global UC kodlari KR versiyasiga o'tmaydi — admin qo'lda yetkazadi.", variants: [] },
  { key: 'prime', name: '👑 Prime Plus', on: 1, ask: "PUBG Mobile o'yinchi ID raqamingizni yuboring", info: "Prime / Prime Plus — oylik obuna: har kuni UC, RP va do'kon chegirmalari. Admin ID orqali faollashtiradi.", variants: [] },
  { key: 'growth', name: '📈 Growth Pack', on: 1, ask: "PUBG Mobile o'yinchi ID raqamingizni yuboring", info: "Growth Pack — o'yin ichidagi o'sish to'plami. Admin ID orqali yetkazadi.", variants: [] },
  { key: 'pop', name: '🔥 Populyarnost', on: 1, ask: "PUBG Mobile o'yinchi ID raqamingizni yuboring", info: "Populyarnost (mashhurlik) — profilingizga popularity. Miqdorni tanlang.", variants: [] },
  { key: 'clan', name: '🏰 10 Lvl Clan', on: 1, ask: "Klan nomi va klan liderining o'yinchi ID raqamini yuboring", info: "Klanni 10-darajaga ko'tarish. Admin klan ma'lumotlari orqali bajaradi.", variants: [] },
];
let S = {};
async function loadSettings() { S = Object.fromEntries((await q('SELECT k, v FROM settings')).map((r) => [r.k, r.v])); }
const setS = async (k, v) => { S[k] = String(v); await q('INSERT INTO settings(k, v) VALUES(?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [k, String(v)]); };
const packs = () => { try { return JSON.parse(S.uc_packs); } catch { return DEFAULT_PACKS; } };
const services = () => { try { return JSON.parse(S.services); } catch { return DEFAULT_SERVICES; } };
const minTopup = () => Number(S.min_topup) || 5000;

// ── Telegram ──────────────────────────────────────────────
async function tg(method, params = {}) {
  try {
    const r = await fetch(`${TG}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params), signal: AbortSignal.timeout(method === 'getUpdates' ? 60_000 : 20_000) });
    const j = await r.json();
    if (!j.ok && !/message is not modified|query is too old/.test(j.description || '')) {
      console.error('tg', method, j.description);
      if (/blocked|deactivated|chat not found/.test(j.description || '') && params.chat_id) q('UPDATE users SET blocked = 1 WHERE id = ?', [params.chat_id]).catch(() => {});
    }
    return j;
  } catch (e) { if (method !== 'getUpdates') console.error('tg', method, e.message); return { ok: false, description: e.message }; }
}
const send = (chat, text, extra = {}) => tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });
const ik = (rows) => ({ reply_markup: { inline_keyboard: rows } });
const btn = (text, data) => ({ text, callback_data: data });
const notifyAdmins = (text, extra = {}) => Promise.all(ADMINS.map((a) => send(a, text, extra)));
// Rasm: birinchi marta fayldan yuklanadi, keyin Telegram file_id (settings img:<nom>) ishlatiladi
async function sendImg(chat, name, caption, extra = {}) {
  const file = path.join(DIR, 'img', `${name}.jpg`);
  const id = S[`img:${name}`];
  if (id) { const r = await tg('sendPhoto', { chat_id: chat, photo: id, caption, parse_mode: 'HTML', ...extra }); if (r.ok) return r; }
  if (!fs.existsSync(file)) return send(chat, caption, extra);
  const fd = new FormData();
  fd.append('chat_id', String(chat)); fd.append('caption', caption); fd.append('parse_mode', 'HTML');
  for (const [k, v] of Object.entries(extra)) fd.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  fd.append('photo', new Blob([fs.readFileSync(file)], { type: 'image/jpeg' }), `${name}.jpg`);
  try {
    const j = await (await fetch(`${TG}/sendPhoto`, { method: 'POST', body: fd, signal: AbortSignal.timeout(60_000) })).json();
    if (j.ok) await setS(`img:${name}`, j.result.photo.at(-1).file_id); else { console.error('sendPhoto', j.description); return send(chat, caption, extra); }
    return j;
  } catch (e) { console.error('sendPhoto', e.message); return send(chat, caption, extra); }
}

// ── Kokos Activator ───────────────────────────────────────
// GET /db — zaxira (bepul), GET /character — nik (0.25 so'rov), POST /redeem — kod faollashtirish (1 so'rov = 1 kod), POST /db — kod qo'shish (bepul)
async function kokos(method, p, body, timeout = 30_000) {
  const r = await fetch(`${KOKOS}${p}`, { method, headers: { authorization: `Bearer ${KOKOS_KEY}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeout) });
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch { j = text; }
  return { status: r.status, data: j };
}
const DENOMS = [8100, 3850, 1800, 660, 325, 60];
let inv = { at: 0, data: null };
async function inventory(force = false) {
  if (!force && inv.data && Date.now() - inv.at < 60_000) return inv.data;
  const r = await kokos('GET', '/db', null, 15_000);
  if (r.status !== 200 || typeof r.data !== 'object') throw new Error(`Kokos zaxira: ${r.status}`);
  inv = { at: Date.now(), data: Object.fromEntries(DENOMS.map((d) => [d, Number(r.data[d]) || 0])) };
  return inv.data;
}
// Paketni kodlarga bo'lish — faqat odatiy tarkib (kattasidan boshlab: 985 = 660 + 325, 4175 = 3850 + 325).
// Kichik kodlardan yig'ilmaydi (3850 = 10×325 + 10×60 tannarxi ancha qimmat va 20 so'rov) — kerakli kod bo'lmasa paket «zaxirada yo'q»
function split(uc, stock = null) {
  const out = [];
  let left = uc;
  for (const d of DENOMS) while (left >= d) { out.push(d); left -= d; }
  if (left) return null;
  if (stock) for (const d of DENOMS) if (out.filter((x) => x === d).length > (stock[d] ?? 0)) return null;
  return out;
}
async function character(playerId) {
  try {
    const r = await kokos('GET', `/character?playerId=${encodeURIComponent(playerId)}`, null, 20_000);
    if (r.status === 200 && r.data?.name) return { ok: true, name: r.data.name };
    if (r.status === 404) return { ok: false, notFound: true };
    return { ok: false, error: `${r.status}` };
  } catch (e) { return { ok: false, error: e.message }; }
}

// ── Foydalanuvchi va balans ───────────────────────────────
async function upsert(from) {
  await q(`INSERT INTO users(id, first_name, username, created_at, last_seen) VALUES(?,?,?,?,?)
    ON DUPLICATE KEY UPDATE first_name = VALUES(first_name), username = VALUES(username), last_seen = VALUES(last_seen), blocked = 0`,
  [from.id, from.first_name || null, from.username || null, now(), now()]);
  return one('SELECT * FROM users WHERE id = ?', [from.id]);
}
async function upsertSiteUser(d) {
  await q(`INSERT INTO users(id, first_name, username, photo_url, created_at, last_seen, site_at) VALUES(?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE first_name = VALUES(first_name), username = VALUES(username), photo_url = VALUES(photo_url), last_seen = VALUES(last_seen), site_at = VALUES(site_at)`,
  [d.id, d.first_name || null, d.username || null, d.photo_url || null, now(), now(), now()]);
  return one('SELECT * FROM users WHERE id = ?', [d.id]);
}
// Pul faqat tranzaksiya ichida va manfiyga tushmaydi
async function charge(conn, uid, amount, reason, ref, note = null) {
  const [r] = await conn.query('UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?', [amount, uid, amount]);
  if (!r.affectedRows) return false;
  await conn.query('INSERT INTO ledger(user_id, amount, reason, ref, note, created_at) VALUES(?,?,?,?,?,?)', [uid, -amount, reason, ref, note, now()]);
  return true;
}
async function credit(uid, amount, reason, ref, note = null) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('UPDATE users SET balance = balance + ? WHERE id = ?', [amount, uid]);
    await conn.query('INSERT INTO ledger(user_id, amount, reason, ref, note, created_at) VALUES(?,?,?,?,?,?)', [uid, amount, reason, ref, note, now()]);
    await conn.commit();
  } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
}

// ── Menyu ─────────────────────────────────────────────────
const B = { uc: '💎 UC sotib olish', svc: '🛠 Boshqa xizmatlar', bal: '💳 Balans', orders: '📦 Buyurtmalarim', help: '☎️ Yordam', admin: '⚙️ Admin panel' };
// 2026-11-29: xarid saytda — mijozlarda pastki menyu yo'q (eski tugmalar olib tashlanadi), admin uchun bot menyusi qoladi
const menuKb = (uid) => (isAdmin(uid) ? { reply_markup: { resize_keyboard: true, keyboard: [[{ text: B.uc }], [{ text: B.svc }, { text: B.bal }], [{ text: B.orders }, { text: B.help }], [{ text: B.admin }]] } }
  : { reply_markup: { remove_keyboard: true } });
const state = new Map(); // uid → { s: holat, ... }

// /start (2026-11-29, egasi): admin saqlagan post (rasm + caption + premium emoji, copyMessage) va 2 ta primary tugma:
// «Saytni ochish» — Telegram Login URL (Telegram ruxsat so'raydi → sayt shu akkauntga ulangan holda ochiladi; BotFather /setdomain kerak),
// domen hali bog'lanmagan bo'lsa — bir martalik kirish havolasi (15 daqiqa); «Shop yangiliklari» — kanal
let loginUrlBad = 0; // BOT_DOMAIN_INVALID ko'rilgan vaqt — 10 daqiqa login_url sinab ko'rilmaydi
async function loginToken(uid) {
  const t = crypto.randomBytes(24).toString('hex');
  await q('INSERT INTO login_tokens(token, user_id, expires_at) VALUES(?,?,?)', [crypto.createHash('sha256').update(t).digest('hex'), uid, now() + 86400]);
  return t;
}
async function startKb(uid, useLoginUrl) {
  const open = useLoginUrl ? { text: 'Saytni ochish', login_url: { url: `${site()}auth`, request_write_access: true }, style: 'primary' }
    : { text: 'Saytni ochish', url: `${site()}auth?t=${await loginToken(uid)}`, style: 'primary' };
  return { inline_keyboard: [[open], [{ text: 'Shop yangiliklari', url: `https://t.me/${NEWS}`, style: 'primary' }]] };
}
// Start posti: settings start_post = { type: photo|video|animation|text, file, text, entities } — matndagi "Nickname" mijoz ismi bilan almashtiriladi,
// premium emoji (custom_emoji) va boshqa entity'lar siljitib saqlanadi (offset UTF-16 — JS string uzunligi bilan bir xil)
function fillName(text, entities, name) {
  const ph = text.includes('"Nickname"') ? '"Nickname"' : 'Nickname', at = text.indexOf(ph);
  if (at < 0) return { text, entities };
  const d = name.length - ph.length;
  return { text: text.slice(0, at) + name + text.slice(at + ph.length),
    entities: (entities || []).filter((e) => e.offset + e.length <= at || e.offset >= at + ph.length).map((e) => (e.offset >= at + ph.length ? { ...e, offset: e.offset + d } : e)) };
}
// 2026-11-29 egasi: «hozircha GiftOl'dek havola bilan» — login_mode != 'tg' bo'lsa oddiy havola (bir martalik token, 24 soat)
// login_url faqat BotFather /setdomain qilingan domenda (fayozov.uz) ishlaydi — yangi domen tayyor bo'lmaguncha oddiy havola
const useLoginUrl = () => S.login_mode === 'tg' && siteLive && Date.now() - loginUrlBad > 600_000;
async function showStart(u) {
  state.delete(u.id);
  const name = [u.first_name, u.last_name].filter(Boolean).join(' ').trim().slice(0, 64) || 'doʻstim';
  const post = async (useLogin) => {
    const reply_markup = await startKb(u.id, useLogin);
    let p = null; try { p = JSON.parse(S.start_post || 'null'); } catch {}
    if (p?.type) {
      const f = fillName(p.text || '', p.entities, name);
      const r = p.type === 'text' ? await tg('sendMessage', { chat_id: u.id, text: f.text, entities: f.entities, reply_markup, link_preview_options: { is_disabled: true } })
        : await tg(`send${p.type[0].toUpperCase()}${p.type.slice(1)}`, { chat_id: u.id, [p.type]: p.file, caption: f.text, caption_entities: f.entities, reply_markup });
      if (r.ok || /domain/i.test(r.description || '')) return r;
    }
    return sendImg(u.id, 'start', `👋 Assalomu alaykum, <b>${esc(name)}</b>!\n\n🤑 Fayozov Shop servisidan foydalanish uchun «Saytni ochish» tugmasini bosing:`, { reply_markup });
  };
  let r = await post(useLoginUrl());
  if (!r?.ok && /domain/i.test(r?.description || '')) { loginUrlBad = Date.now(); console.error('login_url: BotFather /setdomain qilinmagan — oddiy havola'); r = await post(false); }
  if (isAdmin(u.id)) send(u.id, '⚙️ Admin panel: /admin · Start postini almashtirish: postga reply qilib <code>/setstart</code>', menuKb(u.id));
  return r;
}
// Narxi qo'yilmagan xizmat — saytdagi «Telegram orqali buyurtma» (?start=svc_<key>): mijoz ma'lumot yozadi → adminga, admin reply qilib narx aytadi
async function svcRequest(u, key) {
  const s = services().find((x) => x.key === key && x.on);
  if (!s) return showStart(u);
  state.set(u.id, { s: 'svc_req', key });
  return send(u.id, `${s.name}\n\n${esc(s.info || '')}\n\n✍️ ${esc(s.ask)}.\n<i>Admin narx va muddatni shu yerda yozadi.</i>`, ik([[btn('❌ Bekor qilish', 'cancel')]]));
}
const fwdMap = new Map(); // `${admin}:${msgId}` → mijoz id (admin reply qilganda kimga yuborish)
async function toAdmins(u, m, header) {
  for (const a of ADMINS) {
    const h = await send(a, header);
    const f = await tg('forwardMessage', { chat_id: a, from_chat_id: u.id, message_id: m.message_id });
    if (f.ok) fwdMap.set(`${a}:${f.result.message_id}`, u.id);
    if (h.ok) fwdMap.set(`${a}:${h.result.message_id}`, u.id);
  }
  if (fwdMap.size > 5000) fwdMap.clear();
}

// UC paketlari: zaxirada bo'lganlar oddiy, yo'qlari ⏳ (bosilsa — «vaqtincha yo'q»)
async function showUc(uid, editId = null) {
  let stock = null;
  try { stock = await inventory(); } catch (e) { console.error(e.message); }
  const rows = [];
  const list = packs();
  for (let i = 0; i < list.length; i += 2) {
    rows.push(list.slice(i, i + 2).map(([uc, price]) => btn(`${stock && !split(uc, stock) ? '⏳ ' : ''}${num(uc)} UC — ${num(price)}`, `uc:${uc}`)));
  }
  const text = `💎 <b>PUBG Mobile UC</b> — avtomatik\n\nPaketni tanlang. UC sizning o'yinchi ID raqamingizga tushadi.\n${stock ? '⏳ — hozir zaxirada yoʻq' : ''}`;
  if (editId) return tg('editMessageCaption', { chat_id: uid, message_id: editId, caption: text, parse_mode: 'HTML', ...ik(rows) });
  return sendImg(uid, 'uc', text, ik(rows));
}
async function pickUc(u, uc) {
  const p = packs().find(([x]) => x === uc);
  if (!p) return send(u.id, 'Bu paket endi mavjud emas.');
  let stock = null;
  try { stock = await inventory(); } catch {}
  if (stock && !split(uc, stock)) {
    lowStockAlert(uc);
    return send(u.id, `⏳ <b>${num(uc)} UC</b> hozir zaxirada yoʻq. Tez orada qoʻshiladi — boshqa paketni tanlang yoki birozdan keyin urinib koʻring.`);
  }
  state.set(u.id, { s: 'uc_id', uc, price: p[1] });
  const last = await one("SELECT player_id FROM orders WHERE user_id = ? AND kind = 'uc' AND player_id IS NOT NULL ORDER BY id DESC LIMIT 1", [u.id]);
  return send(u.id, `💎 <b>${num(uc)} UC</b> — ${fmt(p[1])}\n\n🆔 PUBG Mobile <b>o'yinchi ID</b> raqamingizni yuboring (faqat raqamlar).\n<i>ID o'yinda profilingizda, nikingiz ostida yozilgan.</i>`,
    last ? ik([[btn(`🆔 Avvalgi ID: ${last.player_id}`, `ucid:${last.player_id}`)], [btn('❌ Bekor qilish', 'cancel')]]) : ik([[btn('❌ Bekor qilish', 'cancel')]]));
}
async function ucConfirm(u, playerId) {
  const st = state.get(u.id);
  if (!st || st.s !== 'uc_id') return;
  if (!/^\d{5,15}$/.test(playerId)) return send(u.id, "❗️ ID faqat raqamlardan iborat bo'lishi kerak (5–15 ta). Qaytadan yuboring:");
  const wait = await send(u.id, '🔎 ID tekshirilmoqda...');
  const c = await character(playerId);
  if (wait.ok) tg('deleteMessage', { chat_id: u.id, message_id: wait.result.message_id });
  if (c.notFound) return send(u.id, `❌ <b>${esc(playerId)}</b> ID raqamli o'yinchi topilmadi. ID'ni tekshirib, qaytadan yuboring:`);
  st.s = 'uc_ok'; st.playerId = playerId; st.name = c.ok ? c.name : null;
  const fresh = await one('SELECT balance FROM users WHERE id = ?', [u.id]);
  const enough = fresh.balance >= st.price;
  return send(u.id, `🧾 <b>Buyurtmani tasdiqlang</b>\n\n💎 Paket: <b>${num(st.uc)} UC</b>\n🆔 ID: <code>${esc(playerId)}</code>\n👤 Nik: <b>${c.ok ? esc(c.name) : '— (tekshirib boʻlmadi)'}</b>\n💰 Narx: <b>${fmt(st.price)}</b>\n💳 Balansingiz: ${fmt(fresh.balance)}`
    + (enough ? '\n\nNik toʻgʻrimi? Tasdiqlasangiz, UC darhol yuboriladi.' : `\n\n❗️ Balansingiz yetmaydi — yana <b>${fmt(st.price - fresh.balance)}</b> kerak.`),
  ik(enough ? [[btn('✅ Tasdiqlash', 'ucgo')], [btn("✏️ Boshqa ID", `uc:${st.uc}`), btn('❌ Bekor', 'cancel')]] : [[btn("💳 Balansni to'ldirish", 'topup')], [btn('❌ Bekor', 'cancel')]]));
}
// UC buyurtma (bot va sayt uchun umumiy): narx serverdagi ro'yxatdan, zaxira jonli tekshiriladi, pul tranzaksiyada yechiladi.
// Xato bo'lsa — Error(foydalanuvchiga ko'rsatiladigan matn), e.code: 'balance' | 'stock'
const uErr = (msg, code = null) => Object.assign(new Error(msg), { user: true, code });
async function createUcOrder(uid, uc, playerId, name, via) {
  const price = packs().find(([x]) => x === Number(uc))?.[1];
  if (!price) throw uErr('Bu paket mavjud emas');
  if (!/^\d{5,15}$/.test(String(playerId))) throw uErr("O'yinchi ID faqat raqamlardan iborat (5–15 ta)");
  let parts;
  try { parts = split(Number(uc), await inventory(true)); } catch { throw uErr("Hozir UC xizmati bilan aloqa yo'q — birozdan keyin urinib ko'ring"); }
  if (!parts) { lowStockAlert(uc); throw uErr(`${num(uc)} UC hozir zaxirada yo'q — boshqa paketni tanlang`, 'stock'); }
  const conn = await pool.getConnection();
  let id;
  try {
    await conn.beginTransaction();
    const [ins] = await conn.query(`INSERT INTO orders(user_id, kind, title, uc, player_id, player_name, price, status, via, created_at) VALUES(?,?,?,?,?,?,?,'processing',?,?)`,
      [uid, 'uc', `${uc} UC`, uc, String(playerId), name ? String(name).slice(0, 128) : null, price, via, now()]);
    id = ins.insertId;
    if (!(await charge(conn, uid, price, 'order', id))) { await conn.rollback(); throw uErr('Balansingiz yetmaydi', 'balance'); }
    for (const d of parts) await conn.query('INSERT INTO activations(order_id, denom, updated_at) VALUES(?,?,?)', [id, d, now()]);
    await conn.commit();
  } catch (e) { await conn.rollback().catch(() => {}); if (e.user) throw e; console.error('createUcOrder', e); throw uErr("Xatolik — qaytadan urinib ko'ring"); } finally { conn.release(); }
  enqueue(id);
  return { id, price };
}
async function ucCreate(u, cqMsg) {
  const st = state.get(u.id);
  if (!st || st.s !== 'uc_ok') return send(u.id, 'Buyurtma eskirgan — qaytadan tanlang.', menuKb(u.id));
  state.delete(u.id);
  if (packs().find(([x]) => x === st.uc)?.[1] !== st.price) return send(u.id, "Narx o'zgardi — paketni qaytadan tanlang.");
  try {
    const { id } = await createUcOrder(u.id, st.uc, st.playerId, st.name, 'bot');
    if (cqMsg) tg('editMessageReplyMarkup', { chat_id: u.id, message_id: cqMsg.message_id, reply_markup: { inline_keyboard: [] } });
    await send(u.id, `⏳ <b>Buyurtma #${id}</b> qabul qilindi — ${num(st.uc)} UC <code>${esc(st.playerId)}</code> ID'ga yuborilmoqda...`);
  } catch (e) { return send(u.id, `❗️ ${esc(e.message)}`, e.code === 'balance' ? ik([[btn("💳 Balansni to'ldirish", 'topup')]]) : {}); }
}

// ── UC yetkazish navbati: bir vaqtda bitta buyurtma, har kod alohida ──
// Qayta urinib bo'ladigan xatolar (kod sarflanmaydi): ko'pi bilan 3 marta, oraliq 90 s
const RETRY = new Set(['NO_ACCOUNTS_AVAILABLE', 'LOGIN_FAILED', 'RISK_CONTROL', 'CODE_USED', 'INVALID_CODE']);
const queue = [];
let running = false;
function enqueue(id) { if (!queue.includes(id)) queue.push(id); if (!running) worker(); }
async function worker() {
  running = true;
  while (queue.length) {
    const id = queue.shift();
    try { await deliver(id); } catch (e) { console.error('deliver', id, e); await toCheck(id, `Ichki xato: ${e.message}`); }
  }
  running = false;
}
async function deliver(id) {
  const o = await one('SELECT * FROM orders WHERE id = ?', [id]);
  if (!o || o.status !== 'processing') return;
  for (const a of await q("SELECT * FROM activations WHERE order_id = ? AND status IN ('pending', 'error') ORDER BY denom DESC, id", [id])) {
    for (let t = 1; ; t++) {
      await q('UPDATE activations SET tries = tries + 1, updated_at = ? WHERE id = ?', [now(), a.id]);
      let r;
      try { r = await kokos('POST', '/redeem', { playerId: o.player_id, denomination: a.denom, requireReceipt: true, gameId: 'pubg_mobile' }, 180_000); } catch (e) {
        // Javob kelmadi — kod faollashgan bo'lishi mumkin: qayta yubormaymiz, admin Kokos tarixini ko'radi
        await q("UPDATE activations SET status = 'unknown', error_msg = ?, updated_at = ? WHERE id = ?", [String(e.message).slice(0, 250), now(), a.id]);
        return toCheck(id, `${a.denom} UC: javob kelmadi (${e.message}) — Kokos tarixida tekshiring`);
      }
      if (r.status === 200 && r.data?.type === 'ActivationReceipt') {
        await q("UPDATE activations SET status = 'ok', receipt_id = ?, error_code = NULL, error_msg = NULL, updated_at = ? WHERE id = ?", [r.data.id, now(), a.id]);
        if (r.data.name && !o.player_name) await q('UPDATE orders SET player_name = ? WHERE id = ?', [String(r.data.name).slice(0, 128), id]);
        break;
      }
      const code = r.data?.errorCode || (r.status === 429 ? 'QUOTA' : `HTTP_${r.status}`);
      await q("UPDATE activations SET status = 'error', receipt_id = ?, error_code = ?, error_msg = ?, updated_at = ? WHERE id = ?",
        [r.data?.id || null, code, String(r.data?.errorMessage || (typeof r.data === 'string' ? r.data : '')).slice(0, 250), now(), a.id]);
      if (code === 'CHARACTER_NOT_FOUND' && !(await one("SELECT id FROM activations WHERE order_id = ? AND status = 'ok' LIMIT 1", [id]))) {
        return refundOrder(id, o.price, `❌ <b>Buyurtma #${id}</b> bajarilmadi: <code>${esc(o.player_id)}</code> ID raqamli o'yinchi topilmadi.\n💸 ${fmt(o.price)} balansingizga qaytarildi.`);
      }
      if (RETRY.has(code) && t < 3) { await sleep(90_000); continue; }
      return toCheck(id, `${a.denom} UC: ${code}${r.data?.errorMessage ? ` — ${r.data.errorMessage}` : ''}`);
    }
  }
  await q("UPDATE orders SET status = 'done', done_at = ? WHERE id = ? AND status = 'processing'", [now(), id]);
  const f = await one('SELECT * FROM orders WHERE id = ?', [id]);
  await send(o.user_id, `✅ <b>Buyurtma #${id} bajarildi!</b>\n\n💎 ${num(o.uc)} UC → <code>${esc(o.player_id)}</code>${f.player_name ? ` (${esc(f.player_name)})` : ''}\n\nO'yinga kirib tekshiring. Xaridingiz uchun rahmat! 🎮`, menuKb(o.user_id));
  notifyAdmins(`✅ #${id} · ${num(o.uc)} UC · ${fmt(o.price)} · <code>${esc(o.player_id)}</code>`);
  lowStockCheck();
}
// Admin tekshiradi: qolgan kodlarni qayta yuborish / bajarildi / qolganini qaytarish
async function toCheck(id, why) {
  await q("UPDATE orders SET status = 'check', note = ? WHERE id = ?", [why, id]);
  const o = await one('SELECT * FROM orders WHERE id = ?', [id]);
  await send(o.user_id, `⏳ <b>Buyurtma #${id}</b> biroz kechikmoqda — admin tekshirmoqda. Tez orada xabar beramiz.`);
  return notifyAdmins(await checkText(o, why), ik(checkKb(id)));
}
async function checkText(o, why) {
  const acts = await q('SELECT * FROM activations WHERE order_id = ? ORDER BY id', [o.id]);
  const icon = { ok: '✅', error: '❌', unknown: '❓', pending: '⏳' };
  return `⚠️ <b>Tekshirish kerak — #${o.id}</b>\n👤 <a href="tg://user?id=${o.user_id}">mijoz</a> · ${num(o.uc)} UC · ${fmt(o.price)}\n🆔 <code>${esc(o.player_id)}</code>${o.player_name ? ` (${esc(o.player_name)})` : ''}\n\n`
    + acts.map((a) => `${icon[a.status] || '•'} ${a.denom} UC${a.receipt_id ? ` · Kokos #${a.receipt_id}` : ''}${a.error_code ? ` · ${a.error_code}` : ''}`).join('\n')
    + `\n\nSabab: ${esc(why)}\n<i>❓ — javob kelmagan: Kokos botida /receipt yoki tarixda tekshiring, keyin qaror qiling.</i>`;
}
const checkKb = (id) => [[btn('🔁 Qolganini qayta yuborish', `adm:retry:${id}`)], [btn('✅ Bajarildi deb belgilash', `adm:done:${id}`)], [btn('💸 Yetkazilmaganini qaytarish', `adm:refund:${id}`)]];
async function refundOrder(id, amount, text) {
  const [r] = await pool.query("UPDATE orders SET status = 'refunded', refunded = ?, done_at = ? WHERE id = ? AND status IN ('processing', 'check', 'manual')", [amount, now(), id]);
  if (!r.affectedRows) return false;
  const o = await one('SELECT * FROM orders WHERE id = ?', [id]);
  if (amount > 0) await credit(o.user_id, amount, 'refund', id);
  await send(o.user_id, text, menuKb(o.user_id));
  return true;
}
// Zaxira kam qolsa adminga (har nominal uchun 6 soatda bir marta)
const lowAt = new Map();
async function lowStockCheck() {
  try {
    const st = await inventory(true);
    const low = DENOMS.filter((d) => st[d] < 3 && Date.now() - (lowAt.get(d) || 0) > 6 * 3600e3);
    if (!low.length) return;
    low.forEach((d) => lowAt.set(d, Date.now()));
    notifyAdmins(`📦 <b>Kokos zaxirasi kam</b>\n${low.map((d) => `• ${d} UC — ${st[d]} ta`).join('\n')}\n\nKod qo'shish: Admin panel → 📦 Kokos zaxira.`);
  } catch {}
}
function lowStockAlert(uc) {
  const k = `p${uc}`;
  if (Date.now() - (lowAt.get(k) || 0) < 3600e3) return;
  lowAt.set(k, Date.now());
  notifyAdmins(`⏳ Mijoz <b>${num(uc)} UC</b> paketini tanladi, lekin Kokos zaxirasi yetmadi. Kod qo'shing: Admin panel → 📦 Kokos zaxira.`);
}

// ── Admin orqali xizmatlar ────────────────────────────────
const svcVisible = () => services().filter((s) => s.on && s.variants.some((v) => v.price > 0));
async function showServices(uid) {
  const list = svcVisible();
  if (!list.length) return send(uid, '🛠 Xizmatlar tez orada qoʻshiladi.');
  return sendImg(uid, 'services', "🛠 <b>Admin orqali xizmatlar</b>\n\nXizmatni tanlang. Buyurtmangizni admin qo'lda bajaradi — odatda bir necha daqiqadan bir necha soatgacha.",
    ik(list.map((s) => [btn(s.name, `svc:${s.key}`)])));
}
async function showSvc(uid, key) {
  const s = services().find((x) => x.key === key && x.on);
  if (!s) return send(uid, 'Bu xizmat hozir mavjud emas.');
  const vs = s.variants.map((v, i) => ({ ...v, i })).filter((v) => v.price > 0);
  return send(uid, `${s.name}\n\n${esc(s.info || '')}\n\nVariantni tanlang 👇`, ik([...vs.map((v) => [btn(`${v.name} — ${num(v.price)} so'm`, `sv:${key}:${v.i}`)]), [btn('‹ Orqaga', 'svcs')]]));
}
async function pickVariant(u, key, i) {
  const s = services().find((x) => x.key === key && x.on), v = s?.variants[i];
  if (!v || !(v.price > 0)) return send(u.id, 'Bu variant endi mavjud emas.');
  state.set(u.id, { s: 'svc_in', key, i, price: v.price, title: `${s.name} · ${v.name}` });
  return send(u.id, `${s.name} · <b>${esc(v.name)}</b> — ${fmt(v.price)}\n\n✍️ ${esc(s.ask)}:`, ik([[btn('❌ Bekor qilish', 'cancel')]]));
}
async function svcConfirm(u, text) {
  const st = state.get(u.id);
  if (text.length > 500) return send(u.id, 'Juda uzun — qisqaroq yozing:');
  st.s = 'svc_ok'; st.details = text;
  const fresh = await one('SELECT balance FROM users WHERE id = ?', [u.id]);
  const enough = fresh.balance >= st.price;
  return send(u.id, `🧾 <b>Buyurtmani tasdiqlang</b>\n\n🛠 ${esc(st.title)}\n📝 ${esc(text)}\n💰 Narx: <b>${fmt(st.price)}</b>\n💳 Balansingiz: ${fmt(fresh.balance)}`
    + (enough ? '' : `\n\n❗️ Balansingiz yetmaydi — yana <b>${fmt(st.price - fresh.balance)}</b> kerak.`),
  ik(enough ? [[btn('✅ Tasdiqlash', 'svgo')], [btn('❌ Bekor', 'cancel')]] : [[btn("💳 Balansni to'ldirish", 'topup')], [btn('❌ Bekor', 'cancel')]]));
}
async function createSvcOrder(u, key, i, details, via) {
  const s = services().find((x) => x.key === key && x.on), v = s?.variants[Number(i)];
  if (!v || !(v.price > 0)) throw uErr('Bu xizmat hozir mavjud emas');
  details = String(details || '').trim();
  if (!details || details.length > 500) throw uErr("Kerakli ma'lumotni yozing (500 belgigacha)");
  const title = `${s.name} · ${v.name}`.slice(0, 128);
  const conn = await pool.getConnection();
  let id;
  try {
    await conn.beginTransaction();
    const [ins] = await conn.query(`INSERT INTO orders(user_id, kind, title, details, price, status, via, created_at) VALUES(?,?,?,?,?,'manual',?,?)`, [u.id, 'svc', title, details, v.price, via, now()]);
    id = ins.insertId;
    if (!(await charge(conn, u.id, v.price, 'order', id))) { await conn.rollback(); throw uErr('Balansingiz yetmaydi', 'balance'); }
    await conn.commit();
  } catch (e) { await conn.rollback().catch(() => {}); if (e.user) throw e; console.error('createSvcOrder', e); throw uErr("Xatolik — qaytadan urinib ko'ring"); } finally { conn.release(); }
  notifyAdmins(`🛠 <b>Yangi buyurtma #${id}</b>${via === 'site' ? ' (sayt)' : ''}\n${esc(title)} · ${fmt(v.price)}\n👤 <a href="tg://user?id=${u.id}">${esc(u.first_name || u.id)}</a>${u.username ? ` @${esc(u.username)}` : ''}\n📝 ${esc(details)}`,
    ik([[btn('✅ Bajarildi', `adm:sdone:${id}`), btn('❌ Bekor (pul qaytadi)', `adm:srefund:${id}`)]]));
  return { id, price: v.price, title };
}
async function svcCreate(u, cqMsg) {
  const st = state.get(u.id);
  if (!st || st.s !== 'svc_ok') return send(u.id, 'Buyurtma eskirgan — qaytadan tanlang.', menuKb(u.id));
  state.delete(u.id);
  if (services().find((x) => x.key === st.key)?.variants[st.i]?.price !== st.price) return send(u.id, "Narx o'zgardi — qaytadan tanlang.");
  try {
    const { id } = await createSvcOrder(u, st.key, st.i, st.details, 'bot');
    if (cqMsg) tg('editMessageReplyMarkup', { chat_id: u.id, message_id: cqMsg.message_id, reply_markup: { inline_keyboard: [] } });
    await send(u.id, `✅ <b>Buyurtma #${id}</b> qabul qilindi!\n\nAdmin tez orada bajaradi va sizga xabar beramiz.`, menuKb(u.id));
  } catch (e) { return send(u.id, `❗️ ${esc(e.message)}`, e.code === 'balance' ? ik([[btn("💳 Balansni to'ldirish", 'topup')]]) : {}); }
}

// ── Balans: karta + chek ──────────────────────────────────
async function showBalance(u) {
  const f = await one('SELECT balance FROM users WHERE id = ?', [u.id]);
  return send(u.id, `💳 <b>Balansingiz: ${fmt(f.balance)}</b>\n\nBalansni karta orqali to'ldiring — chekni yuborasiz, admin tasdiqlagach pul balansga tushadi.`, ik([[btn("➕ Balansni to'ldirish", 'topup')]]));
}
async function askTopup(uid) {
  if (!S.card) return send(uid, "💳 To'lov usuli hali sozlanmagan — admin bilan bog'laning: ☎️ Yordam.");
  state.set(uid, { s: 'top_amt' });
  return send(uid, `💳 Qancha summaga to'ldirmoqchisiz? Summani yozing (kamida ${fmt(minTopup())}):`, ik([[btn('❌ Bekor qilish', 'cancel')]]));
}
async function topupAmount(u, text) {
  const amt = Math.round(Number(String(text).replace(/[^\d]/g, '')));
  if (!(amt >= minTopup() && amt <= 50_000_000)) return send(u.id, `❗️ Summani raqamda yozing (kamida ${fmt(minTopup())}):`);
  state.set(u.id, { s: 'top_photo', amt });
  return send(u.id, `💳 Quyidagi kartaga <b>${fmt(amt)}</b> o'tkazing:\n\n<code>${esc(S.card)}</code>${S.card_name ? `\n👤 ${esc(S.card_name)}` : ''}\n\n`
    + "So'ng to'lov <b>chekining rasmini (skrinshot)</b> shu yerga yuboring 📸", ik([[btn('❌ Bekor qilish', 'cancel')]]));
}
async function topupPhoto(u, m) {
  const st = state.get(u.id);
  const ph = m.photo?.at(-1)?.file_id || (m.document && /^image\//.test(m.document.mime_type || '') ? m.document.file_id : null);
  if (!ph) return send(u.id, '📸 Iltimos, chekning <b>rasmini</b> yuboring.');
  state.delete(u.id);
  try {
    const id = await createTopup(u, st.amt, { fileId: ph, doc: !m.photo });
    await send(u.id, `✅ Chek qabul qilindi (#${id}). Admin tasdiqlagach <b>${fmt(st.amt)}</b> balansingizga tushadi.`, menuKb(u.id));
  } catch (e) { return send(u.id, `⏳ ${esc(e.message)}`, menuKb(u.id)); }
}
// Chek: bot'dan — Telegram file_id, saytdan — fayl (Buffer) adminlarga yuklanadi va birinchi javobdagi file_id saqlanadi
async function createTopup(u, amt, { fileId = null, doc = false, buf = null, mime = 'image/jpeg' } = {}) {
  amt = Math.round(Number(amt));
  if (!(amt >= minTopup() && amt <= 50_000_000)) throw uErr(`Summa kamida ${fmt(minTopup())}`);
  const pend = await one("SELECT COUNT(*) AS n FROM topups WHERE user_id = ? AND status = 'pending'", [u.id]);
  if (pend.n >= 3) throw uErr("Sizda tasdiqlanmagan 3 ta chek bor — admin ko'rib chiqishini kuting");
  const r = await q('INSERT INTO topups(user_id, amount, photo, created_at) VALUES(?,?,?,?)', [u.id, amt, fileId, now()]);
  const id = r.insertId;
  const cap = `💳 <b>To'lov cheki #${id}</b>${buf ? ' (sayt)' : ''}\n👤 <a href="tg://user?id=${u.id}">${esc(u.first_name || u.id)}</a>${u.username ? ` @${esc(u.username)}` : ''} · ID <code>${u.id}</code>\n💰 Summa: <b>${fmt(amt)}</b>`;
  const kb = ik([[btn(`✅ ${num(amt)} tasdiqlash`, `adm:tok:${id}`)], [btn('✏️ Boshqa summa', `adm:tamt:${id}`), btn('❌ Rad etish', `adm:tno:${id}`)]]);
  let fid = fileId, isDoc = doc;
  for (const a of ADMINS) {
    if (fid) { await tg(isDoc ? 'sendDocument' : 'sendPhoto', { chat_id: a, [isDoc ? 'document' : 'photo']: fid, caption: cap, parse_mode: 'HTML', ...kb }); continue; }
    const fd = new FormData();
    fd.append('chat_id', String(a)); fd.append('caption', cap); fd.append('parse_mode', 'HTML'); fd.append('reply_markup', JSON.stringify(kb.reply_markup));
    isDoc = !/^image\/(jpeg|png|webp)$/.test(mime);
    fd.append(isDoc ? 'document' : 'photo', new Blob([buf], { type: mime }), `chek-${id}${isDoc ? '' : '.jpg'}`);
    const j = await (await fetch(`${TG}/${isDoc ? 'sendDocument' : 'sendPhoto'}`, { method: 'POST', body: fd, signal: AbortSignal.timeout(60_000) })).json().catch((e) => ({ ok: false, description: e.message }));
    if (!j.ok) { console.error('chek yuklash', j.description); continue; }
    fid = isDoc ? j.result.document.file_id : j.result.photo.at(-1).file_id;
    await q('UPDATE topups SET photo = ? WHERE id = ?', [(isDoc ? 'doc:' : '') + fid, id]);
  }
  return id;
}
async function topupApprove(adminId, id, amount = null) {
  const t = await one('SELECT * FROM topups WHERE id = ?', [id]);
  if (!t || t.status !== 'pending') return 'Bu chek allaqachon koʻrib chiqilgan';
  const amt = amount ?? Number(t.amount);
  const [r] = await pool.query("UPDATE topups SET status = 'ok', amount = ?, admin_id = ?, done_at = ? WHERE id = ? AND status = 'pending'", [amt, adminId, now(), id]);
  if (!r.affectedRows) return 'Bu chek allaqachon koʻrib chiqilgan';
  await credit(t.user_id, amt, 'topup', id);
  const u = await one('SELECT balance FROM users WHERE id = ?', [t.user_id]);
  await send(t.user_id, `✅ <b>${fmt(amt)}</b> balansingizga tushdi!\n💳 Balans: <b>${fmt(u.balance)}</b>`, menuKb(t.user_id));
  return `✅ #${id} tasdiqlandi: ${fmt(amt)}`;
}

// ── Buyurtmalarim va yordam ───────────────────────────────
const ST = { processing: '⏳ yuborilmoqda', check: '⏳ tekshirilmoqda', manual: '⏳ bajarilmoqda', done: '✅ bajarildi', refunded: '↩️ qaytarildi' };
async function showOrders(uid) {
  const rows = await q('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 10', [uid]);
  if (!rows.length) return send(uid, '📦 Sizda hali buyurtma yoʻq.');
  return send(uid, `📦 <b>Oxirgi buyurtmalar</b>\n\n${rows.map((o) => `#${o.id} · ${esc(o.title)}${o.player_id ? ` · <code>${esc(o.player_id)}</code>` : ''}\n${fmt(o.price)} · ${ST[o.status] || o.status}`).join('\n\n')}`);
}
const helpText = () => `☎️ <b>Yordam</b>\n\n${S.support ? `Savol va muammolar bo'yicha: ${esc(S.support)}` : "Savol va muammolaringizni shu botga yozing — admin javob beradi."}\n\n`
  + "💎 UC ID orqali avtomatik keladi. Agar UC kelmasa, buyurtma raqamini yozing.";

// ── Admin panel ───────────────────────────────────────────
const A = { stat: '📊 Statistika', stock: '📦 Kokos zaxira', prices: '💎 UC narxlari', svcs: '🛠 Xizmatlar', card: "💳 Karta va to'lov", news: '📣 Xabar yuborish', pend: '⏳ Kutilayotganlar', back: '🏠 Asosiy menyu' };
const adminKb = { reply_markup: { resize_keyboard: true, keyboard: [[{ text: A.stat }, { text: A.pend }], [{ text: A.stock }, { text: A.prices }], [{ text: A.svcs }, { text: A.card }], [{ text: A.news }, { text: A.back }]] } };
async function adminText(m, u) {
  const t = m.text || '', st = state.get(u.id);
  if (t === '/setstart') {
    const src = m.reply_to_message;
    if (!src) return send(u.id, "Start posti qilmoqchi bo'lgan xabarga <b>reply</b> qilib <code>/setstart</code> yozing.");
    const type = src.photo ? 'photo' : src.video ? 'video' : src.animation ? 'animation' : src.text ? 'text' : null;
    if (!type) return send(u.id, 'Faqat rasm, video, GIF yoki matnli post bo\'lishi mumkin.');
    const file = src.photo ? src.photo.at(-1).file_id : src.video ? src.video.file_id : src.animation ? src.animation.file_id : null;
    await setS('start_post', JSON.stringify({ type, file, text: src.caption ?? src.text ?? '', entities: src.caption_entities ?? src.entities ?? [] }));
    await send(u.id, '✅ Start posti saqlandi. Mijozlar /start bosganda shunday ko\'radi 👇');
    return showStart(u);
  }
  if (t === '/admin' || t === B.admin) { state.delete(u.id); return send(u.id, '⚙️ <b>Admin panel</b>\n\nBalansni qo\'lda o\'zgartirish: <code>/bal ID summa</code> (masalan <code>/bal 123456 -5000</code>)', adminKb); }
  if (t === A.back) { state.delete(u.id); return send(u.id, 'Asosiy menyu', menuKb(u.id)); }
  if (t === A.stat) return adminStats(u.id);
  if (t === A.pend) return adminPending(u.id);
  if (t === A.stock) {
    let s; try { s = await inventory(true); } catch (e) { return send(u.id, `Kokos bilan aloqa yo'q: ${esc(e.message)}`); }
    return send(u.id, `📦 <b>Kokos zaxira (kodlar)</b>\n\n${DENOMS.slice().reverse().map((d) => `• ${d} UC — <b>${s[d]}</b> ta`).join('\n')}\n\n`
      + `Paketlar shu kodlardan yig'iladi. Kod qo'shish — «➕ Kod qo'shish» yoki @kokos_activator_bot.`, ik([[btn("➕ Kod qo'shish", 'adm:codes')]]));
  }
  if (t === A.prices) {
    state.set(u.id, { s: 'a_prices' });
    return send(u.id, `💎 <b>UC narxlari</b> (UC — so'm)\n\n<code>${packs().map(([a, b]) => `${a} ${b}`).join('\n')}</code>\n\nO'zgartirish uchun butun ro'yxatni shu ko'rinishda yuboring (har qatorda «UC narx»). Bekor qilish — ${A.back}`);
  }
  if (t === A.svcs) return adminSvcs(u.id);
  if (t === A.card) {
    state.set(u.id, { s: 'a_card' });
    return send(u.id, `💳 <b>To'lov sozlamalari</b>\n\nKarta: <code>${esc(S.card || '— yoʻq')}</code>\nEgasi: ${esc(S.card_name || '—')}\nMinimal: ${fmt(minTopup())}\nYordam: ${esc(S.support || '—')}\n\n`
      + "Yangilash uchun yuboring:\n<code>karta: 8600 0000 0000 0000\nega: Ism Familiya\nmin: 5000\nyordam: @username</code>\n(faqat o'zgartiradiganingizni yozing)");
  }
  if (t === A.news) { state.set(u.id, { s: 'a_news' }); return send(u.id, 'Hammaga yuboriladigan xabarni yuboring (matn, rasm, video — istalgani). Bekor qilish — ' + A.back); }
  const bal = t.match(/^\/bal\s+(\d+)\s+([+-]?\d+)$/);
  if (bal) {
    const target = await one('SELECT id, balance FROM users WHERE id = ?', [bal[1]]);
    if (!target) return send(u.id, 'Foydalanuvchi topilmadi');
    const amt = Number(bal[2]);
    if (target.balance + amt < 0) return send(u.id, `Balans manfiy bo'lib qoladi (hozir ${fmt(target.balance)})`);
    await credit(target.id, amt, 'admin', null, `admin ${u.id}`);
    if (amt > 0) send(target.id, `💳 Balansingizga <b>${fmt(amt)}</b> qo'shildi.`);
    return send(u.id, `✅ ${target.id}: ${amt > 0 ? '+' : ''}${fmt(amt)} → ${fmt(target.balance + amt)}`);
  }
  if (!st) return false;
  if (st.s === 'a_prices') {
    const rows = t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.replace(/[.,'\s]+(?=\d{3}\b)/g, '').match(/^(\d+)\D+(\d+)$/));
    if (!rows.length || rows.some((r) => !r)) return send(u.id, "Format: har qatorda «UC narx», masalan <code>60 13000</code>");
    const list = rows.map((r) => [Number(r[1]), Number(r[2])]);
    const bad = list.filter(([uc]) => !split(uc));
    if (bad.length) return send(u.id, `Bu UC miqdorlarini kodlardan yig'ib bo'lmaydi: ${bad.map((b) => b[0]).join(', ')}`);
    await setS('uc_packs', JSON.stringify(list)); state.delete(u.id);
    return send(u.id, `✅ ${list.length} ta paket saqlandi.`, adminKb);
  }
  if (st.s === 'a_card') {
    for (const l of t.split('\n')) {
      const mm = l.match(/^\s*(karta|ega|min|yordam)\s*:\s*(.+)$/i);
      if (!mm) continue;
      const k = { karta: 'card', ega: 'card_name', min: 'min_topup', yordam: 'support' }[mm[1].toLowerCase()];
      await setS(k, k === 'min_topup' ? String(Number(mm[2].replace(/\D/g, '')) || 5000) : mm[2].trim());
    }
    state.delete(u.id);
    return send(u.id, `✅ Saqlandi. Karta: <code>${esc(S.card || '—')}</code>, egasi: ${esc(S.card_name || '—')}, min: ${fmt(minTopup())}`, adminKb);
  }
  if (st.s === 'a_svc') {
    // «Nom — narx» qatorlari (narx 0 — yashirin)
    const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
    const vs = lines.map((l) => l.match(/^(.+?)\s*[—\-–:=]\s*([\d\s.,']+)\s*(so'm|som|сум)?$/i));
    if (!vs.length || vs.some((v) => !v)) return send(u.id, 'Format: har qatorda <code>Nom — narx</code>, masalan <code>Prime Plus 1 oy — 120000</code>');
    const list = services();
    const s = list.find((x) => x.key === st.key);
    s.variants = vs.map((v) => ({ name: v[1].trim().slice(0, 40), price: Number(v[2].replace(/\D/g, '')) || 0 }));
    await setS('services', JSON.stringify(list)); state.delete(u.id);
    return send(u.id, `✅ ${s.name}: ${s.variants.length} ta variant saqlandi.`, adminKb);
  }
  if (st.s === 'a_codes') {
    // Birinchi qator — nominal, keyingilari — kodlar (Kokos bazasiga qo'shiladi, bepul)
    const [h, ...rest] = t.split(/\s+/).filter(Boolean);
    const d = Number(h);
    const codes = rest.filter((c) => /^[A-Za-z0-9]{8,40}$/.test(c));
    if (!DENOMS.includes(d) || !codes.length) return send(u.id, `Format: birinchi so'z nominal (${DENOMS.slice().reverse().join('/')}), keyin kodlar (probel yoki yangi qatordan).`);
    const r = await kokos('POST', '/db', [{ denomination: d, codes }]).catch((e) => ({ status: 0, data: e.message }));
    state.delete(u.id);
    inv.at = 0;
    return send(u.id, r.status === 200 ? `✅ ${codes.length} ta ${d} UC kod yuborildi.\n<code>${esc(JSON.stringify(r.data)).slice(0, 500)}</code>` : `❌ Kokos: ${r.status} ${esc(JSON.stringify(r.data)).slice(0, 300)}`, adminKb);
  }
  if (st.s === 'a_tamt') {
    const amt = Number(t.replace(/\D/g, ''));
    if (!(amt > 0)) return send(u.id, 'Summani raqamda yozing:');
    state.delete(u.id);
    return send(u.id, await topupApprove(u.id, st.id, amt), adminKb);
  }
  if (st.s === 'a_news') {
    state.delete(u.id);
    return broadcast(u.id, m);
  }
  return false;
}
async function adminStats(uid) {
  const day = now() - 86400;
  const [us, o1, o7, pend] = await Promise.all([
    one('SELECT COUNT(*) AS n, SUM(created_at > ?) AS d, SUM(blocked = 1) AS b, COALESCE(SUM(balance), 0) AS bal FROM users', [day]),
    one("SELECT COUNT(*) AS n, COALESCE(SUM(price - refunded), 0) AS s, COALESCE(SUM(IF(kind = 'uc' AND status = 'done', uc, 0)), 0) AS uc FROM orders WHERE created_at > ? AND status IN ('done', 'processing', 'check', 'manual')", [day]),
    one("SELECT COUNT(*) AS n, COALESCE(SUM(price - refunded), 0) AS s FROM orders WHERE created_at > ? AND status IN ('done', 'processing', 'check', 'manual')", [now() - 7 * 86400]),
    one("SELECT (SELECT COUNT(*) FROM topups WHERE status = 'pending') AS t, (SELECT COUNT(*) FROM orders WHERE status IN ('manual', 'check')) AS o"),
  ]);
  return send(uid, `📊 <b>Statistika</b>\n\n👥 Foydalanuvchilar: <b>${num(us.n)}</b> (24 soatda +${num(us.d)}, bloklagan ${num(us.b)})\n💳 Balanslar jami: ${fmt(us.bal)}\n\n`
    + `🛒 24 soat: <b>${num(o1.n)}</b> buyurtma · ${fmt(o1.s)} · ${num(o1.uc)} UC\n🛒 7 kun: ${num(o7.n)} buyurtma · ${fmt(o7.s)}\n\n⏳ Kutilmoqda: ${pend.t} chek, ${pend.o} buyurtma`);
}
async function adminPending(uid) {
  const tops = await q("SELECT * FROM topups WHERE status = 'pending' ORDER BY id LIMIT 10");
  const ords = await q("SELECT * FROM orders WHERE status IN ('manual', 'check') ORDER BY id LIMIT 10");
  if (!tops.length && !ords.length) return send(uid, '✅ Kutilayotgan hech narsa yoʻq.');
  for (const t of tops) await tg(String(t.photo).startsWith('doc:') ? 'sendDocument' : 'sendPhoto', { chat_id: uid, [String(t.photo).startsWith('doc:') ? 'document' : 'photo']: String(t.photo).replace(/^doc:/, ''), caption: `💳 Chek #${t.id} · <a href="tg://user?id=${t.user_id}">${t.user_id}</a> · ${fmt(t.amount)}`, parse_mode: 'HTML',
    ...ik([[btn(`✅ ${num(t.amount)} tasdiqlash`, `adm:tok:${t.id}`)], [btn('✏️ Boshqa summa', `adm:tamt:${t.id}`), btn('❌ Rad etish', `adm:tno:${t.id}`)]]) });
  for (const o of ords) {
    if (o.status === 'check') await send(uid, await checkText(o, o.note || ''), ik(checkKb(o.id)));
    else await send(uid, `🛠 #${o.id} · ${esc(o.title)} · ${fmt(o.price)}\n👤 <a href="tg://user?id=${o.user_id}">${o.user_id}</a>\n📝 ${esc(o.details)}`, ik([[btn('✅ Bajarildi', `adm:sdone:${o.id}`), btn('❌ Bekor (pul qaytadi)', `adm:srefund:${o.id}`)]]));
  }
}
async function adminSvcs(uid) {
  const list = services();
  const lines = list.map((s) => `${s.on ? '🟢' : '⚪️'} <b>${s.name}</b>\n${s.variants.length ? s.variants.map((v) => `   • ${esc(v.name)} — ${v.price > 0 ? fmt(v.price) : '<i>narx yoʻq</i>'}`).join('\n') : '   <i>variant yoʻq — mijozga koʻrinmaydi</i>'}`);
  return send(uid, `🛠 <b>Admin orqali xizmatlar</b>\n\n${lines.join('\n\n')}\n\nNarxi qo'yilmagan xizmat mijozga ko'rinmaydi.`,
    ik(list.map((s) => [btn(`✏️ ${s.name}`, `adm:svc:${s.key}`), btn(s.on ? "O'chirish" : 'Yoqish', `adm:svcon:${s.key}`)])));
}
async function broadcast(adminId, m) {
  const ids = (await q('SELECT id FROM users WHERE blocked = 0')).map((r) => r.id);
  await send(adminId, `📣 ${ids.length} kishiga yuborilmoqda...`, adminKb);
  let ok = 0;
  for (const id of ids) {
    const r = await tg('copyMessage', { chat_id: id, from_chat_id: m.chat.id, message_id: m.message_id });
    if (r.ok) ok++;
    await sleep(60);
  }
  return send(adminId, `✅ Yuborildi: ${ok} / ${ids.length}`);
}
async function adminCallback(cq, u, data) {
  const [, act, arg] = data.split(':');
  const ans = (text, alert = false) => tg('answerCallbackQuery', { callback_query_id: cq.id, text, show_alert: alert });
  const done = (text) => tg(cq.message.photo ? 'editMessageCaption' : 'editMessageText', { chat_id: cq.message.chat.id, message_id: cq.message.message_id,
    ...(cq.message.photo ? { caption: `${cq.message.caption || ''}\n\n${text}` } : { text: `${cq.message.text || ''}\n\n${text}` }), reply_markup: { inline_keyboard: [] } });
  const id = Number(arg);
  if (act === 'tok') { const r = await topupApprove(u.id, id); await ans(r); return done(r); }
  if (act === 'tamt') { state.set(u.id, { s: 'a_tamt', id }); await ans(''); return send(u.id, `#${id} chek uchun to'g'ri summani yozing:`); }
  if (act === 'tno') {
    const [r] = await pool.query("UPDATE topups SET status = 'rejected', admin_id = ?, done_at = ? WHERE id = ? AND status = 'pending'", [u.id, now(), id]);
    if (!r.affectedRows) return ans('Allaqachon koʻrib chiqilgan', true);
    const t = await one('SELECT * FROM topups WHERE id = ?', [id]);
    send(t.user_id, `❌ #${id} chek tasdiqlanmadi. Savol bo'lsa — ☎️ Yordam.`);
    await ans('Rad etildi'); return done('❌ Rad etildi');
  }
  if (act === 'sdone' || act === 'done') {
    const [r] = await pool.query("UPDATE orders SET status = 'done', done_at = ?, note = CONCAT(COALESCE(note, ''), ?) WHERE id = ? AND status IN ('manual', 'check')", [now(), ` · admin ${u.id} bajarildi`, id]);
    if (!r.affectedRows) return ans('Bu buyurtma allaqachon yakunlangan', true);
    const o = await one('SELECT * FROM orders WHERE id = ?', [id]);
    send(o.user_id, `✅ <b>Buyurtma #${id} bajarildi!</b>\n${esc(o.title)}\n\nXaridingiz uchun rahmat! 🎮`, menuKb(o.user_id));
    await ans('Bajarildi'); return done('✅ Bajarildi');
  }
  if (act === 'srefund') {
    const o = await one('SELECT * FROM orders WHERE id = ?', [id]);
    if (!o || !(await refundOrder(id, o.price, `❌ <b>Buyurtma #${id}</b> bekor qilindi.\n💸 ${fmt(o.price)} balansingizga qaytarildi.`))) return ans('Bu buyurtma allaqachon yakunlangan', true);
    await ans('Pul qaytarildi'); return done(`↩️ Bekor qilindi, ${fmt(o.price)} qaytarildi`);
  }
  if (act === 'refund') {
    // UC: yetkazilmagan kodlar ulushi (UC bo'yicha) qaytariladi
    const o = await one('SELECT * FROM orders WHERE id = ?', [id]);
    if (!o || o.status !== 'check') return ans('Buyurtma tekshiruv holatida emas', true);
    const acts = await q('SELECT * FROM activations WHERE order_id = ?', [id]);
    if (acts.some((a) => a.status === 'unknown')) return ans("❓ holatidagi kodlar bor — avval Kokos'da tekshirib, «Bajarildi» yoki «Qayta yuborish»ni tanlang", true);
    const left = acts.filter((a) => a.status !== 'ok').reduce((s, a) => s + a.denom, 0);
    const amount = Math.round((o.price * left) / o.uc);
    await refundOrder(id, amount, `↩️ <b>Buyurtma #${id}</b>: ${num(o.uc - left)} UC yetkazildi, qolgan ${num(left)} UC yuborib bo'lmadi.\n💸 ${fmt(amount)} balansingizga qaytarildi.`);
    await ans('Qaytarildi'); return done(`↩️ ${num(left)} UC uchun ${fmt(amount)} qaytarildi`);
  }
  if (act === 'retry') {
    const [r] = await pool.query("UPDATE orders SET status = 'processing' WHERE id = ? AND status = 'check'", [id]);
    if (!r.affectedRows) return ans('Buyurtma tekshiruv holatida emas', true);
    await q("UPDATE activations SET status = 'pending' WHERE order_id = ? AND status IN ('error', 'unknown')", [id]);
    enqueue(id); await ans('Qayta yuborilmoqda'); return done('🔁 Qayta yuborilmoqda');
  }
  if (act === 'codes') { state.set(u.id, { s: 'a_codes' }); await ans(''); return send(u.id, `Kodlarni yuboring: birinchi so'z — nominal (${DENOMS.slice().reverse().join('/')}), keyin kodlar.\nMasalan:\n<code>60\nr3h4x2Jh2W2853g9g4\nNq7QDWZw2F2eZ4ndZd</code>`); }
  if (act === 'svc') {
    const s = services().find((x) => x.key === arg);
    state.set(u.id, { s: 'a_svc', key: arg }); await ans('');
    return send(u.id, `✏️ <b>${s.name}</b> variantlari\n\nHozirgi:\n<code>${s.variants.map((v) => `${v.name} — ${v.price}`).join('\n') || '—'}</code>\n\nYangi ro'yxatni yuboring, har qatorda <code>Nom — narx</code>:\n<code>1 oy — 120000\n3 oy — 340000</code>`);
  }
  if (act === 'svcon') {
    const list = services(); const s = list.find((x) => x.key === arg); s.on = s.on ? 0 : 1;
    await setS('services', JSON.stringify(list)); await ans(s.on ? 'Yoqildi' : "O'chirildi");
    return adminSvcs(u.id);
  }
  return ans('');
}

// ── Xabarlar ──────────────────────────────────────────────
async function onMessage(m) {
  if (m.chat.type !== 'private' || !m.from) return;
  const u = await upsert(m.from);
  const t = m.text || '', st = state.get(u.id);
  if (isAdmin(u.id)) { const r = await adminText(m, u); if (r !== false) return; }
  const sp = t.match(/^\/start\s+svc_([a-z0-9]+)$/);
  if (sp) return svcRequest(u, sp[1]);
  if (t.startsWith('/start') || t === '/menu') return showStart(u);
  if (st?.s === 'svc_req' && (t || m.photo)) {
    state.delete(u.id);
    const sv = services().find((x) => x.key === st.key);
    await toAdmins(u, m, `🛠 <b>Xizmat so'rovi: ${esc(sv?.name || st.key)}</b>\n👤 <a href="tg://user?id=${u.id}">${esc(u.first_name || u.id)}</a>${u.username ? ` @${esc(u.username)}` : ''} · ID <code>${u.id}</code>\n<i>Narx va shartlarni yozish uchun quyidagi xabarga «Reply» qiling.</i>`);
    return send(u.id, "✅ So'rovingiz adminga yuborildi. Admin narx va muddatni shu yerda yozadi.");
  }
  if (t === B.uc) { state.delete(u.id); return showUc(u.id); }
  if (t === B.svc) { state.delete(u.id); return showServices(u.id); }
  if (t === B.bal) { state.delete(u.id); return showBalance(u); }
  if (t === B.orders) { state.delete(u.id); return showOrders(u.id); }
  if (t === B.help) { state.delete(u.id); return send(u.id, helpText()); }
  if (st?.s === 'uc_id' && t) return ucConfirm(u, t.trim().replace(/\s+/g, ''));
  if (st?.s === 'svc_in' && t) return svcConfirm(u, t.trim());
  if (st?.s === 'top_amt' && t) return topupAmount(u, t);
  if (st?.s === 'top_photo') return topupPhoto(u, m);
  // Boshqa xabar — adminga (yordam)
  if (!isAdmin(u.id) && (t || m.photo)) {
    await toAdmins(u, m, `✉️ <a href="tg://user?id=${u.id}">${esc(u.first_name || u.id)}</a>${u.username ? ` @${esc(u.username)}` : ''} (ID <code>${u.id}</code>) yozdi. Javob: pastdagi xabarga «Reply» qiling.`);
    return send(u.id, '✉️ Xabaringiz adminga yuborildi. Tez orada javob beramiz.\n\nXaridlar — saytda 👇', { reply_markup: await startKb(u.id, Date.now() - loginUrlBad > 600_000) });
  }
  return send(u.id, 'Quyidagi tugmalardan birini tanlang 👇', menuKb(u.id));
}
// Admin forward qilingan xabarga «Reply» qilsa — mijozga yuboriladi
async function adminReply(m) {
  if (String(m.text || '').startsWith('/')) return false; // /setstart va boshqa buyruqlar — mijozga yuborilmaydi
  const fwd = fwdMap.get(`${m.chat.id}:${m.reply_to_message?.message_id}`) || m.reply_to_message?.forward_origin?.sender_user?.id || m.reply_to_message?.forward_from?.id;
  if (!fwd) return false;
  await tg('copyMessage', { chat_id: fwd, from_chat_id: m.chat.id, message_id: m.message_id });
  await send(m.chat.id, '✅ Javob yuborildi');
  return true;
}
async function onCallback(cq) {
  const u = await upsert(cq.from);
  const d = cq.data || '';
  const ans = (text = '', alert = false) => tg('answerCallbackQuery', { callback_query_id: cq.id, text, show_alert: alert });
  if (d.startsWith('adm:')) return isAdmin(u.id) ? adminCallback(cq, u, d) : ans();
  await ans();
  if (d === 'cancel') { state.delete(u.id); tg('editMessageReplyMarkup', { chat_id: u.id, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } }); return send(u.id, 'Bekor qilindi.', menuKb(u.id)); }
  if (d.startsWith('uc:')) return pickUc(u, Number(d.slice(3)));
  if (d.startsWith('ucid:')) return ucConfirm(u, d.slice(5));
  if (d === 'ucgo') return ucCreate(u, cq.message);
  if (d === 'svcs') return showServices(u.id);
  if (d.startsWith('svc:')) return showSvc(u.id, d.slice(4));
  if (d.startsWith('sv:')) { const [, k, i] = d.split(':'); return pickVariant(u, k, Number(i)); }
  if (d === 'svgo') return svcCreate(u, cq.message);
  if (d === 'topup') return askTopup(u.id);
}

// ── Ishga tushirish ───────────────────────────────────────
async function main() {
  if (!TOKEN || !KOKOS_KEY) throw new Error('.env: BOT_TOKEN / KOKOS_KEY yoʻq');
  await migrate();
  await loadSettings();
  if (!S.uc_packs) await setS('uc_packs', JSON.stringify(DEFAULT_PACKS));
  if (!S.services) await setS('services', JSON.stringify(DEFAULT_SERVICES));
  // Qayta ishga tushganda yarim qolgan UC buyurtmalar — admin tekshiradi (kod ikki marta ishlatilmasin)
  for (const o of await q("SELECT id FROM orders WHERE status = 'processing'")) {
    await q("UPDATE activations SET status = 'unknown', error_msg = 'bot qayta ishga tushdi' WHERE order_id = ? AND status = 'pending' AND tries > 0", [o.id]);
    await toCheck(o.id, 'Bot qayta ishga tushdi — yarim qolgan buyurtma');
  }
  await tg('setMyCommands', { commands: [{ command: 'start', description: 'Bosh menyu' }] });
  startSite({ q, one, pool, now, TOKEN, ADMINS, NEW_SITE, instance: INSTANCE, live: () => siteLive, widget: () => S.login_mode === 'tg', NEWS, packs, services, minTopup, inventory, split, character, upsertUser: upsertSiteUser, createUcOrder, createSvcOrder, createTopup, getS: () => S, fmt });
  setTimeout(checkSite, 3000); setInterval(checkSite, 120_000);
  const me = await tg('getMe');
  console.log(`@${me.result?.username} ishga tushdi, adminlar: ${ADMINS.join(', ')}`);
  let offset = 0;
  for (;;) {
    const r = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
    if (!r.ok) { await sleep(3000); continue; }
    for (const up of r.result) {
      offset = up.update_id + 1;
      (async () => {
        if (up.message && isAdmin(up.message.from?.id) && up.message.reply_to_message && await adminReply(up.message)) return;
        if (up.message) return onMessage(up.message);
        if (up.callback_query) return onCallback(up.callback_query);
      })().catch((e) => console.error('update', e));
    }
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
