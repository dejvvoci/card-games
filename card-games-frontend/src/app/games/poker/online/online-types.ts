/**
 * Protokolli i Pokerit online (shih backend/POKER_ONLINE.md). Klienti nuk beson asgjë: dërgon vetëm
 * veprimin, ndërsa serveri kthen për secilin lojtar gjendjen e tij (pa letrat e fshehura të të tjerëve).
 */
import { PublicState, ValidActions } from '../engine/types';

export interface TableSettings {
  startingStack: number;
  smallBlind: number;
  bigBlind: number;
  maxPlayers: number;
  turnSeconds: number;
  timeBankSeconds: number;
  /** 0 = blinds nuk rriten kurrë */
  blindsUpEveryHands: number;
}

export type Phase = 'LOBBY' | 'PLAYING' | 'FINISHED';

export interface RosterEntry {
  id: string;
  nickname: string;
  slot: number;
  host: boolean;
  ready: boolean;
  connected: boolean;
  sittingOut: boolean;
  leaving: boolean;
  account: boolean;
  timeBankMs: number;
}

export interface TableInfo {
  code: string;
  settings: TableSettings;
  blinds: { smallBlind: number; bigBlind: number; startingStack: number };
  hostId: string;
  youId: string;
  /** Pas cilës dore rriten blinds; null kur s'rriten më */
  blindsUpAfterHand: number | null;
}

/** Kohët janë relative me çastin që mbërriti mesazhi */
export interface Turn {
  playerId: string;
  /** Gjithë koha e mbetur, përfshirë Time Bank */
  remainingMs: number;
  /** Vetëm koha bazë e mbetur; 0 kur po shpenzohet Time Bank */
  baseRemainingMs: number;
  timeBankMs: number;
}

export interface Snapshot {
  type: 'snapshot';
  seq: number;
  /** Versioni që duhet të kthejë çdo veprim */
  version: number;
  phase: Phase;
  table: TableInfo;
  players: RosterEntry[];
  game: PublicState | null;
  turn: Turn | null;
  actions: ValidActions | null;
  canShow: boolean;
  nextHandInMs: number | null;
  winnerId: string | null;
}

export interface ServerError {
  type: 'error';
  code: string;
  message: string;
  version: number;
}

export type ClosedReason = 'left' | 'replaced' | 'expired' | 'empty' | 'error';

export interface ServerClosed {
  type: 'closed';
  reason: ClosedReason;
}

/** Pse s'jemi më te tavolina; 'rejected' = serveri nuk e njeh më ulësjen (tavolina u mbyll ose rinisi) */
export type ClosedCause = ClosedReason | 'rejected';

export type ServerMessage = Snapshot | ServerError | ServerClosed;

/** Çfarë kthen REST kur krijon ose hyn në tavolinë */
export interface SeatTicket {
  code: string;
  playerId: string;
  seatSecret: string;
}

/** Faqja e ftesës: të dhëna publike, pa asnjë sekret */
export interface PublicTableInfo {
  code: string;
  phase: Phase;
  settings: TableSettings;
  seated: number;
  joinable: boolean;
  players: string[];
}

export interface ApiProblem {
  code: string;
  message: string;
}

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export const DEFAULT_SETTINGS: TableSettings = {
  startingStack: 1000,
  smallBlind: 5,
  bigBlind: 10,
  maxPlayers: 6,
  turnSeconds: 30,
  timeBankSeconds: 60,
  blindsUpEveryHands: 0,
};
