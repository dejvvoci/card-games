import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { seededRandomInt } from '../../engine/deck';
import { chipsWon } from '../../state/poker-session';
import { loadSession } from '../../state/poker-storage';
import { POKER_RANDOM, POKER_TIMING, PokerBoardComponent } from './poker-board.component';

/** Fjalë shqipe që s'duhet të mbeten brenda tavolinës */
const ALBANIAN =
  /\b(pot-i|hiq|kalo|paguaj|bast|rrit|dora|lojë|historia|letër|letrat|çift|tris|shkallë|ngjyrë|radha|fiton|mendon|hoqi|jashtë|hapen|çipa)\b/i;

describe('PokerBoardComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('card-games-auth', JSON.stringify({ token: 't', username: 'ana' }));
    TestBed.configureTestingModule({
      imports: [PokerBoardComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: POKER_TIMING,
          useValue: { botMinMs: 0, botMaxMs: 0, streetMs: 0, thinkMs: Infinity },
        },
        { provide: POKER_RANDOM, useFactory: () => seededRandomInt(5) },
      ],
    });
  });

  async function open() {
    const fixture = TestBed.createComponent(PokerBoardComponent);
    const component = fixture.componentInstance;
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();

    /** Pret derisa të jetë radha ime ose të mbarojë dora */
    const settle = async () => {
      for (let i = 0; i < 500; i++) {
        await fixture.whenStable();
        if (component.valid() || component.view()?.street === 'HAND_END') return;
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      throw new Error('Loja ngeci.');
    };
    const click = async (selector: string) => {
      el.querySelector<HTMLButtonElement>(selector)!.click();
      await fixture.whenStable();
    };
    const labels = (selector: string) =>
      [...el.querySelectorAll(selector)].map((card) => card.getAttribute('aria-label'));

    return { fixture, component, el, settle, click, labels };
  }

  it('starts a table from the setup screen and keeps the bots’ cards face down', async () => {
    const { component, el, settle, click, labels } = await open();
    const bots = [...el.querySelectorAll<HTMLButtonElement>('.bots button')];
    bots[1].click();
    await click('[data-action="start"]');
    await settle();

    expect(el.querySelectorAll('.seat')).toHaveLength(3);
    expect(labels('[data-seat="ti"] app-poker-card')).not.toContain('Face-down card');
    for (const seat of ['bot-1', 'bot-2']) {
      const cards = labels(`[data-seat="${seat}"] app-poker-card`);
      expect(cards.every((label) => label === 'Face-down card')).toBe(true);
    }
    expect(
      component
        .view()!
        .players.slice(1)
        .every((p) => p.holeCards === null),
    ).toBe(true);
  });

  it('refuses to start with impossible blinds', async () => {
    const { el, fixture } = await open();
    const bigBlind = el.querySelector<HTMLInputElement>('[data-field="bigBlind"]')!;
    bigBlind.value = '500';
    bigBlind.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(el.querySelector<HTMLButtonElement>('[data-action="start"]')!.disabled).toBe(true);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('10 herë');
  });

  it('offers only valid actions and keeps the amount inside the limits', async () => {
    const { component, el, settle, fixture } = await open();
    component.start({ bots: 1, startingStack: 1000, smallBlind: 5, bigBlind: 10, level: 'medium' });
    await settle();
    // bot-i mund ta mbyllë dorën e parë vetë me fold; vazhdo derisa të vijë radha ime
    while (!component.valid()) {
      component.deal();
      await settle();
    }
    const valid = component.valid()!;

    expect(!!el.querySelector('[data-action="check"]')).toBe(valid.check);
    expect(!!el.querySelector('[data-action="call"]')).toBe(valid.call !== null);

    const range = (valid.bet ?? valid.raise)!;
    const box = el.querySelector<HTMLInputElement>('input[type="number"]')!;
    const type = async (value: string) => {
      box.value = value;
      box.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    const raiseButton = () => el.querySelector('[data-action="raise"]')!.textContent!.trim();

    await type('999999');
    expect(box.value).toBe(String(range.max));
    expect(raiseButton()).toBe(`All-in ${range.max.toLocaleString('en-US')}`);
    await type('1');
    expect(box.value).toBe(String(range.min));
    expect(raiseButton()).toContain(range.min.toLocaleString('en-US'));
  });

  it('plays a hand to the end, records it once and deals the next one', async () => {
    const { component, el, settle, click } = await open();
    component.start({ bots: 2, startingStack: 1000, smallBlind: 5, bigBlind: 10, level: 'medium' });
    await settle();
    while (component.view()!.street !== 'HAND_END') {
      await click(component.valid()!.check ? '[data-action="check"]' : '[data-action="call"]');
      await settle();
    }

    const session = component.session()!;
    const request = TestBed.inject(HttpTestingController).expectOne((r) =>
      r.url.endsWith('/poker/results'),
    );
    expect(request.request.body).toEqual({
      clientId: `${session.id}:1`,
      potWon: chipsWon(session.table, 'ti'),
    });
    request.flush(null);

    expect(el.querySelector('.result')?.textContent).toMatch(/wins? [\d,]+/);
    await click('[data-action="next"]');
    expect(component.view()!.handNumber).toBe(2);
  });

  it('continues the same hand after a reload', async () => {
    const first = await open();
    first.component.start({
      bots: 3,
      startingStack: 500,
      smallBlind: 5,
      bigBlind: 10,
      level: 'medium',
    });
    await first.settle();
    const before = first.component.view();
    first.fixture.destroy();

    const again = await open();
    expect(again.component.choosing()).toBe(false);
    expect(again.component.view()).toEqual(before);
    expect(loadSession('ana')!.setup.startingStack).toBe(500);
  });

  it('writes everything inside the table in English, with commas in the numbers', async () => {
    const { component, el, settle, click } = await open();
    component.start({
      bots: 2,
      startingStack: 12000,
      smallBlind: 100,
      bigBlind: 200,
      level: 'medium',
    });
    await settle();

    const seen: string[] = [];
    const collect = () => {
      const copy = el.cloneNode(true) as HTMLElement;
      copy.querySelector('.back-btn')?.remove(); // "← Lojërat" është navigim jashtë tavolinës
      seen.push(copy.textContent ?? '');
      for (const node of copy.querySelectorAll('[aria-label], [title]')) {
        seen.push(node.getAttribute('aria-label') ?? '', node.getAttribute('title') ?? '');
      }
    };

    expect(el.querySelector('.info')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Hand 1 · Blinds 100/200 · Medium',
    );
    expect(el.querySelector('[data-seat="ti"] .name')?.textContent).toBe('You');
    for (const stack of el.querySelectorAll('.stack')) {
      expect(stack.textContent).toMatch(/^\d{1,3}(,\d{3})+$/);
    }
    collect();
    await click('[data-action="rankings"]');
    collect();
    await click('app-poker-rankings .close');
    while (component.view()!.street !== 'HAND_END') {
      await click(component.valid()!.check ? '[data-action="check"]' : '[data-action="call"]');
      await settle();
      collect();
    }

    const text = seen.join(' | ');
    expect(text).not.toMatch(/[ëçËÇ]/);
    expect(text).not.toMatch(ALBANIAN);
    expect(el.querySelector('[data-action="next"]')?.textContent?.trim()).toBe('New Hand');
    expect(el.querySelector('.result')?.textContent).toMatch(/wins? [\d,]+/);
  });

  it('inside the Poker entry screen, back leaves through the output instead of navigating away', async () => {
    const { fixture, component, el, click } = await open();
    fixture.componentRef.setInput('embedded', true);
    let left = 0;
    component.left.subscribe(() => left++);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    await click('.back-btn');
    expect(left).toBe(1);
    expect(navigate).not.toHaveBeenCalled();
    expect(el.querySelector('.back-btn')).not.toBeNull();
  });

  it('on its own, back goes to the list of games', async () => {
    const { component } = await open();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    component.back();
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('opens the Hand Rankings panel from a button on the table and gives the focus back', async () => {
    const { component, el, settle, click } = await open();
    component.start({ bots: 1, startingStack: 1000, smallBlind: 5, bigBlind: 10, level: 'medium' });
    await settle();
    const button = el.querySelector<HTMLButtonElement>('[data-action="rankings"]')!;
    expect(button.textContent?.trim()).toBe('Hand Rankings');

    await click('[data-action="rankings"]');
    expect(el.querySelectorAll('app-poker-rankings li')).toHaveLength(10);
    await click('app-poker-rankings .close');
    expect(el.querySelector('app-poker-rankings')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('announces the end of the game and returns to the setup screen', async () => {
    const { component, el, settle, click, fixture } = await open();
    component.start({ bots: 1, startingStack: 100, smallBlind: 5, bigBlind: 10, level: 'medium' });
    for (let i = 0; i < 200 && !component.over(); i++) {
      await settle();
      const valid = component.valid();
      if (valid) {
        component.act({ type: valid.allIn !== null ? 'allIn' : valid.check ? 'check' : 'call' });
      } else if (!component.over()) {
        component.deal();
      }
    }
    await fixture.whenStable();

    expect(component.over()).toBe(true);
    expect(el.querySelector('.verdict')?.textContent).toMatch(/Winner|Eliminated/);
    await click('[data-action="again"]');
    expect(el.querySelector('[data-action="start"]')).not.toBeNull();
    expect(el.querySelector('[data-action="resume"]')).toBeNull();
  });
});
