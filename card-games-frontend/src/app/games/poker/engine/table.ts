/**
 * Rrjedha e lojës si funksione të pastra: çdo veprim kthen një tavolinë të re.
 *
 * startHand → PREFLOP → applyAction… → (toAct = null) → advance → FLOP → … → RIVER → advance →
 * SHOWDOWN → advance → HAND_END. Kur mbetet vetëm një lojtar, dora shkon drejt te HAND_END.
 * advance është veç, që ndërfaqja ta caktojë vetë ritmin (edhe kur të gjithë janë all-in).
 *
 * Ndërfaqja dhe bot-et shohin vetëm getPublicState dhe getValidActions.
 */
import { Card } from '../../../models/card.model';
import { shuffledDeck } from './deck';
import { evaluate, handName } from './evaluator';
import { buildPots, splitPot } from './pots';
import {
  Action,
  Player,
  PublicState,
  Seat,
  ShownHand,
  Street,
  Table,
  TableConfig,
  ValidActions,
} from './types';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

const inHand = (p: Player) => p.holeCards.length > 0;
const isLive = (p: Player) => inHand(p) && !p.folded;
const canAct = (p: Player) => isLive(p) && p.stack > 0;

/** Ulësja e parë pas `from` (në drejtim orar) që plotëson kushtin; vetë `from` kontrollohet e fundit */
function nextSeat(table: Table, from: number, matches: (seat: number) => boolean): number | null {
  const n = table.players.length;
  for (let i = 1; i <= n; i++) {
    const seat = (from + i + n) % n;
    if (matches(seat)) return seat;
  }
  return null;
}

export function createTable(seats: readonly Seat[], config: TableConfig, firstButton = 0): Table {
  const { smallBlind, bigBlind, startingStack } = config;
  if (seats.length < MIN_PLAYERS || seats.length > MAX_PLAYERS) {
    throw new Error(`Tavolina ka nga ${MIN_PLAYERS} deri në ${MAX_PLAYERS} lojtarë.`);
  }
  if (new Set(seats.map((s) => s.id)).size !== seats.length) {
    throw new Error('Çdo lojtar duhet të ketë id të vetën.');
  }
  if (![smallBlind, bigBlind, startingStack].every((v) => Number.isInteger(v) && v > 0)) {
    throw new Error('Blinds dhe stack-u duhet të jenë numra të plotë pozitivë.');
  }
  if (smallBlind > bigBlind) throw new Error("Small blind s'mund të jetë më i madh se big blind.");

  return {
    config: { ...config },
    players: seats.map((seat) => ({
      id: seat.id,
      name: seat.name,
      isHuman: seat.isHuman,
      stack: startingStack,
      holeCards: [],
      bet: 0,
      committed: 0,
      folded: false,
      actedAtBet: null,
    })),
    handNumber: 0,
    button: firstButton - 1,
    smallBlindSeat: -1,
    bigBlindSeat: -1,
    street: 'HAND_END',
    board: [],
    deck: [],
    toAct: null,
    currentBet: 0,
    minRaise: bigBlind,
    result: null,
    log: [],
  };
}

/** Loja mbaron kur lojtari njerëzor eliminohet ose vetëm një lojtar ka çipa */
export function isGameOver(table: Table): boolean {
  if (table.street !== 'HAND_END') return false;
  const humanOut = table.players.some((p) => p.isHuman && p.stack === 0);
  return humanOut || table.players.filter((p) => p.stack > 0).length < MIN_PLAYERS;
}

export function startHand(table: Table, deck: readonly Card[] = shuffledDeck()): Table {
  if (table.street !== 'HAND_END') throw new Error("Dora aktuale s'ka mbaruar ende.");
  if (isGameOver(table)) throw new Error('Loja ka mbaruar.');

  const t = structuredClone(table);
  t.deck = structuredClone(deck) as Card[];
  t.handNumber++;
  t.board = [];
  t.result = null;
  t.log = [];
  for (const p of t.players) {
    p.holeCards = [];
    p.bet = 0;
    p.committed = 0;
    p.folded = false;
    p.actedAtBet = null;
  }

  // butoni kalon te lojtari tjetër që ka ende çipa
  const hasChips = (seat: number) => t.players[seat].stack > 0;
  t.button = nextSeat(t, t.button, hasChips)!;
  const headsUp = t.players.filter((p) => p.stack > 0).length === 2;
  t.smallBlindSeat = headsUp ? t.button : nextSeat(t, t.button, hasChips)!;
  t.bigBlindSeat = nextSeat(t, t.smallBlindSeat, hasChips)!;

  // dy raunde me nga një letër, duke nisur majtas butonit
  const order: number[] = [];
  for (let i = 1; i <= t.players.length; i++) {
    const seat = (t.button + i) % t.players.length;
    if (hasChips(seat)) order.push(seat);
  }
  for (let round = 0; round < 2; round++) {
    for (const seat of order) t.players[seat].holeCards.push(t.deck.shift()!);
  }

  postBlind(t, t.smallBlindSeat, t.config.smallBlind, 'small');
  postBlind(t, t.bigBlindSeat, t.config.bigBlind, 'big');

  t.street = 'PREFLOP';
  // edhe kur big blind-i s'ka çipa të mjaftueshëm, të tjerët duhet ta barazojnë të plotin
  t.currentBet = t.config.bigBlind;
  t.minRaise = t.config.bigBlind;
  t.toAct = nextSeat(t, t.bigBlindSeat, (seat) => needsAction(t, seat));
  if (t.toAct === null) returnUncalledBet(t);
  return t;
}

