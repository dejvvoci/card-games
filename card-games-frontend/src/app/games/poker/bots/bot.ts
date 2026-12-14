import { Action } from '../engine/types';
import { easyBot } from './easy-bot';
import { hardBot } from './hard-bot';
import { mediumBot } from './medium-bot';
import { BotInput, BotLevel } from './types';

const BOTS: Record<BotLevel, (input: BotInput) => Action> = {
  easy: easyBot,
  medium: mediumBot,
  hard: hardBot,
};

export const chooseAction = (level: BotLevel, input: BotInput): Action => BOTS[level](input);
