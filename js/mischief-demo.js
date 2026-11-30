// Mischief examples (index.html?mischief): plays each bad habit over and over in a sandbox yard that is never saved.
// The real game code does the naughty part; this only sets the scene, starts it and explains what's on screen.
let C, kind = 'thief', hero = null, t0 = 0, seen = '', over = 0;

const HABITS = {
  thief: { btn: '🥬 Food thief', hero: ['Nibbles', 270, 400], friend: ['Clover', 120, 290], steps: {
    wait: 'Clover is eating a snack. Nibbles has noticed…',
    sneak: '1. Creeping up on the food 😈 Tap Nibbles now for a full lesson!',
    dash: '2. Snatched it, and running off with it! Tap Nibbles now for half a lesson.',
    missed: '3. Not caught: Nibbles eats the food and Clover is cross 😠',
    caught: '😳 Caught! Nibbles hides, and drops the food if it was already taken.' } },
  bumper: { btn: '💥 Bumper', hero: ['Grumps', 90, 430], friend: ['Daisy', 240, 260], steps: {
    wait: 'Daisy is enjoying the sunshine. Grumps has an idea…',
    sneak: '1. Creeping up on Daisy 😈 Tap Grumps now for a full lesson!',
    smug: '2. Bump! Daisy goes spinning. Tap Grumps now for half a lesson.',
    missed: '3. Not caught: Daisy is cross 😠 but not hurt.',
    caught: '😳 Caught! Grumps hides, then shuffles off.' } },
  tipper: { btn: '💧 Bowl tipper', hero: ['Splash', 100, 430], steps: {
    wait: 'The bowl is full. Splash has an idea…',
    sneak: '1. Creeping up on the bowl 😈 Tap Splash now for a full lesson!',
    tip: '2. Pouring it all out! Tap Splash to save what is left, for half a lesson.',
    smug: '3. All gone! Splash is pleased with itself 😏',
    missed: '4. Not caught: the bowl is empty and upside down, with a muddy mess to mop up.',
    caught: '😳 Caught! Splash hides, then shuffles off.' } },
};

function scene(k) {
  kind = k; seen = ''; over = 0; t0 = performance.now();
  const h = HABITS[k], mk = ([name, x, y], color) => C.packTurtle(C.makeTurtle({
    name, x, y, a: -Math.PI / 2, growth: 0.75, morph: { color }, traits: { speed: 0.5, friendly: 0.5, appetite: 0.5, playful: 0.5, curious: 0.5 },
    st: { hunger: 99, thirst: 99, happy: 80, clean: 100, health: 100, social: 90, energy: 95, warm: 95 },
  }));
  const list = [mk(h.hero, 'red')];
  if (h.friend) list.push(mk(h.friend, 'normal'));
  C.loadWorld([{ name: 'Mischief', t: Date.now(), turtles: list, sel: 0, poops: [], level: 1, foods: [], up: {}, objs: [], plots: [], ground: {},
    bowlPos: k === 'tipper' ? { x: 220, y: 270 } : { x: 310, y: 130 } }], 0, {});
  C.setPicked(false); C.setHour(12);
  C.cam.z = Math.min(innerWidth / 360, (innerHeight - 150) / 460);
  C.cam.x = C.YW / 2; C.cam.y = 150 + innerHeight / 2 / C.cam.z; C.clampCam(); // world y 150-610 sits above the panel
  hero = C.turtles[0];
  for (const t of C.turtles) t.idleT = 999; // stay put until it starts
  if (k === 'thief') {
    const v = C.turtles[1], f = { x: v.x + v.S * 1.7, y: v.y, type: 'lettuce', bites: 3, max: 3, rot: 1, t: Date.now() };
    v.a = 0; v.st.hunger = 70; window.turtle.foods.push(f); v.eat = { f, t: 0 }; f.eater = v;
    C.use(v); C.resetFeet(); C.use(C.sel);
  }
  document.querySelectorAll('#demo button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
}
function tick() {
  const now = performance.now(), tell = s => { const p = document.querySelector('#demo p'), text = HABITS[kind].steps[s]; if (p.textContent !== text) p.textContent = text; };
  if (hero.mis) { seen = hero.mis.phase; tell(seen); }
  else if (!seen) {
    tell('wait');
    if (now - t0 > 1200 && !window.turtle.mischief(hero, kind) && now - t0 > 6000) scene(kind);
  }
  else if (!over) { over = now; tell(hero.oops > 0 ? 'caught' : 'missed'); }
  else if (now - over > 5000) scene(kind); // and again
}
export function start(c) {
  C = c;
  document.head.insertAdjacentHTML('beforeend', `<style>
    #hud, #stage, #stars, #menu-wrap, #tools { display: none !important }
    #demo { position: fixed; z-index: 15; left: 0; right: 0; bottom: 0; padding: 12px 12px calc(14px + env(safe-area-inset-bottom)); background: #1c2a14f2; color: #fff; text-align: center; font: 15px system-ui }
    #demo p { margin: 0 0 10px; min-height: 2.6em; line-height: 1.3 }
    #demo div { display: flex; gap: 8px; justify-content: center }
    #demo button { border: 0; border-radius: 12px; padding: 11px 12px; font: bold 14px system-ui; background: #ffffff26; color: #fff; cursor: pointer }
    #demo button.on { background: #ffd84a; color: #2c3320 }
    #hint { bottom: auto !important; top: 14px }</style>`);
  document.body.insertAdjacentHTML('beforeend', `<div id="demo"><p></p><div>${Object.entries(HABITS).map(([k, h]) => `<button data-k="${k}">${h.btn}</button>`).join('')}</div></div>`);
  document.querySelector('#demo div').addEventListener('click', e => { if (e.target.dataset.k) scene(e.target.dataset.k); });
  C.setClean(true);
  scene('thief');
  setInterval(tick, 100);
}
