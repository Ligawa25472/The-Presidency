import {createPresidency,applyAction,whipBill,resolveCrisis,endQuarter,reelection,legacyGrade,fireMinister,appointMinister,MINISTRIES} from '../src/game/president.mjs';
const county={code:30,region:'Nairobi'};
function run(name,strategy,seed=2027){
  const st=createPresidency(seed);
  // replace scandal-prone ministers in sensible play
  while(!st.over&&st.quarter<=20){
    if(st.pendingCrisis)resolveCrisis(st,strategy.crisis(st));
    strategy.turn(st);
    endQuarter(st);
  }
  const re=reelection(st);
  console.log(`| ${name} | Q${Math.min(st.quarter,20)} | approval ${st.approval.toFixed(0)}% | debt ${st.debt.toFixed(0)}% | infl ${st.inflation.toFixed(1)} | unemp ${st.unemployment.toFixed(1)} | seats ${st.seats} | ${re.msg} | ${legacyGrade(st)} |`);
  return {st,re};
}
const sensible={crisis:()=>'a',turn(st){
  // fire low-integrity CS, appoint best available
  for(const m of MINISTRIES){const min=st.cabinet[m];
    if(min&&min.integrity<48){fireMinister(st,m);
      const best=[...st.candidates].sort((a,b)=>b.competence+b.integrity-a.competence-a.integrity)[0];
      if(best)appointMinister(st,m,best.name);}}
  const plan=st.quarter%4===1?['agriculture','youth-jobs','anti-corruption']
    :st.quarter%4===2?['health','education','trade']
    :st.quarter%4===3?['roads','county-fund','media']
    :['tax-rich','housing','security'];
  for(const id of plan)applyAction(st,id,county);
  if(st.ap>0)whipBill(st);
}};
const populist={crisis:()=>'a',turn(st){for(const id of['fuel-subsidy','tax-cut','housing'])applyAction(st,id,county);}};
const austerity={crisis:()=>'b',turn(st){for(const id of['austerity','tax-rich','anti-corruption'])applyAction(st,id,county);}};
const corrupt={crisis:()=>'b',turn(st){for(const id of['borrow','roads','media'])applyAction(st,id,county);}};
const nothing={crisis:()=>'b',turn(){}};
console.log('| Strategy | End | Approval | Debt | Inflation | Unemployment | Seats | Re-election | Legacy |');
const s=run('Sensible governing',sensible);
run('Populist spending',populist);
run('Austerity',austerity);
run('Borrow & protect allies',corrupt);
const n=run('Do nothing',nothing);
const checks=[
 ['sensible can win re-election',s.re.win||s.re.pct>46],
 ['do-nothing does not cruise to re-election',!n.re.win],
 ['debt bounded in sensible play',s.st.debt<95],
 ['approval bounded',s.st.approval>=0&&s.st.approval<=100],
];
for(const [label,ok] of checks)console.log(`${ok?'PASS':'FAIL'}  ${label}`);
if(checks.some(([,ok])=>!ok))process.exit(1);
