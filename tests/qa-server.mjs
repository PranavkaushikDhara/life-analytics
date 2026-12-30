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
const port=Number(process.env.PORT||5187),origin='http://127.0.0.1:'+port;
const config=readConfig({APP_URL:origin,GOOGLE_CLIENT_ID:'qa-client',GOOGLE_CLIENT_SECRET:'qa-secret',ALLOWED_GOOGLE_EMAILS:'one@example.test,two@example.test',DATABASE_URL:'postgresql://qa:qa@db.example.test/db'});
const db=new PGlite();await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
const sql=async(strings,...values)=>(await db.query(strings.reduce((s,v,i)=>s+v+(i<values.length?'$'+(i+1):''),''),values)).rows;
const repository=createRepository(sql);
const google={authorizationUrl(v){return origin+'/qa-google?state='+v.state;},async exchange(code){return code==='two'?{sub:'qa-2',email:'two@example.test',name:'Two'}:{sub:'qa-1',email:'one@example.test',name:'One'};}};
const handlers=createHandlers({config,repository,google});
const routes={'/api/auth/login':{GET:'login'},'/api/auth/callback':{GET:'callback'},'/api/auth/logout':{POST:'logout'},'/api/dashboard':{GET:'dashboardGet',PUT:'dashboardPut'}};
const root=resolve('dist');const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.svg':'image/svg+xml'};
const security={'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"};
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
