import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {KEY,blankState,dateKey,demoState} from '../src/core.js';
const script=await readFile(new URL('../dist/src/bundle.js',import.meta.url),'utf8');
class Node {
  constructor(){this.innerHTML='';this.textContent='';this.className='';this.listeners={};this.attrs={};this.dataset={};this.open=false;this.isConnected=true;this.children={};this.classList={add:n=>this.className+=' '+n};}
  addEventListener(type,fn){this.listeners[type]=fn;}
  querySelector(selector){return this.children[selector]??=new Node();}
  setAttribute(k,v){this.attrs[k]=v;}
  focus(){this.focused=true;}
  showModal(){this.open=true;}
  close(){this.open=false;this.listeners.close?.();}
  click(){this.clicked=true;}
  remove(){}
  append(){}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function harness({cloud=blankState(),authenticated=true,legacy=null,failLoad=false}={}){
  let raw=legacy?JSON.stringify(legacy):null,remote=structuredClone(cloud),revision=0,failNext=0,puts=0,signedIn=authenticated;
  const app=new Node(),dialog=new Node(),toast=new Node(),html=new Node(),body=new Node(),downloads=[],anchor=new Node();
  const document={querySelector:s=>({'#app':app,'#dialog':dialog,'#toast':toast}[s]??new Node()),documentElement:html,activeElement:new Node(),body,createElement:()=>anchor};
  const localStorage={getItem:()=>raw,setItem:()=>{throw Error('Cloud must not write localStorage');},removeItem:k=>{assert.equal(k,KEY);raw=null;}};
  const window={scrollTo(){},location:{search:''},history:{replaceState(){}},confirm:()=>true};
  const URL={createObjectURL(blob){downloads.push(blob);return 'blob:mock';},revokeObjectURL(){}};
  const fetch=async(path,opts={})=>{
    const method=opts.method??'GET';
    if(path==='/api/auth/logout'){signedIn=false;return new Response('{}',{status:200});}
    if(path==='/api/bank')return Response.json({configured:false,connections:[],transactions:[]});
    assert.equal(path,'/api/dashboard');assert.equal(opts.credentials,'same-origin');
    if(!signedIn)return new Response('{}',{status:401});
    if(method==='GET'){
      if(failLoad)return new Response('{}',{status:503});
      return Response.json({account:{email:'one@example.test',name:'One'},state:remote,revision,updatedAt:'2027-01-01T00:00:00Z'});
    }
    puts++;const body=JSON.parse(opts.body);
    if(failNext){const code=failNext;failNext=0;if(code===999)throw Error('network');return Response.json({error:'failure',message:'test failure'},{status:code});}
    if(body.revision!==revision)return Response.json({error:'conflict'},{status:409});
    remote=structuredClone(body.state);revision++;
    return Response.json({state:remote,revision,updatedAt:'2027-01-01T00:00:00Z'});
  };
  const sandbox={document,localStorage,window,fetch,console,setTimeout:()=>0,clearTimeout(){},URL,URLSearchParams,TextEncoder,Blob,FormData:class{constructor(t){this.v=t.values??{}}get(k){return this.v[k]??null}},structuredClone,crypto:globalThis.crypto};
  vm.createContext(sandbox);vm.runInContext(script,sandbox,{filename:'production-bundle.js'});await flush();
  async function action(type,data={},where=app){where.listeners.click({target:{closest:()=>({dataset:{action:type,...data}})}});await flush();}
  async function submit(values){let n=new Node();n.values=values;await dialog.querySelector('form').listeners.submit({preventDefault(){},target:n});await flush();}
  async function change(id,value,files){await app.listeners.change({target:{id,value,files}});await flush();}
  async function feature(key,checked){await app.listeners.change({target:{dataset:{feature:key},checked}});await flush();}
  async function profile(values){await app.listeners.submit({preventDefault(){},target:{id:'profile-form',values}});await flush();}
  return {app,dialog,toast,html,action,submit,change,feature,profile,downloads,raw:()=>raw,remote:()=>structuredClone(remote),puts:()=>puts,fail:code=>{failNext=code;},remoteUpdate:n=>{remote=structuredClone(n);revision++;},signedIn:()=>signedIn};
}
const day=dateKey();
test('signed-out users see Google login without dashboard contents; unconfigured service shows retry',async()=>{
 const a=await harness({authenticated:false});assert(a.app.innerHTML.includes('Continue with Google'));assert(!a.app.innerHTML.includes('metric-card'));assert.equal(a.puts(),0);
 const b=await harness({failLoad:true});assert(b.app.innerHTML.includes('temporarily unavailable'));assert(b.app.innerHTML.includes('Try again'));
});
test('cloud bundle renders all six designs and seven navigation screens',async()=>{
 const h=await harness({cloud:demoState(day)});
 assert(h.app.innerHTML.includes('Demo mode'));assert(h.app.innerHTML.includes('one@example.test'));
 for(const theme of ['minimal','midnight','bento','glass','analyst','calendar']){
  await h.change('theme-select',theme);assert.equal(h.html.dataset.theme,theme);assert.equal(h.remote().profile.theme,theme);
 }
 for(const p of ['dashboard','health','finance','calendar','goals','reports','settings']){await h.action('navigate',{page:p});assert(h.app.innerHTML.includes('<main id="main"'));assert(!h.app.innerHTML.includes('undefined'));assert(!h.app.innerHTML.includes('NaN'));}
});
test('daily cloud CRUD, zero and note escaping, no browser data writes',async()=>{
 const h=await harness();await h.action('daily',{kind:'steps'});await h.submit({date:day,steps:'0',weight:'76.5',sleep:'7.5',water:'2.25',notes:'<script>alert(1)</script>'});
 assert.deepEqual(h.remote().days[day],{steps:0,weight:76.5,sleep:7.5,water:2.25,notes:'<script>alert(1)</script>'});
 await h.action('navigate',{page:'calendar'});assert(h.app.innerHTML.includes('&lt;script&gt;'));assert(!h.app.innerHTML.includes('<script>alert'));
 await h.action('daily');await h.submit({date:day});assert(!h.remote().days[day]);assert.equal(h.raw(),null);
});
test('invalid daily data rejected before API write',async()=>{
 const h=await harness();await h.action('daily');await h.submit({date:day,steps:'-1'});assert(h.dialog.open);assert.equal(h.puts(),0);assert(h.toast.textContent.includes('Invalid steps'));
 await h.submit({date:day,steps:'100'});assert.equal(h.remote().days[day].steps,100);
});
test('workout and transaction create/edit/delete with cloud sync and totals',async()=>{
 const h=await harness();await h.action('workout');await h.submit({date:day,type:'Chest',minutes:'45',notes:'Bench'});
 const wid=h.remote().workouts[0].id;await h.action('workout',{id:wid});await h.submit({date:day,type:'Back',minutes:'50'});assert.equal(h.remote().workouts[0].type,'Back');
 await h.action('delete-workout',{id:wid});await h.submit({});assert.equal(h.remote().workouts.length,0);
 await h.action('transaction',{kind:'income'});await h.submit({date:day,type:'income',category:'Salary',amount:'3200'});
 await h.action('transaction',{kind:'expense'});await h.submit({date:day,type:'expense',category:'Car',amount:'834.01',note:'Car'});
 await h.action('navigate',{page:'finance'});assert(h.app.innerHTML.includes('$2,365.99'));
 const id=h.remote().transactions.find(t=>t.type==='expense').id;
 await h.action('transaction',{id});await h.submit({date:day,type:'expense',category:'Car',amount:'800'});assert(h.app.innerHTML.includes('$2,400'));
 await h.action('delete-transaction',{id});await h.submit({});assert.equal(h.remote().transactions.length,1);
});
test('conflict does not overwrite cloud; draft export and reload are explicit',async()=>{
 const h=await harness();const other=h.remote();other.days[day]={steps:2000};h.remoteUpdate(other);
 await h.action('daily');await h.submit({date:day,steps:'1000'});assert(h.dialog.open);assert.equal(h.remote().days[day].steps,2000);assert(h.app.innerHTML.includes('Another device changed'));
 await h.action('close',{},h.dialog);await h.action('export-draft');assert.equal(JSON.parse(await h.downloads[0].text()).days[day].steps,1000);
 await h.action('reload-cloud');assert(h.app.innerHTML.includes('2,000'));await h.action('daily');await h.submit({date:day,steps:'3000'});assert.equal(h.remote().days[day].steps,3000);
});
test('uncertain network failure leaves cloud untouched, requires reload before another write',async()=>{
 const h=await harness();h.fail(999);await h.action('daily');await h.submit({date:day,steps:'1234'});assert(h.dialog.open);assert(h.app.innerHTML.includes('could not be confirmed'));assert.deepEqual(h.remote().days,{});
 await h.submit({date:day,steps:'1500'});assert.equal(h.puts(),1);
});
test('preferences, goals, dates and reports function with authenticated cloud saves',async()=>{
 const h=await harness();await h.action('edit-goals');await h.submit({steps:'12000',weight:'73',sleep:'8',water:'3.5',workouts:'5',budget:'3000',savings:'40000'});assert.equal(h.remote().goals.steps,12000);
 await h.action('navigate',{page:'settings'});await h.profile({name:'New Name',currency:'INR',theme:'analyst'});assert.equal(h.remote().profile.currency,'INR');
 await h.change('selected-date','2027-02-28');await h.action('date-next');assert(h.app.innerHTML.includes('value="2027-03-01"'));
 await h.action('navigate',{page:'calendar'});await h.action('month-prev');assert(h.app.innerHTML.includes('February 2027'));
 await h.action('navigate',{page:'reports'});await h.action('period',{period:'30D'});assert(h.app.innerHTML.includes('30 days'));
 await h.action('metric',{metric:'weight'});assert(h.app.innerHTML.includes('No weight records'));
});
test('old local records are never uploaded automatically and import is opt-in',async()=>{
 const old=blankState();old.days[day]={steps:4567};
 const h=await harness({legacy:old});assert.equal(h.puts(),0);assert.deepEqual(h.remote().days,{});
 await h.action('navigate',{page:'settings'});assert(h.app.innerHTML.includes('Previous browser version'));
 await h.action('import-legacy');assert.equal(h.puts(),0);await h.submit({});assert.equal(h.remote().days[day].steps,4567);assert(h.raw());
 await h.action('remove-legacy');await h.submit({});assert.equal(h.raw(),null);assert.equal(h.remote().days[day].steps,4567);
});
test('full JSON backup and CSV downloads, invalid import and restore',async()=>{
 const h=await harness();await h.action('navigate',{page:'settings'});await h.action('export-json');
 const data=JSON.parse(await h.downloads[0].text());assert.equal(data.version,1);
 for(const a of ['export-daily','export-finance','export-workout'])await h.action(a);assert.equal(h.downloads.length,4);
 await h.change('import-file','x',[{size:5,text:async()=>'{bad'}]);assert(h.toast.textContent.includes('Import failed'));
 data.profile.name='Restored';await h.change('import-file','x',[{size:100,text:async()=>JSON.stringify(data)}]);await h.submit({});assert.equal(h.remote().profile.name,'Restored');
});
test('signout clears in-memory dashboard and expired session requires sign-in',async()=>{
 const h=await harness();await h.action('logout');assert(!h.signedIn());assert(h.app.innerHTML.includes('Continue with Google'));assert(!h.app.innerHTML.includes('metric-card'));
 const b=await harness();b.fail(401);await b.action('daily');await b.submit({date:day,steps:'1000'});assert(b.app.innerHTML.includes('session expired'));assert(!b.app.innerHTML.includes('metric-card'));
});

test('feature switches sync, hide navigation and cross-page content, and retain data when re-enabled',async()=>{
 const original=demoState(day),h=await harness({cloud:original});
 await h.action('navigate',{page:'settings'});await h.feature('finance',false);
 assert.equal(h.remote().profile.features.finance,false);
 assert(!h.app.innerHTML.includes('data-page="finance"'));
 assert.deepEqual(h.remote().transactions,original.transactions);
 await h.profile({name:'One',currency:'USD',theme:'midnight'});assert.equal(h.remote().profile.features.finance,false);
 for(const p of ['dashboard','calendar','goals','reports','health']){
   await h.action('navigate',{page:p});
   for(const text of ['Expense breakdown','Expenses by month','Finance records','Salary & cash flow','Add expense','Add income','Annual net savings','Monthly budget used'])assert(!h.app.innerHTML.includes(text),p+': '+text);
 }
 await h.action('navigate',{page:'finance'});assert(!h.app.innerHTML.includes('Bank connections'));
 await h.action('navigate',{page:'settings'});await h.feature('health',false);
 assert.deepEqual(h.remote().days,original.days);assert.deepEqual(h.remote().workouts,original.workouts);
 await h.action('navigate',{page:'reports'});assert(h.app.innerHTML.includes('Choose what to track'));assert(!h.app.innerHTML.includes('Health trends'));
 await h.action('navigate',{page:'settings'});await h.feature('finance',true);
 await h.action('reload-cloud');await h.action('navigate',{page:'reports'});
 assert(h.app.innerHTML.includes('Expense breakdown'));assert(h.app.innerHTML.includes('Finance records'));
 assert(!h.app.innerHTML.includes('Health trends'));assert.equal((h.app.innerHTML.match(/aria-label="Report period"/g)||[]).length,1);
 await h.action('navigate',{page:'settings'});await h.feature('calendar',false);await h.feature('goals',false);await h.feature('reports',false);
 for(const p of ['calendar','goals','reports','health'])assert(!h.app.innerHTML.includes('data-page="'+p+'"'));
 assert.deepEqual(h.remote().transactions,original.transactions);
});
