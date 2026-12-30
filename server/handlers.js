import {createHash,randomBytes} from 'node:crypto';
import {validateState} from '../src/core.js';

export const MAX_STATE_BYTES=3*1024*1024;
const FLOW_TTL=600;
const SESSION_TTL=60*60*24*14;
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
export const hashToken=value=>createHash('sha256').update(value).digest('hex');
const randomToken=()=>randomBytes(32).toString('base64url');
export const BASE_HEADERS={'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Vary':'Cookie','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...BASE_HEADERS,'Content-Type':'application/json; charset=utf-8',...extra}});
const redirect=(location,cookies=[])=>{
  const headers=new Headers({...BASE_HEADERS,Location:location});
  for(const c of cookies)headers.append('Set-Cookie',c);
  return new Response(null,{status:302,headers});
};
function findCookie(request,name){
  const raw=request.headers.get('cookie')??'';
  // A duplicated cookie is ambiguous; reject rather than choosing an attacker-supplied value.
  const values=raw.split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'=')).map(x=>x.slice(name.length+1));
  return values.length===1&&tokenPattern.test(values[0])?values[0]:null;
}
function cookie(name,value,maxAge,secure){
  return name+'='+value+'; Path=/; Max-Age='+maxAge+'; HttpOnly; SameSite=Lax'+(secure?'; Secure':'');
}
function sameOrigin(req,config){try{return new URL(req.url).origin===config.origin;}catch{return false;}}
function mutationOrigin(req,config){return sameOrigin(req,config)&&req.headers.get('origin')===config.origin;}
function failAuth(config,code,clearFlow=true){
  return redirect(config.origin+'/?authError='+code,clearFlow?[cookie(config.flowCookie,'',0,config.secure)]:[]);
}
async function readPayload(request){
  const contentType=request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if(contentType!=='application/json')throw Object.assign(Error('Use application/json.'),{status:415});
  const length=request.headers.get('content-length');
  if(length&&Number(length)>MAX_STATE_BYTES)throw Object.assign(Error('Dashboard exceeds the 3 MB limit.'),{status:413});
  if(!request.body)throw Object.assign(Error('Missing request body.'),{status:400});
  const reader=request.body.getReader(),parts=[];let size=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;if(size>MAX_STATE_BYTES){await reader.cancel();throw Object.assign(Error('Dashboard exceeds the 3 MB limit.'),{status:413});}parts.push(value);}
    const bytes=new Uint8Array(size);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.byteLength;}
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }catch(e){if(e.status)throw e;throw Object.assign(Error('Invalid JSON body.'),{status:400});}
  finally{reader.releaseLock();}
}
export function createHandlers({config,repository,google,now=()=>Date.now(),makeToken=randomToken}){
  const clearSession=()=>cookie(config.sessionCookie,'',0,config.secure);
  const clearFlow=()=>cookie(config.flowCookie,'',0,config.secure);
  const genericError=()=>json({error:'service_unavailable',message:'The cloud service is unavailable. Verify configuration and database setup.'},503);
  const unauthorized=()=>json({error:'unauthorized',message:'Sign in to access your dashboard.'},401);
  async function authenticate(req){
    const token=findCookie(req,config.sessionCookie);
    if(!token)return null;
    const user=await repository.findSession(hashToken(token));
    return user&&config.allowedEmails.has(user.email.toLowerCase())?user:null;
  }
  async function login(req){
    if(!sameOrigin(req,config))return json({error:'wrong_origin',message:'Open the configured dashboard URL.'},400);
    try{
      const state=makeToken(),browser=makeToken(),nonce=makeToken(),verifier=makeToken();
      await repository.createAttempt({stateHash:hashToken(state),browserHash:hashToken(browser),nonce,verifier,expiresAt:new Date(now()+FLOW_TTL*1000).toISOString()});
      const url=google.authorizationUrl({state,nonce,verifier});
      return redirect(url,[cookie(config.flowCookie,browser,FLOW_TTL,config.secure)]);
    }catch{return genericError();}
  }
  async function callback(req){
    if(!sameOrigin(req,config))return json({error:'wrong_origin',message:'Open the configured dashboard URL.'},400);
    const params=new URL(req.url).searchParams;
    if(params.has('error'))return failAuth(config,'cancelled');
    const state=params.get('state'),code=params.get('code'),browser=findCookie(req,config.flowCookie);
    if(params.getAll('state').length!==1||params.getAll('code').length!==1||!tokenPattern.test(state??'')||!code||code.length>4096||!browser)
      return failAuth(config,'invalid');
    try {
      const attempt=await repository.consumeAttempt(hashToken(state),hashToken(browser));
      if(!attempt)return failAuth(config,'invalid');
      let user;
      try{user=await google.exchange(code,attempt.verifier,attempt.nonce);}
      catch{return failAuth(config,'invalid');}
      if(!user||!config.allowedEmails.has(user.email.toLowerCase()))return failAuth(config,'not_allowed');
      const old=findCookie(req,config.sessionCookie);if(old)await repository.deleteSession(hashToken(old));
      const session=makeToken();
      await repository.createSession(user,hashToken(session),new Date(now()+SESSION_TTL*1000).toISOString());
      return redirect(config.origin+'/',[clearFlow(),cookie(config.sessionCookie,session,SESSION_TTL,config.secure)]);
    }catch{return failAuth(config,'unavailable');}
  }
  async function logout(req){
    if(!mutationOrigin(req,config))return json({error:'forbidden',message:'Origin check failed.'},403);
    try{
      const token=findCookie(req,config.sessionCookie);
      if(token)await repository.deleteSession(hashToken(token));
      const headers=new Headers({...BASE_HEADERS,'Content-Type':'application/json; charset=utf-8'});
      headers.append('Set-Cookie',clearSession());headers.append('Set-Cookie',clearFlow());
      return new Response(JSON.stringify({ok:true}),{status:200,headers});
    }catch{return genericError();}
  }
  async function dashboardGet(req){
    if(!sameOrigin(req,config))return json({error:'wrong_origin',message:'Open the configured dashboard URL.'},400);
    try{
      const user=await authenticate(req);if(!user)return unauthorized();
      const data=await repository.getDashboard(user);
      return json({account:{email:user.email,name:user.name},...data});
    }catch{return genericError();}
  }
  async function dashboardPut(req){
    if(!mutationOrigin(req,config))return json({error:'forbidden',message:'Origin check failed.'},403);
    try{
      const user=await authenticate(req);if(!user)return unauthorized();
      let payload;
      try{payload=await readPayload(req);}catch(e){return json({error:'invalid_request',message:e.message},e.status??400);}
      const rev=payload?.revision;
      if(!Number.isInteger(rev)||rev<0||rev>=2147483647)return json({error:'invalid_revision',message:'Invalid dashboard revision.'},400);
      let next;try{next=validateState(payload.state);}catch(e){return json({error:'invalid_state',message:e.message},400);}
      const saved=await repository.saveDashboard(user,next,rev);
      if(!saved)return json({error:'conflict',message:'Your dashboard changed on another device. Reload the cloud copy before editing again.'},409);
      return json({state:next,...saved});
    }catch{return genericError();}
  }
  return {login,callback,logout,dashboardGet,dashboardPut,authenticate};
}
export function configResponse(){return json({error:'not_configured',message:'Cloud authentication or storage is not configured. Complete the setup instructions.'},503);}
