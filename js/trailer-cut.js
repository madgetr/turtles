// The trailer cut: plays the shot list through the trailer scenes and records it to a vertical video.
// trailer.play() previews it on screen; trailer.record() also records (returns { size, type, secs }; the
// file lands in window.__trailerVideo as a Blob and is offered as a download).
// Each shot: load a scene (or keep the last one running), let it play off camera for `pre` seconds,
// then record `dur` seconds with optional camera moves, cues and a caption. Gameplay is never sped up.

const wait = s => new Promise(r => setTimeout(r, s * 1000));
let A, C; // trailer api, game internals

// ---------- where things are ----------
const objOf = k => C.objs.find(o => o.kind === k);
const herd = (ts = C.turtles) => ({ x: ts.reduce((a, t) => a + t.x, 0) / ts.length, y: ts.reduce((a, t) => a + t.y, 0) / ts.length });
function fieldCenter() {
  const ks = Object.keys(C.up.farm?.fields || {}); if (!ks.length) return herd();
  const p = ks.map(k => k.split(',').map(Number)), T = C.TILE;
  return { x: (p.reduce((a, q) => a + q[0], 0) / p.length + 0.5) * T, y: (p.reduce((a, q) => a + q[1], 0) / p.length + 0.5) * T };
}
// crops shoot up from sprouts to ripe over secs (a timelapse of real growing)
function growCrops(secs) {
  const fs = Object.values(C.up.farm.fields), t0 = performance.now();
  const set = k => { for (const f of fs) f.t0 = Date.now() - C.CROPS[f.crop].h * 3600e3 * k; };
  set(0.12);
  const step = () => { const k = Math.min(1, (performance.now() - t0) / (secs * 1000)); set(0.12 + 0.88 * k * k); if (k < 1) requestAnimationFrame(step); else set(1.0001); };
  step();
}

