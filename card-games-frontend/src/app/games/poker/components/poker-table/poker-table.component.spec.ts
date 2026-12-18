import { TestBed } from '@angular/core/testing';
import { createTable, getPublicState, startHand } from '../../engine/table';
import { PublicState } from '../../engine/types';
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

  it('says who has been Eliminated and who Folded', async () => {
    const view = state();
    view.players[1] = { ...view.players[1], inHand: false };
    view.players[2] = { ...view.players[2], folded: true };
    const el = await render(view);
    expect(el.querySelector('[data-seat="p1"] .status')?.textContent).toBe('Eliminated');
    expect(el.querySelector('[data-seat="p2"] .status')?.textContent).toBe('Folded');
  });
});
