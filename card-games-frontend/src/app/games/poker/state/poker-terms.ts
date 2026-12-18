/**
 * Fjalori i vetëm i termave të pokerit dhe i tekstit brenda tavolinës (anglisht).
 * Asnjë komponent s'ka tekst të shkruar vetë: gjithçka që sheh lojtari në tavolinë vjen nga këtu
 * ose nga funksionet e `poker-text` dhe `hand-text`. Projekti s'ka i18n, ndaj termat janë konstante.
 * Menutë jashtë tavolinës (zgjedhjet para lojës, "← Lojërat") mbeten në gjuhën e faqes.
 */
import { Card, parseCardLabel } from '../../../models/card.model';
import { BotLevel } from '../bots/types';
import { HandCategory, Street } from '../engine/types';

/** Termat e pokerit: forma të detyrueshme, përdoren saktësisht kështu */
export const TERMS = {
  fold: 'Fold',
  check: 'Check',
  call: 'Call',
  bet: 'Bet',
  raise: 'Raise',
  raiseTo: 'Raise to',
  allIn: 'All-in',

  dealer: 'Dealer',
  smallBlind: 'Small Blind',
  bigBlind: 'Big Blind',

  pot: 'Pot',
  mainPot: 'Main Pot',
  sidePot: 'Side Pot',
  splitPot: 'Split Pot',

  stack: 'Stack',
  chips: 'Chips',
  blinds: 'Blinds',
  blindsUp: 'Blinds Up',
  holeCards: 'Hole Cards',
  board: 'Board',
  kicker: 'Kicker',
  muck: 'Muck',
  show: 'Show',
  timeBank: 'Time Bank',
  sittingOut: 'Sitting Out',
  eliminated: 'Eliminated',
  winner: 'Winner',
  newHand: 'New Hand',
  handRankings: 'Hand Rankings',
} as const;

/** Shkurtesat mbi ulëse: Dealer (D), Small Blind (SB), Big Blind (BB) */
export const POSITION = {
  dealer: { code: 'D', name: TERMS.dealer },
  smallBlind: { code: 'SB', name: TERMS.smallBlind },
  bigBlind: { code: 'BB', name: TERMS.bigBlind },
} as const;

export const STREET_NAME: Record<Street, string> = {
  PREFLOP: 'Pre-flop',
  FLOP: 'Flop',
  TURN: 'Turn',
  RIVER: 'River',
  SHOWDOWN: 'Showdown',
  HAND_END: 'Hand Over',
};

/** Emri i kategorisë së dorës, sipas `HandCategory` (nga më e dobëta te më e forta) */
export const HAND_NAME: Record<HandCategory, string> = {
  0: 'High Card',
  1: 'One Pair',
  2: 'Two Pair',
  3: 'Three of a Kind',
  4: 'Straight',
  5: 'Flush',
  6: 'Full House',
  7: 'Four of a Kind',
  8: 'Straight Flush',
};
export const ROYAL_FLUSH = 'Royal Flush';

/** [njëjës, shumës] — shumësi shkruhet i plotë, sepse "Six" bën "Sixes" */
const RANK_NAME: Record<number, [string, string]> = {
  2: ['Two', 'Twos'],
  3: ['Three', 'Threes'],
  4: ['Four', 'Fours'],
  5: ['Five', 'Fives'],
  6: ['Six', 'Sixes'],
  7: ['Seven', 'Sevens'],
  8: ['Eight', 'Eights'],
  9: ['Nine', 'Nines'],
  10: ['Ten', 'Tens'],
  11: ['Jack', 'Jacks'],
  12: ['Queen', 'Queens'],
  13: ['King', 'Kings'],
  14: ['Ace', 'Aces'],
};
export const rankName = (rank: number): string => RANK_NAME[rank][0];
export const rankPlural = (rank: number): string => RANK_NAME[rank][1];

export const SUIT_NAME: Record<string, string> = {
  MAC: 'Spades',
  ZEMER: 'Hearts',
  ROMB: 'Diamonds',
  SPATHI: 'Clubs',
};

/** Niveli i bot-eve siç shfaqet në kokën e tavolinës */
export const LEVEL_NAME: Record<BotLevel, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
};

/** Pjesa tjetër e tekstit brenda tavolinës */
export const TABLE_TEXT = {
  you: 'You',
  newGame: 'New Game',
  hand: (n: number) => `Hand ${n}`,
  dealing: 'Dealing…',
  thinking: (name: string) => `${name} is thinking…`,
  thinkingStatus: 'Thinking…',
  yourTurn: 'Your turn',
  yourActions: 'Your actions',
  amountSlider: 'Bet amount slider',
  amount: 'Amount',
  handHistory: 'Hand History',
  folded: 'Folded',
  faceDownCard: 'Face-down card',
  inWinningHand: 'part of the winning hand',
  chipsLabel: 'chips',
  betLabel: 'bet',
  wonTheGame: 'Congratulations, you are the Winner! You have all the chips.',
  lostTheGame: 'You are Eliminated. You have no chips left.',
  statsSavedLocally: 'Stats were saved on this device and will be sent later.',
  close: 'Close',
} as const;

export const RANKINGS_TEXT = {
  title: TERMS.handRankings,
  intro: 'From the strongest hand to the weakest.',
  kicker:
    'A Kicker is the highest card outside your combination. It breaks the tie when two players have the same hand: One Pair, Queens with an Ace kicker beats One Pair, Queens with a King kicker.',
  splitPot:
    'If the best five-card hands are exactly equal, the pot is split equally between the winners. Suits never break a tie, and an odd chip goes to the winner closest to the left of the Dealer.',
} as const;

export interface RankingRow {
  name: string;
  summary: string;
  example: Card[];
  /** Sa letra të para formojnë dorën; të tjerat janë kicker-a */
  made: number;
}

const row = (name: string, summary: string, cards: string, made = 5): RankingRow => ({
  name,
  summary,
  example: cards.split(' ').map(parseCardLabel),
  made,
});

/** 10 kategoritë nga më e forta, me një shembull letrash për secilën */
export const RANKING_ROWS: readonly RankingRow[] = [
  row(ROYAL_FLUSH, 'A-K-Q-J-10 of the same suit', 'A♠ K♠ Q♠ J♠ 10♠'),
  row(HAND_NAME[8], 'Five cards in a row, all of the same suit', '9♥ 8♥ 7♥ 6♥ 5♥'),
  row(HAND_NAME[7], 'Four cards of the same rank', '8♠ 8♥ 8♦ 8♣ K♠', 4),
  row(HAND_NAME[6], 'Three of one rank and two of another', 'K♠ K♥ K♦ 7♣ 7♠'),
  row(HAND_NAME[5], 'Five cards of the same suit', 'A♦ J♦ 8♦ 5♦ 2♦'),
  row(HAND_NAME[4], 'Five cards in a row, any suits', '10♣ 9♦ 8♠ 7♥ 6♣'),
  row(HAND_NAME[3], 'Three cards of the same rank', '8♠ 8♥ 8♦ A♣ 4♠', 3),
  row(HAND_NAME[2], 'Two different pairs', 'A♠ A♦ 5♥ 5♣ K♦', 4),
  row(HAND_NAME[1], 'Two cards of the same rank', 'Q♠ Q♦ A♣ 9♥ 4♠', 2),
  row(HAND_NAME[0], 'None of the above: the highest card plays', 'A♠ J♦ 8♣ 5♥ 3♦', 1),
];

const chipsFormat = new Intl.NumberFormat('en-US');
/** Çipat me presje për mijëshet: 1,250 */
export const formatChips = (amount: number): string => chipsFormat.format(amount);
