// TEST ONLY. Never deploy or use this mock identity provider with real data.
// Listens only on loopback with an ephemeral PostgreSQL database.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {Readable} from 'node:stream';
import {PGlite} from '@electric-sql/pglite';
import {readConfig} from '../server/config.js';
import {createRepository} from '../server/repository.js';
import {createHandlers} from '../server/handlers.js';
import {createBankRepository} from '../server/bank-repository.js';
import {createBankService} from '../server/bank-service.js';
import {createBankHandlers} from '../server/bank-handlers.js';
import {readPlaidConfig} from '../server/plaid.js';
import {dateKey} from '../src/core.js';
const port=Number(process.env.PORT||5187),origin='http://127.0.0.1:'+port;
const config=readConfig({APP_URL:origin,GOOGLE_CLIENT_ID:'qa-client',GOOGLE_CLIENT_SECRET:'qa-secret',ALLOWED_GOOGLE_EMAILS:'one@example.test,two@example.test',DATABASE_URL:'postgresql://qa:qa@db.example.test/db'});
const db=new PGlite();await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
const sql=async(strings,...values)=>(await db.query(strings.reduce((s,v,i)=>s+v+(i<values.length?'$'+(i+1):''),''),values)).rows;
const repository=createRepository(sql);
const google={authorizationUrl(v){return origin+'/qa-google?state='+v.state;},async exchange(code){return code==='two'?{sub:'qa-2',email:'two@example.test',name:'Two'}:{sub:'qa-1',email:'one@example.test',name:'One'};}};
const handlers=createHandlers({config,repository,google});
const pc=readPlaidConfig({PLAID_CLIENT_ID:'qa',PLAID_SECRET:'fake',PLAID_ENV:'production',PLAID_TOKEN_ENCRYPTION_KEY:'12'.repeat(32),CRON_SECRET:'fake-cron-secret'});
const qaAccount={account_id:'qa-checking',name:'QA Checking',type:'depository',subtype:'checking',mask:'4321'};
const plaid=async(path,b)=>{
  if(path==='/link/token/create')return {link_token:'qa-link-token'};
  if(path==='/item/public_token/exchange')return {access_token:'qa-access',item_id:'qa-item'};
  if(path==='/accounts/get')return {item:{institution_id:'qa-ins'},accounts:[qaAccount]};
  if(path==='/institutions/get_by_id')return {institution:{name:'QA Bank'}};
  if(path==='/item/remove')return {};
  if(path==='/transactions/sync'){
    const tx=(id,amount,primary,detailed,merchant)=>({transaction_id:id,account_id:qaAccount.account_id,date:dateKey(),amount,iso_currency_code:'USD',merchant_name:merchant,name:merchant,pending:false,personal_finance_category:{primary,detailed,confidence_level:'HIGH'}});
    const scrollFixtures=process.env.QA_SCROLL_FIXTURES==='1'?Array.from({length:92},(_,i)=>{const n=String(i).padStart(3,'0');return tx('qa-scroll-'+n,i===62?-10:10,i===62?'INCOME':'GENERAL_MERCHANDISE',i===62?'INCOME_OTHER_INCOME':'GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE','QA Scroll '+n);}):[];
    return {added:b.cursor?[]:[tx('qa-grocery',65,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES','QA Grocery'),tx('qa-salary',-2300,'INCOME','INCOME_WAGES','QA Payroll'),tx('qa-transfer',100,'TRANSFER_OUT','TRANSFER_OUT_ACCOUNT_TRANSFER','QA Transfer'),...scrollFixtures],modified:[],removed:[],next_cursor:'qa-cursor',has_more:false,accounts:[qaAccount]};
  }throw Error(path);
};
const bank=createBankService({config:pc,origin,repo:createBankRepository(sql),plaid,allowedEmails:config.allowedEmails});
Object.assign(handlers,createBankHandlers({service:bank,auth:handlers.authenticate,origin}));
const routes={'/api/auth/login':{GET:'login'},'/api/auth/callback':{GET:'callback'},'/api/auth/logout':{POST:'logout'},'/api/dashboard':{GET:'dashboardGet',PUT:'dashboardPut'},'/api/bank':{GET:'bankGet',POST:'bankPost'},'/api/bank-sync':{GET:'bankCron'}};
const root=resolve('dist');const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.svg':'image/svg+xml'};
const security={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self' https://cdn.plaid.com/link/v2/stable/link-initialize.js; frame-src https://cdn.plaid.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,origin);let path=url.pathname;
  if(path==='/qa-google'){
   const state=url.searchParams.get('state');if(!/^[A-Za-z0-9_-]{43}$/.test(state??''))throw Error('Invalid');
   const html='<h1>QA identity provider (mock)</h1><a href="/api/auth/callback?state='+state+'&code=one">Test account One</a><br><a href="/api/auth/callback?state='+state+'&code=two">Test account Two</a>';
   res.writeHead(200,{...security,'Content-Type':mime['.html']});res.end(html);return;
  }
  const f=routes[path]?.[req.method];
  if(f){
   const opts={method:req.method,headers:req.headers};if(!['GET','HEAD'].includes(req.method)){opts.body=Readable.toWeb(req);opts.duplex='half';}
   const response=await handlers[f](new Request(url,opts));const headers=Object.fromEntries(response.headers);
   const cookies=response.headers.getSetCookie();if(cookies.length)headers['set-cookie']=cookies;
   res.writeHead(response.status,{...security,...headers});if(response.body)Readable.fromWeb(response.body).pipe(res);else res.end();return;
  }
  const p=resolve(root,'.'+(path==='/'?'/index.html':path));if(!p.startsWith(root+sep))throw Error('Invalid');
  const data=await readFile(p);res.writeHead(200,{...security,'Content-Type':mime[extname(p)]||'application/octet-stream'});res.end(data);
 }catch{res.writeHead(404,security);res.end('Not found');}
});
server.listen(port,'127.0.0.1',()=>console.log('QA server '+origin));
process.on('SIGTERM',()=>server.close(async()=>{await db.close();process.exit(0);}));
