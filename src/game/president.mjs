// President Simulator — pure governing logic, shared by game UI and
// scripts/simulate-president.mjs so simulated balance = shipped balance.
// 5 years = 20 quarters. All state is JSON-serialisable (localStorage save).
export const clamp=(v,lo=0,hi=100)=>Math.min(hi,Math.max(lo,v));
function rng(state){ state.seed=(state.seed*1664525+1013904223)>>>0; return state.seed/4294967296; }
export const MINISTRIES=['Treasury','Health','Education','Roads & Transport','Agriculture','Interior & Security','Trade & Industry','Energy'];
const NAMES=['Wanjiku Njoroge','Kiprop Bett','Amina Said','Mutua Kilonzo','Chebet Rono','Barasa Wekesa','Njeri Kamau','Onyango Were','Fatuma Ali','Karanja Mwangi','Achieng Odhiambo','Korir Kipchoge','Wafula Simiyu','Muthoni Githinji','Hassan Mohamed','Nyambura Kariuki','Lemayian Ole Lenku','Atieno Okoth','Maina Ndungu','Zawadi Mwalimu','Kiptoo Sang','Wambui Gitau','Ekiru Losike','Moraa Nyakundi'];
export const REGIONS=['Nairobi','Central','Rift Valley','Western','Nyanza','Coast','Eastern','North Eastern'];
export const GROUPS=['Youth','Farmers','Business','Workers','Parents','Elders'];

export function createPresidency(seed=2027){
 const st={seed,quarter:1,ap:3,over:false,removed:false,
  treasury:280,debt:68,inflation:6.4,unemployment:12.6,growth:4.8,costLiving:100,shilling:129,tax:1,
  approval:54,capital:60,seats:212,cohesion:62,corruption:38,media:52,protest:22,legacy:0,
  groups:{Youth:52,Farmers:55,Business:53,Workers:51,Parents:56,Elders:57},
  regions:Object.fromEntries(REGIONS.map((r,i)=>[r,50+((seed+i*7)%9)])),
  cabinet:{},candidates:[],countyProjects:{},actionUses:{},environment:58,
  resources:{Oil:22,Titanium:30,'Soda ash':44,Gold:26,Geothermal:48,Water:40,Forests:52,Wildlife:62,Agriculture:55,Fisheries:34},
  security:{KDF:58,Police:52,Border:50,Intelligence:48,'Disaster response':45,Peacekeeping:60,'Terror risk':42},
  sectors:{Health:52,Education:55,Housing:38,Transport:46,Energy:54,Justice:47,Trade:52},
  bill:null,pendingCrisis:null,log:[]};
 NAMES.forEach((name,i)=>st.candidates.push({name,
  competence:45+((seed*(i+3))%50),loyalty:40+((seed*(i+5))%55),integrity:35+((seed*(i+7))%60)}));
 MINISTRIES.forEach((m,i)=>{ st.cabinet[m]=st.candidates[i]; });
 st.candidates=st.candidates.slice(8);
 newBill(st); return st;
}
const BILLS=[['Affordable Housing Levy Bill',58],['County Revenue Share Bill',66],['Digital Economy Bill',52],
 ['Agriculture Subsidy Bill',70],['Health Insurance Reform Bill',55],['Anti-Corruption Courts Bill',62],
 ['Youth Employment Bill',74],['Roads Maintenance Fund Bill',60],['Education Funding Bill',68],
 ['Small Business Tax Relief Bill',57],['Water & Irrigation Bill',64],['Police Reform Bill',49]];
function newBill(st){ const [title,pop]=BILLS[Math.floor(rng(st)*BILLS.length)];
 st.bill={title,popularity:pop,whip:0}; }

