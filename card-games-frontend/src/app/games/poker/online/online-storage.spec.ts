import { forgetSeat, loadSeat, savedSeats, saveSeat } from './online-storage';

const seat = (code: string) => ({ code, playerId: 'u1', seatSecret: `secret-${code}` });

describe('saved seats', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('remembers a seat per table code and forgets it on request', () => {
    saveSeat(seat('AAA'));
    saveSeat(seat('BBB'));
    expect(loadSeat('AAA')).toEqual(seat('AAA'));
    expect(loadSeat('CCC')).toBeNull();
    forgetSeat('AAA');
    expect(loadSeat('AAA')).toBeNull();
    expect(loadSeat('BBB')).toEqual(seat('BBB'));
  });

  it('keeps one seat per table: saving again replaces it', () => {
    saveSeat(seat('AAA'));
    saveSeat({ ...seat('AAA'), seatSecret: 'new' });
    expect(savedSeats()).toEqual([{ ...seat('AAA'), seatSecret: 'new' }]);
  });

  it('lists the newest seat first', () => {
    saveSeat(seat('AAA'));
    vi.advanceTimersByTime(1000);
    saveSeat(seat('BBB'));
    expect(savedSeats().map((s) => s.code)).toEqual(['BBB', 'AAA']);
  });

  it('drops seats older than a day', () => {
    saveSeat(seat('OLD'));
    vi.advanceTimersByTime(25 * 60 * 60 * 1000);
    saveSeat(seat('NEW'));
    expect(savedSeats().map((s) => s.code)).toEqual(['NEW']);
  });

  it('survives broken or tampered storage', () => {
    localStorage.setItem('card-games-poker-seats', '{not json');
    expect(savedSeats()).toEqual([]);
    localStorage.setItem('card-games-poker-seats', JSON.stringify({ a: 1 }));
    expect(savedSeats()).toEqual([]);
    localStorage.setItem(
      'card-games-poker-seats',
      JSON.stringify([{ code: 'X' }, null, 5, { ...seat('OK'), savedAt: Date.now() }]),
    );
    expect(savedSeats().map((s) => s.code)).toEqual(['OK']);
  });

  it('never returns the save time to callers', () => {
    saveSeat(seat('AAA'));
    expect(Object.keys(loadSeat('AAA')!).sort()).toEqual(['code', 'playerId', 'seatSecret']);
  });
});
