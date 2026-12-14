/**
 * Niveli i vështirë: si mesatari, plus pozicioni, semi-bluff me draw dhe përshtatja me stilin e
 * lojtarit njerëzor. Kush ka rritur supozohet se mban duar më të mira se çfarëdo.
 */
import { Action, PublicPlayer } from '../engine/types';
import { estimateEquity } from './equity';
import { findDraws } from './hand-strength';
import { MEDIUM_STYLE, Style, playByOdds } from './medium-bot';
import { Move, Tendencies, readMoves, tendencies } from './profile';
import { Spot, readSpot } from './spot';
import { BotInput } from './types';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function hardBot(input: BotInput): Action {
  const spot = readSpot(input);
  const human = tendencies(input.human);
  const moves = readMoves(input.view.log);
  const hole = spot.me.holeCards!;

  const equity = estimateEquity({
    hole,
    board: input.view.board,
    opponents: spot.opponents.map((opponent) => likelyRange(opponent, moves, human)),
    random: input.random,
    effort: input.effort,
  });
  const draws = findDraws(hole, input.view.board);
  const draw = draws.flush || draws.straight === 'open';
  return playByOdds(input, spot, equity, hardStyle(spot, moves, human), draw);
}

/** Pjesa e duarve më të mira që ka gjasa të mbajë ky kundërshtar, sipas asaj që ka bërë */
export function likelyRange(
  opponent: PublicPlayer,
  moves: readonly Move[],
  human: Tendencies,
): number {
  const own = moves.filter((m) => m.playerId === opponent.id);
  const raised = own.some((m) => m.kind === 'raise');
  if (!raised && !own.some((m) => m.kind === 'call')) return 1;
  if (!opponent.isHuman) return raised ? 0.35 : 0.7;

  const plays = clamp(human.vpip, 0.15, 1);
  // kush rrit shpesh, raise-i i tij thotë më pak
  return raised ? clamp(plays * (0.4 + human.aggression), 0.1, 1) : plays;
}

export function hardStyle(spot: Spot, moves: readonly Move[], human: Tendencies): Style {
  const rival = spot.opponents.find((p) => p.isHuman);
  const late = spot.position - 0.5;
  // kush luan pak duar dorëzohet shpesh (bluff më shumë); kush ndjek gjithçka s'bluff-ohet
  const exploit = rival ? clamp(1 + (0.5 - human.vpip) * 2, 0.25, 1.9) : 1;
  const rivalRaised = !!rival && moves.some((m) => m.playerId === rival.id && m.kind === 'raise');
  const loose = rival ? human.vpip - 0.5 : 0;

  return {
    bluff: (MEDIUM_STYLE.bluff * (1 + late) * exploit) / Math.max(1, spot.opponents.length),
    bluffRaise: 0.04 * exploit,
    // kundër atij që ndjek shumë, edhe duart e mesme vlejnë për bast
    valueEdge: MEDIUM_STYLE.valueEdge - 0.2 * late - 0.3 * loose,
    // raise-i i një lojtari pasiv meriton respekt; i një agresivi jo aq
    caution: rivalRaised ? (0.35 - human.aggression) * 0.2 : 0,
    semiBluffBet: clamp(0.5 * exploit + 0.2 * late, 0.15, 0.8),
    semiBluffRaise: clamp(0.18 * exploit, 0.05, 0.3),
    drawSlack: 0.06,
  };
}
