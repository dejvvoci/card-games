import { buildPots, splitPot } from './pots';

const put = (id: string, amount: number, folded = false) => ({ id, amount, folded });

describe('poker pots', () => {
  it('builds a main pot and two side pots for three different all-in stacks', () => {
    expect(buildPots([put('a', 100), put('b', 300), put('c', 600), put('d', 600)])).toEqual([
      { amount: 400, eligible: ['a', 'b', 'c', 'd'] },
      { amount: 600, eligible: ['b', 'c', 'd'] },
      { amount: 600, eligible: ['c', 'd'] },
    ]);
  });

  it('keeps the chips of folded players in the pot without making them eligible', () => {
    expect(buildPots([put('a', 80, true), put('b', 50), put('c', 100)])).toEqual([
      { amount: 150, eligible: ['b', 'c'] },
      { amount: 80, eligible: ['c'] },
    ]);
  });

  it('never loses chips put in above the highest live stake', () => {
    expect(buildPots([put('a', 200, true), put('b', 50), put('c', 50)])).toEqual([
      { amount: 300, eligible: ['b', 'c'] },
    ]);
  });

  it('gives odd chips to the first winners in the given order', () => {
    expect(splitPot(25, ['x', 'y'])).toEqual({ x: 13, y: 12 });
    expect(splitPot(101, ['x', 'y', 'z'])).toEqual({ x: 34, y: 34, z: 33 });
  });
});