// ---------- the shot list (about 90 s) ----------
const SHOTS = [
  // Act 1: a quiet start
  { scene: 'calm', pre: 0.6, dur: 3.2, cam: () => ({ z: 2.2 }), glide: [{ z: 2.9 }, 3.2], cap: 'Just one little turtle…' },
  { pre: 0, dur: 2.6, at: [[0, () => A.walkIn(2)]], cam: () => ({ z: 1.9 }) },
  { scene: 'crowd', pre: 0.3, dur: 3.4, at: [[0.5, () => A.glide({ ...herd(), z: 0.8 }, 0.9)]], cap: ['…right?', 1.3], flash: true, shake: true },

  // Act 2: the stampede
  { scene: 'stampede', opts: { ripeIn: 3600 }, pre: 0.5, dur: 2.6, cam: () => ({ ...fieldCenter(), z: 1.25 }), at: [[0.1, () => growCrops(2.3)]], cap: 'Plant a garden…' },
  { pre: 0, dur: 2.2, cam: () => ({ ...herd(), z: 1.5 }), cap: '…uh oh.' },
  { pre: 0.6, dur: 3.4, cam: () => { const f = fieldCenter(), h = herd(); return { x: f.x, y: (f.y + h.y) / 2 + 40, z: 0.8 }; }, cap: 'STAMPEDE!', flash: true, shake: true },
  { pre: 3.5, dur: 3.2, cam: () => ({ ...fieldCenter(), z: 1.3 }) },
  { pre: 0, dur: 2.4, cam: () => ({ ...herd(), z: 2 }), glide: [{ z: 2.4 }, 2.4] },
  { pre: 12, dur: 2.6, cam: () => ({ ...fieldCenter(), z: 0.95 }), cap: 'Om nom nom' },
  { scene: 'leftovers', pre: 0.5, dur: 2.4, glide: [{ z: 1.8 }, 2.4], cap: ['Worth it.', 0.6] },

  // Act 3: things to do
  { scene: 'slide', pre: 4.3, dur: 2.8, cap: 'Slides!', flash: true },
  { scene: 'mud', pre: 2.5, dur: 2.4, cap: 'Mud baths' },
  { scene: 'toys', pre: 0.8, dur: 2.8, cam: () => ({ z: 1.15 }), cap: 'Multiball!' },
  { scene: 'pond', pre: 3.5, dur: 2.4, cap: 'Pool party' },
  { scene: 'mirror', pre: 5, dur: 2.4, cam: () => { const m = objOf('mirror'); return { x: m.x, y: m.y + 40, z: 2 }; }, cap: 'Mirror? Rude.' },
  { scene: 'poop', pre: 0.5, dur: 2.4, cap: 'Even the poop pays' },
  { scene: 'fog', pre: 3.5, dur: 2.4, cap: 'Misty strolls' },
  { scene: 'play', pre: 2, dur: 3, cam: () => ({ ...herd(), z: 0.9 }), at: [[0, () => A.toys()]], cap: 'So much to do' },
  { scene: 'lookout', pre: 9, dur: 3, cam: () => { const r = objOf('lookout'); return { x: r.x, y: r.y + 60, z: 0.95 }; }, glide: [{ z: 1.1 }, 3], cap: 'Climb the lookout' },

  // Act 4: pile-ups
  { scene: 'mossbed', pre: 11, dur: 3.2, cam: () => { const b = objOf('mossbed'); return { x: b.x, y: b.y, z: 1.6 }; }, cap: 'Pile-ups', flash: true },
  { scene: 'slab', pre: 0.8, dur: 2.6, cap: 'Sunbathing squad' },
  { scene: 'hut', pre: 7, dur: 2.8, cam: () => { const h = objOf('hut'); return { x: h.x, y: h.y + 80, z: 1.05 }; }, cap: 'Squeeze in!' },
  { scene: 'night', pre: 2.5, dur: 3.2, glide: [{ z: 1 }, 3.2], cap: 'Glow all night' },

  // Act 5: every kind of turtle
  { scene: 'rares', pre: 0.4, dur: 5.2, cam: () => ({ z: 1.5 }), at: [[0.2, () => A.hatch({ color: 'gold' })]], cap: 'Hatch rare turtles', flash: true },
  { pre: 0, dur: 3.4, cam: () => ({ ...herd(), z: 1.2 }), glide: [{ z: 0.75 }, 3.4], cap: '16 colours · spots · stripes · spikes' },
  ...[0, 1, 2, 3, 4].map(i => ({ ...(i ? {} : { scene: 'growth', cap: 'Watch them grow' }), pre: i ? 0 : 0.3, dur: i === 4 ? 1.4 : 0.75, at: [[0, () => A.stage(i)]], cam: () => ({ z: 2.1 }) })),

  // Act 6: finale
  { scene: 'yards', pre: 0.6, dur: 4.4, at: [[0.9, () => A.yard(1)], [1.8, () => A.yard(2)], [2.7, () => A.yard(3)], [3.6, () => A.yard(4)]], cap: 'Build up to five yards', flash: true },
  { pre: 0, dur: 4, title: true },
  { scene: 'late', pre: 0.4, dur: 3.6, cap: ['Wait… where’s lunch?', 1.6] },
];

