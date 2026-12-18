/** Një ndeshje Poker: zgjedhjet para lojës, tavolina dhe hapat e saj. Funksione të pastra. */
import { chooseAction } from '../bots/bot';
import { EMPTY_PROFILE, PlayerProfile, recordHand } from '../bots/profile';
import { BOT_LEVELS, BotLevel, Effort } from '../bots/types';
import { RandomInt, shuffledDeck } from '../engine/deck';
import {
  MAX_PLAYERS,
  advance,
  applyAction,
  createTable,
  getPublicState,
  getValidActions,
  startHand,
} from '../engine/table';
import { Seat, Table } from '../engine/types';
import { TABLE_TEXT, TERMS } from './poker-terms';

export interface PokerSetup {
  bots: number;
  startingStack: number;
  smallBlind: number;
  bigBlind: number;
  level: BotLevel;
}

export interface PokerSession {
  /** Dallon ndeshjet: bashkë me numrin e dorës bën id-në e rezultatit që shkon te serveri */
  id: string;
  setup: PokerSetup;
  table: Table;
  /** Si kam luajtur deri tani; e përdor niveli i vështirë */
  profile: PlayerProfile;
}

export const HUMAN_ID = 'ti';
export const MAX_BOTS = MAX_PLAYERS - 1;
export const MAX_STACK = 1_000_000;
export const DEFAULT_SETUP: PokerSetup = {
  bots: 3,
  startingStack: 1000,
  smallBlind: 5,
  bigBlind: 10,
  level: 'medium',
};

const BOT_NAMES = ['Arta', 'Besi', 'Drita', 'Genti', 'Era'];

/** Mesazhi i gabimit për zgjedhje të pavlefshme; null kur gjithçka është në rregull */
export function setupError({
  bots,
  startingStack,
  smallBlind,
  bigBlind,
  level,
}: PokerSetup): string | null {
  if (!BOT_LEVELS.includes(level)) return 'Zgjidh nivelin e bot-eve.';
  if (!Number.isInteger(bots) || bots < 1 || bots > MAX_BOTS) {
    return `Zgjidh nga 1 deri në ${MAX_BOTS} bot-e.`;
  }
  if (![startingStack, smallBlind, bigBlind].every((v) => Number.isInteger(v) && v > 0)) {
    return 'Shkruaj numra të plotë më të mëdhenj se 0.';
  }
  if (startingStack > MAX_STACK) return `Starting ${TERMS.stack} s'mund të kalojë 1 000 000.`;
  if (smallBlind > bigBlind)
    return `${TERMS.smallBlind} s'mund të jetë më i madh se ${TERMS.bigBlind}.`;
  if (bigBlind * 10 > startingStack) {
    return `Starting ${TERMS.stack} duhet të jetë të paktën 10 herë ${TERMS.bigBlind}.`;
  }
  return null;
}

export function newSession(
  setup: PokerSetup,
  random: RandomInt,
  profile: PlayerProfile = EMPTY_PROFILE,
): PokerSession {
  const seats: Seat[] = [
    { id: HUMAN_ID, name: TABLE_TEXT.you, isHuman: true },
    ...BOT_NAMES.slice(0, setup.bots).map((name, i) => ({
      id: `bot-${i + 1}`,
      name,
      isHuman: false,
    })),
  ];
  const table = createTable(seats, setup, random(seats.length));
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    setup: { ...setup },
    table: nextHand(table, random),
    profile: { ...profile },
  };
}

/** Ndeshja me tavolinën e re; kur mbaron një dorë, profili im përditësohet */
export function withTable(session: PokerSession, table: Table): PokerSession {
  const ended = table.street === 'HAND_END' && session.table.street !== 'HAND_END';
  const profile = ended ? recordHand(session.profile, table.log, HUMAN_ID) : session.profile;
  return { ...session, table, profile };
}

export const nextHand = (table: Table, random: RandomInt): Table =>
  startHand(table, shuffledDeck(random));

/** Çfarë pret tavolina: veprimin tim, një bot, fazën tjetër, ose asgjë (dora mbaroi) */
export type Pending = 'human' | 'bot' | 'advance' | 'none';

export function pendingStep(table: Table): Pending {
  if (table.street === 'HAND_END') return 'none';
  if (table.toAct === null) return 'advance';
  return table.players[table.toAct].isHuman ? 'human' : 'bot';
}

/** Kryen hapin që s'varet nga lojtari; bot-i vendos vetëm mbi atë që sheh publikisht */
export function autoStep(
  { table, setup, profile }: PokerSession,
  random: RandomInt,
  effort?: Effort,
): Table {
  const pending = pendingStep(table);
  if (pending === 'advance') return advance(table);
  if (pending !== 'bot') return table;
  const { id } = table.players[table.toAct!];
  const action = chooseAction(setup.level, {
    view: getPublicState(table, id),
    valid: getValidActions(table, id)!,
    random,
    human: profile,
    effort,
  });
  return applyAction(table, id, action);
}

/** Çipat që fitoi ky lojtar nga pot-et e dorës së mbaruar (0 = s'e fitoi dorën) */
export function chipsWon(table: Table, playerId: string): number {
  return (table.result?.pots ?? []).reduce((sum, pot) => sum + (pot.shares[playerId] ?? 0), 0);
}
