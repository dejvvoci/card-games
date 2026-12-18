import evaluatorHands from '../../../../../../poker-fixtures/evaluator-hands.json';
import scenarioData from '../../../../../../poker-fixtures/engine-scenarios.json';
import { Card } from '../../../models/card.model';
import { fullDeck } from './deck';
import { evaluate } from './evaluator';
import {
  advance,
  applyAction,
  createTable,
  getPublicState,
  getValidActions,
  startHand,
} from './table';
import { Action, Table } from './types';

/**
 * Motori Java (backend/…/poker/engine) kontrollohet me të njëjtat fixtures (poker-fixtures/).
 * Ky spec siguron që fixtures përputhen ende me motorin TypeScript, që është referenca: nëse
 * ndryshon rregulli këtu, fixtures duhen gjeneruar sërish dhe testi Java do të tregojë ndryshimin.
 */

interface FixtureHand {
  cards: string;
  category: number;
  score: number;
  best: string;
}

interface FixtureStep {
  op: 'start' | 'act' | 'advance';
  deck?: string;
  who?: string;
  action?: Action;
  error?: boolean;
  expect: { states: unknown[]; valid: unknown };
}

interface FixtureScenario {
  name: string;
  seats: number;
  stacks: number[];
  config: { smallBlind: number; bigBlind: number; startingStack: number };
  firstButton: number;
  steps: FixtureStep[];
}

const SUIT = { s: 'MAC', h: 'ZEMER', d: 'ROMB', c: 'SPATHI' } as const;
const LETTER = { MAC: 's', ZEMER: 'h', ROMB: 'd', SPATHI: 'c' } as const;
const RANKS = '23456789TJQKA';

const parseCards = (text: string): Card[] =>
  text
    .split(' ')
    .filter(Boolean)
    .map((t) => ({ rank: RANKS.indexOf(t[0]) + 2, suit: SUIT[t[1] as keyof typeof SUIT] }));
const cardText = (cards: readonly Card[]) =>
  cards.map((c) => RANKS[c.rank - 2] + LETTER[c.suit]).join(' ');

/** Prefiksi i dekut plotësohet me letrat e tjera sipas rendit të fullDeck() */
const completeDeck = (prefix: Card[]): Card[] => [
  ...prefix,
  ...fullDeck().filter((c) => !prefix.some((p) => p.rank === c.rank && p.suit === c.suit)),
];

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('poker engine fixtures shared with the Java server', () => {
  it('evaluator: every fixture hand gets the same category, score and best five cards', () => {
    const hands = evaluatorHands as unknown as FixtureHand[];
    expect(hands.length).toBeGreaterThan(500);
    for (const fixture of hands) {
      const hand = evaluate(parseCards(fixture.cards));
      expect([fixture.cards, hand.category, hand.score, cardText(hand.cards)]).toEqual([
        fixture.cards,
        fixture.category,
        fixture.score,
        fixture.best,
      ]);
    }
  });

  const scenarios = scenarioData as unknown as FixtureScenario[];

  it('has the scenarios the Java test relies on', () => {
    expect(scenarios.length).toBeGreaterThanOrEqual(10);
  });

  for (const scenario of scenarios) {
    it(`scenario: ${scenario.name}`, () => {
      const seats = Array.from({ length: scenario.seats }, (_, i) => ({
        id: `p${i}`,
        name: `P${i}`,
        isHuman: false,
      }));
      let table: Table = createTable(seats, scenario.config, scenario.firstButton);
      scenario.stacks.forEach((stack, i) => (table.players[i].stack = stack));

      scenario.steps.forEach((step, index) => {
        const where = `${scenario.name} / step ${index} ${step.op}`;
        const run = (): Table => {
          if (step.op === 'start') return startHand(table, completeDeck(parseCards(step.deck!)));
          if (step.op === 'act') return applyAction(table, step.who!, step.action!);
          return advance(table);
        };

        if (step.error) {
          expect(run, where).toThrow();
        } else {
          table = run();
        }

        expect(plain(getPublicState(table, 'p0')), `${where} p0`).toEqual(step.expect.states[0]);
        expect(plain(getPublicState(table, 'p1')), `${where} p1`).toEqual(step.expect.states[1]);
        const actor = table.toAct === null ? null : table.players[table.toAct].id;
        expect(
          actor === null ? null : plain(getValidActions(table, actor)),
          `${where} valid`,
        ).toEqual(step.expect.valid);
      });
    });
  }
});
