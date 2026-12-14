import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { vi } from 'vitest';
import { VoiceChatService } from '../../../../voice/voice-chat.service';
import { DerrStateView } from '../../models/game-state.model';
import { DerrWebSocketService } from '../../services/derr-websocket.service';
import { DerrBoardComponent } from './derr-board.component';

const state = (holderSeat: number, drawerSeat: number, cards: number[]): DerrStateView =>
  ({
    phase: 'PLAYING',
    holderSeat,
    drawerSeat,
    escapeSeq: 0,
    lastEscapedSeat: -1,
    burnedPairs: [],
    players: cards.map((cardsInHand, seatIndex) => ({
      id: seatIndex === 0 ? 'me' : `bot-${seatIndex}`,
      username: `P${seatIndex}`,
      bot: seatIndex !== 0,
      seatIndex,
      active: true,
      cardsInHand,
      myHand: seatIndex === 0 ? [] : undefined,
    })),
  }) as unknown as DerrStateView;

describe('DerrBoardComponent: bot draws', () => {
  const states = new Subject<DerrStateView>();
  const ws = {
    state$: states,
    errors$: new Subject<string>(),
    connectionStatus$: new Subject<boolean>(),
    myPlayerId: 'me',
    connect: () => {},
    disconnect: () => {},
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [DerrBoardComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        { provide: DerrWebSocketService, useValue: ws },
        { provide: VoiceChatService, useValue: { syncPeers: () => {}, leave: () => {}, active: () => false } },
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('shows which seat draws from which, and holds back my overlay until it ends', () => {
    const fixture = TestBed.createComponent(DerrBoardComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    states.next(state(2, 3, [3, 3, 3, 3]));
    expect(component.otherDraw).toBeNull();

    // boti 3 (djathtas) tërhoqi nga boti 2 (përballë); tani është radha ime
    states.next(state(3, 0, [3, 3, 2, 4]));
    expect(component.otherDraw).toMatchObject({ from: 'top', to: 'right', arrived: false });

    vi.advanceTimersByTime(20);
    expect(component.otherDraw?.arrived).toBe(true);

    vi.advanceTimersByTime(900);
    expect(component.otherDraw).toBeNull();
  });
});
