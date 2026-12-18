import { TestBed } from '@angular/core/testing';
import { DEFAULT_SETTINGS, TableSettings } from './online-types';
import { PokerCreateComponent } from './poker-create.component';

describe('PokerCreateComponent', () => {
  function render(inputs: { busy?: boolean; serverError?: string | null } = {}) {
    const fixture = TestBed.createComponent(PokerCreateComponent);
    if (inputs.busy !== undefined) fixture.componentRef.setInput('busy', inputs.busy);
    if (inputs.serverError !== undefined)
      fixture.componentRef.setInput('serverError', inputs.serverError);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const created: TableSettings[] = [];
    fixture.componentInstance.created.subscribe((s) => created.push(s));
    const field = (name: string) => el.querySelector<HTMLInputElement>(`[data-field="${name}"]`)!;
    const type = (name: string, value: string) => {
      field(name).value = value;
      field(name).dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const create = () => el.querySelector<HTMLButtonElement>('[data-action="create"]')!;
    const submit = () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      fixture.detectChanges();
    };
    return { fixture, el, created, field, type, create, submit };
  }

  it('starts with sensible settings and can be created right away', () => {
    const { el, create, field, submit, created } = render();
    expect(el.querySelector('h2')?.textContent).toBe('Create Table');
    expect(create().disabled).toBe(false);
    expect(field('startingStack').value).toBe('1000');
    expect(field('turnSeconds').value).toBe('30');
    expect(field('timeBankSeconds').value).toBe('60');
    expect(field('blindsUpEveryHands').value).toBe('0');
    submit();
    expect(created).toEqual([DEFAULT_SETTINGS]);
  });

  it('sends the values the host typed, as numbers', () => {
    const { el, type, submit, created, fixture } = render();
    [...el.querySelectorAll<HTMLButtonElement>('.chip')]
      .find((b) => b.textContent?.trim() === '3')!
      .click();
    fixture.detectChanges();
    type('startingStack', '2500');
    type('smallBlind', '10');
    type('bigBlind', '20');
    type('turnSeconds', '45');
    type('timeBankSeconds', '0');
    type('blindsUpEveryHands', '10');
    submit();
    expect(created).toEqual([
      {
        startingStack: 2500,
        smallBlind: 10,
        bigBlind: 20,
        maxPlayers: 3,
        turnSeconds: 45,
        timeBankSeconds: 0,
        blindsUpEveryHands: 10,
      },
    ]);
  });

  it('shows the problem and refuses impossible settings', () => {
    const { el, type, create, submit, created } = render();
    type('bigBlind', '200');
    expect(el.querySelector('[role="alert"]')?.textContent).toMatch(
      /at least 10 times the Big Blind/,
    );
    expect(create().disabled).toBe(true);
    submit();
    expect(created).toEqual([]);
  });

  it('treats an empty field as an error instead of silently using 0', () => {
    const { el, type, create } = render();
    type('turnSeconds', '');
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(create().disabled).toBe(true);
  });

  it('keeps the button off while the table is being created, and shows what the server said', () => {
    const { create, el } = render({ busy: true, serverError: 'Too many tables. Close one first.' });
    expect(create().disabled).toBe(true);
    expect(create().textContent?.trim()).toBe('Creating…');
    expect(el.querySelector('[role="alert"]')?.textContent).toBe(
      'Too many tables. Close one first.',
    );
  });

  it('says clearly that only virtual chips are used', () => {
    expect(render().el.textContent).toContain('Virtual chips only. No real money.');
  });
});
