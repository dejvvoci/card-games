import { TestBed } from '@angular/core/testing';
import { Action, ValidActions } from '../../engine/types';
import { PokerActionsComponent } from './poker-actions.component';

const FACING_BET: ValidActions = {
  fold: true,
  check: false,
  call: 200,
  bet: null,
  raise: { min: 400, max: 1250 },
  allIn: 1250,
};
const NO_BET: ValidActions = {
  fold: true,
  check: true,
  call: null,
  bet: { min: 10, max: 1000 },
  raise: null,
  allIn: 1000,
};

describe('PokerActionsComponent', () => {
  async function render(valid: ValidActions, pot = 600, currentBet = 200) {
    const fixture = TestBed.createComponent(PokerActionsComponent);
    fixture.componentRef.setInput('valid', valid);
    fixture.componentRef.setInput('pot', pot);
    fixture.componentRef.setInput('currentBet', currentBet);
    const acted: Action[] = [];
    fixture.componentInstance.acted.subscribe((a) => acted.push(a));
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const text = (selector: string) => el.querySelector(selector)?.textContent?.trim();
    const presets = () =>
      [...el.querySelectorAll('.preset')].map((b) => (b.textContent ?? '').trim());
    const press = async (label: string) => {
      const button = [...el.querySelectorAll<HTMLButtonElement>('.preset')].find(
        (b) => b.textContent?.trim() === label,
      )!;
      button.click();
      await fixture.whenStable();
    };
    return { fixture, component: fixture.componentInstance, el, acted, text, presets, press };
  }

  it('labels the buttons with the amounts: Call 200, Raise to 400', async () => {
    const { text } = await render(FACING_BET);
    expect(text('[data-action="fold"]')).toBe('Fold');
    expect(text('[data-action="call"]')).toBe('Call 200');
    expect(text('[data-action="raise"]')).toBe('Raise to 400');
    expect(text('[data-action="check"]')).toBeUndefined();
  });

  it('says Bet and Check when there is nothing to call', async () => {
    const { component, fixture, text } = await render(NO_BET, 600, 0);
    expect(text('[data-action="check"]')).toBe('Check');
    expect(text('[data-action="call"]')).toBeUndefined();
    component.set(300);
    await fixture.whenStable();
    expect(text('[data-action="raise"]')).toBe('Bet 300');
  });

  it('writes the amounts with commas and says All-in at the top of the range', async () => {
    const { component, fixture, text } = await render(FACING_BET);
    component.set(600);
    await fixture.whenStable();
    expect(text('[data-action="raise"]')).toBe('Raise to 600');
    component.set(5000);
    await fixture.whenStable();
    expect(text('[data-action="raise"]')).toBe('All-in 1,250');
  });

  it('calls it All-in when the call takes the whole stack', async () => {
    const { text } = await render({ ...FACING_BET, call: 150, allIn: 150, raise: null });
    expect(text('[data-action="call"]')).toBe('All-in 150');
  });

  it('offers the presets ½ Pot, ¾ Pot, Pot and All-in', async () => {
    const { presets } = await render(FACING_BET);
    expect(presets()).toEqual(['½ Pot', '¾ Pot', 'Pot', 'All-in']);
  });

  it('sets the amounts of the presets from the pot', async () => {
    // pot 600, basti 200, call 200: "Pot" = 200 + (600 + 200)
    const { press, text } = await render(FACING_BET);
    await press('½ Pot');
    expect(text('[data-action="raise"]')).toBe('Raise to 600');
    await press('¾ Pot');
    expect(text('[data-action="raise"]')).toBe('Raise to 800');
    await press('Pot');
    expect(text('[data-action="raise"]')).toBe('Raise to 1,000');
    await press('All-in');
    expect(text('[data-action="raise"]')).toBe('All-in 1,250');
  });

  it('sends only the action and the amount as a whole number', async () => {
    const { component, fixture, el, acted } = await render(FACING_BET);
    component.set(612.6);
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('[data-action="raise"]')!.click();
    el.querySelector<HTMLButtonElement>('[data-action="call"]')!.click();
    el.querySelector<HTMLButtonElement>('[data-action="fold"]')!.click();
    expect(acted).toEqual([{ type: 'raise', amount: 613 }, { type: 'call' }, { type: 'fold' }]);
  });

  it('disables every control while the action waits for the server', async () => {
    const { fixture, el, acted } = await render(FACING_BET);
    fixture.componentRef.setInput('disabled', true);
    await fixture.whenStable();
    const controls = [
      ...el.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input'),
    ];
    expect(controls.length).toBeGreaterThan(6);
    expect(controls.every((c) => c.disabled)).toBe(true);
    el.querySelector<HTMLButtonElement>('[data-action="call"]')!.click();
    expect(acted).toEqual([]);
    fixture.componentRef.setInput('disabled', false);
    await fixture.whenStable();
    expect(el.querySelector<HTMLButtonElement>('[data-action="call"]')!.disabled).toBe(false);
  });

  it('labels the controls in English for screen readers', async () => {
    const { el } = await render(FACING_BET);
    expect(el.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Your actions');
    expect(el.querySelector('input[type="range"]')?.getAttribute('aria-label')).toBe(
      'Bet amount slider',
    );
    expect(el.querySelector('input[type="number"]')?.getAttribute('aria-label')).toBe('Amount');
  });
});
