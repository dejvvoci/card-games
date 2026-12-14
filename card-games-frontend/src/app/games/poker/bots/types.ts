import { RandomInt } from '../engine/deck';
import { PublicState, ValidActions } from '../engine/types';
import { PlayerProfile } from './profile';

export type BotLevel = 'easy' | 'medium' | 'hard';

export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'medium', 'hard'];

/** Sa punë lejohet të bëjë një bot për një vendim */
export interface Effort {
  simulations?: number;
  /** Koha pas së cilës simulimet ndalen, që ndërfaqja të mos ngrijë */
  budgetMs?: number;
  now?: () => number;
}

export interface BotInput {
  /** Vetëm ajo që ky bot ka të drejtë të dijë (getPublicState) */
  view: PublicState;
  valid: ValidActions;
  random: RandomInt;
  /** Si ka luajtur lojtari njerëzor deri tani, vetëm nga veprimet publike */
  human: PlayerProfile;
  effort?: Effort;
}
