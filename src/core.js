export const VERSION = 1;
export const KEY = 'life-analytics-2027-v1';
export const THEMES = ['minimal','midnight','bento','glass','analyst','calendar'];
export const FEATURES = {health:'Health & fitness',finance:'Finances',calendar:'Calendar',goals:'Goals & targets',reports:'Reports'};
export const defaultFeatures = () => Object.fromEntries(Object.keys(FEATURES).map(k=>[k,true]));
export const featureEnabled = (s,key) => s?.profile?.features?.[key] !== false;
export const metricFeature = key => ['expense','salary','finance','budget','savings'].includes(key)?'finance':'health';
export const MAX_SPLIT_PARTS = 12;
export const CATEGORIES = ['Rent + Utilities','Car','Groceries','Household','Shopping','Luxury','Health','Self care','Subscriptions','Dining','Travel','Other'];
// Translate previous labels without changing amounts, IDs, notes or split lines.
const LEGACY_EXPENSE_CATEGORIES = new Map([['Rent','Rent + Utilities'],['Electricity','Rent + Utilities'],['Wi-Fi','Rent + Utilities'],['Mobile bill','Rent + Utilities'],['Home & household','Household']]);
export const expenseCategory = category => LEGACY_EXPENSE_CATEGORIES.get(category) ?? category;
export const INCOME_CATEGORIES = ['Salary','Bonus','Freelance','Other income'];
export const WORKOUTS = ['Chest','Back','Legs','Shoulders','Arms','Full body','Cardio','Walking','Yoga','Other'];
export const DEFAULT_GOALS = {steps:10000,weight:72,sleep:7.5,water:3,workouts:4,budget:2800,savings:48000};
export const METRICS = {
  steps: {label:'Steps', unit:'steps', min:0,max:200000, step:1},
  weight:{label:'Weight',unit:'kg',min:1,max:1000,step:.1},
  sleep:{label:'Sleep',unit:'h',min:0,max:24,step:.01},
  water:{label:'Water',unit:'L',min:0,max:50,step:.01}
};
export const GOAL_LIMITS = {steps:[1,200000],weight:[1,1000],sleep:[.1,24],water:[.1,50],workouts:[1,7],budget:[1,1000000000],savings:[1,1000000000]};
export const PERIODS = ['7D','30D','90D','YTD'];
export const CURRENCIES = ['USD','INR','EUR','GBP','JPY','CAD','AUD'];
export const round = (n, digits=2) => Number(Number(n).toFixed(digits));
export const clamp=(n,min=0,max=100)=>Math.max(min,Math.min(max,n));
export const isNumber=(n)=>typeof n==='number' && Number.isFinite(n);
export function dateKey(d=new Date()){
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
export function fromKey(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d,12);}
export function validDate(s){return typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number(s.slice(0,4))>=1900 && Number(s.slice(0,4))<=2200 && dateKey(fromKey(s))===s;}
export function addDays(key,n){const d=fromKey(key);d.setDate(d.getDate()+n);return dateKey(d);}
export function monthStart(key){return key.slice(0,7)+'-01';}
export function monthEnd(key){const d=fromKey(key);return dateKey(new Date(d.getFullYear(),d.getMonth()+1,0,12));}
export function addMonths(key,n){const d=fromKey(key);d.setDate(1);d.setMonth(d.getMonth()+n);return dateKey(d);}
export function weekStart(key){const d=fromKey(key);return addDays(key,-((d.getDay()+6)%7));}
export function daysBetween(start,end){
  const a=fromKey(start), b=fromKey(end);
  return Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate())-Date.UTC(a.getFullYear(),a.getMonth(),a.getDate()))/86400000);
}
export function dateRange(start,end){const n=daysBetween(start,end);if(n<0||n>3660)return [];return Array.from({length:n+1},(_,i)=>addDays(start,i));}
export function periodStart(key,period){return period==='YTD'?key.slice(0,4)+'-01-01':addDays(key,-({ '7D':6,'30D':29,'90D':89}[period]??6));}
export function dateLabel(key,opts={weekday:'short',month:'short',day:'numeric',year:'numeric'}){return fromKey(key).toLocaleDateString('en-US',opts);}
export function money(n,currency='USD'){return new Intl.NumberFormat('en-US',{style:'currency',currency,maximumFractionDigits:2,minimumFractionDigits:0}).format(n);}
export function formatNum(n,d=0){return n==null?'—':new Intl.NumberFormat('en-US',{maximumFractionDigits:d}).format(n);}
export function duration(h){if(h==null)return '—';const m=Math.round(h*60);return Math.floor(m/60)+'h '+m%60+'m';}
export function percent(n,d){return d>0?Math.round(n/d*100):0;}
export function uid(){return globalThis.crypto?.randomUUID?.()??('id-'+Date.now()+'-'+Math.random().toString(36).slice(2));}
export function blankState(){return {version:VERSION,demo:false,profile:{name:'Pranav',currency:'USD',theme:'minimal',features:defaultFeatures()},goals:{...DEFAULT_GOALS},days:{},transactions:[],workouts:[]};}
export function demoState(today=dateKey()){
  const s=blankState();s.demo=true;
  const start=addDays(today,-34);
  dateRange(start,today).forEach((d,i)=>{
    s.days[d]={
      steps: Math.round(6900+((i*977)%4400)+Math.sin(i)*480),
      weight:round(77.5-i*.039+Math.sin(i*.8)*.16,1),
      sleep:round(6.8+(i%6)*.19+Math.sin(i)*.16,2),
      water:round(1.8+(i%7)*.19,2),
      notes:i%6===0?'Evening walk and a productive day.':''
    };
    if(i%3!==1)s.workouts.push({id:'demo-w-'+i,date:d,type:WORKOUTS[i%6],minutes:35+(i%4)*5,calories:220+(i%5)*20,notes:''});
  });
  const month=monthStart(today), previous=addMonths(today,-1);
  for(const [m,k] of [[previous,'p'],[month,'c']]){
    s.transactions.push({id:'demo-income-'+k,date:m,type:'income',category:'Salary',amount:10416,note:'Illustrative monthly salary'});
    [['Rent',1050,0],['Electricity',74,4],['Wi-Fi',60,5],['Mobile bill',48,6],['Car',385,8],['Groceries',145,10],['Groceries',98,16],['Luxury',120,19],['Dining',48,21]].forEach(([category,amount,offset],i)=>{const date=addDays(m,Math.min(offset,daysBetween(m,monthEnd(m))));if(date<=today)s.transactions.push({id:'demo-'+k+'-'+i,date,type:'expense',category:expenseCategory(category),amount,note:''});});
  }
  return s;
}
function ensure(condition,message){if(!condition)throw new Error(message);}
function bounded(n,min,max){return isNumber(n)&&n>=min&&n<=max;}
function str(v,max){return typeof v==='string'&&v.length<=max;}
// Work in integer cents so 0.10 + 0.20 is exactly 0.30.
export function cents(n){return Math.round(n*100);}
export function validParts(parts,amount){
  return isNumber(amount)&&amount>0&&amount<=1e9&&round(amount)===amount&&Array.isArray(parts)&&parts.length>=2&&parts.length<=MAX_SPLIT_PARTS&&parts.every(p=>p&&CATEGORIES.includes(expenseCategory(p.category))&&bounded(p.amount,.01,1e9)&&round(p.amount)===p.amount&&str(p.note??'',120))&&parts.reduce((sum,p)=>sum+cents(p.amount),0)===cents(amount);
}
export function cleanParts(parts){return parts.map(p=>({category:expenseCategory(p.category),amount:round(p.amount),...(p.note?{note:p.note.trim()}: {})}));}
export function allocationRows(items){
  return items.flatMap(t=>t.type==='expense'&&validParts(t.parts,t.amount)?t.parts.map((p,i)=>({...t,parts:undefined,category:expenseCategory(p.category),amount:p.amount,splitGroup:t.id,splitIndex:i+1,allocationNote:p.note||'',note:[t.note,p.note].filter(Boolean).join(' · ')})):[t.type==='expense'?{...t,category:expenseCategory(t.category)}:t]);
}
export function validateState(v){
  ensure(v&&typeof v==='object'&&!Array.isArray(v)&&v.version===VERSION,'Unsupported backup version.');
  const s=blankState();
  ensure(typeof v.demo==='boolean','Invalid demo flag.');
  s.demo=v.demo;
  ensure(v.profile&&str(v.profile.name,80)&&v.profile.name.trim()&&CURRENCIES.includes(v.profile.currency)&&THEMES.includes(v.profile.theme),'Invalid profile.');
  // Older dashboard records have no feature preferences; enable all by default.
  const features=defaultFeatures();
  if(v.profile.features!==undefined){
    ensure(v.profile.features&&typeof v.profile.features==='object'&&!Array.isArray(v.profile.features),'Invalid feature preferences.');
    for(const k of Object.keys(FEATURES)){if(Object.hasOwn(v.profile.features,k)){ensure(typeof v.profile.features[k]==='boolean','Invalid feature preference: '+k);features[k]=v.profile.features[k];}}
  }
  s.profile={name:v.profile.name.trim(),currency:v.profile.currency,theme:v.profile.theme,features};
  ensure(v.goals&&Object.entries(GOAL_LIMITS).every(([k,[min,max]])=>bounded(v.goals[k],min,max))&&Number.isInteger(v.goals.steps)&&Number.isInteger(v.goals.workouts),'Invalid goals.');
  for(const k of Object.keys(GOAL_LIMITS))s.goals[k]=v.goals[k];
  ensure(v.days&&typeof v.days==='object'&&!Array.isArray(v.days)&&Object.keys(v.days).length<=40000,'Invalid daily records.');
  for(const [d,entry] of Object.entries(v.days)){
    ensure(validDate(d)&&entry&&typeof entry==='object'&&!Array.isArray(entry),'Invalid day: '+d);
    const clean={};
    for(const [k,m] of Object.entries(METRICS)){
      if(entry[k]!=null){ensure(bounded(entry[k],m.min,m.max)&&(k!=='steps'||Number.isInteger(entry[k])),'Invalid '+k+' on '+d);clean[k]=entry[k];}
    }
    if(entry.notes!=null){ensure(str(entry.notes,2000),'Invalid notes.');clean.notes=entry.notes;}
    if(Object.values(clean).some(x=>x!==''))s.days[d]=clean;
  }
  ensure(Array.isArray(v.transactions)&&v.transactions.length<=100000,'Invalid transactions.');
  const ids=new Set();
  for(const t of v.transactions){
    ensure(t&&str(t.id,100)&&t.id&&!ids.has(t.id)&&validDate(t.date)&&['expense','income'].includes(t.type)&& (t.type==='expense'?CATEGORIES.includes(expenseCategory(t.category)):INCOME_CATEGORIES.includes(t.category))&&bounded(t.amount,.01,1000000000)&&str(t.note??'',500),'Invalid or duplicate transaction.');
    ensure(t.parts==null||(t.type==='expense'&&validParts(t.parts,t.amount)),'Split allocations must be positive and total the original payment exactly (2–12 lines).');
    ids.add(t.id);s.transactions.push({id:t.id,date:t.date,type:t.type,category:t.type==='expense'?expenseCategory(t.category):t.category,amount:round(t.amount),note:t.note??'',...(t.parts?{parts:cleanParts(t.parts)}:{})});
  }
  ensure(Array.isArray(v.workouts)&&v.workouts.length<=100000,'Invalid workouts.');
  const wids=new Set();
  for(const w of v.workouts){
    ensure(w&&str(w.id,100)&&w.id&&!wids.has(w.id)&&validDate(w.date)&&WORKOUTS.includes(w.type)&&bounded(w.minutes,1,1440)&&Number.isInteger(w.minutes)&&(w.calories==null||bounded(w.calories,0,100000))&&str(w.notes??'',500),'Invalid or duplicate workout.');
    wids.add(w.id);s.workouts.push({id:w.id,date:w.date,type:w.type,minutes:w.minutes,calories:w.calories??null,notes:w.notes??''});
  }
  return s;
}
export function getDay(s,d){return s.days[d]??{};}
export function inPeriod(items,start,end){return items.filter(x=>x.date>=start&&x.date<=end);}
export function total(items){return round(items.reduce((a,x)=>a+x.amount,0));}
export function finance(s,start,end){
  const items=inPeriod(s.transactions,start,end), expenses=items.filter(t=>t.type==='expense'), income=items.filter(t=>t.type==='income');
  const allocations=allocationRows(expenses);
  const spent=total(expenses), received=total(income), salary=total(income.filter(x=>x.category==='Salary'));
  return {expenses, income, spent, received, salary, savings:round(received-spent), savingsRate:received?Math.round((received-spent)/received*100):null,
    categories:CATEGORIES.map(category=>({category,amount:total(allocations.filter(t=>t.category===category))})).filter(x=>x.amount>0).sort((a,b)=>b.amount-a.amount)};
}
export function metricValues(s,k,start,end){return dateRange(start,end).map(date=>({date,value:getDay(s,date)[k]??null}));}
export function average(values){const valid=values.filter(isNumber);return valid.length?round(valid.reduce((a,b)=>a+b,0)/valid.length,2):null;}
export function metricAverage(s,k,start,end){return average(metricValues(s,k,start,end).map(x=>x.value));}
export function latestMetric(s,k,end){const date=Object.keys(s.days).filter(d=>d<=end&&isNumber(s.days[d][k])).sort().at(-1);return date?{date,value:s.days[date][k]}:null;}
export function score(s,d){
  const e=getDay(s,d),g=s.goals, parts=[];
  for(const k of ['steps','sleep','water']) if(isNumber(e[k]))parts.push(clamp(e[k]/g[k]*100));
  if(inPeriod(s.workouts,d,d).length)parts.push(100);
  return parts.length?Math.round(parts.reduce((a,b)=>a+b,0)/parts.length):null;
}
export function workoutWeek(s,d){const start=weekStart(d),end=addDays(start,6);const items=inPeriod(s.workouts,start,end);return {items,days:new Set(items.map(x=>x.date)).size};}
export function workoutStreak(s,d){let count=0;const set=new Set(s.workouts.map(x=>x.date));let cursor=set.has(d)?d:addDays(d,-1);while(set.has(cursor)){count++;cursor=addDays(cursor,-1);}return count;}
export function goalRows(s,d){
  const g=s.goals,start=periodStart(d,'7D'),yearStart=d.slice(0,4)+'-01-01',f=finance(s,monthStart(d),d),year=finance(s,yearStart,d),w=workoutWeek(s,d);
  const latest=latestMetric(s,'weight',d)?.value??null;
  const first=Object.keys(s.days).filter(k=>k<=d&&isNumber(s.days[k].weight)).sort()[0];
  const baseline=first?s.days[first].weight:null;
  let weightProgress=null;
  if(latest!==null&&baseline!==null){if(baseline===g.weight)weightProgress=latest===g.weight?100:0;else weightProgress=clamp((latest-baseline)/(g.weight-baseline)*100);}
  return [
    {key:'steps',label:'Average steps / day',current:metricAverage(s,'steps',start,d),target:g.steps,unit:' steps'},
    {key:'weight',label:'Target weight',current:latest,target:g.weight,unit:' kg',progress:weightProgress},
    {key:'sleep',label:'Average sleep / night',current:metricAverage(s,'sleep',start,d),target:g.sleep,unit:' h'},
    {key:'water',label:'Average water / day',current:metricAverage(s,'water',start,d),target:g.water,unit:' L'},
    {key:'workout',label:'Workout days / week',current:w.days,target:g.workouts,unit:' days'},
    {key:'expense',label:'Monthly budget used',current:f.spent,target:g.budget,unit:'money',progress:percent(f.spent,g.budget)},
    {key:'salary',label:'Annual net savings',current:year.savings,target:g.savings,unit:'money'}
  ].map(x=>({...x,progress:x.progress??(x.current==null?null:percent(x.current,x.target))}));
}
export function csvEscape(v){let s=String(v??'');if(typeof v!=='number'&&/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
export function dailyCSV(s){const rows=[['Date','Steps','Weight (kg)','Sleep (hours)','Water (L)','Notes']];for(const d of Object.keys(s.days).sort()){const x=s.days[d];rows.push([d,x.steps,x.weight,x.sleep,x.water,x.notes]);}return rows.map(r=>r.map(csvEscape).join(',')).join('\r\n');}
export function financeCSV(s){return [['Date','Type','Category','Amount','Currency','Note','Payment ID','Split line'],...allocationRows(s.transactions).sort((a,b)=>a.date.localeCompare(b.date)).map(t=>[t.date,t.type,t.category,t.amount,s.profile.currency,t.note,t.splitGroup??t.id,t.splitIndex??''])].map(r=>r.map(csvEscape).join(',')).join('\r\n');}
export function workoutCSV(s){return [['Date','Workout','Duration (min)','Calories','Notes'],...s.workouts.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(w=>[w.date,w.type,w.minutes,w.calories,w.notes])].map(r=>r.map(csvEscape).join(',')).join('\r\n');}
