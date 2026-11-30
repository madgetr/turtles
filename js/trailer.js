// Trailer sandbox (index.html?trailer): prepares yards for filming the trailer shots.
// Commands only set up a starting state the game could reach anyway (bought items, turtles,
// stats, crops close to ripe, time of day) plus camera moves. After that the normal game runs it:
// turtles decide for themselves, and nothing is ever saved over your real yard.
//
// In the console:  trailer.scene('stampede')   trailer.help()
// Keys: 1-9/0/-/= scenes · C clean screen · P panel · R ripen crops · Z zoom out · T throw toys · W walk in · H hatch

let C; // game internals (see game.js)
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const now = () => Date.now();

// A spread of looks: every colour once, with patterns and spikes mixed in so no two match.
const LOOKS = [
  { color: 'normal' }, { color: 'red', pattern: 'spots' }, { color: 'teal', pattern: 'stripes' }, { color: 'yellow' },
  { color: 'purple', spikes: true }, { color: 'charcoal' }, { color: 'pink', pattern: 'spots' }, { color: 'orange', pattern: 'stripes' },
  { color: 'green', spikes: true }, { color: 'navy' }, { color: 'pale', pattern: 'spots' }, { color: 'olive', pattern: 'stripes' },
  { color: 'blue' }, { color: 'dark', spikes: true }, { color: 'albino' }, { color: 'gold' },
];
const RARE_LOOKS = [
  { color: 'gold' }, { color: 'albino' }, { color: 'pink', pattern: 'spots' }, { color: 'purple', spikes: true }, { color: 'charcoal', pattern: 'stripes' },
  { color: 'green', spikes: true, pattern: 'spots' }, { color: 'navy', pattern: 'stripes' }, { color: 'red', spikes: true }, { color: 'teal', pattern: 'spots' },
];
const morph = l => ({ color: l.color || 'normal', pattern: l.pattern || '', spikes: !!l.spikes });
let lookI = 0;
const nextLook = () => LOOKS[lookI++ % LOOKS.length];

// Ages: dealt from a shuffled set of every life stage, so each scene has hatchlings through adults side by side.
const AGES = [[0.02, 0.1], [0.17, 0.33], [0.43, 0.63], [0.72, 0.92], [1, 1]]; // Hatchling, Baby, Juvenile, Young adult, Adult (see STAGES in game.js)
let ageBag = [];
function nextAge() {
  if (!ageBag.length) ageBag = AGES.map(a => a).sort(() => Math.random() - 0.5);
  const [lo, hi] = ageBag.pop(); return rand(lo, hi);
}

// ---------- building blocks ----------
const dims = yi => { const m = C.YARDS[yi].m; return { w: Math.round(C.base.w * m), h: Math.round(C.base.h * m) }; };
const TILE = () => C.TILE;

// a packed turtle (same shape as a saved one)
function turtle(o = {}) {
  const { look, st, traits, ...rest } = o;
  const t = C.makeTurtle({
    growth: nextAge(), a: rand(-3.1, 3.1), morph: morph(look || nextLook()), ...rest,
    st: { hunger: 92, thirst: 92, happy: 85, clean: 100, health: 100, social: 90, energy: 95, warm: 95, ...(st || {}) },
    traits: { ...(traits || {}) },
  });
  return C.packTurtle(t);
}
function paint(ground, x0, y0, x1, y1, type) { // world rect -> painted tiles
  const T = TILE();
  for (let c = Math.floor(x0 / T); c <= Math.floor(x1 / T); c++) for (let r = Math.floor(y0 / T); r <= Math.floor(y1 / T); r++) ground[`${c},${r}`] = type;
}
const deco = (type, x, y) => ({ kind: 'deco', type, seed: Math.random(), x, y });
const obj = (kind, x, y, rot) => ({ kind, x, y, ...(rot ? { rot } : {}) });