export const ACTIONS=[
 {id:'tax-rich',cat:'Economy',title:'Tax the wealthy & big firms',desc:'+Revenue, business grumbles',fx:{treasury:70,Business:-6,approval:2,capital:-4}},
 {id:'tax-cut',cat:'Economy',title:'Cut PAYE & fuel tax',desc:'Cheaper living, less revenue',fx:{treasury:-40,costLiving:-3,Workers:6,approval:4,debt:1.2}},
 {id:'fuel-subsidy',cat:'Economy',title:'Fuel & unga subsidy',desc:'Prices fall now, debt rises',fx:{treasury:-45,costLiving:-4,inflation:-0.7,approval:5,debt:1.6,Parents:6}},
 {id:'health',cat:'Services',title:'Fund hospitals & SHA',desc:'Health up, treasury down',fx:{treasury:-35,approval:4,Parents:7,Elders:6,debt:0.8}},
 {id:'education',cat:'Services',title:'Build classrooms, hire teachers',desc:'Parents & youth cheer',fx:{treasury:-33,approval:4,Parents:7,Youth:5,debt:0.7}},
 {id:'roads',cat:'Services',title:'Roads & rail programme',desc:'Jobs + trade, slow payoff',fx:{treasury:-48,growth:0.5,unemployment:-0.5,Business:5,debt:1.4}},
 {id:'agriculture',cat:'Services',title:'Fertiliser & irrigation',desc:'Farmers win, food cheaper',fx:{treasury:-30,Farmers:9,costLiving:-2,inflation:-0.4,debt:0.7}},
 {id:'youth-jobs',cat:'People',title:'Youth jobs & digital hubs',desc:'Youth approval + jobs',fx:{treasury:-28,Youth:10,unemployment:-0.7,approval:3,debt:0.6}},
 {id:'housing',cat:'People',title:'Affordable housing drive',desc:'Workers cheer, costly',fx:{treasury:-43,Workers:8,unemployment:-0.4,approval:3,debt:1.2}},
 {id:'borrow',cat:'Economy',title:'Borrow on Eurobond market',desc:'Cash now, debt + shilling risk',fx:{treasury:150,debt:3.2,shilling:2,Business:-2}},
 {id:'austerity',cat:'Economy',title:'Austerity: cut wastage',desc:'Debt down, services squeezed',fx:{treasury:60,debt:-1.8,approval:-3,Workers:-4,Business:4}},
 {id:'anti-corruption',cat:'Integrity',title:'EACC crackdown',desc:'Corruption down, allies nervous',fx:{corruption:-12,approval:5,media:6,cohesion:-7,capital:-5}},
 {id:'media',cat:'People',title:'Town halls & media tour',desc:'Explain yourself to Kenya',fx:{media:9,approval:3,protest:-6,treasury:-8}},
 {id:'security',cat:'Integrity',title:'Police & border security',desc:'Safety up, rights groups watch',fx:{treasury:-25,approval:3,Elders:4,Youth:-3,debt:0.5}},
 {id:'trade',cat:'Economy',title:'Trade deal & exports push',desc:'Growth + shilling stronger',fx:{growth:0.6,shilling:-3,Business:7,Farmers:3,treasury:25}},
 {id:'county-fund',cat:'Counties',title:'Fund a county project',desc:'Pick a county on the map first',fx:{treasury:-23,approval:2,debt:0.5},needsCounty:true},
 {id:'oil-licence',cat:'Resources',title:'Turkana oil licence round',desc:'Royalties up, environment & county share matter',fx:{treasury:55,'res:Oil':14,environment:-5,corruption:3,approval:1}},
 {id:'titanium',cat:'Resources',title:'Kwale titanium expansion',desc:'Exports up, coast watches pollution',fx:{treasury:40,'res:Titanium':12,environment:-4,Business:3}},
 {id:'soda-ash',cat:'Resources',title:'Soda ash & minerals deal',desc:'Steady royalties, protect the lake',fx:{treasury:32,'res:Soda ash':10,environment:-2}},
 {id:'gold',cat:'Resources',title:'Formalise gold mining',desc:'Miners licensed, smuggling down',fx:{treasury:30,'res:Gold':12,corruption:-3,Youth:3,environment:-2}},
 {id:'geothermal',cat:'Resources',title:'Geothermal power expansion',desc:'Cheap clean power, Rift Valley jobs',fx:{treasury:-42,'res:Geothermal':14,'sector:Energy':9,environment:3,Business:4}},
 {id:'water',cat:'Resources',title:'Dams & water for all',desc:'Drought-proof counties',fx:{treasury:-45,'res:Water':13,Farmers:6,approval:3}},
 {id:'forests',cat:'Resources',title:'Protect & replant forests',desc:'Carbon money, loggers angry',fx:{treasury:-18,'res:Forests':13,environment:9,approval:3,corruption:-2}},
 {id:'wildlife',cat:'Resources',title:'Wildlife & tourism push',desc:'Visitors bring dollars, rangers funded',fx:{treasury:-22,'res:Wildlife':12,environment:5,Business:4,approval:2}},
 {id:'fisheries',cat:'Resources',title:'Blue economy & fisheries',desc:'Coast & lake jobs, cold chains',fx:{treasury:-26,'res:Fisheries':13,Youth:4,approval:2}},
 {id:'agri-exports',cat:'Resources',title:'Tea, coffee & avocado exports',desc:'Farmers earn more abroad',fx:{treasury:24,'res:Agriculture':9,Farmers:7,shilling:-2}},
 {id:'env-enforce',cat:'Resources',title:'Pollution enforcement',desc:'Fines for polluters, rivers clean',fx:{treasury:18,environment:8,corruption:-3,Business:-3,approval:3}},
 {id:'kdf',cat:'Security',title:'KDF readiness & welfare',desc:'Training, housing, equipment upkeep',fx:{treasury:-48,'sec:KDF':12,'sec:Terror risk':-5,approval:2,debt:0.5}},
 {id:'police-reform',cat:'Security',title:'Police reform & community policing',desc:'Trust up, crime down',fx:{treasury:-36,'sec:Police':12,approval:4,Youth:4,corruption:-3}},
 {id:'border',cat:'Security',title:'Border security & surveillance',desc:'Smuggling & incursions down',fx:{treasury:-34,'sec:Border':12,'sec:Terror risk':-6}},
 {id:'intel',cat:'Security',title:'Intelligence & cyber defence',desc:'Prevent attacks, protect systems',fx:{treasury:-30,'sec:Intelligence':13,'sec:Terror risk':-7,corruption:1}},
 {id:'disaster',cat:'Security',title:'Disaster response corps',desc:'Flood/drought rescue ready',fx:{treasury:-28,'sec:Disaster response':14,approval:4}},
 {id:'peacekeeping',cat:'Security',title:'Peacekeeping missions',desc:'Kenya respected, UN reimburses',fx:{treasury:22,'sec:Peacekeeping':11,media:4,approval:2}},
 {id:'arms-deal',cat:'Security',title:'Defence equipment deal',desc:'Capability up, debt & scrutiny too',fx:{treasury:-65,'sec:KDF':9,debt:1.1,corruption:4,media:-3}},
 {id:'health-insurance',cat:'Services',title:'Universal health cover push',desc:'SHA works for everyone',fx:{treasury:-40,'sector:Health':12,Parents:6,approval:3}},
 {id:'education-quality',cat:'Services',title:'CBC quality & school meals',desc:'Learning + nutrition up',fx:{treasury:-38,'sector:Education':12,Parents:6,Youth:3}},
 {id:'housing-fund',cat:'Services',title:'Housing fund & slum upgrade',desc:'Roofs, water, dignity',fx:{treasury:-48,'sector:Housing':13,Workers:6,unemployment:-0.3}},
 {id:'transport',cat:'Services',title:'Matatu, BRT & rail upgrade',desc:'Nairobi moves again',fx:{treasury:-52,'sector:Transport':13,Business:4,Workers:4,environment:2}},
 {id:'energy-access',cat:'Services',title:'Last-mile electricity',desc:'Homes & kiosks connected',fx:{treasury:-40,'sector:Energy':11,approval:4,Youth:3}},
 {id:'justice',cat:'Integrity',title:'Courts & legal aid reform',desc:'Cases move, justice for all',fx:{treasury:-26,'sector:Justice':13,corruption:-5,approval:3,media:3}},
 {id:'foreign',cat:'Economy',title:'Foreign partnerships & diaspora',desc:'Investment, remittances, respect',fx:{treasury:34,'sector:Trade':10,Business:4,media:3}},
];
function applyFx(st,fx){
 for(const [k,v] of Object.entries(fx)){
  if(k.startsWith('res:')){const n=k.slice(4);st.resources[n]=clamp((st.resources[n]||40)+v);continue;}
  if(k.startsWith('sec:')){const n=k.slice(4);st.security[n]=clamp((st.security[n]||50)+v);continue;}
  if(k.startsWith('sector:')){const n=k.slice(7);st.sectors[n]=clamp((st.sectors[n]||50)+v);continue;}
  if(k==='environment'){st.environment=clamp(st.environment+v);continue;}
  if(k in st.groups) st.groups[k]=clamp(st.groups[k]+(v>0?v*(104-st.groups[k])/72:v));
  else if(k==='treasury') st.treasury+=v;
  else if(k==='debt') st.debt=clamp(st.debt+v,30,110);
  else if(k==='inflation') st.inflation=clamp(st.inflation+v,1,22);
  else if(k==='unemployment') st.unemployment=clamp(st.unemployment+v,4,26);
  else if(k==='growth') st.growth=clamp(st.growth+v,-2,10);
  else if(k==='costLiving') st.costLiving=clamp(st.costLiving+v,82,150);
  else if(k==='shilling') st.shilling=clamp(st.shilling+v,95,190);
  else if(k in st) st[k]=clamp(st[k]+(k==='approval'&&v>0?v*(104-st.approval)/72:v));
 }
}
export function ensureState(st){
 const fresh=createPresidency(st.seed||2027);
 for(const k of ['resources','security','sectors','actionUses','countyProjects','groups','regions'])
  if(!st[k])st[k]=fresh[k];
 if(st.environment===undefined)st.environment=58;
 return st;
}
const FX_LABEL={approval:'approval',costLiving:'cost of living',unemployment:'people out of work',
 inflation:'inflation',debt:'debt',growth:'growth',shilling:'shilling per dollar',corruption:'corruption',
 media:'press mood',protest:'protests',capital:'political capital',cohesion:'coalition loyalty',
 environment:'environment'};
