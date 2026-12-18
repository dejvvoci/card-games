/**
 * Tekstet e tavolinës në anglisht që varen nga lojtarët dhe shumat: historia e dorës, emrat e
 * pot-eve dhe mesazhet e fitores. Termat vetë jetojnë te `poker-terms`; këtu vetëm bashkohen.
 */
import { Card, SUIT_SYMBOL, rankLabel } from '../../../models/card.model';
import { HandResult, LogEntry, PotResult, ShownHand } from '../engine/types';
import { describeHand, handScore } from './hand-text';
import { STREET_NAME, SUIT_NAME, TABLE_TEXT, TERMS, formatChips, rankName } from './poker-terms';

export interface TextContext {
  /** Emrat e lojtarëve sipas id-së */
  names: Record<string, string>;
  /** Kush po e lexon; për të tekstet flasin në vetën e dytë ("You raise to 40") */
  viewerId: string;
}

export interface LogContext extends TextContext {
  /** Sa pot-e pati dora: emri i pot-it shfaqet vetëm kur ka më shumë se një */
  potCount: number;
}

/** Për lexuesit e ekranit: "Ace of Spades" */
export const cardName = (card: Card): string => `${rankName(card.rank)} of ${SUIT_NAME[card.suit]}`;

/** "K♠ 7♦ 2♣" */
export const cardsText = (cards: readonly Card[]): string =>
  cards.map((c) => `${rankLabel(c.rank)}${SUIT_SYMBOL[c.suit]}`).join(' ');

/** Pot, Main Pot, Side Pot 1, Side Pot 2… */
export function potName(index: number, count: number): string {
  if (count === 1) return TERMS.pot;
  return index === 0 ? TERMS.mainPot : `${TERMS.sidePot} ${index}`;
}

/** Emri që shfaqet për një lojtar: unë jam gjithmonë "You", pa marrë parasysh emrin e ruajtur */
export function displayName(id: string, name: string, viewerId: string): string {
  return id === viewerId ? TABLE_TEXT.you : name;
}

/** "Alex", "Alex and Ben", "Alex, Ben and Cara" */
export function listNames(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** [veta e tretë, veta e dytë] */
const VERB = {
  fold: ['folds', 'fold'],
  check: ['checks', 'check'],
  call: ['calls', 'call'],
  bet: ['bets', 'bet'],
  raise: ['raises to', 'raise to'],
  allIn: ['is all-in', 'are all-in'],
  blind: ['posts', 'post'],
  win: ['wins', 'win'],
} as const;

export function logText(entry: LogEntry, { names, viewerId, potCount }: LogContext): string {
  if (entry.type === 'street') return `${STREET_NAME[entry.street]}: ${cardsText(entry.cards)}`;

  const you = entry.playerId === viewerId;
  const who = you ? TABLE_TEXT.you : names[entry.playerId];
  const verb = (name: keyof typeof VERB) => VERB[name][you ? 1 : 0];

  switch (entry.type) {
    case 'blind': {
      const blind = entry.blind === 'small' ? TERMS.smallBlind : TERMS.bigBlind;
      return `${who} ${verb('blind')} ${blind} ${formatChips(entry.amount)}`;
    }
    case 'return':
      return `Uncalled bet of ${formatChips(entry.amount)} returned to ${you ? 'you' : who}`;
    case 'win': {
      const pot = potCount > 1 ? ` (${potName(entry.pot, potCount)})` : '';
      return `${who} ${verb('win')} ${formatChips(entry.amount)}${pot}`;
    }
    case 'action': {
      const amount = formatChips(entry.amount);
      const detail =
        entry.action === 'fold' || entry.action === 'check'
          ? ''
          : entry.action === 'allIn'
            ? ` (${amount})`
            : ` ${amount}`;
      const allIn = entry.allIn && entry.action !== 'allIn' ? ' (all-in)' : '';
      return `${who} ${verb(entry.action)}${detail}${allIn}`;
    }
  }
}

export interface ResultLine {
  /** Pot-i që përshkruan; me të theksohen letrat fituese */
  pot: number;
  text: string;
}

/** Dora më e mirë që humbi në këtë pot, pra kundërshtari që mat kicker-in e fituesit */
function bestRival(result: HandResult, pot: PotResult): ShownHand | null {
  const rivals = pot.eligible
    .filter((id) => !pot.winners.includes(id) && result.hands[id])
    .map((id) => result.hands[id]);
  if (rivals.length === 0) return null;
  return rivals.reduce((best, hand) => (handScore(hand) > handScore(best) ? hand : best));
}

/** "600 each", ose "601 / 600" kur çipi tek e bën ndarjen të pabarabartë */
function sharesText(shares: readonly number[]): string {
  const [first] = shares;
  return shares.every((s) => s === first)
    ? `${formatChips(first)} each`
    : shares.map(formatChips).join(' / ');
}

/**
 * Një rresht për çdo pot:
 * - një pot: "Alex wins 1,200 with Full House, Kings full of Sevens", "Alex wins 300",
 *   "Split Pot: Alex and Ben both have Straight, Ten high (600 each)";
 * - disa pot-e: "Main Pot (900): Alex, Three of a Kind, Eights".
 */
export function resultLines(result: HandResult, { names, viewerId }: TextContext): ResultLine[] {
  const count = result.pots.length;
  return result.pots.map((pot, index) => {
    const winners = pot.winners.map((id) => (id === viewerId ? TABLE_TEXT.you : names[id]));
    const who = listNames(winners);
    const split = pot.winners.length > 1;
    const shares = pot.winners.map((id) => pot.shares[id]);
    const win = pot.winners[0] === viewerId ? 'win' : 'wins';
    const shown = result.hands[pot.winners[0]];
    const hand = result.showdown && shown ? describeHand(shown, bestRival(result, pot)) : null;

    if (count > 1) {
      const head = `${potName(index, count)} (${formatChips(pot.amount)}): `;
      if (!hand) return { pot: index, text: `${head}${who}` };
      const text = split
        ? `${head}${who} split, ${hand} (${sharesText(shares)})`
        : `${head}${who}, ${hand}`;
      return { pot: index, text };
    }

    if (!hand) return { pot: index, text: `${who} ${win} ${formatChips(pot.amount)}` };
    if (!split) {
      return { pot: index, text: `${who} ${win} ${formatChips(shares[0])} with ${hand}` };
    }
    const have = winners.length === 2 ? 'both have' : 'all have';
    return {
      pot: index,
      text: `${TERMS.splitPot}: ${who} ${have} ${hand} (${sharesText(shares)})`,
    };
  });
}
