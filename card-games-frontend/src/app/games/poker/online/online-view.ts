/**
 * Funksione të pastra mes mesazheve të serverit dhe tavolinës: pamja e tavolinës, kohëmatësi,
 * arsyet pse s'mund të fillojë loja, validimi i cilësimeve. S'ka asnjë gjendje këtu.
 */
import { HttpErrorResponse } from '@angular/common/http';
import { PublicState } from '../engine/types';
import { TERMS } from '../state/poker-terms';
import { ONLINE_TEXT } from './online-text';
import { ApiProblem, RosterEntry, Snapshot, TableSettings, Turn } from './online-types';

/** Kodi siç e shkruan njeriu: shkronja të mëdha, pa hapësira, vizë apo shenja të tjera */
export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export const inviteLink = (origin: string, code: string): string =>
  `${origin}/poker?room=${encodeURIComponent(code)}`;

/** Të njëjtat kufij si serveri (TableSettings.java); serveri i vlerëson prapë, kjo vetëm ndihmon formularin */
export function settingsError(s: TableSettings): string | null {
  const whole = Object.values(s).every((v) => Number.isInteger(v));
  if (!whole) return 'Use whole numbers only.';
  if (s.startingStack < 100 || s.startingStack > 1_000_000) {
    return `${TERMS.stack} must be between 100 and 1,000,000.`;
  }
  if (s.smallBlind < 1 || s.bigBlind < s.smallBlind) {
    return `${TERMS.smallBlind} must be at least 1 and cannot be bigger than the ${TERMS.bigBlind}.`;
  }
  if (s.bigBlind * 10 > s.startingStack) {
    return `The ${TERMS.stack} must be at least 10 times the ${TERMS.bigBlind}.`;
  }
  if (s.maxPlayers < 2 || s.maxPlayers > 6) return 'A table has 2 to 6 players.';
  if (s.turnSeconds < 10 || s.turnSeconds > 120) {
    return 'The turn timer must be between 10 and 120 seconds.';
  }
  if (s.timeBankSeconds < 0 || s.timeBankSeconds > 300) {
    return `${TERMS.timeBank} must be between 0 and 300 seconds.`;
  }
  if (s.blindsUpEveryHands !== 0 && (s.blindsUpEveryHands < 3 || s.blindsUpEveryHands > 50)) {
    return `${TERMS.blindsUp} every 3 to 50 hands, or 0 for never.`;
  }
  return null;
}

/** Teksti i gabimit nga serveri ({code, message}) ose një mesazh i qartë kur s'ka lidhje */
export function problemOf(error: unknown): ApiProblem {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return { code: 'offline', message: 'Cannot reach the server. Check your connection.' };
    }
    const body = error.error as Partial<ApiProblem> | null;
    if (body && typeof body.message === 'string' && body.message.length <= 200) {
      return { code: typeof body.code === 'string' ? body.code : 'error', message: body.message };
    }
    if (error.status === 401) return { code: 'unauthorized', message: 'Please log in again.' };
    if (error.status === 429) {
      return { code: 'rate_limited', message: 'Too many requests. Wait a moment and try again.' };
    }
  }
  return { code: 'error', message: 'Something went wrong. Try again.' };
}

/**
 * Pamja për `app-poker-table`. Serveri i shënon të gjithë lojtarët si "jo-bot"; ndërfaqja e dallon
 * ulësen time (e madhe, me letrat e mia) nga `viewerId`.
 */
export function tableView(game: PublicState): PublicState {
  return { ...game, players: game.players.map((p) => ({ ...p, isHuman: p.id === game.viewerId })) };
}

export interface SeatTimer {
  /** Sekondat që shfaqen: koha bazë, ose Time Bank sapo ajo mbaron */
  seconds: number;
  /** 0..1, sa mbetet e shiritit */
  fraction: number;
  usingBank: boolean;
  /** Time Bank që mbetet pas kohës bazë */
  bankSeconds: number;
  /** Pak sekonda: shiriti kthehet në paralajmërim */
  low: boolean;
}

/** Kohëmatësi i radhës; `elapsedMs` = sa ka kaluar nga çasti që mbërriti mesazhi */
export function seatTimer(turn: Turn, elapsedMs: number, turnSeconds: number): SeatTimer {
  const remaining = Math.max(0, turn.remainingMs - elapsedMs);
  const base = Math.max(0, turn.baseRemainingMs - elapsedMs);
  const usingBank = base === 0;
  const shown = usingBank ? remaining : base;
  const span = usingBank ? turn.timeBankMs : turnSeconds * 1000;
  return {
    seconds: Math.ceil(shown / 1000),
    fraction: span > 0 ? Math.min(1, shown / span) : 0,
    usingBank,
    bankSeconds: Math.ceil(Math.max(0, remaining - base) / 1000),
    low: shown <= 5000,
  };
}

/** 83 → "1:23" */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export interface SeatInfo {
  /** Zëvendëson statusin e motorit; '' e heq atë */
  status?: string;
  timer?: SeatTimer;
}

/** Çfarë shton online mbi ulësen: kush është jashtë lojës dhe kohëmatësi i atij që ka radhën */
export function seatInfo(
  roster: readonly RosterEntry[],
  gamePlayers: readonly { id: string }[],
  turnOwner: string | null,
  timer: SeatTimer | null,
): Record<string, SeatInfo> {
  const info: Record<string, SeatInfo> = {};
  // kush është në lojë por jo më në listën e serverit, është larguar
  for (const player of gamePlayers) {
    if (!roster.some((entry) => entry.id === player.id))
      info[player.id] = { status: ONLINE_TEXT.left };
  }
  for (const entry of roster) {
    if (entry.leaving) info[entry.id] = { status: ONLINE_TEXT.left };
    else if (entry.sittingOut) {
      info[entry.id] = {
        status: entry.connected ? TERMS.sittingOut : `${TERMS.sittingOut} · ${ONLINE_TEXT.offline}`,
      };
    }
  }
  if (turnOwner && timer) {
    // te ulësja me radhën kohëmatësi zëvendëson tekstin "Thinking…"
    info[turnOwner] = { ...(info[turnOwner] ?? { status: '' }), timer };
  }
  return info;
}

/** Pse host-i s'mund të fillojë ende; null = mund të fillojë */
export function startBlocker(snapshot: Snapshot): string | null {
  const seated = snapshot.players.filter((p) => !p.leaving);
  if (seated.length < 2) return ONLINE_TEXT.needTwo;
  const waiting = seated.some((p) => !p.host && (!p.ready || !p.connected));
  return waiting ? ONLINE_TEXT.waitingForReady : null;
}
