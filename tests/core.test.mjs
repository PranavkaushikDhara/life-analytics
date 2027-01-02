import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/core.js';
import { esc,trendChart,donut,progress } from '../src/ui.js';
const example=()=>{
  const s=C.blankState();
  s.days={'2027-01-01':{steps:8000,weight:77,sleep:7,water:2},'2027-01-03':{steps:12000,weight:75,sleep:8,water:3}};
  s.transactions=[
    {id:'i1',date:'2027-01-01',type:'income',category:'Salary',amount:5000,note:''},
    {id:'i2',date:'2027-01-01',type:'income',category:'Bonus',amount:500,note:''},
    {id:'e1',date:'2027-01-02',type:'expense',category:'Rent + Utilities',amount:1000.12,note:''},
    {id:'e2',date:'2027-01-03',type:'expense',category:'Groceries',amount:50.08,note:''},
    {id:'e3',date:'2027-02-01',type:'expense',category:'Rent + Utilities',amount:500,note:''}];
  s.workouts=[{id:'w1',date:'2027-01-02',type:'Chest',minutes:40,calories:null,notes:''},{id:'w2',date:'2027-01-02',type:'Cardio',minutes:20,calories:100,notes:''},{id:'w3',date:'2027-01-03',type:'Back',minutes:45,calories:200,notes:''}];
  return s;
};
test('date validation, leap years, boundaries',()=>{
 assert(C.validDate('2028-02-29'));assert(!C.validDate('2027-02-29'));assert(!C.validDate('2027-02-31'));assert(!C.validDate('2027-13-01'));assert(!C.validDate('2027-1-01'));
 assert.equal(C.addDays('2026-12-31',1),'2027-01-01');assert.equal(C.addDays('2027-01-01',-1),'2026-12-31');
 assert.equal(C.monthEnd('2028-02-13'),'2028-02-29');assert.equal(C.addMonths('2027-12-31',1),'2028-01-01');
});
test('day ranges and periods including daylight-saving transition',()=>{
 assert.equal(C.dateRange('2027-03-12','2027-03-16').length,5);assert.equal(C.periodStart('2027-01-03','7D'),'2026-12-28');
 assert.equal(C.periodStart('2027-01-03','YTD'),'2027-01-01');assert.equal(C.periodStart('2027-03-31','90D'),'2027-01-01');
 assert.deepEqual(C.dateRange('2027-01-03','2027-01-01'),[]);assert.equal(C.weekStart('2027-01-03'),'2026-12-28');
});
test('missing health records excluded from average, zero preserved',()=>{
 const s=example();s.days['2027-01-02']={steps:0};
 assert.equal(C.metricAverage(s,'steps','2027-01-01','2027-01-03'),6666.67);
 assert.equal(C.metricAverage(s,'sleep','2027-01-01','2027-01-03'),7.5);
 assert.equal(C.metricAverage(s,'weight','2027-02-01','2027-02-10'),null);
 assert.deepEqual(C.metricValues(s,'water','2027-01-01','2027-01-03').map(x=>x.value),[2,null,3]);
});
test('latest metric respects selected day',()=>{const s=example();assert.deepEqual(C.latestMetric(s,'weight','2027-01-02'),{date:'2027-01-01',value:77});assert.equal(C.latestMetric(s,'weight','2026-12-31'),null);});
test('finance totals, salary vs other income, exact decimals, categories and savings rate',()=>{
 const f=C.finance(example(),'2027-01-01','2027-01-03');
 assert.equal(f.received,5500);assert.equal(f.salary,5000);assert.equal(f.spent,1050.2);assert.equal(f.savings,4449.8);assert.equal(f.savingsRate,81);assert.deepEqual(f.categories,[{category:'Rent + Utilities',amount:1000.12},{category:'Groceries',amount:50.08}]);
});
test('cash flow with no income and negative savings',()=>{const f=C.finance(example(),'2027-02-01','2027-02-28');assert.equal(f.savings,-500);assert.equal(f.savingsRate,null);});
test('workout sessions, distinct days, streak',()=>{const s=example(),w=C.workoutWeek(s,'2027-01-03');assert.equal(w.items.length,3);assert.equal(w.days,2);assert.equal(C.workoutStreak(s,'2027-01-03'),2);assert.equal(C.workoutStreak(s,'2027-01-04'),2);assert.equal(C.workoutStreak(s,'2027-01-05'),0);});
test('score caps progress and omits missing values',()=>{const s=example();assert.equal(C.score(s,'2027-01-01'),80);assert.equal(C.score(s,'2027-01-03'),100);assert.equal(C.score(s,'2027-01-02'),100);assert.equal(C.score(s,'2027-01-04'),null);});
test('goals track baseline change, income, budget and unique workout days',()=>{const rows=Object.fromEntries(C.goalRows(example(),'2027-01-03').map(x=>[x.key,x]));assert.equal(rows.steps.current,10000);assert.equal(rows.weight.progress,40);assert.equal(rows.workout.current,2);assert.equal(rows.expense.current,1050.2);assert.equal(rows.salary.current,4449.8);});
test('formatting sleep and currencies',()=>{assert.equal(C.duration(7.5),'7h 30m');assert.equal(C.duration(7.999),'8h 0m');assert.equal(C.duration(null),'—');assert.equal(C.money(1200.5,'USD'),'$1,200.5');assert.equal(C.money(1000,'INR'),'₹1,000');});
test('blank and demo state validate with no future demo dates',()=>{const demo=C.demoState('2027-01-01');assert.deepEqual(C.validateState(C.blankState()),C.blankState());assert.equal(C.validateState(demo).demo,true);assert.equal(Object.keys(demo.days).length,35);assert(demo.transactions.every(t=>t.date<='2027-01-01'));});
test('backup round trip retains all stored records',()=>{const s=example();assert.deepEqual(C.validateState(JSON.parse(JSON.stringify(s))),s);});
test('backup rejects unsupported version and invalid profile/goals',()=>{for(const edit of [s=>s.version=2,s=>s.profile.theme='x',s=>s.profile.name=' ',s=>s.goals.steps=-1,s=>s.goals.workouts=2.5]){const s=example();edit(s);assert.throws(()=>C.validateState(s));}});
test('backup rejects invalid, negative, fractional or impossible daily data',()=>{for(const value of [{steps:-1},{steps:1.2},{sleep:25},{water:51},{weight:0},{weight:Infinity}]){const s=example();s.days['2027-02-01']=value;assert.throws(()=>C.validateState(s));}const s=example();s.days['2027-02-30']={steps:1};assert.throws(()=>C.validateState(s));});
test('backup rejects category mismatch, duplicate transactions, negative amounts and invalid workout',()=>{for(const edit of [s=>s.transactions[0].category='Rent + Utilities',s=>s.transactions.push({...s.transactions[0]}),s=>s.transactions[0].amount=-12,s=>s.workouts[0].minutes=0,s=>s.workouts.push({...s.workouts[0]})]){const s=example();edit(s);assert.throws(()=>C.validateState(s));}});
test('backup strips unknown keys and checks all themes',()=>{for(const theme of C.THEMES){const s=example();s.profile.theme=theme;s.days['2027-01-01'].unknown='ignored';s.extra=true;const v=C.validateState(s);assert.equal(v.profile.theme,theme);assert(!('extra' in v));assert(!('unknown' in v.days['2027-01-01']));}});
test('CSV export escapes quotes, line breaks and formula injection',()=>{const s=example();s.days['2027-01-01'].notes='=HYPERLINK("x")';assert(C.dailyCSV(s).includes("'=HYPERLINK"));assert.equal(C.csvEscape('a,"b"'),'"a,""b"""');assert(C.financeCSV(s).includes('Salary'));assert(C.workoutCSV(s).includes('Cardio'));});
test('HTML escaping and chart handling blank records',()=>{assert.equal(esc('<img src=x> & "x"'),'&lt;img src=x&gt; &amp; &quot;x&quot;');assert(trendChart([{date:'2027-01-01',value:null}],'steps').includes('No steps records'));assert(donut([],0,'USD').includes('No expenses'));assert(progress(150).includes('width:100%'));});
test('charts show real values and missing dates without invented data',()=>{const chart=trendChart(C.metricValues(example(),'steps','2027-01-01','2027-01-03'),'steps');assert(chart.includes('2 logged days'));assert.equal((chart.match(/<circle/g)||[]).length,2);assert(!chart.includes('NaN'));});

