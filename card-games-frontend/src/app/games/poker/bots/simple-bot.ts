/**
 * Bot i përkohshëm, derisa të vijnë tre nivelet e Fazës 3. Sheh vetëm gjendjen publike
 * (letrat e veta dhe atë që dinë të gjithë), si çdo lojtar.
 */
import { RandomInt } from '../engine/deck';
import { Action, PublicState, ValidActions } from '../engine/types';

export function chooseAction(view: PublicState, valid: ValidActions, random: RandomInt): Action {
  const roll = random(100);
  const range = valid.bet ?? valid.raise;
  if (range && roll < 10) return { type: valid.bet ? 'bet' : 'raise', amount: range.min };
  if (valid.check) return { type: 'check' };
  // bastet e vogla i ndjek shpesh, të mëdhatë më rrallë
  const cheap = valid.call! <= view.config.bigBlind * 4;
  return roll < (cheap ? 85 : 35) ? { type: 'call' } : { type: 'fold' };
}
