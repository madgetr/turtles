// Cloud save check against a running relay: node test/saves.test.mjs [http://127.0.0.1:8787]
const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const ok = (c, msg) => { if (!c) throw new Error('FAIL ' + msg); console.log('ok -', msg); };
const b64url = n => Buffer.from(crypto.getRandomValues(new Uint8Array(n))).toString('base64url');
async function raw(body, { origin = 'http://localhost:5200', method = 'POST' } = {}) {
  const r = await fetch(BASE + '/save', { method, headers: { Origin: origin, 'content-type': 'text/plain' }, body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  let j = {}; const t = await r.text(); try { j = JSON.parse(t); } catch { }
  return { s: r.status, h: r.headers, ...j };
}
const id = b64url(16), post = (op, more) => raw({ op, id, ...more });

ok((await post('head')).s === 404, 'unknown save is 404');
ok((await post('get')).s === 404, 'cannot get an unknown save');
ok((await post('put', { data: 'AAAA', nonce: 'nonce-none', prev: ['old-nonce'] })).s === 410, 'updating a deleted save says gone');
const p1 = await post('put', { data: 'AAAA', nonce: 'nonce-one', prev: [], first: true });
ok(p1.s === 200 && p1.at > 0 && p1.h.get('access-control-allow-origin') === 'http://localhost:5200', 'first save stored, CORS allowed');
const g1 = await post('get'); ok(g1.data === 'AAAA' && g1.nonce === 'nonce-one', 'save comes back');
ok((await post('put', { data: 'AAAA', nonce: 'nonce-one', prev: [] })).at === p1.at, 'resending the same save is harmless');
ok((await post('put', { data: 'BBBB', nonce: 'nonce-two', prev: ['nonce-one'] })).s === 200, 'same device updates');
ok((await post('list')).copies.length === 0, 'updates within a day keep no copies');
ok((await post('put', { data: 'CCCC', nonce: 'nonce-three', prev: ['nonce-one', 'nonce-two'] })).s === 200, 'update after a lost reply is accepted');
ok((await post('put', { data: 'DDDD', nonce: 'other-one', prev: ['nonce-one'] })).s === 409, 'a newer save from another device is not replaced');
ok((await post('put', { data: 'DDDD', nonce: 'other-one', prev: [], first: true })).s === 409, 'a first save cannot replace an existing one');
ok((await post('get')).data === 'CCCC', 'the save is unchanged after refusals');
ok((await post('put', { data: 'DDDD', nonce: 'other-one', prev: [], force: true })).s === 200, 'force replaces it');
const l = await post('list'); ok(l.copies.length === 1, 'and the replaced save is kept as a copy');
const old = await post('get', { at: l.copies[0] }); ok(old.data === 'CCCC' && old.nonce === 'other-one', 'older copy can be read');
for (let i = 0; i < 8; i++) await post('put', { data: 'EEEE', nonce: 'force-nonce-' + i, prev: [], force: true });
ok((await post('list')).copies.length === 5, 'only 5 older copies are kept');
ok((await raw({ op: 'get', id: b64url(16) })).s === 404, 'other addresses see nothing');
ok((await post('put', { data: 'A'.repeat(600_004), nonce: 'nonce-big', prev: ['force-nonce-7'] })).s === 413, 'too big is refused');
ok((await post('put', { data: '<b>not base64</b>', nonce: 'nonce-bad', prev: ['force-nonce-7'] })).s === 400, 'only base64 is stored');
ok((await post('put', { data: 'A'.repeat(500_000), nonce: 'nonce-500k', prev: ['force-nonce-7'] })).s === 200, 'a 500 KB save fits');
ok((await raw({ op: 'get', id: '../../x' })).s === 400, 'bad address refused');
ok((await raw('nonsense')).s === 400, 'bad body refused');
ok((await raw(null, { method: 'GET' })).s === 405, 'GET refused');
ok((await raw({ op: 'get', id }, { origin: 'https://evil.example' })).s === 403, 'bad origin refused');
ok((await post('delete')).s === 200 && (await post('get')).s === 404, 'delete forgets it');
ok((await post('put', { data: 'AAAA', nonce: 'nonce-late', prev: ['nonce-500k'] })).s === 410, 'a late update does not bring it back');
let slow = 0; for (let i = 0; i < 70; i++) if ((await post('head')).s === 429) slow++;
ok(slow > 0, 'requests are rate limited');
console.log('all cloud save checks passed');
