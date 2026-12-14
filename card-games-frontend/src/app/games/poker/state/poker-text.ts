/** Tekstet shqip të Pokerit: emrat e letrave, raundet, pot-et dhe historia e dorës. */
import { Card, SUIT_SYMBOL, rankLabel } from '../../../models/card.model';
import { BotLevel } from '../bots/types';
import { LogEntry, Street } from '../engine/types';

export const LEVEL_NAME: Record<BotLevel, string> = {
  easy: 'Lehtë',
  medium: 'Mesatar',
  hard: 'Vështirë',
};

export const STREET_NAME: Record<Street, string> = {
  PREFLOP: 'Para flop-it',
  FLOP: 'Flop',
  TURN: 'Turn',
  RIVER: 'River',
  SHOWDOWN: 'Hapen letrat',
  HAND_END: 'Fundi i dorës',
};

const RANK_NAME: Record<number, string> = { 11: 'Fant', 12: 'Çupë', 13: 'Mbret', 14: 'As' };
const SUIT_NAME: Record<string, string> = {
  MAC: 'maç',
  ZEMER: 'zemër',
  ROMB: 'romb',
  SPATHI: 'spathi',
};

/** Për lexuesit e ekranit: "As maç" */
export const cardName = (card: Card) =>
  `${RANK_NAME[card.rank] ?? card.rank} ${SUIT_NAME[card.suit]}`;

export const cardsText = (cards: readonly Card[]) =>
  cards.map((c) => `${rankLabel(c.rank)}${SUIT_SYMBOL[c.suit]}`).join(' ');

export function potName(index: number, count: number): string {
  if (count === 1) return 'Pot-i';
  if (index === 0) return 'Pot-i kryesor';
  return count === 2 ? 'Side pot' : `Side pot ${index}`;
}

/** [veta e tretë, veta e dytë] */
const VERB: Record<string, [string, string]> = {
  fold: ['hoqi dorë', 'hoqe dorë'],
  check: ['kaloi', 'kalove'],
  call: ['pagoi', 'pagove'],
  bet: ['vuri bast', 'vure bast'],
  raise: ['rriti në', 'rrite në'],
  allIn: ['shkoi all-in me', 'shkove all-in me'],
  blind: ['vuri', 'vure'],
  return: ['mori mbrapsht', 'more mbrapsht'],
  win: ['fitoi', 'fitove'],
};

export interface LogContext {
  names: Record<string, string>;
  humanId: string;
  potCount: number;
}

export function logText(entry: LogEntry, { names, humanId, potCount }: LogContext): string {
  if (entry.type === 'street') return `${STREET_NAME[entry.street]}: ${cardsText(entry.cards)}`;

  const you = entry.playerId === humanId;
  const who = names[entry.playerId];
  const verb = (name: string) => VERB[name][you ? 1 : 0];

  switch (entry.type) {
    case 'blind':
      return `${who} ${verb('blind')} ${entry.blind} blind ${entry.amount}`;
    case 'return':
      return `${who} ${verb('return')} ${entry.amount}`;
    case 'win': {
      const pot = potCount > 1 ? ` (${potName(entry.pot, potCount).toLowerCase()})` : '';
      return `${who} ${verb('win')} ${entry.amount}${pot}`;
    }
    case 'action': {
      const amount = entry.action === 'fold' || entry.action === 'check' ? '' : ` ${entry.amount}`;
      const allIn = entry.allIn && entry.action !== 'allIn' ? ' (all-in)' : '';
      return `${who} ${verb(entry.action)}${amount}${allIn}`;
    }
  }
}