// ---------- drawing: game canvas + captions + the game's own messages ----------
const OUT_W = 720, OUT_H = 1280;
let out, octx, cap = null, flashT = 0, shake = 0, title = null, running = false;
function setupOut() {
  out = document.createElement('canvas'); out.width = OUT_W; out.height = OUT_H; octx = out.getContext('2d');
  const loop = () => { if (!running) return; drawOut(); requestAnimationFrame(loop); };
  running = true; loop();
}
function drawOut() {
  const g = document.getElementById('c'), c = octx, now = performance.now();
  c.save();
  if (shake > now) c.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
  const s = Math.max(OUT_W / g.width, OUT_H / g.height); // cover the frame
  c.drawImage(g, (OUT_W - g.width * s) / 2, (OUT_H - g.height * s) / 2, g.width * s, g.height * s);
  c.restore();
  const hint = document.getElementById('hint');
  if (hint?.classList.contains('show') && hint.textContent && !title) pill(hint.textContent, OUT_H * 0.82);
  if (cap && now >= cap.t0) caption(cap.text, Math.min(1, (now - cap.t0) / 180));
  if (title) drawTitle(Math.min(1, (now - title) / 500));
  if (flashT > now) { c.fillStyle = `rgba(255,255,255,${(flashT - now) / 160})`; c.fillRect(0, 0, OUT_W, OUT_H); }
}
function fitFont(text, px, maxW, weight = 900) { let size = px; do { octx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`; size -= 2; } while (octx.measureText(text).width > maxW && size > 20); }
function caption(text, k) {
  const c = octx, pop = k < 1 ? 1 + 0.25 * Math.sin(k * Math.PI) : 1;
  c.save(); c.translate(OUT_W / 2, OUT_H * 0.16); c.scale(pop, pop); c.rotate(-0.03);
  fitFont(text, 70, OUT_W - 80); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.lineWidth = 14; c.strokeStyle = '#1f3b12'; c.strokeText(text, 0, 0);
  c.fillStyle = '#fff8dc'; c.fillText(text, 0, 0);
  c.restore();
}
function pill(text, y) {
  const c = octx; c.save(); fitFont(text, 30, OUT_W - 120, 700);
  const w = c.measureText(text).width + 44;
  c.fillStyle = 'rgba(30,40,24,0.82)'; c.beginPath(); c.roundRect((OUT_W - w) / 2, y - 30, w, 60, 30); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, OUT_W / 2, y + 1);
  c.restore();
}
function drawTitle(k) {
  const c = octx; c.save();
  c.fillStyle = `rgba(36,70,26,${0.82 * k})`; c.fillRect(0, 0, OUT_W, OUT_H);
  const pop = 0.6 + 0.4 * (1 - (1 - k) ** 3) + (k < 1 ? 0.12 * Math.sin(k * Math.PI) : 0);
  c.translate(OUT_W / 2, OUT_H * 0.45); c.scale(pop, pop); c.globalAlpha = k;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  for (const [t, y, px] of [['TURTLE', -70, 150], ['YARD', 80, 170]]) {
    c.font = `900 ${px}px system-ui, "Segoe UI", sans-serif`;
    c.lineWidth = 22; c.strokeStyle = '#173009'; c.strokeText(t, 0, y);
    c.fillStyle = '#ffd84a'; c.fillText(t, 0, y);
  }
  c.font = '700 40px system-ui, "Segoe UI", sans-serif'; c.fillStyle = '#fff8dc'; c.fillText('Hatch · Raise · Collect', 0, 220);
  c.restore();
}

// ---------- running the cut ----------
async function runShots(rec) {
  for (const sh of SHOTS) {
    if (sh.scene) A.scene(sh.scene, sh.opts);
    if (sh.pre) await wait(sh.pre);
    if (sh.cam) { const p = sh.cam(); A.cam(p.x, p.y, p.z); }
    cap = sh.cap ? (Array.isArray(sh.cap) ? { text: sh.cap[0], t0: performance.now() + sh.cap[1] * 1000 } : { text: sh.cap, t0: performance.now() + 120 }) : null;
    if (sh.flash) flashT = performance.now() + 160;
    if (sh.shake) shake = performance.now() + 500;
    title = sh.title ? performance.now() : null;
    if (sh.glide) A.glide(sh.glide[0], sh.glide[1]);
    for (const [t, fn] of sh.at || []) setTimeout(fn, t * 1000);
    rec?.resume();
    await wait(sh.dur);
    rec?.pause();
  }
  cap = null; title = null;
}

export async function play(api, ctx) { A = api; C = ctx; A.clean(true); setupOut(); document.body.appendChild(out); Object.assign(out.style, { position: 'fixed', inset: 0, height: '100vh', zIndex: 10000, margin: 'auto' }); try { await runShots(null); } finally { running = false; out.remove(); } }

export async function record(api, ctx, o = {}) {
  A = api; C = ctx; A.clean(true); setupOut();
  const type = [...(o.webm ? [] : ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/mp4']), 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(out.captureStream(30), { mimeType: type, videoBitsPerSecond: o.bitrate || 8e6 }), parts = [];
  rec.ondataavailable = e => e.data.size && parts.push(e.data);
  const done = new Promise(r => { rec.onstop = r; });
  drawOut(); await wait(0.2); // a real first frame, not black
  rec.start(1000); rec.pause();
  const t0 = performance.now();
  await runShots(rec);
  rec.stop(); await done; running = false;
  const blob = new Blob(parts, { type: type.split(';')[0] });
  window.__trailerVideo = blob;
  if (o.download !== false) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'turtle-yard-trailer.' + (type.includes('mp4') ? 'mp4' : 'webm'); a.click(); }
  return { size: blob.size, type, wall: Math.round((performance.now() - t0) / 1000), secs: +SHOTS.reduce((a, s) => a + s.dur, 0).toFixed(1) };
}