// a packed yard. yi = yard size (0 Small .. 4 Giant). Turtle count is held to what that yard fits.
function yard(yi, o = {}) {
  const { w, h } = dims(yi), fits = C.YARDS[yi].fits;
  let ts = o.turtles || [];
  if (ts.length > fits) { console.warn(`[trailer] a ${C.YARDS[yi].name} yard fits ${fits} turtles; dropped ${ts.length - fits}`); ts = ts.slice(0, fits); }
  const ground = o.ground || {};
  if (o.grass !== false) { // a grassy yard with a sandy border reads better on camera than all sand
    const g = {}; paint(g, 60, 60, w - 60, h - 60, 'grass'); for (const k in g) if (!(k in ground)) ground[k] = g[k];
  }
  return {
    name: o.name || 'Trailer', t: now(), turtles: ts, sel: 0, poops: o.poops || [], level: 1, foods: [],
    up: { yard: yi, bowl: o.bowl ?? (yi >= 3 ? 3 : yi >= 1 ? 2 : 0), feeder: 0, garden: 0, size: o.size || {}, birds: o.birds || 0, lily: o.lily || 0, bugs: o.bugs || 0, ...(o.farm ? { farm: o.farm } : {}) },
    objs: o.objs || [], plots: [], ground,
    bowlPos: o.bowlPos || { x: w - 70, y: 70 }, cam: o.cam || { x: w / 2, y: h / 2, z: 1 },
  };
}
const SHARED = { toys: ['ball', 'bell', 'treat', 'beach'], toy: 'ball', vet: 1, brushes: ['sand'] };

// after a yard loads: things that aren't saved (what a turtle is busy doing right now)
const busy = (t, kind, secs, on) => { t.rest = { kind, t: secs, ...(on ? { on } : {}) }; };

