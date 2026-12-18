import { HttpClient } from '@angular/common/http';
import { Injectable, InjectionToken, inject, signal } from '@angular/core';
import { Client } from '@stomp/stompjs';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../auth/auth.service';
import { Action } from '../engine/types';
import { forgetSeat, saveSeat } from './online-storage';
import {
  ClosedCause,
  ConnectionState,
  PublicTableInfo,
  SeatTicket,
  ServerError,
  ServerMessage,
  Snapshot,
  TableSettings,
} from './online-types';

/** Çfarë i duhet shërbimit nga një lidhje; testet e zëvendësojnë me një lidhje të rreme */
export interface PokerSocketHooks {
  secret: string;
  /** Lidhja STOMP u hap dhe abonimi në radhën time u bë */
  onOpen(): void;
  onMessage(body: string): void;
  /** Lidhja ra (rrjeti, serveri po rinis); biblioteka provon sërish vetë */
  onClosed(): void;
  /** Serveri e refuzoi ulësen (STOMP ERROR): s'ka kuptim të provohet sërish */
  onRejected(): void;
}

export interface PokerSocket {
  activate(): void;
  deactivate(): void;
  publish(body: string): void;
  /** Hidhe lidhjen e tanishme; biblioteka e hap sërish */
  drop(): void;
}

export type PokerSocketFactory = (hooks: PokerSocketHooks) => PokerSocket;

const stompSocket: PokerSocketFactory = (hooks) => {
  const client = new Client({
    brokerURL: environment.pokerWsEndpoint,
    // identiteti i vetëm: sekreti i ulëses që dha serveri; s'dërgohet asnjë id lojtari
    connectHeaders: { 'seat-secret': hooks.secret },
    reconnectDelay: 2000,
    // serveri s'dërgon heartbeat; lidhjen e mbajmë gjallë vetë (shih POKER_ONLINE_TIMING)
    heartbeatIncoming: 0,
    heartbeatOutgoing: 0,
    onConnect: () => {
      client.subscribe('/user/queue/poker', (message) => hooks.onMessage(message.body));
      hooks.onOpen();
    },
    onStompError: () => hooks.onRejected(),
    onWebSocketClose: () => hooks.onClosed(),
  });
  return {
    activate: () => client.activate(),
    deactivate: () => void client.deactivate(),
    publish: (body) => client.publish({ destination: '/app/poker/command', body }),
    drop: () => void client.forceDisconnect(),
  };
};

export const POKER_SOCKET = new InjectionToken<PokerSocketFactory>('POKER_SOCKET', {
  providedIn: 'root',
  factory: () => stompSocket,
});

export interface PokerOnlineTiming {
  /** Çdo sa kërkojmë gjendjen: mban gjallë ulësen dhe zbulon lidhjen e vdekur */
  heartbeatMs: number;
  /** Sa kohë pa asnjë mesazh nga serveri para se ta hedhim lidhjen dhe ta hapim sërish */
  silenceMs: number;
  /** Sa pret përgjigjen e një veprimi para se të kërkojë gjendjen e re */
  actionTimeoutMs: number;
  /** Pas sa kohë pa lidhje treguesi kalon nga "Reconnecting…" te "Disconnected" */
  offlineAfterMs: number;
  /** Sa mbetet gabimi i serverit në ekran */
  errorMs: number;
}

export const POKER_ONLINE_TIMING = new InjectionToken<PokerOnlineTiming>('POKER_ONLINE_TIMING', {
  providedIn: 'root',
  factory: () => ({
    heartbeatMs: 10_000,
    silenceMs: 30_000,
    actionTimeoutMs: 4_000,
    offlineAfterMs: 15_000,
    errorMs: 5_000,
  }),
});

export interface Received {
  msg: Snapshot;
  /** Ora e kësaj pajisjeje kur mbërriti; kohëmatësit numërojnë mbrapsht prej saj */
  at: number;
}

/** Fushat e vetme që largohen nga klienti për një veprim: lloji dhe, për bet/raise, shuma */
function actionBody(action: Action): { type: string; amount?: number } {
  return action.type === 'bet' || action.type === 'raise'
    ? { type: action.type, amount: action.amount }
    : { type: action.type };
}

