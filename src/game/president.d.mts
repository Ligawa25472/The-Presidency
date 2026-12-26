export const MINISTRIES:string[]; export const REGIONS:string[]; export const GROUPS:string[];
export interface Minister{name:string;competence:number;loyalty:number;integrity:number}
export interface Presidency{seed:number;quarter:number;ap:number;over:boolean;removed:boolean;impeach?:number;
 treasury:number;debt:number;inflation:number;unemployment:number;growth:number;costLiving:number;
 shilling:number;tax:number;approval:number;capital:number;seats:number;cohesion:number;corruption:number;
 media:number;protest:number;legacy:number;groups:Record<string,number>;regions:Record<string,number>;
 cabinet:Record<string,Minister|null>;candidates:Minister[];countyProjects:Record<string,number>;
 environment:number;resources:Record<string,number>;security:Record<string,number>;
 sectors:Record<string,number>;actionUses:Record<string,number>;
 bill:{title:string;popularity:number;whip:number}|null;
 pendingCrisis:{id:string;title:string;body:string;a:{label:string};b:{label:string}}|null;log:string[]}
export interface PresAction{id:string;cat:string;icon?:string;title:string;desc:string;needsCounty?:boolean;fx:Record<string,number>}
export const ACTIONS:PresAction[];
export function ensureState(st:Presidency):Presidency;
export function createPresidency(seed?:number):Presidency;
export function applyAction(st:Presidency,id:string,county?:{code:number;name?:string;region:string}|null):{ok:boolean;msg:string};
export function whipBill(st:Presidency):{ok:boolean;msg:string};
export function fireMinister(st:Presidency,m:string):{ok:boolean;msg:string};
export function appointMinister(st:Presidency,m:string,name:string):{ok:boolean;msg:string};
export function resolveCrisis(st:Presidency,c:string):{ok:boolean;msg:string};
export function endQuarter(st:Presidency):{events:string[];summary?:string;passed?:boolean;bill?:string;blocked?:boolean};
export function legacyGrade(st:Presidency):string;
export function reelection(st:Presidency):{win:boolean;pct:number;msg:string};
