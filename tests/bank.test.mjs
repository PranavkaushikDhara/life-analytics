import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {readPlaidConfig,encryptToken,decryptToken,createPlaidClient,BankError} from '../server/plaid.js';
import {createBankRepository} from '../server/bank-repository.js';
import {createBankService} from '../server/bank-service.js';
import {createBankHandlers} from '../server/bank-handlers.js';
import {normalizeTransaction,classify,validSplit} from '../server/bank-classify.js';
const config=readPlaidConfig({PLAID_CLIENT_ID:'test',PLAID_SECRET:'test-secret',PLAID_ENV:'production',PLAID_TOKEN_ENCRYPTION_KEY:'ab'.repeat(32),CRON_SECRET:'test-not-real-secret'});
const raw=(id,amount,p,d,extra={})=>({transaction_id:id,account_id:'checking',date:'2027-01-02',amount,iso_currency_code:'USD',name:'Test '+id,merchant_name:'Test '+id,pending:false,personal_finance_category:{primary:p,detailed:d,confidence_level:'HIGH'},...extra});
const account={account_id:'checking',name:'Test checking',mask:'1234',type:'depository',subtype:'checking'};
test('Plaid uses dedicated environment, never logs credentials, and authenticates encryption with owner context',async()=>{
  assert(!readPlaidConfig({PLAID_CLIENT_ID:'a',PLAID_SECRET:'b'}));
  assert(!readPlaidConfig({PLAID_CLIENT_ID:'a',PLAID_SECRET:'b',PLAID_ENV:'bad',PLAID_TOKEN_ENCRYPTION_KEY:'ab'.repeat(32)}));
  const a=encryptToken('access-prod-test',config.key,'owner:1'),b=encryptToken('access-prod-test',config.key,'owner:1');
  assert.notEqual(a,b);assert(!a.includes('access-prod-test'));assert.equal(decryptToken(a,config.key,'owner:1'),'access-prod-test');
  assert.throws(()=>decryptToken(a,config.key,'owner:2'));assert.throws(()=>decryptToken(a,Buffer.alloc(32),'owner:1'));
  const client=createPlaidClient(config,async(url,opts)=>{assert.equal(url,'https://production.plaid.com/link/token/create');assert.equal(opts.headers['PLAID-SECRET'],'test-secret');return Response.json({link_token:'test'});});
  assert.equal((await client('/link/token/create',{})).link_token,'test');
});
test('category, refund, pending, transfer and split classification',()=>{
  const tx=(...a)=>normalizeTransaction(raw(...a));
  assert.equal(classify(tx('wages',-3000,'INCOME','INCOME_WAGES')).category,'Salary');
  assert.equal(classify(tx('grocery',50,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES')).category,'Groceries');
  assert.equal(classify(tx('rent',1400,'RENT_AND_UTILITIES','RENT_AND_UTILITIES_RENT')).category,'Rent + Utilities');
  assert.equal(classify(tx('electricity',80,'RENT_AND_UTILITIES','RENT_AND_UTILITIES_GAS_AND_ELECTRICITY')).category,'Rent + Utilities');
  assert.equal(classify(tx('wifi',60,'RENT_AND_UTILITIES','RENT_AND_UTILITIES_INTERNET_AND_CABLE')).category,'Rent + Utilities');
  assert.equal(classify(tx('repay',200,'LOAN_PAYMENTS','LOAN_PAYMENTS_CREDIT_CARD_PAYMENT')).type,'exclude');
  assert.equal(classify(tx('refund',-25,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES')).type,'expense');
  assert.equal(classify(tx('pending',10,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES',{pending:true})).type,'exclude');
  assert.equal(classify(tx('transfer',-500,'TRANSFER_IN','TRANSFER_IN_ACCOUNT_TRANSFER')).type,'exclude');
  const t=tx('split',50,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES'),s={type:'expense',category:'Other',parts:[{category:'Groceries',amount:30},{category:'Luxury',amount:20}]};
  assert(validSplit(s,t));assert.equal(classify(t,s).category,'Split');assert(!validSplit(s,{...t,amount:51}));assert(classify({...t,amount:51},s).review);
});
test('embedded PostgreSQL: scoped connections, one-time flow, cursor pages/retry, edits/rules/splits, cron, reconnect and revocation',async()=>{
  const db=new PGlite();try{
    await db.exec(await readFile(new URL('../db/schema.sql',import.meta.url),'utf8'));
    // Migration idempotent and retains existing records.
    await db.exec("INSERT INTO la_users(google_sub,email,display_name) VALUES ('one','one@example.test','One'),('two','two@example.test','Two')");
    await db.exec(await readFile(new URL('../db/plaid.sql',import.meta.url),'utf8'));
    const sql=async(strings,...values)=>(await db.query(strings.reduce((s,v,i)=>s+v+(i<values.length?'$'+(i+1):''),''),values)).rows;
    const repo=createBankRepository(sql);let syncMode=0,mutated=false,removed=[],calls=[];
    const plaid=async(path,body)=>{
      calls.push(path);
      if(path==='/link/token/create'){assert.equal(body.redirect_uri,'https://test.example/');assert(!body.products||body.products[0]==='transactions');return {link_token:'test-link'};}
      if(path==='/item/public_token/exchange')return {access_token:'access-'+body.public_token,item_id:'item-'+body.public_token};
      if(path==='/accounts/get')return {item:{institution_id:body.access_token.includes('otherbank')?'ins2':'ins1'},accounts:[account]};
      if(path==='/institutions/get_by_id')return {institution:{name:'Test bank'}};
      if(path==='/item/remove'){removed.push(body.access_token);return {};}
      if(path==='/transactions/sync'){
        const c=body.cursor||'';
        const page=(added,modified,removed,next_cursor,has_more=false)=>({added,modified,removed,next_cursor,has_more,accounts:[account]});
        if(!c)return page([raw('grocery',50,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES'),raw('pending',20,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES',{pending:true})],[],[],'first',true);
        if(c==='first'){if(!mutated){mutated=true;throw new BankError('TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION','retry',502);}return page([raw('salary',-3000,'INCOME','INCOME_WAGES'),raw('transfer',100,'TRANSFER_OUT','TRANSFER_OUT_ACCOUNT_TRANSFER')],[],[],'second');}
        if(c==='second'&&syncMode===1)return page([raw('posted',20,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES',{pending_transaction_id:'pending'}),raw('same',15,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES',{merchant_name:'Test grocery'})],[raw('grocery',50,'FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES')],[{transaction_id:'pending'}],'third');
        return page([],[],[],c);
      }
      throw Error(path);
    };
    const service=createBankService({config,origin:'https://test.example',repo,plaid,allowedEmails:new Set(['one@example.test','two@example.test'])});
    const first=await service.start('one');await assert.rejects(()=>service.exchange('two',{flow:first.flow,publicToken:'one'}),/expired/);
    const res=await service.exchange('one',{flow:first.flow,publicToken:'one'});assert.equal(res.connections.length,1);assert.equal(res.transactions.length,4);assert.equal(res.transactions.find(t=>t.id==='salary').category,'Salary');
    const item=res.connections[0];assert(!JSON.stringify(res).includes('access-one'));assert(!JSON.stringify(res).includes('encrypted_token'));
    const stored=(await repo.list('one','production'))[0];assert.equal(stored.cursor,'second');assert(!stored.encrypted_token.includes('access-one'));
    await assert.rejects(()=>service.exchange('one',{flow:first.flow,publicToken:'one'}),/expired/);
    assert.equal((await service.read('two')).transactions.length,0);await assert.rejects(()=>service.disconnect('two',item.id),/not found/i);
    const duplicate=await service.start('one');await assert.rejects(()=>service.exchange('one',{flow:duplicate.flow,publicToken:'duplicate'}),/already connected/);assert(removed.includes('access-duplicate'));assert(!removed.includes('access-one'));
    let edited=await service.edit('one',{itemId:item.id,transactionId:'grocery',revision:item.revision,classification:{type:'expense',category:'Luxury'},remember:true});
    assert.equal(edited.transactions.find(t=>t.id==='grocery').category,'Luxury');
    await assert.rejects(()=>service.edit('one',{itemId:item.id,transactionId:'grocery',revision:item.revision,classification:{type:'expense',category:'Rent + Utilities'}}),/changed/);
    syncMode=1;edited=await service.sync('one');assert(!edited.transactions.some(t=>t.id==='pending'));assert(edited.transactions.some(t=>t.id==='posted'));assert.equal(edited.transactions.find(t=>t.id==='same').category,'Luxury');
    const split={type:'expense',category:'Other',parts:[{category:'Groceries',amount:30},{category:'Household',amount:10,note:'Lamp'},{category:'Other',amount:10}]};
    edited=await service.edit('one',{itemId:item.id,transactionId:'grocery',revision:edited.connections[0].revision,classification:split});
    assert.deepEqual(edited.transactions.find(t=>t.id==='grocery').parts,split.parts);
    assert.deepEqual((await service.read('one')).transactions.find(t=>t.id==='grocery').parts,split.parts);
    edited=await service.edit('one',{itemId:item.id,transactionId:'grocery',revision:edited.connections[0].revision,classification:{type:'expense',category:'Self care'},remember:true});
    assert.equal((await service.read('one')).transactions.find(t=>t.id==='same').category,'Self care');
    const categorySplit={type:'expense',category:'Other',parts:[{category:'Self care',amount:30},{category:'Subscriptions',amount:20}]};
    edited=await service.edit('one',{itemId:item.id,transactionId:'grocery',revision:edited.connections[0].revision,classification:categorySplit});
    assert.deepEqual((await service.read('one')).transactions.find(t=>t.id==='grocery').parts,categorySplit.parts);
    edited=await service.edit('one',{itemId:item.id,transactionId:'grocery',revision:edited.connections[0].revision,classification:{type:'expense',category:'Shopping'},remember:true});
    assert.equal((await service.read('one')).transactions.find(t=>t.id==='same').category,'Shopping');
    const shoppingSplit={type:'expense',category:'Other',parts:[{category:'Shopping',amount:30},{category:'Household',amount:20}]};
    edited=await service.edit('one',{itemId:item.id,transactionId:'grocery',revision:edited.connections[0].revision,classification:shoppingSplit});
    assert.deepEqual((await service.read('one')).transactions.find(t=>t.id==='grocery').parts,shoppingSplit.parts);
    // Stored bank overrides / remembered rules from the old version must not disappear.
    const prior=await repo.item('one','production',item.id);
    await repo.override(prior,{grocery:{type:'expense',category:'Other',parts:[{category:'Rent',amount:30},{category:'Home & household',amount:20,note:'Lamp'}]}});
    await repo.rule('one','production','test grocery','out',{type:'expense',category:'Electricity'});
    const migrated=await service.read('one');
    assert.deepEqual(migrated.transactions.find(t=>t.id==='grocery').parts,[{category:'Rent + Utilities',amount:30},{category:'Household',amount:20,note:'Lamp'}]);
    assert.equal(migrated.transactions.find(t=>t.id==='grocery').source,'manual');
    assert.equal(migrated.transactions.find(t=>t.id==='same').category,'Rent + Utilities');
    assert.equal(migrated.transactions.find(t=>t.id==='same').source,'rule');
    const credits=await service.start('one',item.id);await service.repair('one',{flow:credits.flow});await assert.rejects(()=>service.cron('Bearer invalid'),/Unauthorized/);
    assert.equal((await service.cron('Bearer '+config.cronSecret)).success,1);
    const handlers=createBankHandlers({service,origin:'https://test.example',auth:async r=>r.headers.get('cookie')==='session=one'?{sub:'one'}:null});
    assert.equal((await handlers.bankGet(new Request('https://test.example/api/bank'))).status,401);
    assert.equal((await handlers.bankPost(new Request('https://test.example/api/bank',{method:'POST',headers:{cookie:'session=one',origin:'https://evil.example','content-type':'application/json'},body:'{}'}))).status,403);
    assert.equal((await handlers.bankGet(new Request('https://test.example/api/bank',{headers:{cookie:'session=one'}}))).status,200);
    assert.equal((await service.disconnect('one',item.id)).transactions.length,0);assert(removed.includes('access-one'));
    assert.equal((await service.read('two')).connections.length,0);
  }finally{await db.close();}
});

test('new bank categories preserve income, healthcare, refunds, and manual precedence',()=>{
 const tx=(id,amount,p,d,merchant)=>normalizeTransaction(raw(id,amount,p,d,{name:merchant,merchant_name:merchant}));
 const grooming=tx('haircut',35,'PERSONAL_CARE','PERSONAL_CARE_HAIR_AND_BEAUTY','QA Barber');
 assert.equal(classify(grooming).category,'Self care');
 assert.equal(classify(tx('medical',15,'MEDICAL','MEDICAL_DENTAL_CARE','QA Dentist')).category,'Health');
 for(const m of ['Netflix','SPOTIFY USA','OpenAI ChatGPT','Disney+','iCloud','YouTube Premium','Microsoft 365','QA Subscription']){
   const t=tx('sub',15,'ENTERTAINMENT','ENTERTAINMENT_TV_AND_MOVIES',m);
   const c=classify(t);assert.equal(c.category,'Subscriptions',m);assert(c.review,m);
   assert.equal(classify({...t,amount:-15}).type,'expense',m);
   assert.equal(classify({...t,amount:-15}).category,'Subscriptions',m);
 }
 assert.equal(classify(tx('other',15,'GENERAL_MERCHANDISE','GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE','APPLE.COM/BILL')).category,'Shopping');
 assert.equal(classify(tx('income',-25,'INCOME','INCOME_WAGES','Netflix')).category,'Salary');
 assert.equal(classify(tx('transfer',-25,'TRANSFER_IN','TRANSFER_IN_ACCOUNT_TRANSFER','Netflix')).type,'exclude');
 assert.equal(classify(tx('wifi',80,'RENT_AND_UTILITIES','RENT_AND_UTILITIES_INTERNET_AND_CABLE','QA Subscription')).category,'Rent + Utilities');
 assert.equal(classify(grooming,{type:'expense',category:'Health'}).category,'Health');
 assert.equal(classify(grooming,null,{type:'expense',category:'Subscriptions'}).category,'Subscriptions');
 const split={type:'expense',category:'Other',parts:[{category:'Self care',amount:20},{category:'Subscriptions',amount:15}]};
 assert(validSplit(split,grooming));assert.deepEqual(classify(grooming,split).parts,split.parts);
});

test('shopping is suggested for general retail without overriding specific categories or personal choices',()=>{
 const tx=(id,p,d,merchant,amount=25)=>normalizeTransaction(raw(id,amount,p,d,{name:merchant,merchant_name:merchant}));
 const retail=tx('shirt','GENERAL_MERCHANDISE','GENERAL_MERCHANDISE_CLOTHING_AND_ACCESSORIES','QA Clothing Store');
 assert.equal(classify(retail).category,'Shopping');assert(classify(retail).review);
 assert.equal(classify({...retail,amount:-25}).category,'Shopping');
 assert.equal(classify({...retail,amount:-25}).type,'expense');
 assert.equal(classify(retail,{type:'expense',category:'Luxury'}).category,'Luxury');
 assert.equal(classify(retail,null,{type:'expense',category:'Self care'}).category,'Self care');
 assert.equal(classify(tx('lamp','GENERAL_MERCHANDISE','GENERAL_MERCHANDISE_HOME_GOODS','QA Home Shop')).category,'Household');
 assert.equal(classify(tx('food','FOOD_AND_DRINK','FOOD_AND_DRINK_GROCERIES','QA Grocery')).category,'Groceries');
 assert.equal(classify(tx('subscription','GENERAL_MERCHANDISE','GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE','Netflix')).category,'Subscriptions');
 assert.equal(classify(tx('movie','ENTERTAINMENT','ENTERTAINMENT_TV_AND_MOVIES','QA Cinema')).category,'Luxury');
 assert(validSplit({type:'expense',category:'Other',parts:[{category:'Shopping',amount:15},{category:'Luxury',amount:10}]},retail));
});

test('rent and utility expenses grouped; household expenses independent; legacy choices remain authoritative',()=>{
 const tx=(p,d,m,amount=25)=>normalizeTransaction(raw('test',amount,p,d,{name:m,merchant_name:m}));
 for(const d of ['RENT','GAS_AND_ELECTRICITY','INTERNET_AND_CABLE','TELEPHONE','WATER','OTHER_UTILITIES']){
  const t=tx('RENT_AND_UTILITIES','RENT_AND_UTILITIES_'+d,'QA '+d);
  assert.equal(classify(t).category,'Rent + Utilities');assert.equal(classify({...t,amount:-25}).type,'expense');
 }
 for(const [p,d] of [['HOME_IMPROVEMENT','HOME_IMPROVEMENT_HARDWARE'],['GENERAL_MERCHANDISE','GENERAL_MERCHANDISE_HOME_GOODS']]){
  assert.equal(classify(tx(p,d,'QA Home')).category,'Household');
 }
 const t=tx('GENERAL_MERCHANDISE','GENERAL_MERCHANDISE_CLOTHING_AND_ACCESSORIES','QA Shop');
 assert.equal(classify(t,{type:'expense',category:'Home & household'}).category,'Household');
 assert.equal(classify(t,null,{type:'expense',category:'Wi-Fi'}).category,'Rent + Utilities');
 assert.equal(classify(t,{type:'expense',category:'Shopping'}).category,'Shopping');
 assert.equal(classify(tx('INCOME','INCOME_WAGES','Verizon',-25)).category,'Salary');
});
