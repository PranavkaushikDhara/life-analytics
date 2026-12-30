import {BankError} from './plaid.js';
import {BASE_HEADERS} from './handlers.js';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...BASE_HEADERS,'Content-Type':'application/json; charset=utf-8'}});
export function createBankHandlers({service,auth,origin}){
  const error=e=>e instanceof BankError?json({error:e.code,message:e.message},e.status):json({error:'BANK_SERVICE_ERROR',message:'Bank service is unavailable. Check the database migration and Plaid configuration.'},503);
  async function check(req,write=false){
    if(new URL(req.url).origin!==origin||(write&&req.headers.get('origin')!==origin))throw new BankError('FORBIDDEN','Origin check failed.',403);
    const user=await auth(req);if(!user)throw new BankError('UNAUTHORIZED','Sign in to access your bank connections.',401);return user;
  }
  async function get(req){try{const user=await check(req);return json(service?await service.read(user.sub):{configured:false,connections:[],transactions:[]});}catch(e){return error(e);}}
  async function post(req){
    try{
      const user=await check(req,true);
      if(!service)throw new BankError('BANK_NOT_CONFIGURED','Plaid is not configured. Add the Plaid environment variables.',503);
      if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')throw new BankError('INVALID_REQUEST','Use JSON.',415);
      const reader=req.body?.getReader();if(!reader)throw new BankError('INVALID_REQUEST','Missing request body.');
      const chunks=[];let n=0;while(true){const r=await reader.read();if(r.done)break;n+=r.value.byteLength;if(n>16384){await reader.cancel();throw new BankError('INVALID_REQUEST','Request too large.',413);}chunks.push(Buffer.from(r.value));}
      let b;try{b=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new BankError('INVALID_REQUEST','Invalid JSON.');}
      switch(b?.action){
        case 'link':return json(await service.start(user.sub,b.itemId));
        case 'exchange':return json(await service.exchange(user.sub,b));
        case 'reconnect':return json(await service.repair(user.sub,b));
        case 'sync':return json(await service.sync(user.sub,b.itemId));
        case 'edit':return json(await service.edit(user.sub,b));
        case 'disconnect':return json(await service.disconnect(user.sub,b.itemId));
        default:throw new BankError('INVALID_REQUEST','Unknown banking action.');
      }
    }catch(e){return error(e);}
  }
  async function cron(req){try{if(!service)throw new BankError('BANK_NOT_CONFIGURED','Bank sync is not configured.',503);return json(await service.cron(req.headers.get('authorization')));}catch(e){return error(e);}}
  return {bankGet:get,bankPost:post,bankCron:cron};
}