// ---------- scenes ----------
// Each returns { yards: [packed], idx, hour, after(turtles) }.
const SCENES = {
  calm: { key: '1', desc: 'Cold open: one hatchling basking on a rock. Then W walks two more in, Z zooms out.', build() {
    const { w, h } = dims(1), cx = w / 2, cy = h / 2;
    return { hour: 10, yards: [yard(1, {
      objs: [obj('rock', cx, cy), deco('sunflower', cx - 95, cy - 50), deco('flowers', cx + 80, cy + 60), deco('flowers', cx - 70, cy + 80), deco('shell', cx + 60, cy - 70), deco('tree', cx + 140, cy - 260)],
      turtles: [turtle({ growth: 0.05, x: cx, y: cy, a: -1.2, look: { color: 'normal' }, traits: { friendly: 0.95 } })],
      cam: { x: cx, y: cy, z: 2.6 },
    })], after: ts => busy(ts[0], 'bask', 30, 'rock') };
  } },

  crowd: { key: '2', desc: 'The "…right?" reveal: tight on one hatchling, the other 9 just out of frame. Press Z.', build() {
    const { w, h } = dims(4), cx = w / 2, cy = h / 2, ts = [turtle({ growth: 0.05, x: cx, y: cy, a: -1.57, look: { color: 'normal' } })];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + rand(-0.2, 0.2), d = rand(230, 330); ts.push(turtle({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 1.3, a: a + Math.PI })); }
    return { hour: 11, yards: [yard(4, {
      objs: [deco('tree', cx - 420, cy - 500), deco('tree', cx + 450, cy + 420), obj('pond', cx + 400, cy - 380), deco('sunflower', cx - 160, cy + 380), deco('flowers', cx + 200, cy + 300), obj('rock', cx - 380, cy + 300)],
      turtles: ts, cam: { x: cx, y: cy, z: 3 },
    })], after: ts => { for (const t of ts.slice(1)) t.a = Math.atan2(cy - t.y, cx - t.x); } }; // everyone's facing the little one
  } },

  stampede: { key: '3', desc: '50 crops ripen in 4 s. Ten hungry, speedy turtles waiting at the far end come running.', build(o = {}) {
    const { w, h } = dims(4), T = TILE(), fields = {}, ground = {}, ripeIn = (o.ripeIn ?? 4) * 1000;
    const c0 = Math.floor(w / 2 / T) - 5, r0 = 14, crops = ['corn', 'carrot', 'pumpkin', 'carrot', 'corn'];
    for (let c = c0; c < c0 + 10; c++) for (let r = r0; r < r0 + 5; r++) {
      const crop = crops[r - r0], k = `${c},${r}`; ground[k] = 'soil';
      fields[k] = { crop, t0: now() - C.CROPS[crop].h * 3600e3 + ripeIn + rand(0, 600) };
    }
    const fx = (c0 + 5) * T, fy = (r0 + 2.5) * T, ts = [];
    for (let i = 0; i < 10; i++) ts.push(turtle({ x: fx + (i - 4.5) * 75 + rand(-15, 15), y: fy + 480 + rand(-50, 50), a: -1.57 + rand(-0.3, 0.3),
      st: { hunger: 40, thirst: 98 }, traits: { appetite: 0.95, speed: rand(0.8, 1), playful: 0.2, curious: 0.1 } }));
    return { hour: 12, yards: [yard(4, {
      ground, farm: { fields, hives: [{ x: fx - 300, y: fy - 40, t0: now() }, { x: fx + 300, y: fy - 20, t0: now() }], seeds: {} },
      objs: [obj('log', fx - 300, fy + 260, Math.PI / 2), deco('sunflower', fx - 240, fy - 150), deco('sunflower', fx + 240, fy - 150), deco('tree', fx + 520, fy + 300), deco('bush', fx - 480, fy + 520)],
      turtles: ts, cam: { x: fx, y: fy + 260, z: 0.75 },
    })], after: ts => ts.forEach(t => { t.idleT = ripeIn / 1000 + 5; t.a = -1.57 + rand(-0.15, 0.15); }) }; // everyone waits, staring at the field, until it ripens
  } },

  leftovers: { key: '4', desc: 'Aftermath: a bare field, one pumpkin left, chubby full turtles dozing beside it.', build() {
    const { w, h } = dims(1), T = TILE(), ground = {}, fields = {}, cx = w / 2, cy = h / 2;
    const c0 = Math.floor(cx / T) - 3, r0 = Math.floor(cy / T) - 1;
    for (let c = c0; c < c0 + 6; c++) for (let r = r0; r < r0 + 3; r++) ground[`${c},${r}`] = 'soil';
    const pk = `${c0 + 3},${r0 + 1}`; fields[pk] = { crop: 'pumpkin', t0: now() - 5 * 3600e3 };
    const ts = [];
    for (let i = 0; i < 5; i++) ts.push(turtle({ x: cx + rand(-150, 150), y: cy + (i % 2 ? -1 : 1) * rand(90, 150), chub: rand(0.8, 1), st: { hunger: 100, energy: 20 }, traits: { appetite: 0 } }));
    return { hour: 15, yards: [yard(1, { ground, farm: { fields, hives: [], seeds: {} }, turtles: ts, cam: { x: cx, y: cy, z: 1.5 } })], after: ts => ts.forEach(t => busy(t, 'sleep', 60)) };
  } },

  play: { key: '5', desc: 'Busy playground: pond with frogs, slide, mud pit, mirror, log tunnel, all four toys out.', build() {
    const { w, h } = dims(2), cx = w / 2, cy = h / 2, ts = [];
    for (let i = 0; i < 7; i++) ts.push(turtle({ x: cx + rand(-250, 250), y: cy + rand(-300, 300), traits: { playful: rand(0.85, 1), curious: rand(0.7, 1), speed: rand(0.5, 0.9) }, st: { social: 95 } }));
    return { hour: 11, yards: [yard(2, { lily: 3, birds: 2,
      objs: [obj('pond', cx + 180, cy - 380), obj('slide', cx - 200, cy - 180), obj('mud', cx + 200, cy + 120), obj('mirror', cx - 260, cy + 220), obj('log', cx, cy + 420), obj('birdfeeder', cx - 300, cy - 480), deco('umbrella', cx + 330, cy + 380), deco('tree', cx - 330, cy + 560)],
      turtles: ts, cam: { x: cx, y: cy, z: 0.8 },
    })], after: () => setTimeout(() => api.toys(), 400) };
  } },

  slide: { desc: 'One playful turtle going down the slide again and again. "Wheee!" (Two at once jam at the ladder in the game itself.)', build: () => solo('slide', { playful: 1, speed: 0.95 }, { n: 1, z: 1.1, after: ts => { const go = () => { slideRun(ts[0]); later(3, go); }; later(0.3, go); } }) },
  mud: { desc: 'Big mud pit and four playful turtles rolling in it. Wash them with the brush.', build: () => solo('mud', { playful: 1, curious: 0.6 }, { size: { mud: 1 }, after: ts => ts.forEach((t, i) => { if (i < 2) t.mud = 1; t.idleT = 0.3 + i * 2.5; }) }) },
  mirror: { desc: 'Mirror with grumpy and curious turtles. The grumpy ones glare at it.', build: () => solo('mirror', { curious: 1, friendly: 0.05 }) },
  pond: { desc: 'Pond with lily pads and a frog chorus, swimmers going in and out.', build: () => solo('pond', { playful: 1 }, { lily: 3 }) },
  fog: { desc: 'Fog machine: a misty stroll (best at dusk, when it glows).', build: () => solo('fog', { playful: 0.9, curious: 0.9 }, { hour: 19 }) },
  toys: { desc: 'All four toys thrown in: ball, bell ball, treat ball, beach ball. T throws them again.', build: () => solo(null, { playful: 1, speed: 0.8 }, { after: () => setTimeout(() => api.toys(), 400) }) },
  poop: { desc: 'A messy yard: poop everywhere. Tap poop to clean it up for stars.', build() {
    const { w, h } = dims(1), cx = w / 2, cy = h / 2, poops = [];
    for (let i = 0; i < 10; i++) poops.push({ x: cx + rand(-120, 120), y: cy + rand(-200, 200), s: rand(0.85, 1.15), born: 1 });
    return { hour: 13, yards: [yard(1, { poops, turtles: [0, 1, 2, 3].map(() => turtle({ x: cx + rand(-150, 150), y: cy + rand(-200, 200), st: { clean: 45 } })), cam: { x: cx, y: cy, z: 1.3 } })] };
  } },
  sick: { desc: 'One turtle has caught a bug. The vet kit is owned: tap the turtle to cure it.', build() {
    const { w, h } = dims(1), cx = w / 2, cy = h / 2, sick = turtle({ x: cx, y: cy, st: { health: 30, happy: 40, energy: 30 } });
    sick.st.ill = now() + 2 * 3600e3; sick.st.illNext = sick.st.ill + 48 * 3600e3;
    return { hour: 14, yards: [yard(1, { turtles: [sick, turtle({ x: cx - 120, y: cy + 100 }), turtle({ x: cx + 120, y: cy - 90 })], cam: { x: cx, y: cy, z: 1.8 } })] };
  } },
  lookout: { key: '6', desc: 'Lookout rock (needs a Huge yard): eight curious turtles climb up for the view.', build() {
    const { w, h } = dims(3), cx = w / 2, cy = h / 2, ts = [];
    for (let i = 0; i < 8; i++) ts.push(turtle({ x: cx + rand(-260, 260), y: cy + rand(170, 300), a: -1.57, traits: { curious: rand(0.9, 1), speed: 0.1 }, st: { social: 95 } }));
    return { hour: 8, yards: [yard(3, { objs: [obj('lookout', cx, cy - 60), deco('tree', cx - 420, cy - 320), deco('tree', cx + 430, cy + 300)], turtles: ts, cam: { x: cx, y: cy, z: 0.75 } })] };
  } },

  mossbed: { key: '7', desc: 'Pile-up: three turtles already asleep on the moss bed, three sleepy ones heading over.', build() {
    const { w, h } = dims(2), cx = w / 2, cy = h / 2, ts = [];
    for (let i = 0; i < 3; i++) ts.push(turtle({ x: cx + (i - 1) * 40 + rand(-8, 8), y: cy + rand(-15, 15), st: { energy: 5, social: 20 } }));
    for (let i = 0; i < 3; i++) ts.push(turtle({ x: cx + (i - 1) * 220 + rand(-30, 30), y: cy + (i % 2 ? -1 : 1) * rand(190, 240), st: { energy: 8, social: 20 } }));
    return { hour: 21, yards: [yard(2, { objs: [obj('mossbed', cx, cy), obj('lamp', cx + 150, cy - 100), deco('lantern', cx - 160, cy + 80), deco('crystal', cx + 120, cy + 120)], turtles: ts, cam: { x: cx, y: cy, z: 1.2 } })],
      after: ts => { ts.slice(0, 3).forEach(t => busy(t, 'sleep', 120)); ts.slice(3).forEach((t, i) => { t.idleT = 0.4 + i * 0.9; }); } }; // the sleepy three decide on bed almost at once
  } },
  slab: { key: '8', desc: 'Sunbathers: a row of turtles basking on the sunning slab at noon, more wandering over.', build() {
    const { w, h } = dims(2), cx = w / 2, cy = h / 2, ts = [];
    for (let i = 0; i < 5; i++) ts.push(turtle({ x: cx + (i - 2) * 58, y: cy + rand(-6, 6), a: -1.57, traits: { speed: 0 } }));
    for (let i = 0; i < 2; i++) ts.push(turtle({ x: cx + rand(-250, 250), y: cy + rand(200, 320), traits: { speed: 0 } }));
    return { hour: 13, yards: [yard(2, { objs: [obj('slab', cx, cy), deco('umbrella', cx + 210, cy - 60), deco('cactus', cx - 220, cy - 40)], turtles: ts, cam: { x: cx, y: cy, z: 1.4 } })],
      after: ts => ts.slice(0, 5).forEach(t => busy(t, 'bask', 25, 'slab')) };
  } },
  hut: { key: '9', desc: 'Getting chilly at dusk: ten cold turtles all pile into the turtle lodge.', build() {
    const { w, h } = dims(4), cx = w / 2, cy = h / 2, ts = [];
    for (let i = 0; i < 10; i++) ts.push(turtle({ x: cx + rand(-300, 300), y: cy + rand(120, 300), st: { warm: 35, energy: 40 }, traits: { friendly: 0.3 } }));
    return { hour: 19.5, yards: [yard(4, { size: { hut: 2 }, objs: [obj('hut', cx, cy - 80), deco('lantern', cx - 200, cy), deco('lantern', cx + 200, cy)], turtles: ts, cam: { x: cx, y: cy + 100, z: 0.8 } })] };
  } },
  night: { key: '0', desc: 'Night: lanterns, a glowing crystal, heat rock, heat lamp, fireflies and a frog chorus.', build() {
    const { w, h } = dims(2), cx = w / 2, cy = h / 2, ts = [];
    for (let i = 0; i < 7; i++) ts.push(turtle({ x: cx + rand(-280, 280), y: cy + rand(-300, 300), st: { warm: 40, energy: 50 } }));
    return { hour: 22.5, yards: [yard(2, { lily: 3,
      objs: [obj('pond', cx + 160, cy - 400), obj('heatrock', cx - 160, cy + 80), obj('lamp', cx + 170, cy + 150), obj('fog', cx - 250, cy - 300),
        deco('lantern', cx - 300, cy - 100), deco('lantern', cx + 300, cy - 120), deco('lantern', cx, cy + 420), deco('crystal', cx - 40, cy - 160), deco('amethyst', cx + 60, cy + 330)],
      turtles: ts, cam: { x: cx, y: cy, z: 0.8 },
    })] };
  } },

  rares: { key: '-', desc: 'Rare collection: golden, albino, pink, violet, jet black... H hatches one more with the in-game rare banner.', build() {
    const { w, h } = dims(4), cx = w / 2, cy = h / 2;
    const ts = RARE_LOOKS.map((look, i) => { const a = (i / 9) * 6.28; return turtle({ look, x: cx + Math.cos(a) * 200, y: cy + Math.sin(a) * 240 }); });
    return { hour: 10, yards: [yard(4, {
      objs: [deco('idol', cx, cy - 40), deco('pearl', cx - 70, cy + 40), deco('crystal', cx + 80, cy + 30), deco('rainbow', cx, cy - 330), deco('amethyst', cx - 300, cy - 200), deco('obsidian', cx + 300, cy - 200), deco('flowers', cx - 260, cy + 280), deco('mushrooms', cx + 260, cy + 280)],
      turtles: ts, cam: { x: cx, y: cy, z: 1.1 },
    })] };
  } },
  growth: { key: '=', desc: 'One turtle for the growth montage. trailer.stage(0..4) sets Hatchling → Adult between cuts.', build() {
    const { w, h } = dims(0), cx = w / 2, cy = h / 2;
    return { hour: 10, yards: [yard(0, { objs: [obj('rock', cx, cy + 10), deco('flowers', cx - 90, cy - 60)], turtles: [turtle({ growth: 0, x: cx, y: cy, a: -1.57, look: { color: 'teal', pattern: 'spots' } })], cam: { x: cx, y: cy, z: 2.4 } })],
      after: ts => busy(ts[0], 'bask', 600, 'rock') };
  } },

  late: { desc: 'Stinger: the slowpoke finally reaches the garden. Every crop is gone.', build() {
    const { w, h } = dims(1), T = TILE(), ground = {}, cx = w / 2, cy = h / 2;
    const c0 = Math.floor(cx / T) - 3, r0 = Math.floor(cy / T) - 2;
    for (let c = c0; c < c0 + 6; c++) for (let r = r0; r < r0 + 3; r++) ground[`${c},${r}`] = 'soil';
    const t = turtle({ growth: 0.5, x: cx + 40, y: cy + 230, a: -1.57, look: { color: 'olive', pattern: 'stripes' }, traits: { speed: 0 } });
    return { hour: 16, yards: [yard(1, { ground, farm: { fields: {}, hives: [], seeds: {} }, turtles: [t], cam: { x: cx, y: cy + 40, z: 1.6 } })],
      after: ts => { ts[0].userTarget = { x: cx + 10, y: cy - 10 }; } };
  } },

  yards: { desc: 'Five yards (the most you can build) for the swipe-across finale. trailer.yard(0..4) or swipe.', build() {
    const list = ['crowd', 'play', 'stampede', 'night', 'rares'].map((n, i) => { const y = SCENES[n].build({ ripeIn: -1 }).yards[0]; y.name = ['Home', 'Playground', 'Farm', 'Glow Garden', 'Treasure Yard'][i]; y.cam = { x: dims(y.up.yard).w / 2, y: dims(y.up.yard).h / 2, z: 0.55 }; return y; });
    return { hour: 12, yards: list };
  } },
};