function pay(player: Player, amount: number): number {
  const paid = Math.min(amount, player.stack);
  player.stack -= paid;
  player.bet += paid;
  player.committed += paid;
  return paid;
}

function postBlind(t: Table, seat: number, amount: number, blind: 'small' | 'big'): void {
  const player = t.players[seat];
  t.log.push({ type: 'blind', playerId: player.id, amount: pay(player, amount), blind });
}

/** Sa duhet të shtojë ky lojtar për të qëndruar në dorë */
function toCall(table: Table, seat: number): number {
  const others = table.players.filter((p, i) => i !== seat && isLive(p));
  // kur të gjithë të tjerët janë all-in, mjafton të barazohet all-in-i më i madh
  const target = others.some(canAct) ? table.currentBet : Math.max(0, ...others.map((p) => p.bet));
  return Math.max(0, target - table.players[seat].bet);
}

function needsAction(table: Table, seat: number): boolean {
  const player = table.players[seat];
  if (!canAct(player)) return false;
  if (toCall(table, seat) > 0) return true;
  return player.actedAtBet === null && table.players.some((p, i) => i !== seat && canAct(p));
}

export function getValidActions(table: Table, playerId: string): ValidActions | null {
  const seat = table.toAct;
  if (seat === null || table.players[seat].id !== playerId) return null;

  const player = table.players[seat];
  const owed = toCall(table, seat);
  // pas një all-in-i më të vogël se raise-i i plotë, kush ka vepruar tashmë s'mund të rrisë sërish
  const reopened =
    player.actedAtBet === null || table.currentBet - player.actedAtBet >= table.minRaise;
  const opponentCanAnswer = table.players.some((p, i) => i !== seat && canAct(p));
  const canRaise = opponentCanAnswer && reopened && player.stack > owed;
  const max = player.bet + player.stack;
  const opening = table.currentBet === 0;

  return {
    fold: true,
    check: owed === 0,
    call: owed > 0 ? Math.min(owed, player.stack) : null,
    bet: canRaise && opening ? { min: Math.min(table.config.bigBlind, max), max } : null,
    raise:
      canRaise && !opening ? { min: Math.min(table.currentBet + table.minRaise, max), max } : null,
    allIn: canRaise || player.stack <= owed ? player.stack : null,
  };
}

function raiseTo(t: Table, total: number): void {
  const size = total - t.currentBet;
  if (size >= t.minRaise) t.minRaise = size;
  t.currentBet = total;
}

export function applyAction(table: Table, playerId: string, action: Action): Table {
  const valid = getValidActions(table, playerId);
  if (!valid) throw new Error('Nuk është radha e këtij lojtari.');
  const invalid = () => new Error(`Veprim i pavlefshëm: ${JSON.stringify(action)}`);

  const t = structuredClone(table);
  const seat = t.toAct!;
  const player = t.players[seat];
  let paid = 0;

  switch (action.type) {
    case 'fold':
      player.folded = true;
      break;
    case 'check':
      if (!valid.check) throw invalid();
      break;
    case 'call':
      if (valid.call === null) throw invalid();
      paid = pay(player, valid.call);
      break;
    case 'bet':
    case 'raise': {
      const range = action.type === 'bet' ? valid.bet : valid.raise;
      const { amount } = action;
      if (!range || !Number.isInteger(amount) || amount < range.min || amount > range.max) {
        throw invalid();
      }
      pay(player, amount - player.bet);
      raiseTo(t, player.bet);
      break;
    }
    case 'allIn':
      if (valid.allIn === null) throw invalid();
      paid = pay(player, valid.allIn);
      if (player.bet > t.currentBet) raiseTo(t, player.bet);
      break;
    default:
      throw invalid();
  }

  player.actedAtBet = t.currentBet;
  const amounts = {
    fold: 0,
    check: 0,
    call: paid,
    bet: player.bet,
    raise: player.bet,
    allIn: player.bet,
  };
  t.log.push({
    type: 'action',
    playerId,
    action: action.type,
    amount: amounts[action.type],
    allIn: player.stack === 0,
  });

  if (t.players.filter(isLive).length === 1) {
    returnUncalledBet(t);
    return finishHand(t, false);
  }
  t.toAct = nextSeat(t, seat, (s) => needsAction(t, s));
  if (t.toAct === null) returnUncalledBet(t);
  return t;
}

