// Seasonal clothes: when each holiday's things are on sale, what they cost, and how the ones outside Christmas are
// drawn (Christmas is drawn in game.js with the everyday clothes). Once bought, they're kept and can be worn all year.
// The wedding outfits are here too: on sale all year, for a fortune.

// ---------- when ----------
export function easterSunday(y) { // Gregorian computus
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return new Date(y, Math.floor(n / 31) - 1, n % 31 + 1);
}
const day = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// span(y) = [first day, first day it's gone again] for the season that starts in year y, on the player's own clock
export const SEASONS = {
  newyear: { icon: '🎆', name: 'New Year', color: '#3b3a8c', tint: '#e6e4f6', span: y => [new Date(y, 11, 27), new Date(y + 1, 0, 8)] },
  valentine: { icon: '💘', name: 'Valentine’s', color: '#c22f68', tint: '#fbe2ea', span: y => [new Date(y, 1, 1), new Date(y, 1, 15)] },
  stpat: { icon: '☘️', name: 'St Patrick’s', color: '#1f7a3a', tint: '#def0de', span: y => [new Date(y, 2, 8), new Date(y, 2, 18)] },
  easter: { icon: '🐣', name: 'Easter', color: '#7d55a8', tint: '#efe4f7', span: y => { const e = easterSunday(y); return [day(e, -14), day(e, 2)]; } }, // to the end of Easter Monday
  summer: { icon: '🏖️', name: 'Summer', color: '#11739c', tint: '#dcf0f6', span: y => [new Date(y, 6, 1), new Date(y, 7, 1)] },
  halloween: { icon: '🎃', name: 'Halloween', color: '#b04a08', tint: '#fbe6d0', span: y => [new Date(y, 9, 1), new Date(y, 10, 1)] },
  harvest: { icon: '🍂', name: 'Harvest', color: '#8a4a1c', tint: '#f5e2c8', span: y => [new Date(y, 10, 1), new Date(y, 11, 1)] },
  xmas: { icon: '🎄', name: 'Holiday', color: '#c8283a', tint: '#fbe6e2', span: y => [new Date(y, 11, 1), new Date(y + 1, 0, 1)] },
};
export function activeSeasons(now = new Date()) { // { season: days left, counting today }
  const out = {}, today = day(now, 0);
  for (const [k, s] of Object.entries(SEASONS)) for (const y of [now.getFullYear() - 1, now.getFullYear()]) {
    const [from, to] = s.span(y);
    if (now >= from && now < to) out[k] = Math.round((to - today) / 864e5);
  }
  return out;
}

// ---------- what ----------
export const SEASONAL_ACCS = {
  glitterhat: { slot: 'hat', icon: '🎩', name: 'Glitter hat', cost: 80, season: 'newyear' },
  starspecs: { slot: 'face', icon: '🤩', name: 'Star glasses', cost: 60, season: 'newyear' },
  fireworks: { slot: 'back', icon: '🎆', name: 'Fireworks', cost: 120, season: 'newyear' },

  boppers: { slot: 'hat', icon: '💕', name: 'Heart boppers', cost: 50, season: 'valentine' },
  roses: { slot: 'neck', icon: '🌹', name: 'Rose garland', cost: 60, season: 'valentine' },
  cupidwings: { slot: 'back', icon: '💘', name: 'Cupid wings', cost: 110, season: 'valentine' },
  heartsocks: { slot: 'feet', icon: '❤️', name: 'Heart socks', cost: 50, season: 'valentine' },

  leprechaun: { slot: 'hat', icon: '🎩', name: 'Leprechaun hat', cost: 70, season: 'stpat' },
  clovers: { slot: 'neck', icon: '☘️', name: 'Clover garland', cost: 45, season: 'stpat' },
  potgold: { slot: 'back', icon: '🪙', name: 'Pot of gold', cost: 100, season: 'stpat' },
  buckleshoes: { slot: 'feet', icon: '👞', name: 'Buckle shoes', cost: 60, season: 'stpat' },

  bunnyears: { slot: 'hat', icon: '🐰', name: 'Bunny ears', cost: 60, season: 'easter' },
  bonnet: { slot: 'hat', icon: '🌷', name: 'Easter bonnet', cost: 80, season: 'easter' },
  bunnynose: { slot: 'face', icon: '🐽', name: 'Bunny nose', cost: 40, season: 'easter' },
  bunnytail: { slot: 'back', icon: '🐇', name: 'Bunny tail', cost: 50, season: 'easter' },
  eggbasket: { slot: 'back', icon: '🧺', name: 'Egg basket', cost: 90, season: 'easter' },
  bunnyfeet: { slot: 'feet', icon: '🐾', name: 'Bunny slippers', cost: 60, season: 'easter' },

  pineapple: { slot: 'hat', icon: '🍍', name: 'Pineapple hat', cost: 80, season: 'summer' },
  snorkel: { slot: 'face', icon: '🤿', name: 'Snorkel mask', cost: 70, season: 'summer' },
  lei: { slot: 'neck', icon: '🌺', name: 'Flower lei', cost: 45, season: 'summer' },
  poolring: { slot: 'back', icon: '🛟', name: 'Pool ring', cost: 90, season: 'summer' },
  flippers: { slot: 'feet', icon: '🤿', name: 'Flippers', cost: 60, season: 'summer' },

  witchhat: { slot: 'hat', icon: '🧙', name: 'Witch hat', cost: 80, season: 'halloween' },
  pumpkinhat: { slot: 'hat', icon: '🎃', name: 'Pumpkin hat', cost: 70, season: 'halloween' },
  devilhorns: { slot: 'hat', icon: '😈', name: 'Devil horns', cost: 60, season: 'halloween' },
  fangs: { slot: 'face', icon: '🧛', name: 'Vampire fangs', cost: 40, season: 'halloween' },
  candycorn: { slot: 'neck', icon: '🍬', name: 'Candy corn necklace', cost: 45, season: 'halloween' },
  batwings: { slot: 'back', icon: '🦇', name: 'Bat wings', cost: 110, season: 'halloween' },
  bones: { slot: 'back', icon: '💀', name: 'Skeleton costume', cost: 80, season: 'halloween' },
  monsterfeet: { slot: 'feet', icon: '👹', name: 'Monster feet', cost: 60, season: 'halloween' },

  leafcrown: { slot: 'hat', icon: '🍁', name: 'Autumn leaf crown', cost: 60, season: 'harvest' },
  acorns: { slot: 'neck', icon: '🌰', name: 'Acorn necklace', cost: 45, season: 'harvest' },
  turkeytail: { slot: 'back', icon: '🦃', name: 'Turkey tail', cost: 90, season: 'harvest' },
  plaidsocks: { slot: 'feet', icon: '🧦', name: 'Plaid socks', cost: 50, season: 'harvest' },
};
// Bride and groom: 10,000 stars an outfit
export const WEDDING_ACCS = {
  brideveil: { slot: 'hat', icon: '👰', name: 'Bridal veil & tiara', cost: 2000 },
  bridediamonds: { slot: 'neck', icon: '💎', name: 'Bridal diamonds', cost: 2000 },
  bridegown: { slot: 'back', icon: '👗', name: 'Wedding gown', cost: 5000 },
  brideshoes: { slot: 'feet', icon: '👠', name: 'Glass slippers', cost: 1000 },

  groomhat: { slot: 'hat', icon: '🎩', name: 'Groom’s silk top hat', cost: 2000 },
  groomtie: { slot: 'neck', icon: '🤵', name: 'Groom’s collar & bow tie', cost: 2000 },
  groomcoat: { slot: 'back', icon: '🤵', name: 'Wedding tailcoat', cost: 5000 },
  groomshoes: { slot: 'feet', icon: '👞', name: 'Patent shoes & spats', cost: 1000 },
};