// the route the game itself uses when a turtle picks the slide (see pickOuting): walk to the low end, climb, slide down
function slideRun(t) {
  const sl = C.objs.find(o => o.kind === 'slide'); if (!sl || t.rest || t.sliding || t.outing) return; // busy: let it finish
  const h = 75; t.outing = { route: [{ x: sl.x - h - 30, y: sl.y }, { x: sl.x - h + 4, y: sl.y }, { x: sl.x + h - 10, y: sl.y }], then: 'slide' };
}
// run fn after secs, unless another scene has been loaded since
let sceneId = 0;
function later(secs, fn) { const at = sceneId; setTimeout(() => { if (sceneId === at) fn(); }, secs * 1000); }

// one structure, a few turtles whose traits pull them to it, camera tight on it
function solo(kind, traits, o = {}) {
  const yi = o.yi ?? 1, { w, h } = dims(yi), cx = w / 2, cy = h / 2, n = o.n ?? (kind === 'mud' ? 4 : 3);
  const ts = Array.from({ length: n }, () => turtle({ x: cx + rand(-130, 130), y: cy + rand(-170, 170), traits: { ...traits }, st: { social: 95 } }));
  return { hour: o.hour ?? 11, yards: [yard(yi, { lily: o.lily, size: o.size, objs: kind ? [obj(kind, cx, cy - 30)] : [], turtles: ts, cam: { x: cx, y: cy, z: o.z ?? 1.4 } })], after: o.after };
}

