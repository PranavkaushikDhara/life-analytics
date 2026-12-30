import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {BankError,encryptToken,decryptToken,hash} from './plaid.js';
import {cleanParts,expenseCategory} from '../src/core.js';
import {normalizeAccount,normalizeTransaction,merchantKey,direction,classify,validClassification,validSplit} from './bank-classify.js';
const fail=(code,message,status=400)=>{throw new BankError(code,message,status)};
const short=(v,max=200)=>typeof v==='string'&&v.length>0&&v.length<=max;
const aad=(item)=>item.environment+':'+item.google_sub+':'+item.id;
const dict=value=>Object.assign(Object.create(null),value||{});
const envKey=c=>c.environment;
const publicError=e=>e instanceof BankError?e.code:'BANK_SERVICE_ERROR';
export function createBankService({config,origin,repo,plaid,allowedEmails}){
  const env=envKey(config);
  const token=item=>decryptToken(item.encrypted_token,config.key,aad(item));
  async function own(sub,id){
    if(!short(id))fail('INVALID_ITEM','Choose a connected institution.');
    const item=await repo.item(sub,env,id);if(!item)fail('NOT_FOUND','Connection not found.',404);
    return item;
  }
  async function read(sub){
    const [items,rows]=await Promise.all([repo.list(sub,env),repo.rules(sub,env)]);
    const rules=new Map(rows.map(r=>[r.merchant_key+'\0'+r.direction,r.classification]));
    const connections=[],transactions=[];
    for(const item of items){
      connections.push({id:item.id,name:item.institution_name,accounts:item.accounts,lastSyncAt:item.last_sync_at,error:item.sync_error,revision:item.revision});
      for(const t of Object.values(item.transactions)){
        const c=classify(t,item.overrides[t.id],rules.get(merchantKey(t)+'\0'+direction(t)));
        transactions.push({...c,itemId:item.id,institution:item.institution_name,account:item.accounts.find(a=>a.id===t.accountId)?.name||'Account'});
      }
    }
    transactions.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
    const result={configured:true,environment:env,connections,transactions,automaticSync:Boolean(config.cronSecret)};
    if(Buffer.byteLength(JSON.stringify(result))>3_500_000)fail('BANK_DATA_LIMIT','Bank history is too large to display in one response. Export and contact support before syncing further.',413);
    return result;
  }
  async function start(sub,reconnectId){
    const items=await repo.list(sub,env);
    if(!reconnectId&&items.length>=10)fail('CONNECTION_LIMIT','This personal dashboard supports up to 10 bank connections.');
    const item=reconnectId?await own(sub,reconnectId):null;
    const body={user:{client_user_id:hash(sub)},client_name:'Life Analytics',country_codes:['US'],language:'en'};
    if(origin.startsWith('https://'))body.redirect_uri=origin+'/';
    if(item)body.access_token=token(item);
    else {body.products=['transactions'];body.transactions={days_requested:180};}
    const data=await plaid('/link/token/create',body);
    if(!short(data.link_token,1000))fail('LINK_FAILED','Plaid did not return a Link token.',502);
    const flow=randomBytes(32).toString('base64url');
    await repo.flow(sub,env,hash(flow),item?.id||null);
    return {linkToken:data.link_token,flow,mode:item?'reconnect':'connect'};
  }
  async function consume(sub,flow){
    if(!short(flow,100))fail('INVALID_FLOW','Start a new bank connection.');
    const f=await repo.consumeFlow(sub,env,hash(flow));if(!f)fail('INVALID_FLOW','Bank connection expired or already completed. Start again.');return f;
  }
  async function exchange(sub,body){
    if(!short(body.publicToken,1000))fail('INVALID_TOKEN','Start a new bank connection.');
    const f=await consume(sub,body.flow);if(f.reconnect_item)fail('INVALID_FLOW','Use the reconnect flow.');
    const data=await plaid('/item/public_token/exchange',{public_token:body.publicToken});
    if(!short(data.access_token,2000)||!short(data.item_id))fail('EXCHANGE_FAILED','Plaid did not return a valid Item.',502);
    const access=data.access_token;
    let stored=false;
    try{
      const a=await plaid('/accounts/get',{access_token:access});
      const inst=a.item?.institution_id;
      if(!short(inst))fail('UNKNOWN_INSTITUTION','Unable to identify this institution.',502);
      const existing=await repo.list(sub,env);
      if(existing.some(x=>x.institution_id===inst))fail('DUPLICATE_INSTITUTION','This institution is already connected. Use Reconnect to update it.',409);
      if(existing.length>=10)fail('CONNECTION_LIMIT','Connection limit reached.',409);
      const lookup=await plaid('/institutions/get_by_id',{institution_id:inst,country_codes:['US']});
      const name=String(lookup.institution?.name||'Connected institution').slice(0,150),id=randomUUID();
      const item={id,sub,env,plaidId:data.item_id,institutionId:inst,name,encrypted:encryptToken(access,config.key,env+':'+sub+':'+id),accounts:(a.accounts||[]).map(normalizeAccount)};
      stored=await repo.add(item);
      if(!stored)fail('DUPLICATE_INSTITUTION','This institution is already connected.',409);
      // Connection is retained even if initial history isn't ready; the next sync retries.
      try{await syncItem(await own(sub,id));}catch{}
      return read(sub);
    }catch(e){
      if(!stored){
        // Never revoke an Item that is already stored, including in another authenticated workspace.
        try{if(!await repo.hasPlaidItem(env,data.item_id))await plaid('/item/remove',{access_token:access});}catch{fail('LINK_CLEANUP_FAILED','Connection was not saved and provider cleanup could not be confirmed. Check Plaid Dashboard before retrying.',502);}
      }
      throw e;
    }
  }
  async function syncItem(item){
    try{
      const access=token(item),base=item.cursor||null;
      let finished=false,next=base,accounts=item.accounts,tx;
      for(let attempt=0;attempt<3&&!finished;attempt++){
        tx=dict(item.transactions);next=base;
        try{
          for(let page=0;page<50;page++){
            const body={access_token:access,count:500};if(next)body.cursor=next;
            const data=await plaid('/transactions/sync',body);
            if(!Array.isArray(data.added)||!Array.isArray(data.modified)||!Array.isArray(data.removed)||typeof data.next_cursor!=='string'||typeof data.has_more!=='boolean')throw Error('Unexpected sync payload');
            for(const raw of [...data.added,...data.modified]){
              const t=normalizeTransaction(raw);
              if(!t.pending&&t.pendingId)delete tx[t.pendingId];
              tx[t.id]=t;
            }
            for(const r of data.removed)if(short(r.transaction_id))delete tx[r.transaction_id];
            if(Array.isArray(data.accounts)&&data.accounts.length){
              const merged=new Map(accounts.map(a=>[a.id,a]));for(const a of data.accounts.map(normalizeAccount))merged.set(a.id,a);accounts=[...merged.values()];
            }
            next=data.next_cursor;
            if(Object.keys(tx).length>12000)fail('BANK_DATA_LIMIT','This connection exceeded the personal app record limit. No records were lost.',413);
            if(!data.has_more){finished=true;break;}
          }
          if(!finished)fail('PAGE_LIMIT','Too many transaction pages. No partial sync was committed.',502);
        }catch(e){if(e.code==='TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION'&&attempt<2)continue;throw e;}
      }
      if(!finished)fail('SYNC_FAILED','Synchronization could not finish.',502);
      if(!await repo.sync(item,accounts,tx,next))fail('SYNC_CONFLICT','Another sync or category edit happened. Refresh and retry.',409);
      return {id:item.id,ok:true};
    }catch(e){
      if(e.code!=='SYNC_CONFLICT')await repo.error(item,publicError(e));
      throw e;
    }
  }
  async function sync(sub,id){
    const items=id?[await own(sub,id)]:await repo.list(sub,env);
    const results=[];
    // Individual sync is isolated so a broken bank doesn't block a healthy one.
    for(let i=0;i<items.length;i+=3){results.push(...await Promise.all(items.slice(i,i+3).map(async item=>{try{return await syncItem(item);}catch(e){return {id:item.id,ok:false,error:publicError(e)};}})));}
    return {...await read(sub),results};
  }
  async function repair(sub,body){
    const f=await consume(sub,body.flow);if(!f.reconnect_item)fail('INVALID_FLOW','Not a reconnect flow.');
    return sync(sub,f.reconnect_item);
  }
  async function edit(sub,body){
    const item=await own(sub,body.itemId);
    if(!short(body.transactionId)||!Object.hasOwn(item.transactions,body.transactionId))fail('NOT_FOUND','Transaction not found.',404);
    if(body.revision!==item.revision)fail('SYNC_CONFLICT','Bank data changed. Reload and retry.',409);
    const t=item.transactions[body.transactionId];
    if(t.pending)fail('PENDING','Wait until the transaction posts before changing its category.');
    const overrides=dict(item.overrides);
    if(body.reset===true){delete overrides[t.id];}
    else{
      const c=body.classification;
      if(c?.parts&&!validSplit(c,t))fail('INVALID_SPLIT','Split amounts must be positive and add up exactly to the posted debit.');
      if(!validClassification(c))fail('INVALID_CATEGORY','Choose a valid category.');
      // An amount received may be a refund or income; a debit cannot be income.
      if(c.type==='income'&&t.amount>0)fail('INVALID_CATEGORY','A debit cannot be income. Use expense or exclude.');
      overrides[t.id]=c.parts?{type:'expense',category:expenseCategory(c.category),parts:cleanParts(c.parts)}:{type:c.type,category:c.type==='exclude'?'':c.type==='expense'?expenseCategory(c.category):c.category};
    }
    if(!await repo.override(item,overrides))fail('SYNC_CONFLICT','Bank data changed; reload and retry.',409);
    if(body.remember===true&&body.reset!==true&&!overrides[t.id]?.parts&&merchantKey(t))await repo.rule(sub,env,merchantKey(t),direction(t),overrides[t.id]);
    return read(sub);
  }
  async function disconnect(sub,id){
    const item=await own(sub,id);
    try{await plaid('/item/remove',{access_token:token(item)});}catch(e){if(e.code!=='ITEM_NOT_FOUND')throw e;}
    await repo.remove(sub,env,id);
    return read(sub);
  }
  async function cron(auth){
    const expected='Bearer '+config.cronSecret;
    if(!config.cronSecret||typeof auth!=='string'||Buffer.byteLength(auth)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(auth),Buffer.from(expected)))fail('UNAUTHORIZED','Unauthorized.',401);
    const items=await repo.all(env);let success=0,failed=0;
    // The allowlist is rechecked even for scheduled background work.
    for(let i=0;i<items.length;i+=3)await Promise.all(items.slice(i,i+3).map(async item=>{
      if(!allowedEmails.has(String(item.email||'').toLowerCase()))return;
      try{await syncItem(item);success++;}catch{failed++;}
    }));
    return {success,failed};
  }
  return {read,start,exchange,sync,repair,edit,disconnect,cron};
}
