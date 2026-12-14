/** Leximi i historisë publike të dorës dhe stili i një lojtari gjatë ndeshjes. */
import { LogEntry } from '../engine/types';

export interface Move {
  playerId: string;
  kind: 'fold' | 'check' | 'call' | 'raise';
  /** 0 = preflop, 1 = flop, 2 = turn, 3 = river */
  round: number;
}

/** Veprimet e dorës; all-in-i quhet call ose raise sipas shumës. Blinds s'janë veprime. */
export function readMoves(log: readonly LogEntry[]): Move[] {
  const moves: Move[] = [];
  let round = 0;
  let high = 0;
  for (const entry of log) {
    if (entry.type === 'blind') high = Math.max(high, entry.amount);
    if (entry.type === 'street') {
      round++;
      high = 0;
    }
    if (entry.type !== 'action') continue;

    const { playerId, action, amount } = entry;
    const raised = action === 'bet' || action === 'raise' || (action === 'allIn' && amount > high);
    if (raised) high = amount;
    const kind = raised ? 'raise' : action === 'allIn' ? 'call' : (action as Move['kind']);
    moves.push({ playerId, round, kind });
  }
  return moves;
}

export interface PlayerProfile {
  /** Duar ku ka pasur rast të vendosë preflop */
  hands: number;
  /** Sa prej tyre ka futur çipa vullnetarisht (VPIP) */
  entered: number;
  raises: number;
  calls: number;
}

export const EMPTY_PROFILE: PlayerProfile = { hands: 0, entered: 0, raises: 0, calls: 0 };

/** Shton te profili atë që lojtari bëri në një dorë të mbaruar */
export function recordHand(
  profile: PlayerProfile,
  log: readonly LogEntry[],
  playerId: string,
): PlayerProfile {
  const mine = readMoves(log).filter((m) => m.playerId === playerId);
  const preflop = mine.filter((m) => m.round === 0);
  const count = (kind: Move['kind']) => mine.filter((m) => m.kind === kind).length;
  return {
    hands: profile.hands + (preflop.length > 0 ? 1 : 0),
    entered:
      profile.entered + (preflop.some((m) => m.kind === 'call' || m.kind === 'raise') ? 1 : 0),
    raises: profile.raises + count('raise'),
    calls: profile.calls + count('call'),
  };
}

export interface Tendencies {
  /** Pjesa e duarve ku hyn vullnetarisht (0–1) */
  vpip: number;
  /** Raise/bet kundrejt të gjitha herave që ka futur çipa pas tjetrit (0–1) */
  aggression: number;
}

/** Me pak duar të parë peshon më shumë një lojtar mesatar, që një dorë e vetme të mos e prishë */
export function tendencies({ hands, entered, raises, calls }: PlayerProfile): Tendencies {
  return {
    vpip: (entered + 0.5 * 8) / (hands + 8),
    aggression: (raises + 0.35 * 6) / (raises + calls + 6),
  };
}
