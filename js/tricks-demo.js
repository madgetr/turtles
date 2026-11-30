// Trick examples (index.html?tricks): the same trick at all three stages of learning, over and over, in a sandbox yard
// that is never saved. The real game code plays the tricks; this only lines the turtles up and gives the cue.
let C, kind = 'twirl', timer = 0;

const SHOWS = {
  twirl: { btn: '🌀 Twirl', say: 'Twirl: a beginner only gets halfway round, an expert spins twice.' },
  jump: { btn: '🦘 Jump', say: 'Jump: from a tiny hop to two big leaps.' },
  dance: { btn: '💃 Dance', say: 'Butt-wiggle dance: from a shy sway to proper wiggles with a big shimmy at the end.' },
  peek: { btn: '🫣 Peekaboo', say: 'Peekaboo: an expert tucks right in and takes a sneaky peep first.' },
  party: { btn: '🎉 Party', say: 'Dance party: one turtle starts and everyone nearby who knows how joins in!' },
};
const STAGES = [['Wobbly', 0.5], ['Getting it', 2.5], ['Knows it', 5]];

function scene(k) {
  kind = k;
  const spots = k === 'party' ? [[90, 290], [187, 230], [285, 290], [110, 420], [187, 480], [265, 420]] : [[70, 350], [187, 350], [305, 350]];
  const colors = ['normal', 'red', 'teal', 'yellow', 'purple', 'blue'];
  const list = spots.map(([x, y], i) => C.packTurtle(C.makeTurtle({
    name: k === 'party' ? `Dancer ${i + 1}` : STAGES[i][0], x, y, a: -Math.PI / 2, growth: 0.45, morph: { color: colors[i] }, tricks: k === 'party' ? { dance: 5 } : {},
    st: { hunger: 99, thirst: 99, happy: 80, clean: 100, health: 100, social: 90, energy: 95, warm: 95 },
  })));
  C.loadWorld([{ name: 'Tricks', t: Date.now(), turtles: list, sel: 0, poops: [], level: 1, foods: [], up: {}, objs: [], plots: [], ground: {}, bowlPos: { x: 187, y: 110 } }], 0, {});
  C.setPicked(false); C.setHour(12);
  C.cam.z = Math.min(innerWidth / 360, (innerHeight - 170) / 460);
  C.cam.x = C.YW / 2; C.cam.y = 130 + innerHeight / 2 / C.cam.z; C.clampCam();
  for (const t of C.turtles) { t.idleT = 999; t.traits.friendly = 0.6; }
  document.querySelector('#demo p').textContent = SHOWS[k].say;
  document.querySelector('#demo .stages').hidden = k === 'party';
  document.querySelectorAll('#demo button').forEach(b => b.classList.toggle('on', b.dataset.k === k));
  timer = performance.now() + 700;
}
function tick() {
  const T = C.turtles;
  document.querySelector('#demo .stages').style.width = `${352 * C.cam.z}px`; // each label under its turtle
  if (T.some(t => t.trick)) {
    for (const t of T) { // nobody here needs praising, so beginners don't wait for it
      t.st.energy = 95;
      if (t.trick) t.trick.tryout = false;
    }
    timer = performance.now() + 1500; return;
  }
  if (performance.now() < timer) return;
  if (kind === 'party') window.turtle.doTrick(T[0], 'dance', 5);
  else T.forEach((t, i) => window.turtle.doTrick(t, kind, STAGES[i][1]));
}
export function start(c) {
  C = c;
  document.head.insertAdjacentHTML('beforeend', `<style>
    #hud, #stage, #stars, #menu-wrap, #tools { display: none !important }
    #demo { position: fixed; z-index: 15; left: 0; right: 0; bottom: 0; padding: 10px 8px calc(14px + env(safe-area-inset-bottom)); background: #1c2a14f2; color: #fff; text-align: center; font: 15px system-ui }
    #demo p { margin: 0 0 10px; min-height: 2.6em; line-height: 1.3 }
    #demo div { display: flex; gap: 6px; justify-content: center; flex-wrap: wrap }
    #demo .stages span { flex: 1 }
    #demo .stages { gap: 0 !important; flex-wrap: nowrap !important; margin: 0 auto 6px; font-weight: bold; color: #b8f08c }
    #demo .stages[hidden] { display: none }
    #demo button { border: 0; border-radius: 12px; padding: 10px; font: bold 13px system-ui; background: #ffffff26; color: #fff; cursor: pointer }
    #demo button.on { background: #ffd84a; color: #2c3320 }
    #hint { bottom: auto !important; top: 14px }</style>`);
  document.body.insertAdjacentHTML('beforeend', `<div id="demo"><div class="stages">${STAGES.map(([n]) => `<span>${n}</span>`).join('')}</div><p></p><div class="pick">${Object.entries(SHOWS).map(([k, h]) => `<button data-k="${k}">${h.btn}</button>`).join('')}</div></div>`);
  document.querySelector('#demo .pick').addEventListener('click', e => { if (e.target.dataset.k) scene(e.target.dataset.k); });
  C.setClean(true);
  scene('twirl');
  setInterval(tick, 50);
}
