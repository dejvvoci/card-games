import { PEERS } from '../engine/board';
import * as state from './sudoku-game';

const game = () => state.newGame('easy', 42);
const emptyCells = (g: state.SudokuGame) => g.values.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);

describe('sudoku game state', () => {
  it('keeps given cells read-only', () => {
    const g = game();
    const given = g.puzzle.findIndex((v) => v !== 0);
    expect(state.setValue(g, given, 1)).toBe(g);
    expect(state.erase(g, given)).toBe(g);
    expect(state.toggleNote(g, given, 1)).toBe(g);
  });

  it('removes matching notes from row, column and box when a number is placed', () => {
    let g = game();
    const i = emptyCells(g)[0];
    const peer = PEERS[i].find((j) => !g.values[j])!;
    const v = g.solution[i];
    g = state.toggleNote(g, peer, v);
    expect(state.noteValues(g.notes[peer])).toEqual([v]);
    g = state.setValue(g, i, v);
    expect(state.noteValues(g.notes[peer])).toEqual([]);
  });

  it('counts a mistake only for a rule conflict', () => {
    const g = game();
    const i = emptyCells(g)[0];
    const clash = g.values[PEERS[i].find((j) => g.values[j])!];
    expect(state.setValue(g, i, clash).mistakes).toBe(1);
    expect(state.setValue(g, i, g.solution[i]).mistakes).toBe(0);
  });

  it('supports undo and redo', () => {
    const g = game();
    const i = emptyCells(g)[0];
    const placed = state.setValue(g, i, g.solution[i]);
    const undone = state.undo(placed);
    expect(undone.values[i]).toBe(0);
    expect(state.redo(undone).values[i]).toBe(g.solution[i]);
  });

  it('reveals and counts hints, and keeps them after restart', () => {
    const g = game();
    const i = emptyCells(g)[3];
    const result = state.hint(g, i);
    expect(result.index).toBe(i);
    expect(result.game.values[i]).toBe(g.solution[i]);
    const restarted = state.restart({ ...result.game, elapsedMs: 9000 });
    expect(restarted.values).toEqual(g.puzzle);
    expect(restarted.hints).toBe(1);
    expect(restarted.elapsedMs).toBe(9000);
  });

  it('detects the win', () => {
    let g = game();
    for (const i of emptyCells(g)) g = state.setValue(g, i, g.solution[i]);
    expect(g.completed).toBe(true);
    expect(state.undo(g)).toBe(g);
  });
});