@Injectable({ providedIn: 'root' })
export class PokerOnlineService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly makeSocket = inject(POKER_SOCKET);
  private readonly timing = inject(POKER_ONLINE_TIMING);

  readonly connection = signal<ConnectionState>('disconnected');
  /** Gjendja e fundit e pranuar nga serveri; e vetmja burim i së vërtetës për ndërfaqen */
  readonly current = signal<Received | null>(null);
  /** Refuzimi i fundit i serverit; zhduket vetë */
  readonly error = signal<ServerError | null>(null);
  /** Pse s'jam më te tavolina; null kur jam brenda */
  readonly closed = signal<ClosedCause | null>(null);
  /** true nga çasti që dërgova një veprim deri kur serveri e konfirmon */
  readonly pending = signal(false);
  readonly code = signal<string | null>(null);

  private ticket: SeatTicket | null = null;
  private socket: PokerSocket | null = null;
  private lastSeq = -1;
  private lastMessageAt = 0;
  private pendingVersion = -1;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private offlineTimer: ReturnType<typeof setTimeout> | null = null;
  private actionTimer: ReturnType<typeof setTimeout> | null = null;
  private errorTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.send({ type: 'sync' });
  };
  private readonly onOffline = () => {
    if (this.socket && !this.closed()) this.socket.drop();
  };

  // ------------------------------------------------------------------ REST

  /** Krijimi kërkon llogari; host-i ulet vetë në tavolinë */
  async createTable(settings: TableSettings): Promise<SeatTicket> {
    return firstValueFrom(
      this.http.post<SeatTicket>(`${environment.apiBaseUrl}/poker/tables`, settings, {
        headers: { Authorization: `Bearer ${this.auth.getToken()}` },
      }),
    );
  }

  tableInfo(code: string): Promise<PublicTableInfo> {
    return firstValueFrom(
      this.http.get<PublicTableInfo>(
        `${environment.apiBaseUrl}/poker/tables/${encodeURIComponent(code)}`,
      ),
    );
  }

  /** Përdoruesi i loguar hyn me llogarinë (dhe rimerr ulësen e vet); mysafiri jep një nofkë */
  joinTable(code: string, nickname: string): Promise<SeatTicket> {
    const token = this.auth.getToken();
    return firstValueFrom(
      this.http.post<SeatTicket>(
        `${environment.apiBaseUrl}/poker/tables/${encodeURIComponent(code)}/join`,
        token ? {} : { nickname },
        token ? { headers: { Authorization: `Bearer ${token}` } } : {},
      ),
    );
  }

  // --------------------------------------------------------------- lidhja

  /** Lidhet me ulësjen dhe e ruan sekretin, që rifreskimi ta rikthejë lojtarin */
  connect(ticket: SeatTicket): void {
    this.stop();
    this.ticket = ticket;
    saveSeat(ticket);
    this.code.set(ticket.code);
    this.current.set(null);
    this.closed.set(null);
    this.clearError();
    this.lastSeq = -1;
    this.releasePending();
    this.connection.set('connecting');

    this.socket = this.makeSocket({
      secret: ticket.seatSecret,
      onOpen: () => this.opened(),
      onMessage: (body) => this.receive(body),
      onClosed: () => this.lost(),
      onRejected: () => this.end('rejected'),
    });
    this.socket.activate();
    window.addEventListener('offline', this.onOffline);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  /** Provon sërish me të njëjtën ulëse (p.sh. pasi një skedë tjetër e mori) */
  resume(): void {
    if (this.ticket) this.connect(this.ticket);
  }

  /** Mbyll lidhjen por e lë ulësen: rifreskimi ose "Rejoin" e kthen */
  disconnect(): void {
    this.stop();
    this.connection.set('disconnected');
  }

  /** Harron gjithçka për tavolinën (kur dal nga ajo) */
  reset(): void {
    this.stop();
    this.ticket = null;
    this.code.set(null);
    this.current.set(null);
    this.closed.set(null);
    this.clearError();
    this.releasePending();
    this.connection.set('disconnected');
  }

  // ------------------------------------------------------------- komandat

  /** Dërgon vetëm veprimin dhe versionin që pashë; ndërfaqja pret konfirmimin e serverit */
  act(action: Action): void {
    const snapshot = this.current()?.msg;
    if (!snapshot?.actions || this.pending()) return;
    const sent = this.send({
      type: 'action',
      version: snapshot.version,
      action: actionBody(action),
    });
    if (!sent) return;
    this.pending.set(true);
    this.pendingVersion = snapshot.version;
    this.actionTimer = setTimeout(() => {
      // asnjë përgjigje: kërko gjendjen e re në vend që ta lësh ndërfaqen të ngrirë
      this.releasePending();
      this.send({ type: 'sync' });
    }, this.timing.actionTimeoutMs);
  }

  ready(ready: boolean): void {
    this.send({ type: 'ready', ready });
  }

  move(slot: number): void {
    this.send({ type: 'move', slot });
  }

  start(): void {
    this.send({ type: 'start' });
  }

  show(): void {
    this.send({ type: 'show' });
  }

  sitIn(): void {
    this.send({ type: 'sitIn' });
  }

  rematch(): void {
    this.send({ type: 'rematch' });
  }

  /** Largohet: çipat e mia hiqen nga loja dhe ulësja harrohet këtu */
  leave(): void {
    this.send({ type: 'leave' });
    this.end('left');
  }

  /** "Retry now": hidh lidhjen e tanishme dhe hap një të re */
  retry(): void {
    this.socket?.drop();
  }

  // ------------------------------------------------------------ të brendshme

  private send(command: object): boolean {
    if (!this.socket || this.connection() !== 'connected') return false;
    this.socket.publish(JSON.stringify(command));
    return true;
  }

  private opened(): void {
    this.clearOffline();
    this.connection.set('connected');
    this.lastMessageAt = Date.now();
    this.send({ type: 'sync' });
    this.heartbeat ??= setInterval(() => this.beat(), this.timing.heartbeatMs);
  }

  /** Çdo ~10 s: mban gjallë ulësen dhe provon që serveri përgjigjet */
  private beat(): void {
    if (this.connection() !== 'connected') return;
    if (Date.now() - this.lastMessageAt > this.timing.silenceMs) {
      // lidhje e vdekur pa asnjë shenjë: hidhe, biblioteka hap një të re
      this.socket?.drop();
      return;
    }
    this.send({ type: 'sync' });
  }

  private lost(): void {
    if (this.closed() || !this.socket) return;
    // çdo provë e dështuar e rilidhjes e mbyll lidhjen sërish: kohëmatësi i "Disconnected" s'duhet rifilluar
    if (this.connection() === 'reconnecting' || this.connection() === 'disconnected') return;
    this.releasePending();
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.connection.set('reconnecting');
    this.clearOffline();
    // pas pak sekondash pa lidhje themi hapur "Disconnected"; biblioteka vazhdon të provojë
    this.offlineTimer = setTimeout(() => {
      if (this.connection() === 'reconnecting') this.connection.set('disconnected');
    }, this.timing.offlineAfterMs);
  }

  private receive(body: string): void {
    let message: ServerMessage;
    try {
      message = JSON.parse(body) as ServerMessage;
    } catch {
      return;
    }
    this.lastMessageAt = Date.now();

    switch (message?.type) {
      case 'snapshot':
        // çdo gjë më e vjetër se ajo që kemi pranuar injorohet; i njëjti seq (përgjigje e 'sync')
        // sjell vetëm kohët e freskëta të radhës
        if (typeof message.seq !== 'number' || message.seq < this.lastSeq) return;
        this.lastSeq = message.seq;
        this.current.set({ msg: message, at: Date.now() });
        // konfirmimi: gjendje e re e dorës, ose s'kam më radhën
        if (this.pending() && (message.version !== this.pendingVersion || !message.actions)) {
          this.releasePending();
        }
        break;
      case 'error':
        this.releasePending();
        this.error.set(message);
        if (this.errorTimer) clearTimeout(this.errorTimer);
        this.errorTimer = setTimeout(() => this.error.set(null), this.timing.errorMs);
        // veprim i vjetër ose jashtë radhe: kërko menjëherë gjendjen e vërtetë
        if (message.code === 'stale_version' || message.code === 'not_your_turn') {
          this.send({ type: 'sync' });
        }
        break;
      case 'closed':
        this.end(message.reason);
        break;
    }
  }

  /** Mbyll përfundimisht: s'rilidhet më. "replaced" e mban sekretin që ta marr sërish me "Use here" */
  private end(cause: ClosedCause): void {
    if (this.closed()) return;
    this.closed.set(cause);
    this.releasePending();
    this.stop();
    this.connection.set('disconnected');
    if (cause !== 'replaced' && this.ticket) forgetSeat(this.ticket.code);
  }

  private stop(): void {
    window.removeEventListener('offline', this.onOffline);
    document.removeEventListener('visibilitychange', this.onVisible);
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = null;
    this.clearOffline();
    const socket = this.socket;
    this.socket = null;
    socket?.deactivate();
  }

  private clearOffline(): void {
    if (this.offlineTimer) clearTimeout(this.offlineTimer);
    this.offlineTimer = null;
  }

  private clearError(): void {
    if (this.errorTimer) clearTimeout(this.errorTimer);
    this.errorTimer = null;
    this.error.set(null);
  }

  private releasePending(): void {
    if (this.actionTimer) clearTimeout(this.actionTimer);
    this.actionTimer = null;
    this.pending.set(false);
  }
}