// ---------- camera ----------
let camAnim = null;
function glide(to, secs) { // ease the camera to { x, y, z } over secs
  const from = { x: C.cam.x, y: C.cam.y, z: C.cam.z }, t0 = performance.now(), id = {};
  camAnim = id;
  const step = () => {
    if (camAnim !== id) return;
    const k = Math.min(1, (performance.now() - t0) / (secs * 1000)), e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    C.cam.x = from.x + ((to.x ?? from.x) - from.x) * e; C.cam.y = from.y + ((to.y ?? from.y) - from.y) * e; C.cam.z = from.z + ((to.z ?? from.z) - from.z) * e;
    C.clampCam();
    if (k < 1) requestAnimationFrame(step);
  };
  step();
}

// ---------- commands ----------
let current = null;
const api = {
  scenes: SCENES,
  help() {
    console.log('%cTurtle Yard trailer sandbox', 'font-weight:bold;font-size:14px');
    for (const [n, s] of Object.entries(SCENES)) console.log(`${s.key ? `[${s.key}] ` : '    '}trailer.scene('${n}')  ${s.desc}`);
    console.log(`Camera: trailer.cam(x, y, z) · trailer.glide({x, y, z}, secs) · trailer.zoomOut(secs) · trailer.follow()
Cues: trailer.ripen() · trailer.toys() · trailer.walkIn(n) · trailer.hatch(look) · trailer.stage(0-4) · trailer.hour(h) · trailer.yard(i)
Screen: trailer.clean(true/false) [C] · trailer.panel() [P]`);
  },
  scene(name, opts) {
    const s = SCENES[name]; if (!s) return console.warn(`[trailer] no scene "${name}". trailer.help() lists them.`);
    ageBag = []; // a fresh mix of ages for every scene
    const built = s.build(opts);
    camAnim = null;
    C.loadWorld(built.yards, built.idx || 0, SHARED);
    C.setHour(built.hour ?? null);
    C.setPicked(false);
    for (const t of C.turtles) if (!t.rest && !t.userTarget) t.idleT = rand(0.3, 2.5); // get going right away instead of standing around first
    current = name; sceneId++;
    built.after?.(C.turtles);
    renderPanel();
    return s.desc;
  },
  ripen() { const F = C.up.farm; if (!F) return; for (const f of Object.values(F.fields)) f.t0 = now() - C.CROPS[f.crop].h * 3600e3; },
  toys() { const { x, y } = C.cam, r = 70 / Math.max(0.5, C.cam.z); ['ball', 'bell', 'treat', 'beach'].forEach((k, i) => { const a = i * 1.57 + 0.6; C.throwToy(k, x + Math.cos(a) * r, y + Math.sin(a) * r); }); },
  walkIn(n = 1) { // turtles stroll in from just off screen to the middle of the shot, as if called over
    const fits = C.YARDS[C.up.yard].fits;
    for (let i = 0; i < n; i++) {
      if (C.turtles.length >= Math.min(fits, C.MAX_TURTLES)) { console.warn(`[trailer] this yard fits ${fits} turtles`); break; }
      const side = i % 2 ? 1 : -1, half = C.base.w / 2 / C.cam.z;
      const t = C.makeTurtle({ growth: nextAge(), morph: morph(nextLook()), x: C.cam.x + side * (half + 40), y: C.cam.y + rand(-60, 60), a: side > 0 ? Math.PI : 0, st: { social: 95, energy: 95, hunger: 95, thirst: 95 } });
      t.x = Math.max(35, Math.min(C.YW - 35, t.x));
      t.userTarget = { x: C.cam.x + side * rand(45, 90), y: C.cam.y + rand(-40, 40) };
      C.addTurtle(t);
    }
  },
  hatch(look) { // a new hatchling arrives with the normal hatch effects and the rare banner
    if (C.turtles.length >= Math.min(C.YARDS[C.up.yard].fits, C.MAX_TURTLES)) return console.warn('[trailer] yard is full');
    look = look || pick([{ color: 'gold' }, { color: 'albino' }, { color: 'pink', pattern: 'spots' }, { color: 'purple', spikes: true }]);
    const t = C.makeTurtle({ name: C.randomName(), growth: 0, tint: C.pickTint(C.turtles), x: C.cam.x + rand(-40, 40), y: C.cam.y + rand(-30, 30), a: rand(-3, 3), morph: morph(look) });
    C.addTurtle(t);
    C.emit(t.x, t.y, 'sparkle', 12); C.emit(t.x, t.y - 10, 'heart', 3); C.snd.play('hatch');
    C.say(`Welcome, ${t.name}! 🥚`, 2600);
    C.announceMorph(t); // the rare banner and fanfare follow a moment later, as in the game
    return t.name;
  },
  stage(i) { const g = [0, 0.15, 0.4, 0.7, 1][Math.max(0, Math.min(4, i | 0))], t = C.sel; t.growth = g; t.S = C.sizeFor(g); C.use(t); C.resetFeet(); C.use(C.sel); },
  hour(h) { C.setHour(h); },
  info() { return { scene: current, turtles: C.turtles.length, toys: C.balls.map(b => `${b.toy}@${Math.round(b.x)},${Math.round(b.y)}`), cam: { ...C.cam } }; },
  yard(i) { C.switchYard(i); C.setPicked(false); },
  cam(x, y, z) { camAnim = null; Object.assign(C.cam, { x: x ?? C.cam.x, y: y ?? C.cam.y, z: z ?? C.cam.z }); C.clampCam(); },
  glide,
  play: () => import('./trailer-cut.js').then(m => m.play(api, C)), // preview the whole trailer cut on screen
  record: o => import('./trailer-cut.js').then(m => m.record(api, C, o)), // record it to turtle-yard-trailer.mp4 (.webm where MP4 recording isn't supported)
  zoomOut(secs = 1.2) { glide({ x: C.YW / 2, y: C.YH / 2, z: Math.min(innerWidth / C.YW, innerHeight / C.YH) }, secs); }, // about the whole-yard view (clampCam has the last word)
  follow(t = C.turtles[0]) { const step = () => { if (camAnim !== 'follow') return; C.cam.x += (t.x - C.cam.x) * 0.08; C.cam.y += (t.y - C.cam.y) * 0.08; C.clampCam(); requestAnimationFrame(step); }; camAnim = 'follow'; step(); },
  clean(on = !document.body.classList.contains('trailer-clean')) { C.setClean(on); C.setPicked(false); panelEl.hidden = on || panelEl.hidden; },
  panel(show = panelEl.hidden) { panelEl.hidden = !show; },
};