test('refunds do not distort chart percentages or negative CSV numeric fields',()=>{assert(donut([], -25, 'USD').includes('Net refunds'));assert(donut([{category:'Groceries',amount:100}], 75,'USD').includes('100%'));assert.equal(C.csvEscape(-25), '"-25"');});

test('Walmart split preserves original payment, correctly allocates totals and CSV',()=>{
 const s=C.blankState();s.transactions=[{id:'walmart',date:'2027-01-02',type:'expense',category:'Other',amount:50,note:'Walmart',parts:[{category:'Groceries',amount:40},{category:'Household',amount:10,note:'Lamp'}]}];
 const clean=C.validateState(s);
 assert.deepEqual(clean,s);
 const f=C.finance(clean,'2027-01-01','2027-01-31');
 assert.equal(f.expenses.length,1);assert.equal(f.spent,50);assert.equal(f.savings,-50);
 assert.deepEqual(f.categories,[{category:'Groceries',amount:40},{category:'Household',amount:10}]);
 const csv=C.financeCSV(clean).split('\r\n');
 assert.equal(csv.length,3);assert(csv[1].includes('"40"'));assert(csv[2].includes('"10"'));assert(csv[2].includes('Walmart · Lamp'));assert(csv.slice(1).every(x=>x.includes('"walmart"')));
 const allocations=C.allocationRows(clean.transactions);assert.equal(C.total(allocations),50);assert.deepEqual(allocations.map(x=>x.splitIndex),[1,2]);
});
test('split amounts are cent exact with two through twelve positive allocations',()=>{
 const part=amount=>({category:'Groceries',amount});
 assert(C.validParts([part(.1),part(.2)],.3));
 assert(C.validParts([part(1),part(2),part(3)],6));
 assert(C.validParts(Array.from({length:12},()=>part(1)),12));
 for(const parts of [[part(50)],[part(0),part(50)],[part(-1),part(51)],[part(40),part(9.99)],[part(40.001),part(9.999)],[part(40),{category:'unknown',amount:10}],[part(40),{...part(10),note:'a'.repeat(121)}],Array.from({length:13},()=>part(1))])assert(!C.validParts(parts,50));
 assert(!C.validParts([part(1),part(2)],-3));
 const s=C.blankState();s.transactions=[{id:'bad',date:'2027-01-02',type:'income',category:'Salary',amount:3,note:'',parts:[part(1),part(2)]}];assert.throws(()=>C.validateState(s),/Split allocations/);
});