// ---------- how ----------
// Every drawing is in its own unit frame with +x forward: hats and faces in head sizes (a head is about 0.36 x 0.28),
// neck things in neck widths, footwear in foot radii, back things in shell half-lengths/half-widths.
function pen(c, unit) {
  const W = w => Math.max(w, 0.6 / unit); // lines never get thinner than the everyday clothes' do
  const ink = (fill, stroke, w) => { if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = W(w); c.stroke(); } };
  const p = {
    c,
    o(x, y, rx, ry, fill, stroke, w = 0.03, rot = 0) { c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, 7); ink(fill, stroke, w); },
    poly(pts, fill, stroke, w = 0.03) { c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.closePath(); ink(fill, stroke, w); },
    path(f, fill, stroke, w = 0.03) { c.beginPath(); f(c); ink(fill, stroke, w); },
    at(x, y, rot, f) { c.save(); c.translate(x, y); c.rotate(rot); f(); c.restore(); },
    ring(n, r, f, off = 0) { for (let i = 0; i < n; i++) { const a = off + i / n * Math.PI * 2; f(Math.cos(a) * r, Math.sin(a) * r, a, i); } },
    star(x, y, r, fill, stroke, w, rot = 0, n = 5, inner = 0.45) { p.poly(Array.from({ length: n * 2 }, (_, i) => { const a = rot + i * Math.PI / n, q = i % 2 ? r * inner : r; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; }), fill, stroke, w); },
    heart(x, y, r, fill, stroke, w, rot = 0) { // point along +x when rot is 0
      p.at(x, y, rot, () => p.path(() => { c.moveTo(r, 0); c.bezierCurveTo(r * 0.1, -r * 1.35, -r, -r * 0.9, -r * 0.4, 0); c.bezierCurveTo(-r, r * 0.9, r * 0.1, r * 1.35, r, 0); }, fill, stroke, w));
    },
    leaf(x, y, len, wd, rot, fill, stroke, w) { p.at(x, y, rot, () => { p.path(() => { c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -wd, len, 0); c.quadraticCurveTo(len * 0.5, wd, 0, 0); }, fill, stroke, w); p.path(() => { c.moveTo(len * 0.1, 0); c.lineTo(len * 0.8, 0); }, null, stroke, (w || 0.03) * 0.8); }); },
    flower(x, y, r, petal, mid, rot = 0) { p.ring(5, r * 0.6, (a, b) => p.o(x + a, y + b, r * 0.48, r * 0.48, petal), rot); p.o(x, y, r * 0.32, r * 0.32, mid); },
    clover(x, y, r, fill, stroke, w) { p.ring(3, r * 0.5, (a, b, t) => p.heart(x + a, y + b, r * 0.55, fill, stroke, w, t + Math.PI), 0.4); },
  };
  return p;
}
const LEAFY = ['#d8582a', '#e8982c', '#b8382c', '#d9b53a', '#a8642a'];
// things strung across the neck, bowing toward the chest; f(x, y, i, n)
const garland = (n, f, wide = 1.25) => { for (let i = 0; i < n; i++) { const k = i / (n - 1) - 0.5; f(-Math.cos(k * Math.PI) * 0.22, k * wide, i, n); } };
const string = (p, col, w = 0.06) => p.path(c => garland(9, (x, y, i) => c[i ? 'lineTo' : 'moveTo'](x, y)), null, col, w);
const wingPair = f => { for (const s of [-1, 1]) f(s); };

