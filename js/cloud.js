// Cloud saves: the code, the encryption and the requests (the game's side is in game.js, the server's in server/src/saves.js).
// A cloud code is 100 random bits. The save's address and its encryption key are both worked out from it here, and only
// the address and the encrypted save are sent, so the server can't read a save or find out its code.
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, so it's hard to misread
const CODE_LEN = 20;

export function newCode() {
  return showCode([...crypto.getRandomValues(new Uint8Array(CODE_LEN))].map(b => ABC[b & 31]).join(''));
}
const showCode = s => 'TURTLE-' + s.match(/.{4}/g).join('-');
// What someone typed or pasted -> the code as we show it, or null if it isn't one.
export function readCode(text) {
  let s = String(text || '').toUpperCase().replace(/[\s\-–—]/g, '');
  if (s.startsWith('TURTLE')) s = s.slice(6);
  s = s.replace(/O/g, '0').replace(/[IL]/g, '1');
  return s.length === CODE_LEN && [...s].every(ch => ABC.includes(ch)) ? showCode(s) : null;
}

const toB64 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = b64 => Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
const url64 = bytes => toB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export const newNonce = () => url64(crypto.getRandomValues(new Uint8Array(12)));

async function keysFor(code) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const how = info => ({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('turtle-yard-cloud-1'), info: new TextEncoder().encode(info) });
  const [id, key] = await Promise.all([
    crypto.subtle.deriveBits(how('address'), base, 128),
    crypto.subtle.deriveKey(how('key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  ]);
  return { id: url64(new Uint8Array(id)), key };
}
async function lock(key, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await through(new TextEncoder().encode(text), new CompressionStream('gzip'))));
  const all = new Uint8Array(12 + box.length); all.set(iv); all.set(box, 12);
  return toB64(all);
}
async function unlock(key, data) {
  const all = fromB64(data);
  const zipped = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12));
  return new TextDecoder().decode(await through(zipped, new DecompressionStream('gzip')));
}

// Returns { status, ...reply }; status 0 = couldn't reach the server.
async function ask(url, body) {
  const text = JSON.stringify(body);
  try { // keepalive lets a small save finish uploading while the game is being closed (browsers allow 64 KB)
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: text, keepalive: text.length < 60_000, signal: AbortSignal.timeout?.(20_000), credentials: 'omit', referrerPolicy: 'no-referrer' });
    return { ...(await r.json().catch(() => ({}))), status: r.status };
  } catch { return { status: 0 }; }
}
export async function put(url, code, text, { nonce, prev, first, force }) {
  const { id, key } = await keysFor(code);
  return ask(url, { op: 'put', id, data: await lock(key, text), nonce, prev, first, force });
}
export async function get(url, code, at) { // -> also .text, the save's JSON
  const { id, key } = await keysFor(code);
  const r = await ask(url, { op: 'get', id, at });
  if (r.status === 200) r.text = await unlock(key, r.data);
  return r;
}
export async function call(url, code, op) { // head, list, delete
  return ask(url, { op, id: (await keysFor(code)).id });
}
