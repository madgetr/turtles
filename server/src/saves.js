// Cloud saves: one small Durable Object per save, so saves can't affect each other or the relay.
//
// The game encrypts the save before sending it. The address (16 random-looking bytes) and the encryption key both
// come from the player's cloud code, which never reaches this server: we hold bytes we can't read.
//
// Everything is POST /save with a JSON body { op, id, ... } sent as text/plain, so browsers need no extra
// preflight request and the address never shows up in a URL.
//   put    { data, nonce, prev: [nonces], first, force }  store a save. nonce names this save; prev = the saves this game
//          has put or loaded. If the stored one isn't among them another device wrote it: 409, unless force.
//          first = never stored here before; otherwise a missing save means it was deleted: 410.
//   head   {}        -> { nonce, at }
//   get    { at? }   -> { data, nonce, at } (at = one of the older copies; nonce is always the current save's)
//   list   {}        -> { copies: [at] }, newest first, not counting the current one
//   delete {}        forget the save and its older copies
import { DurableObject } from 'cloudflare:workers';

const ADDR_RE = /^[A-Za-z0-9_-]{22}$/, NONCE_RE = /^[A-Za-z0-9_-]{8,32}$/, DATA_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const MAX_DATA = 600_000; // characters of base64
const COPIES = 5; // older copies: the last save of each of the last few days played, and any save replaced by force
const PUTS_PER_DAY = 400;
const KEEP_DAYS = 365; // a save nobody updates for this long is deleted
const DAY = 86400e3;
const dayOf = at => new Date(at).toISOString().slice(0, 10);

const reply = (status, body, origin) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': origin, vary: 'Origin' },
});

export async function handleSave(req, env, origin) {
  if (req.method !== 'POST') return reply(405, { why: 'method' }, origin);
  const ip = req.headers.get('CF-Connecting-IP') || 'local';
  if (env.SAVE_LIMIT && !(await env.SAVE_LIMIT.limit({ key: ip })).success) return reply(429, { why: 'slow down' }, origin);
  if (+req.headers.get('content-length') > MAX_DATA + 4000) return reply(413, { why: 'too big' }, origin);
  let m; try { m = JSON.parse(await req.text()); } catch { return reply(400, { why: 'bad' }, origin); }
  if (typeof m?.id !== 'string' || !ADDR_RE.test(m.id)) return reply(400, { why: 'bad' }, origin);
  const [status, body] = await env.SAVES.get(env.SAVES.idFromName(m.id)).run(m);
  return reply(status, body, origin);
}

export class SaveSlot extends DurableObject {
  constructor(state, env) { super(state, env); this.state = state; this.sql = state.storage.sql; }
  ready() { // the table is only made when something is stored, so asking about an unknown code stores nothing
    return this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'saves'").toArray().length > 0;
  }
  current() { return this.ready() ? this.sql.exec('SELECT at, nonce, data FROM saves ORDER BY at DESC LIMIT 1').toArray()[0] : undefined; }
  async run(m) {
    const cur = this.current();
    switch (m.op) {
      case 'put': return this.put(m, cur);
      case 'head': return cur ? [200, { nonce: cur.nonce, at: cur.at }] : [404, { why: 'none' }];
      case 'list': return cur ? [200, { copies: this.sql.exec('SELECT at FROM saves WHERE at < ? ORDER BY at DESC', cur.at).toArray().map(r => r.at) }] : [404, { why: 'none' }];
      case 'get': {
        let row = cur;
        if (cur && m.at !== undefined) row = Number.isInteger(m.at) ? this.sql.exec('SELECT at, data FROM saves WHERE at = ?', m.at).toArray()[0] : undefined;
        return row ? [200, { data: row.data, nonce: cur.nonce, at: row.at }] : [404, { why: 'none' }];
      }
      case 'delete': await this.state.storage.deleteAlarm(); await this.state.storage.deleteAll(); return [200, {}];
    }
    return [400, { why: 'bad' }];
  }
  put(m, cur) { // no awaits: two uploads can't interleave
    if (typeof m.data !== 'string' || typeof m.nonce !== 'string' || !NONCE_RE.test(m.nonce)) return [400, { why: 'bad' }];
    if (m.data.length > MAX_DATA) return [413, { why: 'too big' }];
    if (!DATA_RE.test(m.data)) return [400, { why: 'bad' }];
    if (!cur && !m.first) return [410, { why: 'gone' }];
    if (cur?.nonce === m.nonce) return [200, { at: cur.at }]; // sent twice
    const other = !!cur && !(Array.isArray(m.prev) && m.prev.includes(cur.nonce));
    if (other && !m.force) return [409, { why: 'newer', at: cur.at }];
    const now = Math.max(Date.now(), (cur?.at || 0) + 1), day = dayOf(now);
    this.sql.exec('CREATE TABLE IF NOT EXISTS saves (at INTEGER PRIMARY KEY, nonce TEXT NOT NULL, data TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS puts (day TEXT PRIMARY KEY, n INTEGER NOT NULL)');
    if ((this.sql.exec('SELECT n FROM puts WHERE day = ?', day).toArray()[0]?.n || 0) >= PUTS_PER_DAY) return [429, { why: 'slow down' }];
    this.sql.exec('INSERT INTO puts (day, n) VALUES (?, 1) ON CONFLICT (day) DO UPDATE SET n = n + 1', day);
    this.sql.exec('DELETE FROM puts WHERE day < ?', day);
    if (cur && !other && dayOf(cur.at) === day) this.sql.exec('DELETE FROM saves WHERE at = ?', cur.at); // otherwise it stays as an older copy
    this.sql.exec('INSERT INTO saves (at, nonce, data) VALUES (?, ?, ?)', now, m.nonce, m.data);
    this.sql.exec('DELETE FROM saves WHERE at NOT IN (SELECT at FROM saves ORDER BY at DESC LIMIT ?)', COPIES + 1);
    this.state.storage.setAlarm(now + KEEP_DAYS * DAY);
    return [200, { at: now }];
  }
  async alarm() { await this.state.storage.deleteAll(); }
}