test('self care and subscriptions are valid manual expenses and split categories, included in totals and CSV',()=>{
 const state=C.blankState();
 state.transactions=[
  {id:'haircut',date:'2027-01-02',type:'expense',category:'Self care',amount:35,note:'Haircut'},
  {id:'streaming',date:'2027-01-03',type:'expense',category:'Subscriptions',amount:15.99,note:'Streaming'},
  {id:'combined',date:'2027-01-04',type:'expense',category:'Other',amount:20,note:'Mixed purchase',parts:[{category:'Self care',amount:12},{category:'Subscriptions',amount:8}]}
 ];
 const clean=C.validateState(JSON.parse(JSON.stringify(state)));
 assert.deepEqual(clean,state);
 const result=C.finance(clean,'2027-01-01','2027-01-31');
 assert.equal(result.spent,70.99);
 assert.equal(result.expenses.length,3);
 assert.deepEqual(result.categories,[{category:'Self care',amount:47},{category:'Subscriptions',amount:23.99}]);
 const csv=C.financeCSV(clean);
 assert(csv.includes('"Self care","35"'));assert(csv.includes('"Subscriptions","15.99"'));assert(csv.includes('"Subscriptions","8"'));assert(csv.includes('"Self care","12"'));
 const chart=donut(result.categories,result.spent,'USD');
 assert(chart.includes('Self care'));assert(chart.includes('Subscriptions'));
 const invalid=structuredClone(state);invalid.transactions[0].type='income';assert.throws(()=>C.validateState(invalid));
});

