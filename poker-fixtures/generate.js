// Gjeneron poker-fixtures/*.json duke ekzekutuar motorin TypeScript (referenca) si është.
// Përdorim (nga rrënja e repos, pasi ke bërë 'npm install' te card-games-frontend):
//   node poker-fixtures/generate.js
// Motori Java kontrollohet me të njëjtat skedarë (EngineParityTest), dhe motori TypeScript me
// engine-parity.spec.ts: ndryshimi i një rregulli në njërin e prish testin e tjetrit.
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FRONT = path.join(ROOT, 'card-games-frontend');
const SRC = path.join(FRONT, 'src', 'app');
const OUT = path.join(os.tmpdir(), 'poker-fixtures-ts');
const ts = require(path.join(FRONT, 'node_modules', 'typescript'));

// ---- transpilo motorin në CommonJS, me të njëjtën strukturë dosjesh
const FILES = [
  'models/card.model.ts',
  'games/sudoku/engine/rng.ts',
  'games/poker/engine/deck.ts',
  'games/poker/engine/evaluator.ts',
  'games/poker/engine/pots.ts',
  'games/poker/engine/table.ts',
  'games/poker/engine/types.ts',
];
fs.rmSync(OUT, { recursive: true, force: true });
for (const file of FILES) {
  const code = fs.readFileSync(path.join(SRC, file), 'utf8');
  const js = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const target = path.join(OUT, file.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, js);
}
const engine = (name) => require(path.join(OUT, 'games/poker/engine', name));
const { evaluate } = engine('evaluator.js');
const { fullDeck, shuffledDeck, seededRandomInt } = engine('deck.js');
const T = engine('table.js');

// ---- letrat si tekst: "As Kd"
const R = '23456789TJQKA';
const SUIT_LETTER = { MAC: 's', ZEMER: 'h', ROMB: 'd', SPATHI: 'c' };
const LETTER_SUIT = { s: 'MAC', h: 'ZEMER', d: 'ROMB', c: 'SPATHI' };
const txt = (c) => R[c.rank - 2] + SUIT_LETTER[c.suit];
const parse = (t) => ({ rank: R.indexOf(t[0]) + 2, suit: LETTER_SUIT[t[1]] });
const cards = (s) => s.split(' ').filter(Boolean).map(parse);
const line = (list) => list.map(txt).join(' ');
const completeDeck = (prefix) => [
  ...prefix,
  ...fullDeck().filter((c) => !prefix.some((p) => p.rank === c.rank && p.suit === c.suit)),
];

