/**
 * Niveli i lehtë: tabelë e thjeshtë e forcës preflop, pas flop-it vetëm çfarë ka në dorë.
 * Bën call shpesh, rrit rrallë dhe bluff-on shumë rrallë. S'llogarit shanse.
 */
import { Action } from '../engine/types';
import { chenScore, madeStrength } from './hand-strength';
import { Spot, aggress, chance, checkOrCall, checkOrFold, readSpot } from './spot';
import { BotInput } from './types';

/** Deri në sa big blinds paguan preflop, sipas pikëve të dorës (Chen) */
const PREFLOP_LIMITS = [
  { score: 9, bigBlinds: Infinity },
  { score: 6, bigBlinds: 12 },
  { score: 4, bigBlinds: 5 },
  { score: -1, bigBlinds: 1.5 },
];

const BLUFF = 0.04;

export function easyBot(input: BotInput): Action {
  const spot = readSpot(input);
  return spot.preflop ? preflop(input, spot) : postflop(input, spot);
}

function preflop(input: BotInput, spot: Spot): Action {
  const { view, random } = input;
  const score = chenScore(spot.me.holeCards!);
  if (score >= 10 && chance(random, 0.35)) return aggress(input, spot, 0.75);
  if (spot.toCall === 0) {
    return chance(random, BLUFF) ? aggress(input, spot, 0.5) : checkOrCall(input);
  }
  const price = spot.toCall / view.config.bigBlind;
  const limit = PREFLOP_LIMITS.find((row) => score >= row.score)!.bigBlinds;
  // kureshtja: ndonjëherë hyn edhe me dorë të dobët, por jo kur kushton shumë
  const curious = price <= 8 && chance(random, 0.15);
  return price <= limit || curious ? checkOrCall(input) : checkOrFold(input);
}

function postflop(input: BotInput, spot: Spot): Action {
  const { view, random } = input;
  const strength = madeStrength(spot.me.holeCards!, view.board);

  if (spot.toCall === 0) {
    const value = strength === 'strong' && chance(random, 0.6);
    return value || chance(random, BLUFF) ? aggress(input, spot, 0.5) : checkOrCall(input);
  }
  if (strength === 'strong') {
    return chance(random, 0.2) ? aggress(input, spot, 0.5) : checkOrCall(input);
  }
  // pesha e bastit: 0.25 = gjysmë pot-i, 0.5 = shumë më i madh se pot-i
  const price = spot.toCall / spot.pot;
  const calls = {
    pair: price <= 0.4 ? 0.95 : 0.35,
    draw: price <= 0.3 ? 0.85 : 0.2,
    nothing: price <= 0.2 ? 0.35 : 0.04,
  }[strength];
  return chance(random, calls) ? checkOrCall(input) : checkOrFold(input);
}
