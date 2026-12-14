/**
 * Niveli mesatar: ekuitet me Monte Carlo kundrejt numrit real të kundërshtarëve, i krahasuar me
 * pot odds. Basti rritet me forcën e dorës, me bluff të rastësishëm rreth 10%.
 */
import { Action } from '../engine/types';
import { estimateEquity } from './equity';
import { Spot, aggress, chance, checkOrCall, checkOrFold, readSpot } from './spot';
import { BotInput } from './types';

/** Parametrat e lojës sipas shanseve; niveli i vështirë i ndryshon sipas situatës */
export interface Style {
  /** Mundësia e bluff-it kur askush s'ka bastuar */
  bluff: number;
  /** Mundësia e bluff-it me raise përballë një basti të vogël */
  bluffRaise: number;
  /** Sa herë mbi dorën mesatare (1) duhet të jetë dora për të bastuar për vlerë */
  valueEdge: number;
  /** Shtesë mbi pot odds para se të bëjë call */
  caution: number;
  /** Semi-bluff me draw: bast kur s'ka bast, raise kur ka */
  semiBluffBet: number;
  semiBluffRaise: number;
  /** Sa ekuitet fal te një draw, për çipat që priten më vonë */
  drawSlack: number;
}

export const MEDIUM_STYLE: Style = {
  bluff: 0.1,
  bluffRaise: 0.03,
  valueEdge: 1.35,
  caution: 0,
  semiBluffBet: 0,
  semiBluffRaise: 0,
  drawSlack: 0,
};

export function mediumBot(input: BotInput): Action {
  const spot = readSpot(input);
  const equity = estimateEquity({
    hole: spot.me.holeCards!,
    board: input.view.board,
    opponents: spot.opponents.map(() => 1),
    random: input.random,
    effort: input.effort,
  });
  return playByOdds(input, spot, equity, MEDIUM_STYLE, false);
}

export function playByOdds(
  input: BotInput,
  spot: Spot,
  equity: number,
  style: Style,
  draw: boolean,
): Action {
  const { view, random } = input;
  /** 1 = dorë mesatare për kaq lojtarë; 2 = dy herë më shumë shanse se mesatarja */
  const edge = equity * (spot.opponents.length + 1);
  // pak zhurmë, që pragjet të mos jenë kurrë saktësisht të njëjta
  const noise = (random(21) - 10) / 100;
  const strong = edge + noise >= style.valueEdge + 0.25 * spot.raises;
  const size = Math.min(1, Math.max(0.4, 0.5 + (edge - style.valueEdge) * 0.35 + noise));

  if (spot.toCall === 0) {
    if (strong) return chance(random, 0.8) ? aggress(input, spot, size) : checkOrCall(input);
    if (draw && chance(random, style.semiBluffBet)) return aggress(input, spot, 0.6);
    if (chance(random, style.bluff)) return aggress(input, spot, 0.5 + random(26) / 100);
    return checkOrCall(input);
  }

  const odds = spot.toCall / (spot.pot + spot.toCall);
  // bastet e mëdha kërkojnë pak më shumë se pot odds
  const required = odds + 0.08 * Math.min(1, spot.toCall / spot.pot) + style.caution;
  // preflop me çmim të vogël luhen edhe duart pak mbi mesataren, se pot-i rritet nga të tjerët
  const cheapPreflop = spot.preflop && spot.toCall <= 3 * view.config.bigBlind && edge >= 1.05;
  const priced = equity >= required || cheapPreflop;

  if (priced) {
    const raiseChance = edge >= style.valueEdge + 0.5 ? 0.7 : 0.35;
    return strong && chance(random, raiseChance) ? aggress(input, spot, size) : checkOrCall(input);
  }
  if (draw && chance(random, style.semiBluffRaise)) return aggress(input, spot, 0.7);
  if (spot.toCall <= spot.pot / 3 && chance(random, style.bluffRaise)) {
    return aggress(input, spot, 0.7);
  }
  return draw && equity >= required - style.drawSlack ? checkOrCall(input) : checkOrFold(input);
}
