import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { KEY,blankState,dateKey,addDays } from '../src/core.js';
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
function harness(saved, {storageFails=false}={}){
  let raw=saved===undefined?null:typeof saved==='string'?saved:JSON.stringify(saved);
  const app=new Node(),dialog=new Node(),toast=new Node(),html=new Node(),body=new Node(),events={},downloads=[],a=new Node();
  const document={querySelector:s=>({'#app':app,'#dialog':dialog,'#toast':toast}[s]??new Node()),documentElement:html,activeElement:new Node(),body,createElement:()=>a};
  const localStorage={getItem:()=>raw,setItem:(k,v)=>{if(storageFails)throw Error('Quota');assert.equal(k,KEY);raw=v;}};
  const win={scrollTo(){},addEventListener:(e,f)=>{events[e]=f;}};
  const URL={createObjectURL(blob){downloads.push(blob);return 'blob:mock';},revokeObjectURL(){}};
  const sandbox={document,localStorage,window:win,console,setTimeout:()=>0,clearTimeout(){},URL,Blob,FormData:class{constructor(t){this.v=t.values??{}}get(k){return this.v[k]??null}},structuredClone,crypto:globalThis.crypto};
  vm.createContext(sandbox);vm.runInContext(script,sandbox,{filename:'production-bundle.js'});
  function action(type,data={},where=app){where.listeners.click({target:{closest:()=>({dataset:{action:type,...data}})}});}
  function submit(values){dialog.querySelector('form').listeners.submit({preventDefault(){},target:{values}});}
  function change(id,value,files){return app.listeners.change({target:{id,value,files}});}
  function profile(values){app.listeners.submit({preventDefault(){},target:{id:'profile-form',values}});}
  return {app,dialog,toast,html,action,submit,change,profile,downloads,a,events,raw:()=>raw,read:()=>raw?JSON.parse(raw):null};
}
const day=dateKey();
test('production bundle renders six dashboard styles and all navigation screens',async ()=>{
 const h=harness();
 assert(h.app.innerHTML.includes('Demo mode'));assert(h.app.innerHTML.includes('Today at a glance'));assert.equal(h.read().demo,true);
 for(const theme of ['minimal','midnight','bento','glass','analyst','calendar']){
  await h.change('theme-select',theme);assert.equal(h.html.dataset.theme,theme);assert(h.app.innerHTML.includes('metric-card'));assert.equal(h.read().profile.theme,theme);
 }
 for(const p of ['dashboard','health','finance','calendar','goals','reports','settings']){h.action('navigate',{page:p});assert(h.app.innerHTML.includes('<main id="main"'));assert(!h.app.innerHTML.includes('undefined'));assert(!h.app.innerHTML.includes('NaN'));}
});
test('demo reset confirmation, daily CRUD and missing vs zero',()=>{
 const h=harness();h.action('start-real');assert(h.dialog.open);h.submit({});assert.equal(h.read().demo,false);assert.equal(Object.keys(h.read().days).length,0);
 h.action('daily',{kind:'steps'});assert(h.dialog.innerHTML.includes('Log daily metrics'));
 h.submit({date:day,steps:'0',weight:'76.5',sleep:'7.5',water:'2.25',notes:'<script>alert(1)</script>'});
 const s=h.read();assert.deepEqual(s.days[day],{steps:0,weight:76.5,sleep:7.5,water:2.25,notes:'<script>alert(1)</script>'});
 h.action('calendar',{});h.action('navigate',{page:'calendar'});assert(h.app.innerHTML.includes('&lt;script&gt;'));assert(!h.app.innerHTML.includes('<script>alert'));
 h.action('daily');h.submit({date:day,steps:'',weight:'',sleep:'',water:'',notes:''});assert(!h.read().days[day]);
});
test('invalid form record rejected and existing record preserved',()=>{
 const h=harness(blankState());h.action('daily');h.submit({date:day,steps:'-1',weight:'2'});assert(h.dialog.open);assert.equal(Object.keys(h.read().days).length,0);assert(h.toast.textContent.includes('Invalid steps'));
 h.submit({date:day,steps:'100'});assert.equal(h.read().days[day].steps,100);
});
test('workout add, update, delete and cancel',()=>{
 const h=harness(blankState());h.action('workout');h.submit({date:day,type:'Chest',minutes:'45',calories:'',notes:'Bench'});
 const id=h.read().workouts[0].id;assert.equal(h.read().workouts[0].minutes,45);
 h.action('workout',{id});h.submit({date:day,type:'Back',minutes:'52',calories:'250',notes:'Rows'});assert.equal(h.read().workouts.length,1);assert.equal(h.read().workouts[0].type,'Back');
 h.action('delete-workout',{id});h.action('close',{},h.dialog);assert.equal(h.read().workouts.length,1);
 h.action('delete-workout',{id});h.submit({});assert.equal(h.read().workouts.length,0);
});
test('expense and income add, update and delete; totals displayed',()=>{
 const h=harness(blankState());h.action('transaction',{kind:'income'});h.submit({date:day,type:'income',category:'Salary',amount:'3200',note:'Pay'});
 h.action('transaction',{kind:'expense'});h.submit({date:day,type:'expense',category:'Car',amount:'834.01',note:'Car payment'});
 let s=h.read();assert.equal(s.transactions.length,2);h.action('navigate',{page:'finance'});assert(h.app.innerHTML.includes('$2,365.99'));assert(h.app.innerHTML.includes('$834.01'));
 const id=s.transactions.find(t=>t.type==='expense').id;h.action('transaction',{id});h.submit({date:day,type:'expense',category:'Car',amount:'800',note:'Updated'});assert.equal(h.read().transactions.length,2);assert(h.app.innerHTML.includes('$2,400'));
 h.action('delete-transaction',{id});h.submit({});assert.equal(h.read().transactions.length,1);assert(!h.app.innerHTML.includes('Updated'));
});
test('goal edit reflected in dashboard and preferences persist on reload',()=>{
 const h=harness(blankState());h.action('edit-goals');h.submit({steps:'12000',weight:'73',sleep:'8',water:'3.5',workouts:'5',budget:'3000',savings:'40000'});
 assert.equal(h.read().goals.steps,12000);h.action('navigate',{page:'settings'});h.profile({name:'Test User',currency:'INR',theme:'analyst'});
 const s=h.read();assert.equal(s.profile.currency,'INR');assert.equal(s.profile.name,'Test User');const reloaded=harness(s);
 assert.equal(reloaded.html.dataset.theme,'analyst');assert(reloaded.app.innerHTML.includes('Test'));assert(reloaded.app.innerHTML.includes('₹'));
});
test('date navigation, calendar month change, period and chart controls',()=>{
 const h=harness(blankState());h.change('selected-date','2027-02-28');assert(h.app.innerHTML.includes('value="2027-02-28"'));h.action('date-next');assert(h.app.innerHTML.includes('value="2027-03-01"'));
 h.action('navigate',{page:'calendar'});h.action('month-prev');assert(h.app.innerHTML.includes('February 2027'));h.action('select-date',{date:'2027-02-14'});assert(h.app.innerHTML.includes('aria-pressed="true" aria-label="Sun, Feb 14, 2027'));
 h.action('navigate',{page:'reports'});h.action('period',{period:'30D'});assert(h.app.innerHTML.includes('30 days'));h.action('metric',{metric:'weight'});assert(h.app.innerHTML.includes('No weight records'));
 h.action('today');assert(h.app.innerHTML.includes('value="'+day+'"'));
});
test('JSON backup, CSV downloads, invalid import and restore confirmation',async()=>{
 const h=harness(blankState());h.action('export-json');assert.equal(h.downloads.length,1);const backup=JSON.parse(await h.downloads[0].text());assert.equal(backup.version,1);
 for(const action of ['export-daily','export-finance','export-workout'])h.action(action);assert.equal(h.downloads.length,4);
 h.action('navigate',{page:'settings'});await h.change('import-file','x',[{size:5,text:async()=>'{bad'}]);assert(h.toast.textContent.includes('Import failed'));
 backup.profile.name='Restored';await h.change('import-file','x',[{size:100,text:async()=>JSON.stringify(backup)}]);assert(h.dialog.open);h.submit({});assert.equal(h.read().profile.name,'Restored');
});
test('corrupt stored data is protected before explicit clear',()=>{
 const h=harness('{bad-json');assert(h.app.innerHTML.includes('will not be overwritten'));h.action('daily');h.submit({date:day,steps:'100'});assert.equal(h.raw(),'{bad-json');assert(h.app.innerHTML.includes('in memory only'));h.action('reset');h.submit({});assert.equal(h.read().demo,false);assert.deepEqual(h.read().days,{});
});
test('storage failure warning appears and in-memory data remains visible',()=>{
 const h=harness(undefined,{storageFails:true});assert(h.app.innerHTML.includes('storage is unavailable'));h.action('daily');h.submit({date:day,steps:'4321'});assert(h.app.innerHTML.includes('4,321'));assert(h.app.innerHTML.includes('Export a JSON backup'));
});
test('mobile navigation scrim, empty records and theme reload without exceptions',()=>{
 const h=harness(blankState());h.action('toggle-nav');assert(h.app.innerHTML.includes('nav-scrim'));h.action('navigate',{page:'settings'});assert(!h.app.innerHTML.includes('nav-scrim'));h.action('load-demo');h.submit({});assert(h.read().demo);h.action('reset');h.submit({});assert.equal(h.read().demo,false);
});
