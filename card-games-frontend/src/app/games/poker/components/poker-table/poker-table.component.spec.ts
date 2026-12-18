import { TestBed } from '@angular/core/testing';
import { createTable, getPublicState, startHand } from '../../engine/table';
import { PublicState } from '../../engine/types';
import { SeatInfo, SeatTimer } from '../../online/online-view';
import { PokerTableComponent } from './poker-table.component';

function state(): PublicState {
  const seats = ['p0', 'p1', 'p2'].map((id, i) => ({ id, name: `P${i}`, isHuman: i === 0 }));
  const table = createTable(seats, { smallBlind: 5, bigBlind: 10, startingStack: 12500 }, 0);
  return getPublicState(startHand(table), 'p0');
}

describe('PokerTableComponent', () => {
  async function render(view: PublicState) {
    const fixture = TestBed.createComponent(PokerTableComponent);
    fixture.componentRef.setInput('view', view);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('marks the Dealer, the Small Blind and the Big Blind by name', async () => {
    const el = await render(state());
    const badges = [...el.querySelectorAll('.badge')].map((b) => [
      b.textContent?.trim(),
      b.getAttribute('aria-label'),
    ]);
    expect(badges).toEqual(
      expect.arrayContaining([
        ['D', 'Dealer'],
        ['SB', 'Small Blind'],
        ['BB', 'Big Blind'],
      ]),
    );
  });

  it('writes the stacks, the bets and the pot with commas', async () => {
    const el = await render(state());
    const stacks = [...el.querySelectorAll('.stack')].map((s) => s.textContent);
    expect(stacks).toEqual(expect.arrayContaining(['12,500', '12,495', '12,490']));
    expect(el.querySelector('.total')?.textContent).toBe('Pot: 15');
    expect(el.querySelector('.stack')?.getAttribute('aria-label')).toBe('chips');
    expect(el.querySelector('.bet')?.getAttribute('aria-label')).toBe('bet');
  });

  it('shows the street in English and calls my own seat "You"', async () => {
    const el = await render(state());
    expect(el.querySelector('.street')?.textContent).toBe('Pre-flop');
    expect(el.querySelector('[data-seat="p0"] .name')?.textContent).toBe('You');
    expect(el.querySelector('[data-seat="p1"] .name')?.textContent).toBe('P1');
  });

  describe('online seat info', () => {
    async function renderWith(seatInfo: Record<string, SeatInfo>) {
      const fixture = TestBed.createComponent(PokerTableComponent);
      fixture.componentRef.setInput('view', state());
      fixture.componentRef.setInput('seatInfo', seatInfo);
      await fixture.whenStable();
      return fixture.nativeElement as HTMLElement;
    }
    const timer = (over: Partial<SeatTimer> = {}): SeatTimer => ({
      seconds: 23,
      fraction: 0.5,
      usingBank: false,
      bankSeconds: 60,
      low: false,
      ...over,
    });

    it('shows the timer at the seat that has the turn, with the Time Bank beside it', async () => {
      const el = await renderWith({ p1: { status: '', timer: timer() } });
      const seat = el.querySelector('[data-seat="p1"]')!;
      expect(seat.querySelector('.timer')?.getAttribute('role')).toBe('timer');
      expect(seat.querySelector('.timer')?.getAttribute('aria-label')).toBe('23 seconds left');
      expect(seat.querySelector('.timer > span')?.textContent?.trim()).toBe('0:23');
      expect(seat.querySelector('.bank-left')?.textContent?.trim()).toBe('+1:00');
      expect(seat.querySelector('.bank-left')?.getAttribute('title')).toBe('Time Bank');
      expect(seat.querySelector('.timer')?.getAttribute('style')).toContain('--left: 50%');
      expect(seat.querySelector('.status')).toBeNull();
      expect(el.querySelectorAll('.timer')).toHaveLength(1);
    });

    it('names the Time Bank once the base time is used up', async () => {
      const el = await renderWith({
        p1: {
          status: '',
          timer: timer({ usingBank: true, seconds: 41, bankSeconds: 41, low: false }),
        },
      });
      const shown = el.querySelector('.timer')!;
      expect(shown.classList.contains('bank')).toBe(true);
      expect(shown.getAttribute('aria-label')).toBe('Time Bank: 41 seconds left');
      expect(shown.textContent?.trim()).toBe('Time Bank 0:41');
    });

    it('marks the last seconds', async () => {
      const el = await renderWith({ p1: { status: '', timer: timer({ seconds: 4, low: true }) } });
      expect(el.querySelector('.timer')?.classList.contains('low')).toBe(true);
    });

    it('replaces the text on a seat, and leaves the others to the engine', async () => {
      const el = await renderWith({ p2: { status: 'Sitting Out' } });
      expect(el.querySelector('[data-seat="p2"] .status')?.textContent).toBe('Sitting Out');
      // p0 (jam unë) dhe p1 mbeten me statusin e motorit: asnjë tekst
      expect(el.querySelector('[data-seat="p1"] .status')).toBeNull();
    });

    it('shows nothing extra when no seat info is given', async () => {
      const el = await render(state());
      expect(el.querySelector('.timer')).toBeNull();
    });
  });

  it('says who has been Eliminated and who Folded', async () => {
    const view = state();
    view.players[1] = { ...view.players[1], inHand: false };
    view.players[2] = { ...view.players[2], folded: true };
    const el = await render(view);
    expect(el.querySelector('[data-seat="p1"] .status')?.textContent).toBe('Eliminated');
    expect(el.querySelector('[data-seat="p2"] .status')?.textContent).toBe('Folded');
  });
});