// ---------- control panel (hide it with P before you record) ----------
const CSS = `
body.trailer-clean > *:not(#c):not(#hint):not(#trailer-panel) { visibility: hidden !important; }
#trailer-panel { position: fixed; left: 6px; top: 6px; z-index: 9999; width: 250px; max-height: calc(100vh - 16px); overflow-y: auto;
  background: #fffaf0ee; color: #2c4020; font: 12px system-ui, sans-serif; border-radius: 10px; box-shadow: 0 4px 18px #0004; padding: 8px 10px; }
#trailer-panel h3 { margin: 0 0 4px; font-size: 13px; }
#trailer-panel .k { color: #7a8468; font-size: 11px; margin-bottom: 6px; }
#trailer-panel .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; }
#trailer-panel button { display: block; width: 100%; text-align: left; margin: 0; padding: 3px 6px; border: 1px solid #d9d2bd; border-radius: 6px; background: #fff; font: inherit; cursor: pointer; }
#trailer-panel button.on { background: #dcebc8; border-color: #8fb46a; font-weight: 700; }
#trailer-panel .row { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 6px; }
#trailer-panel .row button { width: auto; flex: 1 0 auto; text-align: center; }
`;
let panelEl;
function renderPanel() {
  if (!panelEl) return;
  panelEl.innerHTML = `<h3>🎬 Trailer scenes</h3><div class="k">C clean screen · P hide panel · R ripen · Z zoom out · T toys · W walk in · H hatch</div>`
    + '<div class="grid">' + Object.entries(SCENES).map(([n, s]) => `<button data-s="${n}" class="${n === current ? 'on' : ''}" title="${s.desc.replace(/"/g, '&quot;')}">${s.key ? `[${s.key}] ` : ''}${n}</button>`).join('') + '</div>'
    + `<div class="row"><button data-a="clean">Clean</button><button data-a="ripen">Ripen</button><button data-a="zoomOut">Zoom out</button><button data-a="toys">Toys</button><button data-a="walkIn">Walk in</button><button data-a="hatch">Hatch</button></div>`;
}

export function start(ctx) {
  C = ctx;
  window.trailer = api;
  document.head.insertAdjacentHTML('beforeend', `<style>${CSS}</style>`);
  panelEl = document.createElement('div'); panelEl.id = 'trailer-panel'; document.body.appendChild(panelEl);
  panelEl.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.s) api.scene(b.dataset.s); else if (b.dataset.a) api[b.dataset.a]();
  });
  addEventListener('keydown', e => {
    if (e.target.closest?.('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase(), s = Object.entries(SCENES).find(([, v]) => v.key === k);
    if (s) return api.scene(s[0]);
    ({ c: () => api.clean(), p: () => api.panel(), r: api.ripen, z: () => api.zoomOut(), t: api.toys, w: () => api.walkIn(1), h: () => api.hatch() })[k]?.();
  });
  api.scene('calm');
  api.help();
}
