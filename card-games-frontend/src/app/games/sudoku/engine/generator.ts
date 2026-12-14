import { CELLS } from './board';
import { CLUE_RANGE, Difficulty } from './difficulty';
import { createRng, randomSeed, shuffle } from './rng';
import { countSolutions, solve } from './solver';

export * from './difficulty';

export interface Puzzle {
  difficulty: Difficulty;
  seed: number;
  puzzle: number[];
  solution: number[];
}

export function generate(difficulty: Difficulty, seed: number = randomSeed()): Puzzle {
  const rng = createRng(seed);
  const [min, max] = CLUE_RANGE[difficulty];
  const target = min + Math.floor(rng() * (max - min + 1));
  const positions = Array.from({ length: CELLS }, (_, i) => i);

  // Nëse një zgjidhje e plotë s'lejon të zbresim deri te `max`, provohet një tjetër (rrallë ndodh).
  for (;;) {
    const solution = solve(new Array<number>(CELLS).fill(0), rng)!;
    const puzzle = [...solution];
    let clues = CELLS;

    for (const i of shuffle(positions, rng)) {
      if (clues <= target) break;
      const removed = puzzle[i];
      puzzle[i] = 0;
      if (countSolutions(puzzle, 2) === 1) clues--;
      else puzzle[i] = removed;
    }

    if (clues <= max) return { difficulty, seed, puzzle, solution };
  }
}