test('shopping remains separate from luxury and supports expenses, allocations, summary and export',()=>{
 const s=C.blankState();s.transactions=[
 {id:'shoes',date:'2027-01-02',type:'expense',category:'Shopping',amount:70,note:'Shoes'},
 {id:'luxury',date:'2027-01-02',type:'expense',category:'Luxury',amount:90,note:'Gift'},
 {id:'mixed',date:'2027-01-03',type:'expense',category:'Other',amount:50,note:'Mixed purchase',parts:[{category:'Shopping',amount:15},{category:'Groceries',amount:35}]}];
 const clean=C.validateState(JSON.parse(JSON.stringify(s)));assert.deepEqual(clean,s);
 const f=C.finance(clean,'2027-01-01','2027-01-31');
 assert.equal(f.spent,210);assert.equal(f.expenses.length,3);
 assert.deepEqual(f.categories,[{category:'Luxury',amount:90},{category:'Shopping',amount:85},{category:'Groceries',amount:35}]);
 assert(C.financeCSV(clean).includes('"Shopping","70"'));assert(C.financeCSV(clean).includes('"Shopping","15"'));
 assert(donut(f.categories,f.spent,'USD').includes('Shopping'));
});

test('load older finance backups and preserve exact totals, IDs, notes and split lines under the merged categories',()=>{
  const s=C.blankState();
  const names=['Rent','Electricity','Wi-Fi','Mobile bill','Home & household'];
  s.transactions=names.map((category,i)=>({id:'old-'+i,date:'2027-01-02',type:'expense',category,amount:i+1,note:'original '+category}));
  s.transactions.push({id:'old-split',date:'2027-01-03',type:'expense',category:'Other',amount:50,note:'Two purchases',parts:[{category:'Rent',amount:20,note:'Bill'},{category:'Home & household',amount:30,note:'Lamp'}]});
  const updated=C.validateState(s);
  assert.deepEqual(updated.transactions.slice(0,5).map(t=>t.category),['Rent + Utilities','Rent + Utilities','Rent + Utilities','Rent + Utilities','Household']);
  assert.deepEqual(updated.transactions.map(t=>[t.id,t.amount,t.note]),s.transactions.map(t=>[t.id,t.amount,t.note]));
  assert.deepEqual(updated.transactions[5].parts,[{category:'Rent + Utilities',amount:20,note:'Bill'},{category:'Household',amount:30,note:'Lamp'}]);
  assert.deepEqual(C.validateState(updated),updated);
  const actual=C.finance(updated,'2027-01-01','2027-01-31');
  assert.equal(actual.spent,65);assert.deepEqual(actual.categories,[{category:'Household',amount:35},{category:'Rent + Utilities',amount:30}]);
  assert.deepEqual(C.finance(s,'2027-01-01','2027-01-31').categories,actual.categories);
  assert(C.financeCSV(updated).includes('"Rent + Utilities","20"'));assert(C.financeCSV(updated).includes('"Household","30"'));
  assert(donut(actual.categories,65,'USD').includes('Rent + Utilities'));
  assert(!C.CATEGORIES.includes('Rent'));assert(!C.CATEGORIES.includes('Home & household'));
});

test('feature preferences default on for older accounts, validate and preserve records',async()=>{
 const C=await import('../src/core.js');const old=C.demoState('2027-01-01');delete old.profile.features;
 const s=C.validateState(old);assert.deepEqual(s.profile.features,C.defaultFeatures());
 s.profile.features.finance=false;const saved=C.validateState(s);assert.equal(C.featureEnabled(saved,'finance'),false);
 assert.deepEqual(saved.transactions,s.transactions);assert.deepEqual(saved.days,s.days);assert.deepEqual(saved.workouts,s.workouts);
 saved.profile.features.finance='false';assert.throws(()=>C.validateState(saved),/Invalid feature preference/);
});
