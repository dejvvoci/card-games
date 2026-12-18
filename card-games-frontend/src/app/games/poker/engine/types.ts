/**
 * Tipat e motorit të Pokerit (Texas Hold'em No-Limit).
 * Gjendja është objekt i thjeshtë JSON, që të mund të ruhet lokalisht dhe të vazhdohet pas rifreskimit.
 */
import { Card } from '../../../models/card.model';

export type Street = 'PREFLOP' | 'FLOP' | 'TURN' | 'RIVER' | 'SHOWDOWN' | 'HAND_END';

export interface TableConfig {
  smallBlind: number;
  bigBlind: number;
  startingStack: number;
}

export interface Seat {
  id: string;
  name: string;
  isHuman: boolean;
}

export interface Player extends Seat {
  stack: number;
  /** [] kur s'merr pjesë në dorë (i eliminuar) */
  holeCards: Card[];
  /** Çipat e vëna në raundin aktual të basteve */
  bet: number;
  /** Gjithë çipat e vëna në këtë dorë */
  committed: number;
  folded: boolean;
  /** Basti më i lartë kur veproi për herë të fundit në këtë raund; null = s'ka vepruar ende */
  actedAtBet: number | null;
}

export type Action =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  /** amount = totali i bastit tim në këtë raund (jo sa shtoj) */
  | { type: 'bet'; amount: number }
  | { type: 'raise'; amount: number }
  | { type: 'allIn' };

export interface AmountRange {
  min: number;
  max: number;
}

export interface ValidActions {
  fold: true;
  check: boolean;
  /** Çipat që shtohen me call; null kur s'ka çfarë të barazohet */
  call: number | null;
  bet: AmountRange | null;
  /** "Raise deri në": totali i bastit në këtë raund */
  raise: AmountRange | null;
  /** Çipat që shtohen me all-in; null kur s'lejohet */
  allIn: number | null;
}

export interface Pot {
  amount: number;
  /** Lojtarët që kanë të drejtë mbi këtë pot */
  eligible: string[];
}

export interface PotResult extends Pot {
  winners: string[];
  shares: Record<string, number>;
}

export type HandCategory = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface ShownHand {
  category: HandCategory;
  /** 5 letrat që formojnë dorën, nga më e rëndësishmja; emrin e dorës e gjeneron state/hand-text */
  cards: Card[];
}

export interface HandResult {
  /** false kur fituesi mbeti vetëm (të tjerët bënë fold) — atëherë s'hapet asnjë letër */
  showdown: boolean;
  pots: PotResult[];
  hands: Record<string, ShownHand>;
}

export type LogEntry =
  | { type: 'blind'; playerId: string; amount: number; blind: 'small' | 'big' }
  /** amount: për call sa u shtua; për bet/raise/all-in totali i bastit në raund */
  | { type: 'action'; playerId: string; action: Action['type']; amount: number; allIn: boolean }
  | { type: 'street'; street: Street; cards: Card[] }
  /** Basti i pathirrur që i kthehet vënësit */
  | { type: 'return'; playerId: string; amount: number }
  | { type: 'win'; playerId: string; amount: number; pot: number };

export interface Table {
  config: TableConfig;
  /** Sipas ulëseve, në drejtim orar */
  players: Player[];
  handNumber: number;
  button: number;
  smallBlindSeat: number;
  bigBlindSeat: number;
  street: Street;
  board: Card[];
  /** Letrat e pashpërndara — sekret, s'del kurrë te getPublicState */
  deck: Card[];
  /** Ulësja që ka radhën; null kur raundi është mbyllur (thirr advance) */
  toAct: number | null;
  currentBet: number;
  /** Rritja minimale: madhësia e raise-it të plotë të fundit */
  minRaise: number;
  result: HandResult | null;
  log: LogEntry[];
}

export interface PublicPlayer extends Seat {
  stack: number;
  bet: number;
  committed: number;
  folded: boolean;
  allIn: boolean;
  inHand: boolean;
  /** Letrat e mia, ose të hapura në showdown; përndryshe null */
  holeCards: Card[] | null;
}

export interface PublicState {
  viewerId: string;
  config: TableConfig;
  players: PublicPlayer[];
  handNumber: number;
  button: number;
  smallBlindSeat: number;
  bigBlindSeat: number;
  street: Street;
  board: Card[];
  toAct: number | null;
  currentBet: number;
  minRaise: number;
  /** Pot-i kryesor dhe side pot-et, pa bastet që janë ende përpara lojtarëve */
  pots: Pot[];
  result: HandResult | null;
  log: LogEntry[];
}