export function applyAction(st,id,county=null){
 if(st.over||st.pendingCrisis) return {ok:false,msg:'Deal with the crisis first!'};
 if(st.ap<=0) return {ok:false,msg:'No moves left — end the quarter.'};
 const a=ACTIONS.find(x=>x.id===id); if(!a) return {ok:false,msg:'Unknown action'};
 if(a.needsCounty&&!county) return {ok:false,msg:'Tap a county on the map first.'};
 st.ap--; const uses=st.actionUses[id]||0; st.actionUses[id]=uses+1;
 const scaled={}; for(const [k,v] of Object.entries(a.fx))
  scaled[k]=k==='treasury'?v:v*Math.pow(0.72,uses);
 const preApproval=st.approval,preGroups={...st.groups};
 applyFx(st,scaled);
 if(id==='tax-rich')st.tax=clamp(st.tax+0.06,0.8,1.3);
 if(id==='tax-cut')st.tax=clamp(st.tax-0.06,0.8,1.3);
 if(id==='county-fund'&&county){
  st.countyProjects[county.code]=(st.countyProjects[county.code]||0)+1;
  if(county.region in st.regions) st.regions[county.region]=clamp(st.regions[county.region]+5);
  st.legacy+=5;
 }
 st.legacy+=1;
 const fxText=Object.entries(scaled).filter(([k])=>k!=='treasury').slice(0,3)
  .map(([k,v])=>{let real=v; if(k==='approval'&&real>0)real*=(104-preApproval)/72; if(k in preGroups&&real>0)real*=(104-preGroups[k])/72; return `${FX_LABEL[k]||k.replace(/^(res|sec|sector):/,'')} ${real>0?'+':''}${Math.round(real*10)/10}`;}).join(', ');
 const repeat=uses?` Repeat play: effects are at ${Math.round(Math.pow(0.72,uses)*100)}% — the country has heard this one before.`:'';
 const local=id==='county-fund'&&county?` ${county.name||'The county'} feels it first: local mood and ${county.region||''} approval rise, project #${st.countyProjects[county.code]} on the ground.`:'';
 return {ok:true,msg:`${a.title} — done${fxText?`: ${fxText}`:''}.${repeat}${local}`};
}
export function whipBill(st){
 if(st.ap<=0)return{ok:false,msg:'No moves left.'};
 if(st.capital<12)return{ok:false,msg:'Not enough political capital.'};
 st.ap--; st.capital-=12; st.bill.whip+=18; st.cohesion=clamp(st.cohesion+4);
 return{ok:true,msg:`Whipped MPs for ${st.bill.title}.`};
}
export function fireMinister(st,ministry){
 const old=st.cabinet[ministry]; if(!old)return{ok:false,msg:'Vacant'};
 st.cabinet[ministry]=null; st.candidates.push(old);
 st.approval=clamp(st.approval+1); st.cohesion=clamp(st.cohesion-3);
 return{ok:true,msg:`Fired ${old.name} (${ministry}). Appoint a replacement.`};
}
export function appointMinister(st,ministry,candidateName){
 const i=st.candidates.findIndex(c=>c.name===candidateName);
 if(i<0)return{ok:false,msg:'Candidate not available'};
 const old=st.cabinet[ministry]; if(old)st.candidates.push(old);
 st.cabinet[ministry]=st.candidates.splice(i,1)[0];
 st.capital=clamp(st.capital-4);
 return{ok:true,msg:`${st.cabinet[ministry].name} is now ${ministry} CS.`};
}
const CRISES=[
 {id:'drought',title:'The wells are giving mud',body:'In Turkana and Wajir the boreholes cough dust. Herders walk cattle past empty troughs while county officers queue outside your office with one word: relief.',
 a:{label:'Emergency relief + water trucking',fx:{treasury:-35,approval:4,Farmers:5,debt:0.8}},
 b:{label:'Ask donors, move slowly',fx:{approval:-5,protest:8,media:-5}}},
 {id:'flood',title:'The river came into the estate',body:'At 2am the water was at the doorstep; by dawn mattresses floated past the kiosk. Families are sleeping in a school hall, asking who pays for what the river took.',
 a:{label:'Rebuild fast, compensate families',fx:{treasury:-40,approval:5,debt:1}},
 b:{label:'Blame county governments',fx:{approval:-6,cohesion:-5,media:-6}}},
 {id:'strike',title:'Empty wards, locked staffrooms',body:'Doctors and teachers are on the street with placards, not in wards and classrooms. A mother at the gate asks the cameras: "So who treats my child today?"',
 a:{label:'Pay rise deal',fx:{treasury:-38,Workers:9,approval:3,debt:0.9}},
 b:{label:'Hold firm, courts decide',fx:{approval:-7,protest:12,Workers:-8}}},
 {id:'security',title:'Bad news from the border at dawn',body:'Your security chiefs are already in the room, maps open, voices low. The country will hear rumours within the hour — from you, or from everyone else.',
 a:{label:'Deploy, brief the nation',fx:{treasury:-23,approval:4,media:4}},
 b:{label:'Downplay it',fx:{approval:-6,media:-8,protest:5}}},
 {id:'shilling',title:'The shilling is slipping',body:'Fuel importers are recalculating, mama mboga prices creep up, and your Treasury CS keeps glancing at the exchange-rate screen like it might apologise.',
 a:{label:'Central bank intervenes',fx:{treasury:-30,shilling:-4,inflation:-0.5}},
 b:{label:'Let it float',fx:{inflation:1.4,costLiving:4,Business:-5,approval:-4}}},
 {id:'foreign',title:'Partners, conditions, and a long flight home',body:'The loan is ready, but so is their list: procurement reform, published contracts, no exceptions for friends. Sign, and explain it at home. Refuse, and find the money elsewhere.',
 a:{label:'Reform deal, unlock funding',fx:{treasury:90,corruption:-6,cohesion:-5}},
 b:{label:'Defy them — sovereignty!',fx:{approval:4,treasury:-20,Business:-4,media:3}}},
 {id:'scandal',title:'The tender that ate a ministry',body:'A newspaper has the documents: inflated prices, shell companies, a signature uncomfortably close to your own circle. By breakfast, every radio station has a nickname for it.',
 a:{label:'Suspend officials, EACC in',fx:{corruption:-10,approval:4,cohesion:-8}},
 b:{label:'Protect your allies',fx:{corruption:12,approval:-8,protest:10,media:-9}}},
 {id:'protest',title:'The young people are in the street again',body:'They brought flags, water bottles and a printed list — jobs, levies, honesty. They are not asking for a speech. They are asking to be heard before lunch.',
 a:{label:'Listen: cut levies, meet leaders',fx:{treasury:-28,Youth:10,protest:-16,approval:4}},
 b:{label:'Ban marches, deploy police',fx:{protest:14,Youth:-12,approval:-7,media:-8}}},
];
export function resolveCrisis(st,choice){
 const c=st.pendingCrisis; if(!c)return{ok:false,msg:'No crisis'};
 applyFx(st,choice==='a'?c.a.fx:c.b.fx);
 st.pendingCrisis=null;
 return{ok:true,msg:`${c.title} — handled.`};
}
export function endQuarter(st){
 if(st.over)return{events:['Term over.']};
 if(st.pendingCrisis)return{events:['Resolve the crisis first!'],blocked:true};
 const events=[]; const before={approval:st.approval,treasury:st.treasury,corruption:st.corruption};
 let revenue=0,spending=0,royalties=0;
 // cabinet competence / scandals
 let comp=0,integ=0,n=0;
 for(const m of MINISTRIES){ const min=st.cabinet[m];
  if(!min){events.push(`${m} still has no CS — files pile up unsigned and services drift.`);st.approval=clamp(st.approval-2);continue;}
  comp+=min.competence; integ+=min.integrity; n++;
  if(min.integrity<45&&rng(st)<0.35){ st.corruption=clamp(st.corruption+7);
   events.push(`Headline of the week: questions around ${min.name} (${m}). EACC officers have been seen carrying files out.`); st.approval=clamp(st.approval-3); }
  if(min.loyalty<42&&rng(st)<0.3){ st.cohesion=clamp(st.cohesion-5);
   events.push(`${min.name} smiled at cabinet, then briefed a journalist against you by evening.`); }
 }
 comp=n?comp/n:40; integ=n?integ/n:40;
 // economy tick — connected systems
 royalties=Object.values(st.resources).reduce((a,b)=>a+b,0)*0.10;
 revenue=655*st.tax*(0.9+st.growth/80)+royalties;
 spending=618+st.debt*0.52+(comp<55?28:0);
 st.treasury+=revenue-spending;
 if(st.treasury<0){ st.debt=clamp(st.debt+(-st.treasury)/55,30,110);
  events.push('The Treasury account hit empty — government borrowed just to pay salaries on Friday.'); st.treasury=20; }
 st.inflation=clamp(st.inflation+(st.debt-68)*0.02+(st.costLiving-100)*0.012-0.16+(rng(st)-0.5)*0.5,1,22);
 st.costLiving=clamp(st.costLiving+(104-st.costLiving)*0.06+st.inflation*0.3-1.6+(rng(st)-0.5)*1.2,82,150);
 st.unemployment=clamp(st.unemployment+(11.5-st.unemployment)*0.13+(4.6-st.growth)*0.09+(rng(st)-0.5)*0.3,4,26);
 st.growth=clamp(st.growth+(4.6-st.growth)*0.2+(comp-58)*0.012-(st.corruption-38)*0.01+(rng(st)-0.5)*0.5,-2,10);
 st.shilling=clamp(st.shilling+(st.debt-68)*0.05+(rng(st)-0.5)*2.4,95,190);
 // approval from lived reality
 const lived=(54-st.costLiving)*0.09+(7-st.inflation)*0.55+(13-st.unemployment)*0.6+(st.growth-4.8)*0.8;
 const groupAvg=Object.values(st.groups).reduce((a,b)=>a+b,0)/6;
 st.approval=clamp(st.approval+lived*0.12+(groupAvg-st.approval)*0.1+(50-st.approval)*0.035+(rng(st)-0.5)*1.6);
 for(const g of GROUPS) st.groups[g]=clamp(st.groups[g]+(st.approval-st.groups[g])*0.1+(rng(st)-0.5)*2);
 for(const r of REGIONS) st.regions[r]=clamp(st.regions[r]+(st.approval-st.regions[r])*0.08+(rng(st)-0.5)*2.4);
 st.protest=clamp(st.protest+(st.costLiving-104)*0.35+(38-st.groups.Youth)*0.14-3.2);
 if(st.protest>62){ st.approval=clamp(st.approval-4);
  events.push(' Street protests shake your government.'); }
 st.media=clamp(st.media+(st.approval-52)*0.06+(rng(st)-0.5)*3);
 st.corruption=clamp(st.corruption+(55-integ)*0.03);
 if(st.corruption>66){ events.push('⚖️ EACC raids a ministry; courts freeze accounts.');
  st.approval=clamp(st.approval-4); st.treasury-=30; }
 // parliament: bill vote + cohesion + impeachment risk
 const bill=st.bill;
 const votePower=st.seats/349*100*0.62+st.cohesion*0.24+bill.whip+(bill.popularity-55)*0.22+(rng(st)-0.5)*10;
 const passed=votePower>=52;
 if(passed){ events.push(`️ PASSED: ${bill.title}.`); st.legacy+=9;
  st.approval=clamp(st.approval+(bill.popularity-55)*0.05); st.capital=clamp(st.capital+9); }
 else { events.push(`️ DEFEATED: ${bill.title}. MPs rebelled.`); st.cohesion=clamp(st.cohesion-8);
  st.approval=clamp(st.approval-2); st.capital=clamp(st.capital-8); }
 st.seats=clamp(Math.round(st.seats+(st.approval-50)*0.55+(st.cohesion-58)*0.22+(rng(st)-0.5)*7),120,300);
 st.cohesion=clamp(st.cohesion+(st.approval-50)*0.1+(rng(st)-0.5)*4);
 st.capital=clamp(st.capital+10+(st.approval>55?6:0));
 if(st.approval<28&&st.seats<175){ st.impeach=(st.impeach||0)+34;
  events.push(` IMPEACHMENT talk in Parliament! Risk ${st.impeach}%.`);
  if(st.impeach>=100){ st.over=true; st.removed=true;
   events.push(' Parliament impeached you. Your presidency ends early.'); } }
 else st.impeach=Math.max(0,(st.impeach||0)-22);
 st.legacy+=Math.max(0,(st.approval-46))*0.35+(st.growth>5?4:0);
 const sectorAvg=Object.values(st.sectors).reduce((a,b)=>a+b,0)/7;
 st.approval=clamp(st.approval+(sectorAvg-52)*0.03+(st.environment-55)*0.025);
 st.growth=clamp(st.growth+(st.sectors.Energy-54)*0.004+(st.sectors.Transport-46)*0.004,-2,10);
 for(const k in st.sectors)st.sectors[k]=clamp(st.sectors[k]+(50-st.sectors[k])*0.04);
 for(const k in st.resources)if(k!=='Forests')st.resources[k]=clamp(st.resources[k]-0.7);
 st.environment=clamp(st.environment+(54-st.environment)*0.03-(st.resources.Oil+st.resources.Titanium-52)*0.01);
 if(st.environment<34){events.push(' Pollution crisis — rivers & air spark protests.');
  st.approval=clamp(st.approval-3);st.protest=clamp(st.protest+8);}
 const readiness=(st.security.KDF+st.security.Police+st.security.Border+st.security.Intelligence)/4;
 st.security['Terror risk']=clamp(st.security['Terror risk']+(52-readiness)*0.09+(rng(st)-0.5)*3);
 if(st.security['Terror risk']>72&&rng(st)<0.4){
  events.push(' Security scare — services respond, nation on alert.');
  st.approval=clamp(st.approval-(st.security['Disaster response']>58?1:4));
  st.treasury-=25;st.security['Terror risk']=clamp(st.security['Terror risk']-14);}
 if(st.security.Peacekeeping>68)st.treasury+=14;
 // crisis for next quarter
 if(!st.over&&rng(st)<0.62) st.pendingCrisis=CRISES[Math.floor(rng(st)*CRISES.length)];
 st.quarter++; st.ap=3;
 if(st.quarter>20&&!st.over){ st.over=true; events.push('️ Five years done — election day again!'); }
 else newBill(st);
 const dA=st.approval-before.approval,dT=st.treasury-before.treasury,dC=st.corruption-before.corruption;
 const fmt=v=>`${v>0?'+':''}${Math.round(v*10)/10}`;
 const summary=`Quarter closed: approval ${fmt(dA)} (cost of living ${st.costLiving.toFixed(0)}, inflation ${st.inflation.toFixed(1)}%, ${st.unemployment.toFixed(1)}% out of work — that is what people felt), Treasury ${fmt(dT)}bn (revenue KSh ${revenue.toFixed(0)}bn incl. royalties KSh ${royalties.toFixed(0)}bn, spending KSh ${spending.toFixed(0)}bn), corruption ${fmt(dC)} (cabinet honesty averaged ${integ.toFixed(0)}).`;
 st.log=[summary,...events,...st.log].slice(0,30);
 return{events,summary,passed,bill:bill.title};
}
export function legacyGrade(st){
 const score=st.legacy+st.approval*1.15+(72-st.debt)*2.3+(9-st.inflation)*6+(15-st.unemployment)*5;
 return score>540?'S — Transformative President':score>450?'A — Great President':
  score>365?'B — Solid President':score>285?'C — Mixed Legacy':
  score>205?'D — Struggling President':'F — Failed Presidency';
}
export function reelection(st){
 if(st.removed)return{win:false,pct:0,msg:'Removed by impeachment — no re-election.'};
 const pct=clamp(st.approval*0.72+(st.growth-3)*2.2+(8-st.inflation)*1.5+(14-st.unemployment)*1.1
  +(st.seats-175)*0.03,5,88);
 return{win:pct>50,pct:Math.round(pct*10)/10,
  msg:pct>50?`RE-ELECTED with ${pct.toFixed(1)}%! Second term begins.`:`Defeated with ${pct.toFixed(1)}%. Kenya chose change.`};
}