// =====================================================================  evaluator
const handTexts = [
  'As Kd 9h 7c 5s 3d 2h', 'As Kd 9h 7c 5s', 'As Kd 9h 7c 5s 3d', 'Ks Qd 9h 7c 5s 3d 2h',
  'Qs Qd 9h 7c 5s 3d 2h', 'Qs Qd Ah 9c 5s 3d 2h', 'Qh Qc Kh 9d 5d 3c 2d', 'Qs Qd 9h 7c 5s',
  'As Ad 9h 9c 5s 3d 2h', 'As Ad 5h 5c Ks 3d 2h', 'As Ad 9h 9c 5s 5d 2h', 'Ks Kd 9h 9c 5s 5d Qh',
  '8s 8d 8h Kc 5s 3d 2h', '8s 8d 8h Kc As 3d 2h', '8s 8d 8h 7c 7s 3d 2h',
  '9s 8d 7h 6c 5s 2d Kh', '9s 8d 7h 6c 5s 4d 3h', 'As Kd Qh Jc Ts 2d 3h', 'As 2d 3h 4c 5s Kd 9h',
  'As 2d 3h 4c 5s 6d 7h', '6s 6d 7h 8c 9s Td Jh', '2s 3d 4h 5c 6s 6d 6h',
  'As Js 9s 7s 5s 3d 2h', 'As Js 9s 7s 5s 3s 2s', 'Ks Js 9s 7s 5s Ad 2d', '2d 4d 6d 8d Td Jd Kd',
  'Ks Kd Kh 7c 7s 3d 2h', 'Ks Kd Kh 7c 7s 7d 2h', 'Ks Kd Kh Qc Qs Qd 2h', '2s 2d 2h 3c 3s 3d 3h',
  'Js Jd Jh Jc 5s 3d 2h', 'Js Jd Jh Jc As Ad Ah', '6s 6d 6h 6c 2s 3d 9h', '2s 2d 2h 2c As Ks Qs',
  '9s 8s 7s 6s 5s Ad Ah', '9s 8s 7s 6s 5s 4s 3s', 'As 2s 3s 4s 5s Kd 9h', 'As 2s 3s 4s 5s 6s 7s',
  'As Ks Qs Js Ts 3d 2h', 'As Ks Qs Js Ts 9s 8s', '5s 4s 3s 2s Ad Ah Kd', 'Ah Kh Qh Jh Th 9d 9c',
  'Ts 9s 8s 7s 6s Ts Td', '3h 3d 3c 9h 9d 9c Ah', '7s 7d 5h 5c 3s 3d 2h', 'As Ad Ah Ac Kd Kh Ks',
];
const hands = [];
const addHand = (list) => {
  const h = evaluate(list);
  hands.push({ cards: line(list), category: h.category, score: h.score, best: line(h.cards) });
};
for (const t of handTexts) addHand(cards(t));
for (let seed = 1; seed <= 400; seed++) {
  const deck = shuffledDeck(seededRandomInt(seed));
  addHand(deck.slice(0, 5 + (seed % 3)));
  addHand(deck.slice(7, 14));
}
const byCategory = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((c) => hands.filter((h) => h.category === c).length);
console.log('evaluator hands', hands.length, 'per category', byCategory.join(','));

// =====================================================================  skenarët
const ids = (n) => Array.from({ length: n }, (_, i) => `p${i}`);
const scenarios = [];

/** holes: id -> "As Ks"; board: "2c 7d 9h Td 3s"; kthen prefiksin e dekut sipas radhës së ndarjes */
function dealPrefix(table, holes, board) {
  const probe = T.startHand(table, fullDeck());
  const n = probe.players.length;
  const order = [];
  for (let i = 1; i <= n; i++) {
    const seat = (probe.button + i) % n;
    if (table.players[seat].stack > 0) order.push(seat);
  }
  const dealt = order.map((seat) => cards(holes[table.players[seat].id]));
  return [...dealt.map((h) => h[0]), ...dealt.map((h) => h[1]), ...cards(board)];
}

function run(def) {
  const seatList = ids(def.seats).map((id, i) => ({ id, name: `P${i}`, isHuman: false }));
  const config = def.config ?? { smallBlind: 5, bigBlind: 10, startingStack: 1000 };
  let t = T.createTable(seatList, config, def.firstButton ?? 0);
  (def.stacks ?? []).forEach((stack, i) => (t.players[i].stack = stack));
  const steps = [];
  const snapshot = () => {
    const actor = t.toAct === null ? null : t.players[t.toAct].id;
    return {
      states: [T.getPublicState(t, 'p0'), T.getPublicState(t, 'p1')],
      valid: actor === null ? null : T.getValidActions(t, actor),
    };
  };
  for (const step of def.steps) {
    const out = { op: step.op };
    let failed = false;
    try {
      if (step.op === 'start') {
        const prefix = dealPrefix(t, step.holes, step.board);
        out.deck = line(prefix);
        t = T.startHand(t, completeDeck(prefix));
      } else if (step.op === 'act') {
        out.who = step.who;
        out.action = step.action;
        t = T.applyAction(t, step.who, step.action);
      } else if (step.op === 'advance') {
        t = T.advance(t);
      }
    } catch (e) {
      failed = true;
    }
    if (failed !== !!step.error) {
      throw new Error(`${def.name}: step ${JSON.stringify(step)} ${failed ? 'failed' : 'did not fail'}`);
    }
    if (step.error) out.error = true;
    if (step.op === 'start' && step.error) out.deck = line(fullDeck().slice(0, 12));
    out.expect = snapshot();
    steps.push(out);
  }
  scenarios.push({
    name: def.name,
    seats: def.seats,
    stacks: def.stacks ?? [],
    config,
    firstButton: def.firstButton ?? 0,
    steps,
  });
}

