import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {readConfig} from '../server/config.js';
import {createRepository} from '../server/repository.js';
import {createGoogleProvider} from '../server/google.js';
import {createHandlers,hashToken,MAX_STATE_BYTES} from '../server/handlers.js';
import {blankState} from '../src/core.js';

const ORIGIN='https://life.test';
const env={APP_URL:ORIGIN,GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',ALLOWED_GOOGLE_EMAILS:'one@example.test,two@example.test',DATABASE_URL:'postgresql://user:password@db.example.test/db'};
const cfg=readConfig(env);
const one={sub:'google-one',email:'one@example.test',name:'One'},two={sub:'google-two',email:'two@example.test',name:'Two'};
const schema=await readFile(new URL('../db/schema.sql',import.meta.url),'utf8');
function req(path,{method='GET',cookies='',origin=undefined,body=undefined,contentType='application/json',headers={}}={}){
 const h=new Headers(headers);if(cookies)h.set('cookie',cookies);if(origin!==undefined)h.set('origin',origin);if(body!==undefined)h.set('content-type',contentType);
 return new Request(ORIGIN+path,{method,headers:h,body:body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body)});
}
function cookiePair(response,name){const line=response.headers.getSetCookie().find(x=>x.startsWith(name+'='));return line?.split(';')[0];}
function sqlAdapter(db){return async(strings,...args)=>{
 const query=strings.reduce((s,v,i)=>s+v+(i<args.length?'$'+(i+1):''),'');
 return (await db.query(query,args)).rows;
};}
async function fixture(t){
 const db=new PGlite();
 await db.exec(schema);await db.exec(schema);
 t.after(()=>db.close());
 const repository=createRepository(sqlAdapter(db)),exchanges=[];
 const google={authorizationUrl(v){return 'https://accounts.google.com/o/oauth2/v2/auth?state='+v.state;},async exchange(code,verifier,nonce){exchanges.push({code,verifier,nonce});if(code==='invalid')throw Error('rejected');return code==='two'?two:code==='outsider'?{sub:'other',email:'other@example.test',name:'Other'}:one;}};
 const h=createHandlers({config:cfg,repository,google});
 const flow=async()=>{
  const r=await h.login(req('/api/auth/login'));assert.equal(r.status,302);
  const state=new URL(r.headers.get('location')).searchParams.get('state');
  return {state,browser:cookiePair(r,cfg.flowCookie),response:r};
 };
 const complete=async(f,code='one',browser=f.browser)=>h.callback(req('/api/auth/callback?state='+f.state+'&code='+code,{cookies:browser}));
 const signIn=async(code='one')=>{const f=await flow(),r=await complete(f,code);assert.equal(r.headers.get('location'),ORIGIN+'/');const cookie=cookiePair(r,cfg.sessionCookie);assert(cookie);return cookie;};
 const get=async(cookie)=>h.dashboardGet(req('/api/dashboard',{cookies:cookie}));
 const put=async(cookie,body,origin=ORIGIN)=>h.dashboardPut(req('/api/dashboard',{method:'PUT',cookies:cookie,origin,body}));
 return {db,h,flow,complete,signIn,get,put,exchanges,repository};
}
test('configuration requires exact secure origin, credentials and explicit account allowlist',()=>{
 assert.equal(cfg.redirectUri,ORIGIN+'/api/auth/callback');assert(cfg.secure);assert(cfg.sessionCookie.startsWith('__Host-'));
 for(const x of [{APP_URL:'http://example.test'},{APP_URL:ORIGIN+'/nested'},{APP_URL:'https://user:pass@life.test'},{ALLOWED_GOOGLE_EMAILS:''},{GOOGLE_CLIENT_SECRET:''},{DATABASE_URL:'https://invalid'}])assert.throws(()=>readConfig({...env,...x}));
 const dev=readConfig({...env,APP_URL:'http://localhost:5173'});assert(!dev.secure);assert(!dev.sessionCookie.startsWith('__Host-'));
});
test('Google provider builds PKCE authorization URL and verifies nonce, verified email and audience',async()=>{
 let payload={sub:'s',name:'Name',email:'ONE@EXAMPLE.TEST',email_verified:true,nonce:'n'};
 let exchangeArgs,verifyArgs;
 const google=createGoogleProvider({async getToken(arg){exchangeArgs=arg;return {tokens:{id_token:'fake'}};},async verifyIdToken(arg){verifyArgs=arg;return {getPayload:()=>payload};}},cfg);
 const url=new URL(google.authorizationUrl({state:'s',nonce:'n',verifier:'v'}));
 assert.equal(url.hostname,'accounts.google.com');assert.equal(url.searchParams.get('code_challenge_method'),'S256');
 assert.equal(url.searchParams.get('scope'),'openid email profile');assert.equal(url.searchParams.get('redirect_uri'),cfg.redirectUri);assert.equal(url.searchParams.get('nonce'),'n');
 const result=await google.exchange('code','verifier','n');assert.equal(result.email,'one@example.test');assert.equal(exchangeArgs.codeVerifier,'verifier');assert.equal(verifyArgs.audience,cfg.clientId);
 payload={...payload,nonce:'wrong'};await assert.rejects(()=>google.exchange('code','v','n'));
 payload={...payload,nonce:'n',email_verified:false};await assert.rejects(()=>google.exchange('code','v','n'));
});
test('OAuth cookies are secure, browser-bound, state hashed, single use, and replay fails',async t=>{
 const f=await fixture(t),a=await f.flow();
 const row=(await f.db.query('select state_hash,browser_hash,nonce,code_verifier from la_oauth_attempts')).rows[0];
 assert.equal(row.state_hash,hashToken(a.state));assert.equal(row.browser_hash,hashToken(a.browser.split('=')[1]));
 assert(a.response.headers.getSetCookie()[0].includes('HttpOnly; SameSite=Lax; Secure'));assert.equal(a.response.headers.get('cache-control'),'private, no-store, max-age=0');
 const mismatch=await f.complete(a,'one',cfg.flowCookie+'='+'a'.repeat(43));assert(mismatch.headers.get('location').includes('authError=invalid'));
 const success=await f.complete(a);assert.equal(success.status,302);assert.equal(success.headers.get('location'),ORIGIN+'/');assert.equal(f.exchanges.length,1);
 assert.equal(f.exchanges[0].verifier,row.code_verifier);assert.equal(f.exchanges[0].nonce,row.nonce);
 const session=cookiePair(success,cfg.sessionCookie);assert(session);
 const sessionRow=(await f.db.query('select token_hash,google_sub from la_sessions')).rows[0];assert.equal(sessionRow.token_hash,hashToken(session.split('=')[1]));assert.equal(sessionRow.google_sub,one.sub);
 assert((await f.complete(a)).headers.get('location').includes('authError=invalid'));assert.equal(f.exchanges.length,1);
});
test('OAuth cancellation, expiration, rejected identity and unauthorized email do not create a session',async t=>{
 const f=await fixture(t);
 const cancelled=await f.h.callback(req('/api/auth/callback?error=access_denied'));assert(cancelled.headers.get('location').includes('cancelled'));
 let a=await f.flow();await f.db.exec("update la_oauth_attempts set expires_at=now()-interval '1 minute'");
 assert((await f.complete(a)).headers.get('location').includes('invalid'));
 a=await f.flow();assert((await f.complete(a,'invalid')).headers.get('location').includes('invalid'));
 a=await f.flow();assert((await f.complete(a,'outsider')).headers.get('location').includes('not_allowed'));
 assert.equal((await f.db.query('select count(*)::int as n from la_sessions')).rows[0].n,0);
});
test('unauthenticated reads/writes and cross-origin writes are denied',async t=>{
 const f=await fixture(t);assert.equal((await f.get('')).status,401);assert.equal((await f.put('',{revision:0,state:blankState()})).status,401);
 const s=await f.signIn();assert.equal((await f.put(s,{revision:0,state:blankState()},'https://evil.test')).status,403);
 assert.equal((await f.h.dashboardPut(req('/api/dashboard',{method:'PUT',cookies:s,body:{revision:0,state:blankState()}}))).status,403);
 assert.equal((await f.h.logout(req('/api/auth/logout',{method:'POST',cookies:s,origin:'https://evil.test'}))).status,403);
 assert.equal((await f.get(s)).status,200);
});
test('actual PostgreSQL schema isolates Google accounts; validated write and reload persist data',async t=>{
 const f=await fixture(t),s1=await f.signIn('one'),s2=await f.signIn('two');
 const a=await (await f.get(s1)).json(),b=await (await f.get(s2)).json();
 assert.equal(a.account.email,one.email);assert.equal(b.account.email,two.email);assert.equal(a.state.profile.name,'One');assert.equal(b.state.profile.name,'Two');
 assert(!a.state.demo);assert.equal(a.revision,0);
 const next=a.state;next.days['2027-01-01']={steps:1234,weight:75};next.transactions.push({id:'salary1',date:'2027-01-01',type:'income',category:'Salary',amount:5000,note:'Pay'});
 const put=await f.put(s1,{revision:0,state:next,google_sub:two.sub});assert.equal(put.status,200);assert.equal((await put.json()).revision,1);
 const again=await (await f.get(s1)).json(),other=await (await f.get(s2)).json();
 assert.equal(again.state.days['2027-01-01'].steps,1234);assert.equal(again.state.transactions.length,1);assert.deepEqual(other.state.days,{});assert.equal(other.state.transactions.length,0);
});
test('simultaneous device updates: one succeeds, one is rejected with 409, no silent overwrite',async t=>{
 const f=await fixture(t),a=await f.signIn(),b=await f.signIn();
 const initial=await (await f.get(a)).json();await f.get(b);
 const n1=structuredClone(initial.state),n2=structuredClone(initial.state);n1.days['2027-01-01']={steps:111};n2.days['2027-01-01']={steps:222};
 const responses=await Promise.all([f.put(a,{revision:0,state:n1}),f.put(b,{revision:0,state:n2})]);assert.deepEqual(responses.map(x=>x.status).sort(),[200,409]);
 const saved=await (await f.get(a)).json();assert.equal(saved.revision,1);assert([111,222].includes(saved.state.days['2027-01-01'].steps));
});
test('request body type, invalid state, revision, oversized request are rejected',async t=>{
 const f=await fixture(t),s=await f.signIn();await f.get(s);
 assert.equal((await f.put(s,{revision:-1,state:blankState()})).status,400);
 const bad=blankState();bad.days['2027-01-01']={steps:-1};assert.equal((await f.put(s,{revision:0,state:bad})).status,400);
 assert.equal((await f.put(s,'{broken')).status,400);
 assert.equal((await f.h.dashboardPut(req('/api/dashboard',{method:'PUT',cookies:s,origin:ORIGIN,body:'x',contentType:'text/plain'}))).status,415);
 assert.equal((await f.h.dashboardPut(req('/api/dashboard',{method:'PUT',cookies:s,origin:ORIGIN,body:'x'.repeat(MAX_STATE_BYTES+1)}))).status,413);
 assert.equal((await (await f.get(s)).json()).revision,0);
});
test('logout revokes session and expiry denies access to the server',async t=>{
 const f=await fixture(t),s=await f.signIn();
 const out=await f.h.logout(req('/api/auth/logout',{method:'POST',cookies:s,origin:ORIGIN}));assert.equal(out.status,200);assert(out.headers.getSetCookie().some(x=>x.includes(cfg.sessionCookie+'=;')&&x.includes('Max-Age=0')));
 assert.equal((await f.get(s)).status,401);
 const s2=await f.signIn();await f.db.exec("update la_sessions set expires_at=now()-interval '1 minute'");assert.equal((await f.get(s2)).status,401);
});
test('server errors do not leak secrets or token details',async()=>{
 const h=createHandlers({config:cfg,repository:{async findSession(){throw Error('SECRET URI: postgres://private');}},google:{}});
 const response=await h.dashboardGet(req('/api/dashboard',{cookies:cfg.sessionCookie+'='+'u'.repeat(43)}));
 assert.equal(response.status,503);assert(!(await response.text()).includes('private'));
});

test('existing PostgreSQL dashboard with legacy categories loads and saves with unchanged monetary records',async t=>{
 const f=await fixture(t),cookie=await f.signIn(),before=await (await f.get(cookie)).json();
 before.state.transactions=[{id:'rent',date:'2027-01-01',type:'expense',category:'Rent',amount:1000,note:'Rent'},{id:'lamp',date:'2027-01-01',type:'expense',category:'Home & household',amount:50,note:'Lamp'}];
 await f.db.query('UPDATE la_dashboards SET state=$1::jsonb WHERE google_sub=$2',[JSON.stringify(before.state),one.sub]);
 const loaded=await (await f.get(cookie)).json();
 assert.deepEqual(loaded.state.transactions.map(x=>x.category),['Rent + Utilities','Household']);
 assert.deepEqual(loaded.state.transactions.map(x=>x.amount),[1000,50]);
 assert.equal((await f.put(cookie,{revision:loaded.revision,state:loaded.state})).status,200);
 const stored=(await f.db.query('SELECT state FROM la_dashboards WHERE google_sub=$1',[one.sub])).rows[0].state;
 assert.deepEqual(stored.transactions,loaded.state.transactions);
});