/** Pjesa e bastit më të lartë që s'e barazoi askush i kthehet vënësit */
function returnUncalledBet(t: Table): void {
  const [top, second] = [...t.players].sort((a, b) => b.bet - a.bet);
  const excess = top.bet - second.bet;
  if (excess <= 0) return;
  top.bet -= excess;
  top.committed -= excess;
  top.stack += excess;
  t.log.push({ type: 'return', playerId: top.id, amount: excess });
}

function deal(t: Table, street: Street, count: number): void {
  const cards = t.deck.splice(0, count);
  t.board.push(...cards);
  t.street = street;
  t.log.push({ type: 'street', street, cards });
}

/** Kalon te faza tjetër pasi raundi i basteve është mbyllur */
export function advance(table: Table): Table {
  if (table.toAct !== null || table.street === 'HAND_END') {
    throw new Error("Raundi i basteve s'është mbyllur.");
  }
  const t = structuredClone(table);
  for (const p of t.players) {
    p.bet = 0;
    p.actedAtBet = null;
  }
  t.currentBet = 0;
  t.minRaise = t.config.bigBlind;

  switch (t.street) {
    case 'PREFLOP':
      deal(t, 'FLOP', 3);
      break;
    case 'FLOP':
      deal(t, 'TURN', 1);
      break;
    case 'TURN':
      deal(t, 'RIVER', 1);
      break;
    case 'RIVER':
      t.street = 'SHOWDOWN';
      return t;
    default:
      return finishHand(t, true);
  }
  t.toAct = nextSeat(t, t.button, (seat) => needsAction(t, seat));
  return t;
}

function finishHand(t: Table, showdown: boolean): Table {
  const pots = buildPots(
    t.players.map((p) => ({ id: p.id, amount: p.committed, folded: !isLive(p) })),
  );

  const hands: Record<string, ShownHand> = {};
  const scores = new Map<string, number>();
  if (showdown) {
    for (const p of t.players.filter(isLive)) {
      const hand = evaluate([...p.holeCards, ...t.board]);
      scores.set(p.id, hand.score);
      hands[p.id] = { category: hand.category, name: handName(hand), cards: hand.cards };
    }
  }

  // radha majtas butonit vendos kujt i shkon çipi tek
  const n = t.players.length;
  const fromButton = Array.from({ length: n }, (_, i) => t.players[(t.button + 1 + i) % n]);

  const results = pots.map((pot, index) => {
    const contenders = fromButton.filter((p) => pot.eligible.includes(p.id)).map((p) => p.id);
    const best = Math.max(...contenders.map((id) => scores.get(id) ?? 0));
    const winners = contenders.filter((id) => (scores.get(id) ?? 0) === best);
    const shares = splitPot(pot.amount, winners);
    for (const p of t.players) {
      const share = shares[p.id];
      if (!share) continue;
      p.stack += share;
      t.log.push({ type: 'win', playerId: p.id, amount: share, pot: index });
    }
    return { ...pot, winners, shares };
  });

  for (const p of t.players) p.bet = 0;
  t.result = { showdown, pots: results, hands };
  t.street = 'HAND_END';
  t.toAct = null;
  return t;
}

/** Gjithçka që lojtari `playerId` ka të drejtë të dijë — asnjë letër e fshehur, asnjë dek */
export function getPublicState(table: Table, playerId: string): PublicState {
  const revealed = table.street === 'SHOWDOWN' || (table.result?.showdown ?? false);
  const pots =
    table.result?.pots.map(({ amount, eligible }) => ({ amount, eligible })) ??
    buildPots(
      table.players.map((p) => ({ id: p.id, amount: p.committed - p.bet, folded: !isLive(p) })),
    );

  return structuredClone({
    viewerId: playerId,
    config: table.config,
    players: table.players.map((p) => ({
      id: p.id,
      name: p.name,
      isHuman: p.isHuman,
      stack: p.stack,
      bet: p.bet,
      committed: p.committed,
      folded: p.folded,
      allIn: isLive(p) && p.stack === 0,
      inHand: inHand(p),
      holeCards: inHand(p) && (p.id === playerId || (revealed && !p.folded)) ? p.holeCards : null,
    })),
    handNumber: table.handNumber,
    button: table.button,
    smallBlindSeat: table.smallBlindSeat,
    bigBlindSeat: table.bigBlindSeat,
    street: table.street,
    board: table.board,
    toAct: table.toAct,
    currentBet: table.currentBet,
    minRaise: table.minRaise,
    pots,
    result: table.result,
    log: table.log,
  });
}