const HATS = {
  glitterhat(p, t) {
    p.o(0, 0, 0.33, 0.33, '#2a2560', '#15123a');
    p.o(0, 0, 0.22, 0.22, '#f4c430', '#b5841a', 0.02);
    p.o(0, 0, 0.18, 0.18, '#3d378a', '#15123a');
    for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 0.06 + (i % 4) * 0.075, tw = 0.5 + 0.5 * Math.sin(t * 5 + i * 1.7); p.star(Math.cos(a) * r, Math.sin(a) * r, 0.02 + 0.03 * tw, ['#fff', '#ffe36a', '#8fe0ff', '#ff9ad0'][i % 4], null, 0, a, 4, 0.35); }
  },
  boppers(p, t) {
    const c = p.c;
    p.path(() => { c.moveTo(0, -0.25); c.quadraticCurveTo(0.06, 0, 0, 0.25); }, null, '#e0407a', 0.07);
    for (const s of [-1, 1]) {
      const b = Math.sin(t * 6 + s) * 0.04, x = 0.02 + b, y = s * (0.5 + b * 0.5);
      p.path(() => { c.moveTo(0.02, s * 0.17); for (let i = 1; i <= 8; i++) c.lineTo(0.02 + b * i / 8 + (i % 2 ? 0.035 : -0.035) * (i < 8), s * (0.17 + 0.3 * i / 8)); }, null, '#f7a8c6', 0.03); // springs
      p.heart(x, y, 0.15, '#f0306a', '#9c1440', 0.03, s * Math.PI / 2 + Math.PI); p.o(x + 0.04, y - 0.02, 0.03, 0.02, '#fff9');
    }
  },
  leprechaun(p) {
    p.o(0, 0, 0.37, 0.35, '#1f7a3a', '#0f4a20');
    p.o(0, 0, 0.24, 0.23, '#1c1c20');
    p.c.beginPath(); p.c.rect(0.15, -0.075, 0.1, 0.15); p.c.fillStyle = '#f4c430'; p.c.fill(); p.c.beginPath(); p.c.rect(0.18, -0.04, 0.05, 0.08); p.c.fillStyle = '#1c1c20'; p.c.fill(); // buckle
    p.o(0, 0, 0.19, 0.18, '#2b9a4c', '#0f4a20');
    p.o(-0.05, -0.06, 0.07, 0.04, '#ffffff30');
    p.clover(-0.02, 0.21, 0.1, '#7be06a', '#1f7a3a', 0.015);
  },
  bunnyears(p, t) {
    const c = p.c, w = Math.sin(t * 2) * 0.05;
    p.path(() => { c.moveTo(0, -0.24); c.quadraticCurveTo(0.06, 0, 0, 0.24); }, null, '#f4b8cf', 0.07);
    for (const s of [-1, 1]) p.at(0, s * 0.13, Math.PI - s * (0.32 + w), () => { p.o(0.3, 0, 0.33, 0.12, '#fbfaf8', '#cfc8c8', 0.03); p.o(0.32, 0, 0.24, 0.06, '#f5a9c4'); });
    p.o(0, 0, 0.06, 0.06, '#fff', '#cfc8c8', 0.02);
  },
  bonnet(p, t) {
    const c = p.c;
    c.scale(0.85, 0.85);
    for (const s of [-1, 1]) p.path(() => { c.moveTo(-0.2, s * 0.05); c.quadraticCurveTo(-0.42, s * 0.18, -0.55, s * 0.08 + Math.sin(t * 3 + s) * 0.04); }, null, '#b48ae0', 0.08); // ribbons
    p.ring(14, 0.38, (x, y) => p.o(x, y, 0.07, 0.07, '#fff6dc', '#e0cf98', 0.02));
    p.o(0, 0, 0.38, 0.37, '#fbe9a8', '#e0cf98');
    for (const k of [0.3, 0.36]) p.o(0, 0, k, k * 0.97, null, '#ecd78c', 0.02);
    p.o(0, 0, 0.24, 0.24, '#c9a4f0'); p.o(0, 0, 0.2, 0.2, '#fff0bc', '#e0cf98', 0.02);
    p.ring(5, 0.25, (x, y, a, i) => p.flower(x, y, 0.085, ['#ff9cc0', '#fff', '#9cd4ff', '#ffc46b', '#b8f09a'][i], '#f4b400', a), 0.3);
  },
  pineapple(p) {
    const c = p.c;
    p.o(0, 0, 0.29, 0.28, '#f2b42c', '#a8701a');
    c.save(); c.beginPath(); c.ellipse(0, 0, 0.28, 0.27, 0, 0, 7); c.clip();
    for (let i = -3; i <= 3; i++) p.path(() => { c.moveTo(i * 0.1 - 0.3, -0.3); c.lineTo(i * 0.1 + 0.3, 0.3); c.moveTo(i * 0.1 + 0.3, -0.3); c.lineTo(i * 0.1 - 0.3, 0.3); }, null, '#c98a1e', 0.022);
    c.restore();
    p.ring(9, 0.03, (x, y, a) => p.leaf(x, y, 0.23, 0.06, a, '#3f9a3c', '#1f5e24', 0.02));
    p.ring(6, 0.01, (x, y, a) => p.leaf(x, y, 0.14, 0.05, a, '#6cc84e', '#2a7a2c', 0.02), 0.4);
  },
  witchhat(p, t) {
    const c = p.c, tx = -0.5 + Math.sin(t * 1.5) * 0.02, ty = -0.14; // the point hangs out over the back of the brim
    c.scale(0.85, 0.85);
    p.o(0, 0, 0.42, 0.4, '#2a2233', '#120c1a');
    p.o(0, 0, 0.35, 0.33, null, '#463858', 0.02);
    p.o(0, 0, 0.24, 0.23, '#f08a24');
    c.beginPath(); c.rect(0.16, -0.07, 0.09, 0.14); c.fillStyle = '#8be06a'; c.fill();
    p.path(() => { c.moveTo(0.1, -0.17); c.quadraticCurveTo(-0.2, -0.22, tx, ty - 0.02); c.quadraticCurveTo(-0.22, 0.12, 0.1, 0.17); c.arc(0, 0, 0.2, 1.04, -1.04, true); c.closePath(); }, '#6a4c94', '#1c1228');
    p.path(() => { c.moveTo(0.04, -0.06); c.quadraticCurveTo(-0.16, -0.12, -0.32, -0.12); c.moveTo(0.02, 0.07); c.quadraticCurveTo(-0.1, 0.06, -0.22, 0); }, null, '#4a3370', 0.025);
    p.star(-0.22, 0.24, 0.05, '#ffe36a', null, 0, t * 0.5); p.star(0.1, -0.3, 0.04, '#ffe36a', null, 0, -t * 0.5);
  },
  pumpkinhat(p) {
    const c = p.c;
    p.ring(8, 0.17, (x, y, a) => p.o(x, y, 0.15, 0.115, '#f08a24', '#b8560e', 0.025, a));
    p.ring(8, 0.13, (x, y, a) => p.o(x, y, 0.12, 0.05, '#ffa648', null, 0, a));
    p.o(0, 0, 0.07, 0.07, '#8a4a10');
    p.path(() => { c.moveTo(0, 0); c.quadraticCurveTo(-0.02, -0.1, -0.12, -0.1); }, null, '#3f7a2c', 0.08); // stem
    p.leaf(0.02, 0.02, 0.18, 0.08, 1.1, '#5aa83a', '#2c6a20', 0.02);
    p.path(() => { c.moveTo(0.02, -0.02); c.bezierCurveTo(0.16, -0.06, 0.06, -0.16, 0.18, -0.14); }, null, '#5aa83a', 0.025); // tendril
  },
  devilhorns(p) {
    const c = p.c;
    p.path(() => { c.moveTo(0, -0.25); c.quadraticCurveTo(0.06, 0, 0, 0.25); }, null, '#2a1418', 0.06);
    for (const s of [-1, 1]) {
      p.path(() => { c.moveTo(-0.09, s * 0.14); c.quadraticCurveTo(-0.12, s * 0.46, 0.18, s * 0.5); c.quadraticCurveTo(0.04, s * 0.38, 0.1, s * 0.16); c.closePath(); }, '#d8242e', '#7c0c14');
      p.path(() => { c.moveTo(-0.03, s * 0.2); c.quadraticCurveTo(-0.04, s * 0.38, 0.07, s * 0.45); }, null, '#ff7a6a', 0.03);
    }
  },
  leafcrown(p) {
    p.o(0, 0, 0.23, 0.23, null, '#7a4a20', 0.05);
    p.ring(11, 0.2, (x, y, a, i) => p.leaf(x, y, 0.2, 0.085, a + (i % 2 ? 0.7 : 0.4), LEAFY[i % 5], '#6e2c12', 0.018));
    p.ring(5, 0.22, (x, y) => { p.o(x, y, 0.035, 0.035, '#c8242e', '#7c0c14', 0.015); }, 0.5);
  },
};
const FACES = {
  starspecs(p) {
    const c = p.c;
    p.path(() => { for (const s of [-1, 1]) { c.moveTo(0.12, s * 0.28); c.lineTo(-0.12, s * 0.27); } c.moveTo(0.19, -0.1); c.quadraticCurveTo(0.27, 0, 0.19, 0.1); }, null, '#c8901a', 0.035);
    for (const s of [-1, 1]) { p.star(0.17, s * 0.2, 0.18, '#ffd84ae0', '#b5841a', 0.03, 0, 5, 0.55); p.star(0.17, s * 0.2, 0.1, '#8a3fc8cc', null, 0, 0, 5, 0.55); p.o(0.15, s * 0.2 - 0.03, 0.03, 0.02, '#fffc'); }
  },
  bunnynose(p) {
    const c = p.c;
    for (const s of [-1, 1]) p.path(() => { for (const k of [-0.1, 0.02, 0.14]) { c.moveTo(0.36, s * 0.1); c.quadraticCurveTo(0.36, s * 0.22, 0.34 + k, s * 0.4); } }, null, '#fffc', 0.022); // whiskers
    for (const s of [-1, 1]) p.o(0.39, s * 0.06, 0.085, 0.075, '#fff', '#d8d0d0', 0.018);
    p.heart(0.43, 0, 0.065, '#f58fb4', '#b8507c', 0.018, Math.PI);
  },
  snorkel(p) {
    const c = p.c;
    p.path(() => { for (const s of [-1, 1]) { c.moveTo(0.08, s * 0.3); c.lineTo(-0.2, s * 0.22); } c.moveTo(-0.2, -0.22); c.lineTo(-0.2, 0.22); }, null, '#1d4a6a', 0.06); // strap
    p.path(() => { c.moveTo(0.4, 0.14); c.quadraticCurveTo(0.42, 0.42, 0.1, 0.4); c.lineTo(-0.32, 0.36); }, null, '#b85a08', 0.1); // tube
    p.path(() => { c.moveTo(0.4, 0.14); c.quadraticCurveTo(0.42, 0.42, 0.1, 0.4); c.lineTo(-0.32, 0.36); }, null, '#ff9a3c', 0.065);
    p.o(-0.34, 0.36, 0.06, 0.06, '#c8242e', '#7c0c14', 0.02);
    p.path(() => c.roundRect(0.02, -0.33, 0.3, 0.66, 0.11), '#8fdcff70', '#1d6f9c', 0.055); // one big window over both eyes
    p.path(() => { c.moveTo(0.1, -0.24); c.lineTo(0.2, -0.13); c.moveTo(0.09, -0.15); c.lineTo(0.14, -0.1); }, null, '#fffc', 0.03);
  },
  fangs(p) {
    const c = p.c;
    p.path(() => { c.moveTo(0.36, -0.16); c.quadraticCurveTo(0.46, 0, 0.36, 0.16); }, null, '#5a1418', 0.045);
    for (const s of [-1, 1]) p.poly([[0.38, s * 0.13], [0.42, s * 0.04], [0.55, s * 0.085]], '#fff', '#b8b0b0', 0.018);
    p.o(0.55, 0.085, 0.022, 0.022, '#c8242e');
  },
};
const NECKS = {
  roses(p) {
    string(p, '#2f7a38');
    garland(6, (x, y, i) => { p.leaf(x, y, 0.28, 0.12, i % 2 ? 0.9 : 2.4, '#3f9a48', '#1c5e28', 0.03); });
    garland(5, (x, y, i) => { const r = i === 2 ? 0.25 : 0.2, [a, b] = i % 2 ? ['#f58fb4', '#b8507c'] : ['#e0283c', '#8e1424']; p.o(x, y, r, r, a, b, 0.05); p.o(x + 0.02, y, r * 0.6, r * 0.55, null, b, 0.04); p.o(x, y + 0.02, r * 0.25, r * 0.25, b); });
  },
  clovers(p) { string(p, '#1f7a3a'); garland(5, (x, y, i) => p.clover(x, y, i === 2 ? 0.34 : 0.26, i % 2 ? '#5cc85a' : '#2fa048', '#14602a', 0.035)); },
  lei(p) { const cols = ['#ff5c8a', '#ffd84a', '#ff8a3c', '#fff', '#c86af0', '#ff5c8a', '#ffd84a']; for (const dx of [-0.14, 0.12]) garland(7, (x, y, i) => p.flower(x + dx, y, 0.2, cols[(i + (dx > 0 ? 3 : 0)) % 7], cols[(i + (dx > 0 ? 3 : 0)) % 7] === '#ffd84a' ? '#e8681c' : '#f4b400', i)); },
  candycorn(p) {
    string(p, '#3a2a48');
    garland(6, (x, y) => p.at(x + 0.04, y, (y) * 0.3, () => { for (const [a, b, col] of [[-0.14, 0.02, '#ffd84a'], [0.02, 0.18, '#f08a24'], [0.18, 0.32, '#fff']]) { const h = q => 0.13 * (0.34 - q) / 0.48; p.poly([[a, -h(a)], [b, -h(b)], [b, h(b)], [a, h(a)]], col); } p.poly([[-0.14, -0.13], [0.34, 0], [-0.14, 0.13]], null, '#b8700e', 0.03); }));
  },
  acorns(p) {
    string(p, '#7a4a20');
    garland(5, (x, y, i) => { if (i % 2) return p.leaf(x - 0.1, y, 0.42, 0.16, 0, LEAFY[i], '#6e2c12', 0.03); p.o(x + 0.14, y, 0.17, 0.13, '#c98a44', '#7a4a20', 0.04); p.o(x + 0.01, y, 0.09, 0.16, '#7a4a20', '#4a2a10', 0.04); p.o(x + 0.18, y - 0.04, 0.05, 0.03, '#fff6'); });
  },
};
const BACKS = {
  fireworks(p, t) {
    const c = p.c, cols = ['#ff6a6a', '#ffd84a', '#6ae08a', '#6ab8ff', '#e08aff'];
    p.o(-0.1, 0, 0.3, 0.3, '#d8283a', '#8e1624', 0.04); p.o(-0.1, 0, 0.2, 0.2, '#f4f0e0'); p.star(-0.1, 0, 0.17, '#3b6fd0', null, 0, t * 0.3);
    for (let i = 0; i < 5; i++) { // bursts popping one after another, all over the shell
      const k = t * 0.55 + i / 5, n = Math.floor(k), f = k - n, a = i * 2.51 + n * 1.3, x = Math.cos(a) * 0.68, y = Math.sin(a) * 0.68, r = 0.5 * Math.sqrt(f);
      c.save(); c.globalAlpha *= 1 - f * f;
      p.ring(9, r, (px, py, b) => { p.path(() => { c.moveTo(x + px * 0.45, y + py * 0.45); c.lineTo(x + px, y + py); }, null, cols[(i + n) % 5], 0.035); p.o(x + px, y + py, 0.035, 0.035, '#fffbe0'); });
      c.restore();
    }
  },
  cupidwings(p, t, moving) {
    const c = p.c, flap = 0.82 + 0.18 * Math.sin(t * (moving ? 12 : 3));
    wingPair(s => { c.save(); c.translate(0.1, s * 0.14); c.scale(1, s * flap);
      for (const [x, y, len, wd, a] of [[-0.12, 0.1, 0.95, 0.17, 2.3], [-0.06, 0.1, 1.15, 0.19, 1.98], [0, 0.08, 1.25, 0.2, 1.7], [0, 0.05, 0.7, 0.24, 1.75]]) p.at(x, y, a, () => p.o(len / 2, 0, len / 2, wd, '#fffdfa', '#e4b8c8', 0.03));
      c.restore(); });
    p.heart(0.02, 0, 0.24, '#f0306a', '#9c1440', 0.04, Math.PI); p.o(0.09, -0.09, 0.05, 0.035, '#fff9');
  },
  potgold(p, t) {
    const coin = (x, y, r = 0.12) => { p.o(x, y, r, r, '#ffd84a', '#b5841a', 0.03); p.o(x, y, r * 0.6, r * 0.6, null, '#d8a420', 0.025); };
    p.o(-0.1, 0.04, 0.64, 0.66, '#00000030');
    p.o(-0.1, 0, 0.62, 0.64, '#2c2c34', '#101014', 0.05);
    p.o(-0.1, 0, 0.5, 0.52, '#17171c', '#4a4a56', 0.05);
    for (const s of [-1, 1]) p.o(-0.1, s * 0.66, 0.16, 0.07, null, '#101014', 0.06); // handles
    p.ring(8, 0.34, (x, y) => coin(x - 0.1, y)); p.ring(5, 0.17, (x, y) => coin(x - 0.1, y), 0.4); coin(-0.1, 0, 0.14);
    for (const [x, y] of [[0.62, 0.3], [0.55, -0.42]]) coin(x, y, 0.1); // a couple that spilled
    for (let i = 0; i < 3; i++) { const q = (t * 0.7 + i / 3) % 1, a = i * 2.1 + Math.floor(t * 0.7 + i / 3); p.star(-0.1 + Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.14 * Math.sin(q * Math.PI), '#fffbe0', null, 0, 0, 4, 0.25); }
  },
  bunnytail(p, t) {
    const w = Math.sin(t * 5) * 0.025;
    p.o(-0.95, 0.03, 0.27, 0.3, '#00000026');
    p.ring(9, 0.18, (x, y) => p.o(-0.95 + x, y + w, 0.13, 0.14, '#fff', '#ddd4d4', 0.025));
    p.o(-0.95, w, 0.2, 0.22, '#fff'); p.o(-0.9, w - 0.06, 0.07, 0.05, '#f6eeee');
  },
  eggbasket(p) {
    const c = p.c;
    p.o(-0.1, 0.05, 0.64, 0.66, '#00000030');
    p.o(-0.1, 0, 0.62, 0.64, '#d8a860', '#8a5a24', 0.05);
    p.ring(22, 0.55, (x, y, a) => p.o(x - 0.1, y, 0.085, 0.06, a * 3.5 % 2 > 1 ? '#c08a44' : '#ecc888', '#8a5a24', 0.015, a)); // woven rim
    p.o(-0.1, 0, 0.47, 0.49, '#6fc04a', '#3f8a2c', 0.03);
    p.ring(16, 0.4, (x, y, a) => p.leaf(x - 0.1, y, 0.16, 0.04, a + 0.5, '#8be06a', '#4f9a3a', 0.012)); // grass
    const egg = (x, y, r, col, st) => p.at(x, y, r, () => { p.o(0, 0, 0.21, 0.16, col, '#0003', 0.025); c.save(); c.beginPath(); c.ellipse(0, 0, 0.2, 0.15, 0, 0, 7); c.clip(); for (const k of [-0.08, 0.06]) p.path(() => { for (let i = 0; i <= 6; i++) c.lineTo(k + (i % 2 ? 0.035 : -0.035), -0.16 + i * 0.054); }, null, st, 0.04); c.restore(); p.o(-0.06, -0.07, 0.05, 0.03, '#fff8'); });
    egg(0.12, -0.16, 0.5, '#f59cc0', '#fff'); egg(0.1, 0.2, -0.4, '#8fd0ff', '#ffe36a'); egg(-0.32, -0.18, -0.5, '#ffe07a', '#f08a5a'); egg(-0.3, 0.2, 0.4, '#c9a4f0', '#fff'); egg(-0.1, 0.01, 1.4, '#a8e88a', '#f59cc0');
    for (const [w, col] of [[0.13, '#8a5a24'], [0.085, '#ecc888']]) p.path(() => { c.moveTo(-0.1, -0.62); c.quadraticCurveTo(0.02, 0, -0.1, 0.62); }, null, col, w); // handle over the top
    p.flower(-0.1, -0.6, 0.13, '#fff', '#f4b400');
  },
  poolring(p) {
    const c = p.c;
    for (const [w, col] of [[0.36, '#8e1624'], [0.3, '#fff']]) p.o(0, 0, 0.86, 0.86, null, col, w);
    c.lineCap = 'butt'; // red and white quarters
    for (let i = 0; i < 4; i++) p.path(() => c.arc(0, 0, 0.86, i * Math.PI / 2 + 0.4, i * Math.PI / 2 + 1.17), null, '#e8384a', 0.3);
    c.lineCap = 'round';
    p.path(() => c.arc(0, 0, 0.92, 3.4, 4.6), null, '#ffffff90', 0.05); // shine
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 - 0; p.path(() => c.arc(0, 0, 1.03, a - 0.25, a + 0.25), null, '#f4c430', 0.045); } // rope loops
  },
  batwings(p, t, moving) {
    const c = p.c, flap = 0.8 + 0.2 * Math.sin(t * (moving ? 12 : 2.6));
    wingPair(s => { c.save(); c.translate(0, s * 0.12); c.scale(1, s * flap);
      p.path(() => { c.moveTo(0.3, 0); c.quadraticCurveTo(0.5, 0.6, 0.18, 1.35); c.quadraticCurveTo(0.06, 1.0, -0.22, 1.12); c.quadraticCurveTo(-0.24, 0.8, -0.56, 0.78); c.quadraticCurveTo(-0.44, 0.5, -0.7, 0.3); c.quadraticCurveTo(-0.4, 0.2, -0.3, 0); c.closePath(); }, '#3a2a4a', '#160e20', 0.045);
      p.path(() => { for (const [x, y] of [[0.18, 1.35], [-0.22, 1.12], [-0.56, 0.78], [-0.7, 0.3]]) { c.moveTo(0.15, 0.1); c.quadraticCurveTo(0.2, y * 0.5, x, y); } }, null, '#6a5288', 0.035);
      c.restore(); });
  },
  bones(p) {
    const c = p.c;
    p.o(0, 0, 0.9, 0.9, '#1a1822d8');
    const bone = '#f4f0e0';
    p.path(() => { c.moveTo(-0.72, 0); c.lineTo(0.66, 0); }, null, bone, 0.07);
    for (let i = 0; i < 8; i++) p.o(-0.68 + i * 0.185, 0, 0.065, 0.1, bone, '#1a1822', 0.015); // spine
    p.path(() => { for (const [x, w] of [[0.46, 0.5], [0.26, 0.66], [0.06, 0.7], [-0.14, 0.62]]) for (const s of [-1, 1]) { c.moveTo(x, s * 0.08); c.bezierCurveTo(x + 0.06, s * w * 0.7, x - 0.06, s * w, x - 0.2, s * w); } }, null, bone, 0.075); // ribs
    for (const s of [-1, 1]) p.o(-0.52, s * 0.22, 0.16, 0.17, null, bone, 0.08); // hips
  },
  turkeytail(p, t) {
    const n = 9, sw = Math.sin(t * 2) * 0.03;
    for (const [len, wd, cols] of [[1.0, 0.19, ['#8a4a1c', '#d8582a', '#e8982c']], [0.72, 0.15, ['#5c2e10', '#b8382c', '#d9b53a']]]) for (let i = 0; i < n; i++) {
      const k = i / (n - 1) - 0.5;
      p.at(-0.42, 0, Math.PI + k * 2.3 + sw, () => { p.o(len * 0.55, 0, len * 0.45, wd, cols[i % 3], '#4a220a', 0.03); p.o(len * 0.86, 0, 0.1, wd * 0.62, '#f6e2b4'); p.path(c => { c.moveTo(0.15, 0); c.lineTo(len * 0.75, 0); }, null, '#4a220a80', 0.03); });
    }
    p.o(-0.42, 0, 0.17, 0.2, '#6e3a16', '#3a1c08', 0.04);
  },
};
const cuff = (p, col, edge) => { for (let i = 0; i < 6; i++) { const a = Math.PI * (0.66 + 0.68 * i / 5); p.o(0.12 + Math.cos(a) * 0.92, Math.sin(a) * 0.92, 0.32, 0.32, col, edge, 0.06); } };
const SHOES = {
  heartsocks(p) { p.o(0.12, 0, 1.14, 1.02, '#fff2f6', '#d89ab4', 0.14); for (const [x, y] of [[0.65, 0], [0.1, -0.5], [0.1, 0.5]]) p.heart(x, y, 0.3, '#f0306a', null, 0, Math.PI); p.path(c => c.arc(0.1, 0, 0.92, Math.PI * 0.7, Math.PI * 1.3), null, '#f0306a', 0.3); },
  buckleshoes(p) { p.o(0.2, 0, 1.25, 0.98, '#1f2a22', '#0a120c', 0.14); p.path(c => c.arc(0.1, 0, 0.92, Math.PI * 0.7, Math.PI * 1.3), null, '#2b9a4c', 0.34); p.path(c => c.roundRect(0.2, -0.38, 0.5, 0.76, 0.1), '#f4c430', '#b5841a', 0.08); p.path(c => c.roundRect(0.34, -0.18, 0.22, 0.36, 0.05), '#1f2a22'); p.o(1.0, -0.3, 0.2, 0.1, '#ffffff60'); },
  bunnyfeet(p) { p.o(0.3, 0, 1.35, 1.02, '#fdfbfa', '#cfc4c4', 0.14); cuff(p, '#fff', '#ddd4d4'); p.o(0.35, 0, 0.36, 0.42, '#f5a9c4'); for (const y of [-0.5, 0, 0.5]) p.o(1.12 - Math.abs(y) * 0.45, y, 0.2, 0.18, '#f5a9c4'); },
  flippers(p) { p.path(c => { c.moveTo(-0.6, -0.5); c.lineTo(2.0, -1.15); c.quadraticCurveTo(2.25, -0.55, 2.05, 0); c.quadraticCurveTo(2.25, 0.55, 2.0, 1.15); c.lineTo(-0.6, 0.5); c.closePath(); }, '#18a0c8', '#0c5a78', 0.14); p.path(c => { for (const y of [-0.62, 0, 0.62]) { c.moveTo(0.6, y * 0.45); c.lineTo(1.8, y); } }, null, '#7ee0f4', 0.14); p.o(0.05, 0, 0.95, 0.82, '#ffd84a', '#b5841a', 0.14); p.o(0.3, -0.2, 0.25, 0.14, '#fff8'); },
  monsterfeet(p) { p.ring(12, 1.0, (x, y) => p.o(0.1 + x, y, 0.24, 0.24, '#7a4ab0', '#4a2478', 0.1)); p.o(0.1, 0, 1.02, 0.98, '#8f5cc8'); for (const y of [-0.62, 0, 0.62]) { const x = 1.02 - Math.abs(y) * 0.35; p.o(x, y, 0.34, 0.3, '#a878e0', '#4a2478', 0.1); p.poly([[x + 0.18, y - 0.17], [x + 0.72, y], [x + 0.18, y + 0.17]], '#fff6d8', '#a8986a', 0.08); } p.o(0, -0.3, 0.18, 0.14, '#8be06a'); p.o(-0.25, 0.3, 0.14, 0.12, '#8be06a'); },
  plaidsocks(p) { const c = p.c; p.o(0.12, 0, 1.14, 1.02, '#b8382c', '#6e1c14', 0.14); c.save(); c.beginPath(); c.ellipse(0.12, 0, 1.06, 0.94, 0, 0, 7); c.clip(); p.path(() => { for (const k of [-0.55, 0.15, 0.85]) { c.moveTo(k, -1.1); c.lineTo(k, 1.1); } for (const k of [-0.5, 0.5]) { c.moveTo(-1, k); c.lineTo(1.4, k); } }, null, '#2c4a2ab0', 0.3); p.path(() => { for (const k of [-0.2, 0.5]) { c.moveTo(k, -1.1); c.lineTo(k, 1.1); } c.moveTo(-1, 0); c.lineTo(1.4, 0); }, null, '#f4d88a', 0.09); c.restore(); p.path(() => c.arc(0.1, 0, 0.95, Math.PI * 0.72, Math.PI * 1.28), null, '#f4e6c4', 0.32); },
};
const rose = (p, x, y, r, col, edge) => { p.ring(5, r * 0.55, (a, b) => p.o(x + a, y + b, r * 0.55, r * 0.55, col, edge, r * 0.1)); p.o(x, y, r * 0.55, r * 0.55, col, edge, r * 0.12); p.o(x, y, r * 0.22, r * 0.22, edge); };
const gleam = (p, x, y, r, k) => p.star(x, y, r * Math.max(0, Math.sin(k)), '#fff', null, 0, 0, 4, 0.22);
const WEDDING = {
  brideveil(p, t) {
    const sw = Math.sin(t * 1.8) * 0.04;
    for (const [len, wd, fill] of [[1.25, 0.5, '#ffffff66'], [0.85, 0.4, '#ffffff88']]) { // two layers of tulle down the neck and over the shell
      p.path(c => {
        c.moveTo(0.02, -0.22); c.quadraticCurveTo(-len * 0.5, -wd * 0.75, -len, -wd + sw);
        for (let i = 1; i <= 5; i++) { const y = -wd + wd * 2 * i / 5; c.quadraticCurveTo(-len - 0.12, y - wd / 5 + sw, -len, y + sw); } // scalloped lace hem
        c.quadraticCurveTo(-len * 0.5, wd * 0.75, 0.02, 0.22); c.closePath();
      }, fill, '#ffffffd0', 0.025);
      for (let i = 0; i < 5; i++) p.o(-len + 0.02, -wd + wd * 2 * (i + 0.5) / 5 + sw, 0.025, 0.025, '#fff');
    }
    p.o(0, 0, 0.2, 0.22, '#fffdfa', '#d9d2cc', 0.02);
    p.ring(5, 0.13, (x, y) => rose(p, x - 0.04, y, 0.075, '#fff', '#e3c9cf'));
    const tip = i => { const k = i / 4 - 0.5, a = k * 2.5, r = 0.2 + 0.15 * (1 - Math.abs(k) * 1.2); return [Math.cos(a) * r, Math.sin(a) * r]; };
    p.path(c => { c.moveTo(Math.cos(-1.5) * 0.2, Math.sin(-1.5) * 0.2); for (let i = 0; i < 5; i++) { c.lineTo(...tip(i)); if (i < 4) { const a = (i + 0.5) / 4 * 2.5 - 1.25; c.lineTo(Math.cos(a) * 0.21, Math.sin(a) * 0.21); } } c.lineTo(Math.cos(1.5) * 0.2, Math.sin(1.5) * 0.2); c.arc(0, 0, 0.16, 1.5, -1.5, true); c.closePath(); }, '#eef4fa', '#93a5b8', 0.02); // tiara over the brow
    for (let i = 0; i < 5; i++) { const [x, y] = tip(i); p.o(x, y, 0.035, 0.035, i === 2 ? '#8fd4ff' : '#fff', '#93a5b8', 0.012); gleam(p, x, y, 0.1, t * 2.5 + i * 2.2); }
  },
  bridediamonds(p, t) {
    for (const dx of [-0.12, 0.1]) p.path(c => garland(9, (x, y, i) => c[i ? 'lineTo' : 'moveTo'](x + dx, y)), null, '#b4c0cc', 0.06);
    garland(9, (x, y) => p.o(x - 0.12, y, 0.075, 0.075, '#f4fbff', '#8fa4b8', 0.035));
    garland(7, (x, y, i) => { const r = i === 3 ? 0.24 : 0.15; p.at(x + (i === 3 ? 0.22 : 0.12), y, 0, () => { p.poly([[r, 0], [r * 0.2, r * 0.8], [-r * 0.7, r * 0.5], [-r * 0.7, -r * 0.5], [r * 0.2, -r * 0.8]], i === 3 ? '#9fdcff' : '#e4f6ff', '#6f8ca6', 0.04); p.poly([[r * 0.5, 0], [-r * 0.2, r * 0.35], [-r * 0.2, -r * 0.35]], '#ffffffc0'); }); gleam(p, x + 0.12, y, 0.28, t * 2.2 + i * 1.9); });
  },
  bridegown(p, t, moving) {
    const sw = Math.sin(t * (moving ? 6 : 1.8)) * (moving ? 0.07 : 0.03);
    const skirt = (len, wd, n, fill, edge) => p.path(c => {
      c.moveTo(0.2, -0.5); c.bezierCurveTo(-0.15, -1.0, -0.6, -wd, -len, -wd + sw);
      for (let i = 1; i <= n; i++) { const y = -wd + wd * 2 * i / n; c.quadraticCurveTo(-len - 0.16, y - wd / n + sw, -len, y + sw); }
      c.bezierCurveTo(-0.6, wd, -0.15, 1.0, 0.2, 0.5); c.closePath();
    }, fill, edge, 0.035);
    skirt(1.62, 1.0, 9, '#f3edf0', '#cbbcc4'); skirt(1.3, 1.06, 8, '#faf5f6', '#d6c9d0'); skirt(0.95, 1.03, 7, '#fffdfd', '#ded3d9'); // tiers of the train
    p.path(c => { for (const y of [-0.7, -0.35, 0, 0.35, 0.7]) { c.moveTo(0.05, y * 0.55); c.quadraticCurveTo(-0.4, y * 0.95, -0.88, y * 1.2 + sw); } }, null, '#e6dbe1', 0.03); // folds
    p.path(c => { c.moveTo(0.1, -0.56); c.quadraticCurveTo(0.6, -0.72, 0.86, -0.34); c.quadraticCurveTo(0.62, -0.2, 0.66, 0); c.quadraticCurveTo(0.62, 0.2, 0.86, 0.34); c.quadraticCurveTo(0.6, 0.72, 0.1, 0.56); c.closePath(); }, '#fffdfd', '#d0c2ca', 0.035); // bodice, sweetheart neckline
    for (const s of [-1, 1]) for (const [x, y] of [[0.6, 0.22], [0.42, 0.14], [0.28, 0.32], [0.48, 0.4], [0.68, 0.36]]) p.o(x, s * y, 0.035, 0.035, '#f1e6cf', '#d2bd94', 0.015); // beading
    p.path(c => { c.moveTo(0.12, -0.6); c.quadraticCurveTo(0.2, 0, 0.12, 0.6); }, null, '#f2c6d3', 0.13); // sash
    for (const s of [-1, 1]) { p.path(c => { c.moveTo(0.1, 0); c.quadraticCurveTo(-0.25, s * 0.16, -0.5, s * 0.2 + sw); c.lineTo(-0.5, s * 0.34 + sw); c.quadraticCurveTo(-0.2, s * 0.28, 0.1, 0); }, '#f7d6e0', '#d89cb0', 0.025); p.o(0.09, s * 0.22, 0.12, 0.22, '#f7d6e0', '#d89cb0', 0.03); } // bow
    p.o(0.1, 0, 0.09, 0.09, '#fff', '#d89cb0', 0.03);
    for (let i = 0; i < 7; i++) gleam(p, -0.3 - (i % 4) * 0.35, Math.sin(i * 2.6) * 0.75, 0.13, t * 1.6 + i * 1.7);
  },
  brideshoes(p) {
    p.o(0.2, 0, 1.25, 0.92, '#d6f1ffd8', '#7fb4d6', 0.12);
    p.o(-0.15, 0, 0.62, 0.55, '#8fc6e890', '#7fb4d6', 0.08);
    p.path(c => c.arc(0.2, 0, 0.95, -1.2, -0.3), null, '#fffffff0', 0.14);
    p.heart(0.85, 0, 0.26, '#ffffff', '#7fb4d6', 0.06, Math.PI); p.star(0.55, 0.5, 0.3, '#fff', null, 0, 0, 4, 0.22);
  },
  groomhat(p) {
    p.o(0, 0, 0.35, 0.33, '#8d939f', '#4c525e');
    p.o(0, 0, 0.32, 0.3, null, '#b9bec8', 0.02);
    p.o(0, 0, 0.23, 0.22, '#fbfaf6', '#c9c5bb', 0.015); // satin band
    p.o(0, 0, 0.185, 0.18, '#a5abb6', '#4c525e', 0.025);
    p.path(c => c.arc(0, 0, 0.12, 3.4, 4.8), null, '#ffffff80', 0.04); // silk shine
    p.leaf(-0.02, 0.22, 0.17, 0.07, 2.4, '#5aa84a', '#2c6a28', 0.015); rose(p, 0.02, 0.23, 0.1, '#fff', '#d8c3c8');
  },
  groomtie(p, t) {
    p.path(c => c.roundRect(-0.24, -0.62, 0.48, 1.24, 0.16), '#ffffff', '#c8c8d0', 0.06); // starched collar
    for (const s of [-1, 1]) p.poly([[0.22, 0], [0.5, s * 0.3], [0.2, s * 0.5]], '#fff', '#c8c8d0', 0.05); // wing tips
    for (const s of [-1, 1]) { p.path(c => { c.moveTo(0.16, 0); c.lineTo(-0.2, s * 0.78); c.quadraticCurveTo(0.16, s * 0.92, 0.52, s * 0.78); c.closePath(); }, '#1b1b22', '#000', 0.06); p.path(c => { c.moveTo(0.18, s * 0.28); c.lineTo(0.08, s * 0.66); }, null, '#ffffff50', 0.06); }
    p.o(0.16, 0, 0.2, 0.2, '#2c2c36', '#000', 0.06);
    p.o(0.16, 0, 0.1, 0.1, '#e4f6ff', '#f4c430', 0.06); gleam(p, 0.16, 0, 0.3, t * 2); // diamond stud
  },
  groomcoat(p, t, moving) {
    const sw = Math.sin(t * (moving ? 8 : 2)) * (moving ? 0.07 : 0.02);
    for (const s of [-1, 1]) p.path(c => { c.moveTo(-0.3, s * 0.02); c.lineTo(-0.3, s * 0.85); c.quadraticCurveTo(-0.9, s * 0.86, -1.5, s * (0.5 + sw)); c.quadraticCurveTo(-1.55, s * (0.28 + sw), -1.38, s * (0.2 + sw)); c.quadraticCurveTo(-0.9, s * 0.12, -0.3, s * 0.02); c.closePath(); }, '#1d1d25', '#08080c', 0.04); // tails
    p.path(c => { c.moveTo(0.84, -0.34); c.quadraticCurveTo(0.6, -0.95, -0.1, -0.95); c.quadraticCurveTo(-0.6, -0.9, -0.62, -0.5); c.lineTo(-0.55, 0.5); c.quadraticCurveTo(-0.6, 0.9, -0.1, 0.95); c.quadraticCurveTo(0.6, 0.95, 0.84, 0.34); c.closePath(); }, '#26262f', '#08080c', 0.04);
    p.poly([[0.9, -0.3], [0.9, 0.3], [0.02, 0]], '#fff', '#c8c8d0', 0.025); // shirt front
    for (const x of [0.72, 0.52, 0.32]) p.o(x, 0, 0.04, 0.04, '#26262f');
    for (const s of [-1, 1]) p.poly([[0.9, s * 0.28], [0.72, s * 0.58], [0.5, s * 0.42], [0.46, s * 0.54], [-0.06, 0]], '#42424f', '#08080c', 0.03); // satin lapels
    p.path(c => { c.moveTo(-0.08, 0); c.lineTo(-0.57, 0); }, null, '#08080c', 0.03);
    for (const s of [-1, 1]) for (const x of [-0.2, -0.45]) p.o(x, s * 0.26, 0.055, 0.055, '#f4c430', '#b5841a', 0.02);
    p.leaf(0.5, 0.6, 0.28, 0.1, 2.6, '#5aa84a', '#2c6a28', 0.02); rose(p, 0.52, 0.56, 0.14, '#fff', '#d8c3c8'); // buttonhole rose
    p.poly([[0.36, -0.72], [0.2, -0.5], [0.34, -0.46], [0.46, -0.6]], '#fff', '#c8c8d0', 0.02); // pocket square
  },
  groomshoes(p) {
    p.o(0.25, 0, 1.28, 0.95, '#16161b', '#000', 0.12);
    p.o(0.95, -0.28, 0.32, 0.14, '#ffffffa0', null, 0, 0.3);
    p.path(c => { c.arc(0.1, 0, 0.95, Math.PI * 0.55, Math.PI * 1.45); c.quadraticCurveTo(0.45, 0, -0.05, 0.94); c.closePath(); }, '#fbfaf6', '#b9b5aa', 0.08); // spats
    for (const x of [-0.5, -0.15]) p.o(x, 0.42, 0.1, 0.1, '#16161b');
  },
};
const DRAW = { ...HATS, ...FACES, ...NECKS, ...BACKS, ...SHOES, ...WEDDING };

// Draws a seasonal item if `kind` is one drawn here; (sx, sy) = its unit in the current frame. Returns whether it did.
export function drawSeasonal(c, kind, sx, sy = sx, time = 0, moving = false) {
  const f = DRAW[kind];
  if (!f) return false;
  c.save(); c.scale(sx, sy); c.lineCap = 'round'; c.lineJoin = 'round';
  f(pen(c, sx), time, moving);
  c.restore();
  return true;
}
