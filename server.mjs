import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { Readable } from 'node:stream';
import { dispatch } from './server/runtime.js';
const root=resolve('dist');
const port=Number(process.env.PORT||5173);
const mimes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.json':'application/json'};
const routes={
 '/api/auth/login':{GET:'login'},'/api/auth/callback':{GET:'callback'},'/api/auth/logout':{POST:'logout'},'/api/dashboard':{GET:'dashboardGet',PUT:'dashboardPut'},'/api/bank':{GET:'bankGet',POST:'bankPost'},'/api/bank-sync':{GET:'bankCron'}
};
const SECURITY={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cache-Control':'no-store',
'Content-Security-Policy':"default-src 'self'; script-src 'self' https://cdn.plaid.com/link/v2/stable/link-initialize.js; frame-src https://cdn.plaid.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://cdn.plaid.com; font-src 'self' https://cdn.plaid.com; connect-src 'self' https://cdn.plaid.com https://production.plaid.com https://sandbox.plaid.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"};
http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://'+req.headers.host);
  const pathname=decodeURIComponent(url.pathname);
  if(pathname.startsWith('/api/')){
    const route=routes[pathname],fn=route?.[req.method];
    if(!fn){res.writeHead(route?405:404,{...SECURITY,'Content-Type':'application/json'});res.end(JSON.stringify({error:route?'method_not_allowed':'not_found'}));return;}
    const opts={method:req.method,headers:req.headers};
    if(!['GET','HEAD'].includes(req.method)){opts.body=Readable.toWeb(req);opts.duplex='half';}
    const response=await dispatch(fn,new Request(url,opts));
    const headers=Object.fromEntries(response.headers);
    const cookies=response.headers.getSetCookie();if(cookies.length)headers['set-cookie']=cookies;
    res.writeHead(response.status,{...SECURITY,...headers});
    if(response.body)Readable.fromWeb(response.body).pipe(res);else res.end();
    return;
  }
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,SECURITY);res.end('Method not allowed');return;}
  const p=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));
  if(!p.startsWith(root+sep)||!(await stat(p)).isFile())throw Error('Not found');
  const data=await readFile(p);res.writeHead(200,{...SECURITY,'Content-Type':mimes[extname(p)]||'application/octet-stream'});res.end(req.method==='HEAD'?undefined:data);
 }catch{if(!res.headersSent)res.writeHead(404,{'Content-Type':'text/plain',...SECURITY});res.end('Not found');}
}).listen(port,'127.0.0.1',()=>console.log('Life Analytics running at http://localhost:'+port));