const act = (who, type, amount) => ({ op: 'act', who, action: amount === undefined ? { type } : { type, amount } });
const bad = (who, type, amount) => ({ ...act(who, type, amount), error: true });
const adv = { op: 'advance' };

run({
  name: 'heads-up: the dealer folds before the flop',
  seats: 2,
  steps: [
    { op: 'start', holes: { p0: 'As Ks', p1: '2d 7c' }, board: 'Qs Jh 3d 9c 4h' },
    act('p0', 'fold'),
  ],
});

run({
  name: 'heads-up: check down to a showdown, the higher pair wins',
  seats: 2,
  steps: [
    { op: 'start', holes: { p0: 'Ah Kd', p1: 'Qs Qd' }, board: '2c 7d 9h Ts 3s' },
    act('p0', 'call'),
    act('p1', 'check'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    act('p1', 'bet', 20),
    act('p0', 'call'),
    adv,
    act('p1', 'check'),
    act('p0', 'bet', 50),
    act('p1', 'call'),
    adv,
    adv,
  ],
});

run({
  name: 'three players: raise, re-raise, fold and the minimum raise',
  seats: 3,
  steps: [
    { op: 'start', holes: { p0: 'Ah Ad', p1: 'Kc Qc', p2: '7s 2d' }, board: 'Ac 9d 4h Js 3c' },
    bad('p1', 'call'),
    bad('p0', 'raise', 19),
    act('p0', 'raise', 30),
    bad('p1', 'raise', 49),
    act('p1', 'raise', 90),
    act('p2', 'fold'),
    act('p0', 'call'),
    adv,
    act('p1', 'bet', 100),
    act('p0', 'raise', 250),
    act('p1', 'call'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    adv,
  ],
});

run({
  name: 'three players all-in with a main pot and a side pot',
  seats: 3,
  stacks: [300, 800, 1000],
  steps: [
    { op: 'start', holes: { p0: 'As Ad', p1: 'Kc Kd', p2: 'Qc Qd' }, board: '2h 5s 9c Js 3d' },
    act('p0', 'allIn'),
    act('p1', 'allIn'),
    act('p2', 'call'),
    adv,
    adv,
    adv,
    adv,
    adv,
  ],
});

run({
  name: 'heads-up: the part of a bet nobody called goes back',
  seats: 2,
  stacks: [500, 1000],
  steps: [
    { op: 'start', holes: { p0: 'Jc Jd', p1: 'Ah Kh' }, board: '2c 7d 9h Ts 3s' },
    act('p0', 'raise', 100),
    act('p1', 'allIn'),
    act('p0', 'call'),
    adv,
    adv,
    adv,
    adv,
    adv,
  ],
});

run({
  name: 'three players: the board plays, odd chip goes first left of the button',
  seats: 3,
  config: { smallBlind: 5, bigBlind: 11, startingStack: 1000 },
  steps: [
    { op: 'start', holes: { p0: 'Ah 2c', p1: 'Ad 3c', p2: '2d 2h' }, board: 'Ts 9d 8c 7h 6s' },
    act('p0', 'call'),
    act('p1', 'call'),
    act('p2', 'check'),
    adv,
    act('p1', 'bet', 11),
    act('p2', 'fold'),
    act('p0', 'call'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    adv,
  ],
});

run({
  name: 'a short stack posts a partial big blind',
  seats: 3,
  stacks: [1000, 1000, 6],
  steps: [
    { op: 'start', holes: { p0: 'Ah Kd', p1: 'Qs Qd', p2: '9c 8c' }, board: '2c 7d Jh Ts 3s' },
    act('p0', 'call'),
    act('p1', 'call'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    adv,
  ],
});

run({
  name: 'a short all-in does not reopen the raising',
  seats: 3,
  stacks: [1000, 1000, 45],
  steps: [
    { op: 'start', holes: { p0: 'Ah Kd', p1: 'Qs Qd', p2: '9c 8c' }, board: '2c 7d Jh Ts 3s' },
    act('p0', 'raise', 30),
    act('p1', 'call'),
    act('p2', 'allIn'),
    bad('p0', 'raise', 100),
    bad('p0', 'allIn'),
    act('p0', 'call'),
    act('p1', 'call'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    act('p1', 'check'),
    act('p0', 'check'),
    adv,
    adv,
  ],
});

run({
  name: 'the wheel beats a pair, and the game is over when one player has all the chips',
  seats: 2,
  stacks: [100, 100],
  steps: [
    { op: 'start', holes: { p0: 'Ks Kh', p1: 'As 2d' }, board: '3c 4h 5s Qd 9c' },
    act('p0', 'allIn'),
    act('p1', 'call'),
    adv,
    adv,
    adv,
    adv,
    adv,
    { op: 'start', holes: { p0: 'Ks Kh', p1: 'As 2d' }, board: '3c 4h 5s Qd 9c', error: true },
  ],
});

run({
  name: 'a busted player is skipped and the blinds become heads-up',
  seats: 3,
  stacks: [1000, 1000, 20],
  steps: [
    { op: 'start', holes: { p0: 'Ah Ad', p1: 'Kc Qc', p2: '7s 2d' }, board: 'Ac 9d 4h Js 3c' },
    act('p0', 'raise', 40),
    act('p1', 'fold'),
    act('p2', 'allIn'),
    adv,
    adv,
    adv,
    adv,
    adv,
    { op: 'start', holes: { p0: 'Th 9h', p1: 'Kd Kh' }, board: '2c 7d 8h 3s 4d' },
    act('p1', 'call'),
    act('p0', 'check'),
    adv,
    act('p0', 'bet', 30),
    act('p1', 'fold'),
  ],
});

run({
  name: 'refused actions leave the table as it was',
  seats: 2,
  steps: [
    { op: 'start', holes: { p0: 'Ah Kd', p1: 'Qs Qd' }, board: '2c 7d 9h Ts 3s' },
    bad('p1', 'check'),
    bad('p0', 'check'),
    bad('p0', 'bet', 20),
    bad('p0', 'raise', 19),
    bad('p0', 'raise', 1001),
    bad('p0', 'raise'),
    { ...adv, error: true },
    { op: 'start', holes: { p0: 'Ah Kd', p1: 'Qs Qd' }, board: '2c 7d 9h Ts 3s', error: true },
    act('p0', 'raise', 30),
    bad('p1', 'bet', 100),
    bad('p1', 'raise', 49),
    act('p1', 'call'),
    adv,
    bad('p0', 'call'),
    act('p1', 'bet', 10),
    act('p0', 'fold'),
  ],
});

fs.mkdirSync(path.join(ROOT, 'poker-fixtures'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'poker-fixtures', 'evaluator-hands.json'), JSON.stringify(hands, null, 0).replace(/\},\{/g, '},\n{') + '\n');
fs.writeFileSync(path.join(ROOT, 'poker-fixtures', 'engine-scenarios.json'), JSON.stringify(scenarios).replace(/\},\{"op"/g, '},\n{"op"').replace(/\},\{"name"/g, '},\n\n{"name"') + '\n');
console.log('scenarios', scenarios.length, scenarios.map((s) => s.steps.length).join(','));
