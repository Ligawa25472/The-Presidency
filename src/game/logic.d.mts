export interface LogicCounty {
  code: number;
  name: string;
  region: string;
  weight: number;
}
export interface GameState {
  support: Map<number, number>;
  turn: number;
  funds: number;
  actionsLeft: number;
  mediaUses: number;
  coalitionUses: Map<string, number>;
  rallyUses: Map<number, number>;
}
export interface EventOption {
  label: string;
  cost: number;
  national?: number;
  region?: number;
  funds?: number;
}
export interface GameEvent {
  title: string;
  body: string;
  a: EventOption;
  b: EventOption;
}
export interface ActionResult {
  ok: boolean;
  reason?: string;
  gain?: number;
  region?: string;
}
export const seeded: (n: number) => number;
export const clamp: (v: number, a?: number, b?: number) => number;
export const BALANCE: {
  turns: number;
  actionsPerTurn: number;
  startFunds: number;
  fundraisingPerTurn: number;
  costs: Record<string, number>;
  [key: string]: unknown;
};
export const saturation: (s: number) => number;
export function initialSupport(counties: LogicCounty[]): Map<number, number>;
export function createGame(counties: LogicCounty[]): GameState;
export function national(counties: LogicCounty[], support: Map<number, number>): number;
export function counties25(counties: LogicCounty[], support: Map<number, number>): number;
export function isWin(counties: LogicCounty[], support: Map<number, number>): boolean;
export function shiftAll(state: GameState, counties: LogicCounty[], delta: number): void;
export function shiftRegion(
  state: GameState,
  counties: LogicCounty[],
  region: string,
  delta: number,
): void;
export function weakestRegion(state: GameState, counties: LogicCounty[]): string;
export const EVENTS: GameEvent[];
export function eventForTurn(turn: number): GameEvent;
export function applyEvent(
  state: GameState,
  counties: LogicCounty[],
  choice: 'a' | 'b',
): ActionResult;
export function applyAction(
  state: GameState,
  counties: LogicCounty[],
  kind: string,
  county?: LogicCounty | null,
): ActionResult;
export function endTurn(state: GameState, counties: LogicCounty[]): boolean;
