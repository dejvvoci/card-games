import { TestBed } from '@angular/core/testing';
import { ConnectionState } from './online-types';
import { PokerConnectionComponent } from './poker-connection.component';

describe('PokerConnectionComponent', () => {
  function render(state: ConnectionState) {
    const fixture = TestBed.createComponent(PokerConnectionComponent);
    fixture.componentRef.setInput('state', state);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it.each([
    ['connected', 'Connected'],
    ['reconnecting', 'Reconnecting…'],
    ['disconnected', 'Disconnected'],
    ['connecting', 'Connecting…'],
  ] as const)('says %s as "%s", in a live status region', (state, label) => {
    const { el } = render(state);
    expect(el.querySelector('[role="status"]')?.textContent?.trim()).toBe(label);
    expect(el.querySelector('.pill')?.getAttribute('data-state')).toBe(state);
  });

  it('offers "Retry now" only when disconnected', () => {
    expect(render('connected').el.querySelector('[data-action="retry"]')).toBeNull();
    expect(render('reconnecting').el.querySelector('[data-action="retry"]')).toBeNull();
    const { fixture, el } = render('disconnected');
    let retried = 0;
    fixture.componentInstance.retry.subscribe(() => retried++);
    el.querySelector<HTMLButtonElement>('[data-action="retry"]')!.click();
    expect(retried).toBe(1);
    expect(el.querySelector('[data-action="retry"]')?.textContent?.trim()).toBe('Retry now');
  });
});
