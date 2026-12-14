import { findConflicts, indexOf, isComplete, isValidMove } from './board';
import { CLUE_RANGE, DIFFICULTIES, generate } from './generator';
import { countSolutions, solve } from './solver';

const parse = (s: string): number[] => [...s].map(Number);

const PUZZLE = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079');
const SOLUTION = parse('534678912672195348198342567859761423426853791713924856961537284287419635345286179');

describe('solver', () => {
  it('solves a known puzzle', () => {
    expect(solve(PUZZLE)).toEqual(SOLUTION);
    expect(countSolutions(PUZZLE, 2)).toBe(1);
  });

  it('solves a hard known puzzle', () => {
    const hard = parse('800000000003600000070090200050007000000045700000100030001000068008500010090000400');
    const result = solve(hard)!;
    expect(isComplete(result)).toBe(true);
    hard.forEach((v, i) => v && expect(result[i]).toBe(v));
  });

  it('stops counting at the limit', () => {
    expect(countSolutions(new Array(81).fill(0), 2)).toBe(2);
  });

  it('reports no solution for a contradictory board', () => {
    const bad = [...PUZZLE];
    bad[2] = 5;
    expect(solve(bad)).toBeNull();
    expect(countSolutions(bad, 2)).toBe(0);
  });
});

describe('move validation and win detection', () => {
  it('rejects a number already in the row, column or box', () => {
    expect(isValidMove(PUZZLE, 0, 2, 5)).toBe(false); // rreshti
    expect(isValidMove(PUZZLE, 0, 2, 8)).toBe(false); // kolona
    expect(isValidMove(PUZZLE, 0, 2, 9)).toBe(false); // kutia
    expect(isValidMove(PUZZLE, 0, 2, 4)).toBe(true);
    expect(isValidMove(PUZZLE, 0, 2, 0)).toBe(false);
    expect(isValidMove(PUZZLE, 0, 2, 10)).toBe(false);
  });

  it('ignores the value of the cell itself', () => {
    expect(isValidMove(SOLUTION, 0, 0, SOLUTION[0])).toBe(true);
  });

  it('detects a completed board only when correct', () => {
    expect(isComplete(SOLUTION)).toBe(true);
    expect(isComplete(PUZZLE)).toBe(false);
    const wrong = [...SOLUTION];
    wrong[indexOf(0, 0)] = SOLUTION[1];
    expect(isComplete(wrong)).toBe(false);
    expect(findConflicts(wrong).has(0)).toBe(true);
  });
});

describe('generator', () => {
  it('is reproducible from the seed', () => {
    expect(generate('medium', 1234)).toEqual(generate('medium', 1234));
    expect(generate('medium', 1).puzzle).not.toEqual(generate('medium', 2).puzzle);
  });

  for (const difficulty of DIFFICULTIES) {
    it(`always produces a unique ${difficulty} puzzle (50 seeds)`, () => {
      const [min, max] = CLUE_RANGE[difficulty];
      let slowest = 0;
      for (let seed = 1; seed <= 50; seed++) {
        const start = performance.now();
        const { puzzle, solution } = generate(difficulty, seed);
        slowest = Math.max(slowest, performance.now() - start);

        const clues = puzzle.filter(Boolean).length;
        expect(clues).toBeGreaterThanOrEqual(min);
        expect(clues).toBeLessThanOrEqual(max);
        expect(countSolutions(puzzle, 2)).toBe(1);
        expect(isComplete(solution)).toBe(true);
        expect(solve(puzzle)).toEqual(solution);
      }
      console.log(`${difficulty}: slowest generation ${slowest.toFixed(0)} ms`);
    }, 60_000);
  }
});
