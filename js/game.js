// Pet Turtle: top-down, procedurally animated turtle you can call, feed, water, clean up after and play with.
import * as snd from './sound.js';
import * as cloud from './cloud.js';
import { SEASONS, SEASONAL_ACCS, WEDDING_ACCS, activeSeasons, drawSeasonal } from './seasonal.js';
// play a sound for something happening at world point p (skipped when it's off screen)
// ?lab = turtle builder debug page (js/lab.js): the game never starts and never saves
const LAB = new URLSearchParams(location.search).has('lab');
// ?trailer = sandbox for filming the trailer (js/trailer.js): starts empty, never saves, never goes online
// ?mischief = the same sandbox, playing each kind of mischief over and over (js/mischief-demo.js)
// ?tricks = tricks at every stage of learning (js/tricks-demo.js)
const DEMO = LAB ? null : ['mischief', 'tricks'].find(k => new URLSearchParams(location.search).has(k));
const TRAILER = !!DEMO || (!LAB && new URLSearchParams(location.search).has('trailer'));
let cleanView = false; // trailer: HUD and toolbar hidden, the yard fills the screen
const sfx = (name, p) => { if (!p || inView(p, 80, viewRect())) snd.play(name); };
const cv = document.getElementById('c');
const mainCtx = cv.getContext('2d', { alpha: false }); // every frame covers the whole canvas, so the page needn't blend it
let ctx = mainCtx; // pointed at a sprite's own canvas while that sprite is being drawn (see sprite())
// Small tablets (Amazon Fire etc.) start in lite mode: no blur behind the HUD, and no more pixels than CSS ones.
// Any other device that turns out slow drops into it too (see adaptRes()).
const LOW_END = /\bSilk\/|\bKF[A-Z]{2,6}\b/.test(navigator.userAgent) || (navigator.deviceMemory || 8) <= 2;
let W = 0, H = 0, DPR = 1, dprCap = LOW_END ? 1 : 2.5; // dprCap drops on slow devices (see adaptRes())
const setLite = () => document.body.classList.add('lite');
if (LOW_END) setLite();
let TOP = 70, BOTTOM = 110; // space taken by the HUD and toolbar (CSS px), measured from the page in resize()

// ---------- helpers ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const ease = t => t * t * (3 - 2 * t);
const buzz = ms => navigator.vibrate && navigator.vibrate(ms);

// ---------- world state ----------
const bowl = { x: 0, y: 0, r: 38, level: 1, fill: 0 };
let foods = [], poops = [], parts = [], ball = null, balls = [], marker = null; // ball = the selected toy; balls = every toy out in the yard
let mode = 'walk', foodType = 'lettuce';

// ---------- yard, camera, upgrades ----------
// Everything lives in world coordinates inside a yard of YW x YH. The camera (pan + pinch zoom)
// maps the world onto the screen area between the HUD and the toolbar.
// fits = how many turtles the yard has room for (adopting more needs a bigger yard)
const YARDS = [
  { name: 'Small', m: 1, fits: 3 }, { name: 'Medium', m: 1.6, cost: 60, fits: 5 }, { name: 'Large', m: 2.3, cost: 180, fits: 7 },
  { name: 'Huge', m: 3.2, cost: 400, fits: 8 }, { name: 'Giant', m: 4.2, cost: 1200, fits: 10 },
];
const BOWLS = [
  { name: 'Water bowl', r: 38, cap: 1 }, { name: 'Big bowl', r: 46, cap: 2, cost: 25 }, { name: 'Fountain', r: 60, cap: 3, cost: 120, refill: 1 },
  { name: 'Grand fountain', r: 108, cap: 6, cost: 500, refill: 2 }, // a turtle family can drink all the way round
];
const FEEDERS = [null,
  { name: 'Auto feeder', cost: 60, every: 45, awayEvery: 3 * 3600 },
  { name: 'Deluxe feeder', cost: 150, every: 25, awayEvery: 1.5 * 3600, berries: true },
  { name: 'Mega feeder', cost: 500, every: 14, awayEvery: 0.75 * 3600, berries: true, max: 4 }];
const TOYS = {
  ball: { name: 'Ball', icon: '🔴', r: 13, cost: 0, push: 1, drag: 0.35, desc: 'The classic.' },
  bell: { name: 'Bell ball', icon: '🔔', r: 12, cost: 20, push: 1, drag: 0.35, desc: 'Jingles! Playtime makes turtles extra happy.' },
  treat: { name: 'Treat ball', icon: '🍪', r: 14, cost: 40, push: 0.9, drag: 0.3, desc: 'Drops a snack now and then when nudged.' },
  beach: { name: 'Beach ball', icon: '🏖️', r: 24, cost: 50, push: 1.5, drag: 0.55, desc: 'Big, light and bouncy.' },
};
// Rocks: one of each kind. All are basking spots; each has its own look and a perk.
const ROCKS = {
  rock: { name: 'Basking rock', icon: '🪨', cost: 20, rx: 90, ry: 58, look: 'oval', col: ['#9b9286', '#b3aa9d', '#c8bfb2'], desc: 'A warm spot to nap in the sun.' },
  sandrock: { name: 'Sandstone rock', icon: '🏜️', cost: 120, rx: 106, ry: 67, look: 'layers', col: ['#c98f52', '#dcaa6c', '#ecc890'], sun: 1, desc: 'Soaks up the sun: basking here is extra cozy.' },
  clayrock: { name: 'Clay boulder', icon: '🧱', cost: 150, rx: 83, ry: 70, look: 'lumpy', col: ['#a45a3c', '#bf7452', '#d8946e'], nap: 1, desc: 'Cool and smooth. Tired turtles rest up fast on it.' },
  mossrock: { name: 'Mossy rock', icon: '🍃', cost: 180, rx: 96, ry: 64, look: 'moss', col: ['#7f8a78', '#97a28f', '#b0b9a6'], shy: 1, desc: 'Soft and quiet. Shy turtles feel safe here.' },
  slab: { name: 'Sunning slab', icon: '🌞', cost: 220, rx: 154, ry: 54, look: 'slab', col: ['#8e8a80', '#a8a499', '#c2beb3'], sun: 0.5, desc: 'A long flat stone with room for a row of sunbathers.' },
  heatrock: { name: 'Heated rock', icon: '♨️', cost: 400, rx: 86, ry: 61, look: 'heat', col: ['#4a4440', '#5e5752', '#746c66'], heat: 1, desc: 'Warm all night long, and glows softly in the dark.' },
  lookout: { name: 'Lookout rock', icon: '⛰️', cost: 1800, rx: 223, ry: 148, look: 'lookout', col: ['#8b7f70', '#a39684', '#bdb09c'], climb: 1, needYard: 3, desc: 'A giant rock with a ledge on top. The whole family can climb up and look out over the yard.' },
};
const rockDims = o => { const r = ROCKS[o.kind], k = sizeK(o.kind); return { rx: r.rx * k, ry: r.ry * k }; };
const rocksPlaced = () => objs.filter(o => ROCKS[o.kind]);
const STRUCTS = {
  log: { name: 'Log tunnel', icon: '🪵', cost: 45, desc: 'Curious turtles love crawling through.' },
  hut: { name: 'Hideaway hut', icon: '🛖', cost: 70, desc: 'A cozy hideout. Grumpy turtles calm down inside.' },
  pond: { name: 'Pond', icon: '🌊', cost: 200, desc: 'Swim, splash and drink as much as they like.', needYard: 1 },
  mud: { name: 'Mud pit', icon: '🟫', cost: 60, desc: 'Turtles love a good roll. Wash them afterwards!' },
  slide: { name: 'Slide', icon: '🛝', cost: 80, desc: 'Climb up, zoom down. Wheee!' },
  mirror: { name: 'Mirror', icon: '🪞', cost: 35, desc: 'Curious turtles admire themselves. Grumpy ones... not so much.' },
  mossbed: { name: 'Moss bed', icon: '🛏️', cost: 300, desc: 'A soft mossy bed. Turtles sleep deeper here and love to pile up together.' },
  fog: { name: 'Fog machine', icon: '🌫️', cost: 350, desc: 'Puffs cool mist. Turtles love a misty stroll, mud stays soft, and it glows at night.' },
  cave: { name: 'Stone cave', icon: '🕳️', cost: 400, desc: 'A cool stone hideout. Shy turtles adore it.' },
};
// Wildlife you can attract: a bit comes free, the rest from these. Each level costs more.
const WILD = {
  birdfeeder: { name: 'Bird feeder', icon: '🐦', costs: [80, 200, 450], desc: ['Birds come to visit and sometimes drop a feather find.', 'More birds, more feathers.', 'A whole flock, and lots of feathers.'] },
  lily: { name: 'Lily pads', icon: '🐸', costs: [70, 180, 400], desc: ['Lily pads on the pond, and 2 more frogs.', 'More pads, 2 more frogs.', 'A frog chorus at night!'], needs: 'pond' },
  bughotel: { name: 'Bug hotel', icon: '🐞', costs: [120, 350], desc: ['Ladybugs and dragonflies move in. Treasures turn up critter finds more often.', 'Even more bugs, and more critter finds.'] },
};
const BED = { rx: 82, ry: 56 }, FOG_R = 170, CAVE = { r: 125 }, TREE_R = 150;
const AUTO = {
  lamp: { name: 'Heat lamp', icon: '🔆', cost: 80, desc: 'Turtles nearby stay full longer and grow faster. Glows at night.' },
  garden: { name: 'Veggie garden', icon: '🥬', cost: 70, desc: 'Grows lettuce in real time. Turtles help themselves.' },
};
// Furniture: dollhouse pieces for the yard, each in a choice of colours (🎨 while arranging). Drawn by drawFurn.
// furn = which palette. nap = [rx, ry, oy] a soft spot turtles sleep on. visit = turtles drop by and lounge there:
// at/sp = local spot and spread, face = heading while there, clean/cheer/warm = what it does for them. glow = a night light.
const FURN_PAL = {
  fab: ['#d9534f', '#e07b39', '#f2c14e', '#5aa95a', '#4fb3b3', '#4f7fd9', '#b07ad9', '#f29bb8', '#f4efe4', '#8a8f99', '#2f3640'],
  wood: ['#a8794a', '#7a5530', '#d9b88a', '#5a3c26', '#f4efe4', '#7fa8c9', '#e8a0b4', '#9bc48a'],
  brick: ['#b5654a', '#9a9a9a', '#e8e0d0', '#5a5a62', '#c9a27a'],
};
const FURN = {
  ruground: { name: 'Round rug', icon: '🟠', cost: 25, furn: 'fab', hit: 46, under: true, desc: 'A cosy rug to tie the room together.' },
  rugrect: { name: 'Striped rug', icon: '🟥', cost: 30, furn: 'fab', hit: 54, under: true, desc: 'A long woven rug with tassels.' },
  cushion: { name: 'Floor cushion', icon: '🟪', cost: 20, furn: 'fab', hit: 26, nap: [20, 20, 0], visit: { w: 0.05, at: [0, 0], sp: [6, 6] }, desc: 'A squishy pouf for one turtle.' },
  petbed: { name: 'Turtle bed', icon: '🛏️', cost: 60, furn: 'fab', hit: 42, nap: [34, 24, 0], desc: 'Sleepy turtles curl up in it and rest faster.' },
  armchair: { name: 'Armchair', icon: '💺', cost: 50, furn: 'fab', hit: 32, nap: [12, 12, 5], visit: { w: 0.06, at: [0, 5], sp: [4, 4] }, desc: 'A comfy seat for one.' },
  sofa: { name: 'Sofa', icon: '🛋️', cost: 90, furn: 'fab', hit: 54, nap: [36, 13, 5], visit: { w: 0.1, at: [0, 5], sp: [28, 4] }, desc: 'Room for the whole shell gang to lounge.' },
  coffeetable: { name: 'Coffee table', icon: '☕', cost: 40, furn: 'wood', hit: 36, desc: 'With a cup of tea and a good book.' },
  diningset: { name: 'Dining set', icon: '🍽️', cost: 110, furn: 'wood', hit: 54, desc: 'A round table laid for four.' },
  bathtub: { name: 'Bubble bath', icon: '🛁', cost: 120, furn: 'fab', hit: 48, visit: { w: 0.07, at: [0, 0], sp: [22, 6], clean: 1 }, desc: 'With a rubber duck. Turtles hop in and come out squeaky clean.' },
  plant: { name: 'Potted plant', icon: '🪴', cost: 30, furn: 'fab', tall: true, hit: 24, desc: 'A leafy houseplant in a painted pot.' },
  floorlamp: { name: 'Floor lamp', icon: '💡', cost: 55, furn: 'fab', tall: true, hit: 24, light: true, glow: { oy: -40, r: 105, k: 0.9 }, desc: 'A reading lamp with a fabric shade.' },
  dresser: { name: 'Dresser', icon: '🪞', cost: 60, furn: 'wood', tall: true, hit: 32, desc: 'Three drawers and a mirror on top.' },
  bookshelf: { name: 'Bookshelf', icon: '📚', cost: 70, furn: 'wood', tall: true, hit: 30, desc: 'Packed with turtle classics.' },
  clock: { name: 'Grandfather clock', icon: '🕰️', cost: 100, furn: 'wood', tall: true, hit: 24, desc: 'Ticks away and tells the real time.' },
  tv: { name: 'TV', icon: '📺', cost: 130, furn: 'wood', tall: true, hit: 36, light: true, glow: { oy: -45, r: 70, k: 0.5 }, visit: { w: 0.12, at: [0, 70], sp: [30, 10], face: -Math.PI / 2, cheer: 1 }, desc: 'Turtle cartoons all day. Turtles sit and watch, and it cheers them up.' },
  kitchen: { name: 'Little kitchen', icon: '🍳', cost: 150, furn: 'fab', tall: true, hit: 44, visit: { w: 0.05, at: [0, 50], sp: [30, 8], face: -Math.PI / 2 }, desc: 'Something tasty is always bubbling on the stove.' },
  fireplace: { name: 'Fireplace', icon: '🔥', cost: 180, furn: 'brick', tall: true, hit: 42, light: true, warm: 95, glow: { oy: -20, r: 130, k: 1 }, visit: { w: 0.06, at: [0, 55], sp: [30, 10], face: -Math.PI / 2, warm: 1 }, desc: 'Crackles away. Turtles warm up in front of it on chilly nights.' },
};
const DECOS = {
  flowers: { name: 'Flower patch', icon: '🌷', cost: 10 },
  shell: { name: 'Seashell', icon: '🐚', cost: 8 },
  mushrooms: { name: 'Mushrooms', icon: '🍄', cost: 8 },
  stones: { name: 'Stepping stones', icon: '🪨', cost: 12 },
  bush: { name: 'Bush', icon: '🌿', cost: 15, tall: true },
  lantern: { name: 'Lantern', icon: '🏮', cost: 25, tall: true, light: true },
  coral: { name: 'Coral', icon: '🪸', cost: 40, emoji: true, size: 40, tall: true },
  rose: { name: 'Rose bush', icon: '🌹', cost: 35, emoji: true, size: 36, tall: true },
  sunflower: { name: 'Sunflower', icon: '🌻', cost: 35, emoji: true, size: 42, tall: true },
  cactus: { name: 'Cactus', icon: '🌵', cost: 45, emoji: true, size: 42, tall: true },
  umbrella: { name: 'Beach umbrella', icon: '⛱️', cost: 45, emoji: true, size: 46, tall: true },
  dotstone: { name: 'Ladybug stone', icon: '🐞', cost: 40, emoji: true, size: 30 },
  amethyst: { name: 'Amethyst geode', icon: '🔮', cost: 70, emoji: true, size: 36, tall: true },
  obsidian: { name: 'Obsidian rock', icon: '🌑', cost: 70, emoji: true, size: 32 },
  rainbow: { name: 'Rainbow arch', icon: '🌈', cost: 160, emoji: true, size: 58, tall: true },
  pearl: { name: 'Giant pearl', icon: '🦪', cost: 220, emoji: true, size: 36, desc: 'Very rare albino turtles love it.' },
  idol: { name: 'Golden idol', icon: '🏆', cost: 300, emoji: true, size: 40, tall: true, desc: 'Said to bring golden hatchlings.' },
  castle: { name: 'Sandcastle', icon: '🏰', emoji: true, reward: true, tall: true },
  crystal: { name: 'Glowing crystal', icon: '💎', emoji: true, reward: true, tall: true, light: true },
  statue: { name: 'Stone statue', icon: '🗿', emoji: true, reward: true, tall: true },
  wishtree: { name: 'Wishing tree', icon: '🎋', emoji: true, reward: true, tall: true },
  frogstatue: { name: 'Frog statue', icon: '🐸', emoji: true, reward: true, tall: true },
  flag: { name: 'Pirate flag', icon: '🏴‍☠️', emoji: true, reward: true, tall: true },
  bbush: { name: 'Butterfly bush', icon: '🦋', cost: 60, step: 40, tall: true, wild: true, desc: 'Purple flowers that bring 3 more butterflies each.' },
  tree: { name: 'Shade tree', icon: '🌳', cost: 150, step: 75, canopy: true, desc: 'Turtles nap in its shade on sunny days. Every tree grows a little differently.' },
  ...FURN,
};
// Each tree's size and look come from its seed: 85-130% of TREE_R, its own greens, some in blossom or fruit.
function treeLook(o) {
  if (o.look) return o.look;
  const r = seeded(o.seed || 0.83), sc = 0.85 + r() * 0.45, R0 = TREE_R * sc, kind = r();
  const hue = 95 + r() * 35, sat = 30 + r() * 22, light = 26 + r() * 12;
  const blobs = Array.from({ length: 8 + Math.floor(r() * 7) }, () => {
    const a = r() * 6.28, d = Math.sqrt(r()) * 0.62;
    return { x: Math.cos(a) * R0 * d, y: Math.sin(a) * R0 * d * 0.72, r: R0 * (0.3 + r() * 0.24), l: light + (r() - 0.5) * 10 };
  });
  const tufts = Array.from({ length: 5 + Math.floor(r() * 6) }, () => ({ x: (r() - 0.5) * R0 * 1.3, y: (r() - 0.65) * R0 * 0.8, r: 10 + r() * 18 }));
  const dots = kind > 0.72 ? Array.from({ length: 14 + Math.floor(r() * 12) }, () => ({ x: (r() - 0.5) * R0 * 1.4, y: (r() - 0.55) * R0, r: 2.5 + r() * 2.5 })) : [];
  return (o.look = { R: R0, lean: (r() - 0.5) * R0 * 0.25, hue, sat, light, blobs, tufts, dots, dotCol: r() < 0.5 ? '#f4a6c4' : '#d8423a' });
}
const trees = () => objs.filter(o => o.kind === 'deco' && o.type === 'tree');
// Things drawn from the side (standing up), not from above: turning them would tip them over, so they can't be rotated.
const UPRIGHT = new Set(['mirror', 'feeder', 'birdfeeder', 'bughotel', 'lamp']), UPRIGHT_DECO = new Set(['flowers', 'mushrooms']);
const standsUp = o => UPRIGHT.has(o.kind) || (o.kind === 'deco' && (UPRIGHT_DECO.has(o.type) || DECOS[o.type]?.tall || DECOS[o.type]?.emoji || DECOS[o.type]?.canopy));
const unspin = o => { if (standsUp(o)) delete o.rot; return o; }; // drop rotations saved before this rule
const MUD = { rx: 72, ry: 46 }, SLIDE = { len: 150, w: 46 }, SLOT = 44;
let LAMP_R = 130;
// Bigger versions of placed things, bought once the smaller one is in the yard. k scales its size.
const SIZES = {
  hut: [null, { name: 'Big hut', k: 1.4, cost: 300, desc: 'Room for more turtles to hide and sleep.' }, { name: 'Turtle lodge', k: 1.85, cost: 900, desc: 'A grand hideout for a big turtle family.' }],
  pond: [null, { name: 'Big pond', k: 1.4, cost: 600, needYard: 2, desc: 'More room to swim.' }, { name: 'Lake', k: 1.85, cost: 1500, needYard: 4, desc: 'A whole lake for a whole family.' }],
  lamp: [null, { name: 'Big heat lamp', k: 1.45, cost: 350, desc: 'Warms a much bigger patch of the yard.' }, { name: 'Sun lamp', k: 1.9, cost: 900, desc: 'Warmth for the whole gang on cold nights.' }],
  rock: [null, { name: 'Big basking rock', k: 1.5, cost: 150, desc: 'Space for several sunbathers.' }],
  log: [null, { name: 'Long log tunnel', k: 1.5, cost: 200, desc: 'A longer, roomier tunnel.' }],
  mud: [null, { name: 'Big mud pit', k: 1.5, cost: 250, desc: 'Room for a muddy pile-up.' }],
};
const sizeK = kind => SIZES[kind]?.[up.size[kind] || 0]?.k || 1;
const GROW_MS = { lettuce: 20 * 60e3, berry: 40 * 60e3 }; // garden growing time (real time)
let plots = [];   // garden slots: { t0 (planted, ms) }
let crabs = [];   // clean-up crabs (not saved: they just scuttle back in)
let ground = {};  // painted tiles: "col,row" -> ground type (unpainted = sand)
const TILE = 40;
const tileKey = p => `${Math.floor(p.x / TILE)},${Math.floor(p.y / TILE)}`;
const inWater = p => ground[tileKey(p)] === 'water';
let flies = [];   // fireflies at night
let arranging = false, hourOverride = null;
const POND = { rx: 120, ry: 78 }, LOG = { len: 150, r: 40 }, HUT = { r: 54 }, FEEDER_R = 26;
let up = { yard: 0, bowl: 0, feeder: 0, toys: ['ball'], toy: 'ball', crab: 0, vet: 0, garden: 0, size: {}, birds: 0, lily: 0, bugs: 0, brushes: ['sand'] };
const UP0 = JSON.parse(JSON.stringify(up)); // a brand-new yard's upgrades
const SHARED_UP = ['toys', 'toy', 'vet', 'brushes']; // owned once, used in every yard
let objs = []; // placed things: { kind: 'feeder' | 'rock' | 'log' | 'hut' | 'pond', x, y }
let stars = 0, lastDaily = '', base = null, feederT = 0, waterStarCool = 0;
let YW = 400, YH = 600;
const cam = { x: 200, y: 300, z: 1 };
let placing = null; // object waiting for a tap to be put down
const objOf = kind => objs.find(o => o.kind === kind);
function wld(o, dx, dy) { const a = o.rot || 0, c = Math.cos(a), s = Math.sin(a); return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c }; } // local offset -> world, honouring rotation
function loc(o, p) { const a = -(o.rot || 0), c = Math.cos(a), s = Math.sin(a), dx = p.x - o.x, dy = p.y - o.y; return { x: dx * c - dy * s, y: dx * s + dy * c }; } // world -> local offset
const inPond = p => { const o = objOf('pond'), q = o && loc(o, p); return (!!o && (q.x / POND.rx) ** 2 + (q.y / POND.ry) ** 2 < 1) || inWater(p); }; // painted water counts as pond
const structCount = () => objs.filter(o => STRUCTS[o.kind] || ROCKS[o.kind]).length;

// Growth: 0 = fresh hatchling, 1 = full-grown. Size (half shell length) scales with it.
const MIN_S = 15, MAX_S = 44;
const STAGES = [[0, 'Hatchling'], [0.15, 'Baby'], [0.4, 'Juvenile'], [0.7, 'Young adult'], [1, 'Adult']];
const stageOf = g => STAGES.filter(([t]) => g >= t).pop()[1];
const aStage = name => (/^[AEIOU]/.test(name) ? 'an ' : 'a ') + name;
const GROW_RATE = 1; // growth multiplier (10 = fast, for testing)
// Hatchling to adult takes about a month of real time with good care (fed, watered, healthy), open or not.
// ~85% of it comes from time; snacks add a small boost on top.
// "3 hours old", "12 days old", "2 months old"
function ageText(t) {
  const h = (Date.now() - t.born) / 3600e3, d = h / 24;
  if (h < 1) return 'Just hatched';
  if (h < 24) return `${Math.floor(h)} hour${h < 2 ? '' : 's'} old`;
  if (d < 60) return `${Math.floor(d)} day${d < 2 ? '' : 's'} old`;
  const mo = d / 30.4;
  return mo < 24 ? `${Math.floor(mo)} months old` : `${Math.floor(mo / 12)} years old`;
}
const GROW_DAYS = 30, GROW_PER_SEC = 0.85 / (GROW_DAYS * 86400), GROW_PER_BITE = 0.00015;
const sizeFor = g => lerp(MIN_S, MAX_S, Math.sqrt(clamp(g, 0, 1))); // grows fast early, slows later

// ---------- turtles ----------
// Each turtle has its own body, needs, health and growth. The brain/legs/drawing code works on the
// "current" turtle via T, S (its size) and st (its stats); use(t) switches which one that is.
const MAX_TURTLES = 10;
const NAMES = [
  'Shelly', 'Pebble', 'Tank', 'Mossy', 'Sheldon', 'Dot', 'Biscuit', 'Ziggy', 'Clover', 'Nugget', 'Pickle', 'Peanut',
  'Sprout', 'Bean', 'Basil', 'Olive', 'Maple', 'Hazel', 'Juniper', 'Willow', 'Fern', 'Ivy', 'Sage', 'Pip',
  'Poppy', 'Daisy', 'Lily', 'Tulip', 'Acorn', 'Chestnut', 'Walnut', 'Pecan', 'Cashew', 'Mochi', 'Dumpling', 'Noodle',
  'Waffle', 'Muffin', 'Cookie', 'Cupcake', 'Pudding', 'Jelly', 'Toffee', 'Fudge', 'Pretzel', 'Nacho', 'Taco', 'Bagel',
  'Sushi', 'Kiwi', 'Mango', 'Peach', 'Plum', 'Fig', 'Cherry', 'Berry', 'Lemon', 'Lime', 'Melon', 'Pumpkin',
  'Squash', 'Turnip', 'Radish', 'Leafy', 'Cabbage', 'Tater', 'Spud', 'Crouton', 'Gizmo', 'Gadget', 'Widget', 'Sprocket',
  'Rocket', 'Comet', 'Cosmo', 'Luna', 'Nova', 'Star', 'Orbit', 'Pluto', 'Ripple', 'Splash', 'Puddle', 'Brook',
  'River', 'Wave', 'Coral', 'Reef', 'Sandy', 'Dusty', 'Rocky', 'Boulder', 'Pebbles', 'Flint', 'Slate', 'Cobble',
  'Marble', 'Jasper', 'Onyx', 'Opal', 'Turbo', 'Zippy', 'Dash', 'Bolt', 'Scooter', 'Bumble', 'Wiggles', 'Snappy',
  'Doodle', 'Noodles', 'Bubbles', 'Buttons', 'Pickles', 'Sparky', 'Speedy', 'Sleepy', 'Grumpy', 'Happy', 'Lucky', 'Sunny',
];
// a random name nobody in the yard has yet (falls back to 'Turtle 7' style if all are taken)
function randomName() {
  const used = new Set([...turtles.map(t => t.name), ...yards.flatMap((y, i) => (i === yardIdx || !y ? [] : y.turtles.map(t => t.name)))]), free = NAMES.filter(n => !used.has(n));
  if (free.length) return free[Math.floor(Math.random() * free.length)];
  let i = turtles.length + 1; while (used.has(`Turtle ${i}`)) i++;
  return `Turtle ${i}`;
}
// Each turtle gets a slight color variation: shell hue, skin hue (degrees) and brightness.
const randomTint = () => ({ shell: rand(-28, 28), skin: rand(-18, 18), light: rand(-0.12, 0.12) });
const tintGap = (a, b) => Math.abs(a.shell - b.shell) / 28 + Math.abs(a.skin - b.skin) / 18 + Math.abs(a.light - b.light) / 0.12;
function pickTint(others) { // best of a few random tints: the one least like the turtles you already have
  let best = randomTint(), bestGap = -1;
  for (let i = 0; i < 12 && others.length; i++) {
    const c = randomTint(), gap = Math.min(...others.map(o => tintGap(c, o.tint)));
    if (gap > bestGap) { best = c; bestGap = gap; }
  }
  return best;
}
const VET_COST = 40;
const SICK = 35; // health below this = sick
let turtles = [], sel = null, picked = false; // sel = last turtle picked; picked = it's currently selected
const isPicked = () => picked || turtles.length < 2; // a lone turtle always counts for the label, bars and tap-to-call; the turtle buttons go by picked alone
let T = null, S = MIN_S, st = null;
function use(t) { T = t; S = t.S; st = t.st; }
// Personality: each trait is 0..1 (shown as 1-5 dots). Rolled once when a turtle is adopted.
const TRAITS = [
  { k: 'speed', icon: '⚡', label: 'Speed', hi: 'Speedy', lo: 'Slowpoke' },
  { k: 'friendly', icon: '😊', label: 'Friendly', hi: 'Cuddly', lo: 'Grumpy' },
  { k: 'appetite', icon: '🍽️', label: 'Appetite', hi: 'Hungry', lo: 'Picky' },
  { k: 'playful', icon: '🎾', label: 'Playful', hi: 'Playful', lo: 'Lazy' },
  { k: 'curious', icon: '🔍', label: 'Curious', hi: 'Curious', lo: 'Homebody' },
];
const randomTraits = () => Object.fromEntries(TRAITS.map(({ k }) => [k, Math.random()]));
const dots = v => Math.round(v * 4) + 1; // 1..5
// the one or two traits that stand out most, e.g. "Speedy · Grumpy"
function personality(tr) {
  const notable = TRAITS.map(d => ({ d, v: tr[d.k] })).filter(x => Math.abs(x.v - 0.5) > 0.25)
    .sort((a, b) => Math.abs(b.v - 0.5) - Math.abs(a.v - 0.5)).slice(0, 2);
  return notable.length ? notable.map(x => (x.v > 0.5 ? x.d.hi : x.d.lo)).join(' · ') : 'Easygoing';
}

const VICE_KEYS = ['thief', 'bumper', 'tipper'], LESSONS = 6, LESSONS_A_DAY = 3; // mischief (see VICES)
function cleanVices(v) { return Object.fromEntries(VICE_KEYS.filter(k => v?.[k] > 0).map(k => [k, clamp(+v[k], 0, LESSONS)])); }
const TRICK_KEYS = ['twirl', 'jump', 'dance', 'peek'], TRICK_MAX = 5; // praises to master one (see TRICKS)
function cleanTricks(v) { return Object.fromEntries(TRICK_KEYS.filter(k => v?.[k] > 0).map(k => [k, clamp(+v[k], 0, TRICK_MAX)])); }
function makeTurtle(o = {}) {
  const t = {
    x: 200, y: 400, a: -Math.PI / 2, v: 0,
    feet: [], head: { x: 0, y: 0 }, headA: 0, headExt: 1,
    userTarget: null, outing: null, rest: null, idleT: rand(1, 4), starCool: 0, playStarCool: 0,
    eat: null, drinkT: 0, petT: 0, petCool: 0, nudgeCool: 0,
    gut: [], growth: 0, blinkT: rand(1, 4), blink: 0, tailT: rand(0, 6), lookAt: null,
    ...o,
  };
  if (!t.name) t.name = randomName();
  if (t.hat) { t.acc = { hat: t.hat, ...t.acc }; delete t.hat; } // the first test build wore hats as t.hat
  t.acc = { ...(t.acc || {}) }; delete t.closet; // worn accessories (slot -> item); spare ones are in the shared closet
  if (!t.morph) t.morph = {}; // rare colours/features (only new hatchlings roll them: see rollMorph)
  if (!t.born) t.born = Date.now() - (t.growth || 0) * GROW_DAYS * 86400e3; // hatch time; older saves: guessed from how grown it is
  if (!t.tint) t.tint = o.hue ? { shell: clamp(o.hue * 0.5, -28, 28), skin: clamp(o.hue * 0.3, -18, 18), light: rand(-0.12, 0.12) } : randomTint();
  t.st = { hunger: 80, thirst: 80, happy: 70, clean: 100, health: 100, social: 80, energy: 85, warm: 90, ...(o.st || {}) }; // last three are hidden moods
  t.chub = o.chub || 0; t.diet = o.diet || []; // chub: 0 = trim, 1 = very round; diet = last few foods eaten
  t.traits = { ...randomTraits(), ...(o.traits || {}) };
  t.vices = cleanVices(t.vices); // lessons learned per kind of mischief
  t.tricks = cleanTricks(t.tricks);
  t.S = sizeFor(t.growth);
  return t;
}
// hip (h) and foot rest (r) in local coords, +x is forward. Diagonal pairs share a gait group.
const LEGS = [
  { hx: 0.45, hy: -0.55, rx: 0.8, ry: -1.0, g: 0 },
  { hx: 0.45, hy: 0.55, rx: 0.8, ry: 1.0, g: 1 },
  { hx: -0.45, hy: -0.55, rx: -0.65, ry: -0.95, g: 1 },
  { hx: -0.45, hy: 0.55, rx: -0.65, ry: 0.95, g: 0 },
];
const toWorld = (lx, ly) => {
  const c = Math.cos(T.a), s = Math.sin(T.a);
  return { x: T.x + (lx * c - ly * s) * S, y: T.y + (lx * s + ly * c) * S };
};
const mouth = () => toWorld(1.25 + 0.45 * T.headExt, 0);

function resetFeet() {
  T.feet = LEGS.map(l => { const p = toWorld(l.rx, l.ry); return { x: p.x, y: p.y, fx: p.x, fy: p.y, tx: p.x, ty: p.y, t: 1 }; });
  const m = toWorld(1.6, 0); T.head.x = m.x; T.head.y = m.y;
}

// ---------- layout, camera, background ----------
function resize() {
  DPR = Math.min(devicePixelRatio || 1, dprCap);
  W = innerWidth; H = innerHeight;
  cv.width = W * DPR; cv.height = H * DPR;
  // the HUD grows with the phone's status bar / camera cutout, so measure it instead of guessing
  TOP = Math.round(document.getElementById('stage').getBoundingClientRect().bottom + 6);
  measureBottom();
  if (cleanView) TOP = 0;
  makeSand();
  if (base) applyYard();
}

function applyYard() {
  const m = YARDS[up.yard].m;
  YW = Math.round(base.w * m); YH = Math.round(base.h * m);
  bowl.r = BOWLS[up.bowl].r;
  const k = sizeK;
  POND.rx = 120 * k('pond'); POND.ry = 78 * k('pond'); HUT.r = 54 * k('hut');
  LOG.len = 150 * k('log'); LOG.r = 40 * (1 + (k('log') - 1) * 0.3); MUD.rx = 72 * k('mud'); MUD.ry = 46 * k('mud'); LAMP_R = 130 * k('lamp');
  for (const p of [...poops, ...foods, ...objs, bowl]) keepInYard(p);
  for (const t of turtles) { t.x = clamp(t.x, 35, YW - 35); t.y = clamp(t.y, 25, YH - 15); }
  makeDeco(); clampCam();
}

const keepInYard = p => { // placed things keep their whole body inside the fence
  const big = p === bowl || p.kind, mx = big ? Math.min(YW / 2, Math.max(24, p.kind === 'pond' ? POND.rx + 12 : hitR(p))) : 24, my = big ? Math.min(YH / 2, Math.max(16, p.kind === 'pond' ? POND.ry + 10 : hitR(p) * 0.8)) : 16;
  p.x = clamp(p.x, mx, YW - mx); p.y = clamp(p.y, my, YH - my);
};
const viewH = () => H - TOP - BOTTOM;
const vcx = () => W / 2, vcy = () => TOP + viewH() / 2; // screen point the camera centers on
const zMin = () => Math.min(W / YW, viewH() / YH);   // zoomed all the way out = whole yard fits (can be >1 on big screens)
// Every device gets the same yard; bigger screens just zoom in further.
const STD_BASE = { w: 375, h: 677 };
const zMax = () => 2.5 * Math.max(1, Math.min(W / STD_BASE.w, viewH() / STD_BASE.h));
function measureBottom() { // the visible yard ends at the toolbar, or at the paint palette / arrange bar while those are open
  if (cleanView) { BOTTOM = 0; return; }
  const el = painting ? paintbar : arranging ? arrangebar : document.getElementById('tools');
  BOTTOM = Math.round(H - el.getBoundingClientRect().top + 6);
}
// Opening a turtle's stats glides the camera over and zooms in, framing it in the space above the card.
// It keeps following while the card is open; closing the card leaves the view where it is.
let camFollow = null;
function focusTurtle(t, glide) { const ds = zMax() / 2.5; camFollow = { t, z: clamp(55 / t.S * ds, 1.3 * ds, zMax()), until: glide ? performance.now() + 1500 : 0 }; }
function followCam(dt) {
  if (!camFollow) return;
  if (!turtles.includes(camFollow.t) || (camFollow.until ? performance.now() > camFollow.until : menu.hidden)) { camFollow = null; return; }
  const card = menu.hidden ? null : menu.querySelector('.card').getBoundingClientRect();
  const sy = card ? TOP + Math.max(40, (card.top - TOP) / 2) : vcy(); // middle of the space above the card, or the view
  const k = Math.min(1, dt * 4), t = camFollow.t;
  cam.z = lerp(cam.z, clamp(camFollow.z, zMin(), zMax()), k);
  cam.x = lerp(cam.x, t.x, k);
  cam.y = lerp(cam.y, t.y - (sy - vcy()) / cam.z, k);
  clampCam();
}
function clampCam() {
  cam.z = clamp(cam.z, zMin(), zMax());
  const hw = W / 2 / cam.z, hh = viewH() / 2 / cam.z;
  cam.x = YW <= hw * 2 ? YW / 2 : clamp(cam.x, hw, YW - hw);
  cam.y = YH <= hh * 2 ? YH / 2 : clamp(cam.y, hh, YH - hh);
}
const s2w = (sx, sy) => ({ x: (sx - vcx()) / cam.z + cam.x, y: (sy - vcy()) / cam.z + cam.y });
const viewRect = () => ({ x0: cam.x - vcx() / cam.z, x1: cam.x + (W - vcx()) / cam.z, y0: cam.y - vcy() / cam.z, y1: cam.y + (H - vcy()) / cam.z });
const inView = (p, m, v) => p.x > v.x0 - m && p.x < v.x1 + m && p.y > v.y0 - m && p.y < v.y1 + m;
const worldTransform = () => ctx.setTransform(DPR * cam.z, 0, 0, DPR * cam.z, DPR * (vcx() - cam.x * cam.z), DPR * (vcy() - cam.y * cam.z));

// sand is a repeating tile (crisp at any zoom); pebbles and grass are world objects, drawn only when visible
let sandPat = null, deco = [];
function makeSand() {
  const k = DPR * 2, n = 256, c = document.createElement('canvas');
  c.width = c.height = n * k;
  const g = c.getContext('2d', { willReadFrequently: true }); g.scale(k, k); // software canvas: handed to the GPU as plain pixels
  let seed = 3; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#d9c494'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 18; i++) {
    g.fillStyle = r() < 0.5 ? '#00000005' : '#ffffff08';
    const x = r() * n, y = r() * n, rr = 10 + r() * 40;
    for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) { g.beginPath(); g.ellipse(x + ox, y + oy, rr, rr * 0.7, 0, 0, 7); g.fill(); }
  }
  for (let i = 0; i < 1500; i++) { g.fillStyle = r() < 0.5 ? '#00000012' : '#ffffff1c'; g.fillRect(r() * n, r() * n, 1.5, 1.5); }
  g.getImageData(0, 0, 1, 1);
  sandPat = mainCtx.createPattern(c, 'repeat');
  sandPat.setTransform(new DOMMatrix().scale(1 / k));
}
function makeDeco() {
  clearYardTiles();
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tuft = (x, y) => ({ t: 'grass', x, y, blades: Array.from({ length: 7 }, (_, b) => ({ a: -Math.PI / 2 + (r() - 0.5) * 1.2, l: 8 + r() * 12, c: b % 3 })) });
  deco = [];
  for (let i = 0; i < YW * YH / 5000; i++) deco.push({ t: 'pebble', x: r() * YW, y: r() * YH, s: 2 + r() * 5, rot: r() * 3, c: i % 4 });
  const per = 2 * (YW + YH); // grass hugs the fence
  for (let i = 0; i < per / 16; i++) {
    let d = r() * per, x, y; const inset = r() * 24 + 2;
    if (d < YW) { x = d; y = inset; } else if ((d -= YW) < YH) { x = YW - inset; y = d; } else if ((d -= YH) < YW) { x = d; y = YH - inset; } else { x = inset; y = d - YW; }
    deco.push(tuft(x, y));
  }
  for (let i = 0; i < YW * YH / 30000; i++) deco.push(tuft(r() * YW, r() * YH));
}
const PEBBLE = ['#a8988a', '#8f8274', '#c4b8a8', '#7d7468'], GRASS = ['#5d8a3a', '#6f9e45', '#4c7630'];
// ---- bitmap caches ----
// Filling hundreds of little paths every frame is what slows small tablets down, so anything that doesn't move is
// drawn once into a bitmap. Like the other helper canvases these are *software* canvases (see drawNight).
const softCanvas = (w, h) => { const k = document.createElement('canvas'); k.width = w; k.height = h; return k.getContext('2d', { willReadFrequently: true }); };
let buildUntil = 0; // each frame may spend a few ms building bitmaps; the rest waits for later frames
const canBuild = () => performance.now() < buildUntil;
// Bitmaps are kept at a few fixed zoom steps (half-octaves) so pinching doesn't redraw them constantly.
const resStep = () => 2 ** (Math.ceil(Math.log2(DPR * cam.z) * 2 - 0.3) / 2);
const sprites = new Map(), SPRITE_PX = 1200, SPRITE_BUDGET = 14e6; // biggest side, and total pixels kept
let spritePx = 0;
function dropSprite(key, sp) { spritePx -= sp.cv.width * sp.cv.height; sp.cv.width = sp.cv.height = 0; sprites.delete(key); }
// Draw `paint` (which draws around x, y) through a cached bitmap of the box -l..r, -t..b around that point.
// `key` must change whenever the picture would. Falls back to drawing directly if it's too big or not built yet.
function sprite(key, x, y, l, t, r, b, paint) {
  const res = resStep();
  let sp = sprites.get(key);
  if (!sp || sp.res !== res) {
    const w = Math.ceil((l + r) * res), h = Math.ceil((t + b) * res), build = canBuild();
    if (LAB || ctx !== mainCtx || w > SPRITE_PX || h > SPRITE_PX || (!sp && !build)) return paint();
    if (build) {
      if (sp) dropSprite(key, sp);
      const g = softCanvas(w, h);
      g.setTransform(res, 0, 0, res, (l - x) * res, (t - y) * res);
      ctx = g; try { paint(); } finally { ctx = mainCtx; }
      sp = { cv: g.canvas, res, w: w / res, h: h / res };
      spritePx += w * h; sprites.set(key, sp);
      for (const [k, o] of sprites) { if (spritePx <= SPRITE_BUDGET || k === key) break; dropSprite(k, o); } // oldest first
    }
  }
  sprites.delete(key); sprites.set(key, sp); // most recently used goes last
  ctx.drawImage(sp.cv, x - l, y - t, sp.w, sp.h);
}
// A placed thing that never moves by itself.
const still = (o, key, rx, up2, down, paint) => sprite(`${o.kind}|${o.type || ''}|${o.seed || 0}|${key}`, o.x, o.y, rx, up2, rx, down, paint);

// The yard itself (sand, pebbles, painted ground, fence) is cut into square tiles.
const YT = 512, yardTiles = new Map(); // `${res}|${tx}|${ty}` -> { g, res, tx, ty, used }
let yardTick = 0, yardFar = null, yardRes = 0; // yardFar = the whole yard, small, shown under tiles that aren't ready yet; yardRes = last zoom step with all its tiles ready
function clearYardTiles() { for (const t of yardTiles.values()) t.g.canvas.width = 0; yardTiles.clear(); yardFar = null; }
function paintTile(g, res, tx, ty, r) { // r = world rect to repaint (default: the whole tile)
  const n = YT / res, x0 = tx * n, y0 = ty * n;
  g.setTransform(1, 0, 0, 1, 0, 0); g.save(); g.beginPath();
  if (r) { const a = Math.floor((r.x0 - x0) * res), b = Math.floor((r.y0 - y0) * res); g.rect(a, b, Math.ceil((r.x1 - x0) * res) - a, Math.ceil((r.y1 - y0) * res) - b); } else g.rect(0, 0, YT, YT);
  g.clip();
  g.setTransform(res, 0, 0, res, -x0 * res, -y0 * res);
  paintYard(g, r || { x0, y0, x1: x0 + n, y1: y0 + n });
  g.restore();
}
function refreshGround() { // painted ground changed: rebuild its shapes, then the bits of tile that show them
  if (!gDirty.size && !gRects.length) return;
  const all = gDirty.has('all');
  buildGround();
  if (all) clearYardTiles();
  else for (const r of gRects) for (const [k, t] of yardTiles) {
    const n = YT / t.res; if (r.x1 < t.tx * n || r.x0 > (t.tx + 1) * n || r.y1 < t.ty * n || r.y0 > (t.ty + 1) * n) continue;
    if (yardTick - t.used > 2) { t.g.canvas.width = 0; yardTiles.delete(k); } else paintTile(t.g, t.res, t.tx, t.ty, r);
  }
  if (gRects.length) yardFar = null;
  gRects.length = 0;
}
function drawYard(v) {
  const c = ctx, res = resStep(), k = DPR * cam.z, ox = DPR * vcx() - cam.x * k, oy = DPR * vcy() - cam.y * k;
  refreshGround(); yardTick++;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#4a7230'; c.fillRect(0, 0, cv.width, cv.height); // lawn outside the fence
  const range = rs => { const n = YT / rs; return [Math.floor(Math.max(v.x0, -20) / n), Math.floor(Math.max(v.y0, -20) / n), Math.floor(Math.min(v.x1, YW + 20) / n), Math.floor(Math.min(v.y1, YH + 20) / n)]; };
  const put = rs => { // tile edges land on whole pixels so no seams show
    const [a, b, d, e] = range(rs), n = YT / rs;
    for (let tx = a; tx <= d; tx++) for (let ty = b; ty <= e; ty++) {
      const t = yardTiles.get(`${rs}|${tx}|${ty}`); if (!t) continue;
      t.used = yardTick;
      const x = Math.round(ox + tx * n * k), y = Math.round(oy + ty * n * k);
      c.drawImage(t.g.canvas, x, y, Math.round(ox + (tx + 1) * n * k) - x, Math.round(oy + (ty + 1) * n * k) - y);
    }
  };
  const [a, b, d, e] = range(res);
  let missing = 0, built = 0, seen = 0;
  for (let tx = a; tx <= d; tx++) for (let ty = b; ty <= e; ty++) {
    seen++; const key = `${res}|${tx}|${ty}`; if (yardTiles.has(key)) continue;
    if (built && !canBuild()) { missing++; continue; } // always at least one a frame
    const g = softCanvas(YT, YT); paintTile(g, res, tx, ty); built++;
    yardTiles.set(key, { g, res, tx, ty, used: yardTick });
  }
  if (missing) {
    if (!yardFar) {
      const m = 24, f = Math.min(1, 640 / Math.max(YW + 2 * m, YH + 2 * m)), g = softCanvas(Math.ceil((YW + 2 * m) * f), Math.ceil((YH + 2 * m) * f));
      g.setTransform(f, 0, 0, f, m * f, m * f); paintYard(g, { x0: -m, y0: -m, x1: YW + m, y1: YH + m }); yardFar = { g, m, f };
    }
    const F = yardFar; c.drawImage(F.g.canvas, ox - F.m * k, oy - F.m * k, F.g.canvas.width / F.f * k, F.g.canvas.height / F.f * k);
    if (yardRes && yardRes !== res) put(yardRes);
  } else yardRes = res;
  put(res);
  const cap = Math.max(24, seen * 2);
  if (yardTiles.size > cap) for (const [key, t] of [...yardTiles].sort((p, q) => p[1].used - q[1].used)) { if (yardTiles.size <= cap || t.used === yardTick) break; t.g.canvas.width = 0; yardTiles.delete(key); }
  worldTransform();
}
function paintYard(c, v) { // everything in the yard that never moves, for world rect v
  c.fillStyle = '#4a7230'; c.fillRect(v.x0 - 2, v.y0 - 2, v.x1 - v.x0 + 4, v.y1 - v.y0 + 4);
  c.fillStyle = '#0003'; c.fillRect(6, 8, YW, YH);
  c.fillStyle = sandPat; c.fillRect(0, 0, YW, YH);
  // one path per colour: hundreds of separate little strokes are what slows small tablets down
  const peb = PEBBLE.map(() => new Path2D()), shine = new Path2D(), grass = GRASS.map(() => new Path2D());
  for (const d of deco) {
    if (!inView(d, 30, v)) continue;
    if (d.t === 'pebble') {
      const P = peb[d.c]; P.moveTo(d.x + d.s * Math.cos(d.rot), d.y + d.s * Math.sin(d.rot)); P.ellipse(d.x, d.y, d.s, d.s * 0.75, d.rot, 0, 7);
      const hx = d.x - d.s * 0.3, hy = d.y - d.s * 0.3; shine.moveTo(hx + d.s * 0.35, hy); shine.ellipse(hx, hy, d.s * 0.35, d.s * 0.25, 0, 0, 7);
    } else {
      for (const b of d.blades) {
        const G = grass[b.c]; G.moveTo(d.x, d.y);
        G.quadraticCurveTo(d.x + Math.cos(b.a) * b.l * 0.5 + 3, d.y + Math.sin(b.a) * b.l * 0.5, d.x + Math.cos(b.a) * b.l, d.y + Math.sin(b.a) * b.l);
      }
    }
  }
  peb.forEach((P, i) => { c.fillStyle = PEBBLE[i]; c.fill(P); });
  c.fillStyle = '#ffffff40'; c.fill(shine);
  c.lineWidth = 2; c.lineCap = 'round';
  grass.forEach((G, i) => { c.strokeStyle = GRASS[i]; c.stroke(G); });
  drawChunks(gChunks, v, c);
  // wooden fence
  c.strokeStyle = '#6b4a2a'; c.lineWidth = 7; c.strokeRect(-4, -4, YW + 8, YH + 8);
  c.strokeStyle = '#9a6e40'; c.lineWidth = 3; c.strokeRect(-4, -4, YW + 8, YH + 8);
  c.fillStyle = '#5a3c20';
  for (let x = -4; x <= YW + 4; x += 60) for (const y of [-4, YH + 4]) { c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); }
  for (let y = 56; y < YH; y += 60) for (const x of [-4, YW + 4]) { c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill(); }
}

// ---------- persistence ----------
// v3 keeps several yards. The yard on screen lives in the usual globals; the others are stored packed.
// Older saves (v2, v1) are read once and become "My Yard"; the v2 save is left untouched as a backup.
const SAVE3 = 'turtle-save-v3', SAVE = 'turtle-save-v2', OLD_SAVE = 'turtle-save-v1';
const KEEP = ['name', 'tint', 'traits', 'st', 'x', 'y', 'a', 'gut', 'growth', 'mud', 'chub', 'diet', 'born', 'arrived', 'morph', 'acc', 'vices', 'lessons', 'tricks', 'trickedAt'];
let yards = [null], yardIdx = 0, yardName = 'My Yard';
const packTurtle = t => Object.fromEntries(KEEP.map(k => [k, t[k]]));
let wildPool = [], wildNets = [0, 0, 0], strayDone = -1; // released + native wild turtles (shared across yards), nets owned per tier
const own = t => t.releasing === undefined && !t.guest; // your turtles (not fading away, not a friend's visiting turtle)
function packYard() {
  return {
    name: yardName, t: Date.now(),
    turtles: turtles.filter(own).map(packTurtle), sel: Math.max(0, turtles.filter(own).indexOf(sel)),
    poops, level: bowl.level,
    foods: foods.map(({ x, y, type, bites, max, rot, fromFeeder, slot, t }) => ({ x, y, type, bites, max, rot, fromFeeder, slot, t })),
    up: Object.fromEntries(Object.entries(up).filter(([k]) => !SHARED_UP.includes(k))),
    objs: objs.map(({ kind, type, seed, x, y, rot, col }) => ({ kind, type, seed, x, y, rot, col })), plots, ground,
    bowlPos: { x: bowl.x, y: bowl.y }, cam: { x: cam.x, y: cam.y, z: cam.z },
  };
}
function setYardState(y) { // put a packed yard into the globals (no layout yet: call applyYard after)
  yardName = y.name || 'My Yard';
  poops = y.poops || []; bowl.level = y.level ?? 1; foods = y.foods || [];
  turtles = (y.turtles || []).map(o => makeTurtle({ ...o, gut: o.gut || [] }));
  sel = turtles[y.sel] || turtles[0];
  const shared = Object.fromEntries(SHARED_UP.map(k => [k, up[k]]));
  up = { ...JSON.parse(JSON.stringify(UP0)), ...(y.up || {}), ...shared }; up.size = { ...(up.size || {}) };
  objs = (y.objs || []).map(o => (o.kind === 'tree' ? { kind: 'deco', type: 'tree', seed: o.seed ?? Math.random(), x: o.x, y: o.y } : unspin(o)));
  plots = y.plots || [];
  if (!y.ground || y.ground !== ground) { ground = y.ground || {}; groundChanged(); } // same object = same tiles (visits resend the yard often)
  if (y.bowlPos) Object.assign(bowl, y.bowlPos); else if (base) { bowl.x = base.w - 60; bowl.y = 58; }
  if (y.cam) Object.assign(cam, y.cam);
}
// Older saves sized the yard to the screen they started on. Scale everything to the standard size once,
// keeping each thing in the same relative spot.
function rescaleToStandard() {
  if (!base || (base.w === STD_BASE.w && base.h === STD_BASE.h)) return;
  const sx = STD_BASE.w / base.w, sy = STD_BASE.h / base.h, P = p => { if (p && typeof p.x === 'number') { p.x *= sx; p.y *= sy; } };
  yards[yardIdx] = packYard();
  for (const y of yards) {
    if (!y) continue;
    for (const list of [y.turtles, y.objs, y.poops, y.foods]) (list || []).forEach(P);
    P(y.bowlPos); P(y.cam);
    if (y.ground) { // move painted tiles to where their centre lands now
      const g2 = {};
      for (const [k, t] of Object.entries(y.ground)) { const [c, r] = k.split(',').map(Number); g2[`${Math.floor((c + 0.5) * TILE * sx / TILE)},${Math.floor((r + 0.5) * TILE * sy / TILE)}`] = t; }
      y.ground = g2;
    }
  }
  loot.treasures.forEach(P); P(loot.gift);
  base = { ...STD_BASE };
  setYardState(yards[yardIdx]);
}
let loadingBackup = false;
function save() {
  if (LAB || TRAILER || loadingBackup) return; // a backup is being loaded: don't write the old game over it
  yards[yardIdx] = visit?.home || packYard(); // visiting a friend: your own yard waits in visit.home
  localStorage.setItem(SAVE3, JSON.stringify({
    v: 3, yards, active: yardIdx, base, t: Date.now(),
    shared: { stars, lastDaily, loot, closet, wildPool, wildNets, strayDone, ...Object.fromEntries(SHARED_UP.map(k => [k, up[k]])) },
  }));
}
// Loads the save. Returns { away (seconds), fresh, legacy (old screen coordinates), newStars }.
function load() {
  if (TRAILER) { turtles = [makeTurtle({ morph: {} })]; sel = turtles[0]; stars = 99999; return { away: 0, fresh: true }; } // never touch the real save
  let d3 = null;
  try { d3 = JSON.parse(localStorage.getItem(SAVE3)); } catch { }
  if (d3?.yards?.length) {
    const sh = d3.shared || {};
    base = d3.base || null; stars = sh.stars ?? 30; lastDaily = sh.lastDaily || '';
    loot = { ...loot, ...(sh.loot || {}) };
    wildPool = sh.wildPool || []; wildNets = sh.wildNets || [0, 0, 0]; strayDone = sh.strayDone ?? -1;
    for (const k of SHARED_UP) if (sh[k] !== undefined) up[k] = sh[k];
    closet = {};
    for (const [k, n] of Object.entries(sh.closet || {})) if (n > 0) toCloset(k, Math.floor(n));
    for (const t of [...d3.yards.flatMap(y => y?.turtles || []), ...wildPool]) if (t) emptyOldCloset(t);
    yards = d3.yards; yardIdx = clamp(d3.active | 0, 0, yards.length - 1);
    const y = yards[yardIdx];
    setYardState(y);
    if (!turtles.length) { turtles = [makeTurtle()]; sel = turtles[0]; }
    return { away: clamp((Date.now() - (y.t || Date.now())) / 1000, 0, 7 * 86400), hadBowl: !!y.bowlPos };
  }
  let d = null; // no v3 yet: upgrade from the single-yard save
  try { d = JSON.parse(localStorage.getItem(SAVE)); } catch { }
  if (!d) { // migrate the single-turtle save
    try {
      const o = JSON.parse(localStorage.getItem(OLD_SAVE));
      if (o) d = { turtles: [{ name: 'Shelly', st: o.st, x: o.x, y: o.y, a: o.a, gut: o.gut, growth: o.growth ?? 0.12 }], sel: 0, poops: o.poops, level: o.level, t: o.t };
    } catch { }
  }
  if (!d || !d.turtles?.length) { turtles = [makeTurtle({ morph: rollMorph() })]; sel = turtles[0]; stars = 15; return { away: 0, fresh: true }; }
  poops = d.poops || []; bowl.level = d.level ?? 1; foods = d.foods || [];
  turtles = d.turtles.map(o => makeTurtle({ ...o, gut: o.gut || [] }));
  sel = turtles[d.sel] || turtles[0];
  base = d.base || null; up = { ...up, ...(d.up || {}) }; up.size = { ...(up.size || {}) }; objs = (d.objs || []).map(o => (o.kind === 'tree' ? { kind: 'deco', type: 'tree', seed: o.seed ?? Math.random(), x: o.x, y: o.y } : unspin(o))); plots = d.plots || [];
  stars = d.stars ?? 30; lastDaily = d.lastDaily || '';
  loot = { ...loot, ...(d.loot || {}) };
  if (d.bowlPos) Object.assign(bowl, d.bowlPos);
  if (d.cam) Object.assign(cam, d.cam);
  return { away: clamp((Date.now() - d.t) / 1000, 0, 7 * 86400), legacy: !d.world, newStars: d.stars === undefined, hadBowl: !!d.bowlPos };
}

// ---------- life goes on while the game is closed ----------
// Rates while away (per second). Turtles drink
// from the bowl / eats leftover food by itself. Run out of both and health starts dropping.
const AWAY_FLOOR = 15;
const AWAY = { // tuned for a ~7-8 h school day (fine, just hungry/thirsty), while skipping a full 24 h hurts health
  hunger: 100 / (12 * 3600), thirst: 100 / (9 * 3600), happy: 100 / (16 * 3600), dirty: 100 / (36 * 3600),
  hurt: 100 / (12 * 3600), filth: 100 / (22 * 3600), heal: 100 / (10 * 3600), // full recovery takes ~10 h away
};
// Random illness: rare (~every few days, 36-72 h cooldown), lasts ~1.5-3 h. Cured by a vet kit;
// great care (fed, watered, happy, clean, warm) halves the time and stops the extra health drain.
const illCare = s => s.hunger > 70 && s.thirst > 70 && s.happy > 55 && (s.clean ?? 100) > 50 && !(s.warm < MOOD.cold);
function illTick(t, dt, now, canCatch = true) {
  const s = t.st;
  if (!s.illNext) s.illNext = now + rand(18, 36) * 3600e3; // existing/new turtles get a grace period first
  if (!s.ill && canCatch && now > s.illNext &&Math.random() < dt / (30 * 3600) * (nearPoops(t) >= 3 || s.happy < 30 ? 2 : 1)) {
    s.ill = now + rand(1.5, 3) * 3600e3; s.illNext = s.ill + rand(36, 72) * 3600e3; t.illNew = true;
  }
  if (!s.ill) return false;
  if (illCare(s)) s.ill -= dt * 1000; // well looked after: recovers twice as fast
  if (now >= s.ill) { s.ill = 0; t.illOver = true; return false; }
  return true;
}
function healthStep(t, dt, r, now = Date.now(), canCatch = true) {
  const s = t.st, ill = illTick(t, dt, now, canCatch);
  let d = 0;
  if (s.hunger <= 0) d -= r.hurt;
  if (s.thirst <= 0) d -= r.hurt;
  if ((s.clean ?? 100) < 25) d -= r.filth;
  if (s.happy <= 10) d -= r.filth;
  if (d === 0 && s.hunger > 40 && s.thirst > 40 && (s.clean ?? 100) >= 25) d = r.heal;
  if (ill) { if (d > 0) d = 0; if (!illCare(s)) d -= r.hurt * 0.15; } // no healing while ill; neglect makes it worse
  s.health = clamp(s.health + d * dt, 0, ill ? Math.min(100, SICK - 1) : 100);
}
function daytimeFactor(ms) {
  const d = new Date(ms);
  const hour = d.getHours() + d.getMinutes() / 60;
  // Smooth curve: ~0.6 at midnight, ~1.45 at 13:00
  const sun = Math.sin(((hour - 6) / 24) * Math.PI * 2);
  return clamp(1.02 + sun * 0.42, 0.58, 1.46);
}

// Player check-ins: tap the jammed feeder, weedy garden or mucky fountain to fix it
function tendAt(p) {
  const f = objOf('feeder'), g = objOf('garden'), near = (o, r) => o && dist(p, o) < r / cam.z + (o.r || 40);
  let msg = null;
  if (up.jam && near(f, 30)) { up.jam = false; msg = 'Feeder unjammed!'; emit(f.x, f.y, 'sparkle', 8); }
  else if ((up.weeds || 0) > 0.15 && near(g, 60)) { up.weeds = 0; msg = 'Garden weeded!'; emit(g.x, g.y, 'sparkle', 10); }
  else if ((up.algae || 0) > 0.15 && BOWLS[up.bowl].refill && dist(p, bowl) < bowl.r + 20 / cam.z) { up.algae = 0; msg = 'Fountain scrubbed!'; emit(bowl.x, bowl.y, 'drop', 10); }
  if (!msg) return false;
  buzz(15); snd.play('click'); say(msg); save();
  return true;
}

// Only a turtle or two feel your absence: the rest get by on their own (bugs, dew, each other).
// Grumpy, hungry-natured or already-glum turtles are likelier to be the needy ones.
const NEEDY_FLOOR = { happy: 40, hunger: 35, thirst: 35, health: SICK + 10 };
function pickNeedy(secs) {
  const live = turtles.filter(t => !t.guest);
  const n = Math.min(live.length, secs > 30 * 3600 ? 2 : 1); // a long absence: two
  const w = live.map(t => ({ t, w: 0.5 + (1 - t.traits.friendly) + t.traits.appetite * 0.6 + (100 - t.st.happy) / 60 + (t.st.health < SICK ? 2 : 0) }));
  const out = new Set();
  while (out.size < n) {
    let x = Math.random() * w.reduce((a, o) => a + o.w, 0);
    const i = w.findIndex(o => (x -= o.w) <= 0);
    out.add(w.splice(i < 0 ? w.length - 1 : i, 1)[0].t);
  }
  return out;
}

function simulateAway(secs) {
  const n = Math.ceil(secs / 60), dt = secs / n; // one-minute steps
  const needy = pickNeedy(secs);
  const rep = turtles.map(t => ({
    t, ate: 0, drank: 0, pooped: 0, stage0: stageOf(t.growth),
    starved: false, parched: false, lowHealth: 100, needy: needy.has(t),
    // the easygoing ones never end up worse than this (or than they already were)
    floor: Object.fromEntries(Object.entries(NEEDY_FLOOR).map(([k, v]) => [k, Math.min(t.st[k] ?? 100, v)])),
  }));
  let dryAt = null, fed = 0, feedAcc = 0;
  const pond = objOf('pond'), feeder = up.feeder && objOf('feeder');
  const B = BOWLS[up.bowl], F = FEEDERS[up.feeder];
  const enrich = Math.max(0.65, 1 - 0.03 * structCount()); // weaker passive buffer while away
  const lamp = objOf('lamp'), t0ms = Date.now() - secs * 1000;
  let crabAcc = 0, cleaned = 0, grown = 0;
  const jam0 = !!up.jam;
  up.weeds = up.weeds || 0; up.algae = up.algae || 0;
  const hrs = secs / 3600, crabCap = Math.round(up.crab * (3 + Math.min(3, hrs / 4))); // small per-trip cap

  for (let i = 0; i < n; i++) {
    const simNow = t0ms + (i + 1) * dt * 1000;
    const day = daytimeFactor(simNow);
    const activeDay = day >= 1.0;
    const elapsedH = (i + 1) * dt / 3600;

    // Garden gets weedy while unattended; weeds slow crops until you tend it
    if (up.garden) {
      up.weeds = Math.min(1, up.weeds + dt / (activeDay ? 5 : 8) / 3600); // fully overgrown in ~6h
      if (Math.random() < (activeDay ? 0.55 : 0.7) * (1 - 0.85 * up.weeds)) grown += gardenTick(simNow);
    }

    // Fountain builds up algae: slower refill, and drinks hydrate less
    if (B.refill) {
      up.algae = Math.min(1, up.algae + dt / (activeDay ? 8 : 12) / 3600); // fully mucky in ~10h
      bowl.level = Math.min(1, bowl.level + dt * B.refill * (1 - 0.75 * up.algae) / (activeDay ? 12000 : 9000));
    }

    // Autofeeder can jam (more likely by day and the longer you're gone); stays jammed until tapped
    if (feeder && !up.jam && Math.random() < dt / 3600 * (activeDay ? 0.08 : 0.03) * (1 + elapsedH / 6)) up.jam = true;

    // Autofeeder is less reliable/generous while you're gone
    if (feeder && !up.jam) {
      feedAcc += dt;
      const awayInterval = F.awayEvery * (activeDay ? 1.75 : 1.45);
      if (feedAcc >= awayInterval) {
        feedAcc -= awayInterval;
        if (foods.length < 3 && turtles.some(t => t.st.hunger < 55)) {
          foods.push(feederFood(feeder, F));
          fed++;
        }
      }
    }

    for (const r of rep) {
      const t = r.t, s = t.st;
      if (t.arrived && simNow < t.arrived) continue;

      const hungerRate = AWAY.hunger * lerp(0.9, 1.25, t.traits.appetite) * day * (lamp ? 0.98 : 1);
      const thirstRate = AWAY.thirst * day * (activeDay ? 1.2 : 0.85);

      s.hunger = clamp(s.hunger - dt * hungerRate, 0, 100);
      s.thirst = clamp(s.thirst - dt * thirstRate, 0, 100);

      if (s.thirst < 55 && (pond || waterTiles.length)) {
        // Pond helps, but doesn't fully offset heavy daytime thirst
        s.thirst = clamp(s.thirst + (activeDay ? 35 : 55), 0, 90);
        r.drank++;
        r.pond = true;
      } else if (s.thirst < 55 && bowl.level > 0.01) {
        const sip = Math.min(bowl.level, (0.25 * day) / B.cap);
        bowl.level -= sip;
        s.thirst = clamp(s.thirst + sip * B.cap * 230 * (1 - 0.5 * (B.refill ? up.algae : 0)), 0, 100);
        r.drank++;
        if (bowl.level <= 0.01 && dryAt === null && !B.refill) dryAt = i * dt;
      }

      if (s.hunger < 65 && foods.length) {
        const f = foods.shift();
        if (f.slot !== undefined && plots[f.slot]) plots[f.slot].t0 = simNow + 1800 * 1000; // slower regrowth when unattended
        s.hunger = clamp(s.hunger + f.bites * 9, 0, 100);
        r.ate++;
        t.diet.push(f.type);
        if (t.diet.length > 6) t.diet.shift();
        if (f.type === 'berry') t.chub = clamp(t.chub + 0.05, 0, 1);
        t.growth = clamp(t.growth + f.bites * GROW_PER_BITE * GROW_RATE * 0.55, 0, 1);
        t.gut.push(rand(14, 24) * 40 / day); // digests faster during active daytime
      }

      for (let g = t.gut.length - 1; g >= 0; g--) {
        t.gut[g] -= dt * (activeDay ? 1.25 : 0.8);
        if (t.gut[g] <= 0) {
          t.gut.splice(g, 1);
          r.pooped++;
          if (poops.length < 18) {
            poops.push({ x: rand(40, YW - 40), y: rand(40, YH - 40), s: rand(0.85, 1.15), born: 1 });
          }
        }
      }

      let drain = (AWAY.happy * day + poops.length * AWAY.dirty * (activeDay ? 1.35 : 1)) * enrich;
      if (s.hunger < 30 || s.thirst < 30) drain += AWAY.happy * 3.0;
      s.happy = clamp(s.happy - dt * drain, 0, 100);

      s.social = clamp(
        s.social + dt * AWAY.happy * (turtles.length > 1 ? 1.6 : -lerp(0.9, 2.4, t.traits.friendly)) * day,
        10,
        100
      );
      s.energy = clamp(s.energy - dt * (activeDay ? 0.025 : -0.01), 0, 100);
      t.chub = clamp(t.chub - dt * 0.000018, 0, 1);

      if (r.ill0 === undefined) r.ill0 = !!s.ill;
      if (!r.needy) for (const k of ['happy', 'hunger', 'thirst']) s[k] = Math.max(s[k], r.floor[k]);
      healthStep(t, dt, AWAY, simNow, r.needy); // only the needy ones can catch a bug while you're out
      if (s.ill) r.gotIll = true;
      s.health = Math.max(s.health, r.needy || s.ill ? AWAY_FLOOR : r.floor.health); // a bug caught before you left still runs its course

      if (s.health > 65 && s.hunger > 50 && s.thirst > 50) {
        t.growth = clamp(t.growth + dt * GROW_PER_SEC * GROW_RATE * 0.55 * (lamp ? 1.08 : 1), 0, 1);
      }

      if (s.hunger <= 0) r.starved = true;
      if (s.thirst <= 0) r.parched = true;
      r.lowHealth = Math.min(r.lowHealth, s.health);
    }

    // Crabs slow down over long absences and hit a per-trip cleanup cap
    if (up.crab) {
      const maxClean = crabCap;
      if (cleaned < maxClean) {
        crabAcc += dt;
        const fatigue = (1 + cleaned * 0.25) ** 1.5 * (1 + elapsedH / 8); // tire fast, and more the longer you're gone
        const every = (2400 / up.crab) * fatigue;
        while (crabAcc >= every && cleaned < maxClean) {
          crabAcc -= every;
          if (poops.length) {
            poops.pop();
            cleaned++;
          }
        }
      }
    }
  }

  turtles.forEach(t => { soilStep(t, secs * 0.4); t.mud = Math.max(0, (t.mud || 0) - secs / 1200); });
  const chilly = darkness() > 0.5 && !lamp && !['hut', 'cave', 'heatrock', 'mossbed'].some(objOf);
  turtles.forEach(t => t.st.warm = chilly ? Math.min(t.st.warm, 35) : 100);
  turtles.forEach(t => t.S = sizeFor(t.growth));
  return { secs, rep, dryAt, fed, cleaned, grown, jammed: !jam0 && up.jam, stillJammed: jam0 && up.jam, weeds: up.weeds, algae: B.refill ? up.algae : 0 };
}

const fmtTime = s => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor(m % 1440 / 60)} h`; }; // round once, so never "1 h 60 min"
function showAway(report, where) {
  const box = document.getElementById('away');
  const lines = [];
  for (const r of report.rep) {
    const t = r.t, s = t.st, bits = [];
    if (r.ate) bits.push(`ate ${r.ate} leftover snack${r.ate > 1 ? 's' : ''}`);
    if (r.drank) bits.push(r.pond ? 'swam and drank in the pond' : 'drank from the bowl');
    if (r.pooped) bits.push(`pooped ${r.pooped}×`);
    if (r.gotIll && !r.ill0) bits.push(s.ill ? 'caught a bug 🤒' : 'caught a bug but got over it');
    const stage = stageOf(t.growth);
    if (stage !== r.stage0) bits.push(`grew into ${aStage(stage)}! 🎉`);
    const now = [];
    if (s.health < SICK) now.push('🤒 <b>sick</b>');
    if (s.hunger < 30) now.push('🥬 very hungry');
    if (s.thirst < 30) now.push('💧 thirsty');
    if (s.happy < 30) now.push('😢 sad');
    if (s.social < MOOD.lonely) now.push('🤗 lonely');
    if (!now.length) now.push('😊 doing great');
    lines.push(`<div class="who">${turtleThumb(t, 32)}${esc(t.name)}</div><div>${bits.length ? bits.join(', ') + '.' : 'Mostly napped.'}</div><div>Now: ${now.join(' · ')}</div>`);
  }
  const extra = [];
  if (report.dryAt !== null) extra.push(`💧 The water bowl ran dry ${fmtTime(report.dryAt)} after you left.`);
  if (report.grown) extra.push(`🥬 The garden grew ${report.grown} veggie${report.grown > 1 ? 's' : ''}.`);
  if (report.cleaned) extra.push(`🦀 The crab${up.crab > 1 ? 's' : ''} cleaned up ${report.cleaned} mess${report.cleaned > 1 ? 'es' : ''}.`);
  if (report.fed) extra.push(`🥫 The feeder dropped ${report.fed} snack${report.fed > 1 ? 's' : ''}.`);
  if (report.jammed || report.stillJammed) extra.push(`⚠️ The feeder ${report.jammed ? 'jammed while you were out' : 'is still jammed'}. Tap it to fix.`);
  if (report.weeds > 0.3) extra.push(`🌿 The garden is ${report.weeds > 0.7 ? 'overgrown' : 'getting weedy'}. Tap it to tend.`);
  if (report.algae > 0.3) extra.push(`🟢 The fountain is ${report.algae > 0.7 ? 'clogged with algae' : 'getting mucky'}. Tap it or refill to clean.`);
  if (poops.length) extra.push(`🧹 ${poops.length} mess${poops.length > 1 ? 'es' : ''} to clean up.`);
  box.querySelector('.body').innerHTML = `<div class="when">${where ? `${esc(where)}: last visited ${fmtTime(report.secs)} ago` : `You were away ${fmtTime(report.secs)}`}</div>` + lines.join('<hr>') + (extra.length ? '<hr>' + extra.join('<br>') : '');
  box.hidden = false;
}

// ---------- particles ----------
function emit(x, y, kind, n = 1) {
  for (let i = 0; i < n; i++) {
    const p = { x, y, kind, t: 0, life: 1, vx: rand(-20, 20), vy: rand(-40, -15), r: rand(0, 6) };
    if (kind === 'crumb') { p.vx = rand(-50, 50); p.vy = rand(-50, 50); p.life = 0.5; }
    if (kind === 'drop') { p.vx = rand(-60, 60); p.vy = rand(-60, 60); p.life = 0.6; }
    if (kind === 'ripple') { p.vx = p.vy = 0; p.life = 0.8; }
    if (kind === 'sparkle') { p.vx = rand(-70, 70); p.vy = rand(-70, 70); p.life = 0.7; }
    if (kind === 'heart' || kind === 'grr' || kind === 'idea' || kind === 'note' || kind === 'zzz') { p.life = 1.4; p.vx = rand(-15, 15); }
    if (kind === 'mud') { p.vx = rand(-50, 50); p.vy = rand(-50, 50); p.life = 0.6; }
    parts.push(p);
  }
}

// ---------- turtle brain ----------
function goalFor() {
  if (T.userTarget) return { p: T.userTarget, reach: 12, by: 'body', arrive: () => { T.userTarget = null; st.happy = clamp(st.happy + 1, 0, 100); } };
  // food nobody else is already munching on
  const free = foods.filter(f => (!f.eater || f.eater === T || f.eater.eat?.f !== f) && !carried(f) && !leftForFriend(f));
  if (free.length && st.hunger < lerp(75, 98, T.traits.appetite)) { // picky eaters wait until they're hungrier
    const f = free.reduce((b, f) => (dist(f, T) < dist(b, T) ? f : b));
    return { p: f, reach: 12, by: 'mouth', arrive: () => { T.eat = { f, t: 0 }; f.eater = T; } };
  }
  const crop = !visit && st.hunger < lerp(75, 98, T.traits.appetite) && ripeCrop(T);
  if (crop) return { p: crop, reach: 14, by: 'mouth', arrive: () => { T.cropEat = { ...crop, t: 0 }; } };
  if (st.thirst < 65) {
    const pond = objOf('pond'), w = nearestWater(T);
    if (w && (bowl.level <= 0.08 || dist(T, w) < dist(T, bowl)) && (!pond || dist(T, w) < dist(T, pond) - POND.rx)) // painted water is closest
      return { p: w, reach: TILE * 0.5 + 4, bodyReach: TILE * 0.5 + S * 0.9 + 6, by: 'mouth', arrive: () => { T.drinkT = 2.6; T.drinkFrom = 'water'; actStar(); } }; // reaching the edge is enough
    if (pond && (bowl.level <= 0.08 || dist(T, pond) - POND.rx < dist(T, bowl))) { // drink at the near edge of the pond
      const a = Math.atan2(T.y - pond.y, T.x - pond.x) - (pond.rot || 0);
      const p = wld(pond, Math.cos(a) * POND.rx * 0.8, Math.sin(a) * POND.ry * 0.8);
      return { p, reach: 12, by: 'mouth', arrive: () => { T.drinkT = 2.6; T.drinkFrom = pond; actStar(); } };
    }
    if (bowl.level > 0.08) return { p: bowl, reach: bowl.r + 4, bodyReach: bowl.r + S * 0.9 + 6, by: 'mouth', arrive: () => { T.drinkT = 2.6; T.drinkFrom = bowl; actStar(); } }; // bumping the rim is close enough
  }
  const bl = balls.length ? balls.reduce((a, b) => dist(T, a) < dist(T, b) ? a : b) : null;
  if (bl && st.hunger > 15 && st.thirst > 15 && (T.traits.playful > 0.3 || st.happy < 40)) { // lazy turtles only play when they're down
    return { p: bl, reach: 14 + bl.r, by: 'mouth', arrive: () => withBall(bl, nudgeBall), keepGoing: true };
  }
  if (T.outing) {
    const o = T.outing;
    return { p: o.route[0], reach: 14, by: 'body', slow: !o.then, arrive: () => {
      o.route.shift();
      if (o.route.length) return;
      T.outing = null; T.idleT = rand(2, 6) * lerp(2.2, 0.5, T.traits.curious);
      if (o.then === 'bask') { T.rest = { kind: 'bask', t: rand(8, 16) * (o.on === 'lookout' ? 1.6 : 1), on: o.on }; actStar(o.on === 'lookout' ? 2 : 1); }
      if (o.then === 'mist') { st.happy = clamp(st.happy + 4, 0, 100); emit(T.x, T.y - S, 'heart'); actStar(); }
      if (o.then === 'swim') actStar();
      if (o.then === 'hide') { T.rest = { kind: 'hide', t: rand(10, 20) }; actStar(); }
      if (o.then === 'tunnel') { st.happy = clamp(st.happy + 3 + T.traits.curious * 6, 0, 100); emit(T.x, T.y - S, 'heart'); actStar(2); }
      if (o.then === 'sleep') T.rest = { kind: 'sleep', t: rand(40, 120) };
      if (o.then === 'roll') { T.rest = { kind: 'roll', t: rand(3, 5) }; T.mud = 1; st.happy = clamp(st.happy + 8, 0, 100); actStar(); }
      if (o.then === 'mirror') { T.rest = { kind: 'mirror', t: rand(5, 9) }; actStar(); }
      if (o.then === 'greet') { // say hi to a friend
        const f = o.friend;
        if (f && dist(f, T) < (f.S + S) * 1.8) { actStar(); st.social = clamp(st.social + 12, 0, 100); f.st.social = clamp(f.st.social + 6, 0, 100); emit(T.x, T.y - S, 'heart', 2); T.a = Math.atan2(f.y - T.y, f.x - T.x);
          if (reformed(T, 'bumper')) { f.st.happy = clamp(f.st.happy + 5, 0, 100); f.st.social = clamp(f.st.social + 6, 0, 100); emit(f.x, f.y - f.S, 'heart', 2); } } // a gentle nuzzle
      }
      if (o.then === 'furn' && objs.includes(o.on)) {
        const v = DECOS[o.on.type].visit;
        T.rest = { kind: 'bask', t: rand(8, 18) }; if (v.face !== undefined) T.a = v.face;
        st.happy = clamp(st.happy + (v.cheer ? 8 : 3), 0, 100);
        if (v.clean) { T.mud = 0; st.clean = 100; for (let i = 0; i < 8; i++) emit(T.x, T.y, 'drop'); emit(T.x, T.y, 'sparkle', 6); }
        if (v.warm) st.warm = clamp(st.warm + 10, 0, 100);
        if (v.cheer) emit(T.x, T.y - S, 'heart');
        actStar();
      }
      if (o.then === 'slide') { const sl = objOf('slide'); if (sl) T.sliding = { t: 0, from: { x: T.x, y: T.y }, to: wld(sl, -SLIDE.len / 2 - 55, 0) }; }
    } };
  }
  return null;
}

// Pick something to do when idle: a stroll, or a visit to a play structure the turtle's personality likes.
function pickOuting() {
  const tr = T.traits, opts = [];
  const log = objOf('log'), hut = objOf('hut'), pond = objOf('pond'), dkNow = darkness();
  for (const rk of rocksPlaced()) { // each rock pulls different turtles
    const R = ROCKS[rk.kind], { rx, ry } = rockDims(rk);
    let w = 0.2 + (1 - tr.speed) * 0.2;
    if (R.sun && dkNow < 0.3) w += 0.3 * R.sun;
    if (R.nap && st.energy < 50) w += 1;
    if (R.shy) w += (1 - tr.friendly) * 0.6;
    if (R.heat) w += (st.warm < 60 ? 3 : 0) + (dkNow > 0.5 ? 0.5 : 0);
    if (R.climb) w += 0.3 + tr.curious * 0.6;
    if (dkNow > 0.5 && !R.heat) w *= 0.3; // cold stone at night
    opts.push([w, () => {
      const top = R.climb ? { x: rk.x + rand(-0.35, 0.35) * rx, y: rk.y - ry * 0.12 + rand(-0.25, 0.25) * ry } : { x: rk.x + rand(-0.45, 0.45) * rx, y: rk.y + rand(-0.35, 0.35) * ry };
      return { route: R.climb ? [{ x: rk.x - rx * 0.55, y: rk.y + ry * 0.75 }, top] : [top], then: 'bask', on: rk.kind };
    }]);
  }
  const fog = objOf('fog'), cave = objOf('cave');
  if (fog) opts.push([0.1 + tr.playful * 0.3 + tr.curious * 0.2, () => {
    const pt = () => { const a = rand(0, 7), d = rand(30, FOG_R * 0.8); return { x: clamp(fog.x + Math.cos(a) * d, 40, YW - 40), y: clamp(fog.y + Math.sin(a) * d * 0.7, 30, YH - 20) }; };
    return { route: [pt(), pt(), pt()], then: 'mist' };
  }]);
  if (cave) opts.push([0.05 + (1 - tr.friendly) * 0.7 + (st.happy < 40 ? 0.3 : 0), () => ({ route: [wld(cave, 0, CAVE.r + 28), wld(cave, rand(-12, 12), rand(-8, 8))], then: 'hide' })]);
  if (log) opts.push([0.1 + tr.curious * 0.45, () => {
    const e = [wld(log, -LOG.len / 2 - 40, 0), wld(log, LOG.len / 2 + 40, 0)];
    if (dist(T, e[1]) < dist(T, e[0])) e.reverse();
    return { route: e, then: 'tunnel' };
  }]);
  if (hut) opts.push([0.05 + (1 - tr.friendly) * 0.4 + (st.happy < 40 ? 0.3 : 0) + (st.warm < 60 ? 1.5 : 0), () => ({ route: [wld(hut, 0, HUT.r + 30), { x: hut.x, y: hut.y }], then: 'hide' })]);
  if (pond) {
    const spot = () => wld(pond, rand(-0.55, 0.55) * POND.rx, rand(-0.45, 0.45) * POND.ry);
    opts.push([0.1 + tr.playful * 0.4, () => ({ route: [spot(), spot(), spot()], then: 'swim' })]);
  }
  if (waterTiles.length >= 4) { // a swim in your own painted water
    const near = waterTiles.filter(w => dist(w, T) < 500), pool = near.length >= 3 ? near : waterTiles;
    const spot = () => { const w = pool[Math.floor(Math.random() * pool.length)]; return { x: w.x + rand(-10, 10), y: w.y + rand(-10, 10) }; };
    opts.push([0.1 + tr.playful * 0.4, () => ({ route: [spot(), spot(), spot()], then: 'swim' })]);
  }
  const lamp = objOf('lamp'), mud = objOf('mud'), slide = objOf('slide'), mirror = objOf('mirror');
  if (lamp) opts.push([0.15 + (darkness() > 0.5 ? 0.35 : 0) + (st.warm < 60 ? 3 : 0), () => ({ route: [{ x: lamp.x + rand(-50, 50), y: lamp.y + rand(-40, 40) }], then: 'bask' })]);
  if (mud) opts.push([0.05 + tr.playful * 0.3 + tr.curious * 0.1, () => ({ route: [wld(mud, rand(-0.4, 0.4) * MUD.rx, rand(-0.3, 0.3) * MUD.ry)], then: 'roll' })]);
  if (slide) opts.push([0.08 + tr.playful * 0.35 + tr.speed * 0.1, () => {
    const h = SLIDE.len / 2;
    return { route: [wld(slide, -h - 30, 0), wld(slide, -h + 4, 0), wld(slide, h - 10, 0)], then: 'slide' };
  }]);
  if (mirror) opts.push([0.05 + tr.curious * 0.35, () => ({ route: [wld(mirror, 0, 50)], then: 'mirror' })]);
  for (const o of objs) { // lounge on the sofa, watch TV, take a bath, warm up by the fire
    const v = o.kind === 'deco' && DECOS[o.type]?.visit; if (!v) continue;
    let w = v.w;
    if (v.warm) w += st.warm < 60 ? 2 : dkNow > 0.5 ? 0.3 : 0;
    if (v.clean) w += (st.clean ?? 100) < 60 || T.mud > 0 ? 1 : 0;
    if (v.cheer) w += st.happy < 50 ? 0.4 : tr.curious * 0.1;
    opts.push([w, () => ({ route: [wld(o, v.at[0] + rand(-1, 1) * v.sp[0], v.at[1] + rand(-1, 1) * v.sp[1])], then: 'furn', on: o })]);
  }
  const others = turtles.filter(o => o !== T && o.releasing === undefined && !o.dying);
  if (others.length) opts.push([st.social < 40 ? 4 : 0.1 + tr.friendly * 0.3 + (reformed(T, 'bumper') ? 0.4 : 0), () => { // go see a friend
    const f = others.reduce((b, o) => (dist(o, T) < dist(b, T) ? o : b)), d = Math.max(1, dist(f, T)), gap = (f.S + S) * 1.1;
    return { route: [{ x: clamp(f.x + (T.x - f.x) / d * gap, 40, YW - 40), y: clamp(f.y + (T.y - f.y) / d * gap, 30, YH - 20) }], then: 'greet', friend: f };
  }]);
  opts.push([0.7, () => ({ route: [{ x: clamp(T.x + rand(-260, 260), 50, YW - 50), y: clamp(T.y + rand(-260, 260), 50, YH - 50) }] })]);
  let r = Math.random() * opts.reduce((a, o) => a + o[0], 0);
  for (const [w, make] of opts) if ((r -= w) <= 0) return make();
  return opts[opts.length - 1][1]();
}

function nudgeBall() {
  if (T.nudgeCool > 0) return;
  T.nudgeCool = 0.7;
  const toy = TOYS[ball.toy] || TOYS.ball;
  const push = (160 + T.v * 2) * toy.push;
  ball.vx += Math.cos(T.a) * push + rand(-40, 40);
  ball.vy += Math.sin(T.a) * push + rand(-40, 40);
  let joy = lerp(1, 7, T.traits.playful);
  if (ball.toy === 'bell') { joy *= 1.6; emit(ball.x, ball.y - ball.r, 'note'); sfx('bell', ball); } else sfx('boing', ball);
  if (ball.toy === 'treat' && Math.random() < 0.4) { st.hunger = clamp(st.hunger + 4, 0, 100); emit(ball.x, ball.y, 'crumb', 5); }
  st.happy = clamp(st.happy + joy, 0, 100); T.chub = clamp(T.chub - 0.006, 0, 1); st.energy = clamp(st.energy - 0.5, 0, 100);
  emit(T.x, T.y - S, 'heart');
  if (T.playStarCool <= 0) { earn(1, T.x, T.y - S * 2); T.playStarCool = 4; }
  job('play', T.name);
  buzz(8);
}

// A star for something the current turtle did on its own (eating, drinking, basking, sliding...).
// At most one every couple of seconds per turtle, so a big family earns a steady trickle, not a flood.
function actStar(n = 1) {
  if ((T.actCool || 0) > 0) return;
  T.actCool = 2.2; earn(n, T.x, T.y - S * 2);
}
function think(dt) {
  T.nudgeCool -= dt; T.petCool -= dt; T.starCool -= dt; T.playStarCool -= dt; T.actCool = (T.actCool || 0) - dt; T.oops = Math.max(0, (T.oops || 0) - dt); T.huff = Math.max(0, (T.huff || 0) - dt); T.cross = Math.max(0, (T.cross || 0) - dt);
  if (T.lifted) return liftStep(dt);
  if (T.knock) knockStep(dt);
  if (T.sliding) { // whoosh down the slide
    const sl = T.sliding;
    sl.t = Math.min(1, sl.t + dt / 0.8);
    const k = sl.t * sl.t;
    T.x = lerp(sl.from.x, sl.to.x, k); T.y = lerp(sl.from.y, sl.to.y, k);
    T.a = Math.atan2(sl.to.y - sl.from.y, sl.to.x - sl.from.x); T.v = 140; T.headExt = 1;
    T.tailT += dt * 8;
    if (sl.t >= 1) {
      T.sliding = null; T.v = 30; actStar(2); job('slide'); T.chub = clamp(T.chub - 0.02, 0, 1); st.energy = clamp(st.energy - 1.5, 0, 100);
      st.happy = clamp(st.happy + 6 + T.traits.playful * 6, 0, 100); emit(T.x, T.y - S, 'heart', 2);
      if (inPond(T)) for (let i = 0; i < 12; i++) emit(T.x, T.y, 'drop');
    }
    return;
  }
  let want = 0, desiredA = T.a;
  T.lookAt = null;

  if (T.petT > 0) { // shy: pull head in, then pop out happy
    T.petT -= dt;
    T.headExt = lerp(T.headExt, T.petT > 0.5 ? 0 : 1, dt * 8);
  } else if (T.trick) { // showing off
    trickStep(dt);
  } else if (T.mis) { // up to no good
    const m = misStep(dt);
    if (m) ({ want, desiredA } = m);
  } else if (T.cropEat) { // munching a ripe crop: pays its harvest when finished
    const ce = T.cropEat, f = farm().fields[ce.k];
    ce.t += dt; T.lookAt = ce; T.headExt = 0.9 + Math.sin(ce.t * 14) * 0.15;
    if (Math.random() < dt * 3) { emit(ce.x, ce.y, 'crumb', 2); sfx('munch', ce); }
    if (!f || cropK(f) < 1 || ground[ce.k] !== 'soil') T.cropEat = null;
    else if (ce.t > lerp(3, 1.5, T.traits.appetite)) {
      const C = CROPS[f.crop]; delete farm().fields[ce.k]; T.cropEat = null;
      earn(C.stars, ce.x, ce.y - 30); emit(ce.x, ce.y, 'sparkle', 8); say(`${C.icon} ${T.name} ate the ${C.name.toLowerCase()}!`); buzz(8);
      st.hunger = clamp(st.hunger + 30, 0, 100); st.happy = clamp(st.happy + 6, 0, 100); grow(GROW_PER_BITE * 3);
      T.gut.push(rand(15, 28)); job('eat'); save();
    }
  } else if (T.eat) {
    T.eat.t += dt * (eyedUp(T.eat.f) ? 0.2 : 1); // a slow mouthful while a thief creeps up, so there's still something to steal
    T.lookAt = T.eat.f;
    T.headExt = 0.9 + Math.sin(T.eat.t * 14) * 0.15;
    if (T.eat.t > lerp(1.5, 0.75, T.traits.appetite)) { // big appetites chomp faster
      earn(1, T.eat.f.x, T.eat.f.y - 10); // every bite
      const f = T.eat.f; f.bites--; T.eat.t = 0; sfx(f.type === 'berry' ? 'squish' : 'munch', f);
      const want = craving(T);
      if (st.hunger > 90) T.chub = clamp(T.chub + 0.02, 0, 1); // eating when already full
      st.hunger = clamp(st.hunger + (f.type === 'berry' ? 9 : 12), 0, 100);
      st.happy = clamp(st.happy + (want === f.type ? 10 : want ? -1 : f.type === 'berry' ? 5 : 2), 0, 100); // bored of the same old food
      if (want === f.type && f.bites === 1) emit(T.x, T.y - S, 'heart', 2);
      emit(f.x, f.y, 'crumb', 6); buzz(5);
      grow(GROW_PER_BITE * (f.type === 'berry' ? 1.3 : 1) * (0.5 + st.happy / 100));
      if (f.bites <= 0) {
        T.diet.push(f.type); if (T.diet.length > 6) T.diet.shift();
        if (f.type === 'berry') job('berry', T.name);
        job('eat'); if (f.slot !== undefined) job('harvest');
        if (f.type === 'berry') T.chub = clamp(T.chub + 0.05, 0, 1);
        foods = foods.filter(x => x !== f); T.eat = null; T.gut.push(rand(15, 28)); if (f.slot !== undefined && plots[f.slot]) plots[f.slot].t0 = Date.now(); }
    }
    if (T.eat && !foods.includes(T.eat.f)) T.eat = null;
  } else if (T.drinkT > 0) {
    T.drinkT -= dt;
    const fromBowl = T.drinkFrom === bowl;
    T.lookAt = fromBowl ? bowl : null;
    if (fromBowl) T.a += angDiff(T.a, Math.atan2(bowl.y - T.y, bowl.x - T.x)) * Math.min(1, dt * 3); // face the water
    T.headExt = 1 + Math.sin(T.drinkT * 9) * 0.1;
    if (Math.random() < dt * 4) { emit(mouth().x, mouth().y, 'ripple'); sfx('sip', T); }
    st.thirst = clamp(st.thirst + dt * 16, 0, 100);
    if (fromBowl) {
      bowl.level = clamp(bowl.level - dt * 0.09 * (reformed(T, 'tipper') ? 0.5 : 1) / BOWLS[up.bowl].cap, 0, 1);
      if (bowl.level <= 0) T.drinkT = 0;
    }
  } else if (T.rest) { // basking on the rock or hiding in the hut
    T.rest.t -= dt;
    const kind = T.rest.kind;
    T.headExt = lerp(T.headExt, { hide: 0.2, sleep: 0.15, bask: 0.55, roll: 0.8, mirror: 1 }[kind], dt * 3);
    st.happy = clamp(st.happy + dt * ({ hide: 0.5 + (1 - T.traits.friendly) * 0.6, sleep: 0.1, bask: 0.6, roll: 0.8, mirror: T.traits.friendly < 0.35 ? -0.1 : 0.5 }[kind]), 0, 100);
    if (kind === 'sleep' && Math.random() < dt * 0.6) emit(T.x + S * 0.5, T.y - S, 'zzz');
    if (kind === 'roll') { T.a += Math.sin(T.rest.t * 12) * dt * 4; if (Math.random() < dt * 6) emit(T.x, T.y, 'mud'); }
    if (kind === 'mirror') {
      T.a += angDiff(T.a, -Math.PI / 2) * Math.min(1, dt * 4);
      if (Math.random() < dt * 0.7) emit(T.x, T.y - S, T.traits.friendly < 0.35 ? 'grr' : 'heart');
    }
    if (T.rest.t <= 0 || T.userTarget || (foods.length && st.hunger < 60) || st.thirst < 35 || (kind === 'sleep' && darkness() < 0.3 && st.energy > 90)) {
      if (kind === 'sleep' && T.rest.t <= 0 && st.energy < 60 && !T.userTarget && st.thirst >= 35 && !(foods.length && st.hunger < 60)) T.rest.t = rand(20, 40); // still sleepy: keep dozing
      else { if (kind === 'sleep' && T.rest.t <= 0) actStar(); T.rest = null; } // woke up from a good nap
    }
  } else {
    T.headExt = lerp(T.headExt, st.energy < MOOD.tired ? 0.7 : st.social < MOOD.lonely ? 0.8 : st.warm < MOOD.cold ? 0.6 : 1, dt * 4); // droopy when tired, lonely or cold
    const g = goalFor();
    if (g) {
      const from = g.by === 'mouth' ? mouth() : T;
      const d = dist(from, g.p);
      if (d < g.reach || (g.bodyReach && dist(T, g.p) < g.bodyReach)) { g.arrive(); if (g.keepGoing) want = 25; }
      else if (g.by === 'mouth' && !g.bodyReach && (dist(T, g.p) < S * 1.3 || (T.backFrom === g.p && dist(T, g.p) < S * 2.1))) {
        T.backFrom = g.p; desiredA = T.a; want = -16 * (0.6 + 0.4 * S / 34); // it's under the belly: back up until it's well in front
      } else {
        T.backFrom = null;
        desiredA = Math.atan2(g.p.y - T.y, g.p.x - T.x);
        const turn = Math.abs(angDiff(T.a, desiredA));
        want = (g.slow ? 32 : 48) * (0.55 + 0.45 * S / 34) * clamp(d / (S * 2), 0.35, 1) * (turn > 1.0 ? 0.15 : 1);
        if (g.by === 'mouth' && d < 60) T.lookAt = g.p;
      }
    } else {
      T.idleT -= dt;
      if (T.idleT <= 0) {
        if ((darkness() > 0.6 || st.energy < 35) && st.hunger > 35 && st.thirst > 35 && Math.random() < 0.85) { // bedtime, or a nap
          const spot = bedSpot();
          if (spot) T.outing = { route: spot, then: 'sleep' };
          else T.rest = { kind: 'sleep', t: rand(40, 120) };
        } else T.outing = pickOuting();
        T.idleT = rand(3, 8) * lerp(2.2, 0.5, T.traits.curious);
      }
    }
  }

  want *= lerp(0.7, 1.35, T.traits.speed);
  if (st.energy < 30) want *= lerp(0.55, 1, st.energy / 30);
  if (st.warm < MOOD.cold) want *= 0.6;
  if (T.chub > MOOD.chubby) want *= lerp(1, 0.7, (T.chub - MOOD.chubby) / (1 - MOOD.chubby));
  const wasSwim = T.swim; T.swim = inPond(T);
  if (T.swim && !wasSwim && !T.off) sfx('splash', T);
  if (T.swim && T.mud > 0) { T.mud = 0; for (let i = 0; i < 8; i++) emit(T.x, T.y, 'drop'); } // a dip rinses the mud off
  if (!T.swim && poops.some(q => q.puddle && dist(q, T) < puddleR(q) * 0.75)) { if (!(T.mud > 0.5)) emit(T.x, T.y, 'mud', 4); T.mud = Math.max(T.mud || 0, 0.9); }
  if (T.swim) { want *= 0.8; st.happy = clamp(st.happy + dt * (0.2 + T.traits.playful * 0.5), 0, 100); if (T.v > 5 && Math.random() < dt * 3) emit(toWorld(-0.9, 0).x, toWorld(-0.9, 0).y, 'ripple'); }
  if (st.health < SICK) want *= st.health < 8 ? 0.15 : 0.5;
  // steering
  const turnRate = (1.7 + (T.v < 10 ? 0.6 : 0)) * lerp(0.8, 1.25, T.traits.speed);
  if (want !== 0) T.a += clamp(angDiff(T.a, desiredA), -turnRate * dt, turnRate * dt);
  T.v = lerp(T.v, want, dt * (want > T.v ? 2.2 : 5));
  T.x += Math.cos(T.a) * T.v * dt; T.y += Math.sin(T.a) * T.v * dt;
  // keep out of the feeder and inside the yard; the bowl is low enough to walk straight over
  for (const [o, r] of solids(false)) {
    const d = dist(T, o), minD = r + S * 0.9;
    if (d < minD && d > 0.01) { const k = Math.min(minD, d + dropSoft(T)) / d; T.x = o.x + (T.x - o.x) * k; T.y = o.y + (T.y - o.y) * k; }
  }
  T.x = clamp(T.x, 35, YW - 35); T.y = clamp(T.y, 25, YH - 15);

  // digestion -> poop
  for (let i = T.gut.length - 1; i >= 0; i--) {
    T.gut[i] -= dt;
    if (T.gut[i] <= 0) {
      T.gut.splice(i, 1);
      const p = toWorld(-1.5, rand(-0.2, 0.2));
      if (poops.length < 12) { const q = { x: p.x, y: p.y, s: rand(0.85, 1.15), born: 0 }; keepInYard(q); poops.push(q); sfx('plop', q); }
    }
  }

  // blink + tail
  T.blinkT -= dt;
  const tired = st.energy < MOOD.tired;
  if (T.blinkT <= 0) { T.blink = tired ? 0.45 : 0.15; T.blinkT = tired ? rand(0.8, 2) : rand(2, 5); } // heavy eyelids
  T.blink = Math.max(0, T.blink - dt);
  T.yawn = Math.max(0, (T.yawn || 0) - dt);
  if (tired && !T.rest && !T.eat && Math.random() < dt * 0.1) T.yawn = 1.4;
  T.tailT += dt * (2 + T.v * 0.12);
}

function solids(withBowl = true) { // the ball still bounces off the bowl; turtles walk over it
  const f = objOf('feeder'), s = withBowl ? [[bowl, bowl.r]] : [];
  if (f) s.push([f, FEEDER_R]);
  return s;
}

// ---------- picking a turtle up: press and hold it, carry it under your finger, let go to put it down ----------
const HOLD_MS = 350; // a longer press than this picks it up (a shorter one is a tap)
const dropSoft = t => (performance.now() - (t.droppedAt ?? -1e9) < 1000 ? 2.5 : 1e9); // just put down on top of something: slide off gently (px a frame) instead of jumping
const turtleAt = p => turtles.filter(t => t.releasing === undefined && dist(p, t) < t.S * 1.2 + 8 / cam.z).sort((a, b) => dist(p, a) - dist(p, b))[0];
function holdTick() { // called every frame: has the finger been still on a turtle for long enough?
  if (gest?.kind !== 'maybe' || !gest.hold || performance.now() - gest.t0 < HOLD_MS) return;
  const t = gest.hold; gest.hold = null;
  if (visit || !turtles.includes(t) || t.releasing !== undefined) return;
  if (t.mis) caught(t); // a long press on a naughty turtle or a learner still counts as the tap
  else if (t.trick?.tryout && !t.trick.praised && own(t)) praise(t, mode === 'food' ? 2 : 1);
  else if (!wakeUp(t)) {
    const cross = t.traits.friendly < 0.35;
    say(`🤲 Holding ${t.name}. Let go to put it down`, 2200);
    if (cross) emit(t.x, t.y - t.S, 'grr');
    sfx(cross ? 'hiss' : 'chirp', t);
  }
  t.outing = t.rest = t.eat = t.cropEat = t.userTarget = t.sliding = t.knock = t.trick = null; t.drinkT = 0; t.v = 0;
  sel = t; picked = true; camFollow = null; buzz(25);
  const { x: sx, y: sy } = [...ptrs.values()][0], p = s2w(sx, sy);
  t.lifted = { t: 0, z: 0, dx: t.x - p.x, dy: t.y - p.y, sx0: sx, sy0: sy, moved: false };
  gest = { kind: 'carry', t, sx, sy };
}
function liftStep(dt) { // T is in your hand (or on its way back to the ground)
  const c = T.lifted;
  c.t += dt; T.v = 0; T.swim = false; T.lookAt = null; T.tailT += dt * 8;
  T.blinkT -= dt; if (T.blinkT <= 0) { T.blink = 0.15; T.blinkT = rand(2, 5); }
  T.blink = Math.max(0, T.blink - dt);
  T.petT = Math.max(0, T.petT - dt); T.headExt = lerp(T.headExt, T.petT > 0.5 ? 0 : 1, dt * 6);
  if (gest?.kind !== 'carry' || gest.t !== T) { // let go
    c.z -= dt / 0.18;
    if (c.z > 0) return;
    T.lifted = null; T.droppedAt = performance.now(); T.idleT = rand(1, 2);
    if (!inPond(T)) { emit(T.x, T.y, 'crumb', 5); sfx('drop', T); } // (water makes its own splash)
    return;
  }
  c.z = Math.min(1, c.z + dt / 0.15);
  if (Math.hypot(gest.sx - c.sx0, gest.sy - c.sy0) > 20) c.moved = true;
  if (c.moved) { // carried to the edge of the screen: the view moves along
    const m = 45, push = (v, lo, hi) => clamp((v - hi + m) / m, 0, 1) - clamp((lo + m - v) / m, 0, 1);
    cam.x += push(gest.sx, 0, W) * dt * 420 / cam.z; cam.y += push(gest.sy, TOP, H - BOTTOM) * dt * 420 / cam.z;
    clampCam();
  }
  const p = s2w(gest.sx, gest.sy), x = clamp(p.x + c.dx, 35, YW - 35), y = clamp(p.y + c.dy, 25, YH - 15);
  T.head.x += x - T.x; T.head.y += y - T.y; // the head comes along instead of trailing behind
  T.x = x; T.y = y;
}
const liftPose = ({ t, z }) => ({ ...NO_POSE, z: ease(clamp(z, 0, 1)) * 0.9, a: Math.sin(t * 5) * 0.07 * z });
function swimFeet() { // nothing underfoot: the legs paddle in the air, diagonal pairs in turn
  const { t, z } = T.lifted, wide = 1 + 0.25 * T.chub;
  T.feet.forEach((f, i) => {
    const l = LEGS[i], ph = t * 9 + l.g * Math.PI;
    const p = toWorld(l.rx + Math.sin(ph) * 0.42 * z, l.ry * wide * (1 + Math.cos(ph) * 0.14 * z));
    f.x = f.fx = f.tx = p.x; f.y = f.fy = f.ty = p.y; f.t = 1;
  });
}

// ---------- procedural legs: foot planting with diagonal gait ----------
function updateFeet(dt) {
  if (T.lifted) return swimFeet();
  const stepDur = clamp(0.32 - T.v * 0.003, 0.18, 0.32);
  const lead = 0.28;
  const fwd = { x: Math.cos(T.a) * T.v * lead, y: Math.sin(T.a) * T.v * lead };
  const wide = 1 + 0.25 * T.chub;
  const targets = LEGS.map(l => { const p = toWorld(l.rx, l.ry * wide); return { x: p.x + fwd.x, y: p.y + fwd.y }; });
  let anyStepping = false;
  T.feet.forEach((f, i) => {
    if (f.t < 1) {
      anyStepping = true;
      f.t = Math.min(1, f.t + dt / stepDur);
      // retarget mid-step so turning feels responsive
      f.tx = lerp(f.tx, targets[i].x, dt * 6); f.ty = lerp(f.ty, targets[i].y, dt * 6);
      const e = ease(f.t);
      f.x = lerp(f.fx, f.tx, e); f.y = lerp(f.fy, f.ty, e);
    }
  });
  if (anyStepping) return;
  const err = [0, 0];
  T.feet.forEach((f, i) => { err[LEGS[i].g] = Math.max(err[LEGS[i].g], dist(f, targets[i])); });
  const grp = err[0] >= err[1] ? 0 : 1;
  const moving = T.v > 3;
  const thresh = moving ? S * 0.3 : S * 0.12;
  if (err[grp] > thresh) {
    T.feet.forEach((f, i) => {
      if (LEGS[i].g !== grp || dist(f, targets[i]) < S * 0.05) return;
      f.fx = f.x; f.fy = f.y; f.tx = targets[i].x; f.ty = targets[i].y; f.t = 0;
    });
  }
}

// ---------- ball physics ----------
const BALL_TIME = 15; // seconds a ball sticks around after you last touched it
function updateBall(dt) {
  for (const b of [...balls]) if (withBall(b, () => { stepBall(dt); return !ball; })) balls.splice(balls.indexOf(b), 1);
  if (!balls.includes(ball)) ball = balls.find(b => b.toy === up.toy) || null;
}
function withBall(b, fn) { const s = ball; ball = b; const v = fn(); ball = s; return v; }
function stepBall(dt) {
  if (!ball) return;
  ball.idle = (ball.idle || 0) + (ball.held ? 0 : dt);
  if (ball.idle > BALL_TIME) { emit(ball.x, ball.y, 'sparkle', 6); ball = null; return; }
  if (ball.held) return;
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;
  const f = Math.pow((TOYS[ball.toy] || TOYS.ball).drag, dt);
  ball.vx *= f; ball.vy *= f;
  ball.spin += Math.hypot(ball.vx, ball.vy) * dt / ball.r;
  const bounce = ball.toy === 'beach' ? 0.85 : 0.7;
  if (ball.x < ball.r) { ball.x = ball.r; ball.vx = Math.abs(ball.vx) * bounce; }
  if (ball.x > YW - ball.r) { ball.x = YW - ball.r; ball.vx = -Math.abs(ball.vx) * bounce; }
  if (ball.y < ball.r) { ball.y = ball.r; ball.vy = Math.abs(ball.vy) * bounce; }
  if (ball.y > YH - ball.r) { ball.y = YH - ball.r; ball.vy = -Math.abs(ball.vy) * bounce; }
  // bump off the shells
  for (const t of turtles) {
    if (t.lifted) continue;
    const d = dist(ball, t), m = t.S * 0.95 + ball.r;
    if (d < m && d > 0) {
      const nx = (ball.x - t.x) / d, ny = (ball.y - t.y) / d;
      ball.x = t.x + nx * m; ball.y = t.y + ny * m;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) { ball.vx -= 1.6 * dot * nx; ball.vy -= 1.6 * dot * ny; }
    }
  }
  for (const [o, r] of solids()) {
    const db = dist(ball, o), mb = r + ball.r;
    if (db < mb && db > 0) {
      const nx = (ball.x - o.x) / db, ny = (ball.y - o.y) / db;
      ball.x = o.x + nx * mb; ball.y = o.y + ny * mb;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) { ball.vx -= 1.7 * dot * nx; ball.vy -= 1.7 * dot * ny; }
    }
  }
}
const makeBall = (x, y) => { balls = balls.filter(b => b.toy !== up.toy); const b = mkBall(x, y); balls.push(b); return b; };
const mkBall = (x, y) => ({ x, y, vx: 0, vy: 0, r: TOYS[up.toy].r, spin: 0, idle: 0, toy: up.toy });

// ---------- stats ----------
// Where to sleep: hut, cave, moss bed, or under the tree on a sunny day. Returns a route, or null = right here.
function bedSpot() {
  const hut = objOf('hut'), cave = objOf('cave'), bed = objOf('mossbed'), tr = trees(), day = darkness() < 0.3, opts = [];
  if (hut) opts.push([1, () => [wld(hut, 0, HUT.r + 30), wld(hut, rand(-15, 15), rand(-10, 10))]]);
  if (cave) opts.push([0.4 + (1 - T.traits.friendly), () => [wld(cave, 0, CAVE.r + 28), wld(cave, rand(-12, 12), rand(-8, 8))]]);
  if (bed) opts.push([1.6, () => [wld(bed, rand(-0.55, 0.55) * BED.rx, rand(-0.5, 0.5) * BED.ry)]]);
  const soft = objs.filter(o => o.kind === 'deco' && DECOS[o.type]?.nap); // turtle beds, sofas, cushions
  if (soft.length) opts.push([1.2 + soft.length * 0.3, () => {
    const b = soft.reduce((a, o) => (dist(o, T) * rand(0.6, 1.4) < dist(a, T) ? o : a)), [rx, ry, oy] = DECOS[b.type].nap;
    return [wld(b, rand(-0.5, 0.5) * rx, oy + rand(-0.5, 0.5) * ry)];
  }]);
  if (tr.length && day) opts.push([2, () => { // nearest tree's shade
    const tree = tr.reduce((b, o) => (dist(o, T) < dist(b, T) ? o : b)), L = treeLook(tree), a = rand(0, 7), d = rand(20, L.R * 0.6);
    return [{ x: clamp(tree.x + L.lean + Math.cos(a) * d, 40, YW - 40), y: clamp(tree.y - 10 + Math.sin(a) * d * 0.6, 30, YH - 20) }];
  }]);
  if (!opts.length || Math.random() < 0.12) return null;
  let r = Math.random() * opts.reduce((a, o) => a + o[0], 0);
  for (const [w, f] of opts) if ((r -= w) <= 0) return f();
  return opts[0][1]();
}
const near = (kind, t, rr) => { const o = objOf(kind); return !!o && dist(t, o) < rr; };
const inNap = (o, t) => { const [rx, ry, oy] = DECOS[o.type].nap, q = loc(o, t); return (q.x / (rx + 6)) ** 2 + ((q.y - oy) / (ry + 6)) ** 2 < 1; };
const onBed = t => { const b = objOf('mossbed'), q = b && loc(b, t); return (!!b && (q.x / BED.rx) ** 2 + (q.y / BED.ry) ** 2 < 1) || objs.some(o => o.kind === 'deco' && DECOS[o.type]?.nap && inNap(o, t)); };
const byFire = t => objs.some(o => o.kind === 'deco' && DECOS[o.type]?.warm && dist(t, { x: o.x, y: o.y + 30 }) < DECOS[o.type].warm);
const inShade = t => trees().some(o => { const L = treeLook(o); return ((t.x - o.x - L.lean) / L.R) ** 2 + ((t.y - o.y + 10) / (L.R * 0.72)) ** 2 < 1; });
function onLookout(t) { // 0 = on the ground, 1 = up on the plateau
  const o = objOf('lookout'); if (!o) return 0;
  const { rx, ry } = rockDims(o), q = loc(o, t), e = (q.x / (rx * 0.8)) ** 2 + ((q.y + ry * 0.12) / (ry * 0.72)) ** 2;
  return clamp((1 - e) * 4, 0, 1);
}

// ---------- mischief: some turtles have a bad habit or two; catching them in the act (a tap) teaches the opposite ----------
// It only ever happens on screen, one turtle at a time, and is mostly for show: a friend gets grumpy or some water is spilt.
const REFORM_STARS = 30, SNEAK_MIN = 2.6, SNEAK_MAX = 26, SNEAK_RANGE = 600;
const TIP_SECS = 3.6, PUDDLE_R = 78, PUDDLE_DRY = 15 * 60; // a muddy puddle is a mess like any other (in poops, puddle = size 0-1), and dries up by itself in the end
const puddleR = q => PUDDLE_R * Math.sqrt(clamp(+q.puddle || 0, 0, 1));
const MIS_FIRST = [15, 25], MIS_EVERY = [45, 100], MIS_RETRY = 8, MIS_IDLE = 20 * 60e3; // seconds between mischief; none once nobody has touched the game for MIS_IDLE ms
const tucked = t => t.rest && (t.rest.kind === 'sleep' || t.rest.kind === 'hide'); // asleep, or out of sight
const okVictim = v => v !== T && own(v) && v.dying === undefined && !v.mis && !v.trick && !v.knock && !v.sliding && !v.lifted && v.petT <= 0;
const nearestTo = (list, t) => list.reduce((b, v) => (!b || dist(v, t) < dist(b, t) ? v : b), null);
const VICES = { // liking: how much its personality leans that way; find: what it could do right now (null = nothing)
  thief: { bad: '😈 Food thief', good: '🤝 Sharer', learned: 'shares food now', lesson: 'sharing', about: 'Snatches food from friends who are eating',
    doing: m => m.phase === 'sneak' ? `sneaking up on ${m.victim.name}'s food` : `running off with ${m.victim.name}'s food!`, liking: tr => tr.appetite,
    find: t => t.st.hunger < 35 ? null : as(t, () => { // food a friend is eating, or left lying next to one
      const mark = f => (f.eater?.eat?.f === f ? (okVictim(f.eater) ? f.eater : null) : nearestTo(turtles.filter(v => okVictim(v) && !tucked(v) && dist(v, f) < 220), f));
      const f = nearestTo(foods.filter(f => f.slot === undefined && f.bites > 1 && dist(f, t) < SNEAK_RANGE && (f.eater !== t || t.eat?.f !== f) && mark(f)?.st.hunger >= 25), t);
      return f && { victim: mark(f), food: f };
    }) },
  bumper: { bad: '😈 Bumper', good: '💞 Gentle', learned: 'nuzzles friends now', lesson: 'being gentle', about: 'Barges into friends and sends them spinning',
    doing: m => m.phase === 'sneak' ? `about to bump ${m.victim.name}` : `bumped ${m.victim.name}!`, liking: tr => 0.65 * (1 - tr.friendly) + 0.35 * tr.speed,
    find: t => as(t, () => { const v = nearestTo(turtles.filter(v => okVictim(v) && !tucked(v) && !v.eat && v.drinkT <= 0 && !v.cropEat && !v.userTarget && v.st.health >= SICK && dist(v, t) < SNEAK_RANGE), t); return v && { victim: v }; }) },
  tipper: { bad: '😈 Bowl tipper', good: '🥣 Tidy drinker', learned: 'drinks without spilling now', lesson: 'being tidy', about: 'Tips out all the water and makes a muddy mess',
    doing: m => m.phase === 'sneak' ? 'about to tip the water bowl' : m.phase === 'tip' ? 'pouring out all the water!' : 'emptied the water bowl!', liking: tr => tr.playful,
    find: t => (bowl.level > 0.3 && dist(bowl, t) < SNEAK_RANGE && !isIdle() && !poops.some(q => q.puddle) && !turtles.some(o => o.st.thirst < 25) ? {} : null) }, // never when someone's thirsty, or nobody's there to refill it
};
function as(t, fn) { const s = T; use(t); const v = fn(); use(s); return v; } // run fn as turtle t
const reformed = (t, k) => (t.vices?.[k] || 0) >= LESSONS;
function vicesOf(t) { // at most two, from its personality (some turtles are angels), plus any it has already had lessons in
  const born = VICE_KEYS.map(k => [VICES[k].liking(t.traits), k]).sort((a, b) => b[0] - a[0]).filter((x, i) => x[0] > (i ? 0.55 : 0.4)).slice(0, 2).map(x => x[1]);
  return VICE_KEYS.filter(k => born.includes(k) || t.vices?.[k] > 0);
}
const carried = f => turtles.some(t => t.mis?.phase === 'dash' && t.mis.food === f);
const eyedUp = f => turtles.some(t => t.mis?.phase === 'sneak' && t.mis.food === f);
// a Sharer that isn't really hungry lets a hungrier friend nearby have the food
const leftForFriend = f => reformed(T, 'thief') && st.hunger > 45 && turtles.some(o => o !== T && own(o) && !o.rest && o.st.hunger < Math.min(70, st.hunger) && dist(o, f) < 180);

let misLast = '', misHold = 0, misT = rand(...MIS_FIRST); // seconds until someone gets an idea
// Why t can't be naughty right now (null = it can). One in real trouble never is, and eating because you're hungry isn't stealing (see thief).
function misBusy(t) {
  return !own(t) || t.dying !== undefined ? 'not yours' : tucked(t) ? 'asleep or hiding' : t.eat || t.cropEat ? 'eating' : t.drinkT > 0 ? 'drinking' : t.userTarget ? 'coming when called'
    : t.sliding || t.knock || t.lifted || t.petT > 0 || t.trick ? 'busy' : !inView(t, -10, viewRect()) ? 'off screen' : t.st.health < SICK ? 'sick' : t.st.hunger < 8 ? 'starving' : t.st.thirst < 8 ? 'parched' : t.st.energy < 8 ? 'exhausted' : null;
}
function misChances() { // everything anyone could get up to this moment
  const v = viewRect();
  return turtles.filter(t => !misBusy(t)).flatMap(t => {
    const kinds = turtles.length < 2 ? ['tipper'] : vicesOf(t); // alone, there's only the bowl to bother
    return kinds.map(k => ({ t, k, x: VICES[k].find(t), w: reformed(t, k) ? 0.08 : (k === 'thief' ? 3 : 1) * (1 - 0.5 * (t.vices[k] || 0) / LESSONS) })) // food is only there for a moment, so thieves go first
      .filter(o => o.x && inView(o.x.victim || bowl, 10, v));
  });
}
function mischiefTick(dt) {
  if (TRAILER || turtles.some(t => t.mis || t.trick) || (misT -= dt) > 0) return;
  misT = 0.5; // look for a chance twice a second
  if (arranging || painting || placing || wild.open || performance.now() - lastTouch > MIS_IDLE || [...document.querySelectorAll('.sheet, #menu, #roster, #shop')].some(el => !el.hidden)) return;
  let opts = misChances();
  if (!opts.length) return;
  const fresh = opts.filter(o => o.k !== misLast);
  if (fresh.length) opts = fresh; else if ((misHold += 0.5) < 20) return; // the same thing again? wait a bit for a chance at something else
  misHold = 0;
  if (!opts.some(o => o.w > 0.08) && Math.random() > 0.15) { misT = rand(...MIS_EVERY); return; } // everyone who could has learned better: only a rare slip
  let r = Math.random() * opts.reduce((a, o) => a + o.w, 0);
  const o = opts.find(o => (r -= o.w) <= 0) || opts[0];
  startMischief(o.t, o.k, o.x);
}
function startMischief(t, kind, x) {
  t.outing = null; t.rest = null; t.eat = null; t.drinkT = 0;
  t.mis = { kind, phase: 'sneak', t: 0, ...x };
  misLast = kind; misT = rand(...MIS_EVERY);
  sfx('giggle', t);
  say(`😈 ${t.name} is ${VICES[kind].doing(t.mis)}! Tap ${t.name} to stop it`, 5000);
  return true;
}
// One frame of naughtiness for T. Returns where to steer, or nothing when it's over.
function misStep(dt) {
  const m = T.mis, v = m.victim;
  m.t += dt;
  const stop = () => { if (m.phase === 'sneak') misT = MIS_RETRY; T.mis = null; T.idleT = rand(1, 3); }; // nothing came of it: try again soon
  if (T.userTarget || wild.open || T.off || (v && (!turtles.includes(v) || !own(v) || v.dying !== undefined)) || (m.food && !foods.includes(m.food))) return stop(); // called away, or nobody can see it
  const pace = k => k * (0.55 + 0.45 * S / 34);
  if (m.phase === 'sneak') {
    if (m.t > SNEAK_MAX || v?.lifted || (m.food && m.food.eater?.eat?.f === m.food && m.food.eater !== v) || (m.kind === 'bumper' && (tucked(v) || v.petT > 0 || v.sliding))) return stop();
    const p = m.food || v || bowl;
    let aim = p;
    if (m.food && dist(T, v) < dist(T, p)) { // it's behind its victim: creep round the side instead of through
      const a = Math.atan2(p.y - v.y, p.x - v.x), side = Math.sin(Math.atan2(T.y - v.y, T.x - v.x) - a) < 0 ? -1 : 1, off = side * (S + v.S) * 1.3;
      aim = { x: p.x - Math.sin(a) * off, y: p.y + Math.cos(a) * off };
    }
    const d = dist(T, p), close = m.kind === 'tipper' ? bowl.r + S * 1.1 : m.kind === 'bumper' ? (S + v.S) * 1.05 + 14 : S * 1.6 + v.S * 0.8 + 8;
    const glance = Math.sin(m.t * 3.1);
    T.headExt = lerp(T.headExt, 0.55, dt * 4);
    T.lookAt = glance > 0.75 ? toWorld(1, 3) : glance < -0.75 ? toWorld(1, -3) : p; // shifty eyes
    if (d < close) {
      if (m.t > SNEAK_MIN) misStrike(m);
      return { want: 0, desiredA: Math.atan2(p.y - T.y, p.x - T.x) };
    }
    return { want: Math.sin(m.t * 2.6) < -0.8 ? 0 : pace(d < close + 60 ? 26 : d < 220 ? 46 : 64), desiredA: Math.atan2(aim.y - T.y, aim.x - T.x) }; // tiptoe, freeze, tiptoe
  }
  if (m.phase === 'dash') { // making off with the food
    const at = mouth(); m.food.x = at.x; m.food.y = at.y; keepInYard(m.food);
    T.headExt = 1;
    if (m.t > 2.4 || dist(T, m.to) < S) { T.mis = null; T.eat = { f: m.food, t: 0 }; m.food.eater = T; say(`😈 ${T.name} got away with ${v.name}'s food`, 3000); return; }
    return { want: pace(78), desiredA: Math.atan2(m.to.y - T.y, m.to.x - T.x) };
  }
  if (m.phase === 'tip') { // rocking the bowl until it's empty
    T.headExt = 1 + Math.sin(m.t * 12) * 0.15; T.lookAt = bowl;
    bowl.level = Math.max(0, bowl.level - m.full * dt / TIP_SECS); bowl.wobble = m.t;
    m.puddle.puddle = Math.min(1, m.t / TIP_SECS);
    if (Math.random() < dt * 22) emit(bowl.x + rand(-bowl.r, bowl.r), bowl.y + rand(-bowl.r, bowl.r) * 0.6, 'drop', 2);
    if (Math.random() < dt * 10) emit(m.puddle.x, m.puddle.y, 'mud', 2);
    if (Math.random() < dt * 2) sfx('splash', bowl);
    if (m.t >= TIP_SECS) {
      bowl.level = 0; bowl.wobble = 0; bowl.tipped = !BOWLS[up.bowl].refill; m.phase = 'smug'; m.t = 0;
      sfx('splash', bowl); emit(bowl.x, bowl.y, 'drop', 20); emit(m.puddle.x, m.puddle.y, 'mud', 16); buzz([20, 40, 20]);
      for (const o of turtles) if (o !== T && own(o) && !tucked(o) && dist(o, bowl) < 260) { o.cross = 3; o.st.happy = clamp(o.st.happy - 3, 0, 100); }
      say(`💦 ${T.name} emptied the water bowl! Refill it 💧 and mop up the mud 🧹`, 4500);
      save();
    }
    return { want: 0, desiredA: T.a };
  }
  T.headExt = 1; // smug: admiring its work
  if (m.t > 1.6) return stop();
  return { want: 0, desiredA: T.a };
}
function misStrike(m) {
  const v = m.victim;
  m.t = 0;
  if (m.kind === 'tipper') { // it pours out on the far side
    const a = Math.atan2(bowl.y - T.y, bowl.x - T.x), q = { x: bowl.x + Math.cos(a) * bowl.r * 0.9, y: bowl.y + Math.sin(a) * bowl.r * 0.9, s: 1, born: 0, puddle: 0.01, seed: Math.random() };
    q.x = clamp(q.x, 62, YW - 62); q.y = clamp(q.y, 56, YH - 56); poops.push(q); m.puddle = q; m.full = bowl.level; m.phase = 'tip'; sfx('splash', bowl); return;
  }
  v.cross = 3; // 😠
  v.st.happy = clamp(v.st.happy - 3, 0, 100);
  emit(v.x, v.y - v.S, 'grr', 2); sfx('hiss', v);
  if (m.kind === 'thief') {
    if (v.eat?.f === m.food) v.eat = null;
    m.food.eater = T; m.phase = 'dash'; T.v = 60;
    const a = Math.atan2(T.y - v.y, T.x - v.x);
    m.to = [0, 0.7, -0.7, 1.3, -1.3].map(o => ({ x: clamp(T.x + Math.cos(a + o) * 200, 60, YW - 60), y: clamp(T.y + Math.sin(a + o) * 200, 60, YH - 60) }))
      .reduce((b, q) => (dist(q, T) > dist(b, T) + 20 ? q : b)); // away from its victim, or along the fence if that's closer
    return;
  }
  const a = Math.atan2(v.y - T.y, v.x - T.x); // bump!
  T.v = 70; m.phase = 'smug'; v.outing = null; v.rest = null;
  v.knock = { t: 0.8, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, spin: (Math.random() < 0.5 ? -1 : 1) * 9 };
  sfx('boing', v); buzz(15); say(`💥 ${T.name} bumped ${v.name}!`, 3000);
}
function knockStep(dt) { // T spins away from a bump
  const k = T.knock, f = clamp(k.t / 0.8, 0, 1);
  T.x = clamp(T.x + k.vx * f * dt, 35, YW - 35); T.y = clamp(T.y + k.vy * f * dt, 25, YH - 15); T.a += k.spin * f * dt; T.v = 0;
  if ((k.t -= dt) <= 0) T.knock = null;
}
function drawMisLabel() { // who's being naughty and how, drawn over everything else
  const t = !visit && turtles.find(t => t.mis); if (!t) return;
  if (t.mis.phase === 'dash') drawFoodItem(t.mis.food); // the loot, held up where everyone can see it
  const lab = textSprite(`${t.name}: ${VICES[t.mis.kind].doing(t.mis)}`, 'bold 12px system-ui', '#ffffff'), k = 1 / clamp(cam.z, 0.4, 1.4), w = (lab.w + 14) * k, h = 20 * k;
  const v = viewRect(), x = clamp(t.x, v.x0 + w / 2 + 4, v.x1 - w / 2 - 4), y = t.y + t.S * 1.75 + h / 2;
  ctx.fillStyle = '#c0392be6'; ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill();
  ctx.drawImage(lab.cv, x - lab.w * k / 2, y - lab.h * k / 2, lab.w * k, lab.h * k);
}
// the naughty turtle (or its bubble) under a tap, with room for small fingers
const misAt = p => !visit && turtles.find(t => t.mis && (dist(p, t) < t.S * 1.5 + 14 / cam.z || dist(p, { x: t.x + t.S * 0.9 + 6, y: t.y - t.S * 1.5 - 8 }) < 20 + 8 / cam.z));
function caught(t) {
  const m = t.mis, k = m.kind, d = VICES[k], early = m.phase === 'sneak', from = m.victim || bowl;
  t.mis = null; t.oops = 2.6; t.petT = 1.6; t.petCool = 2; t.v *= 0.1;
  if (m.food?.eater === t) m.food.eater = null; // drops what it took
  bowl.wobble = 0;
  const a = Math.atan2(t.y - from.y, t.x - from.x) + rand(-0.4, 0.4); // then shuffles off
  t.outing = { route: [{ x: clamp(t.x + Math.cos(a) * 140, 50, YW - 50), y: clamp(t.y + Math.sin(a) * 140, 50, YH - 50) }] };
  sel = t; picked = true;
  snd.play('oops'); buzz([10, 40, 10]);
  if (reformed(t, k)) return say(`😳 Oops! Old habits, ${t.name}`, 2500);
  const day = new Date().toDateString();
  if (t.lessons?.day !== day) t.lessons = { day, n: 0 };
  if (t.lessons.n >= LESSONS_A_DAY) return say(`😳 Caught you, ${t.name}! (That's enough lessons for today)`, 3000);
  t.lessons.n++;
  t.vices[k] = Math.min(LESSONS, (t.vices[k] || 0) + (early ? 1 : 0.5) * lerp(0.85, 1.2, t.traits.curious)); // best caught before it happens; curious turtles learn faster
  emit(t.x, t.y - t.S, 'idea');
  if (reformed(t, k)) {
    emit(t.x, t.y - t.S, 'heart', 5); emit(t.x, t.y, 'sparkle', 10); earn(REFORM_STARS, t.x, t.y - t.S * 2); snd.play('fanfare');
    say(`${d.good}! ${t.name} ${d.learned} 🎉`, 4500);
  } else say(early ? `😳 Caught in the act! ${t.name} is learning about ${d.lesson} 💡` : `😳 Stopped it! ${t.name} learned a little about ${d.lesson} 💡`, 3000);
  save();
}

// ---------- tricks: a turtle has a go, you praise it (a tap, or a treat), and it gets better at it ----------
const TRICK_WAIT = 3.2, TRICK_STARS = 20, TRICK_FIRST = [45, 90], TRICK_EVERY = [150, 300], TRICK_REST = 120; // seconds a beginner waits for praise; stars for mastering one; seconds between goes of its own; seconds before it will do another when asked
const TRICKS = { // likes: how well it suits a personality
  twirl: { icon: '🌀', name: 'Twirl', secs: 1.8, likes: tr => tr.speed },
  jump: { icon: '🦘', name: 'Jump', secs: 1.7, likes: tr => (tr.playful + tr.speed) / 2 },
  dance: { icon: '💃', name: 'Dance', secs: 4.2, likes: tr => tr.playful },
  peek: { icon: '🫣', name: 'Peekaboo', secs: 3, likes: tr => 1 - tr.friendly },
};
const resting = at => { const d = TRICK_REST - (Date.now() - (at || 0)) / 1000; return d > 0 && d <= TRICK_REST; }; // not up for another trick yet (never shown: it just says no)
function refuse(t) { // ducks into its shell in a huff
  if (t.petT <= 0 && !tucked(t)) { t.petT = 1.1; t.huff = 1.3; t.v *= 0.2; emit(t.x, t.y - t.S, 'grr'); sfx('hiss', t); }
  return say(`${t.name} doesn't feel like it`, 2000);
}
const doesTrick = k => k === 'peek' ? 'play peekaboo' : k === 'dance' ? 'do a butt-wiggle dance' : k;
const trickQ = (t, k) => { const v = t.tricks?.[k] || 0; return v >= TRICK_MAX ? 1 : v >= 2 ? 0.5 : 0; }; // 0 wobbly, 0.5 getting it, 1 knows it
const NO_POSE = { a: 0, x: 0, y: 0, z: 0, tuck: 0 };
// How far round the butt is swung. Beginners sway slowly; experts shake it in bursts and finish with a big fast shimmy.
function wiggle(t) {
  const { t: tt, q, k } = t.trick, D = TRICKS[k], u = tt / D.secs;
  if (k !== 'dance' || u <= 0 || u >= 1) return 0;
  const fade = Math.min(1, u * 10, (1 - u) * 12);
  if (q < 0.4) return Math.sin(tt * 4) * 0.14 * fade; // a shy little sway
  if (q < 0.9) return Math.sin(tt * 9) * 0.25 * fade;
  if (u > 0.68) return Math.sin(tt * 22) * 0.28 * fade; // shimmy!
  const burst = tt % 1.05; // wiggle-wiggle-wiggle, pause
  return burst < 0.78 ? Math.sin(burst / 0.78 * Math.PI * 6) * 0.36 * fade : 0;
}
// How the drawing is moved at this point of the trick: turned, slid, lifted towards the camera (z), tucked into the shell.
// Only for show: the turtle itself stays put, so friends' games can play it from the trick's name and time alone.
function trickPose(t) {
  const tr = t.trick, D = tr && TRICKS[tr.k];
  if (!D || tr.t <= 0 || tr.t >= D.secs) return NO_POSE;
  const u = tr.t / D.secs, q = tr.q, sin = Math.sin, PI = Math.PI;
  if (tr.k === 'twirl') return { ...NO_POSE, a: q < 0.4 ? sin(u * PI) * 1.9 + sin(u * 30) * 0.12 : ease(u) * PI * 2 * (q < 0.9 ? 1 : 2) + (q < 0.9 ? sin(u * 25) * 0.1 * (1 - u) : 0), z: q < 0.9 ? 0 : sin(u * PI) * 0.25 };
  if (tr.k === 'jump') { const hop = sin((u * (q < 0.4 ? 1 : 2) % 1) * PI); return { ...NO_POSE, z: hop * (q < 0.4 ? 0.22 : q < 0.9 ? 0.6 : 1), a: q < 0.4 ? sin(u * 20) * 0.15 : 0 }; }
  if (tr.k === 'dance') { // a butt wiggle: the front stays put while the rear swings from side to side
    const w = wiggle(t), fx = Math.cos(t.a) * t.S * 0.95, fy = sin(t.a) * t.S * 0.95, c = Math.cos(w), n = sin(w);
    return { ...NO_POSE, a: w, x: fx - (fx * c - fy * n), y: fy - (fx * n + fy * c) };
  }
  const tuck = u < 0.15 ? u / 0.15 : u < 0.62 ? 1 : clamp(1 - (u - 0.62) / 0.06, 0, 1), peep = q > 0.9 && u > 0.34 && u < 0.46 ? 0.45 : 0; // an expert takes a quick peep first
  return { ...NO_POSE, tuck: ease(tuck) * (q < 0.4 ? 0.5 : q < 0.9 ? 0.8 : 1) - peep, z: q > 0.4 && u > 0.66 && u < 0.8 ? sin((u - 0.66) / 0.14 * PI) * 0.25 : 0 };
}
function trickFx(t, from, to) { // sounds and sparkles as its clock goes from -> to
  const D = TRICKS[t.trick.k], q = t.trick.q, at = u => from <= u * D.secs && to > u * D.secs, k = t.trick.k;
  if (k === 'twirl' && at(0)) sfx('whoosh', t);
  if (k === 'jump') { if (at(0) || q >= 0.4 && at(0.5)) sfx('boing', t); if (at(0.97) || q >= 0.4 && at(0.48)) emit(t.x, t.y, 'crumb', 5); }
  if (k === 'dance') for (let u = 0.04; u < 0.95; u += 0.12) if (at(u)) { if (q > 0 || u > 0.4) emit(t.x + rand(-t.S, t.S), t.y - t.S, 'note'); sfx('note', t); }
  if (k === 'peek' && at(0.66)) { emit(t.x, t.y - t.S, 'heart'); sfx('chirp', t); }
  if (q === 1 && at(0.94)) emit(t.x, t.y - t.S * 0.5, 'sparkle', 8);
}
function startTrick(t, k, tryout = false, joining = false) {
  if (t.trick || t.lifted) return false;
  t.outing = null; t.rest = null; t.eat = null; t.cropEat = null; t.drinkT = 0; t.userTarget = null;
  t.trick = { k, q: trickQ(t, k), t: joining ? -rand(0.1, 0.5) : 0, tryout };
  t.st.energy = clamp(t.st.energy - 1.5, 0, 100);
  if (k === 'dance' && t.trick.q === 1 && !joining) { // everyone nearby who knows how joins in
    const party = turtles.filter(o => o !== t && o.releasing === undefined && trickQ(o, 'dance') === 1 && dist(o, t) < 280 && !o.trick && !o.mis && !o.knock && !o.sliding && !o.lifted && !tucked(o) && !o.eat && o.drinkT <= 0 && !o.userTarget && o.petT <= 0);
    party.forEach(o => startTrick(o, 'dance', false, true));
    if (party.length) { for (const o of [t, ...party]) { o.st.happy = clamp(o.st.happy + 5, 0, 100); o.st.social = clamp(o.st.social + 8, 0, 100); } say('🎉 Dance party!', 2500); }
  }
  return true;
}
function trickStep(dt) {
  const tr = T.trick, D = TRICKS[tr.k], from = tr.t;
  if (T.userTarget || T.knock) { T.trick = null; return; } // called away
  tr.t += dt; trickFx(T, from, tr.t);
  T.headExt = lerp(T.headExt, 1, dt * 5);
  if (tr.t < D.secs + (tr.tryout && !tr.praised ? TRICK_WAIT : 0)) return;
  T.trick = null; T.idleT = rand(1, 3);
  if (tr.q < 1) return;
  st.happy = clamp(st.happy + 3, 0, 100);
  for (const o of turtles) if (o !== T && own(o) && !tucked(o) && dist(o, T) < 200 && (o.tricks[tr.k] || 0) < 2) o.tricks[tr.k] = Math.min(2, (o.tricks[tr.k] || 0) + 0.1); // watching an expert helps a beginner a little
}
let trickT = rand(...TRICK_FIRST);
function trickTick(dt) { // now and then someone has a go by itself
  if (TRAILER || turtles.some(t => t.mis || t.trick) || (trickT -= dt) > 0) return;
  trickT = 1;
  if (arranging || painting || placing || wild.open || performance.now() - lastTouch > MIS_IDLE || [...document.querySelectorAll('.sheet, #menu, #roster, #shop')].some(el => !el.hidden)) return;
  const able = turtles.filter(t => !misBusy(t) && !resting(t.trickedAt) && t.st.energy > 20 && t.st.happy > 25 && t.st.hunger > 25 && t.st.thirst > 25);
  if (!able.length) return;
  const t = able[Math.floor(Math.random() * able.length)], todo = TRICK_KEYS.filter(k => trickQ(t, k) < 1), done = TRICK_KEYS.filter(k => trickQ(t, k) === 1);
  trickT = rand(...TRICK_EVERY);
  if (done.length && (!todo.length || Math.random() < 0.4)) return void startTrick(t, done[Math.floor(Math.random() * done.length)]); // just for fun
  const w = todo.map(k => 0.2 + TRICKS[k].likes(t.traits) + 0.3 * (t.tricks[k] || 0)); // what it likes, and what it has begun
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  tryTrick(t, todo[Math.max(0, w.findIndex(x => (r -= x) <= 0))]);
}
const tryTrick = (t, k) => startTrick(t, k, true); // no hint on screen: that praise (or a treat) teaches is for the player to find out
function askTrick(t, k) { // the Tricks buttons
  if (!own(t) || t.dying !== undefined || t.trick || t.lifted || t.sliding || t.knock || t.petT > 0) return;
  if (t.mis) return say(`😈 ${t.name} is busy being naughty!`);
  if (resting(t.trickedAt)) return refuse(t);
  if (wakeUp(t)) return;
  const s = t.st, no = s.health < SICK ? 'feels too poorly' : s.energy < 12 ? 'is too tired' : s.hunger < 8 ? 'is too hungry' : s.thirst < 8 ? 'is too thirsty' : null;
  if (no) return say(`${t.name} ${no} for tricks right now`, 2500);
  if (t.traits.friendly < 0.3 && Math.random() < 0.2) { t.trickedAt = Date.now() - (TRICK_REST - 30) * 1000; return refuse(t); } // grumpy
  const known = trickQ(t, k) === 1;
  if (!(known ? startTrick(t, k) : tryTrick(t, k))) return;
  t.trickedAt = Date.now();
  if (known) { s.happy = clamp(s.happy + 2, 0, 100); earn(1, t.x, t.y - t.S * 2); }
}
const pupilAt = p => !visit && turtles.find(t => t.trick?.tryout && !t.trick.praised && own(t) && dist(p, t) < t.S * 1.5 + 14 / cam.z);
function praise(t, n = 1) { // n = 2 for a treat
  const tr = t.trick, k = tr.k, D = TRICKS[k], was = trickQ(t, k);
  tr.praised = true;
  if (t !== sel || !picked) { sel = t; picked = true; }
  t.tricks[k] = Math.min(TRICK_MAX, (t.tricks[k] || 0) + n * (D.likes(t.traits) > 0.6 ? 1.25 : 1));
  t.st.happy = clamp(t.st.happy + 4, 0, 100); t.st.social = clamp(t.st.social + 6, 0, 100);
  emit(t.x, t.y - t.S, 'heart', 2 + n); emit(t.x, t.y - t.S, 'idea'); buzz(20); snd.play('chirp');
  const q = trickQ(t, k);
  if (q === 1) {
    emit(t.x, t.y, 'sparkle', 14); earn(TRICK_STARS, t.x, t.y - t.S * 2); snd.play('fanfare');
    say(`${D.icon} ${t.name} learned to ${doesTrick(k)}! Ask for it with 🎪 Tricks`, 4500);
  } else say(q > was ? `${D.icon} ${t.name} is getting it!` : `💚 Good try, ${t.name}! (${Math.floor(t.tricks[k])}/${TRICK_MAX})`, 2500);
  save();
}

// The row of trick buttons: for your picked turtle at home, or the one you took along to a friend's yard.
const trickbar = document.getElementById('trickbar');
let tricksOpen = false, trickKey = '';
function syncTricks() {
  if (!picked && !visit) tricksOpen = false;
  const away = visit && !visit.pending && visit.brought, home = !visit && tricksOpen && picked && own(sel) && !painting && !arranging && !placing && !wild.open;
  const have = away ? visit.tricks || {} : home ? sel.tricks : null, list = away ? TRICK_KEYS.filter(k => have[k] > 0) : TRICK_KEYS;
  const key = have ? `${away ? 'v' + visit.brought : ''}|${list.map(k => k + Math.floor(have[k] || 0))}|${toybar.hidden}` : '';
  if (key === trickKey) return;
  trickKey = key; trickbar.hidden = !have;
  document.body.classList.toggle('tricks-open', !!have);
  trickbar.classList.toggle('up', !toybar.hidden); document.body.classList.toggle('tricks-up', !!have && !toybar.hidden);
  if (!have) return;
  trickbar.innerHTML = list.map(k => {
    const n = Math.floor(have[k] || 0);
    return `<button data-trick="${k}">${TRICKS[k].icon}<span>${TRICKS[k].name}</span><i>${n >= TRICK_MAX ? '⭐' : '●'.repeat(n) + '○'.repeat(TRICK_MAX - n)}</i></button>`;
  }).join('') || `<b>${esc(visit.brought)} doesn't know any tricks yet. Teach some at home!</b>`;
}
trickbar.addEventListener('click', e => {
  const k = e.target.closest('button')?.dataset.trick; if (!k) return;
  snd.play('click');
  if (!visit) return askTrick(sel, k);
  if (visit.pending || !visit.brought) return;
  if (!(visit.poseLen > 16)) return say("🎪 Your friend's game needs an update before you can do tricks here", 3500);
  if (resting(visit.trickedAt)) { const b = turtles.filter(t => t.name === visit.brought).pop(); if (b) { emit(b.x, b.y - b.S, 'grr'); sfx('hiss', b); } relay(visit.host, { k: 'trick', n: k, no: 1 }); return say(`${visit.brought} doesn't feel like it`, 2000); } // both of you see it say no
  relay(visit.host, { k: 'trick', n: k }); visit.asked = performance.now();
  say(`${TRICKS[k].icon} ${k === 'peek' ? 'Peekaboo' : TRICKS[k].name}, ${visit.brought}!`, 1800);
});

// ---------- hidden moods: no bars, you read them off the turtle (and the ⋯ menu) ----------
const MOOD = { lonely: 30, tired: 25, cold: 35, chubby: 0.45 };
const inHut = t => { const h = objOf('hut'); return !!h && dist(t, h) < HUT.r; };
const inCave = t => near('cave', t, CAVE.r);
const friendNear = (t, k) => turtles.some(o => o !== t && o.releasing === undefined && dist(o, t) < (o.S + t.S) * k);
function craving(t) { // ate the same thing 4 times running: now wants the other one
  const d = t.diet, last = d[d.length - 1];
  return d.length >= 4 && d.slice(-4).every(x => x === last) ? (last === 'berry' ? 'lettuce' : 'berry') : null;
}
function moods(t) {
  const s = t.st, m = [], c = craving(t);
  if (s.health < SICK) m.push(s.health < 25 ? '🤒 Very sick!' : '🤒 Sick'); // the real problems first
  if (s.hunger < 30) m.push('🥬 Hungry');
  if (s.thirst < 30) m.push('💧 Thirsty');
  if (s.happy < 30) m.push('😢 Sad');
  if (s.social < MOOD.lonely) m.push('🤗 Lonely');
  if (s.energy < MOOD.tired) m.push('💤 Sleepy');
  if (s.warm < MOOD.cold) m.push('🥶 Chilly');
  if (c) m.push(c === 'berry' ? '🍓 Wants berries' : '🥗 Wants greens');
  if (t.chub > MOOD.chubby) m.push(t.chub > 0.75 ? '🐷 Very chubby' : '🍩 A bit chubby');
  return m.length ? m.join(' · ') : '😊 Feeling good';
}
function wakeUp(t) { // nobody likes being woken up
  if (t.rest?.kind !== 'sleep') { t.rest = null; return false; }
  t.rest = null; t.st.happy = clamp(t.st.happy - 6, 0, 100);
  emit(t.x, t.y - t.S, 'grr'); say(`😾 ${t.name} was napping and woke up grumpy`); buzz([10, 30, 10]); snd.play('hiss');
  return true;
}

function updateStats(dt) {
  const warm = nearLamp(T), asleep = T.rest?.kind === 'sleep', dk = darkness(), hutIn = inHut(T), cuddle = asleep && friendNear(T, onBed(T) ? 2 : 1.4);
  // loneliness: friendly turtles need company more; cured by petting, bumping into friends, sleeping in a pile
  st.social = clamp(st.social + dt * (cuddle ? 0.6 : T.rest?.kind === 'mirror' ? 0.4 : -0.05 * lerp(0.3, 1.6, T.traits.friendly)), 0, 100);
  // energy: drains while awake, back with sleep (best in the hut, worse under the lamp)
  const caveIn = inCave(T), bedIn = onBed(T), shade = inShade(T) && dk < 0.3, rockR = T.rest?.kind === 'bask' && ROCKS[T.rest.on];
  const heated = near('heatrock', T, ROCKS.heatrock.rx * sizeK('heatrock') + 30) || byFire(T), misty = near('fog', T, FOG_R);
  st.energy = clamp(st.energy + dt * (asleep ? (hutIn || caveIn ? 1 : bedIn ? 1.1 : 0.6) * (warm ? 0.5 : 1) : rockR?.nap ? 0.5 : T.rest?.kind === 'bask' ? 0.1 : -0.03 * lerp(0.8, 1.25, T.traits.playful) * (shade ? 0.5 : 1)), 0, 100);
  if (st.energy <= 2 && !asleep && !T.eat && T.drinkT <= 0 && !T.userTarget && !T.sliding && !T.lifted) { T.rest = { kind: 'sleep', t: 30 }; T.outing = null; } // dozes off right where it is
  // warmth: nights are chilly away from the lamp, the hut or a sleeping buddy
  const cold = dk > 0.5 && !warm && !heated && !hutIn && !cuddle && !caveIn && !(asleep && bedIn);
  st.warm = clamp(st.warm + dt * (warm || heated ? 0.8 : hutIn || cuddle ? 0.3 : cold ? -(T.swim ? 0.12 : 0.05) * dk : caveIn || bedIn ? 0 : T.rest?.kind === 'bask' ? 0.5 + (rockR?.sun || 0) * 0.5 : 0.15), 0, 100);
  // perks of the spot it's in
  if (rockR?.sun && dk < 0.3) st.happy = clamp(st.happy + dt * 0.5 * rockR.sun, 0, 100);
  if (rockR?.shy) st.happy = clamp(st.happy + dt * (1 - T.traits.friendly) * 0.8, 0, 100);
  if (rockR?.climb) st.happy = clamp(st.happy + dt * 0.35, 0, 100); // what a view
  if (shade) st.happy = clamp(st.happy + dt * 0.15, 0, 100);
  if (misty) st.happy = clamp(st.happy + dt * 0.25, 0, 100);
  // weight: berries and overeating add (see think), exercise and time take it off
  T.chub = clamp(T.chub - dt * (0.00005 + (T.v > 20 ? 0.0003 : 0) + (T.swim ? 0.0015 : 0)), 0, 1);
  st.hunger = clamp(st.hunger - dt * 0.12 * lerp(0.75, 1.35, T.traits.appetite) * (warm ? 0.7 : 1) * (asleep ? 0.6 : 1), 0, 100);
  if (warm) st.happy = clamp(st.happy + dt * 0.15, 0, 100);
  if (T.mud > 0) { if (!misty) T.mud = Math.max(0, T.mud - dt / 900); /* mist keeps mud soft */ if (T.mud < 0.75) st.happy = clamp(st.happy - dt * 0.04, 0, 100); } // dried mud itches
  st.thirst = clamp(st.thirst - dt * 0.15 * (misty ? 0.5 : 1), 0, 100);
  soilStep(T, dt);
  let drain = (0.05 + nearPoops(T) * 0.04) * lerp(0.8, 1.25, T.traits.playful); // playful ones get bored faster
  if (st.hunger < 30) drain += 0.12;
  if (st.thirst < 30) drain += 0.12;
  if (st.social < MOOD.lonely) drain += 0.05;
  if (st.energy < MOOD.tired) drain += 0.03;
  if (st.warm < MOOD.cold) drain += 0.04;
  if (T.chub > 0.75) drain += 0.02;
  st.happy = clamp(st.happy - dt * drain, 0, 100);
  healthStep(T, dt, graceT > 0 ? GRACE : LIVE);
  if (T.illNew) { T.illNew = false; say(`🤒 ${T.name} caught a bug! Use a vet kit, or keep them fed, watered, happy & clean to help them recover.`, 4500); snd.play('sick'); }
  if (T.illOver) { T.illOver = false; say(`${T.name} is feeling better! 🐢`, 3000); emit(T.x, T.y - T.S, 'heart', 3); }
  if (isIdle()) st.health = Math.max(st.health, AWAY_FLOOR); // nobody's playing: like being away, sick at worst
  if (st.health < 25 && !T.warned && T.dying === undefined) {
    T.warned = true; say(`⚠️ ${T.name} is very sick! Food & water, quick!`); buzz([60, 80, 60]); snd.play('sick');
  }
  if (st.health > 40) T.warned = false;
  if (st.health <= 0 && T.dying === undefined) { if (up.vet > 0) useVet(T, true); else die(T); }
  // healthy, happy turtles slowly grow on their own
  if (st.hunger > 50 && st.thirst > 50 && st.happy > 50 && st.health > 50 && nearPoops(T) < 3) grow(dt * GROW_PER_SEC * (warm ? 1.15 : 1));
  S = T.S = lerp(S, sizeFor(G()), Math.min(1, dt * 2)); // ease size changes
}
// Health change per second while you're watching. Neglect here can be fatal; while away it can't.
const HEAL = 0.04; // ~40 min from very sick to full health (a vet kit is instant)
const LIVE = { hurt: 0.3, filth: 0.06, heal: HEAL };
const GRACE = { hurt: 0, filth: 0, heal: HEAL }; // first few minutes after opening: time to feed everyone
const GRACE_SECS = 180;
let graceT = GRACE_SECS;
// Idle safeguard: a screen left on with nobody touching it counts as away, so turtles can't die.
// The first touch back starts the same grace period as opening the game.
const IDLE_MS = 5 * 60e3;
let lastTouch = performance.now();
const isIdle = () => performance.now() - lastTouch > IDLE_MS;
function touched() {
  if (isIdle()) { graceT = GRACE_SECS; if (turtles.some(t => t.st.health < SICK)) setTimeout(() => say('Welcome back! Someone needs care 🤒 Food & water, quick!', 3500), 300); }
  lastTouch = performance.now();
  snd.unlock();
}
addEventListener('pointerdown', touched, true);
addEventListener('keydown', touched, true);
function die(t) {
  undress(t);
  t.lifted = null;
  t.dying = true; t.releasing = 2.5; t.v = 0; // reuses the release fade-out
  emit(t.x, t.y - t.S, 'sparkle', 10);
  say(`💔 ${t.name} didn't make it…`); buzz([100, 100, 200]); snd.play('sad');
  if (sel === t) sel = turtles.find(o => o.releasing === undefined) || t;
}

const nearLamp = t => { const l = objOf('lamp'); return !!l && dist(t, l) < LAMP_R * 0.8; };
function useVet(t, auto) {
  up.vet--; t.st.ill = 0; t.st.health = 100; t.st.hunger = Math.max(t.st.hunger, 40); t.st.thirst = Math.max(t.st.thirst, 40); t.warned = false;
  emit(t.x, t.y, 'sparkle', 12); emit(t.x, t.y - t.S, 'heart', 3); buzz([30, 50, 30]);
  say(auto ? `💊 A vet kit saved ${t.name}!` : `${t.name} feels much better 💊`, 3000);
  save();
}

function grow(amount) {
  if (!(amount > 0)) return; // only ever forwards: a full-grown turtle dipping below 1 would "grow up" again for +10
  const before = stageOf(T.growth);
  T.growth = clamp(T.growth + amount * GROW_RATE, 0, 1);
  const after = stageOf(T.growth);
  if (after !== before) {
    emit(T.x, T.y, 'sparkle', 14); emit(T.x, T.y - S, 'heart', 4);
    say(`${T.name} grew into ${aStage(after)}! 🐢`); buzz([30, 60, 30]); snd.play('fanfare');
    earn(10, T.x, T.y - S * 2);
  }
}
const nearPoops = (t, R = 260) => poops.reduce((n, q) => n + (Math.hypot(q.x - t.x, q.y - t.y) < R), 0);
// Cleanliness decays over time: faster with nearby poop (falls off with distance), mud on the shell, and swimming in a mucky pond.
function soilStep(t, dt) {
  let rate = 100 / (14 * 3600);
  for (const q of poops) { const f = 1 - Math.hypot(q.x - t.x, q.y - t.y) / 260; if (f > 0) rate += 0.02 * f * f; }
  rate += (t.mud || 0) * 0.015;
  if (t.swim) rate += (up.algae || 0) * 0.04;
  t.st.clean = clamp((t.st.clean ?? 100) - rate * dt, 0, 100);
}

const bars = ['health', 'hunger', 'thirst', 'clean', 'happy'].map(k => [k, document.getElementById('b-' + k)]);
const stageEl = document.getElementById('stage');
const starsEl = document.getElementById('stars');
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
function drawHud() {
  syncTools(); syncTricks();
  setText(starsEl, `⭐ ${stars}`);
  const live = turtles.filter(own);
  if (isPicked()) setText(stageEl, `${st.health < SICK ? '🤒' : '🐢'} ${T.name} · ` + (T.growth >= 1 ? 'Adult' : `${stageOf(T.growth)} · ${Math.floor(T.growth * 100)}%`) + (st.health < SICK ? ' · sick' : '') + '  ⋯');
  else setText(stageEl, `🐢 ${live.length} turtles` + (live.some(t => t.st.health < SICK) ? ' · 🤒 someone is sick' : ''));
  for (const [k, el] of bars) { // nobody picked: the bars show the yard average
    const v = isPicked() ? st[k] : live.reduce((a, t) => a + t.st[k], 0) / Math.max(1, live.length);
    const w = `${Math.round(v * 2) / 2}%`, col = v < 25 ? '#ef6a5a' : v < 50 ? '#f2c14e' : '#8fd16a';
    if (el._w !== w) el.style.width = el._w = w;
    if (el._c !== col) el.style.background = el._c = col;
  }
}

// ---------- drawing ----------
// ---------- age-based appearance ----------
const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function hueRot([r, g, b], deg) {
  if (!deg) return [r, g, b];
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [
    (0.213 + c * 0.787 - s * 0.213) * r + (0.715 - c * 0.715 - s * 0.715) * g + (0.072 - c * 0.072 + s * 0.928) * b,
    (0.213 - c * 0.213 + s * 0.143) * r + (0.715 + c * 0.285 + s * 0.140) * g + (0.072 - c * 0.072 - s * 0.283) * b,
    (0.213 - c * 0.213 - s * 0.787) * r + (0.715 - c * 0.715 + s * 0.715) * g + (0.072 + c * 0.928 + s * 0.072) * b,
  ];
}
// blend two colors by t, shift hue, and wash toward grey (for sick turtles)
const mix = (a, b, t, hue = 0, grey = 0, light = 0) => {
  const A = hexRgb(a), B = hexRgb(b);
  const c = hueRot(A.map((v, i) => lerp(v, B[i], t) * (1 + light)), hue);
  const avg = (c[0] + c[1] + c[2]) / 3 + 15 * grey;
  return `rgb(${c.map(v => clamp(Math.round(lerp(v, avg, grey)), 0, 255)).join(',')})`;
};
const G = () => T.growth;
// ---------- rare looks: rolled once when a turtle hatches ----------
const MORPHS = [ // [colour, base chance, label, rarity]. Decorations in the yard tilt these (see HATCH_BOOST).
  ['normal', 0.51, '', 0], ['dark', 0.08, 'Dark shell', 1], ['olive', 0.07, 'Olive shell', 1], ['orange', 0.05, 'Orange shell', 1],
  ['yellow', 0.04, 'Sunny yellow', 1], ['red', 0.04, 'Red shell', 2], ['teal', 0.035, 'Teal shell', 2], ['blue', 0.035, 'Blue-grey shell', 2],
  ['navy', 0.03, 'Dark blue', 2], ['green', 0.03, 'Emerald', 2], ['pale', 0.025, 'Pale', 2], ['charcoal', 0.02, 'Jet black', 3],
  ['purple', 0.015, 'Violet', 3], ['pink', 0.012, 'Pink', 3], ['albino', 0.005, 'Albino', 4], ['gold', 0.003, 'Golden', 4],
];
const RARITY_NAMES = ['Common', 'Uncommon', 'Rare', 'Super rare', 'Legendary'];
// What each thing in the yard does to a new hatchling's odds: key -> boost per item ('*' = every unusual colour).
// Several of the same item stack with diminishing returns (see stackK).
const HATCH_BOOST = {
  flowers: { pink: 0.6, yellow: 0.4 }, mushrooms: { spots: 1.2, red: 0.4 }, shell: { pale: 0.8, albino: 0.4, teal: 0.4 },
  stones: { dark: 0.8, charcoal: 0.6 }, bush: { olive: 0.8, green: 0.6 }, lantern: { orange: 0.8, gold: 0.25 },
  tree: { olive: 0.5, green: 0.8 }, bbush: { purple: 0.8, stripes: 0.5 }, crystal: { purple: 0.8, albino: 0.8, gold: 0.4 },
  coral: { navy: 2, blue: 1, teal: 1 }, cactus: { spikes: 2 }, umbrella: { stripes: 2 }, dotstone: { spots: 2 },
  sunflower: { yellow: 1.5, orange: 1.5 }, rose: { red: 1.5, pink: 1.5 }, amethyst: { purple: 2, pink: 0.8 },
  obsidian: { charcoal: 2, dark: 1, navy: 0.6 }, pearl: { albino: 2, pale: 1.5 }, idol: { gold: 2.5 }, rainbow: { '*': 0.6 },
};
const BOOST_STRUCT = { pond: { teal: 0.6, navy: 0.6, blue: 0.4 }, cave: { charcoal: 0.6, spikes: 0.5 } }; // placed structures count too
const BOOST_NAMES = { spots: 'spots', stripes: 'stripes', spikes: 'spikes', '*': 'rare colours of every kind' };
const boostName = k => BOOST_NAMES[k] || MORPHS.find(m => m[0] === k)[2].replace(' shell', '').toLowerCase();
const stackK = n => (1 - 0.6 ** n) / 0.4; // 1 item = 1x its boost, 2 = 1.6x, 3 = 2x ... never more than 2.5x
function hatchBoosts(list = objs) { // key -> multiplier on the base chance
  const n = {};
  for (const o of list) { const k = o.kind === 'deco' ? o.type : BOOST_STRUCT[o.kind] ? o.kind : null; if (k) n[k] = (n[k] || 0) + 1; }
  const m = {};
  for (const [k, cnt] of Object.entries(n)) for (const [key, b] of Object.entries(HATCH_BOOST[k] || BOOST_STRUCT[k] || {})) m[key] = (m[key] || 1) + b * stackK(cnt);
  return m;
}
function hatchOdds(list = objs) { // { colors: [[colour, chance]], spots, stripes, spikes }
  const m = hatchBoosts(list);
  const w = MORPHS.map(([k, p]) => [k, k === 'normal' ? p : p * ((m[k] || 1) + (m['*'] || 1) - 1)]), tot = w.reduce((s, x) => s + x[1], 0);
  const sp = 0.14 * (m.spots || 1), str = 0.1 * (m.stripes || 1), none = 0.76, pt = sp + str + none;
  return { colors: w.map(([k, x]) => [k, x / tot]), spots: sp / pt, stripes: str / pt, spikes: Math.min(0.5, 0.04 * (m.spikes || 1)) };
}
function rollMorph(list = objs) {
  const O = hatchOdds(list);
  let r = Math.random(), color = 'normal';
  for (const [k, p] of O.colors) { if ((r -= p) <= 0) { color = k; break; } }
  const pr = Math.random(), pattern = pr < O.spots ? 'spots' : pr < O.spots + O.stripes ? 'stripes' : '';
  return { color, pattern, spikes: Math.random() < O.spikes };
}
function boostText(b) { return '🧬 Hatchlings: more ' + Object.keys(b).map(boostName).join(', '); }
function yardBoostSummary() { // short line for the shop's adopt row
  const m = hatchBoosts(), keys = Object.keys(m).sort((a, b) => m[b] - m[a]);
  const O = hatchOdds(), rare = O.colors.filter(([k]) => MORPHS.find(x => x[0] === k)[3] >= 2).reduce((s, x) => s + x[1], 0);
  return keys.length ? ` 🧬 Your decorations boost ${keys.slice(0, 4).map(boostName).join(', ')}${keys.length > 4 ? ' and more' : ''}. Rare colour chance ${(rare * 100).toFixed(0)}%.`
    : ` 🧬 Decorations can make rare colours and patterns more likely.`;
}
function morphInfo(t) { // { label: 'Red shell · spotted · spiky', rarity: 0-4 }
  const m = t.morph || {}, row = MORPHS.find(x => x[0] === (m.color || 'normal')), bits = [];
  let rarity = row ? row[3] : 0;
  if (row && row[2]) bits.push(row[2]);
  if (m.pattern) { bits.push(m.pattern === 'spots' ? 'spotted' : 'striped'); rarity = Math.max(rarity, 1); }
  if (m.spikes) { bits.push('spiky'); rarity = Math.max(rarity, 2); }
  if (row && row[3] >= 2 && (m.pattern || m.spikes) && rarity < 4) rarity++; // a rare colour with a pattern or spikes is a step rarer
  return { label: bits.join(' · '), rarity };
}
function announceMorph(t) {
  const { label, rarity } = morphInfo(t);
  if (rarity < 2) return;
  setTimeout(() => { say(`${rarity >= 4 ? '🌟🌟 LEGENDARY!' : rarity >= 3 ? '🌟 WOW, super rare!' : '✨ Rare!'} ${t.name} is ${label.toLowerCase()}!`, 4500); snd.play('fanfare'); emit(t.x, t.y - t.S, 'sparkle', 20); }, 3200);
}
const MORPH_SHELL = { // fixed shell palettes for the colours that aren't just a hue shift: [baby, adult] per part
  red: { hi: ['#ec9a7c', '#9a3f27'], mid: ['#d06446', '#73261a'], lo: ['#9a3f2a', '#43150b'], scute: ['#dc7656', '#82301e'], spine: ['#ea8a66', '#93391f'], rim: ['#6a2414', '#2a0a04'] },
  albino: { hi: ['#fbf3e2', '#e8d8b8'], mid: ['#efe2c6', '#d6c19a'], lo: ['#d6c3a0', '#b49c74'], scute: ['#f3e8d0', '#dccaa6'], spine: ['#f8eedb', '#e4d4b2'], rim: ['#c4ad86', '#9c845e'] },
  pale: { hi: ['#f4e9c8', '#cdbb94'], mid: ['#e2d3aa', '#ad9a72'], lo: ['#bfae86', '#7f6d4c'], scute: ['#eadcb4', '#b9a57e'], spine: ['#f0e5c4', '#c6b38c'], rim: ['#9e8b66', '#5c4e36'] },
  gold: { hi: ['#fff1a8', '#f2c94c'], mid: ['#f5d265', '#c99a1f'], lo: ['#d4a72a', '#8a6410'], scute: ['#f8dc72', '#d6a82a'], spine: ['#ffe58a', '#e2b53a'], rim: ['#9a7414', '#5a420a'] },
};
const hslHex = (h, s, l) => { // h 0-360, s/l 0-100 -> '#rrggbb'
  l = clamp(l, 3, 97) / 100; const a = s / 100 * Math.min(l, 1 - l);
  const f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
  return `#${f(0)}${f(8)}${f(4)}`;
};
// The spectrum colours: a hue, saturation and baby/adult lightness, spread into the shell's parts.
for (const [k, h, s, lb, la] of [['orange', 26, 78, 56, 36], ['yellow', 49, 82, 60, 42], ['teal', 178, 52, 48, 28], ['navy', 222, 62, 40, 22],
  ['green', 142, 48, 46, 26], ['purple', 276, 42, 52, 30], ['pink', 336, 62, 70, 48], ['charcoal', 215, 8, 30, 13]]) {
  const p = d => [hslHex(h, s, lb + d), hslHex(h, s, la + d * 0.8)];
  MORPH_SHELL[k] = { hi: p(14), mid: p(2), lo: p(-12), scute: p(6), spine: p(10), rim: p(-24) };
}
const LIGHT_SHELL = new Set(['yellow', 'gold', 'pale', 'albino', 'pink']); // patterns go dark on these so they still show
const MORPH_SKIN = { charcoal: { skin: ['#7d8a70', '#3e4636'], dark: ['#4a5440', '#21271c'], light: ['#a3b094', '#5d6852'] }, albino: { skin: ['#f6e4d8', '#ead0bf'], dark: ['#dcb8a6', '#c49c88'], light: ['#fff4ec', '#f6e2d4'] } };

// Hatchlings: bright, round, big head and eyes, bit of eggshell. Juveniles: bold yellow rays on the shell.
// Adults: dark, longer shell, growth rings, head stripes, long claws, moss and scratches.
const sickness = () => clamp((SICK - T.st.health) / SICK, 0, 1);
const looks = new WeakMap(); // turtle -> { key, L }: the palette only changes as it grows, sickens or recovers
function look(g) {
  const key = `${Math.round(g * 500)}|${T.tint.shell}|${T.tint.skin}|${T.tint.light}|${Math.round(sickness() * 40)}|${(T.morph || {}).color || ''}`;
  let o = looks.get(T);
  if (!o || o.key !== key) looks.set(T, o = { key, L: makeLook(g) });
  return o.L;
}
function makeLook(g) {
  let { shell: h, skin: hs, light: lt } = T.tint; // this turtle's own slight color variation
  const sick = clamp((SICK - T.st.health) / SICK, 0, 1) * 0.65, M = T.morph || {};
  if (M.color === 'dark') lt -= 0.3;
  if (M.color === 'olive') h += 45;
  if (M.color === 'blue') h += 175;
  const L0 = {
    skin: mix('#a8d062', '#62793a', g, hs, sick, lt), skinDark: mix('#5f8a32', '#37461f', g, hs, sick, lt), skinLight: mix('#d2ee90', '#8aa156', g, hs, sick, lt),
    shellHi: mix('#dcc27c', '#7a5c2e', g, h, sick * 0.4, lt), shellMid: mix('#bb9850', '#56401d', g, h, sick * 0.4, lt), shellLo: mix('#8f7038', '#33240f', g, h, sick * 0.4, lt),
    scute: mix('#c8a75e', '#634a22', g, h, sick * 0.4, lt), spine: mix('#d6b66c', '#735628', g, h, sick * 0.4, lt), rim: mix('#6e5428', '#24190a', g, h, 0, lt),
    head: lerp(1.55, 0.92, g), eye: lerp(1.75, 0.85, g), aspect: lerp(0.97, 0.78, g), claw: lerp(0.5, 1.5, g),
    tail: lerp(1.12, 1.4, g), neck: lerp(1.2, 1, g),
    rays: clamp((g - 0.1) * 4, 0, 1) * lerp(1.1, 0.4, g), rings: Math.floor(g * 4.6),
    stripes: clamp((g - 0.3) * 2.5, 0, 1), egg: clamp(1 - g / 0.15, 0, 1), moss: clamp((g - 0.78) * 5, 0, 1),
  };
  const P = MORPH_SHELL[M.color];
  if (P) { const m2 = (k, gr) => mix(P[k][0], P[k][1], g, 0, gr, M.color === 'gold' ? 0 : lt); Object.assign(L0, { shellHi: m2('hi', sick * 0.4), shellMid: m2('mid', sick * 0.4), shellLo: m2('lo', sick * 0.4), scute: m2('scute', sick * 0.4), spine: m2('spine', sick * 0.4), rim: m2('rim', 0) }); }
  const K = MORPH_SKIN[M.color];
  if (K) Object.assign(L0, { skin: mix(K.skin[0], K.skin[1], g, 0, sick, 0), skinDark: mix(K.dark[0], K.dark[1], g, 0, sick, 0), skinLight: mix(K.light[0], K.light[1], g, 0, sick, 0) });
  L0.eyeCol = M.color === 'albino' ? '#c8323c' : '#1b1b1b';
  return L0;
}

function hex(c, x, y, r, rot = 0) {
  c.beginPath();
  for (let i = 0; i < 6; i++) { const a = rot + i * Math.PI / 3; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  c.closePath();
}

function drawStink(o, time, c = ctx) { // wavy green stench lines rising off yucky turtles
  const k = 1 - (o.st.clean ?? 100) / 35, R = o.S;
  c.save(); c.lineWidth = Math.max(1.5, R * 0.09); c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const ph = (time * 0.5 + i / 3) % 1, x0 = o.x + (i - 1) * R * 0.55, y0 = o.y - R * (0.6 + ph * 1.4);
    c.strokeStyle = `rgba(120,160,60,${(0.25 + 0.6 * k) * Math.sin(ph * Math.PI)})`;
    c.beginPath();
    for (let j = 0; j <= 8; j++) { const t = j / 8; c[j ? 'lineTo' : 'moveTo'](x0 + Math.sin(t * 6 + time * 4 + i * 2) * R * 0.15, y0 - t * R * 0.8); }
    c.stroke();
  }
  c.restore();
}
// ---------- accessories ----------
// Bought with ⭐ into one closet that all your turtles, in every yard, share. A turtle wears up to one per slot
// (t.acc = { hat, face, neck, back, feet }). What's worn is on the turtle, not in the closet, and goes where it goes
// (other yards, friends); taken off, it lands in the closet of whoever has the turtle. Everything is drawn from above.
const ACC_SLOTS = { hat: ['🎩', 'Hats'], face: ['🕶️', 'Face'], neck: ['🎀', 'Neck'], back: ['🎒', 'Back'], feet: ['🥾', 'Feet'] };
const ACCS = {
  party: { slot: 'hat', icon: '🥳', name: 'Party hat', cost: 40 },
  beanie: { slot: 'hat', icon: '🧶', name: 'Bobble beanie', cost: 50 },
  cap: { slot: 'hat', icon: '🧢', name: 'Ball cap', cost: 50 },
  top: { slot: 'hat', icon: '🎩', name: 'Top hat', cost: 70 },
  flowers: { slot: 'hat', icon: '🌸', name: 'Flower crown', cost: 70 },
  sun: { slot: 'hat', icon: '👒', name: 'Sun hat', cost: 90 },
  wizard: { slot: 'hat', icon: '🧙', name: 'Wizard hat', cost: 120 },
  crown: { slot: 'hat', icon: '👑', name: 'Royal crown', cost: 200 },
  specs: { slot: 'face', icon: '🤓', name: 'Round specs', cost: 40 },
  shades: { slot: 'face', icon: '🕶️', name: 'Sunglasses', cost: 50 },
  hearts: { slot: 'face', icon: '💖', name: 'Heart glasses', cost: 70 },
  bowtie: { slot: 'neck', icon: '🎀', name: 'Bow tie', cost: 35 },
  bell: { slot: 'neck', icon: '🔔', name: 'Bell collar', cost: 40 },
  scarf: { slot: 'neck', icon: '🧣', name: 'Cosy scarf', cost: 50 },
  pearls: { slot: 'neck', icon: '📿', name: 'Pearl necklace', cost: 90 },
  backpack: { slot: 'back', icon: '🎒', name: 'Backpack', cost: 60 },
  cape: { slot: 'back', icon: '🦸', name: 'Hero cape', cost: 90 },
  wings: { slot: 'back', icon: '🧚', name: 'Fairy wings', cost: 140 },
  booties: { slot: 'feet', icon: '🧦', name: 'Knit booties', cost: 50 },
  boots: { slot: 'feet', icon: '🥾', name: 'Rain boots', cost: 60 },
  sneakers: { slot: 'feet', icon: '👟', name: 'Sneakers', cost: 80 },
  // seasonal things (a.season) are only sold while that season is on, but once bought they're kept and worn all year
  santahat: { slot: 'hat', icon: '🎅', name: 'Santa hat', cost: 60, season: 'xmas' },
  elfhat: { slot: 'hat', icon: '🧝', name: 'Elf hat', cost: 60, season: 'xmas' },
  antlers: { slot: 'hat', icon: '🦌', name: 'Reindeer antlers', cost: 80, season: 'xmas' },
  rednose: { slot: 'face', icon: '🔴', name: 'Glowing red nose', cost: 40, season: 'xmas' },
  elfears: { slot: 'face', icon: '🧝', name: 'Elf ears', cost: 50, season: 'xmas' },
  candyscarf: { slot: 'neck', icon: '🍬', name: 'Candy cane scarf', cost: 50, season: 'xmas' },
  wreath: { slot: 'neck', icon: '🎄', name: 'Holly wreath', cost: 60, season: 'xmas' },
  giftbow: { slot: 'back', icon: '🎀', name: 'Gift bow', cost: 60, season: 'xmas' },
  lights: { slot: 'back', icon: '💡', name: 'Twinkly lights', cost: 90, season: 'xmas' },
  sack: { slot: 'back', icon: '🎁', name: 'Santa sack', cost: 100, season: 'xmas' },
  elfshoes: { slot: 'feet', icon: '🧝', name: 'Elf shoes', cost: 60, season: 'xmas' },
  santaboots: { slot: 'feet', icon: '🎅', name: 'Santa boots', cost: 70, season: 'xmas' },
  ...WEDDING_ACCS,
  ...SEASONAL_ACCS,
};
// The simple everyday clothes also come in other colours, each its own item (cap_red). Colours are [main, shade, edge].
const TONES = {
  red: ['Red', '#e04848', '#b83434', '#8e2222'], orange: ['Orange', '#f08a24', '#d8721a', '#a0540f'], yellow: ['Yellow', '#f7cf3e', '#dcae24', '#a57d10'],
  green: ['Green', '#4caf50', '#358c3b', '#226428'], blue: ['Blue', '#3f86ea', '#2f6fd0', '#1d4a90'], purple: ['Purple', '#9a5fd0', '#7d46b0', '#552a82'],
  pink: ['Pink', '#f58fba', '#e070a2', '#b34a7c'], black: ['Black', '#3a3a44', '#292930', '#121216'], white: ['White', '#f7f5ee', '#dad6c9', '#a09b8d'],
};
// the colour each one has always come in: [tone it counts as, or its name and swatch if it's none of them], [main, shade, edge]
const ACC_COLORS = {
  party: [['Rainbow', 'conic-gradient(#ff6fa8 25%, #ffd84a 0 50%, #5ec8f2 0 75%, #8be06a 0)'], ['#ff6fa8', '#ffd84a', '#c84a7a']],
  beanie: ['red', ['#e2564a', '#b84036', '#a8342c']],
  cap: ['blue', ['#3f86ea', '#2f6fd0', '#1d4a90']],
  top: ['black', ['#2b2b33', '#3a3a45', '#141418']],
  sun: [['Straw', '#ecca7e'], ['#ecca7e', '#cfa75c', '#bf9446']],
  specs: [['Brown', '#6b3f1e'], ['#6b3f1e']],
  shades: ['black', ['#15151a']],
  hearts: ['pink', ['#ff5c9a', '#ff5c9a', '#d02e6c']],
  bowtie: ['red', ['#d8344a', '#b8263a', '#8e1c2c']],
  bell: ['red', ['#e04848', '#b83434', '#9c2a2a']],
  scarf: ['blue', ['#3a8fd8', '#2f78ba', '#25609a']],
  backpack: ['orange', ['#f08a24', '#d8721a', '#a85a12']],
  cape: ['red', ['#d8344a', '#b8263a', '#8e1c2c']],
  booties: ['pink', ['#f3a6c8', '#e48ab2', '#c0698f']],
  boots: ['yellow', ['#f7c932', '#d9a91f', '#b88a14']],
  sneakers: ['white', ['#ffffff', '#e04848', '#9aa0aa']],
};
const accSets = {}; // style -> its items, the original first
for (const [style, [own, pal]] of Object.entries(ACC_COLORS)) {
  const a = ACCS[style], [label, swatch] = TONES[own] ? [TONES[own][0], pal[0]] : own;
  Object.assign(a, { pal, label, swatch });
  accSets[style] = [style];
  for (const [tone, [name, ...cols]] of Object.entries(TONES)) {
    if (tone === own) continue;
    ACCS[`${style}_${tone}`] = { ...a, style, tone, pal: cols, label: name, swatch: cols[0], name: `${name} ${a.name.toLowerCase()}` };
    accSets[style].push(`${style}_${tone}`);
  }
}
const accStyle = k => ACCS[k]?.style || k; // cap_red -> cap
// { season: days left }. On a dev machine, ?holiday opens every season's shop and ?holiday=easter just that one.
function seasonsOn() {
  const q = isLocalDev ? new URLSearchParams(location.search).get('holiday') : null;
  return q === null ? activeSeasons() : Object.fromEntries(Object.keys(SEASONS).filter(k => !q || k === q).map(k => [k, 0]));
}
const forSale = a => !a.season || a.season in seasonsOn();
const accOn = (t, slot) => { const k = t.acc?.[slot]; return ACCS[k]?.slot === slot ? k : null; };
let closet = {}; // item -> how many spare ones (nobody is wearing them)
const inCloset = k => (Object.hasOwn(closet, k) ? closet[k] : 0);
const okAcc = k => typeof k === 'string' && /^[a-z0-9_-]{1,24}$/i.test(k) && !(k in Object.prototype); // unknown items are kept: a newer game may know them
function toCloset(k, n = 1) { if (okAcc(k)) closet[k] = inCloset(k) + n; }
function fromCloset(k) { const n = inCloset(k); if (n > 1) closet[k] = n - 1; else delete closet[k]; return n > 0; }
function takeOff(t, slot) { const k = t.acc?.[slot]; if (k) { delete t.acc[slot]; toCloset(k); } }
const undress = t => { for (const s of Object.keys(t.acc || {})) takeOff(t, s); }; // everything back in the closet
const cleanAcc = acc => Object.fromEntries(Object.keys(ACC_SLOTS).filter(s => okAcc(acc?.[s])).map(s => [s, acc[s]]));
const accWorth = t => Object.keys(ACC_SLOTS).reduce((a, s) => a + (ACCS[accOn(t, s)]?.cost || 0), 0);
const closetWorth = () => Object.entries(closet).reduce((a, [k, n]) => a + (ACCS[k]?.cost || 0) * n, 0);
const wornCount = k => yards.reduce((n, _, j) => n + yardTurtles(j).list.filter(t => accOn(t, ACCS[k].slot) === k).length, 0);
// Turtles used to own things one by one (t.closet). What one isn't wearing moves to the shared closet.
function emptyOldCloset(t) {
  if (Array.isArray(t.closet)) for (const k of new Set(t.closet)) if (!Object.values(t.acc || {}).includes(k)) toCloset(k);
  delete t.closet;
}
const discOn = c => (x, y, rx, ry, fill, stroke, w = 1) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fillStyle = fill; c.fill(); if (stroke) { c.strokeStyle = stroke; c.lineWidth = w; c.stroke(); } };

// hat + glasses, in the head's frame (origin = head pivot, +x = snout)
function drawHeadAccs(c, t, S, hs, time) {
  const h = accOn(t, 'hat'), f = accOn(t, 'face');
  if (f === 'elfears') drawElfEars(c, S, hs); // tucked under the hat
  if (h) drawHat(c, h, S, hs, time);
  if (f && drawSeasonal(c, f, S * hs, S * hs, time)) return;
  if (f === 'rednose') drawRedNose(c, S, hs, time);
  else if (f && f !== 'elfears') drawFace(c, f, S, hs);
}
function drawElfEars(c, S, hs) {
  const u = S * hs, L = look(G());
  c.save(); c.lineJoin = 'round'; c.strokeStyle = L.skinDark; c.lineWidth = Math.max(0.8, u * 0.035);
  for (const s of [-1, 1]) { // long points sweeping out and back from the cheeks
    c.fillStyle = L.skin;
    c.beginPath(); c.moveTo(u * 0.06, s * u * 0.24); c.quadraticCurveTo(u * 0.04, s * u * 0.44, -u * 0.24, s * u * 0.68); c.quadraticCurveTo(-u * 0.24, s * u * 0.4, -u * 0.17, s * u * 0.2); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#f2a0a0aa'; // pink inside
    c.beginPath(); c.moveTo(u * 0.0, s * u * 0.29); c.quadraticCurveTo(-u * 0.02, s * u * 0.42, -u * 0.18, s * u * 0.56); c.quadraticCurveTo(-u * 0.17, s * u * 0.4, -u * 0.11, s * u * 0.27); c.closePath(); c.fill();
  }
  c.restore();
}
function drawRedNose(c, S, hs, time) {
  const u = S * hs, d = discOn(c), x = u * 0.43, glow = 0.5 + 0.5 * Math.sin(time * 3);
  c.save();
  d(x, 0, u * 0.2, u * 0.2, `rgba(255,70,50,${0.12 + 0.14 * glow})`);
  d(x, 0, u * 0.105, u * 0.105, '#e8262e', '#9c1218', Math.max(0.6, u * 0.025));
  d(x + u * 0.03, -u * 0.035, u * 0.035, u * 0.028, '#ffffffc0');
  c.restore();
}
function drawFace(c, kind, S, hs) {
  const { pal } = ACCS[kind] || {}; kind = accStyle(kind);
  if (!pal) return;
  const u = S * hs, lw = Math.max(0.7, u * 0.03), ex = u * 0.17, ey = u * 0.2;
  c.save(); c.lineCap = 'round';
  const frame = kind === 'hearts' ? pal[2] : pal[0];
  c.strokeStyle = frame; c.lineWidth = lw;
  c.beginPath(); // arms back along the sides of the head, and the bridge over the snout
  for (const s of [-1, 1]) { c.moveTo(ex - u * 0.05, s * (ey + u * 0.1)); c.lineTo(-u * 0.12, s * u * 0.27); }
  c.moveTo(ex + u * 0.02, -ey + u * 0.1); c.quadraticCurveTo(ex + u * 0.1, 0, ex + u * 0.02, ey - u * 0.1);
  c.stroke();
  for (const s of [-1, 1]) {
    c.save(); c.translate(ex, s * ey);
    if (kind === 'hearts') { // heart lenses with the point toward the snout
      const r = u * 0.13; c.rotate(Math.PI / 2);
      c.beginPath(); c.moveTo(0, r * 0.95); c.bezierCurveTo(-r * 1.4, r * 0.1, -r * 0.9, -r * 0.95, 0, -r * 0.35); c.bezierCurveTo(r * 0.9, -r * 0.95, r * 1.4, r * 0.1, 0, r * 0.95); c.closePath();
      c.fillStyle = pal[0] + 'cc'; c.fill(); c.stroke();
      c.fillStyle = '#ffffff99'; c.beginPath(); c.ellipse(-r * 0.4, -r * 0.3, r * 0.18, r * 0.1, -0.6, 0, 7); c.fill();
    } else {
      const r = u * (kind === 'shades' ? 0.12 : 0.115);
      c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = kind === 'shades' ? '#1b1b22' : '#dff3ff33'; c.fill(); c.stroke();
      c.strokeStyle = kind === 'shades' ? '#ffffff70' : '#ffffffaa'; c.lineWidth = Math.max(0.6, u * 0.025);
      c.beginPath(); c.arc(0, 0, r * 0.62, -2.6, -1.6); c.stroke(); // glint
      c.strokeStyle = frame; c.lineWidth = lw;
    }
    c.restore();
  }
  c.restore();
}
// neck things, drawn over the neck before the head and shell go on. base -> (hx, hy) is the neck, nw its width
function drawNeckAcc(c, kind, base, hx, hy, ang, nw, time) {
  const at = f => [base.x + (hx - base.x) * f, base.y + (hy - base.y) * f], d = discOn(c), lw = Math.max(0.7, nw * 0.07);
  const { pal, tone } = ACCS[kind] || {}; kind = accStyle(kind);
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  const place = f => { const [x, y] = at(f); c.translate(x, y); c.rotate(ang); };
  if (SEASONAL_ACCS[kind] || WEDDING_ACCS[kind]) {
    place(0.55); drawSeasonal(c, kind, nw, nw, time);
  } else if (kind === 'bowtie') {
    place(0.62); const w = nw * 0.95, h = nw * 0.42;
    c.fillStyle = pal[0]; c.strokeStyle = pal[2]; c.lineWidth = lw;
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0, 0); c.lineTo(-h, s * w); c.quadraticCurveTo(0, s * w * 1.12, h, s * w); c.closePath(); c.fill(); c.stroke(); }
    c.fillStyle = tone === 'white' ? pal[1] : '#fff6'; for (const [x, y] of [[-0.15, 0.55], [0.15, 0.8], [0.1, -0.5], [-0.15, -0.85]]) { c.beginPath(); c.arc(x * nw, y * nw, nw * 0.07, 0, 7); c.fill(); }
    d(0, 0, h * 0.5, nw * 0.22, pal[1], pal[2], lw);
  } else if (kind === 'bell') {
    place(0.6);
    c.fillStyle = pal[0]; c.strokeStyle = pal[2]; c.lineWidth = lw;
    c.beginPath(); c.roundRect(-nw * 0.18, -nw * 0.58, nw * 0.36, nw * 1.16, nw * 0.15); c.fill(); c.stroke();
    d(nw * 0.3, 0, nw * 0.26, nw * 0.26, '#f4c430', '#b5841a', lw);
    c.strokeStyle = '#8a5f10'; c.beginPath(); c.moveTo(nw * 0.36, -nw * 0.12); c.lineTo(nw * 0.36, nw * 0.12); c.stroke();
    d(nw * 0.24, -nw * 0.09, nw * 0.07, nw * 0.05, '#fff8');
  } else if (kind === 'scarf' || kind === 'candyscarf') {
    const [wool, edge] = kind === 'candyscarf' ? ['#d8283a', '#8e1624'] : [pal[0], pal[2]], stripe = tone === 'white' ? pal[1] : '#f2f2f2';
    const flap = Math.sin(time * 5) * nw * 0.18;
    c.save(); place(0.55); // two tails blowing out to one side and back
    for (const [w0, len, k] of [[0.3, 2.1, 0], [0.26, 1.7, 1]]) {
      c.strokeStyle = wool; c.lineWidth = nw * w0 * 2;
      c.beginPath(); c.moveTo(0, nw * 0.45); c.quadraticCurveTo(-nw * 0.4, nw * (0.9 + k * 0.2), -nw * len * 0.6 + flap * (k ? -1 : 1), nw * (1.2 + len * 0.3)); c.stroke();
      c.strokeStyle = stripe; c.lineWidth = nw * w0 * 2; c.lineCap = 'butt'; c.setLineDash([nw * 0.18, nw * 0.3]);
      c.stroke(); c.setLineDash([]); c.lineCap = 'round';
    }
    c.restore();
    place(0.55); const w = nw * 0.55, h = nw * 1.22;
    c.fillStyle = wool; c.strokeStyle = edge; c.lineWidth = lw;
    c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, nw * 0.2); c.fill(); c.stroke();
    c.fillStyle = stripe; for (const y of [-0.3, 0.05, 0.4]) c.fillRect(-w / 2 + lw, y * nw - nw * 0.07, w - lw * 2, nw * 0.14);
  } else if (kind === 'wreath') {
    place(0.55); const r = nw * 0.6;
    for (let k = 0; k < 2; k++) for (let i = 0; i <= 8; i++) { // two rows of holly leaves across the neck
      const y = (i / 8 - 0.5) * r * 2.3;
      c.save(); c.translate((k ? 1 : -1) * nw * 0.13, y); c.rotate((k ? 0.5 : -0.5) + (i % 2 ? 0.5 : -0.5)); d(0, 0, nw * 0.27, nw * 0.13, i % 2 ? '#2f8a3c' : '#3fa64c', '#1c5e28', lw * 0.6); c.restore();
    }
    for (const [x, y] of [[-0.12, -0.5], [0.12, -0.42], [0.14, 0.46], [-0.12, 0.56]]) { d(x * nw, y * nw, nw * 0.1, nw * 0.1, '#e02a3a', '#96131f', lw * 0.6); d((x + 0.03) * nw, (y - 0.03) * nw, nw * 0.03, nw * 0.03, '#fff'); }
    c.fillStyle = '#d8283a'; c.strokeStyle = '#8e1624'; c.lineWidth = lw * 0.8; // red bow
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(nw * 0.15, 0); c.lineTo(0, s * nw * 0.36); c.lineTo(nw * 0.34, s * nw * 0.36); c.closePath(); c.fill(); c.stroke(); }
    d(nw * 0.16, 0, nw * 0.11, nw * 0.11, '#f4c430', '#b5841a', lw * 0.6);
  } else if (kind === 'pearls') {
    place(0.55);
    for (let i = 0; i <= 8; i++) { // a string of pearls draped across the neck, bowing toward the chest
      const y = (i / 8 - 0.5) * nw * 1.25, x = -Math.cos((i / 8 - 0.5) * Math.PI) * nw * 0.22, r = nw * (i === 4 ? 0.17 : 0.13);
      d(x, y, r, r, '#fbf6ee', '#cbbfae', Math.max(0.5, lw * 0.6)); d(x - r * 0.3, y - r * 0.3, r * 0.35, r * 0.35, '#fff');
    }
  }
  c.restore();
}
// things on the shell, in the shell's frame (+x forward, already stretched for chubby turtles); ar = shell aspect
function drawBackAcc(c, kind, S, ar, time, moving) {
  const d = discOn(c), lw = Math.max(0.8, S * 0.04), { pal, tone } = ACCS[kind] || {}, gold = tone === 'yellow' ? '#fff6dc' : '#ffd84a';
  kind = accStyle(kind);
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  if (drawSeasonal(c, kind, S, S * ar, time, moving)) ; // drawn in seasonal.js
  else if (kind === 'backpack') {
    c.strokeStyle = tone ? pal[2] : '#7a4416'; c.lineWidth = S * 0.09; // straps running up to the front rim
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0, s * S * ar * 0.28); c.quadraticCurveTo(S * 0.45, s * S * ar * 0.36, S * 0.82, s * S * ar * 0.3); c.stroke(); }
    c.fillStyle = '#00000030'; c.beginPath(); c.roundRect(-S * 0.62, -S * ar * 0.4, S * 0.78, S * ar * 0.86, S * 0.2); c.fill();
    c.fillStyle = pal[0]; c.strokeStyle = pal[2]; c.lineWidth = lw;
    c.beginPath(); c.roundRect(-S * 0.66, -S * ar * 0.44, S * 0.78, S * ar * 0.86, S * 0.2); c.fill(); c.stroke();
    c.fillStyle = pal[1]; c.beginPath(); c.roundRect(-S * 0.66, -S * ar * 0.44, S * 0.3, S * ar * 0.86, [S * 0.2, 0, 0, S * 0.2]); c.fill(); c.stroke(); // flap at the back
    c.fillStyle = gold; c.beginPath(); c.roundRect(-S * 0.1, -S * ar * 0.22, S * 0.15, S * ar * 0.44, S * 0.05); c.fill(); // pocket
    d(-S * 0.36, 0, S * 0.05, S * 0.05, gold, pal[2], lw * 0.6); // buckle
  } else if (kind === 'cape') {
    const wav = Math.sin(time * (moving ? 9 : 2.5)), sp = moving ? 1 : 0.4;
    c.fillStyle = pal[0]; c.strokeStyle = pal[2]; c.lineWidth = lw;
    c.beginPath(); c.moveTo(S * 0.7, -S * ar * 0.32);
    c.quadraticCurveTo(S * 0.1, -S * ar * 0.95, -S * 1.05, -S * ar * (0.85 + wav * 0.08 * sp));
    for (let i = 1; i <= 4; i++) { const y = -0.85 + i * 0.425; c.quadraticCurveTo(-S * (1.2 + Math.sin(time * 6 + i) * 0.08 * sp), S * ar * (y - 0.21), -S * (1.05 + (i % 2 ? 0.06 : 0)), S * ar * y); } // wavy hem
    c.quadraticCurveTo(S * 0.1, S * ar * 0.95, S * 0.7, S * ar * 0.32); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = tone === 'white' ? pal[1] : '#ffffff26'; c.lineWidth = S * 0.05;
    for (const y of [-0.4, 0, 0.4]) { c.beginPath(); c.moveTo(S * 0.4, y * S * ar * 0.6); c.quadraticCurveTo(-S * 0.3, y * S * ar * 1.1, -S, y * S * ar * 1.4); c.stroke(); } // folds
    c.fillStyle = gold; c.beginPath(); // star badge
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = (i % 2 ? 0.1 : 0.24) * S; c.lineTo(-S * 0.25 + Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill();
    d(S * 0.7, 0, S * 0.1, S * 0.1, '#f2c230', '#b5841a', lw * 0.7); // clasp at the neck
  } else if (kind === 'wings') {
    const flap = 0.75 + 0.25 * Math.sin(time * (moving ? 14 : 4));
    for (const s of [-1, 1]) for (const [x, len, wd, a, col] of [[0.1, 1.05, 0.62, 0.3, '#bfe6ff'], [-0.15, 0.8, 0.48, 0.85, '#ffc8ec']]) {
      c.save(); c.translate(x * S, s * S * ar * 0.15); c.rotate(s * (Math.PI / 2 + a)); c.scale(1, flap);
      c.globalAlpha = 0.72; c.fillStyle = col; c.strokeStyle = '#ffffff'; c.lineWidth = lw * 0.8;
      c.beginPath(); c.ellipse(len * S * 0.5, 0, len * S * 0.5, wd * S * 0.5, 0, 0, 7); c.fill(); c.globalAlpha = 1; c.stroke();
      c.strokeStyle = '#ffffffaa'; c.lineWidth = lw * 0.5; c.beginPath(); c.moveTo(S * 0.05, 0); c.lineTo(len * S * 0.85, 0); c.stroke();
      c.restore();
    }
    for (let i = 0; i < 3; i++) { const a = time * 2 + i * 2.1, r = S * (0.95 + 0.1 * Math.sin(time * 3 + i)); d(Math.cos(a) * r * 0.8, Math.sin(a) * r * ar, S * 0.04, S * 0.04, '#fffbe0'); } // sparkles
  } else if (kind === 'giftbow') { // the shell wrapped up like a present
    c.lineCap = 'butt';
    for (const [w, col] of [[0.24, '#8e1624'], [0.18, '#e0303f'], [0.035, '#ffd84a']]) {
      c.strokeStyle = col; c.lineWidth = S * w;
      c.beginPath(); c.moveTo(-S * 0.97, 0); c.lineTo(S * 0.97, 0); c.moveTo(0, -S * ar * 0.97); c.lineTo(0, S * ar * 0.97); c.stroke();
    }
    for (const a of [0.7, 2.44, 3.84, 5.58]) { // loops
      c.save(); c.rotate(a); d(S * 0.29, 0, S * 0.27, S * 0.16, '#f04353', '#8e1624', lw); d(S * 0.3, 0, S * 0.13, S * 0.06, '#a81f2e'); c.restore();
    }
    d(0, 0, S * 0.14, S * 0.14, '#ffd84a', '#b5841a', lw); d(-S * 0.03, -S * 0.04, S * 0.05, S * 0.03, '#fff8');
  } else if (kind === 'lights') { // a string of bulbs wound twice round the shell, taking turns to glow
    const at = k => { const a = k * Math.PI * 4, r = 0.88 - 0.5 * k + Math.sin(k * 50) * 0.03; return [Math.cos(a) * r * S, Math.sin(a) * r * S * ar]; };
    c.strokeStyle = '#1f5a2a'; c.lineWidth = Math.max(0.8, S * 0.04); c.beginPath();
    for (let i = 0; i <= 60; i++) { const [x, y] = at(i / 60); c[i ? 'lineTo' : 'moveTo'](x, y); }
    c.stroke();
    const cols = [[255, 70, 70], [255, 216, 74], [80, 220, 110], [80, 170, 255], [255, 120, 220]];
    for (let i = 0; i < 19; i++) {
      const [x, y] = at(i / 18), col = cols[i % 5], on = 0.5 + 0.5 * Math.sin(time * 3 + i * 1.9);
      d(x, y, S * 0.17, S * 0.17, `rgba(${col},${0.08 + 0.32 * on})`);
      d(x, y, S * 0.075, S * 0.075, `rgb(${col.map(v => Math.round(v * (0.6 + 0.4 * on)))})`, '#0004', lw * 0.5);
      if (on > 0.6) d(x - S * 0.02, y - S * 0.02, S * 0.025, S * 0.025, '#ffffffc0');
    }
  } else if (kind === 'sack') {
    c.strokeStyle = '#7a4416'; c.lineWidth = S * 0.08; // rope up to the front rim
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(S * 0.1, s * S * ar * 0.15); c.quadraticCurveTo(S * 0.5, s * S * ar * 0.34, S * 0.84, s * S * ar * 0.28); c.stroke(); }
    d(-S * 0.26, S * ar * 0.07, S * 0.62, S * ar * 0.66, '#00000030');
    for (const [x, y, a, col, rib] of [[0.26, -0.3, 0.3, '#3f9be0', '#fff'], [0.28, 0.28, -0.4, '#3fa64c', '#ffd84a']]) { // presents poking out of the top
      c.save(); c.translate(x * S, y * S * ar); c.rotate(a); c.fillStyle = col; c.strokeStyle = '#0005'; c.lineWidth = lw * 0.7;
      c.beginPath(); c.rect(-S * 0.17, -S * 0.17, S * 0.34, S * 0.34); c.fill(); c.stroke();
      c.fillStyle = rib; c.fillRect(-S * 0.17, -S * 0.03, S * 0.34, S * 0.06); c.fillRect(-S * 0.03, -S * 0.17, S * 0.06, S * 0.34); c.restore();
    }
    c.lineCap = 'butt'; c.strokeStyle = '#ffffff'; c.lineWidth = S * 0.1; c.beginPath(); c.moveTo(S * 0.1, -S * 0.04); c.lineTo(S * 0.46, -S * 0.04); c.arc(S * 0.46, S * 0.06, S * 0.1, -Math.PI / 2, Math.PI / 2); c.stroke(); // candy cane
    c.strokeStyle = '#e02a3a'; c.setLineDash([S * 0.07, S * 0.07]); c.stroke(); c.setLineDash([]); c.lineCap = 'round';
    d(-S * 0.32, 0, S * 0.6, S * ar * 0.64, '#c8283a', '#7e1422', lw);
    c.strokeStyle = '#a01c2c'; c.lineWidth = lw; // gathers running up to the opening
    for (const y of [-0.42, -0.15, 0.15, 0.42]) { c.beginPath(); c.moveTo(S * 0.12, y * S * ar * 0.7); c.quadraticCurveTo(-S * 0.1, y * S * ar * 0.95, -S * 0.5, y * S * ar); c.stroke(); }
    d(-S * 0.5, -S * ar * 0.25, S * 0.16, S * ar * 0.1, '#ffffff2e');
    for (let i = 0; i <= 6; i++) { const y = (i / 6 - 0.5) * 0.9; d(S * (0.16 - y * y * 0.35), y * S * ar, S * 0.11, S * 0.11, '#fbf8f0', '#d8d2c4', lw * 0.5); } // fluffy rim
  }
  c.restore();
}
// footwear over each foot (world coords): foot at (fx, fy), radius fr, pointing out along `out`
function drawBoot(c, kind, fx, fy, fr, out, lift) {
  const d = discOn(c), lw = Math.max(0.7, fr * 0.14), { pal, tone } = ACCS[kind] || {};
  kind = accStyle(kind);
  c.save(); c.translate(fx, fy); c.rotate(out); c.lineCap = 'round';
  if (drawSeasonal(c, kind, fr)) ; // drawn in seasonal.js
  else if (kind === 'booties') {
    d(fr * 0.1, 0, fr * 1.12, fr * 1.02, pal[0], pal[2], lw);
    c.strokeStyle = pal[1]; c.lineWidth = lw * 0.8; // knit rows
    for (const x of [-0.25, 0.25, 0.7]) { c.beginPath(); c.moveTo(x * fr, -fr * 0.85); c.quadraticCurveTo(x * fr + fr * 0.2, 0, x * fr, fr * 0.85); c.stroke(); }
    c.strokeStyle = '#fff4f8'; c.lineWidth = fr * 0.34; c.beginPath(); c.arc(fr * 0.1, 0, fr * 0.95, Math.PI * 0.72, Math.PI * 1.28); c.stroke(); // fluffy cuff
    d(fr * 1.1, 0, fr * 0.3, fr * 0.3, '#fff', '#e7c9d8', lw * 0.6); // pompom on the toe
  } else if (kind === 'boots') {
    d(fr * 0.15, 0, fr * 1.15, fr * 1.02, pal[0], pal[2], lw);
    d(fr * 0.65, -fr * 0.25, fr * 0.28, fr * 0.15, '#ffffff70');
    c.strokeStyle = pal[1]; c.lineWidth = fr * 0.28; c.beginPath(); c.arc(fr * 0.15, 0, fr * 0.9, Math.PI * 0.7, Math.PI * 1.3); c.stroke(); // rolled top
  } else if (kind === 'sneakers') {
    d(fr * 0.2, 0, fr * 1.25, fr * 0.95, pal[0], pal[2], lw);
    d(fr * 0.95, 0, fr * 0.42, fr * 0.66, '#e8ebf0'); // toe cap
    c.strokeStyle = tone ? '#ffffff' : pal[1]; c.lineWidth = fr * 0.26; c.beginPath(); c.moveTo(-fr * 0.6, fr * 0.55); c.quadraticCurveTo(fr * 0.2, fr * 0.1, fr * 0.8, fr * 0.65); c.stroke(); // stripe
    c.strokeStyle = tone ? pal[2] : '#4a5060'; c.lineWidth = lw * 0.8; // laces
    for (const x of [-0.2, 0.2, 0.55]) { c.beginPath(); c.moveTo(x * fr, -fr * 0.3); c.lineTo(x * fr + fr * 0.15, fr * 0.2); c.stroke(); }
  } else if (kind === 'santaboots') {
    d(fr * 0.2, 0, fr * 1.22, fr * 1.02, '#26262c', '#0c0c10', lw);
    d(fr * 0.85, -fr * 0.3, fr * 0.28, fr * 0.13, '#ffffff60'); // polished toe
    c.fillStyle = '#f4c430'; c.beginPath(); c.roundRect(fr * 0.22, -fr * 0.28, fr * 0.4, fr * 0.56, fr * 0.08); c.fill(); // buckle
    c.fillStyle = '#26262c'; c.fillRect(fr * 0.34, -fr * 0.14, fr * 0.16, fr * 0.28);
    for (let i = 0; i < 6; i++) { const a = Math.PI * (0.66 + 0.68 * i / 5); d(fr * 0.12 + Math.cos(a) * fr * 0.92, Math.sin(a) * fr * 0.92, fr * 0.34, fr * 0.34, '#ffffff', '#dcdce2', lw * 0.4); } // fur cuff
  } else if (kind === 'elfshoes') {
    c.fillStyle = '#2f9a44'; c.strokeStyle = '#1a5e28'; c.lineWidth = lw; // long toe curling round to one side
    c.beginPath(); c.moveTo(-fr * 0.9, -fr * 0.55); c.quadraticCurveTo(fr * 0.3, -fr * 1.3, fr * 1.1, -fr * 0.5); c.quadraticCurveTo(fr * 2.1, fr * 0.1, fr * 1.6, fr * 0.8); c.quadraticCurveTo(fr * 1.5, fr * 0.2, fr * 1.0, fr * 0.55); c.quadraticCurveTo(fr * 0.2, fr * 1.25, -fr * 0.9, fr * 0.55); c.closePath(); c.fill(); c.stroke();
    d(fr * 0.4, -fr * 0.4, fr * 0.3, fr * 0.14, '#ffffff40');
    d(fr * 1.55, fr * 0.8, fr * 0.26, fr * 0.26, '#f4c430', '#b5841a', lw * 0.7); // bell
    c.fillStyle = '#e0303f'; c.strokeStyle = '#8e1624'; c.lineWidth = lw * 0.7; // pointy red collar
    c.beginPath(); c.moveTo(-fr * 0.95, -fr * 0.7);
    for (let i = 0; i < 4; i++) { const y = -0.7 + i * 0.35; c.lineTo(fr * (i % 3 ? 0.1 : -0.05), fr * (y + 0.175)); c.lineTo(-fr * 0.4, fr * (y + 0.35)); }
    c.lineTo(-fr * 0.95, fr * 0.7); c.closePath(); c.fill(); c.stroke();
  }
  if (lift > 0) d(-fr * 0.1, 0, fr * 1.2, fr * 1.0, `rgba(255,255,255,${lift * 0.15})`); // catches the light while lifted
  c.restore();
}
function drawHat(c, kind, S, hs, time = 0) {
  if (ACCS[kind]?.slot !== 'hat') return;
  const { pal, tone } = ACCS[kind]; kind = accStyle(kind);
  const u = S * hs, lw = w => Math.max(0.6, u * w); // u = head size; every measurement below is a fraction of it
  const disc = (x, y, rx, ry, fill, stroke, w = 0.03) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fillStyle = fill; c.fill(); if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw(w); c.stroke(); } };
  c.save(); c.translate(-u * 0.06, 0); c.lineCap = 'round'; c.lineJoin = 'round';
  disc(u * 0.03, u * 0.04, u * 0.3, u * 0.3, '#00000026'); // soft shadow on the head
  if (drawSeasonal(c, kind, u, u, time)) ; // drawn in seasonal.js
  else if (kind === 'top') {
    disc(0, 0, u * 0.3, u * 0.3, pal[0], pal[2]);
    disc(0, 0, u * 0.19, u * 0.19, tone ? '#26262c' : '#c8384a'); // band peeking out round the crown
    disc(0, 0, u * 0.16, u * 0.16, pal[1], pal[2]);
    disc(-u * 0.04, -u * 0.05, u * 0.07, u * 0.04, '#ffffff30');
  } else if (kind === 'party') {
    const r = u * 0.24, cols = tone ? [pal[0], tone === 'white' ? pal[1] : '#ffffff'] : ['#ff6fa8', '#ffd84a', '#5ec8f2', '#8be06a'];
    for (let i = 0; i < 8; i++) { // seen from above a cone is a pinwheel of stripes meeting at the tip
      c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, i / 8 * Math.PI * 2 - 0.02, (i + 1) / 8 * Math.PI * 2 + 0.02); c.closePath(); c.fillStyle = cols[i % cols.length]; c.fill();
    }
    c.beginPath(); c.arc(0, 0, r, 0, 7); c.strokeStyle = pal[2]; c.lineWidth = lw(0.03); c.stroke();
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; disc(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, u * 0.035, u * 0.035, '#fff8'); } // fluffy trim
    disc(0, 0, u * 0.08, u * 0.08, '#fff', '#e0d4ea'); // pompom on the tip
  } else if (kind === 'beanie') {
    const r = u * 0.27;
    disc(0, 0, r, r, pal[0], pal[2]);
    c.strokeStyle = pal[1] + '88'; c.lineWidth = lw(0.025); // knit ribs running up to the top
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3); c.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95); c.stroke(); }
    c.beginPath(); c.arc(0, 0, r * 0.88, 0, 7); c.strokeStyle = tone === 'white' ? pal[1] : '#f4efe2'; c.lineWidth = lw(0.07); c.stroke(); // white cuff
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2 + 0.3; disc(Math.cos(a) * u * 0.07, Math.sin(a) * u * 0.07, u * 0.05, u * 0.05, '#fbf6ea'); } // the bobble
    disc(0, 0, u * 0.08, u * 0.08, '#fff');
  } else if (kind === 'cap') {
    c.beginPath(); c.ellipse(u * 0.2, 0, u * 0.24, u * 0.2, 0, -Math.PI / 2, Math.PI / 2); c.closePath(); // bill out over the snout
    c.fillStyle = pal[1]; c.fill(); c.strokeStyle = pal[2]; c.lineWidth = lw(0.03); c.stroke();
    disc(0, 0, u * 0.25, u * 0.25, pal[0], pal[2]);
    c.strokeStyle = pal[1]; c.lineWidth = lw(0.025);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * u * 0.24, Math.sin(a) * u * 0.24); c.stroke(); } // panel seams
    disc(0, 0, u * 0.04, u * 0.04, tone === 'yellow' ? '#ffffff' : '#ffd84a');
  } else if (kind === 'sun') {
    const R = u * 0.42, ribbon = !tone ? '#ef7aa0' : tone === 'white' ? '#4f8fd0' : '#fff6e8';
    disc(0, 0, R, R * 0.95, pal[0], pal[2]);
    c.strokeStyle = pal[1]; c.lineWidth = lw(0.02); // straw weave
    for (const k of [0.55, 0.72, 0.88]) { c.beginPath(); c.ellipse(0, 0, R * k, R * 0.95 * k, 0, 0, 7); c.stroke(); }
    c.strokeStyle = ribbon; c.lineWidth = lw(0.07); // ribbon tails trailing behind, fluttering
    c.beginPath(); c.moveTo(-R * 0.3, u * 0.03); c.quadraticCurveTo(-R * 0.75, u * 0.2, -R * 1.05, u * 0.12 + Math.sin(time * 3) * u * 0.04); c.stroke();
    c.beginPath(); c.moveTo(-R * 0.3, -u * 0.03); c.quadraticCurveTo(-R * 0.7, -u * 0.08, -R * 0.95, -u * 0.02 + Math.sin(time * 3 + 1) * u * 0.04); c.stroke();
    disc(0, 0, u * 0.2, u * 0.2, ribbon);
    disc(0, 0, u * 0.17, u * 0.17, tone ? pal[0] : '#f2d690', tone ? pal[1] : '#c99e52');
    disc(-u * 0.14, u * 0.12, u * 0.06, u * 0.06, '#ffd84a', '#e8b030'); // little daisy on the band
  } else if (kind === 'wizard') {
    const R = u * 0.36;
    disc(0, 0, R, R, '#4b3a9a', '#2c2068');
    const tip = { x: -u * 0.12, y: u * 0.06 }; // the floppy point leans back
    for (let i = 0; i < 10; i++) {
      c.beginPath(); c.moveTo(tip.x, tip.y); c.arc(0, 0, R * 0.62, i / 10 * Math.PI * 2, (i + 1) / 10 * Math.PI * 2 + 0.02); c.closePath();
      c.fillStyle = i % 2 ? '#6a55c8' : '#5c48b4'; c.fill();
    }
    c.fillStyle = '#ffe36a';
    for (const [x, y, s] of [[0.24, -0.14, 0.05], [-0.2, -0.24, 0.04], [0.06, 0.28, 0.045], [-0.3, 0.1, 0.035], [0.12, -0.02, 0.035]]) {
      const tw = 0.7 + 0.3 * Math.sin(time * 4 + x * 20); // twinkling stars
      c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, rr = (i % 2 ? 0.4 : 1) * s * u * tw; c.lineTo(x * u + Math.cos(a) * rr, y * u + Math.sin(a) * rr); } c.closePath(); c.fill();
    }
    disc(tip.x, tip.y, u * 0.04, u * 0.04, '#ffe36a');
  } else if (kind === 'crown') {
    const r = u * 0.22, n = 5;
    c.beginPath(); // points all round, like a star with a hole in the middle
    for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, rr = i % 2 ? r : r * 1.35; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    c.closePath(); c.fillStyle = '#f2c230'; c.fill(); c.strokeStyle = '#b5841a'; c.lineWidth = lw(0.03); c.stroke();
    disc(0, 0, r * 0.72, r * 0.72, '#8a1f3a', '#b5841a'); // velvet cap inside
    disc(-r * 0.2, -r * 0.2, r * 0.25, r * 0.15, '#ffffff22');
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; disc(Math.cos(a) * r * 1.3, Math.sin(a) * r * 1.3, u * 0.035, u * 0.035, '#fff6d8'); }
    const gems = ['#e8384a', '#3fa0f0', '#4cd07a'];
    for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; disc(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86, u * 0.04, u * 0.04, gems[i % 3]); }
    const sh = (time * 0.6) % 3; if (sh < 1) disc(Math.cos(sh * 6.28) * r * 1.3, Math.sin(sh * 6.28) * r * 1.3, u * 0.05, u * 0.05, '#fffbe6'); // twinkle running round the points
  } else if (kind === 'santahat') {
    const px = -u * 0.5, py = u * 0.2 + Math.sin(time * 2.4) * u * 0.04; // the floppy end hangs back to one side
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; disc(Math.cos(a) * u * 0.26, Math.sin(a) * u * 0.26, u * 0.085, u * 0.085, '#fbfaf6', '#d8d6d0', 0.02); } // fur trim
    disc(0, 0, u * 0.26, u * 0.26, '#fbfaf6');
    c.fillStyle = '#d8283a'; c.strokeStyle = '#8e1624'; c.lineWidth = lw(0.03);
    c.beginPath(); c.moveTo(u * 0.1, -u * 0.19); c.quadraticCurveTo(-u * 0.22, -u * 0.24, px, py - u * 0.05); c.lineTo(px, py + u * 0.05); c.quadraticCurveTo(-u * 0.16, u * 0.26, u * 0.1, u * 0.19); c.arc(0, 0, u * 0.215, 1.1, -1.1, true); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#a81c2c'; c.lineWidth = lw(0.025); // folds
    c.beginPath(); c.moveTo(u * 0.06, -u * 0.06); c.quadraticCurveTo(-u * 0.16, -u * 0.08, -u * 0.36, py - u * 0.06); c.moveTo(u * 0.02, u * 0.1); c.quadraticCurveTo(-u * 0.12, u * 0.14, -u * 0.3, py); c.stroke();
    disc(u * 0.07, -u * 0.08, u * 0.06, u * 0.035, '#ffffff30');
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; disc(px + Math.cos(a) * u * 0.05, py + Math.sin(a) * u * 0.05, u * 0.05, u * 0.05, '#fff', '#d8d6d0', 0.015); } // pompom
    disc(px, py, u * 0.075, u * 0.075, '#fff');
  } else if (kind === 'elfhat') {
    const px = -u * 0.5, py = -u * 0.16 + Math.sin(time * 2.4) * u * 0.04;
    c.beginPath(); // zigzag red collar
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, r = (i % 2 ? 0.27 : 0.36) * u; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    c.closePath(); c.fillStyle = '#e0303f'; c.fill(); c.strokeStyle = '#8e1624'; c.lineWidth = lw(0.025); c.stroke();
    c.fillStyle = '#2f9a44'; c.strokeStyle = '#1a5e28'; c.lineWidth = lw(0.03);
    c.beginPath(); c.moveTo(u * 0.1, u * 0.21); c.quadraticCurveTo(-u * 0.24, u * 0.24, px, py + u * 0.03); c.lineTo(px, py - u * 0.03); c.quadraticCurveTo(-u * 0.16, -u * 0.27, u * 0.1, -u * 0.21); c.arc(0, 0, u * 0.235, -1.1, 1.1); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#8be06a'; c.lineWidth = lw(0.045); // stripes
    c.beginPath(); c.moveTo(-u * 0.04, -u * 0.18); c.quadraticCurveTo(u * 0.04, 0, -u * 0.04, u * 0.17); c.moveTo(-u * 0.22, -u * 0.17); c.quadraticCurveTo(-u * 0.15, -u * 0.03, -u * 0.21, u * 0.09); c.stroke();
    disc(px, py, u * 0.07, u * 0.07, '#f4c430', '#b5841a', 0.025); // bell
    disc(px - u * 0.02, py - u * 0.02, u * 0.02, u * 0.02, '#fff9');
  } else if (kind === 'antlers') {
    c.strokeStyle = '#c8384a'; c.lineWidth = lw(0.08); c.beginPath(); c.moveTo(0, -u * 0.25); c.quadraticCurveTo(u * 0.06, 0, 0, u * 0.25); c.stroke(); // headband
    const ant = new Path2D();
    for (const s of [-1, 1]) for (const [x1, y1, x2, y2, x3, y3] of [
      [0.02, 0.14, -0.02, 0.42, -0.26, 0.74], // beam, sweeping out and back
      [-0.01, 0.32, 0.12, 0.38, 0.17, 0.52], [-0.06, 0.46, 0.02, 0.56, 0.02, 0.7], [-0.14, 0.58, -0.3, 0.56, -0.38, 0.6], // tines
    ]) { ant.moveTo(x1 * u, s * y1 * u); ant.quadraticCurveTo(x2 * u, s * y2 * u, x3 * u, s * y3 * u); }
    c.strokeStyle = '#5a3416'; c.lineWidth = lw(0.125); c.stroke(ant);
    c.strokeStyle = '#a8713c'; c.lineWidth = lw(0.075); c.stroke(ant);
    for (const s of [-1, 1]) { disc(u * 0.02, s * u * 0.15, u * 0.08, u * 0.08, '#8a5a2c', '#5a3416'); disc(u * 0.03, s * u * 0.14, u * 0.03, u * 0.03, '#f4c430'); }
  } else if (kind === 'flowers') {
    const r = u * 0.24;
    c.beginPath(); c.arc(0, 0, r, 0, 7); c.strokeStyle = '#5f9e3a'; c.lineWidth = lw(0.05); c.stroke(); // vine
    const cols = ['#ff8fb8', '#ffffff', '#ffd84a', '#c79bff', '#ff8fb8', '#8fd4ff', '#ffffff', '#ffb36b'];
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2, x = Math.cos(a) * r, y = Math.sin(a) * r;
      disc(Math.cos(a + 0.4) * r, Math.sin(a + 0.4) * r, u * 0.05, u * 0.025, '#6fb84a'); // leaf
      for (let p = 0; p < 5; p++) { const b = p / 5 * Math.PI * 2 + a; disc(x + Math.cos(b) * u * 0.045, y + Math.sin(b) * u * 0.045, u * 0.04, u * 0.04, cols[i]); }
      disc(x, y, u * 0.03, u * 0.03, '#f4b400');
    }
  }
  c.restore();
}
function drawShell(c, L, g, S, mud) { // at the origin, facing right
  const ar = L.aspect, k = ar / 0.84;
  const sg = c.createRadialGradient(-S * 0.2, -S * 0.25, S * 0.1, 0, 0, S * 1.1);
  sg.addColorStop(0, L.shellHi); sg.addColorStop(0.7, L.shellMid); sg.addColorStop(1, L.shellLo);
  if ((T.morph || {}).spikes) { // triangle spikes poking out all round the rim (gaps for head and tail)
    const n = 18, len = Math.max(S * 0.3, 6), half = Math.PI / n * 0.7; // a minimum length so hatchlings' spikes still show
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) / n * Math.PI * 2;
      if (Math.abs(angDiff(a, 0)) < 0.5 || Math.abs(angDiff(a, Math.PI)) < 0.4) continue;
      const pt = (ang, k) => [Math.cos(ang) * (S * k), Math.sin(ang) * (S * ar * k)];
      const [bx1, by1] = pt(a - half, 0.92), [bx2, by2] = pt(a + half, 0.92), [tx, ty] = pt(a, 1 + len / S);
      c.fillStyle = L.rim; c.beginPath(); c.moveTo(bx1, by1); c.lineTo(tx, ty); c.lineTo(bx2, by2); c.closePath(); c.fill();
      const [mx, my] = pt(a - half * 0.25, 0.95); // lighter face on one side so each spike looks 3D
      c.fillStyle = L.spine; c.beginPath(); c.moveTo(bx1, by1); c.lineTo(tx, ty); c.lineTo(mx, my); c.closePath(); c.fill();
    }
  }
  c.fillStyle = L.rim; c.beginPath(); c.ellipse(0, 0, S + 2.5, S * ar + 2.5, 0, 0, 7); c.fill();
  c.fillStyle = sg; c.beginPath(); c.ellipse(0, 0, S, S * ar, 0, 0, 7); c.fill();
  c.strokeStyle = L.rim; c.lineWidth = Math.max(1, S * 0.04);
  const marg = Math.round(lerp(16, 24, g));
  for (let i = 0; i < marg; i++) {
    const a = i / marg * Math.PI * 2;
    c.beginPath(); c.moveTo(Math.cos(a) * S * 0.82, Math.sin(a) * S * ar * 0.81); c.lineTo(Math.cos(a) * S, Math.sin(a) * S * ar); c.stroke();
  }
  c.beginPath(); c.ellipse(0, 0, S * 0.82, S * ar * 0.81, 0, 0, 7); c.stroke();
  c.lineWidth = Math.max(1, S * 0.055);
  const scutes = [];
  for (const y of [-1, 1]) for (const x of [-0.42, 0, 0.42]) scutes.push([x * S, y * S * 0.4 * k, S * 0.24, L.scute]);
  for (const x of [-0.5, 0, 0.5]) scutes.push([x * S, 0, S * 0.22, L.spine]);
  for (const [x, y, r, col] of scutes) { hex(c, x, y, r, Math.PI / 6); c.fillStyle = col; c.fill(); c.stroke(); }
  const Mo = T.morph || {};
  if (Mo.pattern === 'spots') { // little yellow spots on every scute
    c.fillStyle = Mo.color === 'albino' ? 'rgba(230,170,140,0.9)' : LIGHT_SHELL.has(Mo.color) ? 'rgba(90,52,20,0.75)' : 'rgba(250,214,92,0.9)';
    for (const [x, y, r] of scutes) for (let i = 0; i < 3; i++) { const a = i * 2.1 + x * 0.1; c.beginPath(); c.arc(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45, Math.max(0.8, r * 0.15), 0, 7); c.fill(); }
  }
  if (Mo.pattern === 'stripes') { // bold stripes radiating across the shell
    c.save(); c.beginPath(); c.ellipse(0, 0, S, S * ar, 0, 0, 7); c.clip();
    c.strokeStyle = LIGHT_SHELL.has(Mo.color) ? 'rgba(90,52,20,0.6)' : 'rgba(240,200,70,0.75)'; c.lineWidth = Math.max(1, S * 0.07); c.lineCap = 'round';
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; c.beginPath(); c.moveTo(Math.cos(a) * S * 0.25, Math.sin(a) * S * ar * 0.25); c.lineTo(Math.cos(a) * S, Math.sin(a) * S * ar); c.stroke(); }
    c.restore();
  }
  // juvenile rays: bright lines radiating from each scute's center
  if (L.rays > 0.02) {
    c.strokeStyle = `rgba(245,214,96,${Math.min(1, L.rays)})`; c.lineWidth = Math.max(1, S * 0.035); c.lineCap = 'round';
    for (const [x, y, r] of scutes) {
      c.fillStyle = `rgba(245,214,96,${Math.min(1, L.rays)})`; c.beginPath(); c.arc(x, y, r * 0.18, 0, 7); c.fill();
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6; c.beginPath(); c.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25); c.lineTo(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75); c.stroke(); }
    }
  }
  // growth rings: one more per stage
  if (L.rings) {
    c.strokeStyle = 'rgba(30,20,8,0.35)'; c.lineWidth = Math.max(0.8, S * 0.022);
    for (const [x, y, r] of scutes) for (let i = 1; i <= L.rings; i++) { hex(c, x, y, r * (1 - i * 0.17), Math.PI / 6); c.stroke(); }
  }
  // adult wear: moss and a scratch
  if (L.moss > 0) {
    c.fillStyle = `rgba(92,128,52,${L.moss * 0.55})`;
    for (const [x, y, r] of [[-0.55, 0.45, 0.2], [-0.7, 0.2, 0.13], [0.35, -0.55, 0.14], [-0.4, -0.6, 0.1]]) { c.beginPath(); c.ellipse(x * S, y * S * k, r * S, r * S * 0.75, x, 0, 7); c.fill(); }
    c.strokeStyle = `rgba(230,215,180,${L.moss * 0.5})`; c.lineWidth = Math.max(1, S * 0.025);
    c.beginPath(); c.moveTo(S * 0.15, S * 0.25 * k); c.lineTo(S * 0.5, S * 0.42 * k); c.moveTo(S * 0.2, S * 0.36 * k); c.lineTo(S * 0.42, S * 0.47 * k); c.stroke();
  }
  // dome shine (glossier on babies)
  c.fillStyle = `rgba(255,255,255,${lerp(0.3, 0.12, g)})`; c.beginPath(); c.ellipse(-S * 0.15, -S * 0.3 * k, S * 0.45, S * 0.18, -0.2, 0, 7); c.fill();
  if (mud > 0) { // mud splotches
    c.save(); c.globalAlpha *= Math.min(1, mud * 1.3) * 0.85; c.fillStyle = '#5b3d22';
    for (const [x, y, r] of [[-0.4, 0.3, 0.32], [0.3, -0.35, 0.26], [0.1, 0.45, 0.2], [-0.55, -0.25, 0.18], [0.55, 0.15, 0.2]]) { c.beginPath(); c.ellipse(x * S, y * S * k, r * S, r * S * 0.75, x * 3, 0, 7); c.fill(); }
    c.restore();
  }
  // hatchling: a bit of eggshell still stuck on its back
  if (L.egg > 0) {
    c.globalAlpha = L.egg;
    c.fillStyle = '#f7f1e2'; c.strokeStyle = '#cfc4aa'; c.lineWidth = 1;
    c.beginPath();
    const pts = [[-0.95, 0.15], [-0.85, -0.35], [-0.7, -0.1], [-0.6, -0.42], [-0.45, -0.12], [-0.35, -0.3], [-0.3, 0.05], [-0.5, 0.45], [-0.8, 0.5]];
    pts.forEach(([x, y], i) => i ? c.lineTo(x * S, y * S) : c.moveTo(x * S, y * S));
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#d9cdb0'; c.beginPath(); c.arc(-0.65 * S, 0.2 * S, 1, 0, 7); c.arc(-0.5 * S, 0.05 * S, 0.8, 0, 7); c.fill();
    c.globalAlpha = 1;
  }
}
function drawTurtle(time, c = ctx) {
  const g = G(), L = look(g), wide = 1 + 0.25 * T.chub, M = T.morph || {};
  const shiver = st.warm < MOOD.cold && !T.rest ? Math.sin(time * 55) * Math.max(0.6, S * 0.03) : 0; // cold: little shivers
  c.save(); c.translate(shiver, 0);
  if (T === sel && picked && !T.lifted) { // selection ring
    c.strokeStyle = '#ffffffb0'; c.lineWidth = 2.5; c.setLineDash([6, 5]); c.lineDashOffset = -time * 12;
    c.beginPath(); c.ellipse(T.x, T.y, S * 1.55, S * 1.45, T.a, 0, 7); c.stroke(); c.setLineDash([]);
  }
  // shadow
  const pose = T.lifted ? liftPose(T.lifted) : T.trick ? trickPose(T) : NO_POSE;
  c.fillStyle = '#00000030';
  c.beginPath(); c.ellipse(T.x + pose.x + S * (0.15 + 0.4 * pose.z), T.y + S * (0.2 + 0.5 * pose.z), S * 1.15 * (1 - 0.2 * pose.z), S * wide * (1 - 0.2 * pose.z), T.a + pose.a, 0, 7); c.fill();
  if (pose !== NO_POSE) { // doing a trick: the whole drawing turns, slides and lifts
    const k = 1 + 0.3 * pose.z;
    c.translate(T.x + pose.x, T.y + pose.y - S * 0.5 * pose.z); c.rotate(pose.a); c.scale(k, k); c.translate(-T.x, -T.y);
  }

  const { skin, skinDark, skinLight } = L;
  // legs (clamped to max reach from hip so fast movement doesn't over-stretch)
  const maxLegReach = S * 0.95;
  const wiggling = T.trick?.k === 'dance' && pose !== NO_POSE, pc = Math.cos(pose.a), ps = Math.sin(pose.a);
  const unpose = f => { const x = f.x - T.x - pose.x, y = f.y - T.y - pose.y; return { x: T.x + x * pc + y * ps, y: T.y - x * ps + y * pc }; }; // a spot on the ground, in the swung drawing
  T.feet.forEach((f, i) => {
    const Lg = LEGS[i], in1 = 1 - 0.45 * pose.tuck, hip = toWorld(Lg.hx * in1, Lg.hy * wide * in1);
    const lift = f.t < 1 ? Math.sin(Math.PI * f.t) : 0;
    const reach = maxLegReach * (1 + lift * 0.15) * (1 - 0.95 * pose.tuck) * (wiggling ? 1.25 : 1);
    const at = wiggling ? unpose(f) : f; // wiggling: the feet stay planted while the body swings over them
    const dx = at.x - hip.x, dy = at.y - hip.y, dist = Math.hypot(dx, dy);
    const fx = dist > reach && dist > 0 ? hip.x + (dx / dist) * reach : at.x;
    const fy = dist > reach && dist > 0 ? hip.y + (dy / dist) * reach : at.y;
    const w = S * 0.36 * (1 + lift * 0.15);
    c.lineCap = 'round';
    c.strokeStyle = skinDark; c.lineWidth = w + 3;
    c.beginPath(); c.moveTo(hip.x, hip.y); c.lineTo(fx, fy); c.stroke();
    c.strokeStyle = lift > 0 ? skinLight : skin; c.lineWidth = w;
    c.beginPath(); c.moveTo(hip.x, hip.y); c.lineTo(fx, fy); c.stroke();
    const fr = S * 0.22 * (1 + lift * 0.2);
    c.fillStyle = skinDark; c.beginPath(); c.arc(fx, fy, fr + 1.5, 0, 7); c.fill();
    c.fillStyle = lift > 0 ? skinLight : skin; c.beginPath(); c.arc(fx, fy, fr, 0, 7); c.fill();
    // adult scale spots on the feet
    if (g > 0.5) { c.fillStyle = skinDark; c.globalAlpha = (g - 0.5) * 1.4; c.beginPath(); c.arc(fx - fr * 0.3, fy - fr * 0.2, fr * 0.22, 0, 7); c.arc(fx + fr * 0.3, fy + fr * 0.25, fr * 0.18, 0, 7); c.fill(); c.globalAlpha = 1; }
    const out = Math.atan2(fy - hip.y, fx - hip.x), boot = accOn(T, 'feet');
    if (boot) return drawBoot(c, boot, fx, fy, fr, out, lift); // footwear hides the claws
    c.fillStyle = '#ece4cc';
    const cr = Math.max(1, S * 0.06 * L.claw);
    c.beginPath();
    for (let k = -1; k <= 1; k++) { const a = out + k * 0.5; c.ellipse(fx + Math.cos(a) * (fr + cr * 0.6), fy + Math.sin(a) * (fr + cr * 0.6), cr * 1.3, cr * 0.7, a, 0, 7); c.closePath(); }
    c.fill();
  });

  // tail
  const sway = T.trick?.k === 'dance' ? wiggle(T) * 1.6 : Math.sin(T.tailT) * 0.25; // the tail wags along
  const tb = toWorld(-0.85, 0), tt = toWorld(lerp(-L.tail, -0.6, pose.tuck), sway), tl = toWorld(-0.85, -0.14), tr = toWorld(-0.85, 0.14);
  c.fillStyle = skin; c.strokeStyle = skinDark; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(tl.x, tl.y); c.quadraticCurveTo(tb.x, tb.y, tt.x, tt.y); c.lineTo(tr.x, tr.y); c.closePath(); c.fill(); c.stroke();

  // neck + head (head lags behind the body like a spring, clamped to max neck reach)
  const neckAt = 0.75 - 0.6 * pose.tuck, base = toWorld(neckAt, 0);
  const reach = (0.5 + 0.5 * T.headExt) * S * lerp(1.15, 1, g) * (1 - 0.95 * pose.tuck);
  let tgt = toWorld(neckAt + reach / S, 0);
  if (T.lookAt) {
    const a = Math.atan2(T.lookAt.y - base.y, T.lookAt.x - base.x);
    const rel = clamp(angDiff(T.a, a), -0.9, 0.9);
    tgt = { x: base.x + Math.cos(T.a + rel) * reach, y: base.y + Math.sin(T.a + rel) * reach };
  } else if (T.v < 5 && !T.eat && T.petT <= 0) {
    const rel = Math.sin(time * 0.7) * 0.5 * Math.sin(time * 0.23);
    tgt = { x: base.x + Math.cos(T.a + rel) * reach, y: base.y + Math.sin(T.a + rel) * reach };
  }
  T.head.x = lerp(T.head.x, tgt.x, 0.2); T.head.y = lerp(T.head.y, tgt.y, 0.2);
  const maxHeadReach = reach * 1.15;
  const hdx = T.head.x - base.x, hdy = T.head.y - base.y, hdist = Math.hypot(hdx, hdy);
  const hx = hdist > maxHeadReach && hdist > 0 ? base.x + (hdx / hdist) * maxHeadReach : T.head.x;
  const hy = hdist > maxHeadReach && hdist > 0 ? base.y + (hdy / hdist) * maxHeadReach : T.head.y;
  T.headA = Math.atan2(hy - base.y, hx - base.x);
  const nw = S * 0.42 * L.neck;
  c.lineCap = 'round';
  c.strokeStyle = skinDark; c.lineWidth = nw + 3;
  c.beginPath(); c.moveTo(base.x, base.y); c.lineTo(hx, hy); c.stroke();
  c.strokeStyle = skin; c.lineWidth = nw;
  c.beginPath(); c.moveTo(base.x, base.y); c.lineTo(hx, hy); c.stroke();
  if (L.stripes > 0) { // yellow neck stripes on older turtles
    const nx = -Math.sin(T.headA) * nw * 0.22, ny = Math.cos(T.headA) * nw * 0.22;
    c.strokeStyle = `rgba(236,206,92,${L.stripes * 0.85})`; c.lineWidth = Math.max(1, S * 0.04);
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(base.x + nx * s, base.y + ny * s); c.lineTo(hx + nx * s, hy + ny * s); c.stroke(); }
  }
  { const nk = accOn(T, 'neck'); if (nk) drawNeckAcc(c, nk, base, hx, hy, T.headA, nw, time); }
  const hs = L.head, hatAt = { x: hx, y: hy, a: T.headA }; // the hat goes on after the shell, so it's never tucked under it
  c.save(); c.translate(hx, hy); c.rotate(T.headA);
  c.fillStyle = skin; c.strokeStyle = skinDark; c.lineWidth = 1.5;
  c.beginPath(); c.ellipse(S * 0.08 * hs, 0, S * 0.36 * hs, S * 0.28 * hs, 0, 0, 7); c.fill(); c.stroke();
  c.fillStyle = skinLight; c.beginPath(); c.ellipse(S * 0.05 * hs, -S * 0.06 * hs, S * 0.18 * hs, S * 0.1 * hs, 0, 0, 7); c.fill();
  if (L.stripes > 0) {
    c.strokeStyle = `rgba(236,206,92,${L.stripes * 0.9})`; c.lineWidth = Math.max(1, S * 0.045); c.lineCap = 'round';
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(S * 0.05 * hs, s * S * 0.13 * hs); c.quadraticCurveTo(-S * 0.1 * hs, s * S * 0.2 * hs, -S * 0.26 * hs, s * S * 0.12 * hs); c.stroke(); }
    c.beginPath(); c.moveTo(S * 0.3 * hs, 0); c.lineTo(-S * 0.2 * hs, 0); c.stroke();
  }
  const open = T.eat ? Math.max(0, Math.sin(T.eat.t * 14)) : T.yawn > 0 ? Math.sin(Math.PI * T.yawn / 1.4) * 1.6 : 0;
  if (open > 0.1) { c.fillStyle = '#5a2a2a'; c.beginPath(); c.ellipse(S * 0.4 * hs, 0, S * 0.08 * hs * open + 1, S * 0.12 * hs, 0, 0, 7); c.fill(); }
  c.fillStyle = skinDark; c.beginPath(); c.arc(S * 0.4 * hs, -S * 0.05 * hs, 1.2, 0, 7); c.arc(S * 0.4 * hs, S * 0.05 * hs, 1.2, 0, 7); c.fill();
  const happyEyes = T.petT > 0 && T.petT < 0.5 && !(T.oops > 0 || T.huff > 0);
  const er = S * 0.123 * L.eye;
  for (const sgn of [-1, 1]) {
    const ex = S * 0.14 * hs, ey = sgn * S * 0.21 * hs;
    if (T.blink > 0 || happyEyes || T.petT > 0.5 || (T.rest && T.rest.kind !== 'mirror' && T.rest.kind !== 'roll')) {
      c.strokeStyle = '#1b1b1b'; c.lineWidth = Math.max(1.2, er * 0.45);
      c.beginPath(); c.arc(ex, ey, er * 0.85, happyEyes ? Math.PI : 0, happyEyes ? 0 : Math.PI, !happyEyes); c.stroke();
    } else {
      if (g > 0.6) { c.fillStyle = '#c9a23a'; c.beginPath(); c.arc(ex, ey, er * 1.15, 0, 7); c.fill(); } // golden iris ring on adults
      c.fillStyle = L.eyeCol; c.beginPath(); c.arc(ex, ey, er, 0, 7); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(ex + er * 0.3, ey - er * 0.3, er * 0.36, 0, 7); c.fill();
      if (g < 0.3) { c.beginPath(); c.arc(ex - er * 0.35, ey + er * 0.3, er * 0.16, 0, 7); c.fill(); } // extra baby sparkle
    }
  }
  c.restore();

  // shell
  const ar = L.aspect;
  c.save(); c.translate(T.x, T.y); c.rotate(T.a); c.scale(1, wide);
  const mud = Math.ceil(clamp(T.mud || 0, 0, 1) * 10) / 10;
  if (c !== mainCtx) drawShell(c, L, g, S, mud);
  else { // the shell is most of the work, so it's a cached bitmap; climbing just scales it
    const bs = T.S, m = Math.max(bs * 1.3, bs + 8) + 3, n = S / bs;
    if (n !== 1) c.scale(n, n);
    sprite(`shell|${looks.get(T).key}|${M.pattern || ''}|${M.spikes ? 1 : 0}|${mud}|${bs.toFixed(1)}`, 0, 0, m, m, m, m, () => drawShell(ctx, L, g, bs, mud));
    if (n !== 1) c.scale(1 / n, 1 / n);
  }
  if (M.color === 'gold') { // a shine that sweeps across the shell
    c.save(); c.beginPath(); c.ellipse(0, 0, S, S * ar, 0, 0, 7); c.clip();
    const sx = ((time * 0.5) % 2.4 - 1.2) * S;
    const sg2 = c.createLinearGradient(sx - S * 0.3, 0, sx + S * 0.3, 0);
    sg2.addColorStop(0, 'rgba(255,255,230,0)'); sg2.addColorStop(0.5, 'rgba(255,255,230,0.55)'); sg2.addColorStop(1, 'rgba(255,255,230,0)');
    c.fillStyle = sg2; c.fillRect(-S, -S, S * 2, S * 2); c.restore();
  }
  { const bk = accOn(T, 'back'); if (bk) drawBackAcc(c, bk, S, ar, time, T.v > 5); }
  c.restore();
  if (T.acc && pose.tuck < 0.6) { c.save(); c.translate(hatAt.x, hatAt.y); c.rotate(hatAt.a); drawHeadAccs(c, T, S, hs, time); c.restore(); }

  c.restore(); // shiver
  // name tag when there's more than one turtle
  if (turtles.length > 1 && T === sel && picked && !T.mis) {
    const ty = T.y + S * 1.45 + 10, lab = textSprite(T.name, 'bold 12px system-ui', '#2c4020'), tw = lab.w + 12;
    c.fillStyle = '#fffe'; c.beginPath(); c.roundRect(T.x - tw / 2, ty - 9, tw, 18, 9); c.fill();
    drawText(c, lab, T.x, ty + 0.5);
  }
  // need bubble
  const crave = st.hunger < 85 && craving(T);
  const antics = T.mis ? (T.mis.phase === 'smug' ? '😏' : '😈') : T.oops > 0 ? '😳' : T.cross > 0 ? '😠' : null;
  const need = antics ? antics : st.health < SICK ? '🤒' : st.hunger < 30 ? '🥬' : st.thirst < 30 ? '💧' : nearPoops(T) >= 3 ? '🧹' : st.warm < MOOD.cold ? '🥶' : st.energy < MOOD.tired ? '💤'
    : st.social < MOOD.lonely ? '🤗' : crave ? (crave === 'berry' ? '🍓' : '🥗') : st.happy < 25 ? '🎾' : T.mud > 0 && T.mud < 0.75 ? '🛁' : null;
  if (need && !T.wild && !T.eat && T.drinkT <= 0 && T.rest?.kind !== 'sleep' && !T.trick) {
    const bx = T.x + S * 0.9 + 6, by = T.y - S * 1.5 - 8 + Math.sin(time * 3) * 3;
    c.fillStyle = T.mis ? '#ffd9d2' : '#fffe'; c.beginPath(); c.arc(bx, by, antics ? 22 : 17, 0, 7); c.fill();
    c.beginPath(); c.arc(bx - 12, by + 16, 4, 0, 7); c.fill();
    c.beginPath(); c.arc(bx - 18, by + 23, 2.5, 0, 7); c.fill();
    drawEmoji(c, need, bx, by + 1, antics ? 28 : 18);
  }
}
function drawTurtlePreview(turtle, canvasOrCtx, opts = {}) {
  const c = canvasOrCtx.getContext ? canvasOrCtx.getContext('2d') : canvasOrCtx;
  const w = opts.width ?? canvasOrCtx.width ?? 64;
  const h = opts.height ?? canvasOrCtx.height ?? 64;
  const time = opts.time ?? 0;

  // look() and G() read the module's current turtle (T), so point it at this one and put it back after
  const prevT = T;
  T = turtle;

  const g = typeof G === 'function' ? G() : (turtle.g ?? turtle.growth ?? 0.5);
  const L = typeof look === 'function' ? look(g) : (turtle.look ?? {});
  const wide = 1 + 0.25 * (turtle.chub ?? 0);
  const ar = L.aspect ?? 0.84;
  const k = ar / 0.84;
  const hs = L.head ?? 1;
  const headReachNorm = (0.5 + 0.5 * (turtle.headExt ?? 0.6)) * (typeof lerp === 'function' ? lerp(1.05, 0.9, g) : 0.95);
  const tailReachNorm = Math.max(L.tail ?? 1.25, 1.0);
  const spikePad = (turtle.morph || {}).spikes ? 0.32 : 0.12;

  // Forward tip (head + snout + claw) vs rear tip (tail), plus lateral legs/shell/spikes
  const frontExtent = 0.72 + headReachNorm + 0.44 * hs + spikePad;
  const backExtent = tailReachNorm + spikePad;
  const sideExtent = Math.max(1.15 * wide + spikePad, wide * (ar + 0.25) + spikePad);

  const alongSpan = frontExtent + backExtent;
  const acrossSpan = sideExtent * 2;
  const maxDim = Math.max(alongSpan, acrossSpan);

  // Leave ~14% padding around the full rotated silhouette
  const S = opts.scale ?? (Math.min(w, h) * 0.86) / maxDim;

  const angle = opts.angle ?? -0.25; // slight upward/right menu pose
  // Shift center opposite the longer forward reach so the bounding box stays centered
  const localCenterOffset = (frontExtent - backExtent) * 0.5;
  const cx = w * 0.5 - Math.cos(angle) * localCenterOffset * S;
  const cy = h * 0.5 - Math.sin(angle) * localCenterOffset * S;

  const localToWorld = (lx, ly) => {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    return {
      x: cx + (lx * cos - ly * sin) * S,
      y: cy + (lx * sin + ly * cos) * S
    };
  };

  c.save();
  c.clearRect(0, 0, w, h);

  const { skin = '#6d9b58', skinDark = '#3f5f32', skinLight = '#94be7c' } = L;

  // Subtle icon shadow
  c.fillStyle = '#00000028';
  c.beginPath();
  c.ellipse(cx + S * 0.1, cy + S * 0.14, S * 1.0, S * 0.88 * wide, angle, 0, Math.PI * 2);
  c.fill();

  // Legs (tucked slightly closer to keep full claw silhouette inside thumb)
  const defaultLegs = [
    { hx: 0.48, hy: -0.58, fx: 0.82, fy: -0.84 },
    { hx: 0.48, hy: 0.58, fx: 0.82, fy: 0.84 },
    { hx: -0.48, hy: -0.58, fx: -0.82, fy: -0.84 },
    { hx: -0.48, hy: 0.58, fx: -0.82, fy: 0.84 }
  ];
  const legDefs = typeof LEGS !== 'undefined' && Array.isArray(LEGS) && LEGS.length === 4 ? LEGS : defaultLegs;

  legDefs.forEach((Lg, i) => {
    const hip = localToWorld(Lg.hx, Lg.hy * wide);
    const footTarget = turtle.feet?.[i] && turtle.S
      ? localToWorld(
          typeof clamp === 'function' ? clamp((turtle.feet[i].x - turtle.x) / turtle.S, -0.95, 0.95) : Lg.fx,
          typeof clamp === 'function' ? clamp((turtle.feet[i].y - turtle.y) / turtle.S, -0.95, 0.95) : Lg.fy
        )
      : localToWorld(Lg.fx ?? Lg.hx * 1.45, Lg.fy ?? Lg.hy * 1.35 * wide);

    const wLeg = S * 0.34;
    c.lineCap = 'round';
    c.strokeStyle = skinDark;
    c.lineWidth = wLeg + 2.5;
    c.beginPath(); c.moveTo(hip.x, hip.y); c.lineTo(footTarget.x, footTarget.y); c.stroke();

    c.strokeStyle = skin;
    c.lineWidth = wLeg;
    c.beginPath(); c.moveTo(hip.x, hip.y); c.lineTo(footTarget.x, footTarget.y); c.stroke();

    const fr = S * 0.2;
    c.fillStyle = skinDark;
    c.beginPath(); c.arc(footTarget.x, footTarget.y, fr + 1.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = skin;
    c.beginPath(); c.arc(footTarget.x, footTarget.y, fr, 0, Math.PI * 2); c.fill();

    const out = Math.atan2(footTarget.y - hip.y, footTarget.x - hip.x), boot = accOn(turtle, 'feet');
    if (boot) return drawBoot(c, boot, footTarget.x, footTarget.y, fr, out, 0);
    c.fillStyle = '#ece4cc';
    const cr = Math.max(1, S * 0.055 * (L.claw ?? 1));
    for (let k = -1; k <= 1; k++) {
      const a = out + k * 0.5;
      c.beginPath();
      c.ellipse(
        footTarget.x + Math.cos(a) * (fr + cr * 0.5),
        footTarget.y + Math.sin(a) * (fr + cr * 0.5),
        cr * 1.25,
        cr * 0.65,
        a,
        0,
        Math.PI * 2
      );
      c.fill();
    }
  });

  // Tail
  const tb = localToWorld(-0.82, 0);
  const tt = localToWorld(-(L.tail ?? 1.25), 0);
  const tl = localToWorld(-0.82, -0.13);
  const tr = localToWorld(-0.82, 0.13);
  c.fillStyle = skin;
  c.strokeStyle = skinDark;
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(tl.x, tl.y);
  c.quadraticCurveTo(tb.x, tb.y, tt.x, tt.y);
  c.lineTo(tr.x, tr.y);
  c.closePath();
  c.fill();
  c.stroke();

  // Neck + Head
  const base = localToWorld(0.72, 0);
  const reach = headReachNorm * S;
  const hx = base.x + Math.cos(angle) * reach;
  const hy = base.y + Math.sin(angle) * reach;
  const nw = S * 0.4 * (L.neck ?? 1);

  c.lineCap = 'round';
  c.strokeStyle = skinDark;
  c.lineWidth = nw + 2.5;
  c.beginPath(); c.moveTo(base.x, base.y); c.lineTo(hx, hy); c.stroke();

  c.strokeStyle = skin;
  c.lineWidth = nw;
  c.beginPath(); c.moveTo(base.x, base.y); c.lineTo(hx, hy); c.stroke();

  if ((L.stripes ?? 0) > 0) {
    const nx = -Math.sin(angle) * nw * 0.22;
    const ny = Math.cos(angle) * nw * 0.22;
    c.strokeStyle = `rgba(236,206,92,${L.stripes * 0.85})`;
    c.lineWidth = Math.max(1, S * 0.038);
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(base.x + nx * s, base.y + ny * s); c.lineTo(hx + nx * s, hy + ny * s); c.stroke();
    }
  }

  { const nk = accOn(turtle, 'neck'); if (nk) drawNeckAcc(c, nk, base, hx, hy, angle, nw, time); }
  c.save();
  c.translate(hx, hy);
  c.rotate(angle);
  c.fillStyle = skin;
  c.strokeStyle = skinDark;
  c.lineWidth = 1.5;
  c.beginPath(); c.ellipse(S * 0.08 * hs, 0, S * 0.34 * hs, S * 0.26 * hs, 0, 0, Math.PI * 2); c.fill(); c.stroke();

  c.fillStyle = skinLight;
  c.beginPath(); c.ellipse(S * 0.05 * hs, -S * 0.06 * hs, S * 0.17 * hs, S * 0.09 * hs, 0, 0, Math.PI * 2); c.fill();

  const er = S * 0.12 * (L.eye ?? 1);
  for (const sgn of [-1, 1]) {
    const ex = S * 0.14 * hs, ey = sgn * S * 0.2 * hs;
    if (g > 0.6) {
      c.fillStyle = '#c9a23a';
      c.beginPath(); c.arc(ex, ey, er * 1.15, 0, Math.PI * 2); c.fill();
    }
    c.fillStyle = L.eyeCol ?? '#1b1b1b';
    c.beginPath(); c.arc(ex, ey, er, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(ex + er * 0.3, ey - er * 0.3, er * 0.35, 0, Math.PI * 2); c.fill();
  }
  c.restore();

  // Shell
  c.save();
  c.translate(cx, cy);
  c.rotate(angle);
  c.scale(1, wide);

  const sg = c.createRadialGradient(-S * 0.2, -S * 0.25, S * 0.1, 0, 0, S * 1.1);
  sg.addColorStop(0, L.shellHi ?? '#8ab86a');
  sg.addColorStop(0.7, L.shellMid ?? '#5c8a43');
  sg.addColorStop(1, L.shellLo ?? '#3b5d29');

  const Mo = turtle.morph || {};
  if (Mo.spikes && typeof angDiff === 'function') {
    const n = 18, len = Math.max(S * 0.28, 4), half = (Math.PI / n) * 0.7;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      if (Math.abs(angDiff(a, 0)) < 0.5 || Math.abs(angDiff(a, Math.PI)) < 0.4) continue;
      const pt = (ang, scaleK) => [Math.cos(ang) * (S * scaleK), Math.sin(ang) * (S * ar * scaleK)];
      const [bx1, by1] = pt(a - half, 0.92), [bx2, by2] = pt(a + half, 0.92), [tx, ty] = pt(a, 1 + len / S);
      c.fillStyle = L.rim ?? '#2c4020';
      c.beginPath(); c.moveTo(bx1, by1); c.lineTo(tx, ty); c.lineTo(bx2, by2); c.closePath(); c.fill();
    }
  }

  c.fillStyle = L.rim ?? '#2c4020';
  c.beginPath(); c.ellipse(0, 0, S + 2, S * ar + 2, 0, 0, Math.PI * 2); c.fill();

  c.fillStyle = sg;
  c.beginPath(); c.ellipse(0, 0, S, S * ar, 0, 0, Math.PI * 2); c.fill();

  c.strokeStyle = L.rim ?? '#2c4020';
  c.lineWidth = Math.max(1, S * 0.04);
  const marg = Math.round(typeof lerp === 'function' ? lerp(16, 24, g) : 20);
  for (let i = 0; i < marg; i++) {
    const a = (i / marg) * Math.PI * 2;
    c.beginPath();
    c.moveTo(Math.cos(a) * S * 0.82, Math.sin(a) * S * ar * 0.81);
    c.lineTo(Math.cos(a) * S, Math.sin(a) * S * ar);
    c.stroke();
  }
  c.beginPath(); c.ellipse(0, 0, S * 0.82, S * ar * 0.81, 0, 0, Math.PI * 2); c.stroke();

  c.lineWidth = Math.max(1, S * 0.05);
  const scutes = [];
  for (const y of [-1, 1]) for (const x of [-0.42, 0, 0.42]) scutes.push([x * S, y * S * 0.4 * k, S * 0.24, L.scute ?? '#68994c']);
  for (const x of [-0.5, 0, 0.5]) scutes.push([x * S, 0, S * 0.22, L.spine ?? '#79ab5a']);
  for (const [x, y, r, col] of scutes) {
    if (typeof hex === 'function') {
      hex(c, x, y, r, Math.PI / 6);
    } else {
      c.beginPath(); c.arc(x, y, r * 0.85, 0, Math.PI * 2);
    }
    c.fillStyle = col;
    c.fill();
    c.stroke();
  }

  if (Mo.pattern === 'spots') {
    c.fillStyle = Mo.color === 'albino'
      ? 'rgba(230,170,140,0.9)'
      : (typeof LIGHT_SHELL !== 'undefined' && LIGHT_SHELL.has(Mo.color))
        ? 'rgba(90,52,20,0.75)'
        : 'rgba(250,214,92,0.9)';
    for (const [x, y, r] of scutes) {
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + x * 0.1;
        c.beginPath();
        c.arc(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45, Math.max(0.8, r * 0.15), 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  if (Mo.pattern === 'stripes') {
    c.save();
    c.beginPath(); c.ellipse(0, 0, S, S * ar, 0, 0, Math.PI * 2); c.clip();
    c.strokeStyle = (typeof LIGHT_SHELL !== 'undefined' && LIGHT_SHELL.has(Mo.color))
      ? 'rgba(90,52,20,0.6)'
      : 'rgba(240,200,70,0.75)';
    c.lineWidth = Math.max(1, S * 0.065);
    c.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      c.beginPath();
      c.moveTo(Math.cos(a) * S * 0.25, Math.sin(a) * S * ar * 0.25);
      c.lineTo(Math.cos(a) * S, Math.sin(a) * S * ar);
      c.stroke();
    }
    c.restore();
  }

  if (Mo.color === 'gold') {
    c.save();
    c.beginPath(); c.ellipse(0, 0, S, S * ar, 0, 0, Math.PI * 2); c.clip();
    const sx = ((time * 0.5) % 2.4 - 1.2) * S;
    const sg2 = c.createLinearGradient(sx - S * 0.3, 0, sx + S * 0.3, 0);
    sg2.addColorStop(0, 'rgba(255,255,230,0)');
    sg2.addColorStop(0.5, 'rgba(255,255,230,0.55)');
    sg2.addColorStop(1, 'rgba(255,255,230,0)');
    c.fillStyle = sg2;
    c.fillRect(-S, -S, S * 2, S * 2);
    c.restore();
  }

  // Dome highlight
  c.fillStyle = `rgba(255,255,255,${typeof lerp === 'function' ? lerp(0.3, 0.12, g) : 0.2})`;
  c.beginPath();
  c.ellipse(-S * 0.15, -S * 0.3 * k, S * 0.45, S * 0.18, -0.2, 0, Math.PI * 2);
  c.fill();

  { const bk = accOn(turtle, 'back'); if (bk) drawBackAcc(c, bk, S, ar, time, false); }
  c.restore(); // shell
  if (turtle.acc) { c.save(); c.translate(hx, hy); c.rotate(angle); drawHeadAccs(c, turtle, S, hs, time); c.restore(); }
  c.restore(); // outer

  T = prevT;
}

// a little <img> of a turtle for sheets and lists (drawn once per look, then cached)
const thumbCache = new Map();
function turtleThumb(t, px = 40) {
  const p = { ...t, feet: null, headExt: 1, st: { health: 100, ...(t.st || {}) }, tint: t.tint || { shell: 0, skin: 0, light: 0 }, morph: t.morph || {}, growth: clamp(+t.growth || 0, 0, 1), chub: +t.chub || 0 };
  const key = [p.name, p.born, p.growth.toFixed(2), p.chub.toFixed(2), Math.min(SICK, Math.round(p.st.health / 5) * 5), JSON.stringify(p.morph), JSON.stringify(p.tint), JSON.stringify(p.acc || {}), px].join('|');
  let src = thumbCache.get(key);
  if (!src) {
    const cv = document.createElement('canvas'); cv.width = cv.height = px * 2; // 2x for sharp screens
    drawTurtlePreview(p, cv, { width: cv.width, height: cv.height }); src = cv.toDataURL();
    if (thumbCache.size > 200) thumbCache.clear();
    thumbCache.set(key, src);
  }
  return `<img class="pv" src="${src}" width="${px}" height="${px}" alt="">`;
}

function drawBowl(time) {
  if (bowl.wobble) { // being rocked
    ctx.save(); ctx.translate(bowl.x, bowl.y); ctx.rotate(Math.sin(time * 14) * 0.08); ctx.translate(-bowl.x + Math.sin(time * 14) * 5, -bowl.y + Math.cos(time * 9) * 2);
    drawBowlNow(time); ctx.restore();
  } else drawBowlNow(time);
}
function drawBowlNow(time) {
  const c = ctx, { x, y, r } = bowl;
  if (bowl.tipped && bowl.level <= 0.01 && bowl.fill <= 0) { // lying upside down
    c.fillStyle = '#0003'; c.beginPath(); c.arc(x + 4, y + 6, r + 4, 0, 7); c.fill();
    c.fillStyle = '#4c6879'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    c.fillStyle = '#5f7f94'; c.beginPath(); c.arc(x - 1, y - 2, r - 5, 0, 7); c.fill();
    c.fillStyle = '#7393a7'; c.beginPath(); c.arc(x - 3, y - 4, r * 0.55, 0, 7); c.fill();
    c.strokeStyle = '#4c6879'; c.lineWidth = 3; c.beginPath(); c.arc(x - 3, y - 4, r * 0.4, 0, 7); c.stroke();
    c.strokeStyle = '#ffffff55'; c.lineWidth = 3; c.beginPath(); c.arc(x - 2, y - 3, r * 0.74, -2.7, -1.5); c.stroke();
    return;
  }
  c.fillStyle = '#0003'; c.beginPath(); c.arc(x + 4, y + 6, r + 4, 0, 7); c.fill();
  c.fillStyle = '#5f7f94'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.fillStyle = '#86a6ba'; c.beginPath(); c.arc(x, y, r - 4, 0, 7); c.fill();
  c.fillStyle = '#c8d4da'; c.beginPath(); c.arc(x, y, r - 8, 0, 7); c.fill();
  if (bowl.level > 0.01) {
    const wr = (r - 9) * Math.sqrt(bowl.level);
    c.fillStyle = '#4aa3d8cc'; c.beginPath(); c.arc(x, y, wr, 0, 7); c.fill();
    const al = BOWLS[up.bowl].refill ? up.algae || 0 : 0;
    if (al > 0.05) { // algae: green tint plus scummy blobs
      c.fillStyle = `rgba(92,140,40,${0.55 * al})`; c.beginPath(); c.arc(x, y, wr, 0, 7); c.fill();
      c.fillStyle = `rgba(60,100,25,${0.7 * al})`;
      for (let i = 0; i < 7; i++) { const a = i * 2.4, d = wr * (0.45 + 0.4 * ((i * 37) % 10) / 10); c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 3 + al * 4, 0, 7); c.fill(); }
    }
    c.strokeStyle = '#ffffff66'; c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, wr * (0.5 + 0.2 * Math.sin(time * 2)), -2.4, -1.2); c.stroke();
  }
  if (r > 80) { // grand fountain: stone rim and a raised middle basin
    for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; c.fillStyle = ['#b9b2a6', '#a59e92', '#c9c2b5'][i % 3]; c.beginPath(); c.ellipse(x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3), 11, 8, a, 0, 7); c.fill(); }
    c.fillStyle = '#9aa9b2'; c.beginPath(); c.arc(x, y, r * 0.3, 0, 7); c.fill();
    c.fillStyle = '#5fb0dd'; c.beginPath(); c.arc(x, y, r * 0.24, 0, 7); c.fill();
  }
  if (BOWLS[up.bowl].refill) { // fountain spout in the middle
    c.fillStyle = '#9fb3bf'; c.beginPath(); c.arc(x, y, 9, 0, 7); c.fill();
    c.fillStyle = '#d6e2e8'; c.beginPath(); c.arc(x - 2, y - 2, 4, 0, 7); c.fill();
    c.strokeStyle = '#bfe4fa'; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + time, k = (time * 1.5 + i / 6) % 1;
      const reach = r > 80 ? r * 0.55 : 20;
      c.globalAlpha = 1 - k; c.beginPath(); c.arc(x + Math.cos(a) * (8 + k * reach), y + Math.sin(a) * (8 + k * reach), 1.8, 0, 7); c.stroke();
    }
    c.globalAlpha = 1;
  }
  if (bowl.fill > 0) { // pouring stream
    c.strokeStyle = '#7cc4f0'; c.lineWidth = 6 * bowl.fill; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x + 2, y - r - 40); c.lineTo(x, y); c.stroke();
  }
}

// Snacks you drop go off after a while: they fade over the last few seconds, then disappear (garden and feeder food don't).
const FOOD_LIFE = 120e3, FOOD_FADE = 15e3;
const foodLeft = (f, now = Date.now()) => (f.t ? FOOD_LIFE - (now - f.t) : Infinity);
function spoilFood(now) {
  for (const f of foods) if (!f.t && f.slot === undefined && !f.fromFeeder) f.t = now; // dropped before snacks went off: the clock starts now
  const gone = foods.filter(f => foodLeft(f, now) <= 0 && !turtles.some(t => t.eat?.f === f)); // a turtle mid-bite gets to finish
  if (!gone.length) return;
  for (const f of gone) emit(f.x, f.y, 'crumb', 4);
  foods = foods.filter(f => !gone.includes(f));
}
function drawFoodItem(f) {
  const c = ctx, s = 0.5 + 0.5 * f.bites / f.max;
  c.save(); c.translate(f.x, f.y); c.rotate(f.rot); c.scale(s, s);
  c.globalAlpha = clamp(foodLeft(f) / FOOD_FADE, 0.25, 1);
  c.fillStyle = '#0002'; c.beginPath(); c.ellipse(3, 4, 16, 13, 0, 0, 7); c.fill();
  if (f.type === 'lettuce') {
    c.fillStyle = '#6cc04a'; c.strokeStyle = '#3f8a2a'; c.lineWidth = 2;
    c.beginPath();
    for (let i = 0; i <= 16; i++) { const a = i / 16 * Math.PI * 2, rr = 15 + (i % 2 ? 3 : 0); c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.85); }
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#9be070'; c.beginPath(); c.ellipse(-3, -2, 8, 6, 0.4, 0, 7); c.fill();
    c.strokeStyle = '#d8f5b8'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-12, 6); c.lineTo(12, -6); for (const t of [-6, 0, 6]) { c.moveTo(t, -t * 0.5); c.lineTo(t + 4, -t * 0.5 + 7); } c.stroke();
  } else {
    c.fillStyle = '#e0343c'; c.strokeStyle = '#9a1c22'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, 14); c.bezierCurveTo(-16, 4, -12, -12, 0, -9); c.bezierCurveTo(12, -12, 16, 4, 0, 14); c.fill(); c.stroke();
    c.fillStyle = '#ffe680';
    for (const [sx, sy] of [[-5, -3], [4, -4], [0, 2], [-4, 6], [5, 5], [0, -6]]) { c.beginPath(); c.ellipse(sx, sy, 1, 1.5, 0, 0, 7); c.fill(); }
    c.fillStyle = '#3e9a3a';
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.5; c.beginPath(); c.ellipse(Math.cos(a) * 4, -10 + Math.sin(a) * 2, 5, 2, a, 0, 7); c.fill(); }
  }
  c.restore();
}

function drawPuddle(p) { // spilled water turned to mud, splattered around
  const c = ctx, r = puddleR(p), rnd = seeded(p.seed || 0.5), blobs = [];
  for (let i = 0; i < 9; i++) blobs.push([i / 9 * 6.28 + rnd() * 0.5, 0.5 + rnd() * 0.2, 0.36 + rnd() * 0.16]);
  const specks = []; for (let i = 0; i < 12; i++) specks.push([rnd() * 6.28, 1 + rnd() * 0.35, 0.04 + rnd() * 0.07]);
  const shape = k => { c.beginPath(); c.arc(0, 0, r * 0.62 * k, 0, 7); for (const [a, d, b] of blobs) { const x = Math.cos(a) * r * d * k, y = Math.sin(a) * r * d * k; c.moveTo(x + r * b * k, y); c.arc(x, y, r * b * k, 0, 7); } c.fill(); };
  c.save(); c.beginPath(); c.rect(0, 0, YW, YH); c.clip(); c.translate(p.x, p.y); c.scale(1, 0.85);
  c.globalAlpha = clamp((PUDDLE_DRY - p.born) / 60, 0, 1);
  c.fillStyle = '#6e4f31'; shape(1);
  c.beginPath(); for (const [a, d, b] of specks) { const x = Math.cos(a) * r * d, y = Math.sin(a) * r * d; c.moveTo(x + r * b, y); c.arc(x, y, r * b, 0, 7); } c.fill();
  c.fillStyle = '#573b22'; shape(0.84);
  c.fillStyle = '#7fa3b066'; c.beginPath(); c.ellipse(-r * 0.2, -r * 0.2, r * 0.38, r * 0.2, -0.4, 0, 7); c.ellipse(r * 0.32, r * 0.28, r * 0.2, r * 0.1, 0.3, 0, 7); c.fill(); // a wet shine
  c.restore();
}
function drawPoop(p, time) {
  const c = ctx, s = p.s * Math.min(1, p.born * 4);
  c.save(); c.translate(p.x, p.y); c.scale(s, s);
  c.fillStyle = '#0002'; c.beginPath(); c.ellipse(2, 3, 10, 7, 0, 0, 7); c.fill();
  c.fillStyle = '#6b4a2b'; c.strokeStyle = '#47301a'; c.lineWidth = 1.5;
  for (const [x, y, r] of [[0, 2, 8], [0, -3, 6], [0, -7, 3.5]]) { c.beginPath(); c.ellipse(x, y, r, r * 0.8, 0, 0, 7); c.fill(); c.stroke(); }
  c.fillStyle = '#ffffff30'; c.beginPath(); c.ellipse(-2, -4, 2, 1.2, 0, 0, 7); c.fill();
  c.restore();
  // stink flies
  c.fillStyle = '#222';
  for (let i = 0; i < 2; i++) {
    const a = time * (3 + i) + i * 3 + p.x;
    c.beginPath(); c.arc(p.x + Math.cos(a) * 14, p.y - 8 + Math.sin(a * 1.3) * 7, 1.5, 0, 7); c.fill();
  }
}

function drawBall() {
  if (!ball) return;
  const c = ctx, r = ball.r, toy = ball.toy || 'ball';
  c.globalAlpha = clamp((BALL_TIME - (ball.idle || 0)) / 2, 0, 1);
  c.fillStyle = '#0003'; c.beginPath(); c.ellipse(ball.x + 3, ball.y + 5, r, r * 0.8, 0, 0, 7); c.fill();
  c.save(); c.translate(ball.x, ball.y);
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.clip();
  const dir = Math.atan2(ball.vy, ball.vx) + Math.PI / 2;
  if (toy === 'ball') {
    c.fillStyle = '#f4f0e6'; c.fillRect(-r, -r, r * 2, r * 2);
    c.rotate(dir);
    const off = ((ball.spin * r) % (r * 4)) - r * 2;
    c.fillStyle = '#e8483a';
    for (const o of [off - r * 4, off, off + r * 4]) c.fillRect(-r, o - r * 0.45, r * 2, r * 0.9);
  } else if (toy === 'bell') {
    c.fillStyle = '#e9b93a'; c.fillRect(-r, -r, r * 2, r * 2);
    c.rotate(ball.spin);
    c.fillStyle = '#9c7414'; c.fillRect(-r, -1.5, r * 2, 3); c.beginPath(); c.arc(0, r * 0.45, 2.5, 0, 7); c.fill();
  } else if (toy === 'treat') {
    c.fillStyle = '#e8873a'; c.fillRect(-r, -r, r * 2, r * 2);
    c.rotate(ball.spin);
    c.fillStyle = '#7a3e12';
    for (const [hx, hy] of [[0, -0.5], [0.45, 0.25], [-0.45, 0.25]]) { c.beginPath(); c.arc(hx * r, hy * r, r * 0.2, 0, 7); c.fill(); }
  } else { // beach ball: colored wedges spinning
    c.rotate(ball.spin * 0.6);
    const cols = ['#e84a4a', '#f4f0e6', '#3a8ee8', '#f4f0e6', '#f2c73a', '#f4f0e6'];
    cols.forEach((col, i) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r, i * Math.PI / 3, (i + 1) * Math.PI / 3); c.fill(); });
    c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, r * 0.18, 0, 7); c.fill();
  }
  c.restore();
  c.strokeStyle = '#0005'; c.lineWidth = 1.5; c.beginPath(); c.arc(ball.x, ball.y, r, 0, 7); c.stroke();
  c.fillStyle = '#ffffff70'; c.beginPath(); c.arc(ball.x - r * 0.35, ball.y - r * 0.35, r * 0.3, 0, 7); c.fill();
  c.globalAlpha = 1;
}

// ---------- clean-up crabs ----------
function syncCrabs() {
  while (crabs.length < up.crab) crabs.push({ crab: true, x: rand(40, YW - 40), y: rand(40, YH - 40), a: 0, tgt: null, scoop: 0, legT: 0, idle: 0, moving: false });
  crabs.length = Math.min(crabs.length, up.crab);
}
function updateCrabs(dt) {
  for (const c of crabs) {
    c.legT += dt; c.moving = false;
    if (c.scoop > 0) {
      c.scoop -= dt;
      if (c.scoop <= 0) { if (poops.includes(c.tgt)) { poops = poops.filter(q => q !== c.tgt); emit(c.tgt.x, c.tgt.y, 'sparkle', 5); earn(1,c.tgt.x, c.tgt.y); } c.tgt = null; }
      continue;
    }
    if (c.tgt && !c.tgt.wander && !poops.includes(c.tgt)) c.tgt = null;
    const taken = crabs.filter(o => o !== c).map(o => o.tgt);
    const free = poops.filter(q => !taken.includes(q));
    if ((!c.tgt || c.tgt.wander) && free.length) c.tgt = free.reduce((b, q) => (dist(q, c) < dist(b, c) ? q : b));
    if (!c.tgt) {
      c.idle -= dt;
      if (c.idle <= 0) { c.tgt = { wander: true, x: clamp(c.x + rand(-150, 150), 30, YW - 30), y: clamp(c.y + rand(-150, 150), 30, YH - 30) }; c.idle = rand(3, 7); }
      continue;
    }
    if (dist(c, c.tgt) < 6) { if (c.tgt.wander) c.tgt = null; else c.scoop = 1.2; continue; }
    const dir = Math.atan2(c.tgt.y - c.y, c.tgt.x - c.x), sp = c.tgt.wander ? 22 : 45;
    c.x += Math.cos(dir) * sp * dt; c.y += Math.sin(dir) * sp * dt;
    c.a += angDiff(c.a, dir + Math.PI / 2) * Math.min(1, dt * 5); // crabs walk sideways
    c.moving = true;
  }
}
function drawCrab(c) {
  const g = ctx;
  g.save(); g.translate(c.x, c.y); g.rotate(c.a);
  g.fillStyle = '#0003'; g.beginPath(); g.ellipse(2, 3, 13, 10, 0, 0, 7); g.fill();
  g.strokeStyle = '#b8381f'; g.lineWidth = 2; g.lineCap = 'round';
  for (const sy of [-1, 1]) for (let i = 0; i < 3; i++) { // legs
    const w = c.moving || c.scoop > 0 ? Math.sin(c.legT * 22 + i * 2 + (sy > 0 ? 1 : 0)) * 3 : 0;
    const x = -6 + i * 5;
    g.beginPath(); g.moveTo(x, sy * 6); g.lineTo(x - 2 + w, sy * 13); g.stroke();
  }
  const pinch = c.scoop > 0 ? Math.sin(c.legT * 25) * 2 : 0;
  g.fillStyle = '#d9472b';
  for (const sy of [-1, 1]) { g.beginPath(); g.moveTo(8, sy * 5); g.lineTo(14, sy * (9 + pinch)); g.stroke(); g.beginPath(); g.arc(15, sy * (10 + pinch), 4, 0, 7); g.fill(); }
  g.fillStyle = '#e2553a'; g.beginPath(); g.ellipse(0, 0, 10, 8, 0, 0, 7); g.fill();
  g.fillStyle = '#f08a6a'; g.beginPath(); g.ellipse(-2, -2, 5, 3.5, 0, 0, 7); g.fill();
  g.fillStyle = '#111'; for (const sy of [-1, 1]) { g.beginPath(); g.arc(9, sy * 3, 1.8, 0, 7); g.fill(); }
  g.restore();
}

// ---------- veggie garden ----------
const gardenCols = () => [2, 2, 3, 4][up.garden] || 2;
function slotPos(i, flat) { // flat: unrotated, for drawing inside the already-turned garden
  const g = objOf('garden'), cols = gardenCols();
  return (flat ? (o, x, y) => ({ x: o.x + x, y: o.y + y }) : wld)(g, ((i % cols) - (cols - 1) / 2) * SLOT, (Math.floor(i / cols) - 0.5) * SLOT);
}
const slotType = i => (up.garden > 2 ? (i % 2 === 1 ? 'berry' : 'lettuce') : up.garden > 1 && i % 3 === 1 ? 'berry' : 'lettuce');
function ensurePlots() {
  if (!up.garden) return;
  const n = gardenCols() * 2;
  while (plots.length < n) plots.push({ t0: Date.now() });
}
// ripe plants become food sitting in their slot; returns how many ripened
function gardenTick(now) {
  if (!up.garden || !objOf('garden')) return 0;
  let grown = 0;
  plots.forEach((pl, i) => {
    const type = slotType(i);
    if (now - pl.t0 < GROW_MS[type] || foods.some(f => f.slot === i)) return;
    const bites = type === 'berry' ? 2 : 3, sp = slotPos(i);
    foods.push({ x: sp.x, y: sp.y, type, bites, max: bites, rot: rand(-0.4, 0.4), slot: i });
    grown++;
  });
  return grown;
}
function drawGarden(o, now) {
  const c = ctx, cols = gardenCols(), w = cols * SLOT + 18, h = 2 * SLOT + 18;
  c.fillStyle = '#0003'; c.beginPath(); c.roundRect(o.x - w / 2 + 4, o.y - h / 2 + 6, w, h, 8); c.fill();
  c.fillStyle = '#8a5f34'; c.beginPath(); c.roundRect(o.x - w / 2, o.y - h / 2, w, h, 8); c.fill();
  c.fillStyle = '#5a3d22'; c.beginPath(); c.roundRect(o.x - w / 2 + 6, o.y - h / 2 + 6, w - 12, h - 12, 5); c.fill();
  c.strokeStyle = '#4a311a'; c.lineWidth = 1.5;
  for (let r = 0; r < 6; r++) { const y = o.y - h / 2 + 12 + r * (h - 24) / 5; c.beginPath(); c.moveTo(o.x - w / 2 + 10, y); c.lineTo(o.x + w / 2 - 10, y); c.stroke(); }
  plots.forEach((pl, i) => {
    if (foods.some(f => f.slot === i)) return; // ripe: the food itself is drawn
    const sp = slotPos(i, true), k = clamp((now - pl.t0) / GROW_MS[slotType(i)], 0, 1), sc = 0.25 + k * 0.6;
    c.fillStyle = '#6fbf4a';
    for (let l = 0; l < 4; l++) { const a = l * Math.PI / 2 + 0.6; c.beginPath(); c.ellipse(sp.x + Math.cos(a) * 6 * sc, sp.y + Math.sin(a) * 6 * sc, 8 * sc, 4 * sc, a, 0, 7); c.fill(); }
    if (slotType(i) === 'berry' && k > 0.6) { c.fillStyle = '#fff'; c.beginPath(); c.arc(sp.x, sp.y, 2.5, 0, 7); c.fill(); }
  });
  const nw = Math.floor((up.weeds || 0) * cols * 7); // weed tufts, fixed spots so they don't jitter
  c.strokeStyle = '#4e7d2a'; c.lineWidth = 2;
  for (let i = 0; i < nw; i++) {
    const wx = o.x - w / 2 + 12 + ((i * 73) % 97) / 97 * (w - 24), wy = o.y - h / 2 + 12 + ((i * 41) % 89) / 89 * (h - 24);
    c.beginPath(); for (const dx of [-4, 0, 4]) { c.moveTo(wx, wy + 4); c.lineTo(wx + dx, wy - 5 - (i % 3)); } c.stroke();
  }
}

// ---------- farm: paint Plowed soil, plant seeds from the shop; turtles eat ripe crops and each pays its harvest; beehives make honey ----------
const CROPS = {
  corn: { icon: '🌽', name: 'Corn', h: 2, stars: 8, pack: 4, cost: 6 },
  carrot: { icon: '🥕', name: 'Carrots', h: 3, stars: 10, pack: 4, cost: 10 },
  pumpkin: { icon: '🎃', name: 'Pumpkins', h: 4, stars: 15, pack: 3, cost: 14 },
};
const HIVE_COST = 60, MAX_HIVES = 3, HONEY_MS = 90 * 60000, HONEY_MAX = 3, HONEY_STARS = 40;
let seedK = 'corn';
const farm = () => { const F = (up.farm = up.farm || {}); F.fields = F.fields || {}; F.hives = F.hives || []; F.seeds = F.seeds || {};
  if (F.seeds.wheat) { F.seeds.corn = (F.seeds.corn || 0) + F.seeds.wheat; delete F.seeds.wheat; } // wheat became corn
  for (const f of Object.values(F.fields)) if (f.crop === 'wheat') f.crop = 'corn';
  return F; };
const cropK = f => clamp((Date.now() - f.t0) / (CROPS[f.crop].h * 3600000), 0, 1);
function ripeCrop(t) { // nearest ripe crop no other turtle is munching
  let best = null, bd = Infinity;
  for (const [k, f] of Object.entries(up.farm?.fields || {})) {
    if (!CROPS[f.crop] || cropK(f) < 1 || ground[k] !== 'soil' || turtles.some(o => o !== t && o.cropEat?.k === k)) continue;
    const [c, r] = k.split(',').map(Number), p = { k, x: (c + 0.5) * TILE, y: (r + 0.5) * TILE + 6 }, d = dist(p, t);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
const honeyOf = h => Math.min(HONEY_MAX, Math.floor((Date.now() - h.t0) / HONEY_MS));
function buySeeds(k) {
  const F = farm(); F.seeds[k] = (F.seeds[k] || 0) + CROPS[k].pack; seedK = k;
  setTimeout(() => say(`${CROPS[k].icon} Tap Plowed soil to plant · paint soil with the 🖌️ brush`, 3500), 400);
}
function farmTap(p) { // true if the tap was used
  const F = farm(), c = Math.floor(p.x / TILE), r = Math.floor(p.y / TILE), k = `${c},${r}`, f = F.fields[k];
  if (ground[k] !== 'soil') return false;
  if (f) return false; // ripe crops are for the turtles to eat
  else {
    const kk = F.seeds[seedK] > 0 ? seedK : Object.keys(CROPS).find(x => F.seeds[x] > 0);
    if (!kk) return false;
    F.seeds[kk]--; F.fields[k] = { crop: kk, t0: Date.now() }; snd.play('drop'); buzz(8);
    say(`${CROPS[kk].icon} planted · ready in ${CROPS[kk].h}h · ${F.seeds[kk]} seeds left`);
  }
  save(); return true;
}
function hiveTap(p) {
  const h = farm().hives.find(h => dist(h, p) < Math.max(28, 24 / cam.z));
  if (!h) return false;
  const n = honeyOf(h);
  if (!n) { const m = Math.ceil((HONEY_MS - (Date.now() - h.t0)) / 60000); say(`🐝 Busy bees · honey in ${m}m`); return true; }
  h.t0 = Date.now(); earn(n * HONEY_STARS, h.x, h.y - 30); say(`🍯 ${n} jar${n > 1 ? 's' : ''} of honey!`); save();
  return true;
}
// Plants grow taller with time and change colour when ripe, plus a twinkle so ready ones stand out
function drawCrop(c, x, y, f, time, sv) {
  const k = Math.floor(cropK(f) * 40) / 40, ripe = k >= 1, lean = Math.round(Math.sin(time * 1.6 + sv * 6) * 4) / 4, turn = f.crop === 'pumpkin' ? Math.round(sv * 8) / 8 : 0;
  sprite(`crop|${f.crop}|${k}|${lean}|${turn}`, x, y, 30, 66, 30, 26, () => drawPlant(ctx, x, y, f.crop, k, ripe, lean * (0.5 + k * 1.5), turn));
  if (ripe) {
    const a = time * 3 + sv * 9, tw = 0.5 + 0.5 * Math.sin(a);
    c.fillStyle = `rgba(255,245,170,${0.5 + 0.5 * tw})`; c.beginPath(); c.arc(x + 10, y - 24 + Math.sin(a * 0.7) * 3, 1.5 + tw * 1.8, 0, 7); c.fill();
  }
}
function drawPlant(c, x, y, crop, k, ripe, sway, sv) {
  const leaf = (lx, ly, a, l, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(lx + Math.cos(a) * l / 2, ly + Math.sin(a) * l / 2, l / 2, l / 5, a, 0, 7); c.fill(); };
  if (k < 0.12) { leaf(x - 1, y, -2.4, 6, '#7cc45a'); leaf(x + 1, y, -0.7, 6, '#7cc45a'); return; } // sprout
  if (crop === 'corn') {
    // corn stalks: a thick upright stalk, long arching strap leaves, ears on the side with silk, a tassel on top
    const h = 8 + k * 36, col = ripe ? '#6e9a3a' : '#5fa83e', leafCol = ripe ? '#86a845' : '#6dba48';
    c.lineCap = 'round';
    for (const [dx, hk, side] of [[-6, 0.92, 1], [5, 1, -1]]) {
      const x0 = x + dx, hh = h * hk, at = t => [x0 + sway * t * t, y - hh * t];
      c.strokeStyle = col; c.lineWidth = 1.6 + k * 1.6; c.beginPath(); c.moveTo(x0, y); c.quadraticCurveTo(x0, y - hh * 0.6, x0 + sway, y - hh); c.stroke();
      const nl = k < 0.35 ? 2 : k < 0.7 ? 4 : 5; // more leaves as it grows
      c.strokeStyle = leafCol; c.lineWidth = 1.2 + k * 1.3;
      for (let i = 0; i < nl; i++) {
        const t = 0.18 + i * (0.72 / nl), s = (i % 2 ? 1 : -1) * side, [px, py] = at(t), L = (6 + k * 10) * (1 - t * 0.35);
        c.beginPath(); c.moveTo(px, py); c.quadraticCurveTo(px + s * L * 0.7, py - L * 0.55, px + s * L + sway * 0.4, py + L * 0.15); c.stroke();
      }
      if (k > 0.5) { // ear on the stalk: green husk, then peeled back to golden kernels when ripe
        const [ex, ey] = at(0.48), s = -side, a = -s * 0.45, ek = (k - 0.5) * 2, el = 3 + ek * 4;
        c.save(); c.translate(ex + s * 2, ey - el * 0.6); c.rotate(a);
        if (ripe) {
          c.fillStyle = '#f5cf3a'; c.beginPath(); c.ellipse(0, 0, 2.6, el, 0, 0, 7); c.fill();
          c.fillStyle = '#d9a91f'; for (let j = -2; j <= 2; j++) { c.fillRect(-1.6, j * el / 3, 1, 1); c.fillRect(0.6, j * el / 3 + 0.8, 1, 1); }
          c.fillStyle = '#9bbb52'; c.beginPath(); c.ellipse(-2.2, el * 0.35, 1.6, el * 0.7, 0.35, 0, 7); c.ellipse(2.2, el * 0.35, 1.6, el * 0.7, -0.35, 0, 7); c.fill();
        } else { c.fillStyle = '#8cc456'; c.beginPath(); c.ellipse(0, 0, 1.6 + ek, el, 0, 0, 7); c.fill(); }
        c.strokeStyle = ripe ? '#8a5a2a' : '#d8c27a'; c.lineWidth = 0.8; c.beginPath(); // silk tuft
        for (const sx of [-1, 0, 1]) { c.moveTo(0, -el); c.lineTo(sx * 1.8, -el - 2.5); }
        c.stroke(); c.restore();
      }
      if (k > 0.6) { // tassel
        const [tx, ty] = at(1); c.strokeStyle = ripe ? '#d8b25a' : '#c9cf7a'; c.lineWidth = 1; c.beginPath();
        for (const a of [-2.3, -1.9, -1.57, -1.25, -0.85]) { const l = 3 + (k - 0.6) * 10; c.moveTo(tx, ty); c.quadraticCurveTo(tx + Math.cos(a) * l * 0.6, ty + Math.sin(a) * l, tx + Math.cos(a) * l, ty + Math.sin(a) * l * 0.6); }
        c.stroke();
      }
    }
    c.lineCap = 'butt';
  } else if (crop === 'carrot') {
    const h = 5 + k * 18;
    if (k > 0.6) { c.fillStyle = '#f08a24'; c.beginPath(); c.ellipse(x, y + 1, 3 + k * 2.5, 2 + k * 1.5, 0, 0, 7); c.fill(); }
    for (const a of [-2.25, -1.9, -1.57, -1.25, -0.9]) leaf(x, y - 1, a + sway * 0.04, h, ripe ? '#3f9a35' : '#5fb547');
  } else {
    const n = k > 0.3 ? 4 : 2;
    for (let i = 0; i < n; i++) leaf(x, y, i * 1.6 + sv * 3, 8 + k * 10, '#4e9a3a');
    if (k > 0.4) {
      const R = 3 + (k - 0.4) * 16;
      c.fillStyle = ripe ? '#f07c1c' : k > 0.75 ? '#d9a23a' : '#8fbf4a';
      for (const dx of [-0.5, 0.5, 0]) { c.beginPath(); c.ellipse(x + dx * R * 0.9, y + 2 - R * 0.6, R * 0.6, R * 0.75, 0, 0, 7); c.fill(); }
      c.strokeStyle = '#5b3a1a'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y + 2 - R * 1.3); c.lineTo(x + 2, y - R * 1.6); c.stroke();
    }
  }
}
function drawFarm(v, time) {
  if (!up.farm) return; const F = farm();
  const c = ctx;
  for (const k in F.fields || {}) {
    if (ground[k] !== 'soil') { if (!visit) delete F.fields[k]; continue; } // painted over: the crop is gone
    const [cc, rr] = k.split(',').map(Number), x = (cc + 0.5) * TILE, y = (rr + 0.5) * TILE + 10;
    if (inView({ x, y }, TILE, v)) drawCrop(c, x, y, F.fields[k], time, tileRand(cc, rr)());
  }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const h of F.hives || []) {
    if (!inView(h, 40, v)) continue;
    c.fillStyle = '#0003'; c.beginPath(); c.ellipse(h.x, h.y + 14, 16, 5, 0, 0, 7); c.fill();
    c.fillStyle = '#e0a83a'; c.strokeStyle = '#9a6a1c'; c.lineWidth = 2;
    for (let i = 0; i < 4; i++) { const w = 26 - Math.abs(i - 1.2) * 5; c.beginPath(); c.roundRect(h.x - w / 2, h.y + 8 - i * 9, w, 9, 4); c.fill(); c.stroke(); }
    c.fillStyle = '#3a2410'; c.beginPath(); c.arc(h.x, h.y + 4, 3, 0, 7); c.fill();
    for (let i = 0; i < 3; i++) {
      const a = time * 2 + i * 2.1, bx = h.x + Math.cos(a) * 20, by = h.y - 14 + Math.sin(a * 1.3) * 8;
      c.fillStyle = '#f2c230'; c.beginPath(); c.ellipse(bx, by, 3, 2, 0, 0, 7); c.fill(); c.fillStyle = '#222'; c.fillRect(bx - 0.5, by - 2, 1, 4);
    }
    const n = honeyOf(h); if (n) { c.font = '14px sans-serif'; c.fillText('🍯'.repeat(n), h.x, h.y - 32); }
  }
}

// ---------- day and night (follows the phone's clock) ----------
function hourNow() { if (hourOverride !== null) return hourOverride; const d = new Date(); return d.getHours() + d.getMinutes() / 60; }
function darkness() {
  const h = hourNow();
  if (h >= 21 || h < 5) return 1;
  if (h >= 18.5) return (h - 18.5) / 2.5;
  if (h < 7) return 1 - (h - 5) / 2;
  return 0;
}
function lights() {
  const L = [];
  const lamp = objOf('lamp');
  if (lamp) L.push({ x: lamp.x, y: lamp.y, r: LAMP_R * 1.3, k: 1, warm: true });
  const hr = objOf('heatrock'), fog = objOf('fog');
  if (hr) L.push({ x: hr.x, y: hr.y, r: 150 * sizeK('heatrock'), k: 0.7, warm: true });
  if (fog) L.push({ x: fog.x, y: fog.y, r: FOG_R * 1.1, k: 0.45 });
  for (const o of objs) if (o.kind === 'deco' && o.type === 'crystal') L.push({ x: o.x, y: o.y - 20, r: 110, k: 0.8 });
  for (const o of objs) if (o.kind === 'deco' && o.type === 'lantern') L.push({ x: o.x, y: o.y, r: 95, k: 0.95, warm: true });
  for (const o of objs) { const g = o.kind === 'deco' && DECOS[o.type]?.glow; if (g) L.push({ x: o.x, y: o.y + g.oy, r: g.r, k: g.k, warm: true }); }
  for (const f of flies) L.push({ x: f.x, y: f.y, r: 18, k: 0.6 * (0.5 + 0.5 * Math.sin(f.ph * 3)) });
  return L;
}
// Darkness with lights cut out of it. Rendered small on a *software* canvas (plain pixels): GPU or
// recorded offscreen canvases got dropped by phone GPUs. destination-out makes overlapping lights add up.
let nightKey = '';
const NIGHT_RES = 0.25, nightCv = document.createElement('canvas'), nctx = nightCv.getContext('2d', { willReadFrequently: true });
function drawNight(dk) {
  if (dk < 0.02) return;
  const ls = lights(), nw = Math.max(1, Math.ceil(W * NIGHT_RES)), nh = Math.max(1, Math.ceil(H * NIGHT_RES));
  if (nightCv.width !== nw || nightCv.height !== nh) { nightCv.width = nw; nightCv.height = nh; }
  const toS = (l, k) => [((l.x - cam.x) * cam.z + vcx()) * k, ((l.y - cam.y) * cam.z + vcy()) * k, l.r * cam.z * k];
  const key = [nw, nh, dk.toFixed(3), cam.x, cam.y, cam.z, TOP, BOTTOM, ...ls.filter(l => l.warm).flatMap(l => [l.x, l.y, l.r])].join();
  if (key !== nightKey) { // the lights stay put, so it only changes when the camera moves
  nightKey = key;
  const n = nctx;
  n.globalCompositeOperation = 'copy'; n.fillStyle = `rgba(10,16,44,${0.62 * dk})`; n.fillRect(0, 0, nw, nh);
  n.globalCompositeOperation = 'destination-out';
  for (const l of ls) {
    if (!l.warm) continue; // fireflies are drawn as their own glow
    const [sx, sy, r] = toS(l, NIGHT_RES);
    if (r < 1 || sx + r < 0 || sy + r < 0 || sx - r > nw || sy - r > nh) continue;
    const g = n.createRadialGradient(sx, sy, 0, sx, sy, r);
    g.addColorStop(0, `rgba(0,0,0,${l.k})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    n.fillStyle = g; n.fillRect(sx - r, sy - r, r * 2, r * 2);
  }
  n.globalCompositeOperation = 'source-over';
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true;
  ctx.drawImage(nightCv, 0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = 'lighter';
  for (const l of ls) if (l.warm) {
    const [sx, sy, r] = toS(l, DPR); if (sx + r < 0 || sy + r < 0 || sx - r > cv.width || sy - r > cv.height) continue;
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 0.6);
    g.addColorStop(0, `rgba(255,170,70,${0.22 * dk})`); g.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, r * 0.6, 0, 7); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
}
function updateFlies(dt, dk, v) {
  const want = dk > 0.4 ? 14 : 0;
  while (flies.length < want) flies.push({ x: rand(v.x0, v.x1), y: rand(v.y0, v.y1), ph: rand(0, 6), vx: 0, vy: 0 });
  if (flies.length > want) flies.length = want;
  for (const f of flies) {
    f.ph += dt; f.vx = (f.vx + rand(-25, 25) * dt) * 0.98; f.vy = (f.vy + rand(-25, 25) * dt) * 0.98;
    f.x += f.vx * dt; f.y += f.vy * dt;
    if (!inView(f, 40, v)) { f.x = rand(v.x0, v.x1); f.y = rand(v.y0, v.y1); }
  }
}
function drawFlies(dk) {
  if (!flies.length) return;
  const fly = glowSprite('fly', [[0, 'rgb(230,255,130)'], [1, 'rgba(230,255,130,0)']]);
  worldTransform(); ctx.globalCompositeOperation = 'lighter';
  for (const f of flies) {
    ctx.globalAlpha = (0.5 + 0.5 * Math.sin(f.ph * 3)) * dk;
    ctx.drawImage(fly, f.x - 9, f.y - 9, 18, 18);
  }
  ctx.globalAlpha = 1;  ctx.globalCompositeOperation = 'source-over';
}

// ---------- moss bed, fog machine, stone cave, shade tree ----------
const drawMossBed = o => still(o, '', BED.rx + 8, BED.ry + 8, BED.ry + 10, () => drawMossBedNow(o));
function drawMossBedNow(o) {
  const c = ctx, rnd = seeded(o.seed || 0.61);
  c.fillStyle = '#0002'; c.beginPath(); c.ellipse(o.x + 4, o.y + 6, BED.rx, BED.ry, 0, 0, 7); c.fill();
  c.fillStyle = '#7a5a36'; c.beginPath(); c.ellipse(o.x, o.y, BED.rx, BED.ry, 0, 0, 7); c.fill(); // twig rim
  c.fillStyle = '#5c8f3a'; c.beginPath(); c.ellipse(o.x, o.y, BED.rx - 8, BED.ry - 7, 0, 0, 7); c.fill();
  for (let i = 0; i < 26; i++) {
    const a = rnd() * 6.28, d = Math.sqrt(rnd()) * 0.85;
    c.fillStyle = ['#6fa84a', '#4f7f30', '#88bf5c'][i % 3];
    c.beginPath(); c.arc(o.x + Math.cos(a) * (BED.rx - 10) * d, o.y + Math.sin(a) * (BED.ry - 9) * d, 4 + rnd() * 5, 0, 7); c.fill();
  }
  c.strokeStyle = '#5a3f22'; c.lineWidth = 2;
  for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28; c.beginPath(); c.moveTo(o.x + Math.cos(a) * (BED.rx - 3), o.y + Math.sin(a) * (BED.ry - 3)); c.lineTo(o.x + Math.cos(a + 0.3) * (BED.rx + 2), o.y + Math.sin(a + 0.3) * (BED.ry + 1)); c.stroke(); }
}
function drawFogMachine(o, time) {
  const c = ctx;
  c.fillStyle = '#0003'; c.beginPath(); c.roundRect(o.x - 16, o.y - 8, 34, 26, 5); c.fill();
  c.fillStyle = '#5d6b78'; c.beginPath(); c.roundRect(o.x - 18, o.y - 12, 34, 26, 5); c.fill();
  c.fillStyle = '#7e8d9a'; c.beginPath(); c.roundRect(o.x - 15, o.y - 10, 28, 9, 3); c.fill();
  c.fillStyle = '#3a454f'; c.beginPath(); c.arc(o.x - 1, o.y - 14, 6, 0, 7); c.fill(); // nozzle
  c.fillStyle = Math.sin(time * 4) > 0 ? '#7fe0ff' : '#3a8fb0'; c.beginPath(); c.arc(o.x + 9, o.y + 6, 2.5, 0, 7); c.fill();
}
const puffs = {};
function glowSprite(key, stops) { // a soft round glow as a bitmap, so it isn't a new gradient every frame
  if (puffs[key]) return puffs[key];
  const g = softCanvas(128, 128), rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, col] of stops) rg.addColorStop(at, col);
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128); return (puffs[key] = g.canvas);
}
function drawMist(o, time, dk) {
  const c = ctx, col = dk > 0.4 ? '190,215,255' : '255,255,255', puff = glowSprite('mist' + col, [[0, `rgba(${col},0.42)`], [0.5, `rgba(${col},0.2)`], [1, `rgba(${col},0)`]]);
  for (let i = 0; i < 14; i++) { // puffs drift out from the nozzle and fade
    const k = (time * 0.07 + i / 14) % 1, a = i * 2.39 + Math.sin(time * 0.2 + i) * 0.3, d = 12 + k * FOG_R;
    const x = o.x + Math.cos(a) * d, y = o.y - 14 + Math.sin(a) * d * 0.7, r = 26 + k * 56;
    c.globalAlpha = Math.sin(k * Math.PI); c.drawImage(puff, x - r, y - r, r * 2, r * 2);
  }
  c.globalAlpha = 1;
}
function drawCave(o, layer, a = 1) {
  if (layer === 'roof' && a < 0.98) return drawCaveNow(o, layer, a); // roof fading in or out
  still(o, layer + CAVE.r, CAVE.r * 1.1 + 14, CAVE.r + 8, CAVE.r * 1.1 + 14, () => drawCaveNow(o, layer, 1));
}
function drawCaveNow(o, layer, a = 1) {
  const c = ctx, r = CAVE.r, rnd = seeded(o.seed || 0.23);
  c.save(); c.translate(o.x, o.y);
  if (layer === 'floor') {
    c.fillStyle = '#0003'; c.beginPath(); c.ellipse(7, 9, r * 1.1, r * 0.95, 0, 0, 7); c.fill();
    c.fillStyle = '#3d3934'; c.beginPath(); c.ellipse(0, 0, r * 1.1, r * 0.95, 0, 0, 7); c.fill(); // cool stone floor
    c.fillStyle = '#4a4540'; for (let i = 0; i < 8; i++) { c.beginPath(); c.ellipse((rnd() - 0.5) * r * 1.4, (rnd() - 0.5) * r * 1.2, 8 + rnd() * 10, 5 + rnd() * 6, rnd() * 3, 0, 7); c.fill(); }
    c.restore(); return;
  }
  c.globalAlpha = a;
  c.fillStyle = '#6f6a63'; c.beginPath(); c.ellipse(0, 0, r * 1.1, r * 0.95, 0, 0, 7); c.fill();
  for (let i = 0; i < 9; i++) { // boulders piled into a dome
    const a2 = rnd() * 6.28, d = rnd() * 0.6;
    c.fillStyle = ['#8a847b', '#7b756d', '#9a948a'][i % 3];
    c.beginPath(); c.ellipse(Math.cos(a2) * r * d, Math.sin(a2) * r * d * 0.8 - 6, r * (0.28 + rnd() * 0.18), r * (0.22 + rnd() * 0.14), a2, 0, 7); c.fill();
  }
  c.fillStyle = '#b2aca1'; c.beginPath(); c.ellipse(-r * 0.25, -r * 0.4, r * 0.25, r * 0.12, -0.3, 0, 7); c.fill();
  c.fillStyle = '#1d1a16'; c.beginPath(); c.ellipse(0, r * 0.72, r * 0.42, r * 0.32, 0, Math.PI, 0); c.fill(); // the opening
  c.globalAlpha = 1;
  c.strokeStyle = '#57524b'; c.lineWidth = 4; c.beginPath(); c.ellipse(0, 0, r * 1.1, r * 0.95, 0, 0, 7); c.stroke();
  c.restore();
}
const drawTrunk = o => { const L = treeLook(o), m = L.R + Math.abs(L.lean) + 22; still(o, 'trunk', m, L.R * 0.7, L.R * 0.7 + 28, () => drawTrunkNow(o)); };
function drawTrunkNow(o) {
  const c = ctx, L = treeLook(o);
  c.fillStyle = '#0002'; c.beginPath(); c.ellipse(o.x + L.lean + 18, o.y + 24, L.R, L.R * 0.7, 0, 0, 7); c.fill(); // shade on the ground
  c.strokeStyle = '#4a3019'; c.lineWidth = 7; c.lineCap = 'round'; // roots
  for (const a of [0.4, 1.6, 2.7, 4.2, 5.5]) { c.beginPath(); c.moveTo(o.x, o.y + 8); c.lineTo(o.x + Math.cos(a) * L.R * 0.16, o.y + 8 + Math.sin(a) * L.R * 0.1); c.stroke(); }
  c.fillStyle = '#5a3c20'; c.beginPath(); c.ellipse(o.x, o.y + 8, L.R * 0.12, L.R * 0.08, 0, 0, 7); c.fill();
}
function drawTree(o, time) {
  const c = ctx, L = treeLook(o), cx = o.x + L.lean, cy = o.y - 10;
  const under = turtles.some(t => ((t.x - cx) / L.R) ** 2 + ((t.y - cy) / (L.R * 0.72)) ** 2 < 1);
  o.fade = lerp(o.fade ?? 1, under ? 0.5 : 0.95, 0.08); // see-through while someone naps underneath
  c.save(); c.globalAlpha = o.fade;
  const sway = Math.sin(time * 0.8 + o.x) * 2, m = L.R * 1.25 + Math.abs(L.lean) + 20;
  still(o, 'under', m, m, m, () => {
    const c = ctx;
    c.fillStyle = `hsl(${L.hue},${L.sat}%,${L.light - 8}%)`; // dark underside first
    for (const b of L.blobs) { c.beginPath(); c.arc(cx + b.x + 6, cy + b.y + 8, b.r, 0, 7); c.fill(); }
  });
  c.translate(sway, 0);
  still(o, 'top', m, m, m, () => {
    const c = ctx;
    for (const b of L.blobs) { c.fillStyle = `hsl(${L.hue},${L.sat}%,${b.l}%)`; c.beginPath(); c.arc(cx + b.x, cy + b.y, b.r, 0, 7); c.fill(); }
    c.fillStyle = `hsla(${L.hue + 8},${L.sat + 10}%,${L.light + 16}%,0.55)`; // sunlit tufts on top
    for (const t of L.tufts) { c.beginPath(); c.arc(cx + t.x, cy + t.y, t.r, 0, 7); c.fill(); }
    c.fillStyle = L.dotCol; // blossoms or fruit
    for (const d of L.dots) { c.beginPath(); c.arc(cx + d.x, cy + d.y, d.r, 0, 7); c.fill(); }
  });
  c.restore();
}

// ---------- wildlife attractors ----------
function drawBirdFeeder(o) {
  const c = ctx;
  c.fillStyle = '#0003'; c.beginPath(); c.ellipse(o.x + 3, o.y + 3, 14, 6, 0, 0, 7); c.fill();
  c.strokeStyle = '#6b4a2a'; c.lineWidth = 4; c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(o.x, o.y - 34); c.stroke(); // pole
  c.fillStyle = '#8a5f34'; c.beginPath(); c.roundRect(o.x - 18, o.y - 42, 36, 10, 3); c.fill(); // tray
  c.fillStyle = '#d9b46a'; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(o.x - 13 + i * 3.7, o.y - 41, 1.6, 0, 7); c.fill(); } // seeds
  c.fillStyle = '#a3462f'; c.beginPath(); c.moveTo(o.x - 22, o.y - 46); c.lineTo(o.x, o.y - 60); c.lineTo(o.x + 22, o.y - 46); c.closePath(); c.fill(); // roof
}
function drawBugHotel(o) {
  const c = ctx;
  c.fillStyle = '#0003'; c.beginPath(); c.ellipse(o.x + 3, o.y + 4, 20, 7, 0, 0, 7); c.fill();
  c.fillStyle = '#8a5f34'; c.beginPath(); c.roundRect(o.x - 18, o.y - 40, 36, 42, 3); c.fill();
  c.fillStyle = '#6b4526'; c.beginPath(); c.moveTo(o.x - 22, o.y - 38); c.lineTo(o.x, o.y - 54); c.lineTo(o.x + 22, o.y - 38); c.closePath(); c.fill();
  const rnd = seeded(o.seed || 0.3);
  for (let r2 = 0; r2 < 3; r2++) for (let k = 0; k < 3; k++) { // little rooms: holes, sticks and pinecones
    const x = o.x - 11 + k * 11, y = o.y - 31 + r2 * 12;
    c.fillStyle = ['#3a2512', '#c9a46a', '#7a5a36'][Math.floor(rnd() * 3)]; c.beginPath(); c.arc(x, y, 4.2, 0, 7); c.fill();
    c.fillStyle = '#1a1008'; c.beginPath(); c.arc(x, y, 1.6, 0, 7); c.fill();
  }
}
function drawLilies(o, time) {
  const c = ctx, rnd = seeded(0.77), n = up.lily * 4;
  for (let i = 0; i < n; i++) {
    const a = rnd() * 6.28, d = 0.25 + rnd() * 0.6, x = o.x + Math.cos(a) * POND.rx * d, y = o.y + Math.sin(a) * POND.ry * d, pr = 9 + rnd() * 8, bob = Math.sin(time + i) * 1.2;
    c.fillStyle = '#4f8f3a'; c.beginPath(); c.arc(x, y + bob, pr, 0.3, Math.PI * 2 - 0.1); c.lineTo(x, y + bob); c.fill();
    if (rnd() < 0.35) { c.fillStyle = '#f7c6d9'; c.beginPath(); c.arc(x + pr * 0.2, y + bob - 1, pr * 0.32, 0, 7); c.fill(); c.fillStyle = '#f5d76a'; c.beginPath(); c.arc(x + pr * 0.2, y + bob - 1, pr * 0.1, 0, 7); c.fill(); }
  }
}

// ---------- wildlife: just for looks (not saved) ----------
// butterflies by day, dragonflies and frogs once there's a pond, birds that hop about and flee from turtles
let bugs = [], frogs = [], birds = [], ladybugs = [];
function updateLife(dt, dk) {
  const day = dk < 0.4, pond = objOf('pond');
  const bushes = objs.filter(o => o.kind === 'deco' && o.type === 'bbush'), hotel = objOf('bughotel');
  const flowers = [...bushes, ...bushes, ...objs.filter(o => o.kind === 'deco' && (o.type === 'flowers' || o.type === 'bush'))]; // butterflies favour their bushes
  const hover = pond || hotel; // dragonflies patrol the pond, or the bug hotel if there's no pond
  const wantB = day ? 2 + bushes.length * 3 : 0, wantD = day && hover ? (pond ? 1 : 0) + up.bugs * 2 : 0;
  const nB = bugs.filter(b => !b.drag).length, nD = bugs.length - nB;
  if (nB < wantB) bugs.push({ x: rand(40, YW - 40), y: rand(40, YH - 40), vx: 0, vy: 0, t: rand(0, 9), hue: [330, 45, 200, 280, 20][Math.floor(rand(0, 5))], tgt: null });
  if (nD < wantD) bugs.push({ drag: true, x: hover.x, y: hover.y, vx: 0, vy: 0, t: rand(0, 9), hue: rand(150, 200), tgt: null, hold: 0 });
  if (nB > wantB || nD > wantD) bugs = bugs.filter(b => (b.drag ? nD <= wantD : nB <= wantB)); // night: they all go home
  for (const b of bugs) {
    b.t += dt;
    if (b.drag) { // dart, hover, dart
      if (!hover) { b.gone = true; continue; }
      const hr = pond ? POND.rx * 1.1 : 140, hry = pond ? POND.ry * 1.1 : 100;
      if ((b.hold -= dt) <= 0 || !b.tgt) { b.tgt = { x: hover.x + rand(-1, 1) * hr, y: hover.y + rand(-1, 1) * hry }; b.hold = rand(0.6, 2); }
      b.x = lerp(b.x, b.tgt.x, Math.min(1, dt * 5)); b.y = lerp(b.y, b.tgt.y, Math.min(1, dt * 5));
    } else { // flutter toward a flower or a random spot
      if (!b.tgt || dist(b, b.tgt) < 12 || Math.random() < dt * 0.1) {
        const f = flowers.length && Math.random() < 0.6 ? flowers[Math.floor(rand(0, flowers.length))] : null;
        b.tgt = f ? { x: f.x, y: f.y - 8 } : { x: rand(40, YW - 40), y: rand(40, YH - 40) };
      }
      const a = Math.atan2(b.tgt.y - b.y, b.tgt.x - b.x);
      b.vx = lerp(b.vx, Math.cos(a) * 45 + Math.sin(b.t * 7) * 30, dt * 2); b.vy = lerp(b.vy, Math.sin(a) * 45 + Math.cos(b.t * 5) * 30, dt * 2);
      b.x += b.vx * dt; b.y += b.vy * dt;
    }
  }
  bugs = bugs.filter(b => !b.gone);
  // ladybugs crawl around the bug hotel
  const wantL = hotel ? up.bugs * 3 : 0;
  while (ladybugs.length < wantL) ladybugs.push({ x: hotel.x + rand(-40, 40), y: hotel.y + rand(-20, 40), a: rand(0, 7), t: rand(0, 5) });
  if (ladybugs.length > wantL) ladybugs.length = wantL;
  for (const l of ladybugs) {
    l.t += dt; l.a += rand(-2, 2) * dt;
    if (dist(l, hotel) > 90) l.a = Math.atan2(hotel.y + 20 - l.y, hotel.x - l.x);
    l.x += Math.cos(l.a) * 9 * dt; l.y += Math.sin(l.a) * 9 * dt;
  }
  // frogs sit at the pond edge, hop away from turtles, croak at night
  const wantF = pond ? 1 + up.lily * 2 : 0;
  while (frogs.length < wantF) { const a = rand(0, 7); frogs.push({ a, ...wld(pond, Math.cos(a) * POND.rx * 1.05, Math.sin(a) * POND.ry * 1.05), hop: 0, from: null, to: null, croak: rand(2, 8), face: a }); }
  if (frogs.length > wantF) frogs.length = wantF;
  for (const f of frogs) {
    if (f.hop > 0) {
      f.hop = Math.max(0, f.hop - dt * 2.2); const k = 1 - f.hop;
      f.x = lerp(f.from.x, f.to.x, k); f.y = lerp(f.from.y, f.to.y, k) - Math.sin(k * Math.PI) * 18;
      if (!f.hop) emit(f.x, f.y, 'ripple');
      continue;
    }
    const scared = turtles.some(t => dist(t, f) < t.S + 40);
    if (scared || Math.random() < dt * 0.05) { // hop somewhere else round the pond
      f.a += rand(0.6, 1.6) * (Math.random() < 0.5 ? -1 : 1);
      f.from = { x: f.x, y: f.y }; f.to = wld(pond, Math.cos(f.a) * POND.rx * 1.05, Math.sin(f.a) * POND.ry * 1.05);
      f.face = Math.atan2(f.to.y - f.y, f.to.x - f.x); f.hop = 1;
    }
    if (dk > 0.5 && (f.croak -= dt) <= 0) { f.croak = rand(4, 12); emit(f.x, f.y - 8, 'note'); if (snd.soundMode() === 2) sfx('croak', f); }
  }
  // birds land, peck, and fly off when a turtle gets close
  const bf = objOf('birdfeeder'), wantBird = day ? 1 + (bf ? up.birds * 2 : 0) : 0;
  if (birds.length < wantBird && Math.random() < dt * (bf ? 0.15 : 0.03)) { // without a feeder a bird only drops by now and then
    const side = Math.random() < 0.5 ? -60 : YW + 60, nearFeeder = bf && Math.random() < 0.75;
    const to = nearFeeder ? { x: clamp(bf.x + rand(-60, 60), 30, YW - 30), y: clamp(bf.y + rand(-10, 50), 30, YH - 30) } : { x: rand(60, YW - 60), y: rand(60, YH - 60) };
    birds.push({ x: side, y: to.y - 120, to, fly: true, peck: 0, t: 0, face: side < 0 ? 0 : Math.PI, hue: [25, 10, 210][Math.floor(rand(0, 3))] });
  }
  for (const b of birds) {
    b.t += dt;
    if (b.fly) {
      const a = Math.atan2(b.to.y - b.y, b.to.x - b.x), d = dist(b, b.to);
      b.face = a; b.x += Math.cos(a) * Math.min(d, 160 * dt); b.y += Math.sin(a) * Math.min(d, 160 * dt);
      if (d < 2) { if (b.leaving) b.gone = true; else b.fly = false; }
      continue;
    }
    b.peck = Math.max(0, b.peck - dt);
    if (Math.random() < dt * 0.8) b.peck = 0.3;
    if (Math.random() < dt * 0.4) { const a = rand(0, 7); b.to = { x: clamp(b.x + Math.cos(a) * 18, 30, YW - 30), y: clamp(b.y + Math.sin(a) * 18, 30, YH - 30) }; b.face = a; b.x = b.to.x; b.y = b.to.y; }
    if (!day || turtles.some(t => dist(t, b) < t.S + 50) || b.t > 40) { // away!
      if (day && Math.random() < 0.04 + 0.06 * up.birds && loot.treasures.length <= MAX_DROPS) dropTreasure({ x: b.x, y: b.y }, 'critters'); // a feather or a bug
      b.fly = true; b.leaving = true; b.to = { x: b.x + (b.x < YW / 2 ? -1 : 1) * 500, y: b.y - 300 };
    }
  }
  birds = birds.filter(b => !b.gone);
}
function drawGroundLife(v) {
  const c = ctx;
  for (const l of ladybugs) {
    if (!inView(l, 10, v)) continue;
    c.save(); c.translate(l.x, l.y); c.rotate(l.a);
    c.fillStyle = '#d8342a'; c.beginPath(); c.ellipse(0, 0, 3.4, 2.8, 0, 0, 7); c.fill();
    c.fillStyle = '#1a1a1a'; c.beginPath(); c.arc(3, 0, 1.4, 0, 7); c.arc(-0.5, -1.1, 0.7, 0, 7); c.arc(-0.5, 1.1, 0.7, 0, 7); c.fill();
    c.restore();
  }
  for (const f of frogs) {
    if (!inView(f, 20, v)) continue;
    c.save(); c.translate(f.x, f.y); c.rotate(f.face + Math.PI / 2);
    c.fillStyle = '#0002'; c.beginPath(); c.ellipse(1, 3, 8, 7, 0, 0, 7); c.fill();
    c.fillStyle = '#5c9a3a'; c.beginPath(); c.ellipse(0, 0, 7, 8, 0, 0, 7); c.fill();
    c.fillStyle = '#4a7f2e'; c.beginPath(); c.ellipse(-6, 4, 3.5, 5, -0.4, 0, 7); c.ellipse(6, 4, 3.5, 5, 0.4, 0, 7); c.fill();
    c.fillStyle = '#e8f0c0'; c.beginPath(); c.arc(-3, -6, 2.6, 0, 7); c.arc(3, -6, 2.6, 0, 7); c.fill();
    c.fillStyle = '#111'; c.beginPath(); c.arc(-3, -6.4, 1.3, 0, 7); c.arc(3, -6.4, 1.3, 0, 7); c.fill();
    c.restore();
  }
  for (const b of birds) if (!b.fly && inView(b, 20, v)) drawBird(b);
}
function drawBird(b) {
  const c = ctx, body = `hsl(${b.hue},35%,${b.hue > 100 ? 45 : 38}%)`;
  c.save(); c.translate(b.x, b.y); c.rotate(b.face);
  if (!b.fly) { c.fillStyle = '#0002'; c.beginPath(); c.ellipse(1, 3, 7, 4, 0, 0, 7); c.fill(); }
  c.fillStyle = body;
  if (b.fly) { const w = Math.sin(b.t * 22) * 9; c.beginPath(); c.ellipse(-1, -4 - w * 0.4, 4, 9, -0.3, 0, 7); c.ellipse(-1, 4 + w * 0.4, 4, 9, 0.3, 0, 7); c.fill(); }
  c.beginPath(); c.ellipse(0, 0, 7, 4.5, 0, 0, 7); c.fill(); // body
  c.beginPath(); c.moveTo(-6, 0); c.lineTo(-11, -3); c.lineTo(-11, 3); c.closePath(); c.fill(); // tail
  const hx = b.peck > 0 ? 8 : 6;
  c.beginPath(); c.arc(hx, 0, 3.4, 0, 7); c.fill();
  c.fillStyle = '#e8a63a'; c.beginPath(); c.moveTo(hx + 3, -1); c.lineTo(hx + 6, 0); c.lineTo(hx + 3, 1); c.closePath(); c.fill();
  c.fillStyle = '#111'; c.beginPath(); c.arc(hx + 1, -1.6, 0.8, 0, 7); c.arc(hx + 1, 1.6, 0.8, 0, 7); c.fill();
  c.restore();
}
function drawAirLife(v) {
  const c = ctx;
  for (const b of bugs) {
    if (!inView(b, 20, v)) continue;
    if (b.drag) {
      c.save(); c.translate(b.x, b.y); c.rotate(Math.atan2(b.tgt.y - b.y, b.tgt.x - b.x));
      c.strokeStyle = `hsl(${b.hue},70%,40%)`; c.lineWidth = 2; c.beginPath(); c.moveTo(-10, 0); c.lineTo(5, 0); c.stroke();
      c.fillStyle = '#e6f6ff88'; const fl = Math.sin(b.t * 60) * 0.3;
      for (const [x, s] of [[1, 1], [1, -1], [-2, 1], [-2, -1]]) { c.beginPath(); c.ellipse(x, s * 5, 2.2, 6, s * (0.3 + fl), 0, 7); c.fill(); }
      c.restore();
    } else {
      const f = Math.abs(Math.sin(b.t * 14)) * 0.8 + 0.2, col = `hsl(${b.hue},80%,62%)`;
      c.save(); c.translate(b.x, b.y); c.scale(1.7, 1.7);
      c.fillStyle = '#0001'; c.beginPath(); c.ellipse(4, 14, 4, 2, 0, 0, 7); c.fill(); // shadow on the ground
      c.fillStyle = col;
      c.beginPath(); c.ellipse(-3 * f, -1, 4 * f, 4.5, -0.3, 0, 7); c.ellipse(3 * f, -1, 4 * f, 4.5, 0.3, 0, 7); c.fill();
      c.beginPath(); c.ellipse(-2.4 * f, 3, 3 * f, 3, 0.3, 0, 7); c.ellipse(2.4 * f, 3, 3 * f, 3, -0.3, 0, 7); c.fill();
      c.strokeStyle = '#2a2a2a'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, -4); c.lineTo(0, 5); c.stroke();
      c.restore();
    }
  }
  for (const b of birds) if (b.fly && inView(b, 30, v)) drawBird(b);
}

// ---------- loot: treasure drops, collection book, daily gift, daily jobs ----------
// Treasures turn up in the yard every few hours (up to 3 wait for you while you're away). Each is a find for
// the collection book; finishing a set unlocks a decoration you can't buy. Nothing is lost by skipping a day.
const SETS = [
  { k: 'beach', name: 'Beach finds', reward: 'castle', items: [
    ['shell', '🐚', 'Spiral shell', 'Sea snails make their shells a little bigger every year.', 1],
    ['glass', '💠', 'Sea glass', 'Broken glass turns smooth and frosty after years of tumbling in the waves.', 2],
    ['bottle', '🍾', 'Message in a bottle', 'Some bottles float across whole oceans before washing up.', 3],
    ['starfish', '⭐', 'Starfish', 'A starfish can grow back a lost arm!', 2],
    ['pearl', '⚪', 'Pearl', 'Pearls grow inside oysters, layer by layer, around a tiny grain of sand.', 3]] },
  { k: 'gems', name: 'Sparkly gems', reward: 'crystal', items: [
    ['gem', '💎', 'Sparkly gem', 'Diamonds are the hardest natural thing on Earth.', 2],
    ['orb', '🔮', 'Crystal orb', 'Crystals grow slowly as tiny pieces stack up in neat patterns.', 2],
    ['ring', '💍', 'Lost ring', 'Someone must be missing this! Gold never rusts.', 3],
    ['crown', '👑', 'Tiny crown', 'Fit for the king or queen of the turtle yard.', 3],
    ['coins', '💰', 'Coin pouch', 'The oldest coins ever found are over 2,600 years old.', 1]] },
  { k: 'nature', name: 'Nature treasures', reward: 'statue', items: [
    ['bone', '🦴', 'Old bone', 'Fossils are bones that slowly turned to stone over millions of years.', 2],
    ['snail', '🐌', 'Snail shell', 'Painted turtles love snacking on snails. Crunchy!', 1],
    ['leaf', '🍂', 'Golden leaf', 'Leaves turn gold in autumn when trees stop making their green color.', 1],
    ['acorn', '🌰', 'Acorn', 'A tiny acorn can grow into a giant oak tree.', 1],
    ['shroom', '🍄', 'Lucky mushroom', 'Mushrooms aren\'t plants. They\'re fungi!', 2]] },
  { k: 'flowers', name: 'Flower petals', reward: 'wishtree', items: [
    ['blossom', '🌸', 'Cherry blossom', 'Cherry trees bloom for only about a week each spring.', 1],
    ['sunflower', '🌻', 'Sunflower', 'Young sunflowers turn to follow the sun across the sky.', 1],
    ['rose', '🌹', 'Rose', 'Roses are cousins of apples and strawberries.', 2],
    ['clover', '🍀', 'Four-leaf clover', 'Only about 1 in 5,000 clovers has four leaves. Lucky!', 3],
    ['hibiscus', '🌺', 'Hibiscus', 'Lots of turtles love munching hibiscus flowers.', 2]] },
  { k: 'critters', name: 'Critter friends', reward: 'frogstatue', items: [
    ['ladybug', '🐞', 'Ladybug', 'Ladybugs eat tiny bugs that hurt plants, so gardeners love them.', 1],
    ['bee', '🐝', 'Bumblebee', 'Bees do a little dance to tell their friends where the flowers are.', 2],
    ['caterpillar', '🐛', 'Caterpillar', 'Every caterpillar is a butterfly in training.', 1],
    ['cricket', '🦗', 'Cricket', 'Crickets chirp by rubbing their wings together.', 2],
    ['butterfly', '🦋', 'Butterfly wing', 'Butterflies taste with their feet!', 3]] },
  { k: 'toys', name: 'Lost & found', reward: 'flag', items: [
    ['dice', '🎲', 'Lucky dice', 'Opposite sides of a dice always add up to 7.', 1],
    ['teddy', '🧸', 'Teddy bear', 'Teddy bears are named after a US president, Teddy Roosevelt.', 3],
    ['balloon', '🎈', 'Balloon', 'A balloon rubbed on your hair can stick to a wall.', 1],
    ['key', '🔑', 'Old key', 'What could it open? Nobody knows…', 2],
    ['compass', '🧭', 'Compass', 'A compass needle always points north.', 2]] },
];
const ITEMS = {};
for (const s of SETS) for (const [id, icon, name, fact, rar] of s.items) ITEMS[id] = { id, icon, name, fact, rar, set: s.k };
const RARITY = { 1: 'Common', 2: 'Uncommon', 3: 'Rare' };
const DROP_EVERY = 3 * 3600e3, MAX_DROPS = 3, MILESTONES = { 7: 50, 30: 200, 100: 500 };
let loot = { last: 0, treasures: [], found: {}, sets: [], visits: 0, day: '', gift: null, jobs: null, powers: {}, boostUntil: 0, parcels: [], mailSeen: [], starsOut: [] };
let pendingReward = null;

// Most finds only turn up once the yard has the right thing from the shop in it. The game never says which:
// buying things is how you find out. One common per set needs nothing, so every set gets started.
// Placed things and yard upgrades count for the yard you're in; toys count everywhere.
// Each gate says how many of that thing the yard has (0 = locked). More of it means that find turns up more
// often: every extra decoration of the kind, wildlife level or size upgrade adds half again (up to 4x).
const decoN = type => objs.filter(o => o.kind === 'deco' && o.type === type).length;
const objN = kind => (objOf(kind) ? 1 + (up.size[kind] || 0) : 0); // a placed thing, plus any size upgrades
const GATES = {
  glass: () => decoN('shell'),              // seashell decoration
  starfish: () => objN('sandrock'),         // sandstone rock
  bottle: () => objN('pond'),
  pearl: () => Math.max(0, up.bowl - 1),    // fountain, grand fountain
  gem: () => decoN('lantern'),
  orb: () => objN('fog'),
  ring: () => up.birds,                     // bird feeder: magpies love shiny things
  crown: () => objN('cave'),
  bone: () => objN('mud'),
  leaf: () => decoN('bush'),
  acorn: () => decoN('tree'),
  shroom: () => decoN('mushrooms'),
  sunflower: () => objN('lamp'),
  rose: () => decoN('flowers'),
  clover: () => objN('mossrock'),
  hibiscus: () => up.lily,                  // lily pads
  bee: () => decoN('bbush'),
  caterpillar: () => up.garden,
  cricket: () => objN('log'),
  butterfly: () => up.bugs,                 // bug hotel
  balloon: () => objN('slide'),
  key: () => objN('hut'),
  compass: () => objN('lookout'),
  teddy: () => (up.toys.includes('bell') ? 1 : 0),
};
const gateN = id => (GATES[id] ? GATES[id]() || 0 : 1);
const canFind = id => gateN(id) > 0;
const gateBoost = id => Math.min(4, 1 + 0.5 * (gateN(id) - 1));
const findable = () => Object.keys(ITEMS).filter(canFind);

// pick a find: commons are likelier; things you don't have yet get a little boost
function rollItem(setKey, minRar = 0) {
  const ok = Object.values(ITEMS).filter(it => (!setKey || it.set === setKey) && canFind(it.id));
  let pool = ok.filter(it => it.rar >= minRar);
  if (!pool.length) pool = ok.filter(it => it.rar === Math.max(...ok.map(x => x.rar))); // nothing that rare unlocked yet: the rarest it can be
  const w = it => ({ 1: 6, 2: 3, 3: 1 }[it.rar]) * (loot.found[it.id] ? 1 : 1.6) * gateBoost(it.id);
  let r = Math.random() * pool.reduce((a, it) => a + w(it), 0);
  for (const it of pool) if ((r -= w(it)) <= 0) return it.id;
  return pool[0].id;
}
function dropTreasure(at, setKey) { // somewhere open in the yard (or right where a bird took off)
  if (TRAILER) return; // keep trailer shots free of treasure sparkles
  for (let tries = 0; tries < 25; tries++) {
    const p = at || { x: rand(60, YW - 60), y: rand(60, YH - 60) };
    if (!at && (inPond(p) || dist(p, bowl) < bowl.r + 25 || objs.some(o => o.kind !== 'deco' && dist(o, p) < hitR(o) + 20))) continue;
    keepInYard(p);
    loot.treasures.push({ x: p.x, y: p.y, id: rollItem(setKey) });
    return true;
  }
  return false;
}
function lootTick(now) {
  if (!loot.last) loot.last = now - DROP_EVERY; // first one right away
  let n = 0;
  while (now - loot.last >= DROP_EVERY) { loot.last += DROP_EVERY; if (loot.treasures.length < MAX_DROPS && dropTreasure(null, Math.random() < 0.2 * up.bugs ? 'critters' : null)) n++; }
  if (n) { say(`✨ ${n > 1 ? n + ' treasures' : 'A treasure'} turned up in the yard! Find ${n > 1 ? 'them' : 'it'} and tap`, 3500); save(); }
}
function addFind(id) { // returns true if it's new
  const isNew = !loot.found[id];
  loot.found[id] = (loot.found[id] || 0) + 1;
  const set = SETS.find(s => s.k === ITEMS[id].set);
  if (isNew && !loot.sets.includes(set.k) && set.items.every(([i]) => loot.found[i])) { loot.sets.push(set.k); pendingReward = set; }
  renderPills(); renderPowers();
  return isNew;
}
function collectTreasure(tr) {
  loot.treasures = loot.treasures.filter(x => x !== tr);
  const it = ITEMS[tr.id], isNew = addFind(tr.id), got = isNew ? 3 : 6; // doubles turn into extra stars
  earn(got, tr.x, tr.y - 20); emit(tr.x, tr.y, 'sparkle', 14); buzz([20, 40, 20]); snd.play('treasure');
  job('treasure');
  showFind(it.icon, it.name, isNew ? `New for your book! · ${RARITY[it.rar]}` : `You have ${loot.found[it.id]} of these · +${got} ⭐`, it.fact);
  save();
}
function openGift() {
  const g = loot.gift; loot.gift = null;
  const big = MILESTONES[loot.visits], got = big || Math.round(rand(8, 16) + Math.min(10, loot.visits * 0.3));
  earn(got, g.x, g.y - 30); emit(g.x, g.y, 'sparkle', 18); buzz([20, 40, 20, 40, 20]); snd.play('gift');
  let line = `+${got} ⭐`, it = null;
  if (big || Math.random() < 0.35) { // sometimes there's a find inside (milestone gifts: always a rare one)
    it = ITEMS[rollItem(null, big ? 3 : 0)];
    const isNew = addFind(it.id);
    line += ` and ${it.icon} ${it.name}${isNew ? ' (new!)' : ''}`;
  }
  showFind('🎁', big ? `Visit #${loot.visits} gift!` : 'Mystery gift!', line, it ? it.fact : `Come back tomorrow for another gift. You've visited ${loot.visits} day${loot.visits > 1 ? 's' : ''}!`);
  save();
}
const findEl = document.getElementById('find');
function showFind(icon, title, tag, fact) {
  findEl.querySelector('.big').textContent = icon;
  findEl.querySelector('.title').textContent = title;
  findEl.querySelector('.tag').textContent = tag;
  findEl.querySelector('.fact').textContent = fact;
  findEl.hidden = false;
}
findEl.querySelector('button').onclick = () => {
  findEl.hidden = true;
  if (!pendingReward) return;
  const set = pendingReward, d = DECOS[set.reward]; pendingReward = null;
  earn(50, cam.x, cam.y); snd.play('fanfare');
  const P = POWERS[set.k];
  showFind(d.icon, `${set.name} complete!`, `+50 ⭐ and a ${d.name}, with the power ${P.icon} ${P.name}!`, `${P.desc} Tap the yard to choose where the ${d.name} goes: it works in the yard it's in.`);
  const o = newObj('deco'); o.type = set.reward; o.seed = Math.random(); startPlacing(o);
};
function drawLoot(time, v) {
  const c = ctx, sz = Math.max(30, 22 / cam.z);
  for (const t of loot.treasures) {
    if (!inView(t, sz * 2, v)) continue;
    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + t.y * 0.1), gr = sz * (1.1 + 0.3 * pulse); // soft golden glow so it's easy to spot
    const glow = c.createRadialGradient(t.x, t.y, 0, t.x, t.y, gr);
    glow.addColorStop(0, `rgba(255,230,120,${0.45 + 0.25 * pulse})`); glow.addColorStop(1, 'rgba(255,230,120,0)');
    c.fillStyle = glow; c.beginPath(); c.arc(t.x, t.y, gr, 0, 7); c.fill();
    c.fillStyle = '#b49a64'; c.beginPath(); c.ellipse(t.x, t.y + sz * 0.25, sz * 0.75, sz * 0.32, 0, 0, 7); c.fill(); // little dug-up mound
    c.fillStyle = '#cdb47e'; c.beginPath(); c.ellipse(t.x - sz * 0.15, t.y + sz * 0.15, sz * 0.4, sz * 0.15, 0, 0, 7); c.fill();
    const tw = Math.sin(time * 4 + t.x * 0.1);
    drawEmoji(c, '✨', t.x, t.y - sz * 0.35, sz * (1 + 0.2 * tw));
  }
  const g = loot.gift;
  if (g && inView(g, 50, v)) {
    const gs = Math.max(34, 24 / cam.z), hop = Math.abs(Math.sin(time * 3)) * gs * 0.2;
    c.fillStyle = '#0003'; c.beginPath(); c.ellipse(g.x, g.y + gs * 0.35, gs * 0.45 * (1 - hop / gs), gs * 0.15, 0, 0, 7); c.fill();
    drawEmoji(c, '🎁', g.x, g.y - hop, gs);
  }
  for (const pc of loot.parcels) { // care packages from friends, with who sent them
    if (pc.x === undefined) placeParcel(pc);
    if (!inView(pc, 60, v)) continue;
    const P = pc.stars ? STAR_BOX : PKG[pc.tier || 0], gs = Math.max(34, 24 / cam.z) * P.size, hop = Math.abs(Math.sin(time * 2.6 + pc.x)) * gs * 0.15;
    if (P.glow) { // big and grand boxes shine so they're easy to spot
      const pulse = 0.5 + 0.5 * Math.sin(time * 3 + pc.x), gr = gs * (0.9 + 0.25 * pulse) * P.glow;
      const glow = c.createRadialGradient(pc.x, pc.y, 0, pc.x, pc.y, gr);
      glow.addColorStop(0, `rgba(255,220,110,${0.35 + 0.25 * pulse})`); glow.addColorStop(1, 'rgba(255,220,110,0)');
      c.fillStyle = glow; c.beginPath(); c.arc(pc.x, pc.y, gr, 0, 7); c.fill();
    }
    c.fillStyle = '#0003'; c.beginPath(); c.ellipse(pc.x, pc.y + gs * 0.35, gs * 0.45 * (1 - hop / gs), gs * 0.15, 0, 0, 7); c.fill();
    drawEmoji(c, '📦', pc.x, pc.y - hop, gs);
    if (pc.stars) drawEmoji(c, '⭐', pc.x, pc.y - hop - gs * 0.55, gs * 0.6);
    if (P.glow > 1) drawEmoji(c, '✨', pc.x + gs * 0.4, pc.y - hop - gs * 0.4, gs * 0.45);
    const sp = textSprite(`${P.tag}from ${pc.name}`, '700 24px system-ui, sans-serif', '#fff', '#0009', 6), k = Math.max(11, 9 / cam.z) / 24; // one sprite, scaled with the zoom
    c.drawImage(sp.cv, pc.x - sp.w * k / 2, pc.y + gs * 0.72 - sp.h * k / 2, sp.w * k, sp.h * k);
  }
}

// ---------- powers: every set unlocks a one-tap ability for the whole yard ----------
// Finishing a set earns its reward decoration; placing that decoration in a yard switches the power on there.
// Powers recharge in 3 hours; spending a spare duplicate find from that set takes 30 minutes off.
const POWER_RECHARGE = 3 * 3600e3, SPARE_CUT = 30 * 60e3;
const POWERS = {
  beach: { icon: '🧹', name: 'Tidy Tide', desc: 'Scoops every poop, washes muddy turtles and fills the water.', run() {
    const n = poops.length; poops.forEach(q => emit(q.x, q.y, 'sparkle', 4)); poops = [];
    for (const t of turtles) { t.st.clean = 100; if (t.mud > 0) { t.mud = 0; emit(t.x, t.y, 'drop', 6); } }
    bowl.level = 1; bowl.fill = 1;
    if (n) job('scoop', null, n);
    return n ? `Sparkling clean! ${n} mess${n > 1 ? 'es' : ''} gone` : 'Everything sparkles!';
  } },
  nature: { icon: '🍽️', name: 'Forest Feast', desc: 'Fills every turtle right up.', run() {
    for (const t of turtles) { t.st.hunger = 100; t.st.happy = clamp(t.st.happy + 5, 0, 100); emit(t.x, t.y, 'crumb', 8); }
    return 'A feast for everyone!';
  } },
  flowers: { icon: '💚', name: 'Happy Bloom', desc: 'Everyone happy, and nobody lonely.', run() {
    for (const t of turtles) { t.st.happy = 100; t.st.social = 100; emit(t.x, t.y - t.S, 'heart', 3); }
    return 'Love is in the air!';
  } },
  critters: { icon: '🌙', name: 'Lullaby', desc: 'Everyone rested and toasty warm.', run() {
    for (const t of turtles) { t.st.energy = 100; t.st.warm = 100; emit(t.x, t.y - t.S, 'note', 2); }
    return 'Everyone feels rested!';
  } },
  gems: { icon: '⭐', name: 'Star Shower', desc: 'Double stars from everything for 10 minutes.', run() {
    loot.boostUntil = Date.now() + 10 * 60e3;
    return 'Double stars for 10 minutes!';
  } },
  toys: { icon: '🔍', name: 'Treasure Sense', desc: 'A new treasure appears right now.', run() {
    dropTreasure({ x: clamp(cam.x + rand(-120, 120), 60, YW - 60), y: clamp(cam.y + rand(-120, 120), 60, YH - 60) });
    return 'A treasure appeared nearby! ✨';
  } },
};
const setFinds = k => SETS.find(s => s.k === k).items.filter(([id]) => loot.found[id]).length;
const rewardOf = k => SETS.find(s => s.k === k).reward;
const powerOfDeco = type => SETS.find(s => s.reward === type)?.k;
const powerHere = k => objs.some(o => o.kind === 'deco' && o.type === rewardOf(k)); // its decoration is in this yard
const powerCooldown = () => POWER_RECHARGE;
const powerLeft = k => Math.max(0, (loot.powers[k] || 0) + powerCooldown(k) - Date.now()); // ms until ready
const spares = k => SETS.find(s => s.k === k).items.reduce((a, [id]) => a + Math.max(0, (loot.found[id] || 0) - 1), 0);
function usePower(k) {
  const P = POWERS[k];
  if (powerLeft(k) > 0) {
    const left = fmtTime(powerLeft(k) / 1000), sp = spares(k);
    if (!sp) return say(`${P.icon} ${P.name} recharges in ${left}. Each spare duplicate find takes ${SPARE_CUT / 60e3} min off`, 3500);
    return askConfirm(`${P.icon} Speed up ${P.name}?`, `It's ready in ${left}. Use one of your ${sp} spare duplicate find${sp > 1 ? 's' : ''} to take ${SPARE_CUT / 60e3} min off?`, '✨ Speed up', () => {
      const set = SETS.find(s => s.k === k), id = set.items.map(([i]) => i).filter(i => (loot.found[i] || 0) > 1).sort((a, b) => ITEMS[a].rar - ITEMS[b].rar)[0]; // spend the commonest spare
      if (!id || !powerLeft(k)) return; // it may have finished while the question was open
      loot.found[id]--; loot.powers[k] -= SPARE_CUT; save(); renderPowers(); renderPills();
      const now = powerLeft(k);
      say(`✨ ${P.name} ${now ? `is ready in ${fmtTime(now / 1000)}` : 'is ready'}! (used a spare ${ITEMS[id].icon} ${ITEMS[id].name})`, 3000); snd.play('job');
    });
  }
  loot.powers[k] = Date.now();
  const msg = P.run();
  emit(cam.x, cam.y, 'sparkle', 24); snd.play('gift'); buzz([20, 40, 20]);
  say(`${P.icon} ${P.name}! ${msg}`, 3000);
  job('power'); save(); renderPowers();
}
function renderPowers() { } // charge is drawn on each set decoration in the yard (see drawDeco)

// ---------- daily jobs: five tasks a day for bonus stars ----------
// g = group (at most one job per group a day), on = the event it counts (default: its own k),
// d = count each turtle only once, state = checked every second instead of counted, ok = only offered when possible.
// n can depend on c, the number of turtles in the yard.
const JOBS = [
  { k: 'pet', g: 'pet', n: () => 15, text: n => `Pet your turtles ${n} times` },
  { k: 'petOne', g: 'pet', n: () => 6, text: (n, w) => `Pet ${w} ${n} times` },
  { k: 'petAll', g: 'pet', on: 'pet', d: true, n: c => c, text: n => `Pet all ${n} of your turtles 💕`, ok: c => c >= 2 },
  { k: 'snack', g: 'food', n: () => 12, text: n => `Drop ${n} snacks` },
  { k: 'berryAll', g: 'food', on: 'berry', d: true, n: c => Math.min(c, 4), text: n => `Feed berries 🍓 to ${n} different turtles`, ok: c => c >= 2 },
  { k: 'berry', g: 'food', n: () => 4, text: n => `Turtles finish ${n} berries 🍓`, ok: c => c < 2 },
  { k: 'eat', g: 'food', n: c => Math.min(6 + c * 2, 14), text: n => `Turtles finish ${n} meals` },
  { k: 'harvest', g: 'food', n: () => 4, text: n => `Turtles eat ${n} things from the garden 🥬`, ok: () => up.garden && !!objOf('garden') },
  { k: 'scoop', g: 'clean', n: c => Math.min(4 + c * 2, 12), text: n => `Scoop ${n} poops` },
  { k: 'wash', g: 'clean', n: () => 2, text: n => `Wash ${n} muddy turtles 🛁`, ok: () => !!objOf('mud') },
  { k: 'play', g: 'play', n: () => 25, text: n => `Turtles nudge the toy ${n} times` },
  { k: 'playAll', g: 'play', on: 'play', d: true, n: c => Math.min(c, 4), text: n => `${n} different turtles play with the toy`, ok: c => c >= 2 },
  { k: 'slide', g: 'play', n: () => 3, text: n => `Turtles go down the slide ${n} times 🛝`, ok: () => !!objOf('slide') },
  { k: 'call', g: 'call', n: () => 5, text: n => `Call a turtle over ${n} times` },
  { k: 'treasure', g: 'treasure', n: () => 1, text: () => 'Find a treasure ✨', ok: () => loot.treasures.length > 0 },
  { k: 'happyAll', g: 'mood', state: t => t.st.happy >= 80, n: () => 1, text: () => 'Get every turtle to 80+ happiness at once 😊' },
  { k: 'fullAll', g: 'mood', state: t => t.st.hunger >= 85, n: () => 1, text: () => 'Get every turtle full (85+ food) at once 🍽️' },
  { k: 'paint', g: 'yard', n: () => 40, text: n => `Paint ${n} squares of ground 🖌️`, ok: () => up.brushes.some(b => b !== 'sand') },
  { k: 'power', g: 'yard', n: () => 1, text: () => 'Use a set decoration\'s power ✨', ok: () => SETS.some(s => powerHere(s.k)) },
  { k: 'package', g: 'yard', n: () => 1, text: () => 'Send a friend a care package 📦', ok: () => friends.length > 0 },
];
const JOB_COUNT = 5, JOB_STARS = 20, JOBS_BONUS = 50;
function newJobs(list = []) { // pass today's jobs to top them up instead of starting over
  const c = turtles.length, groups = new Set(list.map(j => JOBS.find(x => x.k === j.k)?.g || j.k));
  const pool = JOBS.filter(j => (!j.ok || j.ok(c)) && !groups.has(j.g));
  const bonus = list.length > 0 && !!loot.jobs?.bonus; // already got today's bonus: topping up doesn't pay it twice
  while (list.length < JOB_COUNT && pool.length) {
    const j = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    if (groups.has(j.g)) continue; // one job of each kind a day
    groups.add(j.g);
    const who = j.k === 'petOne' ? turtles[Math.floor(Math.random() * turtles.length)].name : null, n = Math.max(1, j.n(c));
    list.push({ k: j.k, on: j.on, d: j.d, n, have: 0, who, seen: j.d ? [] : undefined, text: j.text(n, who) });
  }
  loot.jobs = { list, bonus };
}
let jobCheckT = 0;
function jobTick(dt) { // the "everyone at once" jobs: looked at once a second
  if ((jobCheckT -= dt) > 0 || !loot.jobs) return;
  jobCheckT = 1;
  const live = turtles.filter(t => !t.dying);
  if (!live.length) return;
  for (const j of loot.jobs.list) {
    const J = JOBS.find(x => x.k === j.k);
    if (J?.state && j.have < j.n && live.every(J.state)) job(j.k);
  }
}
function job(k, who = null, amount = 1) {
  if (!loot.jobs) return;
  for (const j of loot.jobs.list) {
    if (j.have >= j.n) continue;
    if ((j.on || j.k) !== k && !(k === 'pet' && j.k === 'petOne' && j.who === who)) continue;
    if (j.d) { // each turtle counts once
      j.seen ??= [];
      if (!who || j.seen.includes(who)) continue;
      j.seen.push(who);
    }
    j.have = Math.min(j.n, j.have + (j.d ? 1 : amount));
    if (j.have >= j.n) { earn(JOB_STARS, cam.x, cam.y); snd.play('job'); say(`📋 Job done: ${j.text}! +${JOB_STARS} ⭐`, 3000); }
  }
  if (!loot.jobs.bonus && loot.jobs.list.every(j => j.have >= j.n)) {
    loot.jobs.bonus = true;
    setTimeout(() => { earn(JOBS_BONUS, cam.x, cam.y); say(`🎉 All of today's jobs done! +${JOBS_BONUS} ⭐ bonus`, 3500); }, 1500);
  }
  renderPills();
}

// ---------- painting the ground ----------
// The yard is a grid of TILE-sized squares. Painted ones are drawn as soft rounded patches (paths as neat paving),
// built into Path2D shapes per 8x8-tile chunk and only rebuilt when something changes, so drawing stays cheap.
const GROUND = {
  // cost = one-time price to unlock that brush; painting with it is free after that
  sand: { name: 'Sand (erase)', col: '#d9c494', cost: 0 },
  grass: { name: 'Grass', col: '#7fb04f', cost: 50, dots: ['#6a9a40', '#93c25e'] },
  dirt: { name: 'Dirt', col: '#9b7650', cost: 40, dots: ['#86643f', '#ad8a62'] },
  soil: { name: 'Plowed soil', col: '#6e4a2a', cost: 30, pave: 'furrow' },
  gravel: { name: 'Gravel', col: '#b9b2a6', cost: 60, dots: ['#8f887c', '#d6d0c4', '#a39b8e'] },
  moss: { name: 'Moss', col: '#5c8c3c', cost: 100, dots: ['#4c7a30', '#6fa24a'] },
  stone: { name: 'Stone path', col: '#c9c2b5', cost: 150, pave: 'stone' },
  meadow: { name: 'Meadow', col: '#86b552', cost: 180, dots: ['#f26d8f', '#f7d14a', '#ffffff', '#b77df0'], big: true },
  brick: { name: 'Brick path', col: '#b5654a', cost: 220, pave: 'brick' },
  wood: { name: 'Boardwalk', col: '#a8794a', cost: 260, pave: 'wood' },
  carpet: { name: 'Carpet', col: '#b98fb0', cost: 180, pave: 'carpet', dots: ['#caa3c2', '#a47e9c'] },
  tiles: { name: 'Kitchen tiles', col: '#efe9dc', cost: 200, pave: 'check' },
  parquet: { name: 'Parquet floor', col: '#c08a52', cost: 240, pave: 'parquet' },
  water: { name: 'Water', col: '#3f8fc4', cost: 1000 }, // dearer than every fountain upgrade together
};
const CHUNK = 8;
let gChunks = new Map(), gDirty = new Set(), gRects = [], waterTiles = []; // gRects = world rects whose ground changed
function groundChanged() { gChunks = new Map(); gDirty = new Set(['all']); waterTiles = Object.keys(ground).filter(k => ground[k] === 'water').map(k => { const [c, r] = k.split(',').map(Number); return { x: (c + 0.5) * TILE, y: (r + 0.5) * TILE }; }); }
function nearestWater(p) { let b = null, bd = 1e9; for (const w of waterTiles) { const d = dist(w, p); if (d < bd) { bd = d; b = w; } } return b; } // a tile centre (same object each time)
const tileRand = (c, r) => seeded(((c * 73856093) ^ (r * 19349663)) % 1000003 / 1000003 + 0.0001);
// Smooth auto-tiling: each painted tile is a square whose OUTSIDE corners are rounded (where neither side
// neighbour matches) and whose INSIDE corners get a curved fillet, so neighbouring tiles of one type join into
// a single flowing shape instead of a row of bumps.
const SHADE = { // rim (drawn under the fill so only the outer edge shows) and deep-water colours
  grass: '#5f8f3a', moss: '#466f2c', meadow: '#679a3e', dirt: '#7d5c3c', soil: '#4f321a', gravel: '#989083',
  stone: '#a39b8e', brick: '#8e4a34', wood: '#7a5530', water: '#c2a874', carpet: '#94708c', tiles: '#c9c0ad', parquet: '#8a5c32',
};
const LAYERS = ['bank', 'water', 'deep', 'dirt', 'soil', 'gravel', 'grass', 'moss', 'meadow', 'stone', 'brick', 'wood', 'carpet', 'tiles', 'parquet']; // bottom to top
function addTileShape(path, x, y, rad, same, c, r) {
  const n = same(c, r - 1), e = same(c + 1, r), s2 = same(c, r + 1), w = same(c - 1, r);
  const o = 0.6; // tiny overlap so neighbours never show a hairline seam
  path.roundRect(x - o, y - o, TILE + 2 * o, TILE + 2 * o, [!n && !w ? rad : 0, !n && !e ? rad : 0, !s2 && !e ? rad : 0, !s2 && !w ? rad : 0]);
  const fillet = (px, py, dx, dy) => { // concave corner: a small curved wedge in the empty diagonal square
    path.moveTo(px, py); path.lineTo(px + dx * rad, py); path.quadraticCurveTo(px, py, px, py + dy * rad); path.closePath();
  };
  // (fillets are drawn from the corner of THIS tile into the empty diagonal; outward directions per corner)
  if (n && e && !same(c + 1, r - 1)) fillet(x + TILE, y, 1, -1);
  if (n && w && !same(c - 1, r - 1)) fillet(x, y, -1, -1);
  if (s2 && e && !same(c + 1, r + 1)) fillet(x + TILE, y + TILE, 1, 1);
  if (s2 && w && !same(c - 1, r + 1)) fillet(x, y + TILE, -1, 1);
}
function buildChunk(cx, cy, gmap = ground) {
  const layers = {}, L = (name, kind, col, extra) => (layers[name + kind + col] ??= { z: LAYERS.indexOf(name) * 10 + (kind === 'rim' ? 0 : kind === 'fill' ? 1 : kind === 'dots' ? 2 : 3), kind, col, path: new Path2D(), ...extra });
  const typeAt = (c, r) => gmap[`${c},${r}`];
  for (let c = cx * CHUNK; c < (cx + 1) * CHUNK; c++) for (let r = cy * CHUNK; r < (cy + 1) * CHUNK; r++) {
    const t = typeAt(c, r); if (!t) continue;
    const G = GROUND[t], x = c * TILE, y = r * TILE, rnd = tileRand(c, r);
    const same = (cc, rr) => typeAt(cc, rr) === t;
    const rad = G.pave ? 7 : TILE * 0.48;
    if (t === 'water') {
      addTileShape(L('bank', 'rim', SHADE.water, { w: 16 }).path, x, y, rad, same, c, r); // sandy bank: a wide stroke under the water
      addTileShape(L('water', 'fill', '#5fb0dc').path, x, y, rad, same, c, r);
      const deep = (cc, rr) => same(cc, rr) && same(cc - 1, rr) && same(cc + 1, rr) && same(cc, rr - 1) && same(cc, rr + 1);
      if (deep(c, r)) addTileShape(L('deep', 'fill', '#3d88c0').path, x, y, TILE * 0.48, deep, c, r); // darker in the middle
      if (rnd() < 0.5) { const sp = L('deep', 'dots', '#ffffff55').path, ex = x + 8 + rnd() * 24, ey = y + 8 + rnd() * 24; sp.moveTo(ex + 6, ey); sp.ellipse(ex, ey, 6, 1.6, 0, 0, Math.PI * 2); }
      continue;
    }
    addTileShape(L(t, 'rim', SHADE[t], { w: 3 }).path, x, y, rad, same, c, r);
    addTileShape(L(t, 'fill', G.col).path, x, y, rad, same, c, r);
    const dot = (path, dx, dy, rr2) => { path.moveTo(dx + rr2, dy); path.arc(dx, dy, rr2, 0, Math.PI * 2); };
    if (G.dots) for (let i = 0; i < (G.big ? 7 : 5); i++) dot(L(t, 'dots', G.dots[Math.floor(rnd() * G.dots.length)]).path, x + 5 + rnd() * (TILE - 10), y + 5 + rnd() * (TILE - 10), G.big ? 2.6 : 1.6);
    if (G.pave === 'stone') { const sp = L(t, 'lines', SHADE.stone).path; for (const [a, b] of [[2, 2], [TILE / 2 + 1, 2], [2, TILE / 2 + 1], [TILE / 2 + 1, TILE / 2 + 1]]) sp.rect(x + a, y + b, TILE / 2 - 3, TILE / 2 - 3); }
    if (G.pave === 'furrow') { const sp = L(t, 'lines', SHADE.soil).path; for (let i = 1; i < 4; i++) { sp.moveTo(x, y + i * 10); sp.lineTo(x + TILE, y + i * 10); } }
    if (G.pave === 'brick') { const sp = L(t, 'lines', SHADE.brick).path; for (let i = 1; i < 4; i++) { sp.moveTo(x, y + i * 10); sp.lineTo(x + TILE, y + i * 10); } for (let i = 0; i < 4; i++) for (let bx = i % 2 ? 10 : 0; bx < TILE; bx += 20) { sp.moveTo(x + bx, y + i * 10); sp.lineTo(x + bx, y + i * 10 + 10); } }
    if (G.pave === 'check') { const h = TILE / 2, sq = L(t, 'dots', '#7fa8c9').path; sq.rect(x + 1, y + 1, h - 1, h - 1); sq.rect(x + h, y + h, h - 1, h - 1); const gl = L(t, 'lines', SHADE.tiles).path; gl.moveTo(x + h, y); gl.lineTo(x + h, y + TILE); gl.moveTo(x, y + h); gl.lineTo(x + TILE, y + h); }
    if (G.pave === 'parquet') { // basket weave: each quarter's planks run the other way to its neighbours'
      const h = TILE / 2, sp = L(t, 'lines', SHADE.parquet).path;
      for (let qx = 0; qx < 2; qx++) for (let qy = 0; qy < 2; qy++) {
        const ox = x + qx * h, oy = y + qy * h; sp.rect(ox, oy, h, h);
        for (let i = 1; i < 4; i++) { const k = i * h / 4; if ((qx + qy) % 2) { sp.moveTo(ox + k, oy); sp.lineTo(ox + k, oy + h); } else { sp.moveTo(ox, oy + k); sp.lineTo(ox + h, oy + k); } }
      }
    }
    if (G.pave === 'wood') { const sp = L(t, 'lines', SHADE.wood).path; for (let i = 1; i < 5; i++) { sp.moveTo(x + i * 8, y); sp.lineTo(x + i * 8, y + TILE); } const nl = L(t, 'dots', '#5a3c20').path; for (let i = 0; i < 5; i++) { dot(nl, x + i * 8 + 4, y + 4, 0.9); dot(nl, x + i * 8 + 4, y + TILE - 4, 0.9); } }
  }
  return Object.values(layers);
}
function buildGround() {
  if (gDirty.has('all')) {
    gChunks = new Map();
    const keys = new Set(Object.keys(ground).map(k => { const [c, r] = k.split(',').map(Number); return `${Math.floor(c / CHUNK)},${Math.floor(r / CHUNK)}`; }));
    for (const k of keys) { const [cx, cy] = k.split(',').map(Number); gChunks.set(k, buildChunk(cx, cy)); }
  } else for (const k of gDirty) { const [cx, cy] = k.split(',').map(Number); gChunks.set(k, buildChunk(cx, cy)); }
  gDirty.clear();
}
// Layer by layer across every visible chunk (not chunk by chunk), so one chunk's bank can't cover its neighbour's water.
function drawChunks(chunks, v, c) {
  const span = CHUNK * TILE, ops = [];
  for (const [k, list] of chunks) {
    const [cx, cy] = k.split(',').map(Number);
    if (cx * span > v.x1 + 30 || (cx + 1) * span < v.x0 - 30 || cy * span > v.y1 + 30 || (cy + 1) * span < v.y0 - 30) continue;
    for (const o of list) ops.push(o);
  }
  ops.sort((a, b) => a.z - b.z);
  c.lineJoin = 'round';
  for (const o of ops) {
    if (o.kind === 'rim') { c.strokeStyle = o.col; c.lineWidth = o.w; c.stroke(o.path); }
    else if (o.kind === 'lines') { c.strokeStyle = o.col; c.lineWidth = 1.2; c.stroke(o.path); }
    else { c.fillStyle = o.col; c.fill(o.path); }
  }
  c.lineJoin = 'miter';
}

// paint mode
let painting = false, paintType = 'grass', brush = 2, paintSpent = 0, lastPaint = null, paintBroke = false;
const paintbar = document.getElementById('paintbar'), paintBtn = document.getElementById('paint-btn');
const BRUSHES = { 1: 'Small', 2: 'Medium', 3: 'Big' };
const hasBrush = k => up.brushes.includes(k);
function renderPaintbar() {
  paintbar.querySelector('.sw').innerHTML = Object.entries(GROUND).map(([k, g]) =>
    `<button data-k="${k}" class="${k === paintType ? 'on' : ''} ${hasBrush(k) ? '' : 'locked'}"><i style="background:${g.col}"></i>${g.name}<span>${hasBrush(k) ? '✓' : '🔒 ⭐' + g.cost}</span></button>`).join('');
  paintbar.querySelector('.brush').textContent = `🖌️ ${BRUSHES[brush]}`;
  const locked = !hasBrush(paintType), ub = paintbar.querySelector('.unlock');
  ub.hidden = !locked;
  if (locked) ub.textContent = `🔓 ⭐${GROUND[paintType].cost}`;
  paintbar.querySelector('.info').textContent = locked ? `Unlock ${GROUND[paintType].name} once, then paint with it for free` : 'One finger paints · two fingers move & zoom';
}
const toolsEl = document.getElementById('tools');
function startPaint() {
  shop.hidden = true; endArrange(); placing = null;
  painting = true; paintSpent = 0;
  toolsEl.style.display = 'none'; // the palette takes the toolbar's place, and the camera can scroll the yard above it
  paintbar.style.bottom = 'calc(env(safe-area-inset-bottom) + 10px)';
  renderPaintbar(); paintbar.hidden = false; paintBtn.classList.add('on'); paintBtn.setAttribute('aria-pressed', 'true');
  document.getElementById('toybar').hidden = true;
  requestAnimationFrame(() => { measureBottom(); clampCam(); if (painting) hint.style.bottom = `${BOTTOM + 4}px`; }); // hints sit above the palette
  say('Pick a ground, then drag to paint', 3500);
}
function endPaint() {
  if (!painting) return;
  painting = false; paintbar.hidden = true; gest = null; hint.style.bottom = ''; paintBtn.classList.remove('on'); paintBtn.setAttribute('aria-pressed', 'false');
  toolsEl.style.display = '';
  measureBottom(); clampCam(); renderToybar();
  save();
}
function paintAt(p) {
  const rad = brush - 1, c0 = Math.floor(p.x / TILE), r0 = Math.floor(p.y / TILE);
  let changed = false, painted = 0;
  for (let dc = -rad; dc <= rad; dc++) for (let dr = -rad; dr <= rad; dr++) {
    if (dc * dc + dr * dr > rad * rad + rad) continue; // roundish brush
    const c = c0 + dc, r = r0 + dr;
    if (c < 0 || r < 0 || c * TILE >= YW || r * TILE >= YH) continue;
    const k = `${c},${r}`, cur = ground[k] || 'sand';
    if (cur === paintType) continue;
    if (!hasBrush(paintType)) { if (!paintBroke) { say(`🔒 Unlock ${GROUND[paintType].name} first`, 2500); paintBroke = true; } return; }
    if (paintType === 'sand') delete ground[k]; else { ground[k] = paintType; painted++; }
    for (const [dc2, dr2] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) gDirty.add(`${Math.floor((c + dc2) / CHUNK)},${Math.floor((r + dr2) / CHUNK)}`); changed = true;
    gRects.push({ x0: (c - 1.6) * TILE, y0: (r - 1.6) * TILE, x1: (c + 2.6) * TILE, y1: (r + 2.6) * TILE });
  }
  if (changed) {
    if (paintType === 'water' || waterTiles.length) waterTiles = Object.keys(ground).filter(k => ground[k] === 'water').map(k => { const [c, r] = k.split(',').map(Number); return { x: (c + 0.5) * TILE, y: (r + 0.5) * TILE }; });
    snd.play('drop'); renderPaintbar();
    if (painted) job('paint', null, painted);
  }
}
paintbar.querySelector('.sw').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; paintType = b.dataset.k; renderPaintbar(); snd.play('click'); });
paintbar.querySelector('.brush').onclick = () => { brush = brush % 3 + 1; renderPaintbar(); snd.play('click'); };
paintbar.querySelector('.done').onclick = () => endPaint();
paintBtn.onclick = () => { snd.play('click'); if (painting) endPaint(); else startPaint(); };
paintbar.querySelector('.unlock').onclick = () => {
  const g = GROUND[paintType];
  if (hasBrush(paintType)) return;
  if (stars < g.cost) return say(`You need ⭐${g.cost} to unlock ${g.name}`, 2500);
  stars -= g.cost; up.brushes.push(paintType); snd.play('buy'); emit(cam.x, cam.y, 'sparkle', 12);
  say(`🔓 ${g.name} unlocked! Paint away`, 2500); renderPaintbar(); save();
};

// ---------- multiple yards ----------
const MAX_YARDS = 5, YARD_COSTS = [1500, 4000, 8000, 15000];
const yardCost = () => YARD_COSTS[yards.length - 1];
function resetYardRuntime() { // things that only make sense in the yard you were just in
  endArrange();
  endPaint();
  ball = null; balls = []; crabs = []; bugs = []; frogs = []; birds = []; ladybugs = []; flies = []; parts = [];
  placing = null; marker = null; camFollow = null; feederT = 0;
  misT = rand(...MIS_FIRST); trickT = rand(...TRICK_FIRST); for (const t of turtles) t.mis = t.knock = t.trick = null;
}
function switchYard(j) {
  if (j === yardIdx || !yards[j]) return;
  yards[yardIdx] = packYard();
  yardIdx = j;
  const y = yards[j];
  setYardState(y); resetYardRuntime(); applyYard(); clampCam();
  syncCrabs(); ensurePlots();
  for (const p of [...loot.treasures, ...(loot.gift ? [loot.gift] : []), ...loot.parcels.filter(p => p.x !== undefined)]) keepInYard(p); // finds, gifts and parcels travel with you
  for (const t of turtles) { use(t); resetFeet(); }
  use(sel);
  graceT = GRACE_SECS;
  const secs = clamp((Date.now() - (y.t || Date.now())) / 1000, 0, 7 * 86400);
  if (secs > 90) showAway(simulateAway(secs), yardName);
  save(); renderPills();
  say(`🏡 Welcome to ${yardName}`, 2200);
}
function buildYard() {
  const n = yards.length + 1;
  const W0 = base.w, H0 = base.h, h = makeTurtle({ growth: 0, x: W0 / 2, y: H0 / 2, a: rand(-3, 3), morph: rollMorph() });
  yards[yardIdx] = packYard();
  yards.push({ name: `Yard ${n}`, t: Date.now(), turtles: [packTurtle(h)], sel: 0, poops: [], level: 1, foods: [], up: {}, objs: [], plots: [], ground: {},
    bowlPos: { x: W0 - 60, y: 58 }, cam: { x: W0 / 2, y: H0 / 2, z: 1 } });
  const j = yards.length - 1;
  shop.hidden = true;
  askName('Name your new yard 🏞️', `Yard ${n}`, name => {
    yards[j].name = name;
    switchYard(j);
    say(`🏞️ ${name} is ready, with a new hatchling, ${h.name}! Move turtles here from their ⋯ menu`, 4500);
  }, 24);
}
function moveTurtle(t, j) {
  const y = yards[j];
  if (!y || j === yardIdx || turtles.length < 2) return;
  const W = base.w * YARDS[y.up?.yard || 0].m, H = base.h * YARDS[y.up?.yard || 0].m;
  const p = packTurtle(t);
  p.x = W / 2 + rand(-60, 60); p.y = H / 2 + rand(-60, 60); p.arrived = Date.now();
  y.turtles.push(p);
  turtles = turtles.filter(x => x !== t);
  if (sel === t || !turtles.includes(sel)) sel = turtles[0];
  use(sel); save(); renderPills();
  say(`🚚 ${t.name} moved to ${y.name}`, 3000); snd.play('hatch');
}
const yardsEl = document.getElementById('yards'), yardsBtn = document.getElementById('yards-btn');
function yardSummary(i) { // turtle count and any problems, for the live yard or a stored one
  const list = i === yardIdx ? turtles.filter(own) : yards[i].turtles;
  const sick = list.filter(t => t.st.health < SICK).length, needy = list.filter(t => t.st.hunger < 30 || t.st.thirst < 30).length;
  const ago = i === yardIdx ? 0 : (Date.now() - yards[i].t) / 1000;
  const st = sick ? '🤒' : needy ? '🥬' : ago > 86400 ? '👀' : '😊';
  const info = `🐢 ${list.length} turtle${list.length === 1 ? '' : 's'}` + (i === yardIdx ? ' · 📍 you are here' : ago > 120 ? ` · visited ${fmtTime(ago)} ago` : '');
  return { name: i === yardIdx ? yardName : yards[i].name, count: list.length, fits: Math.min(MAX_TURTLES, YARDS[(i === yardIdx ? up : yards[i].up || {}).yard || 0].fits), st, info };
}
let movingTurtle = null;
function openYards(moving = null) {
  movingTurtle = moving;
  yardsEl.querySelector('h2').textContent = moving ? `🚚 Move ${moving.name} to…` : '🏡 Your yards';
  yardsEl.querySelector('.sub').textContent = moving ? 'Pick a yard with room' : (yards.length > 1 ? 'Tap a yard to visit it' : 'Build another yard in the shop, then move turtles between them');
  yardsEl.querySelector('.list').innerHTML = yards.map((_, i) => {
    const s = yardSummary(i), full = s.count >= s.fits;
    if (moving && i === yardIdx) return '';
    return `<button class="yd ${i === yardIdx ? 'here' : ''}" data-i="${i}" ${moving && full ? 'disabled' : ''}><b>${esc(s.name)}</b><span class="st">${moving && full ? 'Full' : s.st}</span><small>${s.info}</small><span class="pvs">${yardTurtles(i).list.map(t => turtleThumb(t, 28)).join('')}</span></button>`;
  }).join('');
  yardsEl.querySelector('.acts').innerHTML = moving ? '' : `<button class="rename">✏️ Rename ${esc(yardName)}</button><button class="backup">💾 Save &amp; load game</button>`
    + (yards.length < MAX_YARDS ? `<button class="buy" ${stars < yardCost() ? 'disabled' : ''}>🏞️ Build another yard · ⭐ ${yardCost()}</button>` : '');
  yardsEl.hidden = false;
}
yardsEl.querySelector('.list').addEventListener('click', e => {
  const b = e.target.closest('.yd'); if (!b || b.disabled) return;
  const j = +b.dataset.i;
  yardsEl.hidden = true;
  if (movingTurtle) { const t = movingTurtle; movingTurtle = null; return moveTurtle(t, j); }
  switchYard(j);
});
yardsEl.querySelector('.acts').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  yardsEl.hidden = true;
  if (b.classList.contains('backup')) return openBackup();
  if (b.classList.contains('rename')) return askName('Rename this yard', yardName, n => { yardName = n; save(); renderPills(); }, 24);
  if (b.classList.contains('buy') && stars >= yardCost()) { stars -= yardCost(); snd.play('buy'); buildYard(); }
});
yardsEl.querySelector('.close').onclick = () => { yardsEl.hidden = true; movingTurtle = null; };
yardsEl.addEventListener('click', e => { if (e.target === yardsEl) { yardsEl.hidden = true; movingTurtle = null; } });
yardsBtn.onclick = () => openYards();

// ---------- swipe between yards (only when fully zoomed out, so it never fights with panning) ----------
const swipeEl = document.getElementById('swipehint');
const atMinZoom = () => cam.z <= zMin() * 1.01;
const nextYard = dir => (yardIdx + (dir < 0 ? 1 : yards.length - 1)) % yards.length; // finger moving left = next yard
function swipeShow(dx) {
  const n = yards.length;
  cv.style.transition = 'none';
  cv.style.transform = `translateX(${n > 1 ? dx : dx * 0.25}px)`; // one yard: a little stretchy bounce
  if (n < 2) { swipeEl.hidden = true; return; }
  const j = nextYard(dx), name = esc(yards[j]?.name || 'Yard');
  swipeEl.innerHTML = `<b>${dx < 0 ? `${name} →` : `← ${name}`}</b><span>${yards.map((_, i) => (i === yardIdx ? '●' : '○')).join(' ')}</span>`;
  swipeEl.className = dx < 0 ? 'right' : 'left'; swipeEl.hidden = false;
}
function swipeCancel() { swipeEl.hidden = true; cv.style.transition = 'transform .2s ease-out'; cv.style.transform = 'translateX(0)'; }
function swipeEnd(dx, ms) {
  const n = yards.length, go = n > 1 && (Math.abs(dx) > W * 0.33 || (Math.abs(dx) > 50 && Math.abs(dx) / Math.max(1, ms) > 0.6));
  if (!go) { if (n < 2 && Math.abs(dx) > 40) say('Build another yard and you can swipe between them 🏞️', 2500); return swipeCancel(); }
  swipeEl.hidden = true;
  const dir = dx < 0 ? -1 : 1, j = nextYard(dx);
  cv.style.transition = 'transform .16s ease-in'; cv.style.transform = `translateX(${dir * W}px)`; // slide this yard away
  setTimeout(() => {
    switchYard(j);
    cv.style.transition = 'none'; cv.style.transform = `translateX(${-dir * W}px)`; // the next yard comes in from the other side
    requestAnimationFrame(() => requestAnimationFrame(() => { cv.style.transition = 'transform .22s ease-out'; cv.style.transform = 'translateX(0)'; }));
    snd.play('click');
  }, 170);
}

// ---------- save & load: the whole game as a compressed text code (or a file) ----------
// Code = "TURTLEYARD1:" + base64(gzip(save JSON)). Plain JSON (e.g. a downloaded file) is accepted too.
const CODE_TAG = 'TURTLEYARD1:';
const backupEl = document.getElementById('backup');
async function gzipB64(text) {
  const cs = new CompressionStream('gzip'), w = cs.writable.getWriter();
  w.write(new TextEncoder().encode(text)); w.close();
  const bytes = new Uint8Array(await new Response(cs.readable).arrayBuffer());
  let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
async function gunzipB64(b64) {
  const bin = atob(b64.replace(/\s+/g, '')), bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0));
  const ds = new DecompressionStream('gzip'), w = ds.writable.getWriter();
  w.write(bytes); w.close();
  return new Response(ds.readable).text();
}
async function makeSaveCode() { save(); return CODE_TAG + await gzipB64(localStorage.getItem(SAVE3)); }
async function readSave(text) { // returns the parsed save, or throws a friendly message
  text = (text || '').trim();
  if (!text) throw new Error('Paste a save code first');
  let json = text;
  if (text.startsWith(CODE_TAG)) { try { json = await gunzipB64(text.slice(CODE_TAG.length)); } catch { throw new Error('That save code looks broken or cut off. Copy the whole thing.'); } }
  let d; try { d = JSON.parse(json); } catch { throw new Error("That doesn't look like a Turtle Yard save"); }
  if (d?.yards?.length && d.yards.some(y => y?.turtles?.length)) return { key: SAVE3, d };
  if (d?.turtles?.length) return { key: SAVE, d }; // an older single-yard save
  throw new Error("That doesn't look like a Turtle Yard save");
}
function describeSave({ d }) {
  const ys = d.yards || [d], n = ys.reduce((a, y) => a + (y?.turtles?.length || 0), 0), stars = d.shared?.stars ?? d.stars ?? 0;
  return `${ys.length} yard${ys.length > 1 ? 's' : ''} (${ys.map(y => y?.name || 'My Yard').join(', ')}), ${n} turtle${n === 1 ? '' : 's'} and ${stars} ⭐`;
}
function loadSave(parsed, then, note = '') { // then = what to do once the player says yes
  askConfirm('Load this backup?', `${note ? note + ' ' : ''}It has ${describeSave(parsed)}. Everything currently on this device will be replaced.`, '⬆️ Load', () => {
    loadingBackup = true;
    if (parsed.key === SAVE3) localStorage.setItem(SAVE3, JSON.stringify(parsed.d));
    else { localStorage.removeItem(SAVE3); localStorage.setItem(SAVE, JSON.stringify(parsed.d)); } // old format: upgraded on load
    if (then) then();
    else if (cloudState()) patchCloud(cloudState().code, { force: true, clash: false }); // the cloud keeps its current save as an older one
    say('Loading your backup… 🐢', 2000);
    setTimeout(() => location.reload(), 400);
  });
}
async function openBackup() {
  backupEl.querySelector('.in').value = '';
  backupEl.querySelector('.out').value = 'Making your save code…';
  backupEl.hidden = false; cloudOld = null; renderCloud();
  try { backupEl.querySelector('.out').value = await makeSaveCode(); }
  catch { backupEl.querySelector('.out').value = 'Sorry, this device could not make a save code.'; }
}
backupEl.querySelector('.copy').onclick = async () => {
  const ta = backupEl.querySelector('.out'), code = ta.value;
  if (!code.startsWith(CODE_TAG)) return;
  try { await navigator.clipboard.writeText(code); say('📋 Save code copied! Paste it somewhere safe', 3000); }
  catch { ta.focus(); ta.select(); document.execCommand?.('copy'); say('Save code selected: copy it, then paste it somewhere safe', 3500); }
  snd.play('job');
};
// In the phone app downloads are ignored, so the backup is written to a file and handed to Android's share sheet
// (save to Files or Drive, email it, message it). On the web it's an ordinary download.
const isNativeApp = !!window.Capacitor?.isNativePlatform?.();
let nativeFS = null, nativeShare = null;
backupEl.querySelector('.dl').onclick = async () => {
  const code = backupEl.querySelector('.out').value;
  if (!code.startsWith(CODE_TAG)) return;
  const d = new Date(), name = `turtle-yard-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.txt`;
  if (isNativeApp) {
    try {
      nativeFS ??= window.Capacitor.Plugins.Filesystem; nativeShare ??= window.Capacitor.Plugins.Share; // native plugin proxies
      const { uri } = await nativeFS.writeFile({ path: name, data: code, directory: 'CACHE', encoding: 'utf8' });
      await nativeShare.share({ title: 'Turtle Yard backup', text: 'My Turtle Yard save file', files: [uri], dialogTitle: 'Save or send your backup' });
    } catch (e) {
      if (!/cancel/i.test(e?.message || '')) say("Sharing didn't work here. Use 📋 Copy save code instead", 3500);
    }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([code], { type: 'text/plain' }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  say('💾 Backup file saved to your downloads', 3000);
};
if (isNativeApp) backupEl.querySelector('.dl').textContent = '📤 Save or share file';
backupEl.querySelector('.load').onclick = async () => {
  const code = cloud.readCode(backupEl.querySelector('.in').value);
  if (code) return cloudLoad(undefined, code);
  try { loadSave(await readSave(backupEl.querySelector('.in').value)); } catch (e) { say('⚠️ ' + e.message, 3500); }
};
backupEl.querySelector('.file').onclick = () => backupEl.querySelector('.pick').click();
backupEl.querySelector('.pick').onchange = async e => {
  const f = e.target.files?.[0]; e.target.value = '';
  if (!f) return;
  try { loadSave(await readSave(await f.text())); } catch (err) { say('⚠️ ' + err.message, 3500); }
};
backupEl.querySelector('.close').onclick = () => { backupEl.hidden = true; };
backupEl.addEventListener('click', e => { if (e.target === backupEl) backupEl.hidden = true; });

// ---------- cloud save (optional): an encrypted copy of the save on our server, found with a code the player keeps ----------
// cloudState: code; mine = names of the uploads this game made or loaded (so the server can tell when another device wrote a
// newer one); ok = it has been stored at least once; at = when; clash = the cloud copy is newer than ours, so wait for the
// player to pick; force = the next upload replaces the cloud copy (the server keeps that one as an older save).
const CLOUD_KEY = 'turtle-cloud', CLOUD_EVERY = 5 * 60e3;
const cloudUrl = () => RELAY_URL.replace(/^ws/, 'http') + '/save';
const cloudEl = backupEl.querySelector('.cloud');
let cloudBusy = false, cloudTried = 0, cloudNote = '', cloudOld = null, cloudAsked = false; // cloudAsked: asked about a newer cloud save once this session
function cloudState() { try { const c = JSON.parse(localStorage.getItem(CLOUD_KEY)); return c && typeof c.code === 'string' ? c : null; } catch { return null; } }
function setCloud(c) {
  if (c) localStorage.setItem(CLOUD_KEY, JSON.stringify(c)); else localStorage.removeItem(CLOUD_KEY);
  renderCloud();
}
function patchCloud(code, p) { const c = cloudState(); if (c && c.code === code) setCloud({ ...c, ...p }); } // ignored if it was turned off or changed meanwhile
const cloudGone = code => { if (cloudState()?.code !== code) return; setCloud(null); say('☁️ Your cloud save was deleted, so cloud save is now off', 4000); };
async function cloudUpload(force = false) { // returns true once it's stored
  const c = cloudState();
  if (!c || LAB || TRAILER || loadingBackup || cloudBusy || (c.clash && !force)) return false;
  save();
  const text = localStorage.getItem(SAVE3);
  if (!text) return false;
  cloudBusy = true; cloudTried = Date.now(); cloudNote = ''; renderCloud();
  const nonce = cloud.newNonce();
  try {
    patchCloud(c.code, { mine: [...(c.mine || []), nonce].slice(-8) }); // first, in case it's stored but the reply is lost
    const r = await cloud.put(cloudUrl(), c.code, text, { nonce, prev: c.mine || [], first: !c.ok, force: force || !!c.force });
    if (r.status === 200) { patchCloud(c.code, { mine: [nonce], ok: true, at: r.at, clash: false, force: false }); return true; }
    if (r.status === 409) patchCloud(c.code, { clash: true, clashAt: r.at });
    else if (r.status === 410) cloudGone(c.code);
    else cloudNote = r.status === 413 ? '⚠️ This game is too big for cloud save' : r.status === 0 ? "⚠️ Couldn't reach the cloud. It will try again" : '⚠️ The cloud is busy. It will try again';
  } catch { cloudNote = '⚠️ This device could not make a cloud save'; }
  finally { cloudBusy = false; renderCloud(); }
  return false;
}
async function cloudCheck() { // has another device saved since we did?
  const c = cloudState();
  if (!c?.ok || c.force || cloudBusy || loadingBackup) return;
  const r = await cloud.call(cloudUrl(), c.code, 'head').catch(() => ({ status: 0 }));
  const now = cloudState();
  if (now?.code !== c.code || cloudBusy || now.at !== c.at) return; // it changed while we asked
  if (r.status === 404) return cloudGone(c.code);
  if (r.status !== 200) return;
  if (!(now.mine || []).includes(r.nonce)) patchCloud(c.code, { clash: true, clashAt: r.at });
  if (cloudState()?.clash && namer.hidden && !visit && !cloudAsked) { cloudAsked = true; askConfirm('☁️ Load your cloud save?', 'Your cloud save is from another device, or this game is new here. Load it to carry on from there. To keep this game instead, tap Cancel and choose in 💾 Save & load.', '⬇️ See it', () => cloudLoad()); }
}
async function cloudLoad(at, code = cloudState()?.code) { // at = an older copy; code = one typed in on this device
  if (!code) return;
  say('☁️ Getting your cloud save…', 4000);
  let r; try { r = await cloud.get(cloudUrl(), code, at); } catch { return say('⚠️ That cloud save could not be opened', 3500); }
  if (r.status === 404) return say(at ? '⚠️ That older save is gone' : '⚠️ No cloud save has that code. Check it and try again', 4000);
  if (r.status !== 200) return say("⚠️ Couldn't reach the cloud. Try again in a bit", 3500);
  try {
    loadSave(await readSave(r.text), () => setCloud({ code, mine: at ? [] : [r.nonce], ok: true, at: r.at, force: !!at }), `Saved ${new Date(r.at).toLocaleString()}.`);
  } catch (e) { say('⚠️ ' + e.message, 3500); }
}
const cloudAgo = at => { const m = Math.round((Date.now() - at) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : new Date(at).toLocaleString(); };
function renderCloud() {
  if (backupEl.hidden) return;
  const c = cloudState();
  let h = '<b>☁️ Cloud save</b>';
  if (!c) h += `<small>Keep a copy of your game online, saved by itself while you play. You get a secret code that brings your game back on any device. No account needed.</small>
    <div class="row2"><button class="act go" data-c="on">☁️ Turn on</button></div>`;
  else {
    const st = c.clash ? '' : cloudBusy ? 'Saving…' : cloudNote || (c.ok && c.at ? `✅ Saved ${cloudAgo(c.at)}` : 'Not saved yet');
    h += `<small>Your secret cloud code. <b class="warn">Write it down or send it to yourself.</b> Without it we can't get your game back, and anyone who has it can open or replace your save.</small>
      <div class="code">${esc(c.code)}</div>${st ? `<small class="st">${esc(st)}</small>` : ''}`;
    if (c.clash) h += `<small>⚠️ The cloud has a different save${c.clashAt ? ` from ${esc(cloudAgo(c.clashAt))}` : ''}. Which game do you want? Nothing is uploaded until you choose.</small>
      <div class="row2"><button class="act go" data-c="load">⬇️ Cloud save</button><button class="act" data-c="keep">⬆️ This game</button></div>`;
    h += `<div class="row2"><button class="act" data-c="copy">📋 Copy code</button>${c.clash ? '' : '<button class="act" data-c="now">☁️ Save now</button>'}
      <button class="act" data-c="old">🕰️ Older saves</button><button class="act" data-c="off">Turn off</button>
      <button class="act" data-c="del">🗑️ Delete cloud save</button></div>`;
    if (cloudOld) h += cloudOld.length ? `<div class="row2">${cloudOld.map(at => `<button class="act" data-at="${+at}">${esc(new Date(at).toLocaleString())}</button>`).join('')}</div>` : '<small>No older saves yet. One is kept for each of the last few days you played.</small>';
  }
  cloudEl.innerHTML = h;
}
cloudEl.onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.at) return cloudLoad(+b.dataset.at);
  const c = cloudState(), op = b.dataset.c;
  if (op === 'on' && !c) {
    setCloud({ code: cloud.newCode(), mine: [], ok: false });
    if (await cloudUpload()) say('☁️ Cloud save is on! Keep your code somewhere safe', 4000);
    return;
  }
  if (!c) return renderCloud();
  if (op === 'copy') {
    try { await navigator.clipboard.writeText(c.code); say('📋 Cloud code copied! Paste it somewhere safe', 3000); }
    catch { getSelection().selectAllChildren(cloudEl.querySelector('.code')); document.execCommand?.('copy'); say('Cloud code selected: copy it somewhere safe', 3500); }
    snd.play('job');
  } else if (op === 'now') { if (await cloudUpload()) say('☁️ Saved to the cloud', 2500); }
  else if (op === 'load') cloudLoad();
  else if (op === 'keep') askConfirm('Keep this game?', 'This game replaces the cloud save. The cloud save it replaces is kept in Older saves.', '⬆️ Keep this game', async () => { if (await cloudUpload(true)) say('☁️ Saved to the cloud', 2500); });
  else if (op === 'old') {
    const r = await cloud.call(cloudUrl(), c.code, 'list').catch(() => ({ status: 0 }));
    if (r.status === 200) { cloudOld = r.copies || []; renderCloud(); }
    else say(r.status === 404 ? 'Nothing is saved in the cloud yet' : "⚠️ Couldn't reach the cloud. Try again in a bit", 3500);
  } else if (op === 'off') askConfirm('Turn off cloud save?', `This game stops saving to the cloud. Copy your code first: ${c.code} still opens the copy that's there.`, 'Turn off', () => { cloudOld = null; setCloud(null); });
  else if (op === 'del') askConfirm('Delete your cloud save?', 'The cloud copy and its older saves are deleted for good. The game on this device stays.', '🗑️ Delete', async () => {
    const r = await cloud.call(cloudUrl(), c.code, 'delete').catch(() => ({ status: 0 }));
    if (r.status !== 200) return say("⚠️ Couldn't reach the cloud, so nothing was deleted", 3500);
    cloudOld = null; if (cloudState()?.code === c.code) setCloud(null);
    say('🗑️ Cloud save deleted', 2500);
  });
};
function cloudStart(fresh) {
  try { navigator.storage?.persist?.().catch(() => { }); } catch { } // ask the browser not to clear the save when space runs low
  if (fresh && cloudState()?.ok) patchCloud(cloudState().code, { clash: true }); // the save here was lost: don't let a new game replace the cloud one
  cloudTried = Date.now();
  setTimeout(cloudCheck, 2500);
  setInterval(() => { if (!document.hidden && Date.now() - cloudTried > CLOUD_EVERY) cloudUpload(); }, 30e3);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) cloudCheck();
    else if (Date.now() - cloudTried > 60e3) cloudUpload();
  });
}

// ---------- book + jobs sheets ----------
const bookEl = document.getElementById('book'), jobsEl = document.getElementById('jobs');
const bookBtn = document.getElementById('book-btn'), jobsBtn = document.getElementById('jobs-btn');
function renderPills() {
  const n = Object.keys(loot.found).length, total = Object.keys(ITEMS).length;
  bookBtn.textContent = `📖 ${n}/${total}`;
  const L = loot.jobs?.list || [], done = L.filter(j => j.have >= j.n).length;
  jobsBtn.textContent = `📋 ${done}/${L.length}`;
  jobsBtn.classList.toggle('ready', L.length > 0 && done === L.length);
  yardsBtn.textContent = yards.length > 1 ? `🏡 ${yardIdx + 1}/${yards.length}` : '🏡';
}
function openBook() {
  const n = Object.keys(loot.found).length;
  bookEl.querySelector('.sub').textContent = `${n} of ${Object.keys(ITEMS).length} found · ${loot.sets.length} of ${SETS.length} sets complete`;
  bookEl.querySelector('.sets').innerHTML = SETS.map(s => {
    const have = s.items.filter(([i]) => loot.found[i]).length, d = DECOS[s.reward], done = loot.sets.includes(s.k);
    return `<div class="set"><div class="hd"><span>${s.name}</span><span>${have}/${s.items.length}</span></div>`
      + `<div class="rw ${done ? 'got' : ''}">${done ? `✓ Unlocked the ${d.icon} ${d.name}` : `Finish the set to unlock the ${d.icon} ${d.name}`}</div>`
      + (done && !powerHere(s.k) ? `<button class="place" data-set="${s.k}">📍 Place the ${d.name} in ${esc(yardName)}</button>` : '')
      + `<div class="pw">${POWERS[s.k].icon} <b>${POWERS[s.k].name}</b>: ${POWERS[s.k].desc} ${done ? `Place the ${d.name} in a yard to use it there (recharges every 3 h).` : `The ${d.name} gives you this power.`}</div><div class="tiles">`
      + s.items.map(([id, icon, name]) => loot.found[id]
        ? `<button class="tile" data-id="${id}"><span class="e">${icon}</span><small>${name}</small></button>`
        : `<button class="tile no" data-id="${id}"><span class="e">${icon}</span><small>???</small></button>`).join('')
      + '</div></div>';
  }).join('');
  bookEl.querySelector('.fact').textContent = 'Tap a find to read about it.';
  bookEl.hidden = false;
}
bookEl.querySelector('.sets').addEventListener('click', e => {
  const pl = e.target.closest('.place');
  if (pl) { // put a finished set's decoration (and its power) into this yard, free
    const k = pl.dataset.set, set = SETS.find(s => s.k === k);
    if (!loot.sets.includes(k) || powerHere(k)) return;
    bookEl.hidden = true;
    const o = newObj('deco'); o.type = set.reward; o.seed = Math.random(); startPlacing(o);
    return say(`Tap the yard where the ${DECOS[set.reward].name} should go`, 3000);
  }
  const id = e.target.closest('.tile')?.dataset.id, it = ITEMS[id];
  if (!it) return;
  bookEl.querySelector('.fact').textContent = loot.found[id]
    ? `${it.icon} ${it.name} (${RARITY[it.rar]}, ×${loot.found[id]}): ${it.fact}`
    : canFind(id) ? `Not found yet. ${RARITY[it.rar]} · it could turn up in this yard now. Keep an eye out for ✨!`
      : `Not found yet. ${RARITY[it.rar]} · this one won't turn up until the yard has the right thing in it… 🤔`;
});
function openJobs() {
  const L = loot.jobs?.list || [];
  jobsEl.querySelector('.sub').textContent = `+${JOB_STARS} ⭐ each · finish all ${L.length} for +${JOBS_BONUS} ⭐ more · new jobs tomorrow`;
  jobsEl.querySelector('.list').innerHTML = L.map(j => `<div class="job ${j.have >= j.n ? 'done' : ''}"><span class="ck">${j.have >= j.n ? '✅' : '⬜'}</span>`
    + `<span>${esc(j.text)}</span><span class="pr">${j.have}/${j.n}</span></div>`).join('') || '<div class="sub">No jobs yet. Check back soon!</div>';
  jobsEl.hidden = false;
}
bookBtn.onclick = openBook;
const sndBtn = document.getElementById('snd-btn');
const showSnd = () => { sndBtn.textContent = ['🔇', '🔉', '🔊'][snd.soundMode()]; };
showSnd();
sndBtn.onclick = () => {
  const m = snd.cycleMode(); showSnd();
  say(['Sound off 🔇', 'Sound effects only 🔉 (no background sounds)', 'All sounds on 🔊'][m], 2200);
  snd.play('click');
};
jobsBtn.onclick = openJobs;
for (const el of [bookEl, jobsEl]) {
  el.querySelector('.close').onclick = () => { el.hidden = true; };
  el.addEventListener('click', e => { if (e.target === el) el.hidden = true; });
}

// ---------- decorations ----------
function seeded(seed) { let s = Math.floor(seed * 2147483646) + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const STILL_DECO = new Set(['bbush', 'flowers', 'shell', 'mushrooms', 'stones', 'bush', 'ruground', 'rugrect', 'cushion', 'petbed', 'armchair', 'sofa', 'diningset', 'dresser', 'bookshelf']); // nothing on these moves
function drawDeco(o, time, dk) {
  if (!STILL_DECO.has(o.type)) return drawDecoNow(o, time, dk);
  const f = DECOS[o.type]?.furn;
  still(o, f ? furnIdx(o) : '', f ? 72 : 50, f ? 98 : 50, f ? 66 : 44, () => drawDecoNow(o, time, dk));
}
function drawDecoNow(o, time, dk) {
  if (DECOS[o.type]?.furn) return drawFurn(o, time, dk);
  const c = ctx, r = seeded(o.seed || 0.5), { x, y } = o;
  if (o.type === 'bbush') { // butterfly bush: a leafy mound with purple flower spikes
    c.fillStyle = '#0003'; c.beginPath(); c.ellipse(x + 3, y + 4, 26, 10, 0, 0, 7); c.fill();
    for (let i = 0; i < 7; i++) { c.fillStyle = ['#3f7a2e', '#4d8a36', '#5c9a40'][i % 3]; c.beginPath(); c.arc(x + (r() - 0.5) * 34, y - 6 - r() * 12, 10 + r() * 6, 0, 7); c.fill(); }
    for (let i = 0; i < 6; i++) {
      const fx = x + (r() - 0.5) * 36, fy = y - 14 - r() * 14;
      c.fillStyle = r() < 0.5 ? '#9b5fd0' : '#b77df0';
      for (let k = 0; k < 4; k++) { c.beginPath(); c.ellipse(fx, fy - k * 3.2, 3.4 - k * 0.6, 2.6, 0, 0, 7); c.fill(); }
    }
    return;
  }
  if (DECOS[o.type]?.emoji) { // collection rewards: a big emoji standing in the yard
    c.fillStyle = '#0003'; c.beginPath(); c.ellipse(x + 3, y + 4, 22, 9, 0, 0, 7); c.fill();
    const pk = powerOfDeco(o.type);
    if (pk) { // its power's charge: a ring that fills gold, then glows when it's ready to tap
      const left = powerLeft(pk), cy = y - 22, R = 34;
      if (!left) {
        const pu = 0.5 + 0.5 * Math.sin(time * 3), gl = c.createRadialGradient(x, cy, 10, x, cy, R + 14);
        gl.addColorStop(0, `rgba(190,255,150,${0.35 + 0.25 * pu})`); gl.addColorStop(1, 'rgba(190,255,150,0)');
        c.fillStyle = gl; c.beginPath(); c.arc(x, cy, R + 14, 0, 7); c.fill();
      }
      c.lineCap = 'round'; c.lineWidth = 5;
      c.strokeStyle = '#0003'; c.beginPath(); c.arc(x, cy, R, 0, 7); c.stroke();
      c.strokeStyle = left ? '#ffd84a' : '#8fe06a';
      c.beginPath(); c.arc(x, cy, R, -Math.PI / 2, -Math.PI / 2 + (1 - left / POWER_RECHARGE) * Math.PI * 2); c.stroke();
      if (pk === 'gems' && loot.boostUntil > Date.now()) drawText(c, textSprite(`⭐×2 · ${Math.ceil((loot.boostUntil - Date.now()) / 60e3)} min`, 'bold 11px system-ui', '#ffe27a', '#000a', 3), x, cy - R - 12);
    }
    const sz = DECOS[o.type].size || 52; drawEmoji(c, DECOS[o.type].icon, x, y - sz * 0.42, sz); return;
  }
  if (o.type === 'flowers') {
    const cols = ['#f26d8f', '#f7d14a', '#b77df0', '#fff', '#ff8f4a'];
    for (let i = 0; i < 6; i++) {
      const fx = x + (r() - 0.5) * 34, fy = y + (r() - 0.5) * 26, col = cols[Math.floor(r() * cols.length)];
      c.fillStyle = '#4f8f3a'; c.beginPath(); c.ellipse(fx + 4, fy + 3, 5, 2.5, 0.6, 0, 7); c.fill();
      c.fillStyle = col; for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; c.beginPath(); c.arc(fx + Math.cos(a) * 3.2, fy + Math.sin(a) * 3.2, 2.6, 0, 7); c.fill(); }
      c.fillStyle = '#f5c242'; c.beginPath(); c.arc(fx, fy, 1.8, 0, 7); c.fill();
    }
  } else if (o.type === 'shell') {
    c.save(); c.translate(x, y); c.rotate((o.seed || 0) * 6);
    c.fillStyle = '#0002'; c.beginPath(); c.ellipse(2, 3, 13, 10, 0, 0, 7); c.fill();
    c.fillStyle = '#f6d5c4'; c.beginPath(); c.moveTo(0, 8); c.arc(0, 0, 12, Math.PI * 1.05, Math.PI * 1.95); c.closePath(); c.fill();
    c.strokeStyle = '#d99c86'; c.lineWidth = 1.2; for (let k = 0; k < 6; k++) { const a = Math.PI * (1.1 + k * 0.16); c.beginPath(); c.moveTo(0, 8); c.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); c.stroke(); }
    c.fillStyle = '#e8b4a0'; c.beginPath(); c.ellipse(0, 9, 4, 2.5, 0, 0, 7); c.fill();
    c.restore();
  } else if (o.type === 'mushrooms') {
    for (let i = 0; i < 3; i++) {
      const mx = x + (r() - 0.5) * 24, my = y + (r() - 0.5) * 18, mr = 5 + r() * 4;
      c.fillStyle = '#0002'; c.beginPath(); c.arc(mx + 2, my + 3, mr, 0, 7); c.fill();
      c.fillStyle = '#d8392f'; c.beginPath(); c.arc(mx, my, mr, 0, 7); c.fill();
      c.fillStyle = '#fff'; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(mx + (r() - 0.5) * mr * 1.2, my + (r() - 0.5) * mr * 1.2, 1.2 + r(), 0, 7); c.fill(); }
    }
  } else if (o.type === 'stones') {
    for (let i = 0; i < 3; i++) {
      const sx = x + (i - 1) * 24, sy = y + (r() - 0.5) * 8;
      c.fillStyle = '#0002'; c.beginPath(); c.ellipse(sx + 2, sy + 3, 11, 8, 0, 0, 7); c.fill();
      c.fillStyle = '#a49c90'; c.beginPath(); c.ellipse(sx, sy, 11, 8, r(), 0, 7); c.fill();
      c.fillStyle = '#bdb5a8'; c.beginPath(); c.ellipse(sx - 2, sy - 2, 6, 4, 0, 0, 7); c.fill();
    }
  } else if (o.type === 'bush') {
    c.fillStyle = '#0003'; c.beginPath(); c.ellipse(x + 6, y + 8, 30, 24, 0, 0, 7); c.fill();
    for (const [dx, dy, rr, col] of [[-12, 4, 16, '#3f7a2c'], [12, 4, 16, '#3f7a2c'], [0, -8, 18, '#4a8a33'], [-6, 2, 14, '#5a9c3c'], [8, -4, 12, '#6aad48']]) { c.fillStyle = col; c.beginPath(); c.arc(x + dx, y + dy, rr, 0, 7); c.fill(); }
    c.fillStyle = '#e8484f'; for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(x + (r() - 0.5) * 34, y + (r() - 0.5) * 26, 2, 0, 7); c.fill(); }
  } else if (o.type === 'lantern') {
    c.fillStyle = '#0003'; c.beginPath(); c.ellipse(x + 4, y + 6, 12, 9, 0, 0, 7); c.fill();
    c.fillStyle = '#3b2a1a'; c.beginPath(); c.roundRect(x - 10, y - 10, 20, 20, 4); c.fill();
    const glow = 0.45 + 0.55 * dk + Math.sin(time * 7 + x) * 0.05;
    c.fillStyle = `rgba(255,${Math.round(190 + 40 * dk)},90,${glow})`; c.beginPath(); c.roundRect(x - 6, y - 6, 12, 12, 3); c.fill();
    c.strokeStyle = '#3b2a1a'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x, y + 6); c.moveTo(x - 6, y); c.lineTo(x + 6, y); c.stroke();
  }
}

// ---------- furniture ----------
// Rugs, beds, sofas and tables are seen from above (they turn with ⟳); lamps, shelves, the clock and the like stand up.
const furnIdx = o => { const n = FURN_PAL[DECOS[o.type].furn].length; return (o.col ?? Math.floor((o.seed || 0) * n)) % n; };
const furnCol = o => FURN_PAL[DECOS[o.type].furn][furnIdx(o)];
function tint(hex, k) { // k > 0 lighter, k < 0 darker
  const n = parseInt(hex.slice(1), 16), f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k);
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
const BOOK_COLS = ['#c0392b', '#2e86c1', '#27ae60', '#f1c40f', '#8e44ad', '#e67e22', '#16a085', '#ecf0f1'];
function drawFurn(o, time, dk) {
  const c = ctx, m = furnCol(o), r = seeded(o.seed || 0.5), { x, y } = o;
  const box = (col, bx, by, w, h, rad = 4) => { c.fillStyle = col; c.beginPath(); c.roundRect(bx, by, w, h, rad); c.fill(); };
  const oval = (col, ex, ey, rx, ry) => { c.fillStyle = col; c.beginPath(); c.ellipse(ex, ey, rx, ry, 0, 0, 7); c.fill(); };
  const shadow = (rx, ry, dx = 4, dy = 5) => oval('#0003', x + dx, y + dy, rx, ry);
  switch (o.type) {
case 'ruground': {
      oval(tint(m, 0.75), x, y, 47, 47);
      c.strokeStyle = tint(m, 0.75); c.lineWidth = 1.5;
      for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; c.beginPath(); c.moveTo(x + Math.cos(a) * 46, y + Math.sin(a) * 46); c.lineTo(x + Math.cos(a) * 51, y + Math.sin(a) * 51); c.stroke(); }
      oval(m, x, y, 43, 43); oval(tint(m, 0.4), x, y, 33, 33); oval(tint(m, -0.15), x, y, 24, 24); oval(tint(m, 0.55), x, y, 13, 13); oval(m, x, y, 5, 5);
      c.strokeStyle = tint(m, 0.55); c.lineWidth = 2; c.setLineDash([4, 4]); c.lineDashOffset = 0; c.beginPath(); c.arc(x, y, 38, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      return;
    }
    case 'rugrect': {
      const w = 112, h = 66;
      c.strokeStyle = tint(m, 0.7); c.lineWidth = 1.5;
      for (let i = 0; i <= 12; i++) { const yy = y - h / 2 + 3 + i * (h - 6) / 12; c.beginPath(); c.moveTo(x - w / 2 - 6, yy); c.lineTo(x + w / 2 + 6, yy); c.stroke(); }
      box(m, x - w / 2, y - h / 2, w, h, 3);
      for (let i = 0; i < 7; i++) if (i % 2) box(tint(m, 0.45), x - w / 2 + 6 + i * (w - 12) / 7, y - h / 2 + 4, (w - 12) / 7, h - 8, 0);
      c.fillStyle = tint(m, -0.25); c.beginPath(); c.moveTo(x, y - 18); c.lineTo(x + 18, y); c.lineTo(x, y + 18); c.lineTo(x - 18, y); c.closePath(); c.fill();
      c.fillStyle = tint(m, 0.7); c.beginPath(); c.moveTo(x, y - 8); c.lineTo(x + 8, y); c.lineTo(x, y + 8); c.lineTo(x - 8, y); c.closePath(); c.fill();
      return;
    }
    case 'cushion': {
      shadow(22, 20, 3, 4);
      box(tint(m, -0.2), x - 22, y - 22, 44, 44, 13); box(m, x - 20, y - 21, 40, 40, 12); box(tint(m, 0.18), x - 14, y - 16, 28, 26, 9);
      c.strokeStyle = tint(m, -0.2); c.lineWidth = 1.2;
      for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c.beginPath(); c.moveTo(x, y - 1); c.lineTo(x + dx * 14, y - 1 + dy * 14); c.stroke(); }
      oval(tint(m, -0.35), x, y - 1, 3, 3);
      return;
    }
    case 'petbed': {
      shadow(42, 31);
      oval(tint(m, -0.3), x, y + 2, 40, 30); oval(m, x, y, 40, 29); oval(tint(m, -0.15), x, y + 3, 31, 21);
      oval(tint(m, 0.6), x, y + 4, 29, 19); oval(tint(m, 0.75), x - 6, y + 1, 16, 9);
      c.strokeStyle = tint(m, 0.35); c.lineWidth = 1.2; c.setLineDash([3, 3]); c.beginPath(); c.ellipse(x, y, 36, 25, 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); c.setLineDash([]);
      for (let i = 0; i < 5; i++) oval('#fff8', x - 18 + i * 9, y + 10 + (i % 2) * 3, 1.6, 1.6); // little paw-print dots
      return;
    }
    case 'armchair': {
      shadow(28, 26);
      box(tint(m, -0.3), x - 27, y - 26, 54, 52, 10);
      box(tint(m, -0.12), x - 27, y - 26, 54, 16, 9); // back
      box(tint(m, -0.05), x - 27, y - 20, 13, 46, 7); box(tint(m, -0.05), x + 14, y - 20, 13, 46, 7); // arms
      box(m, x - 14, y - 10, 28, 34, 6); box(tint(m, 0.2), x - 11, y - 7, 22, 12, 5);
      c.fillStyle = tint(m, 0.5); c.save(); c.translate(x - 7, y - 10); c.rotate(-0.3); c.beginPath(); c.roundRect(-7, -6, 14, 12, 4); c.fill(); c.restore();
      return;
    }
    case 'sofa': {
      shadow(56, 28);
      box(tint(m, -0.3), x - 54, y - 27, 108, 54, 11);
      box(tint(m, -0.12), x - 54, y - 27, 108, 17, 10);
      box(tint(m, -0.05), x - 54, y - 20, 15, 47, 8); box(tint(m, -0.05), x + 39, y - 20, 15, 47, 8);
      box(m, x - 38, y - 10, 37, 35, 6); box(m, x + 1, y - 10, 37, 35, 6);
      box(tint(m, 0.18), x - 35, y - 7, 31, 12, 5); box(tint(m, 0.18), x + 4, y - 7, 31, 12, 5);
      for (const [px, a, k] of [[-30, -0.35, 0.5], [30, 0.35, 0.7]]) { c.fillStyle = tint(m, k); c.save(); c.translate(x + px, y - 9); c.rotate(a); c.beginPath(); c.roundRect(-8, -7, 16, 14, 4); c.fill(); c.restore(); }
      return;
    }
    case 'coffeetable': {
      shadow(36, 22);
      box(tint(m, -0.35), x - 35, y - 20, 70, 42, 7); box(m, x - 34, y - 21, 68, 40, 6);
      c.strokeStyle = tint(m, -0.12); c.lineWidth = 1;
      for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo(x - 30, y - 21 + i * 8); c.bezierCurveTo(x - 10, y - 23 + i * 8, x + 10, y - 19 + i * 8, x + 30, y - 21 + i * 8); c.stroke(); }
      c.save(); c.translate(x - 15, y + 2); c.rotate(0.25); box('#2e86c1', -10, -7, 20, 14, 2); box('#f4efe4', -9, -6, 1.5, 12, 0); box('#c0392b', -8, -8, 18, 4, 1); c.restore();
      oval('#f4efe4', x + 16, y, 9, 9); oval('#e8dcc8', x + 16, y, 6.5, 6.5); oval('#f4efe4', x + 15, y - 1, 5, 5); oval('#7a4a22', x + 15, y - 1, 3.8, 3.8);
      c.strokeStyle = '#f4efe4'; c.lineWidth = 2; c.beginPath(); c.arc(x + 21, y - 1, 2.5, -1.4, 1.4); c.stroke();
      c.strokeStyle = '#ffffff99'; c.lineWidth = 1.5;
      for (let i = 0; i < 2; i++) { const k = (time * 0.6 + i * 0.5) % 1, sx = x + 14 + i * 3; c.globalAlpha = 1 - k; c.beginPath(); c.moveTo(sx, y - 4 - k * 14); c.quadraticCurveTo(sx + 4 * Math.sin(time * 3 + i), y - 9 - k * 14, sx, y - 14 - k * 14); c.stroke(); }
      c.globalAlpha = 1;
      return;
    }
    case 'diningset': {
      shadow(48, 44, 3, 4);
      for (let i = 0; i < 4; i++) { // chairs tucked round the table
        const a = i * Math.PI / 2 + Math.PI / 4, cx2 = x + Math.cos(a) * 38, cy2 = y + Math.sin(a) * 38;
        c.save(); c.translate(cx2, cy2); c.rotate(a);
        box(tint(m, -0.3), -10, -11, 20, 22, 4); box(tint(m, -0.1), -8, -9, 16, 18, 3); box(tint(m, -0.4), 7, -11, 6, 22, 3);
        c.restore();
      }
      oval(tint(m, -0.35), x + 1, y + 2, 30, 30); oval(m, x, y, 30, 30); oval(tint(m, 0.15), x - 4, y - 4, 22, 22); oval(m, x, y, 20, 20);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, px = x + Math.cos(a) * 19, py = y + Math.sin(a) * 19; oval('#fdfdf8', px, py, 6.5, 6.5); oval('#e3e0d6', px, py, 4, 4); }
      oval('#cfd8dc', x, y, 7, 7); oval('#d9534f', x - 2, y - 1, 3, 3); oval('#f2c14e', x + 2.5, y + 1, 2.6, 2.6); oval('#5aa95a', x + 1, y - 3, 2.4, 2.4); // fruit bowl
      return;
    }
    case 'bathtub': {
      shadow(48, 28);
      box(tint(m, -0.25), x - 47, y - 26, 94, 54, 26); box(m, x - 47, y - 28, 94, 54, 26);
      box('#f7f7f2', x - 41, y - 23, 82, 44, 21); box('#9fd6ef', x - 36, y - 18, 72, 34, 16);
      c.fillStyle = '#ffffff55'; c.beginPath(); c.ellipse(x - 14, y - 8, 14, 3, -0.1, 0, 7); c.fill();
      box('#d4af37', x + 36, y - 6, 9, 10, 3); box('#f1d36b', x + 31, y - 3, 8, 4, 2); // tap
      const dx = Math.sin(time * 0.7) * 16, dy = Math.cos(time * 0.9) * 5; // rubber duck bobbing about
      oval('#f7c62f', x + dx, y + dy, 6, 5); oval('#f7c62f', x + dx + 4, y + dy - 4, 3.5, 3.5); oval('#f08a24', x + dx + 7, y + dy - 4, 2, 1.2);
      for (let i = 0; i < 9; i++) { const bx = x - 30 + r() * 60, by = y - 13 + r() * 24, br = 3 + r() * 4 + Math.sin(time * 2 + i) * 0.8; oval('#ffffffd8', bx, by, br, br); oval('#fff', bx - br * 0.3, by - br * 0.3, br * 0.3, br * 0.3); }
      return;
    }
    case 'plant': {
      shadow(16, 6, 2, 1);
      for (let i = 0; i < 7; i++) { // big leaves fanning out of the pot, swaying a little
        const a = -Math.PI / 2 + (i - 3) * 0.38 + Math.sin(time * 1.3 + i) * 0.04, L = 26 + r() * 12;
        c.save(); c.translate(x, y - 22); c.rotate(a);
        c.fillStyle = i % 2 ? '#3f8a3a' : '#4fa047'; c.beginPath(); c.ellipse(L * 0.55, 0, L * 0.55, 8, 0, 0, 7); c.fill();
        c.strokeStyle = '#2f6a2c'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, 0); c.lineTo(L, 0); c.stroke();
        c.restore();
      }
      c.fillStyle = m; c.beginPath(); c.moveTo(x - 14, y - 22); c.lineTo(x + 14, y - 22); c.lineTo(x + 10, y); c.lineTo(x - 10, y); c.closePath(); c.fill();
      box(tint(m, 0.25), x - 16, y - 25, 32, 6, 2); box(tint(m, -0.2), x - 11, y - 12, 22, 3, 1);
      return;
    }
    case 'floorlamp': {
      if (dk > 0.05) { // a pool of light on the floor
        const g = c.createRadialGradient(x, y, 4, x, y, 46); g.addColorStop(0, `rgba(255,226,150,${0.45 * dk})`); g.addColorStop(1, 'rgba(255,226,150,0)');
        c.fillStyle = g; c.beginPath(); c.ellipse(x, y, 46, 18, 0, 0, 7); c.fill();
      }
      shadow(14, 5, 2, 1);
      oval('#3a3a40', x, y, 12, 4); c.strokeStyle = '#4a4a52'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 66); c.stroke();
      oval(`rgba(255,${Math.round(220 + 20 * dk)},150,${0.5 + 0.5 * dk})`, x, y - 66, 12, 4);
      c.fillStyle = m; c.beginPath(); c.moveTo(x - 11, y - 90); c.lineTo(x + 11, y - 90); c.lineTo(x + 18, y - 66); c.lineTo(x - 18, y - 66); c.closePath(); c.fill();
      c.fillStyle = tint(m, 0.3); c.beginPath(); c.moveTo(x - 11, y - 90); c.lineTo(x - 3, y - 90); c.lineTo(x - 6, y - 66); c.lineTo(x - 18, y - 66); c.closePath(); c.fill();
      box(tint(m, -0.25), x - 18, y - 68, 36, 3, 1);
      return;
    }
    case 'dresser': {
      shadow(32, 7, 3, 1);
      box(tint(m, -0.35), x - 26, y - 4, 4, 5, 1); box(tint(m, -0.35), x + 22, y - 4, 4, 5, 1); // feet
      box(tint(m, -0.25), x - 30, y - 50, 60, 47, 4); box(tint(m, 0.12), x - 32, y - 53, 64, 6, 2);
      for (let i = 0; i < 3; i++) { box(m, x - 26, y - 45 + i * 14, 52, 12, 2); oval('#d4af37', x - 12, y - 39 + i * 14, 2.2, 2.2); oval('#d4af37', x + 12, y - 39 + i * 14, 2.2, 2.2); }
      oval(tint(m, -0.25), x, y - 70, 15, 19); // mirror
      const g = c.createLinearGradient(x - 12, y - 86, x + 12, y - 54); g.addColorStop(0, '#e8f4fb'); g.addColorStop(1, '#9cc4dc');
      c.fillStyle = g; c.beginPath(); c.ellipse(x, y - 70, 12, 16, 0, 0, 7); c.fill();
      c.strokeStyle = '#ffffffcc'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 6, y - 78); c.lineTo(x + 1, y - 82); c.stroke();
      oval('#f29bb8', x + 22, y - 56, 4, 3); box('#7fa8c9', x - 26, y - 61, 7, 8, 2); // perfume and a little pot
      return;
    }
    case 'bookshelf': {
      shadow(30, 7, 3, 1);
      box(tint(m, -0.2), x - 28, y - 80, 56, 80, 3); box(tint(m, -0.5), x - 24, y - 76, 48, 72, 1);
      for (let s = 0; s < 3; s++) {
        const by = y - 76 + s * 24 + 22; box(m, x - 26, by, 52, 3, 1);
        let bx = x - 23;
        while (bx < x + 20) {
          const bw = 3 + Math.floor(r() * 4), bh = 12 + r() * 8;
          if (r() < 0.12 && bx < x + 10) { c.save(); c.translate(bx, by); c.rotate(-0.35); box(BOOK_COLS[Math.floor(r() * 8)], 0, -bh, bw, bh, 1); c.restore(); bx += bh * 0.4 + bw; continue; } // one leaning over
          box(BOOK_COLS[Math.floor(r() * 8)], bx, by - bh, bw, bh, 1); bx += bw + 0.6;
        }
      }
      box(tint(m, 0.15), x - 30, y - 82, 60, 5, 2);
      oval('#c0392b', x + 18, y - 87, 5, 5); oval('#3f8a3a', x + 15, y - 91, 4, 2.5); // an apple on top
      return;
    }
    case 'clock': {
      shadow(16, 5, 2, 1);
      box(tint(m, -0.25), x - 15, y - 96, 30, 96, 3); box(m, x - 13, y - 94, 26, 92, 2);
      c.fillStyle = tint(m, 0.1); c.beginPath(); c.moveTo(x - 17, y - 98); c.quadraticCurveTo(x, y - 116, x + 17, y - 98); c.closePath(); c.fill();
      box(tint(m, -0.3), x - 17, y - 100, 34, 5, 2); box(tint(m, -0.3), x - 17, y - 5, 34, 5, 2);
      const fy = y - 80; oval('#d4af37', x, fy, 11.5, 11.5); oval('#fbf6e9', x, fy, 10, 10);
      c.fillStyle = '#333'; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.fillRect(x + Math.cos(a) * 8 - 0.6, fy + Math.sin(a) * 8 - 0.6, 1.2, 1.2); }
      const now = new Date(), mn = now.getMinutes() + now.getSeconds() / 60, hr = (now.getHours() % 12) + mn / 60; // the real time
      c.strokeStyle = '#222'; c.lineCap = 'round';
      c.lineWidth = 1.8; c.beginPath(); c.moveTo(x, fy); c.lineTo(x + Math.sin(hr / 12 * Math.PI * 2) * 5, fy - Math.cos(hr / 12 * Math.PI * 2) * 5); c.stroke();
      c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, fy); c.lineTo(x + Math.sin(mn / 60 * Math.PI * 2) * 7.5, fy - Math.cos(mn / 60 * Math.PI * 2) * 7.5); c.stroke();
      c.lineCap = 'butt';
      box('#2a1e16', x - 8, y - 64, 16, 50, 3);
      const sw = Math.sin(time * Math.PI) * 0.32, px = x + Math.sin(sw) * 30, py = y - 62 + Math.cos(sw) * 30;
      c.strokeStyle = '#c9a43a'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y - 62); c.lineTo(px, py); c.stroke(); oval('#e6c14e', px, py, 5, 5);
      return;
    }
    case 'tv': {
      shadow(38, 7, 3, 1);
      box(tint(m, -0.3), x - 36, y - 24, 72, 24, 3); box(m, x - 34, y - 22, 32, 20, 2); box(m, x + 2, y - 22, 32, 20, 2);
      oval('#d4af37', x - 5, y - 12, 1.8, 1.8); oval('#d4af37', x + 5, y - 12, 1.8, 1.8);
      box('#1e1e24', x - 4, y - 30, 8, 7, 1); box('#1e1e24', x - 36, y - 76, 72, 48, 6);
      const sx = x - 32, sy = y - 72, sw = 64, sh = 40, hue = (time * 25) % 360;
      c.save(); c.beginPath(); c.roundRect(sx, sy, sw, sh, 3); c.clip();
      const g = c.createLinearGradient(sx, sy, sx, sy + sh); g.addColorStop(0, `hsl(${hue},70%,70%)`); g.addColorStop(1, `hsl(${(hue + 60) % 360},60%,55%)`);
      c.fillStyle = g; c.fillRect(sx, sy, sw, sh);
      box('#6ab04c', sx, sy + sh - 8, sw, 8, 0);
      const tx = sx + ((time * 14) % (sw + 30)) - 15, ty = sy + sh - 11 + Math.abs(Math.sin(time * 5)) * -2; // a cartoon turtle strolls across
      oval('#2d7a34', tx, ty, 8, 5.5); oval('#7cc46e', tx + 8, ty + 1, 3.2, 2.8); oval('#7cc46e', tx - 5, ty + 4, 2, 1.5); oval('#7cc46e', tx + 4, ty + 4, 2, 1.5);
      oval('#fff', tx + 9, ty, 1, 1); oval('#ffe27a', sx + sw - 10, sy + 8, 5, 5);
      c.fillStyle = '#ffffff22'; c.fillRect(sx, sy, sw, 4 + Math.sin(time * 9) * 1);
      c.restore();
      c.strokeStyle = '#555'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x - 6, y - 76); c.lineTo(x - 14, y - 90); c.moveTo(x + 6, y - 76); c.lineTo(x + 16, y - 88); c.stroke(); // bunny ears
      return;
    }
    case 'kitchen': {
      shadow(46, 7, 3, 1);
      box(tint(m, -0.3), x - 44, y - 48, 88, 48, 3);
      box('#3a3a40', x - 40, y - 42, 38, 38, 3); box('#151518', x - 35, y - 32, 28, 20, 3); // oven
      oval(dk > 0.1 || Math.sin(time * 0.5) > 0 ? '#ff8a3a55' : '#ff8a3a22', x - 21, y - 22, 12, 8);
      box('#cfcfd4', x - 34, y - 39, 26, 3, 1);
      box(m, x + 2, y - 42, 19, 38, 2); box(m, x + 23, y - 42, 18, 38, 2); oval('#d4af37', x + 18, y - 24, 1.8, 1.8); oval('#d4af37', x + 26, y - 24, 1.8, 1.8);
      box('#e8e4dc', x - 47, y - 53, 94, 7, 2);
      oval('#333', x - 30, y - 54, 8, 2); oval('#333', x - 12, y - 54, 8, 2);
      box('#8a8f99', x - 39, y - 66, 18, 12, 3); box('#a9aeb6', x - 41, y - 68, 22, 3, 1); oval('#555', x - 30, y - 70, 2.5, 1.5); // pot
      c.strokeStyle = '#ffffffaa'; c.lineWidth = 2;
      for (let i = 0; i < 3; i++) { const k = (time * 0.5 + i / 3) % 1, sx2 = x - 34 + i * 4; c.globalAlpha = (1 - k) * 0.8; c.beginPath(); c.moveTo(sx2, y - 72 - k * 18); c.quadraticCurveTo(sx2 + 5 * Math.sin(time * 2 + i), y - 78 - k * 18, sx2, y - 84 - k * 18); c.stroke(); }
      c.globalAlpha = 1;
      box('#c0392b', x - 8, y - 61, 14, 8, 3); box('#f4efe4', x + 14, y - 66, 10, 13, 2); oval('#5aa95a', x + 19, y - 68, 5, 3); // pan and a herb pot
      return;
    }
    case 'fireplace': {
      shadow(46, 8, 3, 1);
      box(tint(m, -0.2), x - 42, y - 72, 84, 72, 2);
      c.strokeStyle = tint(m, -0.35); c.lineWidth = 1;
      for (let i = 1; i < 9; i++) { const by = y - 72 + i * 8; c.beginPath(); c.moveTo(x - 42, by); c.lineTo(x + 42, by); c.stroke(); for (let bx = x - 42 + (i % 2 ? 7 : 0); bx < x + 42; bx += 14) { c.beginPath(); c.moveTo(bx, by - 8); c.lineTo(bx, by); c.stroke(); } }
      box('#5a3a20', x - 48, y - 78, 96, 9, 2); box('#b07a48', x - 48, y - 80, 96, 6, 2); // mantel shelf
      c.fillStyle = '#20150e'; c.beginPath(); c.moveTo(x - 25, y); c.lineTo(x - 25, y - 32); c.quadraticCurveTo(x, y - 52, x + 25, y - 32); c.lineTo(x + 25, y); c.closePath(); c.fill();
      box('#5a3a22', x - 17, y - 8, 34, 6, 3); box('#6b4a2a', x - 14, y - 12, 28, 6, 3);
      const g = c.createRadialGradient(x, y - 12, 2, x, y - 16, 30); g.addColorStop(0, `rgba(255,170,60,${0.5 + 0.1 * Math.sin(time * 9)})`); g.addColorStop(1, 'rgba(255,120,40,0)');
      c.fillStyle = g; c.fillRect(x - 25, y - 46, 50, 46);
      for (const [fx, fh, col, sp] of [[-9, 20, '#ff7a1a', 7], [8, 18, '#ff7a1a', 8.5], [0, 26, '#ffa733', 6], [-3, 14, '#ffe27a', 10], [4, 12, '#ffe27a', 11]]) {
        const h = fh * (0.85 + 0.15 * Math.sin(time * sp + fx)), lean = Math.sin(time * sp * 0.7 + fx) * 3;
        c.fillStyle = col; c.beginPath(); c.moveTo(x + fx - 6, y - 10); c.quadraticCurveTo(x + fx - 7, y - 10 - h * 0.6, x + fx + lean, y - 10 - h); c.quadraticCurveTo(x + fx + 7, y - 10 - h * 0.6, x + fx + 6, y - 10); c.closePath(); c.fill();
      }
      box('#f4efe4', x - 34, y - 90, 5, 12, 1); oval(`rgba(255,200,80,${0.8 + 0.2 * Math.sin(time * 12)})`, x - 31.5, y - 93, 2, 3.5); // candle
      box('#d4af37', x + 14, y - 96, 18, 18, 2); box('#9fd6ef', x + 16, y - 94, 14, 14, 1); oval('#2d7a34', x + 23, y - 86, 4, 3); oval('#7cc46e', x + 27, y - 86, 1.8, 1.6); // turtle portrait
      return;
    }
  }
}

// ---------- structures ----------
function drawMud(o, time) {
  const c = ctx, { rx, ry } = MUD;
  c.save(); c.translate(o.x, o.y);
  const g = c.createRadialGradient(-rx * 0.2, -ry * 0.2, 5, 0, 0, rx);
  g.addColorStop(0, '#7a5534'); g.addColorStop(1, '#4e3420');
  c.fillStyle = '#6b4c30'; c.beginPath(); c.ellipse(0, 0, rx + 8, ry + 6, 0, 0, 7); c.fill();
  c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, 7); c.fill();
  c.fillStyle = '#ffffff22';
  for (const [x, y, r] of [[-0.4, -0.3, 10], [0.3, 0.2, 7], [0.1, -0.5, 5]]) { c.beginPath(); c.ellipse(x * rx, y * ry, r, r * 0.5, 0.3, 0, 7); c.fill(); }
  for (let i = 0; i < 3; i++) { // bubbles
    const k = (time * 0.5 + i / 3) % 1;
    c.strokeStyle = `rgba(40,25,12,${1 - k})`; c.lineWidth = 1.5;
    c.beginPath(); c.arc(Math.sin(i * 2.3) * rx * 0.5, Math.cos(i * 1.9) * ry * 0.4, 2 + k * 5, 0, 7); c.stroke();
  }
  c.restore();
}
const drawSlide = o => still(o, SLIDE.len, SLIDE.len / 2 + 64, SLIDE.w / 2 + 14, SLIDE.w / 2 + 26, () => drawSlideNow(o));
function drawSlideNow(o) {
  const c = ctx, L = SLIDE.len, w = SLIDE.w, lo = o.x - L / 2;
  c.fillStyle = '#0003'; // shadow grows toward the high end
  c.beginPath(); c.moveTo(lo + 4, o.y - w / 2 + 6); c.lineTo(lo + L + 26, o.y - w / 2 + 22); c.lineTo(lo + L + 26, o.y + w / 2 + 22); c.lineTo(lo + 4, o.y + w / 2 + 6); c.fill();
  c.fillStyle = '#9a6e40'; c.beginPath(); c.roundRect(lo + L - 6, o.y - w / 2 - 8, 48, w + 16, 6); c.fill(); // platform
  c.strokeStyle = '#6b4a2a'; c.lineWidth = 3;
  for (let i = 0; i < 4; i++) { const x = lo + L + 46 + i * 0; c.beginPath(); c.moveTo(lo + L + 44, o.y - w / 2 - 4 + i * (w + 8) / 3); c.lineTo(lo + L + 58, o.y - w / 2 - 4 + i * (w + 8) / 3); c.stroke(); } // ladder
  const g = c.createLinearGradient(lo, 0, lo + L, 0);
  g.addColorStop(0, '#e0483f'); g.addColorStop(1, '#ff9a7a');
  c.fillStyle = g; c.fillRect(lo, o.y - w / 2, L, w);
  c.fillStyle = '#b22f28'; c.fillRect(lo, o.y - w / 2 - 4, L, 5); c.fillRect(lo, o.y + w / 2 - 1, L, 5); // rails
  c.strokeStyle = '#ffffff44'; c.lineWidth = 2; c.beginPath(); c.moveTo(lo + 6, o.y - w / 4); c.lineTo(lo + L - 6, o.y - w / 4); c.stroke();
}
// how high up the slide a turtle is (0 = ground, 1 = top), for drawing it bigger
function slideLift(t, sl) {
  const q = loc(sl, t), h = SLIDE.len / 2;
  if (Math.abs(q.y) > SLIDE.w / 2 + 6 || q.x < -h || q.x > h + 20) return 0;
  return clamp((q.x + h) / SLIDE.len, 0, 1);
}
function drawMirror(o, time) {
  const c = ctx, { x, y } = o;
  c.fillStyle = '#0003'; c.beginPath(); c.ellipse(x + 4, y + 22, 26, 8, 0, 0, 7); c.fill();
  c.fillStyle = '#6b4a2a'; c.fillRect(x - 20, y + 16, 40, 6); // stand
  c.fillStyle = '#8a5f34'; c.beginPath(); c.ellipse(x, y - 8, 22, 28, 0, 0, 7); c.fill();
  const g = c.createLinearGradient(x - 18, y - 34, x + 18, y + 18);
  g.addColorStop(0, '#dff3ff'); g.addColorStop(0.5, '#9cc7df'); g.addColorStop(1, '#cfe7f5');
  c.fillStyle = g; c.beginPath(); c.ellipse(x, y - 8, 17, 23, 0, 0, 7); c.fill();
  if (turtles.some(t => t.rest?.kind === 'mirror' && dist(t, o) < 90)) { // a little reflection looking back
    c.fillStyle = '#7f9c4c'; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill();
    c.fillStyle = '#111'; c.beginPath(); c.arc(x - 3, y - 2, 1.4, 0, 7); c.arc(x + 3, y - 2, 1.4, 0, 7); c.fill();
  }
  c.strokeStyle = '#ffffffaa'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 9, y - 22); c.lineTo(x - 3, y - 28); c.stroke();
}
function drawLampGlow(o, dk) {
  const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, LAMP_R);
  g.addColorStop(0, `rgba(255,190,90,${0.22 + 0.1 * dk})`); g.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y, LAMP_R, 0, 7); ctx.fill();
}
function drawLamp(o, time) {
  const c = ctx, { x, y } = o;
  c.strokeStyle = '#333'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 30, y - 10, x + 40, y - 40); c.stroke(); // cord
  c.fillStyle = '#3a3a3a'; c.beginPath(); c.arc(x, y, 17, 0, 7); c.fill();
  c.fillStyle = '#6a6a6a'; c.beginPath(); c.arc(x, y, 13, 0, 7); c.fill();
  c.fillStyle = `rgba(255,${200 + Math.sin(time * 3) * 20},110,1)`; c.beginPath(); c.arc(x, y, 8, 0, 7); c.fill();
  c.fillStyle = '#fff8'; c.beginPath(); c.arc(x - 3, y - 3, 3, 0, 7); c.fill();
}


function drawPond(o, time) {
  const c = ctx, { rx, ry } = POND;
  c.save(); c.translate(o.x, o.y);
  sprite('pond' + rx, 0, 0, rx + 18, ry + 16, rx + 18, ry + 16, () => {
  const c = ctx;
  c.fillStyle = '#7d766a'; c.beginPath(); c.ellipse(0, 0, rx + 13, ry + 11, 0, 0, 7); c.fill();
  for (let i = 0; i < 30; i++) {
    const a = i / 30 * Math.PI * 2;
    c.fillStyle = ['#9a9284', '#857d70', '#aaa294'][i % 3];
    c.beginPath(); c.ellipse(Math.cos(a) * (rx + 6), Math.sin(a) * (ry + 5), 9, 7, a, 0, 7); c.fill();
  }
  const g = c.createRadialGradient(-rx * 0.2, -ry * 0.2, 10, 0, 0, rx);
  g.addColorStop(0, '#4f9fcc'); g.addColorStop(1, '#2b6c96');
  c.fillStyle = g; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, 7); c.fill();
  });
  c.strokeStyle = '#ffffff38'; c.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const k = (time * 0.15 + i / 4) % 1;
    c.globalAlpha = Math.sin(k * Math.PI) * 0.8;
    c.beginPath(); c.ellipse(Math.sin(i * 2.1) * rx * 0.4, Math.cos(i * 1.7) * ry * 0.35, 10 + k * 30, (10 + k * 30) * 0.6, 0, 0, 7); c.stroke();
  }
  c.globalAlpha = 1;
  sprite('pads' + rx, 0, 0, rx, ry, rx, ry, () => {
  const c = ctx;
  for (const [px, py, pr, flower] of [[-0.55, -0.3, 17, true], [0.5, 0.35, 14, false], [0.15, -0.55, 11, false], [-0.2, 0.5, 12, false]]) {
    const x = px * rx, y = py * ry;
    c.fillStyle = '#4f9a3c'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, pr, 0.3, Math.PI * 2 - 0.1); c.closePath(); c.fill();
    c.strokeStyle = '#3c7a2c'; c.lineWidth = 1; c.stroke();
    if (flower) { c.fillStyle = '#f5a8c8'; for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; c.beginPath(); c.ellipse(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 4, 2.5, a, 0, 7); c.fill(); } c.fillStyle = '#f7d94a'; c.beginPath(); c.arc(x, y, 2.5, 0, 7); c.fill(); }
  }
  });
  c.restore();
}
function drawRock(o, time = 0, dk = 0) {
  if ((ROCKS[o.kind] || ROCKS.rock).look === 'heat') return drawRockNow(o, time, dk); // its cracks glow
  const { rx, ry } = rockDims(o); still(o, rx, rx * 1.2 + 22, ry * 1.2 + 10, ry * 1.2 + 26, () => drawRockNow(o));
}
function drawRockNow(o, time = 0, dk = 0) {
  const c = ctx, R = ROCKS[o.kind] || ROCKS.rock, { rx, ry } = rockDims(o), [dark, mid, light] = R.col, rnd = seeded(o.seed || 0.37);
  c.save(); c.translate(o.x, o.y);
  const blob = (sx, sy, w, h, rot, n = 9, j = 0.12) => { // a lumpy rounded stone outline
    c.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, k = 1 + Math.sin(a * 3 + rot * 5) * j;
      const x = sx + Math.cos(a) * w * k, y = sy + Math.sin(a) * h * k;
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.closePath();
  };
  if (R.look === 'lookout') {
    c.fillStyle = '#0003'; blob(14, 18, rx, ry, 0.2, 14, 0.06); c.fill();
    c.fillStyle = dark; blob(0, 0, rx, ry, 0.2, 14, 0.07); c.fill();
    c.strokeStyle = '#6a5f53'; c.lineWidth = 3; // cliff face: vertical cracks down the front
    for (let i = 0; i < 9; i++) { const x = -rx * 0.75 + i * rx * 0.19; c.beginPath(); c.moveTo(x, ry * 0.35); c.lineTo(x + 4, ry * 0.85 - Math.abs(x / rx) * ry * 0.4); c.stroke(); }
    c.fillStyle = '#7a6f62'; // a path of steps up the front-left
    for (let i = 0; i < 5; i++) { c.beginPath(); c.ellipse(-rx * 0.55 + i * rx * 0.08, ry * 0.7 - i * ry * 0.16, 16, 9, 0.3, 0, 7); c.fill(); }
    c.fillStyle = mid; blob(0, -ry * 0.1, rx * 0.86, ry * 0.8, 0.6, 12, 0.06); c.fill();
    c.fillStyle = light; blob(0, -ry * 0.14, rx * 0.74, ry * 0.64, 0.9, 12, 0.05); c.fill(); // the plateau
    c.fillStyle = mid; c.beginPath(); c.moveTo(rx * 0.55, -ry * 0.55); c.lineTo(rx * 1.12, -ry * 0.78); c.lineTo(rx * 1.05, -ry * 0.6); c.lineTo(rx * 0.7, -ry * 0.3); c.closePath(); c.fill(); // jutting ledge
    c.fillStyle = light; c.beginPath(); c.moveTo(rx * 0.6, -ry * 0.55); c.lineTo(rx * 1.1, -ry * 0.77); c.lineTo(rx * 0.75, -ry * 0.42); c.closePath(); c.fill();
    c.strokeStyle = '#6e6356'; c.lineWidth = 2;
    for (let i = 0; i < 6; i++) { const a = rnd() * 6.28, d = rnd() * 0.6; c.beginPath(); c.moveTo(Math.cos(a) * rx * d, Math.sin(a) * ry * d - ry * 0.12); c.lineTo(Math.cos(a) * rx * d + 14, Math.sin(a) * ry * d - ry * 0.12 + 6); c.stroke(); }
    c.fillStyle = '#6f9a3c88'; for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse((rnd() - 0.5) * rx * 1.6, (rnd() - 0.2) * ry * 0.9, 14, 7, 0, 0, 7); c.fill(); }
  } else if (R.look === 'slab') {
    c.fillStyle = '#0002'; c.beginPath(); c.roundRect(-rx + 6, -ry + 8, rx * 2, ry * 2, 10); c.fill();
    c.fillStyle = dark; c.beginPath(); c.roundRect(-rx, -ry, rx * 2, ry * 2, 10); c.fill();
    c.fillStyle = mid; c.beginPath(); c.roundRect(-rx + 4, -ry + 3, rx * 2 - 8, ry * 2 - 10, 8); c.fill();
    c.strokeStyle = dark; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(-rx * 0.3, -ry + 4); c.lineTo(-rx * 0.22, ry - 8); c.moveTo(rx * 0.4, -ry + 4); c.lineTo(rx * 0.33, ry * 0.2); c.stroke();
    c.fillStyle = light; c.beginPath(); c.roundRect(-rx + 10, -ry + 7, rx * 0.8, ry * 0.5, 6); c.fill();
  } else {
    const n = R.look === 'lumpy' ? 7 : 10, j = R.look === 'lumpy' ? 0.16 : 0.08;
    c.fillStyle = '#0002'; blob(5, 7, rx, ry, 0.2, n, j); c.fill();
    c.fillStyle = dark; blob(0, 0, rx, ry, 0.2, n, j); c.fill();
    c.fillStyle = mid; blob(-5, -5, rx * 0.78, ry * 0.66, 0.5, n, j); c.fill();
    c.fillStyle = light; c.beginPath(); c.ellipse(-rx * 0.25, -ry * 0.3, rx * 0.3, ry * 0.22, 0.2, 0, 7); c.fill();
    if (R.look === 'layers') { // sandstone stripes
      c.strokeStyle = '#b27740aa'; c.lineWidth = 2.5;
      for (const yy of [-0.35, 0, 0.35]) { c.beginPath(); c.ellipse(0, yy * ry, rx * 0.86, ry * 0.18, 0, 0.15, Math.PI - 0.15); c.stroke(); }
    }
    if (R.look === 'lumpy') { c.fillStyle = '#8a4a30'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc((rnd() - 0.5) * rx * 1.2, (rnd() - 0.5) * ry * 1.1, 3 + rnd() * 3, 0, 7); c.fill(); } }
    if (R.look === 'moss') {
      c.fillStyle = '#5f8f3a'; for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse((rnd() - 0.5) * rx * 1.3, (rnd() - 0.6) * ry * 1.1, 8 + rnd() * 10, 5 + rnd() * 6, rnd() * 3, 0, 7); c.fill(); }
      c.fillStyle = '#7fb24e'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc((rnd() - 0.5) * rx * 1.1, (rnd() - 0.6) * ry, 3 + rnd() * 3, 0, 7); c.fill(); }
    }
    if (R.look === 'heat') { // glowing cracks
      const glow = 0.55 + 0.25 * Math.sin(time * 2) + dk * 0.3;
      c.strokeStyle = `rgba(255,${120 + dk * 40 | 0},40,${clamp(glow, 0, 1)})`; c.lineWidth = 2.5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(-rx * 0.5, -ry * 0.1); c.lineTo(-rx * 0.15, ry * 0.15); c.lineTo(rx * 0.2, -ry * 0.05); c.lineTo(rx * 0.5, ry * 0.2);
      c.moveTo(-rx * 0.15, ry * 0.15); c.lineTo(-rx * 0.05, ry * 0.5); c.moveTo(rx * 0.2, -ry * 0.05); c.lineTo(rx * 0.1, -ry * 0.45); c.stroke();
    }
  }
  c.restore();
}
// Hut, cave and log tunnel draw in two passes: a floor under the turtles and a roof over them.
// While a turtle is inside, the roof fades see-through (outline stays solid) so you can watch it in there.
function insideOf(o) {
  if (o.kind === 'hut') return turtles.some(t => dist(t, o) < HUT.r);
  if (o.kind === 'cave') return turtles.some(t => dist(t, o) < CAVE.r);
  return turtles.some(t => { const q = loc(o, t); return Math.abs(q.x) < LOG.len / 2 && Math.abs(q.y) < LOG.r; });
}
const roofFade = (o, dt) => (o.fade = lerp(o.fade ?? 1, insideOf(o) ? 0.3 : 1, Math.min(1, dt * 5)));
function drawLog(o, layer, a = 1) {
  if (layer === 'roof' && a < 0.98) return drawLogNow(o, layer, a); // roof fading in or out
  still(o, layer + `${LOG.len},${LOG.r}`, LOG.len / 2 + LOG.r * 0.5 + 8, LOG.r + 6, LOG.r + 14, () => drawLogNow(o, layer, 1));
}
function drawLogNow(o, layer, a = 1) {
  const c = ctx, L = LOG.len, r = LOG.r;
  c.save(); c.translate(o.x, o.y);
  if (layer === 'floor') {
    c.fillStyle = '#0003'; c.beginPath(); c.roundRect(-L / 2 + 5, -r + 9, L, r * 2, r * 0.5); c.fill();
    c.fillStyle = '#3a2512'; c.beginPath(); c.roundRect(-L / 2, -r * 0.8, L, r * 1.6, r * 0.4); c.fill(); // hollow inside
    c.fillStyle = '#4a311a'; c.beginPath(); c.roundRect(-L / 2 + 8, -r * 0.35, L - 16, r * 0.7, r * 0.3); c.fill();
    c.restore(); return;
  }
  c.globalAlpha = a;
  const g = c.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, '#6b4526'); g.addColorStop(0.35, '#8c5f36'); g.addColorStop(1, '#5a3a1f');
  c.fillStyle = g; c.beginPath(); c.roundRect(-L / 2, -r, L, r * 2, r * 0.5); c.fill();
  c.strokeStyle = '#4a2f18'; c.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) { const y = -r + 8 + i * (r * 2 - 16) / 5; c.beginPath(); c.moveTo(-L / 2 + 14, y); c.bezierCurveTo(-L / 6, y + 4, L / 6, y - 4, L / 2 - 14, y); c.stroke(); }
  c.fillStyle = '#6f9a3c99'; c.beginPath(); c.ellipse(L * 0.15, -r * 0.55, 16, 7, 0, 0, 7); c.fill();
  for (const sx of [-1, 1]) { // cut ends with a dark opening
    c.fillStyle = '#c99c62'; c.beginPath(); c.ellipse(sx * L / 2, 0, r * 0.42, r, 0, 0, 7); c.fill();
    c.strokeStyle = '#8a6438'; c.lineWidth = 1; c.beginPath(); c.ellipse(sx * L / 2, 0, r * 0.3, r * 0.82, 0, 0, 7); c.stroke();
    c.fillStyle = '#241608'; c.beginPath(); c.ellipse(sx * L / 2, 0, r * 0.26, r * 0.68, 0, 0, 7); c.fill();
  }
  c.globalAlpha = 1;
  c.strokeStyle = '#3e2814'; c.lineWidth = 2; c.beginPath(); c.roundRect(-L / 2, -r, L, r * 2, r * 0.5); c.stroke();
  c.restore();
}
function drawHut(o, layer, a = 1) {
  if (layer === 'roof' && a < 0.98) return drawHutNow(o, layer, a); // roof fading in or out
  still(o, layer + HUT.r, HUT.r + 12, HUT.r + 6, HUT.r * 1.15 + 12, () => drawHutNow(o, layer, 1));
}
function drawHutNow(o, layer, a = 1) {
  const c = ctx, r = HUT.r;
  c.save(); c.translate(o.x, o.y);
  if (layer === 'floor') {
    c.fillStyle = '#0003'; c.beginPath(); c.arc(6, 8, r, 0, 7); c.fill();
    c.fillStyle = '#6b4c22'; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); // straw-strewn floor
    c.strokeStyle = '#8a6a34'; c.lineWidth = 1.5; const rnd = seeded(o.seed || 0.44);
    for (let i = 0; i < 18; i++) { const a2 = rnd() * 6.28, d = rnd() * r * 0.8, x = Math.cos(a2) * d, y = Math.sin(a2) * d, t = rnd() * 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(t) * 9, y + Math.sin(t) * 9); c.stroke(); }
    c.restore(); return;
  }
  c.globalAlpha = a;
  const g = c.createRadialGradient(-r * 0.25, -r * 0.3, 4, 0, 0, r);
  g.addColorStop(0, '#ecc874'); g.addColorStop(1, '#b4853a');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
  c.strokeStyle = '#9a6f2e'; c.lineWidth = 1.2;
  for (let i = 0; i < 40; i++) { const a2 = i / 40 * Math.PI * 2; c.beginPath(); c.moveTo(Math.cos(a2) * 6, Math.sin(a2) * 6); c.lineTo(Math.cos(a2) * r, Math.sin(a2) * r); c.stroke(); }
  c.lineWidth = 2; c.strokeStyle = '#8a6224';
  for (const k of [0.4, 0.72]) { c.beginPath(); c.arc(0, 0, r * k, 0, 7); c.stroke(); }
  c.fillStyle = '#7a5520'; c.beginPath(); c.arc(0, 0, 7, 0, 7); c.fill();
  c.fillStyle = '#2b1d0e'; c.beginPath(); c.ellipse(0, r * 0.86, r * 0.36, r * 0.26, 0, Math.PI, 0); c.fill(); // doorway
  c.globalAlpha = 1;
  c.strokeStyle = '#6b4a1e'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke();
  c.restore();
}
function drawFeeder(o, time) {
  const c = ctx, { x, y } = o;
  c.fillStyle = '#0003'; c.beginPath(); c.ellipse(x + 5, y + 8, 28, 26, 0, 0, 7); c.fill();
  c.fillStyle = '#b98c56'; c.beginPath(); c.ellipse(x, y + 26, 24, 11, 0, 0, 7); c.fill(); // tray
  c.fillStyle = '#7fc35a'; for (const k of [-10, 0, 9]) { c.beginPath(); c.ellipse(x + k, y + 26, 6, 3.5, k, 0, 7); c.fill(); }
  c.fillStyle = '#8a5f34'; c.beginPath(); c.roundRect(x - 22, y - 26, 44, 44, 7); c.fill(); // hopper
  c.fillStyle = '#a7744a'; c.beginPath(); c.roundRect(x - 18, y - 22, 36, 36, 5); c.fill();
  c.fillStyle = '#d9f2c4'; c.beginPath(); c.roundRect(x - 11, y - 14, 22, 18, 4); c.fill(); // window
  c.fillStyle = '#5fae3e'; c.beginPath(); c.roundRect(x - 11, y - 14 + 18 * (0.3 + 0.1 * Math.sin(time)), 22, 18 * (0.7 - 0.1 * Math.sin(time)), 4); c.fill();
  if (up.feeder > 1) { c.fillStyle = '#e0343c'; c.beginPath(); c.arc(x + 5, y - 2, 3, 0, 7); c.arc(x - 4, y + 1, 2.5, 0, 7); c.fill(); }
  if (up.jam) { // jammed: blinking warning badge
    const b = 0.6 + 0.4 * Math.sin(time * 5);
    c.globalAlpha = b; c.fillStyle = '#f2c230'; c.beginPath(); c.moveTo(x + 22, y - 44); c.lineTo(x + 36, y - 20); c.lineTo(x + 8, y - 20); c.closePath(); c.fill();
    c.fillStyle = '#3a2a10'; c.fillRect(x + 20.5, y - 37, 3, 10); c.fillRect(x + 20.5, y - 25, 3, 3); c.globalAlpha = 1;
  }
}
function feederFood(feeder, F) {
  const type = F.berries && Math.random() < 0.35 ? 'berry' : 'lettuce', bites = type === 'berry' ? 2 : 3;
  const f = { x: feeder.x + rand(-22, 22), y: feeder.y + 52 + rand(0, 10), type, bites, max: bites, rot: rand(0, 6), fromFeeder: true };
  keepInYard(f);
  return f;
}

// Emoji are drawn from cached bitmaps: fillText at ever-changing sizes (zoom x animation) floods the
// phone's GPU glyph cache, which then drops whole frames (night overlay vanished, UI text went blank).
const emojiCache = new Map();
function drawEmoji(c, ch, x, y, size) {
  let sp = emojiCache.get(ch);
  if (!sp) {
    const n = 128; sp = document.createElement('canvas'); sp.width = sp.height = n;
    const g = sp.getContext('2d', { willReadFrequently: true }); g.font = `${n * 0.78}px system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(ch, n / 2, n * 0.54); g.getImageData(0, 0, 1, 1); emojiCache.set(ch, sp); // software canvas = plain pixels, no glyphs sent to the GPU
  }
  c.drawImage(sp, x - size / 2, y - size / 2, size, size);
}
// Same for words drawn in the zoomed world: render once at high res, then scale the bitmap.
const textCache = new Map();
function textSprite(text, font, fill, stroke, lw = 0) {
  const key = [text, font, fill, stroke, lw].join('|');
  let sp = textCache.get(key);
  if (sp) return sp;
  const k = 4, m = document.createElement('canvas').getContext('2d');
  m.font = font; const w = Math.ceil(m.measureText(text).width) + lw * 2 + 4, h = Math.ceil(parseFloat(font.match(/(\d+)px/)[1]) * 1.5) + lw * 2;
  const cv2 = document.createElement('canvas'); cv2.width = w * k; cv2.height = h * k;
  const g = cv2.getContext('2d', { willReadFrequently: true }); g.scale(k, k); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (stroke) { g.lineWidth = lw; g.lineJoin = 'round'; g.strokeStyle = stroke; g.strokeText(text, w / 2, h / 2); }
  g.fillStyle = fill; g.fillText(text, w / 2, h / 2); g.getImageData(0, 0, 1, 1);
  sp = { cv: cv2, w, h };
  if (textCache.size > 200) textCache.clear();
  textCache.set(key, sp); return sp;
}
const drawText = (c, sp, x, y) => c.drawImage(sp.cv, x - sp.w / 2, y - sp.h / 2, sp.w, sp.h);
function drawParts(dt) {
  const c = ctx;
  parts = parts.filter(p => (p.t += dt) < p.life);
  for (const p of parts) {
    const k = p.t / p.life;
    p.x += p.vx * dt; p.y += p.vy * dt;
    c.globalAlpha = 1 - k;
    if (p.kind === 'grr') {
      drawEmoji(c, '💢', p.x + Math.sin(p.t * 20) * 2, p.y - 6, 18 + k * 6);
    } else if (p.kind === 'star') {
      drawText(c, textSprite(p.text, 'bold 15px system-ui', '#ffd84a', '#0009', 3), p.x, p.y - 5);
    } else if (p.kind === 'idea') {
      drawEmoji(c, '💡', p.x, p.y - 6, 18 + k * 6);
    } else if (p.kind === 'zzz') {
      drawEmoji(c, '💤', p.x + Math.sin(p.t * 3) * 4, p.y - 5, 12 + k * 6);
    } else if (p.kind === 'mud') { c.fillStyle = '#5b3d22'; c.beginPath(); c.arc(p.x, p.y, 2.5, 0, 7); c.fill();
    } else if (p.kind === 'note') {
      drawEmoji(c, '🎵', p.x + Math.sin(p.t * 6) * 6, p.y - 6, 16 + k * 4);
    } else if (p.kind === 'heart') {
      drawEmoji(c, '💚', p.x + Math.sin(p.t * 5) * 5, p.y - 6, 16 + k * 6);
    } else if (p.kind === 'crumb') { c.fillStyle = '#7ccf52'; c.fillRect(p.x, p.y, 3, 3); }
    else if (p.kind === 'drop') { c.fillStyle = '#7cc4f0'; c.beginPath(); c.arc(p.x, p.y, 3, 0, 7); c.fill(); }
    else if (p.kind === 'sparkle') { drawEmoji(c, '✨', p.x, p.y - 5, 14); }
    else if (p.kind === 'ripple') { c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, 4 + k * 16, 0, 7); c.stroke(); }
    else if (p.kind === 'tap') { c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, 6 + k * 24, 0, 7); c.stroke(); }
  }
  c.globalAlpha = 1;
}

function drawMarker(time) {
  if (!marker) return;
  const c = ctx, b = Math.abs(Math.sin(time * 4)) * 6;
  c.fillStyle = '#0002'; c.beginPath(); c.ellipse(marker.x, marker.y, 7, 3, 0, 0, 7); c.fill();
  c.fillStyle = '#ffffffd0'; c.beginPath(); c.arc(marker.x, marker.y - 8 - b, 5, 0, 7); c.fill();
}

// ---------- input ----------
const hint = document.getElementById('hint');
let hintT;
function say(text, ms = 1800) { hint.textContent = text; hint.classList.add('show'); clearTimeout(hintT); hintT = setTimeout(() => hint.classList.remove('show'), ms); }

const yardTools = document.querySelector('#tools .yard'), oneTools = document.querySelector('#tools .one'), vetBtn = oneTools.querySelector('[data-act=vet]'), dressBtn = oneTools.querySelector('[data-act=dress]'), trickBtn = oneTools.querySelector('[data-act=tricks]'), whoEl = oneTools.querySelector('.who');
const setMode = m => { // walk = no tool in hand: taps on the ground call the picked turtle
  mode = m;
  yardTools.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.mode === m));
  renderToybar();
};
let toolsFor = false, vetLabel = '';
function syncTools() { // every frame: the picked turtle's buttons sit above the yard's; the tool in hand stays
  if (toolsFor !== picked) {
    toolsFor = picked;
    oneTools.hidden = !picked;
    document.body.classList.toggle('turtle-picked', picked);
  }
  if (!picked) return;
  setText(whoEl, sel.name);
  const mine = canDress(sel); // not a friend's visiting turtle
  if (dressBtn.hidden === mine) dressBtn.hidden = !mine;
  if (trickBtn.hidden === mine) trickBtn.hidden = !mine;
  trickBtn.classList.toggle('on', tricksOpen);
  const sick = own(sel) && sel.st.health < SICK;
  if (vetBtn.hidden === sick) vetBtn.hidden = !sick;
  if (!sick) return;
  const label = up.vet > 0 ? `Use kit ×${up.vet}` : `Buy ⭐${VET_COST}`, poor = !up.vet && stars < VET_COST;
  if (label + poor === vetLabel) return;
  vetLabel = label + poor;
  vetBtn.querySelector('span').textContent = label;
  vetBtn.classList.toggle('poor', poor);
}
function vetTap() {
  if (!own(sel) || !(sel.st.health < SICK)) return;
  if (up.vet > 0) return useVet(sel, false);
  if (stars < VET_COST) return say(`A vet kit costs ⭐${VET_COST}: you need ${Math.ceil(VET_COST - stars)} more`, 2500);
  stars -= VET_COST; up.vet++; buzz([20, 40, 20]); snd.play('buy'); save();
  say(`💊 Got a vet kit! Tap again to use it on ${sel.name}`, 3000);
}
function callTo(p) { job('call'); wakeUp(sel); sel.userTarget = { x: p.x, y: p.y }; sel.eat = null; sel.drinkT = 0; sel.outing = null; }
function dropFood(p) {
  if (foods.filter(f => f.slot === undefined).length >= 6) return say('That\'s plenty of food!');
  const type = foodType;
  const bites = type === 'berry' ? 2 : 3;
  const f = { x: p.x, y: p.y, type, bites, max: bites, rot: rand(0, 6), t: Date.now() }; keepInYard(f); foods.push(f); job('snack'); snd.play('drop');
  const pupil = turtles.find(t => t.trick?.tryout && !t.trick.praised && own(t) && dist(t, p) < 160);
  if (pupil) praise(pupil, 2); // a treat for a good try
  buzz(8);
}
const turtleActs = {
  stats: () => openStats(),
  tricks: () => { tricksOpen = !tricksOpen; },
  dress: () => { dressPick = {}; openDress(sel); },
  vet: vetTap,
  deselect: () => deselect(),
};
oneTools.addEventListener('click', e => {
  const act = e.target.closest('button')?.dataset.act;
  if (!act) return;
  snd.play('click'); turtleActs[act]();
});

yardTools.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
  snd.play('click');
  if (b.dataset.act === 'list') return openRoster();
  if (b.dataset.act === 'water') {
    if (bowl.level < 0.5 && waterStarCool <= 0) { earn(1, bowl.x, bowl.y - bowl.r - 10); waterStarCool = 60; }
    bowl.level = 1; bowl.fill = 1; up.algae = 0; buzz(15); job('water'); snd.play('pour');
    for (let i = 0; i < 14; i++) emit(bowl.x, bowl.y, 'drop');
    say('Fresh water!');
    return;
  }
  endPaint();
  const next = mode === b.dataset.mode ? 'walk' : b.dataset.mode; // tap the tool in hand again to put it away
  placing = null; endArrange();
  if (next === 'walk') return setMode(next);
  say({ food: `Tap to drop ${foodType === 'berry' ? 'berries' : 'lettuce'} · tap Feed again to put it away`, clean: 'Tap messes to scoop · dirty turtles to bathe', play: 'Tap to toss the ball · flick it' }[next]);
  if (next === 'play' && !ball) ball = makeBall(cam.x, cam.y);
  setMode(next);
}));

// ---------- food picker (Feed mode) and toy picker (Play mode) ----------
const FOOD_PICKS = { lettuce: { icon: '🥬', say: 'Lettuce 🥬 healthy everyday food' }, berry: { icon: '🍓', say: 'Berries 🍓 sweet treats, but too many make a chubby turtle' } };
const toybar = document.getElementById('toybar');
function renderToybar() {
  toybar.hidden = !(mode === 'food' || mode === 'play' && up.toys.length > 1);
  if (toybar.hidden) return;
  if (mode === 'food') {
    toybar.innerHTML = Object.entries(FOOD_PICKS).map(([k, f]) => `<button data-food="${k}" aria-label="${k === 'berry' ? 'Berries' : 'Lettuce'}" class="${k === foodType ? 'on' : ''}">${f.icon}</button>`).join('');
    return;
  }
  toybar.innerHTML = up.toys.map(k => `<button data-toy="${k}" class="${k === up.toy ? 'on' : ''}">${TOYS[k].icon}</button>`).join('');
}
toybar.addEventListener('click', e => {
  const b = e.target.closest('button'), food = b?.dataset.food, k = b?.dataset.toy;
  if (food) {
    foodType = food;
    yardTools.querySelector('[data-mode=food]').innerHTML = `${FOOD_PICKS[food].icon}<span>Feed</span>`;
    renderToybar(); return say(FOOD_PICKS[food].say, 2600);
  }
  if (!k) return;
  up.toy = k;
  ball = balls.find(b => b.toy === k) || makeBall(cam.x + rand(-40, 40), cam.y + rand(-40, 40)); // tap a toy to add it; the others stay out
  renderToybar(); say(TOYS[k].name);
});

// ---------- stars ----------
function earn(n, x, y) {
  if (Date.now() < loot.boostUntil) n *= 2; // Star Shower
  stars += n; snd.play('star');
  parts.push({ x, y, kind: 'star', text: `+${n}⭐`, t: 0, life: 1.3, vx: 0, vy: -28 });
  starsEl.classList.remove('bump'); void starsEl.offsetWidth; starsEl.classList.add('bump');
}
function dailyBonus() { // first visit of a new day: a mystery gift and five new jobs
  const today = new Date().toDateString();
  if (loot.day === today && loot.jobs && loot.jobs.list.length < JOB_COUNT) { newJobs(loot.jobs.list); renderPills(); } // saves from when there were 3 a day
  if (loot.day === today) return;
  loot.day = today; lastDaily = today; loot.visits++;
  loot.gift = { x: clamp(cam.x + rand(-60, 60), 60, YW - 60), y: clamp(cam.y + rand(-30, 50), 60, YH - 60) };
  newJobs();
  setTimeout(() => say(MILESTONES[loot.visits] ? `🎁 Visit #${loot.visits}! A BIG gift is waiting in the yard!` : '🎁 A mystery gift is waiting in the yard!', 3500), 1500);
  renderPills();
}

let drag = null; // ball being flicked
const ptrs = new Map();
let gest = null;
cv.addEventListener('pointerdown', e => {
  if (camFollow?.until) camFollow = null; // touching the yard takes the camera back
  if (!ptrs.size && (e.clientY < TOP - 20 || e.clientY > H - BOTTOM + 10)) return;
  try { cv.setPointerCapture(e.pointerId); } catch { }
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 2) { // pinch to zoom (and pan with two fingers)
    if (gest?.kind === 'yardswipe') swipeCancel();
    if (drag) endDrag();
    const [a, b] = [...ptrs.values()], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    gest = { kind: 'pinch', d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), z0: cam.z, w0: s2w(mid.x, mid.y) };
    return;
  }
  if (ptrs.size > 2) return;
  const p = s2w(e.clientX, e.clientY);
  if (painting) { gest = { kind: 'paint' }; lastPaint = p; paintBroke = false; paintAt(p); return; }
  if (arranging) { // grab the nearest movable thing under the finger
    if (canSpin(lastGrab) && dist(p, knob(lastGrab)) < 22 / cam.z + 8) { gest = { kind: 'spin', o: lastGrab, side: knobSide(lastGrab) }; return; }
    const o = movables().filter(o => dist(p, o) < hitR(o) + 10 / cam.z).sort((a, b) => dist(p, a) - dist(p, b))[0];
    if (o) { lastGrab = o; renderArrange(); gest = { kind: 'move', o, dx: o.x - p.x, dy: o.y - p.y, sx: e.clientX, sy: e.clientY, moved: false }; return; }
  }
  const hit = mode === 'play' && !misAt(p) && !pupilAt(p) && balls.find(b => dist(p, b) < b.r + 22 / cam.z);
  if (!visit && hit && !placing) {
    if (hit !== ball) { ball = hit; up.toy = hit.toy; renderToybar(); }
    drag = { hist: [{ x: p.x, y: p.y, t: performance.now() }] }; ball.held = true; ball.idle = 0; ball.vx = ball.vy = 0;
    gest = { kind: 'ball' };
    return;
  }
  if (!visit && !placing && !misAt(p) && !pupilAt(p) && (tendAt(p) || hiveTap(p) || farmTap(p))) return;
  const hold = !visit && !placing && !arranging && e.button === 0 ? misAt(p) || pupilAt(p) || turtleAt(p) : null;
  gest = { kind: 'maybe', sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, hold, t0: performance.now() }; // a tap, unless the finger moves (then it's a pan) or stays on a turtle (then it's picked up)
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!gest) return;
  if (gest.kind === 'paint' && ptrs.size === 1) {
    const p = s2w(e.clientX, e.clientY), d = dist(p, lastPaint), n = Math.ceil(d / (TILE * 0.4));
    for (let i = 1; i <= n; i++) paintAt({ x: lastPaint.x + (p.x - lastPaint.x) * i / n, y: lastPaint.y + (p.y - lastPaint.y) * i / n });
    lastPaint = p;
  } else if (gest.kind === 'spin') {
    const p = s2w(e.clientX, e.clientY), o = gest.o;
    o.rot = Math.atan2(p.y - o.y, p.x - o.x) + (gest.side < 0 ? Math.PI : 0);
  } else if (gest.kind === 'move') {
    const p = s2w(e.clientX, e.clientY);
    if (Math.hypot(e.clientX - gest.sx, e.clientY - gest.sy) > 6) gest.moved = true;
    if (gest.moved) { gest.o.x = p.x + gest.dx; gest.o.y = p.y + gest.dy; keepInYard(gest.o); }
  } else if (gest.kind === 'ball' && drag) {
    const p = s2w(e.clientX, e.clientY);
    ball.x = clamp(p.x, ball.r, YW - ball.r); ball.y = clamp(p.y, ball.r, YH - ball.r);
    drag.hist.push({ x: ball.x, y: ball.y, t: performance.now() });
    if (drag.hist.length > 6) drag.hist.shift();
  } else if (gest.kind === 'pinch' && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    cam.z = clamp(gest.z0 * Math.hypot(a.x - b.x, a.y - b.y) / gest.d0, zMin(), zMax());
    cam.x = gest.w0.x - (mid.x - vcx()) / cam.z; cam.y = gest.w0.y - (mid.y - vcy()) / cam.z;
    clampCam();
  } else if (gest.kind === 'carry') {
    gest.sx = e.clientX; gest.sy = e.clientY;
  } else if (gest.kind === 'yardswipe') {
    swipeShow(e.clientX - gest.sx);
  } else if (gest.kind === 'maybe' || gest.kind === 'pan') {
    const dx = e.clientX - gest.sx, dy = e.clientY - gest.sy;
    if (gest.kind === 'maybe' && !visit && atMinZoom() && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.3) { // fully zoomed out: a sideways swipe changes yard
      gest.kind = 'yardswipe'; gest.t0 = performance.now(); swipeShow(dx); return;
    }
    if (gest.kind === 'maybe' && Math.hypot(dx, dy) > 10) gest.kind = 'pan';
    if (gest.kind === 'pan') { cam.x = gest.cx - dx / cam.z; cam.y = gest.cy - dy / cam.z; clampCam(); }
  }
});
const endDrag = () => {
  if (!drag) return;
  const h = drag.hist, a = h[0], b = h[h.length - 1], dt = Math.max(16, b.t - a.t) / 1000;
  ball.vx = clamp((b.x - a.x) / dt, -900, 900); ball.vy = clamp((b.y - a.y) / dt, -900, 900);
  ball.held = false; drag = null;
};
function pointerEnd(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (gest?.kind === 'ball') endDrag();
  else if (gest?.kind === 'yardswipe') { if (e.type === 'pointerup') swipeEnd(e.clientX - gest.sx, performance.now() - gest.t0); else swipeCancel(); }
  else if (gest?.kind === 'maybe' && e.type === 'pointerup') {
    if (!visit) tap(s2w(e.clientX, e.clientY));
    else if (visit.brought && !visit.pending) { // tap to call the turtle you brought, like tapping the ground at home
      const p = s2w(e.clientX, e.clientY);
      relay(visit.host, { k: 'go', x: Math.round(p.x), y: Math.round(p.y) });
      emit(p.x, p.y, 'sparkle', 6); say(`🐢 Come here, ${visit.brought}!`, 1500);
    } else say('👀 Just visiting: look around, but no touching', 2000);
  }
  if (gest?.kind === 'pinch' && ptrs.size) gest = { kind: 'done' }; // the finger left behind doesn't tap
  if (!ptrs.size) gest = null;
}
cv.addEventListener('pointerup', pointerEnd);
cv.addEventListener('pointercancel', pointerEnd);
cv.addEventListener('contextmenu', e => { if (gest?.hold || gest?.kind === 'carry') e.preventDefault(); }); // a long press is ours
cv.addEventListener('wheel', e => { // desktop zoom
  e.preventDefault();
  const w0 = s2w(e.clientX, e.clientY);
  cam.z = clamp(cam.z * Math.exp(-e.deltaY * 0.0015), zMin(), zMax());
  cam.x = w0.x - (e.clientX - vcx()) / cam.z; cam.y = w0.y - (e.clientY - vcy()) / cam.z;
  clampCam();
}, { passive: false });

const nameOf = o => o === bowl ? BOWLS[up.bowl].name : o.kind === 'feeder' ? FEEDERS[up.feeder].name
  : o.kind === 'deco' ? DECOS[o.type].name : (AUTO[o.kind] || STRUCTS[o.kind] || ROCKS[o.kind] || WILD[o.kind]).name;
const HIT = { pond: 100, log: 75, hut: HUT.r, garden: 55, mud: 60, slide: 75, mirror: 32, lamp: 30, feeder: 30, deco: 24, mossbed: 70, fog: 30, cave: 120, birdfeeder: 28, bughotel: 28 };
const hitR = o => (o === bowl ? bowl.r : o.kind === 'deco' && DECOS[o.type]?.hit ? DECOS[o.type].hit : ROCKS[o.kind] ? rockDims(o).rx * 0.85 : o.kind === 'garden' ? gardenCols() * SLOT / 2 + 10 : (HIT[o.kind] || 30) * sizeK(o.kind));
const movables = () => [bowl, ...objs, ...(up.farm?.hives || [])]; // beehives can be dragged too
const arrangebar = document.getElementById('arrangebar'), arrangeBtn = document.getElementById('arrange-btn');
const arrCol = arrangebar.querySelector('.col'), arrDel = arrangebar.querySelector('.del');
let lastGrab = null; // the thing picked while arranging: what 🎨, 🗑️ and the ↻ handle act on
const canSpin = o => o && objs.includes(o) && !standsUp(o);
const canDelete = o => o && o.kind === 'deco' && objs.includes(o);
const furnOf = o => (canDelete(o) ? DECOS[o.type]?.furn : null);
const knobSide = o => { // the handle flips to the other side when it would land outside the fence
  if (gest?.kind === 'spin') return gest.side;
  const k = wld(o, hitR(o) + 26, 0);
  return k.x < 0 || k.y < 0 || k.x > YW || k.y > YH ? -1 : 1;
};
const knob = o => wld(o, knobSide(o) * (hitR(o) + 26), 0); // drag this handle to turn freely
function spun(o, f) { // draw o turned by its saved rotation
  if (!o.rot || standsUp(o)) return f();
  ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.rot); ctx.translate(-o.x, -o.y); f(); ctx.restore();
}
function spinGrab() {
  if (!canSpin(lastGrab)) return;
  lastGrab.rot = ((lastGrab.rot || 0) + Math.PI / 4) % (Math.PI * 2); emit(lastGrab.x, lastGrab.y, 'sparkle', 4); buzz(8);
}
function recolorGrab() { // next colour for the picked piece of furniture
  const d = furnOf(lastGrab);
  if (!d) return;
  lastGrab.col = (furnIdx(lastGrab) + 1) % FURN_PAL[d].length;
  emit(lastGrab.x, lastGrab.y, 'sparkle', 6); buzz(8);
}
// Half of what the newest one of its kind cost (some get pricier the more you have). Collection rewards were free.
const refundOf = o => { const d = DECOS[o.type]; return d.cost ? Math.floor((d.cost + (d.step || 0) * (decoN(o.type) - 1)) / 2) : 0; };
function deleteGrab() {
  const o = lastGrab;
  if (!canDelete(o) || !namer.hidden) return;
  const pk = powerOfDeco(o.type), back = refundOf(o);
  askConfirm(`Delete this ${DECOS[o.type].name.toLowerCase()}?`,
    pk ? `This yard will lose its power ${POWERS[pk].icon} ${POWERS[pk].name}. You can place it again any time from the 📖 book.` : `You'll get ⭐${back} back.`,
    'Delete', () => {
      if (!canDelete(o)) return;
      objs = objs.filter(x => x !== o);
      if (back) { stars += back; parts.push({ x: o.x, y: o.y, kind: 'star', text: `+${back}⭐`, t: 0, life: 1.3, vx: 0, vy: -28 }); } // not earn(): a Star Shower doesn't double refunds
      emit(o.x, o.y, 'sparkle', 6); snd.play('drop'); buzz(12);
      if (lastGrab === o) lastGrab = null;
      renderArrange(); if (pk) renderPowers(); save();
    });
}
function renderArrange() {
  const o = lastGrab, del = canDelete(o), back = del ? refundOf(o) : 0;
  arrangebar.querySelector('.info').textContent = !o ? 'Drag things to move them · tap one to pick it'
    : (up.farm?.hives?.includes(o) ? 'Beehive' : nameOf(o)) + (canSpin(o) ? ' · drag ↻ to turn it' : ' · drag to move it');
  arrCol.disabled = !furnOf(o); arrDel.disabled = !del;
  arrDel.querySelector('span').textContent = back ? `Delete +⭐${back}` : 'Delete';
}
arrCol.onclick = recolorGrab;
arrDel.onclick = deleteGrab;
arrangebar.querySelector('.done').onclick = () => endArrange();
arrangeBtn.onclick = () => { snd.play('click'); if (arranging) endArrange(); else startArrange(); };
addEventListener('keydown', e => {
  if (!arranging || !namer.hidden) return;
  if (e.key === 'r' || e.key === 'R') spinGrab();
  if (e.key === 'c' || e.key === 'C') recolorGrab();
  if (e.key === 'Delete') deleteGrab();
});
function startArrange() {
  endPaint();
  arranging = true; placing = null; lastGrab = null; shop.hidden = true; toybar.hidden = true;
  toolsEl.style.display = 'none'; // the arrange bar takes the toolbar's place
  arrangebar.hidden = false; arrangeBtn.classList.add('on'); arrangeBtn.setAttribute('aria-pressed', 'true');
  renderArrange(); measureBottom(); clampCam();
}
function endArrange() {
  if (!arranging) return;
  arranging = false; lastGrab = null; gest = null;
  arrangebar.hidden = true; arrangeBtn.classList.remove('on'); arrangeBtn.setAttribute('aria-pressed', 'false');
  toolsEl.style.display = '';
  measureBottom(); clampCam(); renderToybar(); save();
}
const needsWash = t => t.releasing === undefined && (t.mud > 0 || t.st.clean < 90); // a wash earns stars, so only a dirty turtle counts
function wash(t) {
  if (t.mud > 0) job('wash');
  t.mud = 0; t.st.clean = 100; buzz(12);
  for (let i = 0; i < 12; i++) emit(t.x, t.y, 'drop');
  emit(t.x, t.y, 'sparkle', 6); earn(10, t.x, t.y - t.S * 2);
  t.st.happy = clamp(t.st.happy + 4, 0, 100);
  say(`${t.name} is squeaky clean ✨`);
}
function tap(p) {
  emit(p.x, p.y, 'tap');
  if (placing) {
    placing.x = p.x; placing.y = p.y; keepInYard(placing);
    const pk = placing.kind === 'deco' && powerOfDeco(placing.type);
    emit(placing.x, placing.y, 'sparkle', 10); buzz(15);
    say(pk ? `${nameOf(placing)} placed! Tap it to use its power ${POWERS[pk].icon} ${POWERS[pk].name} (works in this yard)` : `${nameOf(placing)} placed ✨`, pk ? 4500 : 1800);
    if (pk) setTimeout(renderPowers, 50);
    placing = null; save();
    return;
  }
  if (arranging) { lastGrab = null; renderArrange(); return; } // tap empty ground to let go
  const grab = Math.max(30, 22 / cam.z); // easy to tap even when zoomed out
  const imp = misAt(p);
  if (imp) return caught(imp); // whatever tool is in hand
  const pupil = pupilAt(p);
  if (pupil) return praise(pupil, mode === 'food' ? 2 : 1); // a tap with Feed is a treat
  const magic = objs.find(o => o.kind === 'deco' && powerOfDeco(o.type) && dist(o, { x: p.x, y: p.y + 20 }) < Math.max(34, 26 / cam.z));
  if (magic) return usePower(powerOfDeco(magic.type)); // tap a set decoration to use its power
  const tr = loot.treasures.find(t => dist(t, p) < grab);
  if (tr) return collectTreasure(tr);
  if (loot.gift && dist(loot.gift, p) < grab + 6) return openGift();
  const pc = loot.parcels.find(q => q.x !== undefined && dist(q, p) < grab + 6);
  if (pc) return openParcel(pc);
  if (p.x < 0 || p.y < 0 || p.x > YW || p.y > YH) { if (picked) deselect(); return; }
  const hitT = turtleAt(p);
  if (hitT && mode === 'clean' && needsWash(hitT)) { select(hitT); return wash(hitT); }
  if (hitT && mode !== 'clean') return pet(hitT); // Clean bathes a dirty turtle, else scoops the mess under the tap, else just picks the turtle (below)
  if (mode === 'walk' && !isPicked()) say('Tap a turtle to pick it, then tap to call it');
  else if (mode === 'walk') callTo(p);
  else if (mode === 'food') dropFood(p);
  else if (mode === 'clean') {
    const hit = poops.filter(q => dist(q, p) < Math.max(26, 30 / cam.z, q.puddle ? puddleR(q) : 0));
    if (!hit.length && hitT) select(hitT);
    if (!hit.length) return say(hitT ? `${hitT.name} is already clean ✨` : poops.length ? 'Tap right on a mess' : 'All clean! ✨');
    poops = poops.filter(q => !hit.includes(q));
    hit.forEach(q => emit(q.x, q.y, 'sparkle', 6));
    earn(2 * hit.length, hit[0].x, hit[0].y - 14); job('scoop', null, hit.length); snd.play('scoop');
    turtles.forEach(t => t.st.happy = clamp(t.st.happy + 3 * hit.length, 0, 100)); buzz(12);
    if (!poops.length) say('Spotless! ✨');
  } else if (mode === 'play' && !ball) { // toy timed out: a new one appears where you tap
    ball = makeBall(p.x, p.y); buzz(6);
  } else if (mode === 'play' && ball) { // toss the toy toward the tap
    ball.idle = 0;
    const d = Math.max(1, dist(p, ball)), sp = Math.min(520, d * 2.6);
    ball.vx = (p.x - ball.x) / d * sp; ball.vy = (p.y - ball.y) / d * sp; buzz(6);
  }
}

function select(t) {
  if (t === sel && picked) return;
  sel = t; picked = true; say(`${t.name} picked 🐢${mode === 'walk' ? ' Tap ground to call' : ''}`, 2200);
}
function deselect() {
  picked = false; sel.userTarget = null;
  say('No turtle picked · tap one to pick it');
}
function pet(t) {
  if (t.mis) return caught(t);
  select(t);
  if (t.trick) { emit(t.x, t.y - t.S, 'heart'); return; } // applause: no hiding in the middle of a show
  if (wakeUp(t)) return;
  if (t.petCool > 0) { if (t.traits.friendly >= 0.35) emit(t.x, t.y - t.S, 'heart'); return; } // quick taps: just a heart, rewards wait for the cooldown
  const f = t.traits.friendly;
  t.petT = lerp(1.9, 0.9, f); t.petCool = 1.2; t.v *= 0.2; // grumpy turtles hide in their shell longer
  job('pet', t.name);
  if (t.st.ill) t.st.ill -= 3 * 60e3; // comfort helps: each pat shaves ~3 min off an illness
  if (f < 0.35 && Math.random() < 0.6) { // not in the mood
    t.st.happy = clamp(t.st.happy + 1, 0, 100); t.st.social = clamp(t.st.social + 5, 0, 100);
    setTimeout(() => { emit(t.x, t.y - t.S, 'grr'); sfx('hiss', t); }, t.petT * 500);
    buzz([10, 30, 10]);
  } else {
    t.st.happy = clamp(t.st.happy + lerp(3, 9, f), 0, 100); t.st.social = clamp(t.st.social + lerp(10, 25, f), 0, 100);
    if (t.starCool <= 0) { earn(1, t.x, t.y - t.S * 2.2); t.starCool = 8; }
    setTimeout(() => { emit(t.x, t.y - t.S, 'heart', 1 + Math.round(f * 3)); sfx('chirp', t); }, t.petT * 500);
    buzz(20);
  }
}

// ---------- adopting more turtles ----------
// bought in the shop; each extra turtle costs a bit more
const adoptCost = () => Math.round(25 * turtles.length ** 1.6 / 5) * 5; // 25, 75, 145 ... ~840 for the 10th
function adopt() {
  const suggestion = randomName();
  const name = suggestion; // the turtle arrives right away; naming it comes after
  shop.hidden = true;
  const t = makeTurtle({ name, tint: pickTint(turtles), x: clamp(cam.x + rand(-80, 80), 60, YW - 60), y: clamp(cam.y + rand(-80, 80), 60, YH - 60), a: rand(-3, 3), morph: rollMorph() });
  turtles.push(t); use(t); resetFeet();
  emit(t.x, t.y, 'sparkle', 12); emit(t.x, t.y - 10, 'heart', 3); snd.play('hatch');
  sel = t; buzz([20, 40, 20]);
  save();
  askName('Name your new hatchling 🥚', name, n => {
    t.name = n; save();
    say(`Welcome, ${n}! Seems ${personality(t.traits).toLowerCase()} 🥚`, 3000);
    announceMorph(t);
  });
}
// In-game name box (the browser's prompt() is blocked in some browsers, like kids' tablets).
// done(name) runs with the typed name (left blank = keep the current one).
const namer = document.getElementById('namer'), namerIn = namer.querySelector('input');
let namerDone = null;
function askName(title, current, done, max = 14) {
  setNamerMode(false); namerIn.inputMode = 'text'; namerIn.placeholder = '';
  namer.querySelector('.title').textContent = title;
  namerIn.maxLength = max; namerIn.value = current; namerDone = n => done((n || '').trim().slice(0, max) || current);
  namer.hidden = false;
  setTimeout(() => { namerIn.focus(); namerIn.select(); }, 50);
}
function askAmount(title, max, done) { // a whole number from 1 to max; left blank = never mind
  askName(title, '', s => {
    if (!s) return;
    const n = Number(s.replace(/[\s,]/g, ''));
    if (!Number.isInteger(n) || n < 1) return say('⭐ Type a whole number, like 25', 2500);
    if (n > max) return say(`You only have ⭐ ${max.toLocaleString()} to send`, 2500);
    done(n);
  }, 12);
  namerIn.inputMode = 'numeric'; namerIn.placeholder = `1 to ${max.toLocaleString()}`;
}
function closeNamer(ok) {
  if (namer.hidden) return;
  namer.hidden = true; namerIn.blur();
  const f = namerDone; namerDone = null;
  f?.(ok ? namerIn.value : '');
}
namer.querySelector('.ok').onclick = () => closeNamer(true);
// Yes/no questions in the same box (browser confirm() popups are blocked on some tablets).
function setNamerMode(confirming) {
  namerIn.hidden = confirming; namer.querySelector('.ok').hidden = confirming;
  namer.querySelector('.msg').hidden = !confirming; namer.querySelector('.row2').hidden = !confirming;
}
let confirmYes = null;
function askConfirm(title, msg, yesLabel, onYes) {
  setNamerMode(true);
  namer.querySelector('.title').textContent = title;
  namer.querySelector('.msg').textContent = msg;
  namer.querySelector('.yes').textContent = yesLabel;
  confirmYes = onYes; confirmNo = null; namerDone = null;
  namer.hidden = false;
}
let confirmNo = null; // set right after askConfirm for a "no" action
namer.querySelector('.no').onclick = () => { namer.hidden = true; confirmYes = null; const f = confirmNo; confirmNo = null; f?.(); };
namer.querySelector('.yes').onclick = () => { namer.hidden = true; const f = confirmYes; confirmYes = null; confirmNo = null; f?.(); };
namerIn.addEventListener('keydown', e => { if (e.key === 'Enter') closeNamer(true); });
document.getElementById('away-ok').onclick = () => { document.getElementById('away').hidden = true; };

// ---------- tap the name label: rename or release ----------
const menu = document.getElementById('menu');
const fitStage = new ResizeObserver(() => { // keep the name label between the stars and the top buttons
  const root = document.documentElement.style;
  root.setProperty('--stars-end', (starsEl.offsetLeft + starsEl.offsetWidth + 4) + 'px');
  root.setProperty('--btns-start', (topBtns.offsetWidth + 14) + 'px');
});
const topBtns = document.getElementById('top-btns');
fitStage.observe(starsEl); fitStage.observe(topBtns);
stageEl.addEventListener('click', () => (isPicked() ? openStats() : openRoster()));
function openStats() {
  menu.querySelector('.title').innerHTML = `${turtleThumb(sel, 56)}${esc(sel.name)}`;
  menu.querySelector('.persona').textContent = personality(sel.traits);
  const mi = morphInfo(sel);
  menu.querySelector('.age').textContent = (sel.guest ? `🏡 Visiting from ${friendName(sel.guest)}'s yard · ` : '') + `🎂 ${ageText(sel)}` + (mi.label ? ` · ${mi.rarity >= 3 ? '🌟' : '✨'} ${mi.label} (${RARITY_NAMES[mi.rarity]})` : '');
  menu.querySelector('.mood').textContent = moods(sel);
  menu.querySelector('.traits').innerHTML = TRAITS.map(d => {
    const n = dots(sel.traits[d.k]);
    return `<div>${d.icon} ${d.label}</div><div class="dots">${'●'.repeat(n)}<span>${'●'.repeat(5 - n)}</span></div>`;
  }).join('') + vicesOf(sel).map(k => { // bad habits, and how far along it is in growing out of them
    const d = VICES[k], n = Math.floor((sel.vices[k] || 0) / LESSONS * 5);
    return reformed(sel, k) ? `<div>${d.good}</div><div class="dots">★★★★★</div>`
      : `<div>${d.bad} → ${d.good}</div><div class="dots">${'●'.repeat(n)}<span>${'●'.repeat(5 - n)}</span></div><small>${d.about}. Tap them in the act to teach ${d.lesson}.</small>`;
  }).join('') + `<div>🎪 Tricks</div><div class="known">${TRICK_KEYS.filter(k => sel.tricks[k] > 0).map(k => TRICKS[k].icon + (trickQ(sel, k) === 1 ? '⭐' : ` ${Math.floor(sel.tricks[k])}/${TRICK_MAX}`)).join(' · ') || 'None yet'}</div>`;
  document.getElementById('m-release').disabled = turtles.length < 2;
  document.getElementById('m-move').hidden = yards.length < 2;
  const gb = document.getElementById('m-gift');
  gb.hidden = !RELAY_URL || !friends.length; gb.disabled = turtles.length < 2;
  document.getElementById('m-challenge').hidden = !!visit;
  const vb = document.getElementById('m-vet');
  vb.hidden = !up.vet; vb.textContent = `💊 Use vet kit (${up.vet} left)`;
  if (sel.guest) for (const id of ['m-rename', 'm-dress', 'm-vet', 'm-move', 'm-gift', 'm-challenge', 'm-release']) document.getElementById(id).hidden = true; // a friend's turtle: look only
  document.getElementById('m-rename').hidden = !!sel.guest; document.getElementById('m-release').hidden = !!sel.guest;
  document.getElementById('m-dress').hidden = !!sel.guest;
  document.getElementById('m-close').textContent = sel.guest ? 'Close' : 'Cancel';
  menu.hidden = false;
  focusTurtle(sel);
}
menu.addEventListener('click', e => { if (e.target === menu) menu.hidden = true; });

// ---------- nobody picked: tap "N turtles" for a list of everyone ----------
const roster = document.getElementById('roster');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function statusIcons(t) {
  const s = t.st, c = [], crave = craving(t);
  if (s.health < SICK) c.push('🤒');
  if (s.hunger < 30) c.push('🥬');
  if (s.thirst < 30) c.push('💧');
  if (s.happy < 30) c.push('😢');
  if (s.social < MOOD.lonely) c.push('🤗');
  if (s.warm < MOOD.cold) c.push('🥶');
  if (s.energy < MOOD.tired && t.rest?.kind !== 'sleep') c.push('💤');
  if (crave && s.hunger < 85) c.push(crave === 'berry' ? '🍓' : '🥗');
  if (t.rest?.kind === 'sleep') c.push('😴');
  return c.length ? c.slice(0, 4).join('') : '😊';
}
function openRoster() {
  const live = turtles.filter(own);
  roster.querySelector('.title').textContent = `🐢 ${yards.length > 1 ? yardName : 'Your turtles'} (${live.length})`;
  roster.querySelector('.list').innerHTML = live.map(t => {
    const s = t.st, well = (s.health + s.hunger + s.thirst + s.happy) / 4;
    const col = well < 30 ? '#ef6a5a' : well < 55 ? '#f2c14e' : '#8fd16a';
    const stage = t.growth >= 1 ? 'Adult' : stageOf(t.growth);
    return `<button class="who" data-i="${turtles.indexOf(t)}">${turtleThumb(t, 44)}<b>${esc(t.name)}</b><span class="chips">${statusIcons(t)}</span>`
      + `<small>${stage} · ${ageText(t)} · ${personality(t.traits)}${morphInfo(t).label ? ' · ' + (morphInfo(t).rarity >= 3 ? '🌟 ' : '✨ ') + morphInfo(t).label : ''}</small><span class="well"><i style="width:${well.toFixed(0)}%;background:${col}"></i></span></button>`;
  }).join('');
  roster.hidden = false;
}
roster.querySelector('.list').addEventListener('click', e => {
  const t = turtles[+e.target.closest('.who')?.dataset.i];
  if (!t) return;
  roster.hidden = true;
  select(t); focusTurtle(t, true);
});
roster.querySelector('.close').onclick = () => { roster.hidden = true; };
roster.addEventListener('click', e => { if (e.target === roster) roster.hidden = true; });
document.getElementById('m-close').onclick = () => { menu.hidden = true; };
document.getElementById('m-rename').onclick = () => {
  menu.hidden = true;
  const t = sel;
  askName(`Rename ${t.name}`, t.name, n => { t.name = n; save(); });
};
// ---------- dress up: pick from the shared closet, one thing per slot ----------
const dressEl = document.getElementById('dress');
let dressFor = null, dressSlot = 'hat', dressPick = {}; // dressPick: style -> the colour being looked at
const canDress = t => !visit && own(t) && turtles.includes(t); // (the sheet may have been left open while the turtle went away)
function swatches(shown) {
  const set = accSets[accStyle(shown)];
  return set ? `<div class="sw">${set.map(k => `<button class="${k === shown ? 'on' : ''}" data-k="${k}" aria-label="${ACCS[k].label}${inCloset(k) ? ', spare in closet' : ''}" aria-pressed="${k === shown}"><i style="background:${ACCS[k].swatch}">${inCloset(k) ? '•' : ''}</i></button>`).join('')}</div>` : '';
}
function openDress(t, slot = dressSlot) {
  dressFor = t; dressSlot = slot;
  const worn = accOn(t, slot), n = Object.values(closet).reduce((a, c) => a + c, 0);
  dressEl.querySelector('.title').innerHTML = `${turtleThumb(t, 56)}<span>Dress up ${esc(t.name)}</span>`;
  dressEl.querySelector('.stars').textContent = `⭐ ${stars} · 🧺 ${n ? `${n} spare` : 'Nothing spare'} in the closet all your turtles share`;
  dressEl.querySelector('.tabs').innerHTML = Object.entries(ACC_SLOTS).map(([k, [ic, name]]) =>
    `<button class="tab ${k === slot ? 'on' : ''}" data-slot="${k}">${accOn(t, k) ? ACCS[accOn(t, k)].icon : ic}<span>${name}</span></button>`).join('');
  const now = seasonsOn(), inSeason = a => a.season in now;
  dressEl.querySelector('.list').innerHTML = Object.entries(now).map(([k, left]) =>
    `<div class="note" style="background:${SEASONS[k].color}">${SEASONS[k].icon} ${SEASONS[k].name} shop: ${left > 1 ? `${left} days left` : left ? 'last day' : 'dev preview'}. Yours to keep all year!</div>`).join('')
    + `<div class="item ${worn ? '' : 'on'}"><button class="wear" data-k=""><span class="ic">🚫</span><b>Nothing</b><small>${worn ? 'Take it off' : 'Wearing'}</small></button></div>`
    + Object.keys(ACCS).filter(k => ACCS[k].slot === slot && accStyle(k) === k).map(style => { // one card per style; its colours are swatches on it
      const set = accSets[style] || [style];
      return dressPick[style] || set.find(k => k === worn) || set.find(inCloset) || set.find(wornCount) || style;
    }).map(k => [k, ACCS[k], inCloset(k), wornCount(k)])
      .filter(([, a, spare, out]) => forSale(a) || spare || out).sort(([, a], [, b]) => inSeason(b) - inSeason(a)).map(([k, a, spare, out]) => {
        const on = worn === k;
        const status = on ? `Wearing${spare ? ` · ${spare} spare` : ''}` : spare ? `${spare} spare` : out ? `${out} worn, 0 spare` : 'None yet';
        return `<div class="item ${on ? 'on' : ''} ${on || spare ? '' : 'locked'}" ${a.season && !on ? `style="background:${SEASONS[a.season].tint}"` : ''}>`
          + `<button class="wear" data-k="${k}" ${on || spare ? '' : 'disabled'}><span class="ic">${turtleThumb({ ...t, acc: { ...t.acc, [slot]: k } }, 48)}</span><b>${a.name}</b><small>${status}</small></button>`
          + swatches(k)
          // one button, so nobody buys a second one while trying to put on the one they have
          + (on || spare ? `<button class="put" data-k="${k}" aria-label="${on ? 'Take off' : 'Put on'} ${a.name}">${on ? 'Take off' : 'Put on'}</button>`
            : forSale(a) ? `<button class="buy" data-k="${k}" aria-label="Buy ${a.name}" ${stars < a.cost ? 'disabled' : ''}>Buy ⭐ ${a.cost.toLocaleString()}</button>` : '') + '</div>';
      }).join('');
  dressEl.hidden = false;
}
dressEl.querySelector('.tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b && dressFor) openDress(dressFor, b.dataset.slot); });
dressEl.querySelector('.list').addEventListener('click', e => {
  const b = e.target.closest('button'), t = dressFor;
  if (!b || b.disabled || !t) return;
  if (!canDress(t)) { dressEl.hidden = true; return; }
  const k = b.dataset.k, a = ACCS[k];
  if (b.parentElement.classList.contains('sw')) { dressPick[accStyle(k)] = k; return openDress(t); } // just looking
  const buying = b.classList.contains('buy') && !inCloset(k);
  if (buying && (!forSale(a) || stars < a.cost)) return openDress(t); // (the season may have ended while this was open)
  if (buying) { stars -= a.cost; toCloset(k); snd.play('buy'); buzz([20, 40, 20]); renderPills(); } // and straight on, below
  if (!a || accOn(t, dressSlot) === k) takeOff(t, dressSlot);
  else if (inCloset(k)) {
    takeOff(t, dressSlot); fromCloset(k); t.acc[dressSlot] = k;
    emit(t.x, t.y - t.S, 'sparkle', 10); t.petT = 0.45; say(`${a.icon} ${t.name} looks great in the ${a.name.toLowerCase()}!`, 2200);
  }
  save(); openDress(t);
});
dressEl.querySelector('.close').onclick = () => { dressEl.hidden = true; };
dressEl.addEventListener('click', e => { if (e.target === dressEl) dressEl.hidden = true; });
document.getElementById('m-dress').onclick = () => { menu.hidden = true; dressPick = {}; openDress(sel); };
document.getElementById('m-move').onclick = () => {
  menu.hidden = true;
  if (turtles.length < 2) return say('A yard needs at least one turtle. Adopt another one first!', 3000);
  openYards(sel);
};
document.getElementById('m-vet').onclick = () => { menu.hidden = true; if (up.vet > 0) useVet(sel, false); };
document.getElementById('m-release').onclick = () => {
  menu.hidden = true;
  if (turtles.length < 2) return;
  const t = sel;
  askConfirm(`Release ${t.name}?`, `${t.name} will go back to the wild. You can try to catch them again there with a net — the longer they're out, the wilder they get.${Object.keys(t.acc).length ? ' What they\'re wearing goes back in your closet.' : ''}`, '🌿 Release', () => {
    if (!turtles.includes(t) || turtles.length < 2) return;
    t.releasing = 1; // fades out, then is removed in the loop
    releaseToWild(t);
    emit(t.x, t.y, 'sparkle', 12); emit(t.x, t.y - t.S, 'heart', 3);
    sel = turtles.find(o => o !== t);
    say(`Bye ${t.name}! 🌿`); buzz(20);
  });
};

// ---------- shop ----------
const shop = document.getElementById('shop'), shopList = document.getElementById('shop-list');
let shopRows = [];
function newObj(kind) { const o = { kind, x: cam.x, y: cam.y }; keepInYard(o); objs.push(o); return o; }
function startPlacing(o) {
  endArrange(); placing = o; shop.hidden = true;
  say(`Tap where the ${nameOf(o).toLowerCase()} should go`, 4000);
}
function buildShop() {
  const rows = [], yNext = YARDS[up.yard + 1], bNext = BOWLS[up.bowl + 1], fNext = FEEDERS[up.feeder + 1];
  rows.push({ sec: `🐢 Turtles · ${turtles.length}/${MAX_TURTLES}` });
  const fits = YARDS[up.yard].fits;
  rows.push(turtles.length >= MAX_TURTLES ? { icon: '🥚', name: 'Adopt a hatchling', desc: 'Your yard is full of turtles!', done: 'Full' }
    : turtles.length >= fits ? { icon: '🥚', name: 'Adopt a hatchling', desc: `A ${YARDS[up.yard].name.toLowerCase()} yard has room for ${fits} turtles.`, locked: 'Needs a bigger yard' }
      : { icon: '🥚', name: 'Adopt a hatchling', desc: 'A new baby turtle with its own personality and colors.' + yardBoostSummary(), cost: adoptCost(), buy: adopt });
  rows.push({ sec: '🏡 Yard' });
  rows.push(yNext
    ? { icon: '🏡', name: `${yNext.name} yard`, desc: `More room to roam, and space for ${yNext.fits} turtles.`, cost: yNext.cost, buy: () => { up.yard++; applyYard(); say('Bigger yard! Drag to look around · pinch to zoom', 3500); } }
    : { icon: '🏡', name: `${YARDS[up.yard].name} yard`, desc: 'The biggest yard there is.', done: 'Maxed' });
  if (yards.length < MAX_YARDS) rows.push({ icon: '🏞️', name: 'Build another yard', desc: `A brand-new yard with its own upgrades, and a free hatchling to start it. You have ${yards.length}.`, cost: yardCost(), buy: buildYard });
  rows.push({ sec: '🤖 Care & automation' });
  rows.push(bNext
    ? { icon: bNext.refill ? '⛲' : '🥣', name: bNext.name, desc: bNext.refill > 1 ? 'Twice the water, refills twice as fast. Built for a crowd.' : bNext.refill ? 'Refills itself, even while you\'re away.' : 'Holds twice as much water.', cost: bNext.cost, buy: () => { up.bowl++; applyYard(); } }
    : { icon: '⛲', name: BOWLS[up.bowl].name, desc: 'Plenty of water for everyone.', done: 'Maxed' });
  rows.push(fNext
    ? { icon: '🥫', name: fNext.name, desc: fNext.max ? 'Feeds a crowd: more often, more food at once.' : up.feeder ? 'Feeds more often and adds strawberries.' : 'Drops food when turtles get hungry, even while you\'re away.', cost: fNext.cost, buy: () => { up.feeder++; if (!objOf('feeder')) startPlacing(newObj('feeder')); } }
    : { icon: '🥫', name: FEEDERS[up.feeder].name, desc: 'Feeding on autopilot.', done: 'Maxed' });
  rows.push(!up.garden ? { icon: '🥬', name: AUTO.garden.name, desc: AUTO.garden.desc, cost: AUTO.garden.cost, buy: () => { up.garden = 1; ensurePlots(); startPlacing(newObj('garden')); } }
    : up.garden === 1 ? { icon: '🍓', name: 'Big garden', desc: 'Six plots, and strawberries too.', cost: 140, buy: () => { up.garden = 2; ensurePlots(); } }
      : up.garden === 2 ? { icon: '🍓', name: 'Huge garden', desc: 'Eight plots, half of them strawberries.', cost: 450, buy: () => { up.garden = 3; ensurePlots(); const g = objOf('garden'); if (g) keepInYard(g); } }
        : { icon: '🍓', name: 'Huge garden', desc: 'Lettuce and strawberries on tap.', done: 'Maxed' });
  rows.push(up.crab === 0 ? { icon: '🦀', name: 'Clean-up crab', desc: 'Scuttles around scooping up poop, even while you\'re away.', cost: 90, buy: () => { up.crab = 1; syncCrabs(); } }
    : up.crab < 4 ? { icon: '🦀', name: ['', 'Second crab', 'Third crab', 'Fourth crab'][up.crab], desc: 'More tidying for more turtles.', cost: [0, 160, 320, 600][up.crab], buy: () => { up.crab++; syncCrabs(); } }
      : { icon: '🦀', name: 'Crab crew', desc: 'Four crabs on poop patrol.', done: 'Maxed' });
  rows.push(objOf('lamp') ? sizeRow('lamp', AUTO.lamp)
    : { icon: AUTO.lamp.icon, name: AUTO.lamp.name, desc: AUTO.lamp.desc, cost: AUTO.lamp.cost, buy: () => startPlacing(newObj('lamp')) });
  rows.push({ icon: '💊', name: 'Vet kit', desc: `Cures sickness instantly, and saves a turtle that's about to die. You have ${up.vet}.`, cost: VET_COST, buy: () => { up.vet++; say('Pick a sick turtle to use a vet kit 💊', 3000); } });
  rows.push({ sec: '🌱 Farm' });
  for (const [k, C] of Object.entries(CROPS)) rows.push({ icon: C.icon, name: `${C.name} seeds`, desc: `${C.pack} seeds. Plant on Plowed soil (🖌️ paint brush), ripe in ${C.h}h, turtles eat ripe ones for ⭐${C.stars}.${farm().seeds[k] ? ` You have ${farm().seeds[k]}.` : ''}`, cost: C.cost, buy: () => buySeeds(k) });
  rows.push(farm().hives.length < MAX_HIVES
    ? { icon: '🐝', name: 'Beehive', desc: `Makes a jar of honey every 90 min (holds ${HONEY_MAX}). Tap it for ⭐${HONEY_STARS} a jar.`, cost: HIVE_COST, buy: () => { farm().hives.push({ x: clamp(cam.x + rand(-80, 80), 40, YW - 40), y: clamp(cam.y + rand(-60, 60), 50, YH - 40), t0: Date.now() }); } }
    : { icon: '🐝', name: 'Beehives', desc: 'A buzzing apiary.', done: 'Maxed' });
  rows.push({ sec: '🎾 Toys' });
  for (const [k, toy] of Object.entries(TOYS)) {
    rows.push(up.toys.includes(k) ? { icon: toy.icon, name: toy.name, desc: toy.desc, done: 'Owned' }
      : { icon: toy.icon, name: toy.name, desc: toy.desc, cost: toy.cost, buy: () => { up.toys.push(k); up.toy = k; if (ball) ball = makeBall(ball.x + 30, ball.y); renderToybar(); say('Pick toys in Play mode 🎾', 2500); } });
  }
  rows.push({ sec: '🪨 Rocks' });
  for (const [k, rd] of Object.entries(ROCKS)) {
    if (objOf(k)) rows.push(sizeRow(k, rd));
    else rows.push({ icon: rd.icon, name: rd.name, desc: rd.desc, cost: rd.cost, locked: rd.needYard && up.yard < rd.needYard ? `Needs a ${YARDS[rd.needYard].name} yard` : null, buy: () => startPlacing(newObj(k)) });
  }
  rows.push({ sec: '🛝 Play & rest' });
  for (const [k, sd] of Object.entries(STRUCTS)) {
    if (objOf(k)) rows.push(sizeRow(k, sd));
    else rows.push({ icon: sd.icon, name: sd.name, desc: sd.desc, cost: sd.cost, locked: sd.needYard && up.yard < sd.needYard ? 'Needs a Medium yard' : null, buy: () => startPlacing(newObj(k)) });
  }
  rows.push({ sec: '🦋 Wildlife' });
  { const dd = DECOS.bbush, n = objs.filter(o => o.kind === 'deco' && o.type === 'bbush').length;
    rows.push({ icon: dd.icon, name: dd.name, desc: dd.desc + ' ' + boostText(HATCH_BOOST.bbush) + '.' + (n ? ` You have ${n}.` : ''), cost: dd.cost + dd.step * n, buy: () => { const o = newObj('deco'); o.type = 'bbush'; o.seed = Math.random(); startPlacing(o); } }); }
  for (const [k, w] of Object.entries(WILD)) {
    const lv = up[k === 'birdfeeder' ? 'birds' : k === 'lily' ? 'lily' : 'bugs'], key = k === 'birdfeeder' ? 'birds' : k === 'lily' ? 'lily' : 'bugs';
    if (lv >= w.costs.length) { rows.push({ icon: w.icon, name: w.name, desc: 'All the critters it can attract.', done: 'Maxed' }); continue; }
    const needPond = w.needs === 'pond' && !objOf('pond');
    rows.push({ icon: w.icon, name: lv ? `${w.name} (level ${lv + 1})` : w.name, desc: w.desc[lv], cost: w.costs[lv], locked: needPond ? 'Needs a pond' : null,
      buy: () => { up[key]++; if (k !== 'lily' && !objOf(k)) startPlacing(newObj(k)); say(`${w.icon} ${w.name}${up[key] > 1 ? ` level ${up[key]}` : ''}!`); } });
  }
  rows.push({ sec: '🌷 Decorations' });
  for (const [k, dd] of Object.entries(DECOS)) {
    if (dd.reward || dd.wild || dd.furn) continue; // earned from the collection book / sold under Wildlife / Furniture
    const n = objs.filter(o => o.kind === 'deco' && o.type === k).length;
    rows.push({ icon: dd.icon, name: dd.name, desc: (dd.desc ? dd.desc + ' ' : '') + (HATCH_BOOST[k] ? boostText(HATCH_BOOST[k]) + '. ' : '') + (dd.light ? 'Glows at night. ' : '') + (n ? `You have ${n}.` : 'Buy as many as you like.'), cost: dd.cost + (dd.step || 0) * n, buy: () => { const o = newObj('deco'); o.type = k; o.seed = Math.random(); startPlacing(o); } });
  }
  rows.push({ sec: '🛋️ Furniture' });
  for (const [k, dd] of Object.entries(FURN)) {
    const n = decoN(k), nc = FURN_PAL[dd.furn].length;
    rows.push({ icon: dd.icon, name: dd.name, desc: `${dd.desc} ${dd.light ? 'Glows at night. ' : ''}${nc} colours: tap ✏️, then 🎨.${n ? ` You have ${n}.` : ''}`, cost: dd.cost,
      buy: () => { const o = newObj('deco'); o.type = k; o.seed = Math.random(); o.col = Math.floor(Math.random() * nc); startPlacing(o); } });
  }
  wildShopRows(rows);
  return rows;
}
// a placed thing: offer the next size up, if there is one
function sizeRow(kind, base) {
  const lv = up.size[kind] || 0, nx = SIZES[kind]?.[lv + 1];
  if (!nx) return { icon: base.icon, name: lv ? SIZES[kind][lv].name : base.name, desc: base.desc, done: lv ? 'Biggest' : 'Placed' };
  return {
    icon: base.icon, name: nx.name, desc: nx.desc, cost: nx.cost,
    locked: nx.needYard && up.yard < nx.needYard ? `Needs a ${YARDS[nx.needYard].name} yard` : null,
    buy: () => { up.size[kind] = lv + 1; applyYard(); const o = objOf(kind); if (o) { keepInYard(o); emit(o.x, o.y, 'sparkle', 16); } say(`${nx.name}! ✨`); },
  };
}
function renderShop() {
  shopRows = buildShop();
  document.getElementById('shop-stars').textContent = `⭐ ${stars}`;
  shopList.innerHTML = shopRows.map((r, i) => {
    if (r.sec) return `<div class="sec">${r.sec}</div>`;
    let btn;
    if (r.done) btn = `<span class="done">${r.done}</span>`;
    else if (r.action) btn = `<button data-i="${i}" class="move">${r.btn}</button>`;
    else if (r.locked) btn = `<span class="done">${r.locked}</span>`;
    else btn = `<button data-i="${i}" ${stars < r.cost ? 'disabled' : ''}>⭐ ${r.cost}</button>`;
    return `<div class="row"><div class="ic">${r.icon}</div><div><b>${r.name}</b><small>${r.desc || ''}</small></div>${btn}</div>`;
  }).join('');
}
starsEl.addEventListener('click', () => { renderShop(); shop.hidden = false; });
document.getElementById('shop-close').onclick = () => { shop.hidden = true; };
shop.addEventListener('click', e => { if (e.target === shop) shop.hidden = true; });
shopList.addEventListener('click', e => {
  const i = e.target.closest('button')?.dataset.i;
  if (i === undefined) return;
  const r = shopRows[+i];
  if (r.action) return r.action();
  if (stars < r.cost) return;
  stars -= r.cost; buzz([20, 40, 20]); snd.play('buy');
  const before = findable();
  try { r.buy(); if (findable().some(id => !before.includes(id) && !loot.found[id])) setTimeout(() => say('✨ Hmm… something new might turn up in this yard now', 3500), 4200); } catch (err) { stars += r.cost; save(); renderShop(); say('Oops, that didn\'t work. Your stars are back ⭐', 3000); console.error(err); return; }
  emit(cam.x, cam.y, 'sparkle', 10);
  save();
  if (!shop.hidden) renderShop();
});

// turtles gently push each other apart instead of overlapping
function separate() {
  for (let i = 0; i < turtles.length; i++) for (let j = i + 1; j < turtles.length; j++) {
    const a = turtles[i], b = turtles[j], d = dist(a, b), m = (a.S + b.S) * 0.95;
    if (a.lifted || b.lifted) continue;
    if (d < m && d > 0.01) {
      const push = Math.min((m - d) / 2, dropSoft(a), dropSoft(b)), nx = (b.x - a.x) / d, ny = (b.y - a.y) / d;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      if (!a.mis && !b.mis) for (const t of [a, b]) if (!(t.bumpCool > performance.now())) { // a friendly bump
        t.bumpCool = performance.now() + 1500;
        if (t.st.social < 60) emit(t.x, t.y - t.S, 'heart');
        t.st.social = clamp(t.st.social + 8, 0, 100);
      }
    }
  }
}

// ---------- friends & visits (through the relay server: see server/README.md) ----------
// The relay only passes messages between two games. The host says yes to every visit, a visitor can look but
// not touch, and there is no chat: games only send yard snapshots, turtle moves and gift offers.
// Friends are kept on this device only: a random device id plus the name you gave them.
const RELAY_DEFAULT = 'wss://turtle-yard-relay.turtle-yard-relay.workers.dev'; // the deployed relay (server/)
const isLocalDev = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !isNativeApp;
// local testing only: ?relay=ws://127.0.0.1:8787 (never on the real site, so a link can't point a game at another server)
const RELAY_URL = (isLocalDev && (new URLSearchParams(location.search).get('relay') || localStorage.getItem('turtle-relay'))) || RELAY_DEFAULT;
if (isLocalDev && new URLSearchParams(location.search).get('relay')) localStorage.setItem('turtle-relay', new URLSearchParams(location.search).get('relay'));
const INVITE_KEY = 'turtle-invite', INVITE_BASE = 'https://madgetr.github.io/turtles/';
const ID_KEY = 'turtle-device-id', FRIENDS_KEY = 'turtle-friends', MAX_FRIENDS = 40, MAX_GUESTS = 3, CODE_MIN = 10;
function deviceId() { // random, made on this device, never tied to a person; not part of backups, so a restored game is a new device
  let id = localStorage.getItem(ID_KEY);
  if (!/^[A-Za-z0-9_-]{16,32}$/.test(id || '')) {
    const b = crypto.getRandomValues(new Uint8Array(16));
    id = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}
let friends = [];
try { friends = (JSON.parse(localStorage.getItem(FRIENDS_KEY)) || []).filter((f, i, all) => f && typeof f.id === 'string' && all.findIndex(g => g?.id === f.id) === i); } catch { }
const friendOf = id => friends.find(f => f.id === id);
const friendName = id => friendOf(id)?.name || 'Your friend';
function saveFriends() { localStorage.setItem(FRIENDS_KEY, JSON.stringify(friends)); netHello(); renderFriends(); renderFriendPill(); }
function addFriend(id, name) {
  const f = friendOf(id);
  if (f) { f.name = name; saveFriends(); renderVisitBar(); return; }
  const twin = friends.find(x => x.name.trim().toLowerCase() === name.trim().toLowerCase()); // same name, different game (new phone, app vs web)?
  const add = (n) => { friends = [...friends, { id, name: n, since: Date.now() }].slice(-MAX_FRIENDS); saveFriends(); renderVisitBar(); };
  if (!twin) return add(name);
  askConfirm(`Is this the same ${twin.name}?`, `You already have a friend called ${twin.name}. If it's the same person on a new phone or game, they'll be replaced. If not, you'll have two.`, 'Same friend', () => {
    twin.id = id; twin.since = Date.now(); delete twin.sent; friends = friends.filter((x, i, all) => all.findIndex(y => y.id === x.id) === i); saveFriends(); renderVisitBar();
  });
  confirmNo = () => { let n = 2; while (friends.some(x => x.name.toLowerCase() === `${name} ${n}`.toLowerCase())) n++; add(`${name} ${n}`); };
}

// ----- connection -----
const net = { ws: null, up: false, tries: 0, timer: 0, online: new Set(), code: null, codeExp: 0, guests: new Set(), knocking: null, gift: null, sending: null };
let visit = null; // looking at a friend's yard: { host, pending, t0, home (your packed yard), picked, yi, groundStr }
const friendsEl = document.getElementById('friends'), friendsBtn = document.getElementById('friends-btn');
const netWanted = () => !!RELAY_URL && !document.hidden && (friends.length > 0 || loot.starsOut.length > 0 || !!localStorage.getItem(INVITE_KEY) || !friendsEl.hidden || !!net.code || net.guests.size > 0 || !!visit || !!net.knocking);
function netStart() {
  if (LAB || TRAILER || !netWanted() || net.ws) return; // the lab never goes online (it has no real yard to show friends)
  clearTimeout(net.timer);
  let ws;
  try { ws = new WebSocket(`${RELAY_URL}/ws?id=${deviceId()}`); } catch { return netRetry(); }
  net.ws = ws;
  ws.onopen = () => { if (net.ws !== ws) return; net.up = true; net.tries = 0; netHello(); flushThanks(); flushStars(); redeemInvite(); renderFriends(); };
  ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } netOn(m); };
  ws.onclose = () => {
    if (net.ws !== ws) return;
    net.ws = null; net.up = false; net.online.clear(); net.code = null; net.knocking = null; net.gift = null; net.sending = null;
    if (net.guests.size) { net.guests.clear(); say('👋 Your visitors had to go (the connection dropped)', 3000); }
    if (visit) goHome('📶 The connection dropped, so you came home');
    renderFriends(); renderVisitBar(); renderFriendPill();
    netRetry();
  };
}
function netRetry() { clearTimeout(net.timer); if (netWanted()) net.timer = setTimeout(netStart, Math.min(30e3, 1000 * 2 ** net.tries++)); }
function netStop() { clearTimeout(net.timer); net.ws?.close(); }
const netSend = m => { if (!net.up) return false; net.ws.send(JSON.stringify(m)); return true; };
const relay = (to, data) => netSend({ t: 'relay', to, data });
const netHello = () => netSend({ t: 'hello', friends: friends.map(f => f.id), stars: true }); // stars: we understand star gifts

function netOn(m) {
  switch (m.t) {
    case 'online': net.online = new Set(m.ids || []); renderFriends(); renderFriendPill(); break;
    case 'code': net.code = m.code; net.codeExp = Date.now() + CODE_MIN * 60e3; renderFriends(); break;
    case 'knock': onKnock(m.from, m.byCode); break;
    case 'knock-fail': {
      const k = net.knocking; net.knocking = null; renderFriends();
      say(m.why === 'slow down' ? '🐢 Slow down! Wait a minute, then try again' : m.why === 'no such code' ? "🔑 That code didn't work. Check it with your friend" : `${k?.id ? friendName(k.id) : 'Your friend'} isn't online right now`, 3500);
      break;
    }
    case 'answer': onAnswer(m.from, m.yes); break;
    case 'left': onLeft(m.from); break;
    case 'relay': if (m.data && typeof m.data === 'object') onRelay(m.from, m.data); break;
    case 'relay-fail':
      if (net.gift?.to === m.to) { net.gift = null; say(`${friendName(m.to)} isn't online right now`, 3000); }
      if (ch.out?.to === m.to) { ch.out = null; renderChallenge(); say(`${friendName(m.to)} isn't online right now`, 3000); }
      break;
    case 'mail': onMail(m.items); break;
    case 'invite': shareInvite(m.token); break;
    case 'redeemed': {
      localStorage.removeItem(INVITE_KEY);
      if (friendOf(m.owner)) { say(`👫 You're already friends with ${friendName(m.owner)}`, 3000); break; }
      askName('Who sent you this invite? 👫', 'Friend', n => { addFriend(m.owner, n); say(`👫 Sent ${n} a friend request. You'll be friends once they say yes!`, 4000); }, 16);
      break;
    }
    case 'redeem-fail':
      if (m.why !== 'slow down') localStorage.removeItem(INVITE_KEY);
      say(m.why === 'own' ? "🔗 That's your own invite link! Send it to a friend" : m.why === 'expired' ? '🔗 That invite link has expired. Ask your friend for a new one'
        : m.why === 'full' ? "📬 Your friend's mailbox is full. Try again tomorrow" : '🐢 Slow down! Try again in a minute', 4000);
      break;
    case 'package-sent': case 'package-fail': {
      const f = friendOf(m.to); net.sending = null;
      if (m.t === 'package-sent' || m.why === 'already') { if (f) { f.sent = new Date().toDateString(); saveFriends(); } }
      if (m.t === 'package-sent') { snd.play('job'); say(`📦 ${PKG[myPkgTier()].name} on its way to ${friendName(m.to)}!`, 3000); }
      else say(m.why === 'already' ? `📦 You already sent ${friendName(m.to)} a package today` : m.why === 'full' ? `📬 ${friendName(m.to)}'s mailbox is full. Try tomorrow`
        : `📦 ${friendName(m.to)} needs to have you as a friend too`, 3500);
      renderFriends();
      break;
    }
    case 'stars-sent': case 'stars-fail': {
      const g = loot.starsOut.find(x => x.gid === m.gid); if (!g) break;
      loot.starsOut = loot.starsOut.filter(x => x !== g);
      if (m.t === 'stars-sent') { snd.play('job'); say(`⭐ ${g.n.toLocaleString()} on the way to ${friendName(g.to)}!`, 3000); }
      else {
        stars += g.n; // not delivered: you keep them
        say(m.why === 'full' ? `📬 ${friendName(g.to)}'s mailbox is full. You got your stars back` : m.why === 'not friends' ? `⭐ ${friendName(g.to)} must add you too. You got your stars back` : '⭐ That gift could not be sent. You got your stars back', 4000);
      }
      save(); renderFriends();
      break;
    }
  }
}

// ----- yes/no questions from the network (a queue, so two knocks don't trip over each other) -----
const askEl = document.getElementById('ask'), askQ = [];
function askNet(title, msg, yes, no, onYes, onNo) { askQ.push({ title, msg, yes, no, onYes, onNo }); if (askEl.hidden) showAsk(); snd.play('click'); buzz(40); }
function showAsk() {
  const a = askQ[0]; if (!a) return;
  askEl.querySelector('.title').textContent = a.title; askEl.querySelector('.msg').textContent = a.msg;
  askEl.querySelector('.yes').textContent = a.yes; askEl.querySelector('.no').textContent = a.no;
  askEl.hidden = false;
}
const askDone = yes => { const a = askQ.shift(); askEl.hidden = true; (yes ? a?.onYes : a?.onNo)?.(); showAsk(); };
askEl.querySelector('.yes').onclick = () => askDone(true);
askEl.querySelector('.no').onclick = () => askDone(false);

// ----- a "no" sticks for a bit: after you turn someone's visit or challenge down, their next ones are declined without asking -----
const SNUB_MS = 5 * 60e3, snubbed = new Map(), cooled = new Map(); // snubbed: people you said no to; cooled: people who said no to you (id -> until)
const snub = id => snubbed.set(id, Date.now() + SNUB_MS);
const snubbing = id => (snubbed.get(id) || 0) > Date.now();
const coolLeft = id => Math.max(0, (cooled.get(id) || 0) - Date.now());

// ----- hosting: friends looking at your yard -----
const AUTO_KEY = 'turtle-auto-accept'; // friends walk right in (on unless turned off)
const autoAccept = () => localStorage.getItem(AUTO_KEY) !== '0';
function onKnock(from, byCode) {
  const f = friendOf(from), no = () => netSend({ t: 'answer', to: from, yes: false });
  if (net.guests.has(from)) return netSend({ t: 'answer', to: from, yes: true });
  if (visit || net.guests.size >= MAX_GUESTS || (!f && !byCode) || snubbing(from)) return no();
  const letIn = () => {
    if (visit || net.guests.size >= MAX_GUESTS) return no();
    if (!netSend({ t: 'answer', to: from, yes: true })) return;
    net.guests.add(from); hostSnapNow = true;
    if (!f) { netSend({ t: 'close' }); net.code = null; } // a code lets one visitor in
    renderVisitBar(); renderFriends(); snd.play('job');
    if (!f) askName('Who is visiting? 👫', 'Friend', n => addFriend(from, n), 16);
    else { say(`👀 ${f.name} came to visit!`, 3000); buzz(40); }
  };
  if (f && !byCode && autoAccept()) return letIn(); // friends just walk in, no need to ask
  askNet(f ? `🔔 ${f.name} wants to visit!` : '🔔 Someone used your visit code!',
    f ? `They'd like to look around ${yardName}. They can't change anything.` : `Only let them in if you know who it is. They can look around ${yardName}, but can't change anything.`,
    'Let them in', 'Not now', letIn, () => { snub(from); no(); });
}
function dropGuestTurtle(g) { // a visitor went home: their turtle goes with them
  turtles = turtles.filter(t => !(t.guest && (!g || t.guest === g)));
  if (sel.guest && (!g || sel.guest === g)) sel = turtles[0];
  use(sel);
}
function endHosting() {
  dropGuestTurtle();
  for (const g of net.guests) netSend({ t: 'leave', to: g });
  net.guests.clear(); renderVisitBar(); renderFriends();
}
const r2 = v => Math.round((v || 0) * 100) / 100;
const poseOf = t => [Math.round(t.x), Math.round(t.y), r2(t.a), Math.round(t.v), r2(t.headExt), t.rest?.kind || 0, t.eat ? r2(t.eat.t) : -1,
  r2(t.yawn), r2(t.petT), r2(t.drinkT), t.swim ? 1 : 0, r2(t.mud), t.lookAt ? Math.round(t.lookAt.x) : null, t.lookAt ? Math.round(t.lookAt.y) : null,
  t.trick ? t.trick.k : 0, t.trick ? r2(t.trick.t) : 0, t.trick ? t.trick.q : 0, t.lifted ? r2(t.lifted.z) : 0];
let hostSnapNow = false, hostSnapT = 0, hostPoseT = 0, hostSending = false, hostYard = -1, hostCount = -1;
function hostTick(now) { // called every frame: the yard every few seconds (and when it changes), turtle moves 4 times a second
  if (!net.guests.size || !net.up || visit) return;
  const live = [...turtles.filter(own), ...turtles.filter(t => t.guest)]; // same order as the snapshot
  if (yardIdx !== hostYard || live.length !== hostCount) hostSnapNow = true;
  if ((hostSnapNow || now - hostSnapT > 4000) && !hostSending) {
    hostSnapNow = false; hostSnapT = now; hostYard = yardIdx; hostCount = live.length; hostSending = true;
    const y = packYard(), yi = yardIdx; delete y.cam;
    y.turtles.push(...turtles.filter(t => t.guest).map(packTurtle));
    gzipB64(JSON.stringify(y)).then(z => { for (const g of net.guests) relay(g, { k: 'snap', z, y: yi }); }).catch(() => { }).finally(() => { hostSending = false; });
  }
  if (now - hostPoseT > 250 && hostYard === yardIdx) {
    hostPoseT = now;
    const p = live.map(poseOf);
    for (const g of net.guests) relay(g, { k: 'pose', p, y: yardIdx });
  }
}

// ----- visiting: looking at a friend's yard -----
function knock(target) { // { code } or { id }
  if (!net.up || visit) return;
  net.knocking = { ...target };
  const k = net.knocking;
  netSend({ t: 'knock', ...(target.code ? { code: target.code } : { to: target.id }) });
  say('🔔 Knocking…', 5000);
  renderFriends();
  setTimeout(() => { if (net.knocking === k) { net.knocking = null; renderFriends(); say('No answer. Maybe they are busy?', 3000); } }, 60e3);
}
function onAnswer(from, yes) {
  const k = net.knocking;
  if (!k || (k.id && k.id !== from)) return;
  net.knocking = null; renderFriends();
  if (!yes) return say(`${k.id ? friendName(from) : 'Your friend'} can't have visitors right now`, 3000);
  visit = { host: from, pending: true };
  say('🚪 Opening the gate…', 3000);
  setTimeout(() => { if (visit?.pending && visit.host === from) { visit = null; netSend({ t: 'leave', to: from }); say("Couldn't load your friend's yard. Try again?", 3000); } }, 10e3);
}
function onLeft(from) {
  if (visit?.host === from) return goHome(visit.pending ? null : `👋 ${friendName(from)} ended the visit`);
  if (net.guests.delete(from)) { dropGuestTurtle(from); say(`👋 ${friendName(from)} went home`, 2500); renderVisitBar(); renderFriends(); }
}
function onRelay(from, d) {
  if (d.k === 'snap' && visit?.host === from && typeof d.z === 'string') return onSnap(d);
  if (d.k === 'pose' && visit?.host === from && !visit.pending) return onPose(d);
  if (d.k === 'bring' && net.guests.has(from) && !visit && d.t && !turtles.some(t => t.guest === from)) return onBring(from, d.t);
  if (d.k === 'go' && net.guests.has(from) && Number.isFinite(d.x) && Number.isFinite(d.y)) { // the visitor calls their turtle
    const t = turtles.find(o => o.guest === from); if (!t) return;
    wakeUp(t); t.userTarget = { x: clamp(d.x, 35, YW - 35), y: clamp(d.y, 25, YH - 15) }; t.eat = null; t.drinkT = 0; t.outing = null;
    return;
  }
  if (d.k === 'trick' && net.guests.has(from) && TRICK_KEYS.includes(d.n)) { // the visitor asks their turtle for a trick
    const t = turtles.find(o => o.guest === from);
    if (!t || visit || t.trick || t.lifted || t.mis || t.sliding || t.knock || t.petT > 0 || !(t.tricks[d.n] > 0)) return;
    if (d.no || performance.now() - (t.hostTrick ?? -1e9) < (TRICK_REST - 5) * 1000) return refuse(t);
    if (t.rest?.kind === 'sleep') wakeUp(t);
    startTrick(t, d.n); t.hostTrick = performance.now(); hostPoseT = 0; // show the visitor straight away
    return say(`${TRICKS[d.n].icon} ${friendName(from)} asked ${t.name} to ${doesTrick(d.n)}!`, 2500);
  }
  if (d.k === 'gift') return onGiftOffer(from, d);
  if (d.k === 'gift-yes' || d.k === 'gift-no') return onGiftReply(from, d);
  if (/^ch(-|$)/.test(d.k)) return onChallengeMsg(from, d);
}
function onBring(from, p) {
  const t = makeTurtle({ ...cleanTurtle(p), x: cam.x + rand(-40, 40), y: cam.y + rand(-40, 40), a: rand(-3, 3) });
  t.guest = from; keepInYard(t); turtles.push(t); use(t); resetFeet(); use(sel);
  emit(t.x, t.y, 'sparkle', 20); hostSnapNow = true;
  say(`🐢 ${friendName(from)} brought ${t.name} along!`, 3000);
}
async function onSnap(d) {
  let y;
  try { y = JSON.parse(await gunzipB64(d.z)); } catch { return; }
  if (!visit || !y || !Array.isArray(y.turtles) || !y.turtles.length) return;
  if (visit.pending) startVisit(y, d.y); else applyVisitSnap(y, d.y, false);
}
const okObj = o => o && Number.isFinite(o.x) && Number.isFinite(o.y)
  && (o.kind === 'deco' ? !!DECOS[o.type] : !!(STRUCTS[o.kind] || ROCKS[o.kind] || WILD[o.kind] || AUTO[o.kind] || o.kind === 'feeder'));
function cleanTurtle(p) { // only the saved fields, with sane values
  const o = Object.fromEntries(KEEP.filter(k => p[k] !== undefined && k !== 'x' && k !== 'y').map(k => [k, p[k]]));
  o.name = String(o.name || 'Turtle').slice(0, 14);
  o.growth = clamp(+o.growth || 0, 0, 1);
  if (typeof o.st !== 'object' || !o.st) delete o.st;
  if (!Array.isArray(o.gut)) o.gut = [];
  if (typeof o.morph !== 'object' || !o.morph) o.morph = {};
  o.acc = cleanAcc(o.acc);
  o.vices = cleanVices(o.vices);
  o.tricks = cleanTricks(o.tricks);
  o.trickedAt = +o.trickedAt || 0;
  if (o.lessons) o.lessons = { day: String(o.lessons.day || ''), n: clamp(+o.lessons.n || 0, 0, LESSONS_A_DAY) };
  return o;
}
function startVisit(y, yi) {
  for (const el of document.querySelectorAll('.sheet, #menu, #roster, #shop')) el.hidden = true;
  endHosting(); endArrange(); endPaint();
  save();
  const mine = own(sel) ? packTurtle(sel) : null; // your picked turtle comes along
  visit = { host: visit.host, pending: false, t0: Date.now(), home: packYard(), picked, yi, groundStr: '' };
  if (mine) { relay(visit.host, { k: 'bring', t: mine }); visit.brought = mine.name; visit.tricks = mine.tricks; visit.trickedAt = mine.trickedAt; visit.buddy = { born: mine.born, name: mine.name }; }
  picked = false;
  document.body.classList.add('visiting');
  applyVisitSnap(y, yi, true);
  renderVisitBar();
  snd.play('hatch');
  const host = visit.host;
  if (!friendOf(host)) askName('Whose yard is this? 👫', 'Friend', n => addFriend(host, n), 16);
  else say(`👀 Welcome to ${friendName(host)}'s yard!`, 2500);
}
function applyVisitSnap(y, yi, first) {
  const sameYard = !first && yi === visit.yi, old = turtles;
  visit.yi = yi;
  const gs = JSON.stringify(y.ground || {});
  const g = gs === visit.groundStr ? ground : (y.ground && typeof y.ground === 'object' ? y.ground : {});
  visit.groundStr = gs;
  const u = y.up && typeof y.up === 'object' ? { ...y.up } : {};
  u.yard = clamp(u.yard | 0, 0, YARDS.length - 1); u.bowl = clamp(u.bowl | 0, 0, BOWLS.length - 1); u.feeder = clamp(u.feeder | 0, 0, FEEDERS.length - 1);
  setYardState({
    name: String(y.name || 'Yard').slice(0, 24), poops: Array.isArray(y.poops) ? y.poops : [], level: y.level, foods: Array.isArray(y.foods) ? y.foods : [],
    turtles: y.turtles.slice(0, MAX_TURTLES).map(p => ({ ...cleanTurtle(p), x: +p.x || 0, y: +p.y || 0, a: +p.a || 0 })), sel: 0,
    up: u, objs: (Array.isArray(y.objs) ? y.objs : []).filter(okObj), plots: Array.isArray(y.plots) ? y.plots : [], ground: g, bowlPos: y.bowlPos && { x: +y.bowlPos.x || 0, y: +y.bowlPos.y || 0 },
  });
  if (sameYard) { // keep the turtles we're already animating; just refresh how they look and feel
    turtles = turtles.map((t, i) => {
      const o = old[i];
      if (!o || o.name !== t.name) return t;
      for (const k of ['st', 'growth', 'chub', 'morph', 'tint', 'traits', 'S']) o[k] = t[k];
      return o;
    });
  } else resetYardRuntime();
  applyYard();
  if (!sameYard) { cam.z = zMin(); cam.x = YW / 2; cam.y = YH / 2; clampCam(); }
  for (const t of turtles) if (!t.feet.length) { use(t); resetFeet(); }
  sel = turtles[0]; use(sel);
}
function onPose(d) {
  if (d.y !== visit.yi || !Array.isArray(d.p) || d.p.length !== turtles.length) return;
  d.p.forEach((p, i) => { if (Array.isArray(p)) { turtles[i].net = p; visit.poseLen = p.length; } });
}
function visitStep(t, dt) { // glide toward where the host's game says the turtle is
  const p = t.net; if (!p) return;
  const k = Math.min(1, dt * 6);
  t.x += ((+p[0] || 0) - t.x) * k; t.y += ((+p[1] || 0) - t.y) * k; t.a += angDiff(t.a, +p[2] || 0) * k;
  t.v = +p[3] || 0; t.headExt = lerp(t.headExt, +p[4] || 0, k);
  t.rest = p[5] ? { kind: String(p[5]) } : null;
  if (p[6] >= 0) { if (!t.eat || t.netEat !== p[6]) { t.eat = { t: +p[6] }; t.netEat = p[6]; } else t.eat.t += dt; } else t.eat = null;
  t.yawn = +p[7] || 0; t.petT = +p[8] || 0; t.drinkT = +p[9] || 0; t.swim = !!p[10]; t.mud = +p[11] || 0;
  t.lookAt = p[12] == null ? null : { x: +p[12], y: +p[13] };
  if (+p[17] > 0) { t.lifted ??= { t: 0, z: 0 }; t.lifted.t += dt; t.lifted.z = lerp(t.lifted.z, Math.min(1, +p[17]), k); } else t.lifted = null; // in its owner's hand
  if (t.trick) { const from = t.trick.t; t.trick.t += dt; trickFx(t, from, t.trick.t); } // play it here, and keep in step with the host
  if (p !== t.netTrick) {
    t.netTrick = p;
    if (!TRICK_KEYS.includes(p[14])) t.trick = null;
    else if (t.trick?.k !== p[14] || +p[15] < t.trick.t - 1) {
      t.trick = { k: p[14], t: +p[15] || 0, q: clamp(+p[16] || 0, 0, 1) };
      if (t.name === visit.brought && performance.now() - visit.asked < 4000) { visit.trickedAt = Date.now(); visit.asked = 0; } // it did what you asked: now it rests
    }
  }
  t.blinkT -= dt; if (t.blinkT <= 0) { t.blink = 0.15; t.blinkT = rand(2, 5); }
  t.blink = Math.max(0, t.blink - dt);
  t.tailT += dt * (2 + t.v * 0.12);
}
function goHome(msg) {
  if (!visit) return;
  const v = visit; visit = null;
  if (net.up) netSend({ t: 'leave', to: v.host });
  if (v.pending) { if (msg) say(msg, 3000); return; }
  document.body.classList.remove('visiting');
  setYardState(v.home); resetYardRuntime(); applyYard(); clampCam(); syncCrabs(); ensurePlots();
  for (const t of turtles) { use(t); resetFeet(); }
  picked = v.picked; use(sel);
  graceT = GRACE_SECS;
  renderVisitBar();
  const secs = (Date.now() - v.t0) / 1000;
  const buddy = v.buddy && turtles.find(o => own(o) && sameTurtle(o, v.buddy));
  if (buddy && v.trickedAt) buddy.trickedAt = v.trickedAt; // still resting from tricks it did there
  const warmed = v.buddy && befriend(v.buddy, secs);
  if (secs > 90) showAway(simulateAway(secs), yardName); // your turtles kept living while you were out
  save(); renderPills();
  say(msg || `🏡 Back home in ${yardName}`, 2500);
  if (warmed) setTimeout(() => say(warmed, 3500), 2700);
}
// Visiting friends makes the turtle you brought slowly friendlier: the gain shrinks as it gets cuddlier (1 - f),
// so a grumpy turtle gains about one dot in ~15 min out, and a really long visit counts no more than 3 hours.
const BEFRIEND_RATE = 1 / 3600, BEFRIEND_MAX_SECS = 3 * 3600;
function befriend(b, secs) { // returns a message if the turtle got friendlier
  const t = turtles.find(o => own(o) && sameTurtle(o, b));
  if (!t || secs < 30) return null;
  const f0 = t.traits.friendly;
  t.traits = { ...t.traits, friendly: 1 - (1 - f0) * Math.exp(-BEFRIEND_RATE * Math.min(secs, BEFRIEND_MAX_SECS)) };
  if (dots(t.traits.friendly) > dots(f0)) return `😊 ${t.name} made friends on the visit and feels cuddlier!`;
  return t.traits.friendly - f0 > 0.005 ? `😊 ${t.name} enjoyed the visit and is a little friendlier` : null;
}
const visitBar = document.getElementById('visitbar');
function renderVisitBar() {
  const b = visitBar.querySelector('button');
  visitBar.classList.toggle('host', !visit && net.guests.size > 0);
  if (visit && !visit.pending) {
    visitBar.querySelector('span').textContent = `👀 ${friendName(visit.host)}'s yard: ${yardName}`;
    b.textContent = '🏠 Go home'; b.onclick = () => goHome();
  } else { visitBar.hidden = true; return; } // hosting: end visits from the friends list
  visitBar.hidden = false;
}

// ----- gifts: a turtle moves to a friend's yard (both games must say yes) -----
// Yards are kept packed while you're not in them (and the one you're in is rebuilt when you switch), so a turtle
// is tracked by its hatch time + name, not by object, and looked for in every yard.
let giftTurtle = null;
const sameTurtle = (a, b) => a.born === b.born && a.name === b.name;
function yardTurtles(j) { // { list, live, fits } for yard j; live = the yard on screen (your own, or the one you left to visit)
  if (j === yardIdx && !visit?.home) return { list: turtles.filter(own), live: true, fits: Math.min(MAX_TURTLES, YARDS[up.yard || 0].fits) };
  const y = j === yardIdx ? visit.home : yards[j];
  return { list: y.turtles, live: false, fits: Math.min(MAX_TURTLES, YARDS[y.up?.yard || 0].fits) };
}
const yardNameOf = j => (j === yardIdx ? (visit?.home ? visit.home.name : yardName) : yards[j].name);
function sendGift(to) {
  const t = giftTurtle; giftTurtle = null; friendsEl.hidden = true;
  if (!t || !turtles.includes(t)) return;
  if (turtles.length < 2) return say("You can't give away your only turtle", 3000);
  net.gift = { to, key: { born: t.born, name: t.name }, name: t.name, acc: { ...t.acc }, id: Math.random().toString(36).slice(2) };
  relay(to, { k: 'gift', id: net.gift.id, turtle: { ...packTurtle(t), closet: Object.values(t.acc) } }); // (closet: older games only let a turtle wear what it owns)
  say(`🎁 Waiting for ${friendName(to)} to say yes to ${t.name}…`, 4000);
}
function onGiftOffer(from, d) {
  if (!d.turtle || typeof d.turtle !== 'object') return;
  const p = cleanTurtle(d.turtle), mi = morphInfo(p);
  if (Array.isArray(d.turtle.closet)) p.closet = d.turtle.closet.filter(k => Object.hasOwn(ACCS, k)); // from an older game: its spares come along
  askNet(`🎁 ${friendName(from)} has a gift for you!`, `Would you like to adopt ${p.name}${mi.label ? `, ${mi.label.toLowerCase()}` : ''}? They'll come to live in your yard.`,
    'Adopt', 'No thanks', () => acceptGift(from, d.id, p), () => relay(from, { k: 'gift-no', id: d.id }));
}
function acceptGift(from, id, p) {
  // the yard you're in if it has room (when visiting, the one you left), otherwise the first yard that does
  const order = [yardIdx, ...yards.map((_, j) => j).filter(j => j !== yardIdx)];
  const j = order.find(i => { const r = yardTurtles(i); return r.list.length < r.fits; });
  if (j === undefined) { relay(from, { k: 'gift-no', id, full: true }); return say(`🏡 All your yards are full, so ${p.name} couldn't come. Make room and ask again`, 4000); }
  if (!relay(from, { k: 'gift-yes', id })) return say(`📶 Couldn't reach ${friendName(from)}. Try again?`, 3000);
  p.arrived = Date.now();
  emptyOldCloset(p);
  const r = yardTurtles(j);
  if (r.live) {
    const t = makeTurtle({ ...p, x: cam.x + rand(-30, 30), y: cam.y + rand(-30, 30), a: rand(-3, 3) });
    keepInYard(t); turtles.push(t); use(t); resetFeet(); use(sel);
    emit(t.x, t.y, 'sparkle', 20);
  } else {
    const y = j === yardIdx ? visit.home : yards[j], m = YARDS[y.up?.yard || 0].m;
    r.list.push({ ...p, x: base.w * m / 2 + rand(-40, 40), y: base.h * m / 2 + rand(-40, 40), a: rand(-3, 3) });
  }
  save(); renderPills();
  const where = yards.length > 1 || !r.live ? ` ${yardNameOf(j)}` : ' your yard';
  snd.play('fanfare'); say(`🎁 ${p.name} joined${where}${visit && j === yardIdx ? ' (waiting for you at home)' : ''}! Thank you, ${friendName(from)}!`, 4500);
}
function onGiftReply(from, d) {
  const g = net.gift;
  if (!g || g.to !== from || g.id !== d.id) return;
  net.gift = null;
  if (d.k === 'gift-no') return say(d.full ? `🏡 ${friendName(from)}'s yard is full` : `${friendName(from)} said no thanks`, 3000);
  // what it wore when you offered it went along; if you took some off while waiting, it comes out of the closet (or off whoever has it now)
  const all = () => yards.flatMap((_, j) => yardTurtles(j).list), gone = all().find(x => sameTurtle(x, g.key));
  for (const [slot, k] of Object.entries(g.acc)) {
    if (gone?.acc?.[slot] === k) delete gone.acc[slot];
    else if (!fromCloset(k)) { const o = all().find(x => x.acc?.[slot] === k); if (o) delete o.acc[slot]; }
  }
  // find the turtle in whichever yard it's in now (you may have switched or moved it while waiting)
  for (let j = 0; j < yards.length; j++) {
    const r = yardTurtles(j), t = r.list.find(x => sameTurtle(x, g.key));
    if (!t) continue;
    if (r.list.length < 2) break; // never empty a yard (they keep a copy, rather than leave it bare)
    undress(t); // anything put on since the offer stays here
    if (r.live) {
      emit(t.x, t.y, 'sparkle', 16);
      turtles = turtles.filter(x => x !== t);
      if (sel === t) sel = turtles[0];
      use(sel);
    } else r.list.splice(r.list.indexOf(t), 1);
    save(); renderPills();
    break;
  }
  snd.play('job'); say(`🎁 ${g.name} went to live with ${friendName(from)}! 💚`, 4000);
}

// ----- care packages: one a day to each friend, waiting in the relay's mailbox if they're away -----
// The receiver's game picks what's inside when it's opened: stars, and about half the time a find (commons
// likeliest, finds you don't have yet favoured). Opening one sends the sender a thank-you worth a few stars.
const THANK_STARS = 5;
const sentToday = f => f.sent === new Date().toDateString();
function pkgSizeLine() { // "Your game is worth ⭐ 3,240, so you send big boxes. At ⭐ 6,000: huge boxes!"
  const worth = gameWorth(), i = pkgTierFor(worth), next = PKG[i + 1];
  return `Your game is worth ⭐ ${worth.toLocaleString()}, so you send ${PKG[i].tag ? PKG[i].tag.trim().toLowerCase() + 'es' : 'small boxes'}.`
    + (next ? ` At ⭐ ${next.min.toLocaleString()}: ${next.tag.trim().toLowerCase()}es!` : ' The best there is!');
}
function sendPackage(id) {
  const f = friendOf(id);
  if (!f || sentToday(f) || !net.up || net.sending) return;
  net.sending = id; netSend({ t: 'package', to: id, tier: myPkgTier() }); job('package'); renderFriends();
}
function onMail(items) {
  if (!Array.isArray(items) || loadingBackup) return; // (it comes again next time we connect)
  let got = 0; const acks = [], starsFrom = [];
  for (const it of items) {
    if (!Number.isInteger(it?.mid) || typeof it.from !== 'string') continue;
    acks.push(it.mid);
    if (loot.mailSeen.includes(it.mid)) continue; // delivered twice (an ack got lost)
    loot.mailSeen = [...loot.mailSeen, it.mid].slice(-100);
    if (it.kind === 'package') { loot.parcels.push({ from: it.from, name: friendName(it.from), mid: it.mid, tier: clamp(it.tier | 0, 0, PKG.length - 1) }); got++; }
    else if (it.kind === 'friendreq') { if (!friendOf(it.from) && !friendReqs.includes(it.from)) { friendReqs.push(it.from); saveReqs(); } askFriendReqs(); }
    else if (it.kind === 'stars' && it.n > 0) { // gifts from one friend share a box until it's opened
      const box = loot.parcels.find(p => p.stars && p.from === it.from);
      if (box) box.stars += it.n; else loot.parcels.push({ from: it.from, name: friendName(it.from), mid: it.mid, stars: it.n });
      starsFrom.push(friendName(it.from));
    }
    else if (it.kind === 'starsback' && it.n > 0) { stars += it.n; say(`📬 ${friendName(it.from)} didn't pick up your gift. ⭐ ${it.n.toLocaleString()} came back`, 4000); }
    else if (it.kind === 'thanks') { stars += THANK_STARS; say(`💌 ${friendName(it.from)} opened your care package! +${THANK_STARS} ⭐`, 3500); snd.play('star'); }
  }
  if (got) { snd.play('gift'); say(got > 1 ? `📦 ${got} care packages arrived! Find them in your yard` : `📦 A care package from ${loot.parcels[loot.parcels.length - 1].name} arrived! Find it in your yard`, 4000); }
  if (starsFrom.length) { if (!got) snd.play('gift'); say(`⭐ ${new Set(starsFrom).size > 1 ? 'Friends' : starsFrom[0]} sent you stars! Find the box in your yard`, 4000); }
  save();
  for (const mid of acks) netSend({ t: 'ack', mid }); // only once it's safely saved
}
// ----- star gifts: as many of your own stars as you like, by mail -----
// The stars leave your pocket right away and wait in loot.starsOut (part of the save) until the relay says it has them.
// Anything unanswered is sent again on the next connection; the gift id stops it counting twice. A refused gift is refunded.
const MAX_STAR_GIFT = 999999999; // the relay's limit
const STAR_BOX = { tag: 'Stars ', size: 1.15, glow: 1 };
const starsMsg = g => netSend({ t: 'stars', to: g.to, n: g.n, gid: g.gid });
const flushStars = () => loot.starsOut.forEach(starsMsg);
function giftStars(id) {
  const f = friendOf(id); if (!f) return;
  const max = Math.min(Math.floor(stars), MAX_STAR_GIFT);
  if (max < 1) return say("⭐ You don't have any stars to send yet", 2500);
  askAmount(`Send ⭐ to ${f.name}`, max, n =>
    askConfirm(`Send ⭐ ${n.toLocaleString()} to ${f.name}?`, `You'll have ⭐ ${(stars - n).toLocaleString()} left. It goes by mail, so they don't need to be online.`, 'Send', () => {
      if (stars < n || !friendOf(id)) return;
      const g = { gid: (Math.random().toString(36).slice(2) + Date.now().toString(36) + '00000000').slice(0, 24), to: id, n };
      stars -= n; loot.starsOut.push(g); save();
      if (!starsMsg(g)) say(`⭐ Your gift goes out as soon as you're back online`, 3000);
      renderFriends();
    }));
}
function placeParcel(pc) { // somewhere open near the middle of the yard you're in
  for (let i = 0; i < 20; i++) {
    const p = { x: YW / 2 + rand(-YW * 0.3, YW * 0.3), y: YH / 2 + rand(-YH * 0.3, YH * 0.3) };
    if (i < 19 && (inPond(p) || dist(p, bowl) < bowl.r + 30 || objs.some(o => o.kind !== 'deco' && dist(o, p) < hitR(o) + 20))) continue;
    keepInYard(p); pc.x = p.x; pc.y = p.y; return;
  }
}
// How big a package is depends on what the sender's whole game is worth when they send it (see gameWorth):
// richer friends send bigger boxes.
// stars = usual range (15% of the time 1.5x the top, 5% of the time 2.5x); find = chance of a find; rar = Common/Uncommon/Rare %
const PKG = [
  { min: 0, name: 'Care package', tag: '', size: 1, glow: 0, stars: [10, 20], find: 0.5, rar: [70, 25, 5] },
  { min: 1500, name: 'Big care package', tag: 'Big box ', size: 1.15, glow: 0, stars: [20, 35], find: 0.65, rar: [60, 30, 10] },
  { min: 6000, name: 'Huge care package', tag: 'Huge box ', size: 1.3, glow: 1, stars: [35, 60], find: 0.8, rar: [45, 40, 15] },
  { min: 20000, name: 'Treasure chest care package', tag: 'Treasure box ', size: 1.5, glow: 1.4, stars: [60, 100], find: 1, rar: [30, 45, 25] },
];
// What your whole game is worth in stars: stars in hand, plus the shop price of everything you've bought or earned
// in every yard (yards, upgrades, things placed, turtles), the closet, toys and brushes, and your collection.
const FIND_WORTH = { 1: 15, 2: 40, 3: 120 }, REWARD_WORTH = 300, MORPH_WORTH = [0, 30, 100, 300, 800];
const costsUpTo = (list, lv) => list.slice(1, (lv || 0) + 1).reduce((a, x) => a + (x?.cost || 0), 0); // levels 1..lv
function yardWorth(y) {
  const u = y.up || {};
  let w = costsUpTo(YARDS, u.yard) + costsUpTo(BOWLS, u.bowl) + costsUpTo(FEEDERS, u.feeder);
  w += [0, 70, 210, 660][u.garden || 0] + [0, 90, 250, 570, 1170][u.crab || 0];
  for (const k in SIZES) w += costsUpTo(SIZES[k], u.size?.[k]);
  for (const [k, key] of [['birdfeeder', 'birds'], ['lily', 'lily'], ['bughotel', 'bugs']]) w += WILD[k].costs.slice(0, u[key] || 0).reduce((a, c) => a + c, 0);
  const seen = {};
  for (const o of y.objs || []) {
    if (o.kind === 'deco') { const d = DECOS[o.type]; if (!d) continue; const n = seen[o.type] = (seen[o.type] || 0) + 1; w += d.reward ? REWARD_WORTH : d.cost + (d.step || 0) * (n - 1); }
    else w += (STRUCTS[o.kind] || ROCKS[o.kind] || (o.kind === 'lamp' ? AUTO.lamp : null))?.cost || 0; // feeder, garden and wildlife: counted with their upgrades
  }
  (y.turtles || []).forEach((t, i) => { w += (i ? Math.round(25 * i ** 1.6 / 5) * 5 : 0) + MORPH_WORTH[morphInfo(t).rarity] + accWorth(t); });
  return w;
}
function gameWorth() {
  let w = stars + closetWorth() + YARD_COSTS.slice(0, yards.length - 1).reduce((a, c) => a + c, 0);
  yards.forEach((y, j) => { w += yardWorth(j === yardIdx ? (visit?.home || packYard()) : y); });
  w += up.toys.reduce((a, k) => a + (TOYS[k]?.cost || 0), 0) + up.brushes.reduce((a, k) => a + (GROUND[k]?.cost || 0), 0) + up.vet * VET_COST;
  for (const [id, n] of Object.entries(loot.found)) if (ITEMS[id]) w += FIND_WORTH[ITEMS[id].rar] * n;
  return Math.round(w);
}
const pkgTierFor = worth => PKG.reduce((t, P, i) => (worth >= P.min ? i : t), 0);
const myPkgTier = () => pkgTierFor(gameWorth());
function rollPackage(tier = 0) {
  const P = PKG[clamp(tier | 0, 0, PKG.length - 1)], [lo, hi] = P.stars, r = Math.random();
  const got = r < 0.05 ? Math.round(hi * 2.5) : r < 0.2 ? Math.round(hi * 1.5) : Math.round(rand(lo, hi));
  if (Math.random() >= P.find) return { got, it: null };
  const q = Math.random() * 100, rar = q < P.rar[2] ? 3 : q < P.rar[2] + P.rar[1] ? 2 : 1;
  const pool = Object.values(ITEMS).filter(i => i.rar === rar), w = i => (loot.found[i.id] ? 1 : 3);
  let x = Math.random() * pool.reduce((a, i) => a + w(i), 0);
  return { got, it: pool.find(i => (x -= w(i)) <= 0) || pool[0] };
}
function openParcel(pc) {
  loot.parcels = loot.parcels.filter(x => x !== pc);
  if (pc.stars) { // a star gift: exactly what was sent (no Star Shower doubling, or friends could pass stars back and forth to make more)
    stars += pc.stars; emit(pc.x, pc.y, 'sparkle', 18); buzz([20, 40, 20]); snd.play('gift');
    showFind('⭐', `A gift from ${pc.name}!`, `+${pc.stars.toLocaleString()} ⭐`, 'You can send stars to friends too: tap ⭐ next to their name in 👫 Friends.');
    return save();
  }
  const { got, it } = rollPackage(pc.tier), P = PKG[pc.tier || 0];
  earn(got, pc.x, pc.y - 30); emit(pc.x, pc.y, 'sparkle', 18); buzz([20, 40, 20]); snd.play('gift');
  let line = `+${got} ⭐`;
  if (it) { const isNew = addFind(it.id); line += ` and ${it.icon} ${it.name} · ${RARITY[it.rar]}${isNew ? ' (new!)' : ''}`; }
  showFind('📦', `${P.name} from ${pc.name}!`, line, it ? it.fact : 'Send one back from 👫 Friends: you can send each friend one care package a day.');
  sendThanks(pc.from);
  save();
}
let thanksQ = [];
try { thanksQ = JSON.parse(localStorage.getItem('turtle-thanks')) || []; } catch { }
function sendThanks(id) { if (!thanksQ.includes(id)) thanksQ.push(id); flushThanks(); }
function flushThanks() { // sent when you're online; kept until then
  if (net.up) { for (const id of thanksQ) netSend({ t: 'thanks', to: id }); thanksQ = []; }
  localStorage.setItem('turtle-thanks', JSON.stringify(thanksQ));
}

// ----- invite links: https://madgetr.github.io/turtles/?invite=<token> (or turtleyard://invite/<token> in the app) -----
// The token comes from the relay (7 days, one live link each). Whoever opens it adds you; you get a friend request to approve.
// friend requests wait on this device until answered (the mail itself is already picked up)
let friendReqs = [], askingReq = null;
try { friendReqs = JSON.parse(localStorage.getItem('turtle-friend-reqs')) || []; } catch { }
const saveReqs = () => localStorage.setItem('turtle-friend-reqs', JSON.stringify(friendReqs));
function askFriendReqs() {
  friendReqs = friendReqs.filter(id => !friendOf(id));
  const from = friendReqs[0];
  if (!from || askingReq) return;
  askingReq = from;
  const done = () => { friendReqs = friendReqs.filter(x => x !== from); saveReqs(); askingReq = null; askFriendReqs(); };
  askNet('👫 Someone used your invite link!', 'Only add them if you know who it is. Friends can visit (you always say yes first) and send care packages.',
    'Add friend', 'No thanks', () => askName('Who is this friend? 👫', 'Friend', n => { addFriend(from, n); snd.play('job'); say(`👫 ${n} is now your friend!`, 3000); done(); }, 16), done);
}
setTimeout(askFriendReqs, 1500); // any left from last time
function takeInvite(url) { // remember an invite from a link; it's used as soon as we're online
  const m = String(url || '').match(/(?:[?&]invite=|invite\/)([A-Za-z0-9_-]{8,40})/);
  if (!m) return false;
  localStorage.setItem(INVITE_KEY, m[1]);
  if (net.up) redeemInvite(); else netStart();
  return true;
}
function redeemInvite() { const t = localStorage.getItem(INVITE_KEY); if (t && net.up) netSend({ t: 'redeem', token: t }); }
async function shareInvite(token) {
  const url = `${INVITE_BASE}?invite=${token}`, text = "Be my friend in Turtle Yard! 🐢 Tap to add me (works for 7 days):";
  try {
    if (isNativeApp) { await window.Capacitor.Plugins.Share.share({ title: 'Turtle Yard invite', text, url, dialogTitle: 'Send your invite link' }); return; }
    if (navigator.share) { await navigator.share({ title: 'Turtle Yard invite', text, url }); return; }
  } catch (e) { if (/cancel|abort/i.test(e?.message || e?.name || '')) return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); say('🔗 Invite link copied! Paste it in a message to your friend', 3500); }
  catch { askConfirm('Your invite link', url, 'OK', () => { }); }
}
{ // opened from an invite link?
  const q = new URLSearchParams(location.search), inv = q.get('invite');
  if (inv) {
    history.replaceState(null, '', location.pathname + (q.get('relay') ? `?relay=${encodeURIComponent(q.get('relay'))}` : ''));
    if (/Android/i.test(navigator.userAgent) && !isNativeApp && !q.has('web')) { // offer the app first: a web game is a separate player
      const back = `${location.origin}${location.pathname}?web=1&invite=${inv}`;
      askNet('🐢 Open in the Turtle Yard app?', 'If you play in the app, open the invite there so the friend joins your real game.', 'Open the app', 'Use this page',
        () => { location.href = `intent://invite/${inv}#Intent;scheme=turtleyard;package=com.madgetr.petturtle;S.browser_fallback_url=${encodeURIComponent(back)};end`; },
        () => takeInvite(`?invite=${inv}`));
    } else takeInvite(`?invite=${inv}`);
  }
  if (isNativeApp && window.Capacitor.Plugins.App) { // the app opened (or was brought back) by a turtleyard:// link
    const A = window.Capacitor.Plugins.App;
    A.addListener('appUrlOpen', e => takeInvite(e.url));
    A.getLaunchUrl?.().then(r => r?.url && takeInvite(r.url)).catch(() => { });
  }
}

// ----- the friends sheet -----
function openFriends(gift = null) {
  if (!RELAY_URL) return say("👫 Friends aren't switched on in this version yet", 3000);
  if (visit) return;
  giftTurtle = gift;
  friendsEl.hidden = false;
  netStart(); renderFriends();
}
function renderFriends() {
  if (friendsEl.hidden) return;
  if (net.code && Date.now() > net.codeExp) net.code = null;
  friendsEl.querySelector('.sub').textContent = !net.up ? '📶 Connecting to the turtle post office…'
    : giftTurtle ? `🎁 Pick a friend to give ${giftTurtle.name} to. They need to be online.${Object.keys(giftTurtle.acc).length ? ' It keeps what it\'s wearing: take that off first if you want it back.' : ''}` : `Visit yards, give turtles, mail ⭐ stars, and send each friend a 📦 care package every day. ${pkgSizeLine()}`;
  friendsEl.querySelectorAll('.grp').forEach(g => { g.hidden = !!giftTurtle; });
  const codeEl = friendsEl.querySelector('.code'), openB = friendsEl.querySelector('.open');
  codeEl.hidden = !net.code;
  if (net.code) codeEl.textContent = net.code.replace(/^(\d{3})/, '$1 ');
  openB.textContent = net.code ? `✖ Stop (the code works ${Math.ceil((net.codeExp - Date.now()) / 60e3)} more min)` : '🔑 Get a visit code';
  openB.classList.toggle('go', !net.code);
  openB.disabled = !net.up; friendsEl.querySelector('.share').disabled = !net.up;
  friendsEl.querySelector('.knock').disabled = !net.up || !!net.knocking;
  friendsEl.querySelector('.auto').textContent = autoAccept() ? '🚪 Friends walk right in: On' : '🔔 Friends knock first (auto-accept off)';
  const list = [...friends].sort((a, b) => net.online.has(b.id) - net.online.has(a.id));
  friendsEl.querySelector('.list').innerHTML = list.length ? list.map(f => {
    const on = net.online.has(f.id), here = net.guests.has(f.id);
    const sent = sentToday(f), out = loot.starsOut.reduce((a, g) => a + (g.to === f.id ? g.n : 0), 0);
    const act = giftTurtle ? `<button class="act go give" ${on ? '' : 'disabled'}>🎁 Give</button>`
      : `<button class="act gst" ${stars >= 1 && net.up ? '' : 'disabled'} aria-label="Send stars">⭐ Stars</button><button class="act pkg ${sent ? 'done' : 'go'}" ${!sent && net.up && !net.sending ? '' : 'disabled'} aria-label="Send a care package">${sent ? '📦 ✓' : '📦 Send'}</button>${here ? '<button class="act end">👋 End visit</button>' : `<button class="act go visit" ${on && net.up && !net.knocking ? '' : 'disabled'}>👀 Visit</button>`}`;
    return `<div class="fr ${giftTurtle ? '' : 'wide'}" data-id="${esc(f.id)}"><i class="dot ${on ? 'on' : ''}"></i><button class="nm">${esc(f.name)}<small>${here ? 'Visiting you now' : on ? 'Online now' : 'Not online'}${sent ? ' · 📦 sent today' : ''}${out ? ` · sending ⭐ ${out.toLocaleString()}…` : ''}</small></button>${act}<button class="x" aria-label="Remove">✕</button></div>`;
  }).join('') : '<div class="empty">No friends yet. Swap visit codes to add one!</div>';
}
setInterval(renderFriends, 15e3); // code countdown
const renderFriendPill = () => { friendsBtn.textContent = net.online.size ? `👫 ${net.online.size}` : '👫'; friendsBtn.classList.toggle('ready', net.online.size > 0); };
friendsBtn.onclick = () => openFriends();
friendsEl.querySelector('.auto').onclick = () => { localStorage.setItem(AUTO_KEY, autoAccept() ? '0' : '1'); renderFriends(); };
friendsEl.querySelector('.share').onclick = () => { if (!netSend({ t: 'invite' })) say('📶 Not connected yet. Try again in a moment', 2500); };
friendsEl.querySelector('.open').onclick = () => {
  if (net.code) { netSend({ t: 'close' }); net.code = null; renderFriends(); }
  else netSend({ t: 'open' });
};
friendsEl.querySelector('.in').addEventListener('input', e => { if (!/invite/.test(e.target.value)) e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); }); // digits, or a pasted invite link
friendsEl.querySelector('.in').addEventListener('keydown', e => { if (e.key === 'Enter') friendsEl.querySelector('.knock').click(); });
friendsEl.querySelector('.knock').onclick = () => {
  const inp = friendsEl.querySelector('.in');
  if (/invite/.test(inp.value)) { const ok = takeInvite(inp.value); inp.value = ''; if (!ok) say("🔗 That link didn't look right", 2500); return; }
  const code = inp.value.replace(/\D/g, '');
  if (code.length !== 6) return say('🔑 Visit codes have 6 numbers', 2500);
  if (code === net.code) return say("🔑 That's your own code! Give it to a friend", 3000);
  inp.value = ''; knock({ code });
};
friendsEl.querySelector('.list').addEventListener('click', e => {
  const row = e.target.closest('.fr'); if (!row) return;
  const f = friendOf(row.dataset.id); if (!f) return;
  if (e.target.closest('.visit')) return knock({ id: f.id });
  if (e.target.closest('.end')) { netSend({ t: 'leave', to: f.id }); net.guests.delete(f.id); dropGuestTurtle(f.id); renderFriends(); return; }
  if (e.target.closest('.give')) return sendGift(f.id);
  if (e.target.closest('.gst')) return giftStars(f.id);
  if (e.target.closest('.pkg')) return sendPackage(f.id);
  if (e.target.closest('.nm')) return askName('Rename your friend', f.name, n => { f.name = n; saveFriends(); renderVisitBar(); }, 16);
  if (e.target.closest('.x')) return askConfirm(`Remove ${f.name}?`, 'You can add them again any time with a visit code.', 'Remove', () => {
    if (net.guests.has(f.id)) { netSend({ t: 'leave', to: f.id }); net.guests.delete(f.id); renderVisitBar(); }
    friends = friends.filter(x => x !== f); saveFriends();
  });
});
friendsEl.querySelector('.close').onclick = () => { friendsEl.hidden = true; giftTurtle = null; };
friendsEl.addEventListener('click', e => { if (e.target === friendsEl) { friendsEl.hidden = true; giftTurtle = null; } });
document.getElementById('m-gift').onclick = () => { menu.hidden = true; if (turtles.length > 1) openFriends(sel); };
if (!RELAY_URL) friendsBtn.hidden = true;
netStart(); // only connects if you already have friends (so they can see you're online)

// ---------- challenges: race, tug of war, sumo and soccer against a wild rival, your own turtles, or a friend's turtle ----------
// A turtle's skill comes from its traits, size and weight; its form (sleepiness, health, hunger, thirst, mood) scales that.
// The match is simulated from a shared seed, so both games in a friend match see the same result and each updates only its own turtle.
const GAMES = {
  race: { icon: '🏁', name: 'Race', edge: 'speed', tire: 22, hurt: 3, dirt: 0 },
  tug: { icon: '🪢', name: 'Tug of war', edge: 'size and grit', tire: 26, hurt: 6, dirt: 8 },
  sumo: { icon: '🤼', name: 'Sumo', edge: 'size and weight', tire: 24, hurt: 8, dirt: 6 },
  soccer: { icon: '⚽', name: 'Soccer', edge: 'speed and playfulness', tire: 28, hurt: 4, dirt: 10 },
};
const PRIZE = { wild: 15, own: 8, friend: 30 }, TICK = 15; // stars for a win (scaled by how strong the other turtle was); sim steps per second
const n01 = (v, d = 0.5) => clamp(Number.isFinite(+v) ? +v : d, 0, 1);
const stOf = (p, k, d) => clamp(Number.isFinite(+p.st?.[k]) ? +p.st[k] : d, 0, 100);
function skillOf(p, g) { // 0.4..1
  const tr = p.traits || {}, sp = n01(tr.speed), pl = n01(tr.playful), grit = 1 - n01(tr.friendly), size = n01(p.growth, 0), heft = n01(p.chub, 0);
  const mix = { race: 0.55 * sp + 0.15 * pl + 0.15 * (1 - heft) + 0.15 * size, tug: 0.5 * size + 0.25 * heft + 0.15 * grit + 0.1 * pl,
    sumo: 0.4 * size + 0.35 * heft + 0.25 * grit, soccer: 0.35 * sp + 0.35 * pl + 0.2 * n01(tr.curious) + 0.1 * size }[g];
  return 0.4 + 0.6 * mix;
}
function formOf(p) { // ~0.2..1.05: how fit they are right now
  let f = lerp(0.45, 1, clamp(stOf(p, 'energy', 85) / 70, 0, 1)) * lerp(0.5, 1, stOf(p, 'health', 100) / 100) * lerp(0.85, 1.05, stOf(p, 'happy', 70) / 100);
  if (stOf(p, 'hunger', 80) < 30) f *= 0.85;
  if (stOf(p, 'thirst', 80) < 30) f *= 0.85;
  if (stOf(p, 'warm', 90) < MOOD.cold) f *= 0.9;
  return f;
}
const powerOf = (p, g) => skillOf(p, g) * formOf(p);
const ratingOf = (p, g) => Math.round(powerOf(p, g) * 100);
const formTags = p => [[stOf(p, 'energy', 85) < 40, '💤 sleepy'], [stOf(p, 'health', 100) < 60, '🤒 unwell'], [stOf(p, 'hunger', 80) < 30, '🥬 hungry'],
  [stOf(p, 'thirst', 80) < 30, '💧 thirsty'], [stOf(p, 'happy', 70) < 30, '😢 sad']].filter(x => x[0]).map(x => x[1]);
const NAP_BELOW = 30; // a few matches wear a turtle out: it has to sleep before playing again
const cantPlay = p => (stOf(p, 'health', 100) < SICK ? '🤒 too sick' : stOf(p, 'energy', 85) < NAP_BELOW ? '💤 needs a nap' : '');
const snap = t => JSON.parse(JSON.stringify(cleanTurtle(packTurtle(t)))); // a frozen copy: what both games simulate with

function simMatch(g, pa, pb, seed) { // -> { f: frames, win: 0 | 1 }
  const r = seeded(seed), ea = pa * (0.7 + 0.6 * r()), eb = pb * (0.7 + 0.6 * r()), u = () => 0.3 + 1.4 * r(), f = []; // ea/eb: power x the day's luck
  if (g === 'race') {
    let a = 0, b = 0; f.push([0, 0]);
    while (a < 1 && b < 1 && f.length < 300) { a += 0.02 * ea * u(); b += 0.02 * eb * u(); f.push([Math.min(a, 1), Math.min(b, 1)]); }
    return { f, win: a === b ? +(eb > ea) : +(b > a) };
  }
  if (g === 'soccer') { // rounds: one side attacks and maybe scores; first to 3, golden goal after 6 rounds
    const share = ea * ea / (ea * ea + eb * eb), sc = [0, 0];
    while (Math.max(...sc) < 3 && (f.length < 6 || sc[0] === sc[1])) {
      const att = +(r() >= share), goal = f.length >= 6 || r() > 0.3, y = 110 + 80 * r();
      if (goal) sc[att]++;
      f.push({ att, goal, y, sc: [...sc] });
    }
    return { f, win: +(sc[1] > sc[0]) };
  }
  let x = 0; f.push(0); // tug & sumo: a push-o-meter, -1..1 (positive = the first turtle is winning)
  while (Math.abs(x) < 1 && f.length < 7 * TICK) { x += 0.1 * (ea * u() - eb * u()); f.push(clamp(x, -1, 1)); }
  return { f, win: x === 0 ? +(eb > ea) : +(x < 0) };
}
function applyResult(s, g, won) { // the turtle's own stats after the match; returns what the loser lost
  const G = GAMES[g], add = (k, d) => { s[k] = clamp((s[k] ?? 80) + d, 0, 100); };
  add('energy', -G.tire - (won ? 0 : 5)); add('hunger', -8); add('thirst', -10); add('social', 10); add('happy', won ? 15 : -12);
  if (won) return '';
  const h = s.health; s.health = Math.max(Math.min(h, 30), h - G.hurt); add('clean', -G.dirt); // a match never makes anyone dangerously sick
  return `−12 💚 · −${Math.round(h - s.health)} ❤️${G.dirt ? ` · −${G.dirt} 🧼` : ''} · worn out`;
}
function findMine(key) { // { t, live } for your turtle, wherever it is now
  for (let j = 0; j < yards.length; j++) { const r = yardTurtles(j), t = r.list.find(x => sameTurtle(x, key)); if (t) return { t, live: r.live }; }
  return null;
}
const rival = me => ({ name: randomName(), growth: clamp(n01(me.growth, 0) + rand(-0.25, 0.25), 0.05, 1), chub: rand(0, 0.5), traits: randomTraits(), tint: randomTint(), morph: {},
  st: { energy: rand(45, 95), health: rand(70, 100), hunger: rand(40, 100), thirst: rand(40, 100), happy: rand(40, 100) } });

// ----- the sheet -----
const chEl = document.getElementById('challenge'), chSetup = chEl.querySelector('.setup'), chArena = chEl.querySelector('.arena');
const acv = chArena.querySelector('canvas'), actx = acv.getContext('2d'), chCap = chArena.querySelector('.cap');
const ch = { g: 'race', me: null, m: null, out: null, inc: null }; // me = your turtle; m = match on screen; out = sent to a friend; inc = a friend's challenge you're answering
const myTurtles = () => turtles.filter(own);
function openChallenge(t = sel) {
  if (visit) return say('🏆 Challenges wait until you are home', 2500);
  ch.me = own(t) && !cantPlay(t) ? t : myTurtles().find(x => !cantPlay(x)) || (own(t) ? t : myTurtles()[0]); // start on a turtle that can still play today
  chEl.hidden = false; netStart(); renderChallenge();
}
const turtleBtn = (t, g, on, act) => {
  const no = cantPlay(t), tags = formTags(t);
  return `<button class="tt ${on ? 'on' : ''}" data-act="${act}" data-i="${turtles.indexOf(t)}" ${no ? 'disabled' : ''}>${turtleThumb(t, 36)}<span><b>${esc(t.name)}</b><small>💪 ${ratingOf(t, g)}${no ? ` · ${no}` : tags.length ? ` · ${tags.join(' ')}` : ''}</small></span></button>`;
};
function renderChallenge() {
  if (chEl.hidden || ch.m) return;
  chSetup.hidden = false; chArena.hidden = true;
  const h2 = chEl.querySelector('h2'), sub = chEl.querySelector('.sub');
  if (ch.inc) { // a friend challenged you: pick who plays
    const { from, g, p } = ch.inc, G = GAMES[g];
    h2.textContent = `${G.icon} ${friendName(from)} wants a ${G.name.toLowerCase()}!`;
    sub.textContent = `Their ${p.name} (💪 ${ratingOf(p, g)}) is ready. Pick your turtle: ${G.name.toLowerCase()} is all about ${G.edge}.`;
    chSetup.innerHTML = `<div class="foe">${turtleThumb(p, 56)}<span><b>${esc(p.name)}</b><small>${esc(friendName(from))}'s turtle · 💪 ${ratingOf(p, g)}</small></span></div><b>Your turtle</b><div class="tts">${myTurtles().map(t => turtleBtn(t, g, false, 'accept')).join('')}</div><button class="act decline">No thanks</button>`;
    return;
  }
  const g = ch.g, G = GAMES[g], me = ch.me && turtles.includes(ch.me) ? ch.me : (ch.me = myTurtles()[0]);
  h2.textContent = '🏆 Challenges';
  sub.textContent = `${G.name} is all about ${G.edge}. Every match tires a turtle out, and after a few it needs a nap. Sleepy, hungry or unwell turtles do worse, and losers come home worn out.`;
  if (ch.out) { chSetup.innerHTML = `<div class="wait">📨 Waiting for ${esc(friendName(ch.out.to))} to pick a turtle…</div><button class="act cancel">Cancel challenge</button>`; return; }
  const ready = !cantPlay(me), others = myTurtles().filter(t => t !== me);
  const opp = (act, id, label, small, prize, ok = true) => `<div class="opp"><span>${label}<small>${small}</small></span><button class="act go" data-act="${act}" data-id="${esc(id)}" ${ok && ready ? '' : 'disabled'}>${prize}</button></div>`;
  chSetup.innerHTML = `<div class="games">${Object.entries(GAMES).map(([k, x]) => `<button data-act="game" data-g="${k}" class="${k === g ? 'on' : ''}">${x.icon}<small>${x.name}</small></button>`).join('')}</div>`
    + `<b>Your turtle</b><div class="tts">${myTurtles().map(t => turtleBtn(t, g, t === me, 'me')).join('')}</div><b>Take on</b>`
    + opp('wild', '', '🌿 A wild rival', 'A turtle about your size', `⭐ ~${PRIZE.wild}`)
    + others.map(t => { const no = cantPlay(t); return opp('own', turtles.indexOf(t), `${turtleThumb(t, 32)}${esc(t.name)}`, no || `Practice · 💪 ${ratingOf(t, g)}`, `⭐ ~${PRIZE.own}`, !no); }).join('')
    + (RELAY_URL ? friends.map(f => { const on = net.online.has(f.id); return opp('friend', f.id, `👫 ${esc(f.name)}`, on ? 'Online: they pick a turtle' : 'Not online', `📨 ⭐ ~${PRIZE.friend}`, on && net.up); }).join('') : '');
}
chSetup.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  const act = b.dataset.act, t = turtles[+b.dataset.i];
  if (b.classList.contains('decline')) { snub(ch.inc.from); relay(ch.inc.from, { k: 'ch-no', id: ch.inc.id }); ch.inc = null; chEl.hidden = true; return; }
  if (b.classList.contains('cancel')) { relay(ch.out.to, { k: 'ch-off', id: ch.out.id }); ch.out = null; return renderChallenge(); }
  if (act === 'game') { ch.g = b.dataset.g; return renderChallenge(); }
  if (act === 'me') { ch.me = t; return renderChallenge(); }
  if (act === 'accept') return t && acceptChallenge(t);
  const me = ch.me;
  if (act === 'wild') return playMatch({ g: ch.g, kind: 'wild', sides: [snap(me), rival(me)], mine: [true, false], seed: Math.random() });
  if (act === 'own') { const o = turtles[+b.dataset.id]; return o && playMatch({ g: ch.g, kind: 'own', sides: [snap(me), snap(o)], mine: [true, true], seed: Math.random() }); }
  if (act === 'friend') sendChallenge(b.dataset.id);
});
chEl.querySelector('.close').onclick = () => closeChallenge();
chEl.addEventListener('click', e => { if (e.target === chEl) closeChallenge(); });
function closeChallenge() {
  if (ch.inc) { snub(ch.inc.from); relay(ch.inc.from, { k: 'ch-no', id: ch.inc.id }); ch.inc = null; }
  chEl.hidden = true;
  if (ch.m) { finishMatch(ch.m); ch.m = null; } // closing early still counts: the result is applied, just not shown
}
chArena.querySelector('.again').onclick = () => { ch.m = null; renderChallenge(); };
document.getElementById('m-challenge').onclick = () => { menu.hidden = true; openChallenge(sel); };
document.getElementById('challenge-btn').onclick = () => openChallenge(isPicked() ? sel : myTurtles()[0]);

// ----- friend challenges: offer -> they pick a turtle and roll the seed -> both games play the same match -----
function sendChallenge(to) {
  const me = ch.me; if (!me) return;
  const wait = coolLeft(to);
  if (wait) return say(`⏳ ${friendName(to)} just said no. Try again in ${Math.ceil(wait / 60e3)} min`, 3000);
  const id = Math.random().toString(36).slice(2), p = snap(me);
  if (!relay(to, { k: 'ch', id, g: ch.g, turtle: p })) return say('📶 Not connected yet. Try again in a moment', 2500);
  ch.out = { to, id, g: ch.g, p };
  setTimeout(() => { if (ch.out?.id === id) { ch.out = null; renderChallenge(); say(`${friendName(to)} didn't answer the challenge`, 3000); } }, 120e3);
  renderChallenge();
}
function onChallengeMsg(from, d) {
  if (d.k === 'ch') {
    if (!GAMES[d.g] || !d.turtle || typeof d.turtle !== 'object' || typeof d.id !== 'string') return;
    if (snubbing(from)) return relay(from, { k: 'ch-no', id: d.id });
    if (visit || ch.m || ch.inc || ch.out || wild.open) return relay(from, { k: 'ch-no', id: d.id, busy: true });
    const p = cleanTurtle(d.turtle), G = GAMES[d.g];
    askNet(`${G.icon} ${friendName(from)} challenges you!`, `${p.name} wants a ${G.name.toLowerCase()} against one of your turtles. The winner gets ⭐ stars!`, 'Pick a turtle', 'No thanks',
      () => { ch.inc = { from, id: d.id, g: d.g, p }; openChallenge(); }, () => { snub(from); relay(from, { k: 'ch-no', id: d.id }); });
  } else if (d.k === 'ch-off') {
    if (ch.inc?.id === d.id) { ch.inc = null; chEl.hidden = true; say(`${friendName(from)} called off the challenge`, 2500); }
  } else if (ch.out?.to === from && ch.out.id === d.id) {
    const o = ch.out; ch.out = null;
    if (d.k === 'ch-no') { if (!d.busy) cooled.set(from, Date.now() + SNUB_MS); renderChallenge(); return say(d.busy ? `${friendName(from)} is busy right now` : `${friendName(from)} said no thanks`, 3000); }
    if (d.k === 'ch-yes' && d.turtle && typeof d.turtle === 'object' && Number.isFinite(d.seed)) playMatch({ g: o.g, kind: 'friend', sides: [o.p, cleanTurtle(d.turtle)], mine: [true, false], seed: d.seed });
  }
}
function acceptChallenge(t) {
  const { from, id, g, p } = ch.inc, mine = snap(t), seed = Math.random();
  if (!relay(from, { k: 'ch-yes', id, turtle: mine, seed })) return say(`📶 Couldn't reach ${friendName(from)}. Try again?`, 3000);
  ch.inc = null;
  playMatch({ g, kind: 'friend', sides: [p, mine], mine: [false, true], seed }); // the challenger is always side 0, so both games simulate the same thing
}

// ----- playing it out -----
function playMatch(m) {
  m.P = m.sides.map(p => powerOf(p, m.g));
  m.res = simMatch(m.g, m.P[0], m.P[1], m.seed);
  m.dur = m.g === 'soccer' ? Infinity : (m.res.f.length - 1) / TICK + 0.8; // soccer ends when its last round does (turtles walk at their own pace)
  m.soc = { i: 0, ph: 'set', t: 0 };
  m.t = 0; m.last = performance.now(); m.cap = '';
  m.sides.forEach((p, i) => { if (m.mine[i]) { const f = findMine(p); if (f?.live) wakeUp(f.t); } }); // nobody plays asleep
  m.ts = m.sides.map((p, i) => { const t = makeTurtle({ ...p, gut: [], x: i ? 380 : 220, y: m.g === 'race' ? (i ? 200 : 100) : 150, a: m.g === 'tug' ? (i ? 0 : Math.PI) : i && m.g !== 'race' ? Math.PI : 0 }); t.rest = null; use(t); resetFeet(); return t; }); // each faces its starting direction
  use(sel); m.ball = { x: 300, y: 150 };
  ch.m = m; chEl.hidden = false; chSetup.hidden = true; chArena.hidden = false; chArena.querySelector('.again').hidden = true;
  chEl.querySelector('h2').textContent = `${GAMES[m.g].icon} ${m.ts[0].name} vs ${m.ts[1].name}`;
  chEl.querySelector('.sub').textContent = `💪 ${Math.round(m.P[0] * 100)} vs 💪 ${Math.round(m.P[1] * 100)}`;
  const d = Math.min(devicePixelRatio || 1, 2); acv.width = acv.clientWidth * d; acv.height = acv.clientWidth / 2 * d;
  snd.play('click');
  m.raf = requestAnimationFrame(now => arenaFrame(m, now));
}
function walkPace(t) { // the same walking speed a turtle has in the yard (see think)
  let v = 48 * (0.55 + 0.45 * t.S / 34) * lerp(0.7, 1.35, n01(t.traits?.speed));
  if (t.st.energy < 30) v *= lerp(0.55, 1, t.st.energy / 30);
  if (t.chub > MOOD.chubby) v *= lerp(1, 0.7, (t.chub - MOOD.chubby) / (1 - MOOD.chubby));
  if (t.st.health < SICK) v *= 0.5;
  return v;
}
function poseTo(t, x, y, a, dt, minV = 0) { t.v = Math.max(minV, dt > 0 ? Math.hypot(x - t.x, y - t.y) / dt : 0); t.x = x; t.y = y; t.a += angDiff(t.a, a) * Math.min(1, dt * 8); }
function arenaFrame(m, now) {
  if (ch.m !== m || m.done) return;
  if (chEl.hidden) return finishMatch(m);
  const dt = clamp((now - m.last) / 1000, 0, 0.05); m.last = now; m.t += dt;
  const c = actx, k = acv.width / 600, [A, B] = m.ts, f = m.res.f, time = now / 1000;
  c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#7fb450'; c.fillRect(0, 0, 600, 300);
  const fi = Math.min(m.t * TICK, f.length - 1), i0 = Math.floor(fi), at = j => f[Math.min(j, f.length - 1)];
  let cap;
  if (m.g === 'race') {
    c.fillStyle = '#d9c38f'; c.fillRect(0, 60, 600, 80); c.fillRect(0, 160, 600, 80);
    c.fillStyle = '#fff'; c.fillRect(64, 60, 4, 180);
    for (let y = 60; y < 240; y += 10) for (let x = 0; x < 2; x++) { c.fillStyle = (y / 10 + x) % 2 ? '#222' : '#fff'; c.fillRect(540 + x * 6, y, 6, 10); }
    const p = [0, 1].map(s => lerp(at(i0)[s], at(i0 + 1)[s], fi - i0));
    poseTo(A, 70 + 470 * p[0], 100, 0, dt, 8); poseTo(B, 70 + 470 * p[1], 200, 0, dt, 8);
    cap = p[0] === p[1] ? "And they're off!" : `${(p[0] > p[1] ? A : B).name} is in front!`;
  } else if (m.g === 'soccer') {
    c.strokeStyle = '#ffffffb0'; c.lineWidth = 3; c.strokeRect(20, 20, 560, 260);
    c.beginPath(); c.moveTo(300, 20); c.lineTo(300, 280); c.stroke(); c.beginPath(); c.arc(300, 150, 40, 0, 7); c.stroke();
    c.strokeStyle = '#fff'; c.lineWidth = 4; c.strokeRect(2, 105, 18, 90); c.strokeRect(580, 105, 18, 90);
    // each round: line up at the ball, the attacker dribbles to the shot spot at its own walking pace, kicks, then a short pause
    const s = m.soc, R = f[s.i], dir = R.att ? -1 : 1, att = R.att ? B : A, def = R.att ? A : B;
    s.t += dt;
    const walk = (t, tx, ty, face) => { // at most this turtle's normal walking speed
      const d = Math.hypot(tx - t.x, ty - t.y), step = Math.min(d, walkPace(t) * dt), k = d ? step / d : 0;
      poseTo(t, t.x + (tx - t.x) * k, t.y + (ty - t.y) * k, d > 2 ? Math.atan2(ty - t.y, tx - t.x) : face, dt);
      return d - step;
    };
    const faceBall = t => Math.atan2(m.ball.y - t.y, m.ball.x - t.x);
    if (s.ph === 'set') {
      m.ball = { x: 300, y: 150 };
      const left = walk(att, 300 - dir * (att.S + 8), 150, faceBall(att));
      walk(def, 300 + dir * (def.S + 40), 160, faceBall(def));
      if (left < 3 || s.t > 6) { s.ph = 'drib'; s.t = 0; }
    } else if (s.ph === 'drib') {
      const left = walk(att, 300 + dir * 170 - dir * (att.S + 8), R.y, dir > 0 ? 0 : Math.PI);
      m.ball = { x: att.x + Math.cos(att.a) * (att.S + 8), y: att.y + Math.sin(att.a) * (att.S + 8) };
      walk(def, m.ball.x + dir * (def.S + 26), m.ball.y + 10, faceBall(def));
      if (left < 3) { s.ph = 'kick'; s.t = 0; s.from = { ...m.ball }; s.to = R.goal ? { x: R.att ? 10 : 590, y: clamp(R.y, 120, 180) } : { x: def.x - dir * (def.S + 8), y: def.y }; }
    } else {
      const k = ease(clamp(s.t / 0.6, 0, 1)); // the kick is the only thing faster than a turtle
      m.ball = { x: lerp(s.from.x, s.to.x, k), y: lerp(s.from.y, s.to.y, k) };
      walk(att, att.x, att.y, faceBall(att)); walk(def, def.x, def.y, faceBall(def));
      if (s.t > 1.6) { if (s.i + 1 < f.length) { s.i++; s.ph = 'set'; s.t = 0; } else m.dur = m.t; }
    }
    const done = s.ph === 'kick' && s.t > 0.6, sc = done ? R.sc : s.i ? f[s.i - 1].sc : [0, 0];
    cap = `${A.name} ${sc[0]} – ${sc[1]} ${B.name}${done ? (R.goal ? ' · GOAL! ⚽' : ' · Saved!') : ''}`;
  } else {
    const x = lerp(at(i0), at(i0 + 1), fi - i0);
    if (m.g === 'sumo') {
      c.fillStyle = '#e6d3a3'; c.beginPath(); c.arc(300, 150, 135, 0, 7); c.fill(); c.strokeStyle = '#a8865a'; c.lineWidth = 8; c.stroke();
      const cx = 300 + x * 140, jig = Math.sin(time * 30) * 1.5;
      poseTo(A, cx - A.S * 1.7 + jig, 150, 0, dt, 14); poseTo(B, cx + B.S * 1.7 + jig, 150, Math.PI, dt, 14);
    } else {
      c.strokeStyle = '#ffffff90'; c.lineWidth = 3; c.setLineDash([10, 8]); c.beginPath(); c.moveTo(300, 40); c.lineTo(300, 260); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#6b4a2e80'; c.beginPath(); c.ellipse(300, 150, 40, 90, 0, 0, 7); c.fill();
      const cx = 300 - x * 120;
      poseTo(A, cx - 50 - A.S * 1.2, 150, Math.PI, dt, 12); poseTo(B, cx + 50 + B.S * 1.2, 150, 0, dt, 12);
      c.strokeStyle = '#b08a52'; c.lineWidth = 5; c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); c.stroke();
      c.fillStyle = '#e04848'; c.fillRect(cx - 4, 140, 8, 20);
    }
    cap = Math.abs(x) < 0.08 ? 'Neck and neck!' : `${(x > 0 ? A : B).name} is winning!`;
  }
  for (const t of m.ts) { use(t); if (!m.posed) { t.a = Math.atan2(Math.sin(t.a), Math.cos(t.a)); resetFeet(); } updateFeet(dt); drawTurtle(time, c); }
  m.posed = true; // feet planted where each turtle actually starts
  use(sel);
  if (m.g === 'soccer') { c.fillStyle = '#fff'; c.strokeStyle = '#333'; c.lineWidth = 2; c.beginPath(); c.arc(m.ball.x, m.ball.y, 8, 0, 7); c.fill(); c.stroke(); }
  if (cap !== m.cap) chCap.textContent = m.cap = cap;
  if (m.t >= m.dur) return finishMatch(m);
  m.raf = requestAnimationFrame(n => arenaFrame(m, n));
}
function finishMatch(m) {
  if (m.done) return;
  m.done = true; cancelAnimationFrame(m.raf);
  const w = m.res.win, G = GAMES[m.g], win = m.ts[w], lose = m.ts[1 - w], lines = [`<b>🏆 ${esc(win.name)} wins the ${G.name.toLowerCase()}!</b>`];
  m.sides.forEach((p, i) => {
    if (!m.mine[i]) return;
    const f = findMine(p), won = w === i, lost = f ? applyResult(f.t.st, m.g, won) : '';
    if (won) {
      const prize = Math.round(PRIZE[m.kind] * clamp(m.P[1 - i] / m.P[i], 0.6, 1.8)), at = f?.live ? f.t : cam;
      earn(prize, at.x, at.y - (at.S || 0) * 2); lines.push(`⭐ +${prize} stars for ${esc(p.name)}`);
    } else if (f) lines.push(`😓 ${esc(p.name)}: ${lost}`);
  });
  const tags = formTags(m.sides[1 - w]);
  lines.push(tags.length ? `${esc(lose.name)} was ${tags.join(', ')}. Rest and care help next time!` : `${esc(win.name)} had the edge in ${G.edge}.`);
  save();
  if (m.mine[w]) { snd.play('fanfare'); buzz([30, 60, 30]); } else snd.play('sad');
  if (chEl.hidden) { ch.m = null; return say(`${G.icon} ${win.name} won the ${G.name.toLowerCase()}!`, 3000); }
  chCap.innerHTML = lines.join('<br>'); chArena.querySelector('.again').hidden = false;
}

let last = performance.now();
// Slow device? Draw fewer pixels. Every 2 seconds, if most frames missed ~40fps, go lite and step the canvas resolution
// down (to 1x, and on really slow devices to 0.75x).
const perf = { n: 0, slow: 0, bad: 0, sum: 0, fps: 0 };
function adaptRes(gap) {
  if (gap > 1000) return; // app was paused
  if (gap > 150 && perf.n && perf.sum / perf.n < 60) return; // a one-off hitch (but not when every frame is like that)
  perf.n++; perf.sum += gap; if (gap > 25) perf.slow++; if (gap > 45) perf.bad++;
  if (perf.sum < 2000) return;
  perf.fps = Math.round(1000 * perf.n / perf.sum);
  if (perf.slow > perf.n * 0.6) {
    setLite();
    const cap = DPR > 1 ? Math.max(1, DPR - 0.5) : perf.bad > perf.n * 0.6 ? 0.75 : DPR;
    if (cap < DPR) { dprCap = cap; resize(); }
  }
  perf.n = perf.slow = perf.bad = perf.sum = 0;
}
window.__perf = perf;

function frame(now) {
  try { frameBody(now); } catch (e) {
    if (!visit) throw e;
    console.error(e); ctx.reset?.(); goHome("⚠️ Couldn't show your friend's yard, so you came home");
    requestAnimationFrame(frame);
  }
}
function frameBody(now) {
  adaptRes(now - last);
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now; // the first frame's timestamp can be a bit before `last`: never run time backwards
  const time = now / 1000;
  graceT -= dt; waterStarCool -= dt;
  followCam(dt);
  holdTick();
  const v = viewRect();
  for (const t of turtles) {
    use(t);
    if (t.guest) t.st.health = 100; // a friend's turtle on a visit: never sick, never saved
    // off-screen turtles keep living but skip the leg animation; feet snap back into place when they reappear
    const vis = inView(t, t.S * 3, v);
    if (vis && t.off) resetFeet();
    t.off = !vis;
    if (visit) visitStep(t, dt); // a friend's turtle: its game moves it, we just follow
    else if (!t.dying) { think(dt); updateStats(dt); }
    if (vis) updateFeet(dt);
  }
  if (!visit && turtles.some(t => t.releasing !== undefined && (t.releasing -= dt) <= 0)) {
    turtles = turtles.filter(t => !(t.releasing <= 0));
    if (!turtles.length) { // the yard is never empty: a new hatchling wanders in
      const t = makeTurtle({ name: randomName(), growth: 0, x: cam.x, y: cam.y, morph: rollMorph() });
      turtles.push(t); use(t); resetFeet(); graceT = GRACE_SECS;
      setTimeout(() => say(`🥚 A new hatchling, ${t.name}, wandered into your yard`), 1200);
    }
    if (!turtles.includes(sel)) sel = turtles[0];
    save();
  }
  if (!visit) { separate(); mischiefTick(dt); trickTick(dt); }
  updateBall(dt);
  bowl.fill = Math.max(0, bowl.fill - dt);
  if (BOWLS[up.bowl].refill) bowl.level = Math.min(1, bowl.level + dt * BOWLS[up.bowl].refill * (1 - 0.7 * (up.algae || 0)) / 600); // fountain tops itself up (slower when algae-clogged)
  const feeder = up.feeder && objOf('feeder');
  if (feeder && !visit && !up.jam) {
    const F = FEEDERS[up.feeder];
    if ((feederT += dt) > F.every) {
      feederT = 0;
      if (foods.filter(f => f.slot === undefined).length < 6 && foods.filter(f => f.fromFeeder).length < (F.max || 2) && turtles.some(t => t.st.hunger < 65)) {
        const f = feederFood(feeder, F); foods.push(f); emit(f.x, f.y, 'crumb', 6);
      }
    }
  }
  poops.forEach(p => p.born += dt);
  if (!visit && poops.some(p => p.puddle && p.born > PUDDLE_DRY)) poops = poops.filter(p => !(p.puddle && p.born > PUDDLE_DRY));
  if (bowl.level > 0.01) bowl.tipped = false; // refilled: the right way up again
  if (bowl.wobble && !turtles.some(t => t.mis?.phase === 'tip')) bowl.wobble = 0;
  marker = isPicked() ? sel.userTarget : null;
  const nowMs = Date.now(), dk = darkness();
  if (!visit) { gardenTick(nowMs); lootTick(nowMs); jobTick(dt); spoilFood(nowMs); updateCrabs(dt); }
  hostTick(now);
  if (objOf('garden')) for (const f of foods) if (f.slot !== undefined) { const sp = slotPos(f.slot); f.x = sp.x; f.y = sp.y; }
  updateFlies(dt, dk, v);
  updateLife(dt, dk);
  { const pond = objOf('pond'); snd.ambience(dk, !!pond && inView(pond, POND.rx, v)); }

  if (wild.open) { use(sel); drawHud(); requestAnimationFrame(frame); return; } // the wild covers the whole screen: don't draw the yard behind it

  // ----- draw (world space) -----
  buildUntil = performance.now() + 6;
  drawYard(v);
  const pond = objOf('pond'), mud = objOf('mud'), slide = objOf('slide'), lamp = objOf('lamp'), garden = objOf('garden'), mirror = objOf('mirror');
  if (lamp && inView(lamp, LAMP_R, v)) drawLampGlow(lamp, dk);
  if (pond && inView(pond, POND.rx + 20, v)) { spun(pond, () => { drawPond(pond, time); if (up.lily) drawLilies(pond, time); }); }
  if (mud && inView(mud, MUD.rx + 10, v)) spun(mud, () => drawMud(mud, time));
  for (const rk of rocksPlaced()) if (inView(rk, rockDims(rk).rx + 30, v)) spun(rk, () => drawRock(rk, time, dk));
  const bed = objOf('mossbed'), fog = objOf('fog'), cave = objOf('cave'), trs = trees();
  for (const o of trs) if (inView(o, treeLook(o).R + 30, v)) drawTrunk(o);
  if (bed && inView(bed, BED.rx + 10, v)) spun(bed, () => drawMossBed(bed));
  const log = objOf('log'), hut = objOf('hut'); // floors now, roofs after the turtles
  if (log && inView(log, LOG.len, v)) spun(log, () => drawLog(log, 'floor'));
  if (hut && inView(hut, HUT.r + 10, v)) spun(hut, () => drawHut(hut, 'floor'));
  if (cave && inView(cave, CAVE.r * 1.2, v)) spun(cave, () => drawCave(cave, 'floor'));
  if (fog && inView(fog, 30, v)) spun(fog, () => drawFogMachine(fog, time));
  drawGroundLife(v);
  if (slide && inView(slide, SLIDE.len, v)) spun(slide, () => drawSlide(slide));
  if (garden && inView(garden, 100, v)) spun(garden, () => drawGarden(garden, nowMs));
  drawFarm(v, time);
  for (const under of [true, false]) for (const o of objs) { // rugs first, so furniture sits on them
    const d = o.kind === 'deco' && DECOS[o.type];
    if (d && !d.tall && !d.canopy && !!d.under === under && inView(o, Math.max(40, (d.hit || 0) + 20), v)) spun(o, () => drawDeco(o, time, dk));
  }
  for (const p of poops) if (p.puddle && inView(p, PUDDLE_R * 1.4, v)) drawPuddle(p);
  for (const p of poops) if (!p.puddle && inView(p, 30, v)) drawPoop(p, time);
  for (const f of foods) if (inView(f, 30, v)) drawFoodItem(f);
  if (!visit) drawLoot(time, v); // your finds aren't in your friend's yard
  if (inView(bowl, bowl.r + 10, v)) drawBowl(time); // low to the ground: turtles always walk over it
  drawMarker(time);
  const drawOne = o => {
    use(o);
    const lift = slide ? slideLift(o, slide) : 0, up2 = onLookout(o);
    if (lift) S = o.S * (1 + 0.28 * lift); // higher up the slide = closer to the camera
    else if (up2) S = o.S * (1 + 0.18 * up2); // up on the lookout rock
    if (o.swim) { ctx.fillStyle = 'rgba(20,60,100,0.28)'; ctx.beginPath(); ctx.ellipse(o.x, o.y, o.S * 1.5, o.S * 1.3, o.a, 0, 7); ctx.fill(); }
    ctx.globalAlpha = clamp(o.releasing ?? 1, 0, 1) * (o.swim ? 0.88 : 1);
    drawTurtle(time);
    ctx.globalAlpha = 1;
    if ((o.st.clean ?? 100) < 35) drawStink(o, time);
    if (o.swim) { ctx.strokeStyle = '#ffffff55'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(o.x, o.y, o.S * 1.25, o.S * 1.05, o.a, 0, 7); ctx.stroke(); }
  };
  // turtles, crabs, toy, bowl, feeder, mirror and tall decorations back-to-front so overlaps look right
  const order = [...turtles.filter(t => !t.off && !t.lifted), ...(feeder ? [feeder] : []), ...balls, ...(mirror ? [mirror] : []),
    ...crabs.filter(c => inView(c, 20, v)), ...objs.filter(o => (WILD[o.kind] || (o.kind === 'deco' && DECOS[o.type].tall)) && inView(o, o.kind === 'deco' && DECOS[o.type].furn ? 110 : 60, v))].sort((a, b) => a.y - b.y);
  for (const o of order) {
    if (balls.includes(o)) withBall(o, drawBall);
    else if (o === feeder) spun(o, () => drawFeeder(o, time));
    else if (o === mirror) spun(o, () => drawMirror(o, time));
    else if (o.crab) drawCrab(o);
    else if (o.kind === 'birdfeeder') spun(o, () => drawBirdFeeder(o));
    else if (o.kind === 'bughotel') spun(o, () => drawBugHotel(o));
    else if (o.kind === 'deco') spun(o, () => drawDeco(o, time, dk));
    else drawOne(o);
  }
  // tunnels, roofs and the lamp cover what's under them
  if (log) { const a = roofFade(log, dt); if (inView(log, LOG.len, v)) spun(log, () => drawLog(log, 'roof', a)); }
  if (hut) { const a = roofFade(hut, dt); if (inView(hut, HUT.r + 10, v)) spun(hut, () => drawHut(hut, 'roof', a)); }
  if (cave) { const a = roofFade(cave, dt); if (inView(cave, CAVE.r * 1.2, v)) spun(cave, () => drawCave(cave, 'roof', a)); }
  if (fog && inView(fog, FOG_R + 40, v)) drawMist(fog, time, dk);
  for (const o of trs) if (inView(o, treeLook(o).R + 40, v)) drawTree(o, time);
  drawAirLife(v);
  if (lamp && inView(lamp, 40, v)) drawLamp(lamp, time);
  for (const t of turtles) if (t.lifted && !t.off) drawOne(t); // in your hand: above everything
  drawNight(dk);
  drawFlies(dk);
  worldTransform();
  ctx.setLineDash([8 / cam.z, 6 / cam.z]); ctx.lineDashOffset = -time * 20; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 / cam.z;
  if (placing) { ctx.beginPath(); ctx.arc(placing.x, placing.y, 70, 0, 7); ctx.stroke(); }
  if (arranging) {
    for (const o of movables()) if (o !== lastGrab) { ctx.beginPath(); ctx.arc(o.x, o.y, hitR(o) + 6, 0, 7); ctx.stroke(); }
    if (lastGrab) { // the picked thing: a solid gold ring, and a handle if it can turn
      ctx.setLineDash([]); ctx.strokeStyle = '#ffd84a'; ctx.lineWidth = 4 / cam.z;
      ctx.beginPath(); ctx.arc(lastGrab.x, lastGrab.y, hitR(lastGrab) + 6, 0, 7); ctx.stroke();
      if (canSpin(lastGrab)) {
        const k = knob(lastGrab), r = 12 / cam.z + 4;
        ctx.beginPath(); ctx.moveTo(lastGrab.x, lastGrab.y); ctx.lineTo(k.x, k.y); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(k.x, k.y, r, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#2c4020'; ctx.font = `bold ${r * 1.4}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('↻', k.x, k.y);
      }
    }
  }
  ctx.setLineDash([]);
  drawMisLabel();
  drawParts(dt);
  use(sel);
  drawHud();
  requestAnimationFrame(frame);
}

if (LAB) import('./lab.js').then(m => m.start({
  cv, ctx, makeTurtle, use, resetFeet, updateFeet, drawTurtle, sizeFor, stageOf, morphInfo, personality, randomName, randomTint, rollMorph, randomTraits,
  MORPHS, TRAITS, KEEP, ACCS, ACC_SLOTS, get T() { return T; },
  addToWild: t => { // the lab never saves, so write straight into the stored game
    let d = null; try { d = JSON.parse(localStorage.getItem(SAVE3)); } catch { }
    if (!d?.yards) return false;
    const now = Date.now(); d.shared ??= {};
    (d.shared.wildPool ??= []).push({ ...packTurtle(t), st: undefined, gut: [], id: wildId(), origin: 'released', releasedAt: now, lastSeenAt: now, sightings: 0 });
    localStorage.setItem(SAVE3, JSON.stringify(d)); return true;
  },
}));
else {
  resize(); // measures the HUD
  const info = load();
  rescaleToStandard();
  const firstWorld = !base;
  if (!base) base = { ...STD_BASE };
  if (info.legacy) for (const p of [...turtles, ...poops, ...foods]) p.y -= TOP; // old saves used screen coordinates
  if (!info.hadBowl) { bowl.x = base.w - 60; bowl.y = 58; }
  if (info.fresh) { turtles[0].x = base.w / 2; turtles[0].y = base.h / 2; }
  applyYard();
  if (firstWorld) { cam.x = YW / 2; cam.y = YH / 2; cam.z = 1; clampCam(); }
  for (const t of turtles) { use(t); resetFeet(); }
  use(sel);
  if (info.away > 90) showAway(simulateAway(info.away));
  if (info.newStars) setTimeout(() => say('New: collect ⭐ by caring for your turtles. Tap ⭐ to shop!', 4000), 800);
  if (!TRAILER) dailyBonus();
  renderPills();
  ensurePlots(); syncCrabs();
  addEventListener('resize', resize);
  setInterval(save, 4000);
  addEventListener('pagehide', save);
  // Switching away from the app counts as being away: simulate that time when you come back.
  let hiddenAt = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (visit) goHome(); hiddenAt = Date.now(); save(); snd.pause(); netStop(); return; }
    snd.resume(); netStart();
    if (hiddenAt === null || TRAILER) return;
    const away = (Date.now() - hiddenAt) / 1000;
    hiddenAt = null; last = performance.now();
    if (away > 90) { graceT = GRACE_SECS; showAway(simulateAway(away)); dailyBonus(); save(); }
  });
  window.turtle = { get turtles() { return turtles; }, get sel() { return sel; }, get ball() { return ball; }, get foods() { return foods; }, get poops() { return poops; }, bowl, grow: a => { use(sel); grow(a); }, simulateAway: secs => showAway(simulateAway(secs)), endGrace: () => { graceT = 0; }, addStars: n => { stars += n; }, cam, get up() { return up; }, get objs() { return objs; }, get crabs() { return crabs; }, get plots() { return plots; }, setHour: h => { hourOverride = h; }, get yards() { return yards; }, get yardIdx() { return yardIdx; }, switchYard: i => switchYard(i), hatchOdds: () => hatchOdds(), rollMorph: () => rollMorph(),
    mischief: (t, kind) => { const x = VICES[kind].find(t); return !!x && startMischief(t, kind, x); },
    doTrick: (t, k, v) => { if (v !== undefined) t.tricks[k] = v; return startTrick(t, k, v !== undefined && v < TRICK_MAX); }, tryTrick: (t, k) => tryTrick(t, k),
    misWhy: () => ({ nextTryIn: Math.round(misT), chances: misChances().map(o => `${o.t.name}: ${o.k}`), turtles: turtles.map(t => `${t.name}: ${t.mis ? 'up to no good' : misBusy(t) || 'ready'} (${vicesOf(t).join(', ') || 'no bad habits'})`) }) }; // (for testing)
  if (TRAILER) import(DEMO ? `./${DEMO}-demo.js` : './trailer.js').then(m => m.start({
    makeTurtle, packTurtle, use, resetFeet, sizeFor, pickTint, randomName, announceMorph, emit, say, snd, clampCam, resize, renderPills,
    MORPHS, YARDS, CROPS, ROCKS, STRUCTS, DECOS, TOYS, TILE, MAX_TURTLES,
    get base() { return base; }, get YW() { return YW; }, get YH() { return YH; }, get turtles() { return turtles; }, get sel() { return sel; },
    get up() { return up; }, get objs() { return objs; }, get poops() { return poops; }, get balls() { return balls; }, get yards() { return yards; }, get yardIdx() { return yardIdx; }, cam,
    setClean: on => { cleanView = on; document.body.classList.toggle('trailer-clean', on); resize(); },
    setHour: h => { hourOverride = h; },
    setPicked: v => { picked = v; }, // false = no name tag under the selected turtle
    loadWorld: (list, idx, shared) => { // replace every yard with the scene's, then show yard idx
      Object.assign(up, shared || {});
      yards = list; yardIdx = idx;
      setYardState(yards[idx]); resetYardRuntime(); applyYard(); clampCam(); syncCrabs(); ensurePlots();
      for (const t of turtles) { use(t); resetFeet(); }
      use(sel); graceT = GRACE_SECS; renderPills();
    },
    switchYard: i => switchYard(i),
    throwToy: (k, x, y) => { const keep = up.toy; up.toy = k; const b = makeBall(x, y); up.toy = keep; return b; },
    addTurtle: t => { if (turtles.length >= MAX_TURTLES) return false; turtles.push(t); use(t); resetFeet(); use(sel); return true; },
  }));
  if (!TRAILER) cloudStart(info.fresh);
  requestAnimationFrame(frame);
}

// ---------- the wild: released turtles (plus a few natives) roam a big meadow; catch them back with nets ----------
const FERAL_DAYS = 60, WILD_CAP = 40, WILD_NATIVES = 4 /* minimum pool size */, HIDE_HOURS = 8; // a turtle that slips the net won't show up again for a while
const NETS = [ // tier 1..3: odds on a freshly released turtle (hi) and a fully feral one (lo)
  null, { name: 'Basic net', cost: 120, hi: 0.9, lo: 0.12 }, { name: 'Sturdy net', cost: 300, hi: 0.95, lo: 0.3 }, { name: 'Master net', cost: 750, hi: 0.99, lo: 0.55 },
];
const wildnessOf = w => (w.origin === 'native' ? 1 : w.origin === 'stray' ? 0.5 : clamp((Date.now() - (w.releasedAt || 0)) / (FERAL_DAYS * 864e5), 0, 1));
function catchOddsFor(w, netTier) {
  const n = NETS[netTier]; if (!n) return 0;
  const x = wildnessOf(w);
  if (x <= 0.12) return lerp(n.hi, n.hi - 0.05, x / 0.12); // first ~7 days: still remembers you
  return lerp(n.hi - 0.05, n.lo, Math.sqrt((x - 0.12) / 0.88));
}
function pruneWild() { // soft cap: drop the oldest natives first; released turtles are never thrown away
  const natives = wildPool.filter(w => w.origin === 'native').sort((a, b) => (a.releasedAt || 0) - (b.releasedAt || 0));
  while (wildPool.length > WILD_CAP && natives.length) wildPool.splice(wildPool.indexOf(natives.shift()), 1);
}
const wildId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function releaseToWild(t) {
  const now = Date.now();
  undress(t);
  wildPool.push({ ...packTurtle(t), id: wildId(), origin: 'released', releasedAt: now, lastSeenAt: now, sightings: 0 });
  pruneWild(); save();
}
function seedNatives() {
  while (wildPool.length < WILD_NATIVES) { // keep the wild from running empty
    const t = makeTurtle({ growth: rand(0.25, 1), morph: rollMorph([]) });
    wildPool.push({ ...packTurtle(t), id: wildId(), origin: 'native', releasedAt: Date.now() - rand(0, 30) * 864e5, lastSeenAt: 0, sightings: 0 });
  }
  pruneWild();
}
const yardRoom = () => Math.min(MAX_TURTLES, YARDS[up.yard].fits) - turtles.filter(own).length;
// Returns { ok, turtle } on a catch, { ok: false, escaped: true } on a miss, or { ok: false, why } if it couldn't try.
function catchWildTurtle(id, netTier) {
  const w = wildPool.find(o => o.id === id) || (wild.stray?.id === id ? wild.stray : null);
  if (!w) return { ok: false, why: 'gone' };
  if (!(wildNets[netTier - 1] > 0)) return { ok: false, why: 'No nets of that kind' };
  if (yardRoom() <= 0) return { ok: false, why: 'No room in this yard' };
  w.lastSeenAt = Date.now();
  if (Math.random() >= catchOddsFor(w, netTier)) { w.hideUntil = Date.now() + HIDE_HOURS * 36e5; if (w === wild.stray) { strayDone = w.win; wild.stray = null; } save(); return { ok: false, escaped: true }; } // a miss keeps the net
  wildNets[netTier - 1]--; // the net goes home with the turtle
  if (w === wild.stray) { strayDone = w.win; wild.stray = null; } else { wildPool.splice(wildPool.indexOf(w), 1); seedNatives(); } // a fresh native fills the gap if the pool runs low
  const { id: _i, origin, releasedAt, lastSeenAt, sightings, ...rest } = w;
  const t = makeTurtle({ ...rest, gut: [], x: clamp(cam.x + rand(-60, 60), 60, YW - 60), y: clamp(cam.y + rand(-60, 60), 60, YH - 60), a: rand(-3, 3),
    tint: rest.tint || pickTint(turtles), arrived: Date.now() });
  turtles.push(t); use(t); resetFeet(); use(sel);
  save();
  return { ok: true, turtle: t };
}
function wildShopRows(rows) {
  rows.push({ sec: `🌲 The Wild · ${wildNets.map((n, i) => `${netSvg(i + 1)} ${n}`).join(' ')}` });
  rows.push({ icon: '🌲', name: 'Visit the wild', desc: 'Released turtles roam here. Bring a net to catch one back.', btn: 'Go', action: () => { shop.hidden = true; openWild(); } });
  for (let k = 1; k <= 3; k++) {
    const n = NETS[k];
    rows.push({ icon: netSvg(k), name: `${n.name} (have ${wildNets[k - 1]})`, desc: `Used up on a catch (kept if it gets away). ~${Math.round(n.hi * 100)}% on a freshly released turtle, ~${Math.round(n.lo * 100)}% on a fully wild one.`,
      cost: n.cost, buy: () => { wildNets[k - 1]++; say(`${n.name} ready`); } });
  }
}

// --- the meadow scene (its own canvas; pan + pinch zoom like the yard; turtles use the shared drawTurtle) ---
const wildEl = document.getElementById('wild'), wcv = document.getElementById('wild-c'), wctx = wcv.getContext('2d');
const WW = 3200, WH = 3200;
const wild = { open: false, cam: { x: WW / 2, y: WH / 2, z: 1 }, ground: {}, chunks: null, trees: [], tufts: [], walkers: [], pick: null, raf: 0, last: 0, d: 1 };
const wTile = (x, y) => wild.ground[`${Math.floor(x / TILE)},${Math.floor(y / TILE)}`];
const inLake = (p, pad = 0) => [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].some(([dx, dy]) => wTile(p.x + dx, p.y + dy) === 'water');
{ // same meadow every visit, painted with the yard's ground tiles
  let s = 7331; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const blob = (type, n, rMin, rMax, overwrite) => {
    for (let i = 0; i < n; i++) {
      const x = 300 + R() * (WW - 600), y = 300 + R() * (WH - 600), rx = rMin + R() * (rMax - rMin), ry = rx * (0.55 + R() * 0.45), a = R() * 3;
      const ca = Math.cos(-a), sa = Math.sin(-a), ext = Math.ceil(rx / TILE) + 1, c0 = Math.floor(x / TILE), r0 = Math.floor(y / TILE);
      for (let c = c0 - ext; c <= c0 + ext; c++) for (let r = r0 - ext; r <= r0 + ext; r++) {
        const dx = (c + 0.5) * TILE - x, dy = (r + 0.5) * TILE - y, u = dx * ca - dy * sa, v = dx * sa + dy * ca;
        const k = `${c},${r}`;
        if ((u / rx) ** 2 + (v / ry) ** 2 < 1 && (overwrite || !wild.ground[k])) wild.ground[k] = type;
      }
    }
  };
  wild.ground = {};
  blob('water', 7, 140, 320, true);
  blob('dirt', 22, 50, 150, false);
  blob('moss', 12, 80, 200, false);
  blob('meadow', 8, 60, 160, false);
  blob('gravel', 5, 40, 90, false);
  for (let i = 0; i < 1400; i++) { const p = { x: R() * WW, y: R() * WH, k: R() }; if (!wTile(p.x, p.y)) wild.tufts.push(p); }
  for (let i = 0; i < 170; i++) { const t = { x: R() * WW, y: R() * WH, r: 34 + R() * 40, h: R() }; if (!inLake(t, t.r * 0.6)) wild.trees.push(t); }
  wild.chunks = new Map();
  const keys = new Set(Object.keys(wild.ground).map(k => { const [c, r] = k.split(',').map(Number); return `${Math.floor(c / CHUNK)},${Math.floor(r / CHUNK)}`; }));
  for (const k of keys) { const [cx, cy] = k.split(',').map(Number); wild.chunks.set(k, buildChunk(cx, cy, wild.ground)); }
}
function grassSpot() { for (let i = 0; i < 50; i++) { const p = { x: rand(150, WW - 150), y: rand(150, WH - 150) }; if (!inLake(p, 40)) return p; } return { x: WW / 2, y: WH / 2 }; }
const wZmin = () => Math.max(0.35, innerWidth / WW, innerHeight / WH), wZmax = 2.5;
function wClamp() {
  const C = wild.cam; C.z = clamp(C.z, wZmin(), wZmax);
  const hw = innerWidth / 2 / C.z, hh = innerHeight / 2 / C.z;
  C.x = clamp(C.x, hw, WW - hw); C.y = clamp(C.y, hh, WH - hh);
}
const wS2W = (sx, sy) => ({ x: wild.cam.x + (sx - innerWidth / 2) / wild.cam.z, y: wild.cam.y + (sy - innerHeight / 2) / wild.cam.z });
// A rare stray passes through: each 3-hour window has a small chance of one. It's the same turtle all window
// (so peeking twice doesn't reroll it), never joins the pool, and is gone once caught, escaped, or the window ends.
const STRAY_HOURS = 3, STRAY_CHANCE = 0.18;
function strayNow() {
  const win = Math.floor(Date.now() / (STRAY_HOURS * 36e5));
  if (win === strayDone) return null;
  if (wild.stray?.win === win) return wild.stray;
  const R = seeded((Math.sin(win * 12.9898) * 43758.5453) % 1 * 0.5 + 0.5); R(); R(); // warm up: neighbouring windows start close together
  if (R() >= STRAY_CHANCE) return null;
  const real = Math.random; Math.random = R; // a deterministic turtle for this window
  try {
    let morph = rollMorph([]);
    for (let i = 0; i < 3 && morph.color === 'normal'; i++) morph = rollMorph([]); // strays tend to be the unusual ones
    const t = makeTurtle({ growth: 0.15 + R() * 0.7, morph });
    return (wild.stray = { ...packTurtle(t), id: 'stray' + win, win, origin: 'stray', releasedAt: Date.now(), sightings: 0 });
  } finally { Math.random = real; }
}
function openWild() {
  if (visit || LAB) return;
  seedNatives();
  wild.cam = { x: WW / 2, y: WH / 2, z: 1 };
  const stray = strayNow(), pool = wildPool.filter(w => !(w.hideUntil > Date.now())).sort(() => Math.random() - 0.5), n = Math.min(pool.length, 1 + (Math.random() < 0.6) + (Math.random() < 0.25));
  wild.walkers = [...pool.slice(0, n), ...(stray ? [stray] : [])].map(w => {
    let p = grassSpot();
    for (let i = 0; i < 20 && dist(p, wild.cam) < 600; i++) p = grassSpot(); // few and far between: not right where you start
    const { id, origin, releasedAt, lastSeenAt, sightings, ...rest } = w;
    const t = makeTurtle({ ...rest, gut: [], x: p.x, y: p.y, a: rand(-3, 3), st: { hunger: 100, thirst: 100, happy: 80, health: 100, social: 80, energy: 90, warm: 90 } });
    t.wild = w; t.tgt = null; t.idle = rand(0, 3); t.flee = 0;
    use(t); resetFeet();
    w.sightings = (w.sightings || 0) + 1; w.lastSeenAt = Date.now();
    return t;
  });
  use(sel); save();
  wild.pick = null; wild.throwing = null; renderWildPanel();
  wildEl.hidden = false; wild.open = true; wildResize();
  wild.last = performance.now(); wild.raf = requestAnimationFrame(wildFrame);
  if (stray) say('✨ A stray turtle is passing through the wild today… find it before it moves on', 3500); else say(wild.walkers.length ? '🌲 Something is moving out there… drag to explore · pinch to zoom' : '🌲 It\'s quiet today', 3000);
}
function closeWild() { wild.open = false; wildEl.hidden = true; cancelAnimationFrame(wild.raf); }
function wildResize() { const d = Math.min(devicePixelRatio || 1, dprCap, 2); wcv.width = innerWidth * d; wcv.height = innerHeight * d; wild.d = d; wClamp(); }
addEventListener('resize', () => { if (wild.open) wildResize(); });
function wildFrame(now) {
  if (!wild.open) return;
  const dt = clamp((now - wild.last) / 1000, 0, 0.05); wild.last = now;
  for (const t of wild.walkers) { // slow wandering
    let want = null;
    if (t.held) t.v = 0;
    else if (t.flee > 0) { t.flee -= dt; t.v = lerp(t.v, 90, dt * 4); if (t.flee <= 0) t.gone = true; }
    else if (t.tgt) {
      want = Math.atan2(t.tgt.y - t.y, t.tgt.x - t.x);
      const da = ((want - t.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      t.a += clamp(da, -1.5 * dt, 1.5 * dt);
      t.v = lerp(t.v, Math.abs(da) < 0.6 ? 22 + 14 * t.traits.speed : 4, dt * 3);
      if (dist(t, t.tgt) < 12) { t.tgt = null; t.idle = rand(2, 7); }
    } else {
      t.v = lerp(t.v, 0, dt * 4);
      if ((t.idle -= dt) <= 0) {
        const a = rand(0, 6.28), d = rand(80, 260);
        t.tgt = { x: clamp(t.x + Math.cos(a) * d, 100, WW - 100), y: clamp(t.y + Math.sin(a) * d, 100, WH - 100) };
        if (inLake(t.tgt, 20)) { t.tgt = null; t.idle = 0.5; }
      }
    }
    t.x += Math.cos(t.a) * t.v * dt; t.y += Math.sin(t.a) * t.v * dt;
    use(t); updateFeet(dt);
  }
  use(sel); throwStep(dt);
  wild.walkers = wild.walkers.filter(t => !t.gone);
  drawWild(now / 1000);
  wild.raf = requestAnimationFrame(wildFrame);
}
function drawWild(time) {
  const c = wctx, d = wild.d, C = wild.cam, vw = innerWidth / C.z, vh = innerHeight / C.z, ox = C.x - vw / 2, oy = C.y - vh / 2;
  const vis = (x, y, r) => x + r > ox && x - r < ox + vw && y + r > oy && y - r < oy + vh;
  c.setTransform(d * C.z, 0, 0, d * C.z, -ox * d * C.z, -oy * d * C.z);
  c.fillStyle = GROUND.grass.col; c.fillRect(ox, oy, vw, vh);
  drawChunks(wild.chunks, { x0: ox, y0: oy, x1: ox + vw, y1: oy + vh }, c);
  c.lineWidth = 2;
  if (C.z > 0.5) for (const p of wild.tufts) if (vis(p.x, p.y, 8)) {
    c.strokeStyle = p.k > 0.5 ? '#6a9a40' : '#93c25e';
    c.beginPath(); c.moveTo(p.x - 4, p.y); c.lineTo(p.x - 6, p.y - 7); c.moveTo(p.x, p.y); c.lineTo(p.x, p.y - 9); c.moveTo(p.x + 4, p.y); c.lineTo(p.x + 6, p.y - 7); c.stroke();
  }
  for (const t of wild.walkers) if (vis(t.x, t.y, t.S * 3)) {
    if (wild.pick === t) { c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.setLineDash([6, 5]); c.lineDashOffset = -time * 12; c.beginPath(); c.ellipse(t.x, t.y, t.S * 1.6, t.S * 1.5, t.a, 0, 7); c.stroke(); c.setLineDash([]); }
    use(t); c.save(); drawTurtle(time, c); c.restore();
  }
  use(sel);
  for (const t of wild.trees) if (vis(t.x, t.y, t.r * 1.3)) {
    c.fillStyle = '#00000033'; c.beginPath(); c.ellipse(t.x + 10, t.y + 12, t.r, t.r * 0.8, 0, 0, 7); c.fill();
    c.fillStyle = t.h > 0.5 ? '#2f6b26' : '#3b7a2a'; c.beginPath(); c.arc(t.x, t.y, t.r, 0, 7); c.fill();
    c.fillStyle = t.h > 0.5 ? '#3f8a33' : '#4f9636'; c.beginPath(); c.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.6, 0, 7); c.fill();
  }
  const th = wild.throwing; // the net drops over the turtle, then lifts (miss) or stays (catch)
  if (th) {
    const k = clamp(th.age / 0.5, 0, 1), lift = !th.ok && th.age > 0.9 ? clamp((th.age - 0.9) / 0.4, 0, 1) : 0;
    c.globalAlpha = 1 - lift; drawNet(c, th.t.x, th.t.y - lift * 60, th.t.S * 1.7 * (1 + (1 - k) * 0.8), -0.5 + (1 - k) * 0.6, th.tier); c.globalAlpha = 1;
  }
}
// a hand-held fishing net seen from above: wooden handle, round hoop, string mesh
function drawNet(c, x, y, r, a, tier = 1) {
  c.save(); c.translate(x, y); c.rotate(a);
  c.lineCap = 'round';
  c.strokeStyle = '#6b4a2a'; c.lineWidth = r * 0.16; c.beginPath(); c.moveTo(r * 0.95, r * 0.2); c.lineTo(r * 2.6, r * 0.9); c.stroke();
  c.strokeStyle = '#8a6238'; c.lineWidth = r * 0.09; c.beginPath(); c.moveTo(r * 0.95, r * 0.2); c.lineTo(r * 2.6, r * 0.9); c.stroke();
  c.save(); c.beginPath(); c.arc(0, 0, r, 0, 7); c.clip();
  c.fillStyle = '#ffffff22'; c.fill();
  const NC = NET_COL[tier] || NET_COL[1];
  c.strokeStyle = NC.mesh; c.lineWidth = Math.max(1, r * 0.035);
  const step = r / (3 + tier);
  c.beginPath();
  for (let i = -r; i <= r; i += step) { c.moveTo(i - r, -r); c.lineTo(i + r, r); c.moveTo(i + r, -r); c.lineTo(i - r, r); }
  c.stroke(); c.restore();
  c.strokeStyle = NC.hoop; c.lineWidth = r * 0.1; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke();
  c.restore();
}
const NET_COL = [null, { hoop: '#7a4f28', mesh: '#c49a6c' }, { hoop: '#c9a227', mesh: '#ffe08a' }, { hoop: '#7b3fb8', mesh: '#cfa8f5' }]; // brown, gold, purple
const netSvg = (tier = 1) => { const C = NET_COL[tier]; return `<svg viewBox="0 0 24 24" width="1.2em" height="1.2em" style="vertical-align:-.25em"><line x1="14" y1="14" x2="22" y2="22" stroke="#7a5230" stroke-width="2.6" stroke-linecap="round"/><circle cx="9" cy="9" r="7" fill="#fff3" stroke="${C.hoop}" stroke-width="1.8"/><path d="M4 6l10 10M2.5 10l7.5 7.5M6 3l11 11M10 2.5l7.5 7.5M14 4L4 14M17 6L6 17M12 2.6L2.6 12M16.5 10L10 16.5" stroke="${C.mesh}" stroke-width=".9"/></svg>`; };
const agoText = ms => { const d = Math.round(ms / 864e5); return d < 1 ? `${Math.max(1, Math.round(ms / 36e5))} h` : `${d} day${d === 1 ? '' : 's'}`; };
function renderWildPanel() {
  const p = document.getElementById('wild-panel'), t = wild.pick;
  document.getElementById('wild-nets').innerHTML = wildNets.map((n, i) => `${netSvg(i + 1)} ${n}`).join(' &nbsp;');
  p.hidden = !t; if (!t) return;
  const w = t.wild, x = wildnessOf(w), mood = x <= 0.12 ? 'Still tame' : x < 0.5 ? 'Getting wild' : x < 1 ? 'Wild' : 'Feral';
  const who = w.origin === 'stray' ? '✨ A stray, just passing through' : w.origin === 'native' ? 'A wild native turtle' : `Released ${agoText(Date.now() - w.releasedAt)} ago`;
  p.innerHTML = `<b>${turtleThumb(t, 44)}${esc(w.name)}</b><small>${who} · ${mood}</small><div class="nets">${[1, 2, 3].map(k =>
    `<button data-k="${k}" ${wildNets[k - 1] ? '' : 'disabled'}>${netSvg(k)} ${NETS[k].name} ×${wildNets[k - 1]}<br>${Math.round(catchOddsFor(w, k) * 100)}%</button>`).join('')}</div>`;
}
document.getElementById('wild-panel').addEventListener('click', e => {
  const k = +e.target.closest('button')?.dataset.k, t = wild.pick; if (!k || !t || wild.throwing) return;
  const r = catchWildTurtle(t.wild.id, k);
  if (r.why) return say(r.why === 'gone' ? 'It wandered off' : r.why, 2200);
  t.tgt = null; t.v = 0; t.held = true; buzz(20);
  wild.throwing = { t, tier: k, ok: r.ok, age: 0, name: r.ok ? r.turtle.name : t.wild.name };
  wild.pick = null; renderWildPanel();
});
function throwStep(dt) { // net animation; the catch itself was already rolled
  const th = wild.throwing; if (!th) return;
  th.age += dt;
  if (th.age > 0.6 && !th.said) {
    th.said = true;
    if (th.ok) { snd.play('buy'); buzz([30, 50, 30]); say(`Caught ${th.name}! They're back in ${yardName}`, 3000); }
    else { buzz(60); say(`💨 ${th.name} wriggled out of the net and ran off!`, 2600); }
  }
  if (!th.ok && th.age > 0.9 && th.t.held) { const t = th.t; t.held = false; t.flee = 2; t.a = Math.atan2(t.y - wild.cam.y, t.x - wild.cam.x) + rand(-0.4, 0.4); }
  if (th.age > (th.ok ? 1.6 : 1.3)) { if (th.ok) wild.walkers.splice(wild.walkers.indexOf(th.t), 1); wild.throwing = null; }
}
document.getElementById('wild-close').onclick = closeWild;
function petWild(t) { // a small ⭐ for a gentle pat: a few per turtle per visit, with a short cooldown
  const now = Date.now();
  if ((t.pets || 0) >= 3 || now < (t.petAt || 0) + 8000) return;
  t.pets = (t.pets || 0) + 1; t.petAt = now; t.idle = Math.max(t.idle, 1.5); t.tgt = null;
  earn(1, t.x, t.y); buzz(15); save();
  say(`💚 ${t.wild.name} liked that · +1⭐ (⭐ ${stars})`, 1600);
}
{ // one finger pans, two fingers pinch-zoom (and pan), wheel zooms, a short tap picks a turtle
  const ptrs = new Map(); let g = null;
  const mid = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  wcv.addEventListener('pointerdown', e => {
    try { wcv.setPointerCapture(e.pointerId); } catch { } ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { const m = mid(); g = { kind: 'pinch', d0: m.d, z0: wild.cam.z, w0: wS2W(m.x, m.y) }; }
    else if (ptrs.size === 1) g = { kind: 'pan', x: e.clientX, y: e.clientY, cx: wild.cam.x, cy: wild.cam.y, moved: 0 };
  });
  wcv.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const C = wild.cam;
    if (g?.kind === 'pinch' && ptrs.size >= 2) {
      const m = mid(); C.z = clamp(g.z0 * m.d / g.d0, wZmin(), wZmax);
      C.x = g.w0.x - (m.x - innerWidth / 2) / C.z; C.y = g.w0.y - (m.y - innerHeight / 2) / C.z; wClamp();
    } else if (g?.kind === 'pan') {
      const dx = e.clientX - g.x, dy = e.clientY - g.y; g.moved = Math.max(g.moved, Math.hypot(dx, dy));
      C.x = g.cx - dx / C.z; C.y = g.cy - dy / C.z; wClamp();
    }
  });
  const ptrUp = e => {
    if (!ptrs.delete(e.pointerId)) return;
    if (g?.kind === 'pan' && g.moved < 10 && !ptrs.size) {
      const p = wS2W(e.clientX, e.clientY);
      wild.pick = wild.walkers.filter(t => !(t.flee > 0) && !t.held && dist(p, t) < t.S * 1.6 + 14 / wild.cam.z).sort((a, b) => dist(p, a) - dist(p, b))[0] || null;
      if (wild.pick) petWild(wild.pick);
      renderWildPanel();
    }
    g = ptrs.size ? { kind: 'done' } : null; // the finger left after a pinch doesn't pan or tap
  };
  wcv.addEventListener("pointerup", ptrUp); wcv.addEventListener("pointercancel", ptrUp);
  wcv.addEventListener('wheel', e => {
    e.preventDefault(); const C = wild.cam, w0 = wS2W(e.clientX, e.clientY);
    C.z = clamp(C.z * Math.exp(-e.deltaY * 0.0015), wZmin(), wZmax);
    C.x = w0.x - (e.clientX - innerWidth / 2) / C.z; C.y = w0.y - (e.clientY - innerHeight / 2) / C.z; wClamp();
  }, { passive: false });
}
if (window.turtle) window.turtle.wild = wild; // debug
addEventListener('storage', e => { // the lab (another tab) added a turtle to the wild: pick it up before our next save overwrites it
  if (LAB || e.key !== SAVE3) return;
  let p = null; try { p = JSON.parse(e.newValue)?.shared?.wildPool; } catch { }
  for (const w of p || []) if (!wildPool.some(o => o.id === w.id)) wildPool.push(w);
});
