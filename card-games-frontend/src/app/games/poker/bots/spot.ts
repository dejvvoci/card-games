/** Çfarë lexon një bot nga gjendja publike para se të vendosë, dhe veprimet ndihmëse. */
import { RandomInt } from '../engine/deck';
import { Action, PublicPlayer, PublicState } from '../engine/types';
import { readMoves } from './profile';
import { BotInput } from './types';

export interface Spot {
  me: PublicPlayer;
  /** Kundërshtarët që janë ende në dorë */
  opponents: PublicPlayer[];
  /** Të gjitha çipat në mes, edhe bastet e raundit */
  pot: number;
  /** Sa duhet të shtoj; 0 = mund të bëj check */
  toCall: number;
  preflop: boolean;
  /** Sa herë është rritur në këtë raund (blinds s'llogariten) */
  raises: number;
  /** Ku veproj pas flop-it: 0 = i pari, 1 = i fundit (pozicioni më i mirë) */
  position: number;
}

export function readSpot({ view, valid }: Pick<BotInput, 'view' | 'valid'>): Spot {
  const me = view.players.find((p) => p.id === view.viewerId)!;
  const round = view.log.filter((entry) => entry.type === 'street').length;
  return {
    me,
    opponents: view.players.filter((p) => p.id !== me.id && p.inHand && !p.folded),
    pot: view.players.reduce((sum, p) => sum + p.committed, 0),
    toCall: valid.call ?? 0,
    preflop: view.street === 'PREFLOP',
    raises: readMoves(view.log).filter((m) => m.round === round && m.kind === 'raise').length,
    position: positionOf(view),
  };
}

function positionOf({ players, button, viewerId }: PublicState): number {
  const n = players.length;
  const order = Array.from({ length: n }, (_, i) => players[(button + 1 + i) % n])
    .filter((p) => p.inHand && !p.folded)
    .map((p) => p.id);
  return order.length < 2 ? 1 : order.indexOf(viewerId) / (order.length - 1);
}

export const chance = (random: RandomInt, probability: number): boolean =>
  random(1000) < probability * 1000;

export const checkOrCall = ({ valid }: BotInput): Action => ({
  type: valid.check ? 'check' : 'call',
});

export const checkOrFold = ({ valid }: BotInput): Action => ({
  type: valid.check ? 'check' : 'fold',
});

/** Bast ose raise sa `fraction` e pot-it, brenda kufijve; kur rritja s'lejohet, check ose call */
export function aggress(input: BotInput, spot: Spot, fraction: number): Action {
  const { view, valid } = input;
  const range = valid.bet ?? valid.raise;
  if (!range) return checkOrCall(input);

  const target = view.currentBet + Math.round(fraction * (spot.pot + spot.toCall));
  let amount = Math.max(range.min, Math.min(range.max, target));
  // kur shkon pothuaj gjithë stack-u, s'ka kuptim të mbahet mënjanë pak
  if (amount > range.max * 0.7) amount = range.max;
  return { type: valid.bet ? 'bet' : 'raise', amount };
}
