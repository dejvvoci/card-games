/**
 * Të dhëna për testet e Pokerit online: një lidhje e rreme dhe mesazhe të serverit të ndërtuara me
 * motorin e vërtetë, që letrat, radha dhe veprimet e lejuara të jenë realiste.
 */
import {
  applyAction,
  createTable,
  getPublicState,
  getValidActions,
  startHand,
} from '../engine/table';
import { PokerSocket, PokerSocketFactory, PokerSocketHooks } from './poker-online.service';
import { DEFAULT_SETTINGS, RosterEntry, Snapshot, TableSettings } from './online-types';

export const CODE = 'ABCDEFGHJK';

export const SETTINGS: TableSettings = {
  ...DEFAULT_SETTINGS,
  maxPlayers: 3,
  turnSeconds: 30,
  timeBankSeconds: 60,
};

export class FakeSocket implements PokerSocket {
  /** Komandat që klienti dërgoi, të analizuara nga JSON */
  readonly sent: Record<string, unknown>[] = [];
  active = false;
  dropped = 0;

  constructor(readonly hooks: PokerSocketHooks) {}

  activate(): void {
    this.active = true;
  }
  deactivate(): void {
    this.active = false;
  }
  publish(body: string): void {
    this.sent.push(JSON.parse(body));
  }
  drop(): void {
    this.dropped++;
  }

  open(): void {
    this.hooks.onOpen();
  }
  receive(message: unknown): void {
    this.hooks.onMessage(typeof message === 'string' ? message : JSON.stringify(message));
  }
  lose(): void {
    this.hooks.onClosed();
  }
  reject(): void {
    this.hooks.onRejected();
  }
  commands(type: string): Record<string, unknown>[] {
    return this.sent.filter((c) => c['type'] === type);
  }
}

export function fakeSockets() {
  const made: FakeSocket[] = [];
  const factory: PokerSocketFactory = (hooks) => {
    const socket = new FakeSocket(hooks);
    made.push(socket);
    return socket;
  };
  return {
    factory,
    made,
    get last(): FakeSocket {
      return made[made.length - 1];
    },
  };
}

export function member(
  id: string,
  nickname: string,
  slot: number,
  extra: Partial<RosterEntry> = {},
) {
  return {
    id,
    nickname,
    slot,
    host: id === 'u1',
    ready: id === 'u1',
    connected: true,
    sittingOut: false,
    leaving: false,
    account: false,
    timeBankMs: 60_000,
    ...extra,
  } satisfies RosterEntry;
}

export const THREE: RosterEntry[] = [
  member('u1', 'Host', 0, { account: true }),
  member('u2', 'Ana', 1),
  member('u3', 'Ben', 2),
];

export function snapshot(partial: Partial<Snapshot> = {}): Snapshot {
  return {
    type: 'snapshot',
    seq: 1,
    version: 1,
    phase: 'LOBBY',
    table: {
      code: CODE,
      settings: SETTINGS,
      blinds: { smallBlind: 5, bigBlind: 10, startingStack: 1000 },
      hostId: 'u1',
      youId: 'u1',
      blindsUpAfterHand: null,
    },
    players: THREE,
    game: null,
    turn: null,
    actions: null,
    canShow: false,
    nextHandInMs: null,
    winnerId: null,
    ...partial,
  };
}

/**
 * Dorë e nisur me motorin e vërtetë (3 lojtarë, bot-e të papërfshirë). `you` = 'actor' është lojtari
 * që ka radhën (marr `actions`), 'other' = dikush tjetër (s'kam radhën).
 */
export function playing(
  you: 'actor' | 'other' = 'actor',
  partial: Partial<Snapshot> = {},
): Snapshot {
  const seats = THREE.map((p) => ({ id: p.id, name: p.nickname, isHuman: false }));
  const table = startHand(
    createTable(seats, { smallBlind: 5, bigBlind: 10, startingStack: 1000 }, 0),
  );
  const actorId = table.players[table.toAct!].id;
  const viewer = you === 'actor' ? actorId : seats.find((s) => s.id !== actorId)!.id;
  return snapshot({
    phase: 'PLAYING',
    seq: 5,
    version: 3,
    table: { ...snapshot().table, youId: viewer },
    game: getPublicState(table, viewer),
    turn: { playerId: actorId, remainingMs: 90_000, baseRemainingMs: 30_000, timeBankMs: 60_000 },
    actions: you === 'actor' ? getValidActions(table, viewer) : null,
    ...partial,
  });
}

/** Dora mbaroi kur dy lojtarët bënë fold: fituesi është i fundit që mbeti (pa showdown) */
export function handEnd(partial: Partial<Snapshot> = {}): Snapshot {
  const seats = THREE.map((p) => ({ id: p.id, name: p.nickname, isHuman: false }));
  let table = startHand(
    createTable(seats, { smallBlind: 5, bigBlind: 10, startingStack: 1000 }, 0),
  );
  while (table.street !== 'HAND_END') {
    table = applyAction(table, table.players[table.toAct!].id, { type: 'fold' });
  }
  const winner = table.result!.pots[0].winners[0];
  return snapshot({
    phase: 'PLAYING',
    seq: 9,
    version: 6,
    table: { ...snapshot().table, youId: winner },
    game: getPublicState(table, winner),
    nextHandInMs: 5000,
    ...partial,
  });
}

/** Ndeshja mbaroi: një lojtar i vetëm me çipa */
export function finished(youId = 'u1', partial: Partial<Snapshot> = {}): Snapshot {
  const base = handEnd();
  const game = base.game!;
  return {
    ...base,
    phase: 'FINISHED',
    nextHandInMs: null,
    winnerId: 'u1',
    table: { ...base.table, youId },
    game: {
      ...game,
      viewerId: youId,
      players: game.players.map((p) => ({
        ...p,
        stack: p.id === 'u1' ? 3000 : 0,
        inHand: p.id === 'u1',
      })),
    },
    ...partial,
  };
}
