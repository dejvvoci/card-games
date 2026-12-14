/**
 * Ruajtja lokale e ndeshjes (localStorage, i njëjti mekanizëm dhe prefiks si te Sudoku),
 * e ndarë sipas përdoruesit. Ruhet gjithë tavolina, që dora të vazhdojë pas rifreskimit.
 */
import { PokerSession, setupError } from './poker-session';

const key = (user: string) => `card-games-session:poker:${user}`;
const STREETS = ['PREFLOP', 'FLOP', 'TURN', 'RIVER', 'SHOWDOWN', 'HAND_END'];

export function saveSession(user: string, session: PokerSession): void {
  localStorage.setItem(key(user), JSON.stringify(session));
}

/** null kur s'ka ndeshje të ruajtur ose të dhënat s'janë ato që presim */
export function loadSession(user: string): PokerSession | null {
  try {
    const session = JSON.parse(localStorage.getItem(key(user)) ?? 'null') as PokerSession | null;
    return session && isUsable(session) ? session : null;
  } catch {
    return null;
  }
}

function isUsable({ id, setup, table, profile }: PokerSession): boolean {
  return (
    typeof id === 'string' &&
    setupError(setup) === null &&
    Number.isInteger(profile?.hands) &&
    STREETS.includes(table.street) &&
    [table.board, table.deck, table.log].every(Array.isArray) &&
    table.players.length === setup.bots + 1 &&
    table.players.every((p) => Array.isArray(p.holeCards) && Number.isInteger(p.stack))
  );
}
