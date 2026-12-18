import { TestBed } from '@angular/core/testing';
import { PokerRankingsComponent } from './poker-rankings.component';

describe('PokerRankingsComponent', () => {
  async function render() {
    const fixture = TestBed.createComponent(PokerRankingsComponent);
    let closed = 0;
    fixture.componentInstance.closed.subscribe(() => closed++);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement, closed: () => closed };
  }

  it('lists the ten hands from the strongest, each with five example cards', async () => {
    const { el } = await render();
    const rows = [...el.querySelectorAll('li')];
    expect(rows.map((r) => r.querySelector('strong')!.textContent)).toEqual([
      'Royal Flush',
      'Straight Flush',
      'Four of a Kind',
      'Full House',
      'Flush',
      'Straight',
      'Three of a Kind',
      'Two Pair',
      'One Pair',
      'High Card',
    ]);
    for (const row of rows) expect(row.querySelectorAll('app-poker-card')).toHaveLength(5);
    expect(rows[0].querySelector('app-poker-card')!.getAttribute('aria-label')).toBe(
      'Ace of Spades',
    );
  });

  it('explains the kicker and the split pot in English', async () => {
    const { el } = await render();
    const sections = [...el.querySelectorAll('section')].map((s) => s.textContent);
    expect(sections[0]).toContain('Kicker');
    expect(sections[0]).toContain('Ace kicker beats One Pair, Queens with a King kicker');
    expect(sections[1]).toContain('Split Pot');
    expect(sections[1]).toContain('split equally');
  });

  it('is a dialog that takes the focus and keeps it', async () => {
    const { el } = await render();
    const dialog = el.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('rankings-title');
    expect(el.querySelector('#rankings-title')!.textContent).toBe('Hand Rankings');
    expect(document.activeElement).toBe(el.querySelector('.close'));

    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    dialog.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
  });

  it('closes with the button, the backdrop and Escape', async () => {
    const { el, closed } = await render();
    el.querySelector<HTMLButtonElement>('.close')!.click();
    el.querySelector<HTMLElement>('.backdrop')!.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closed()).toBe(3);
  });
});
