import * as C from './core.js';
import { esc,icon,metricColor,progress,ring,empty,panel,textMetric,trendChart,barChart,donut } from './ui.js';
const app=document.querySelector('#app'),dialog=document.querySelector('#dialog'),toast=document.querySelector('#toast');
const themes={minimal:'Minimal',midnight:'Premium dark',bento:'Bento grid',glass:'Glassmorphism',analyst:'Professional',calendar:'Calendar-centric'};
const nav=[['dashboard','dashboard','Overview'],['health','health','Health & fitness'],['finance','finance','Finances'],['calendar','calendar','Calendar'],['goals','goals','Goals & targets'],['reports','reports','Reports'],['settings','settings','Settings']];
const pageNames=Object.fromEntries(nav.map(([k,,n])=>[k,n]));
let state=null, account=null, revision=null, updatedAt=null, storageWarning='', syncBusy=false, conflict=false, pendingDraft=null;
let page='dashboard', selected=C.dateKey(), period='7D', chartMetric='steps', mobileNav=false, modalFocus=null, modalViewport=null, toastTimer;
const bankEmpty=()=>({configured:false,connections:[],transactions:[]});
let bank=bankEmpty(),bankWarning='',bankBusy=false,bankFilter='all',bankPage=0,linkHandler=null;
const LINK_STORAGE='la-plaid-link-v3';
function clearBank(){bank=bankEmpty();bankWarning='';bankBusy=false;bankPage=0;bankFilter='all';try{linkHandler?.destroy();linkHandler=null;sessionStorage.removeItem(LINK_STORAGE);}catch{}}
function financialState(){
  if(!state||state.demo||bank.environment==='sandbox')return state;
  const transactions=bank.transactions.filter(t=>!t.pending&&t.type!=='exclude'&&t.currency===state.profile.currency).flatMap(t=>{
    const base={...t,id:'bank:'+t.itemId+':'+t.id,bankId:t.id,bankItem:t.itemId,note:t.merchant||t.name};
    return [{...base,amount:t.type==='expense'?t.amount:Math.abs(t.amount)}];
  });
  return {...state,transactions:[...state.transactions,...transactions]};
}
async function bankRequest(action,fields={}){
  const opts={credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
  if(action){opts.method='POST';opts.headers['Content-Type']='application/json';opts.body=JSON.stringify({action,...fields});}
  const r=await fetch('/api/bank',opts);let data;try{data=await r.json();}catch{throw Error('Bank API did not return a valid response.');}
  if(!r.ok)throw Error(data.message||'Bank request failed. Try again.');
  return data;
}
async function refreshBanks(){
  try{bank=await bankRequest();bankWarning='';}
  catch(e){bankWarning=e.message||'Bank data unavailable.';}
}
async function bankAction(name,fields={},message='Bank records updated.'){
  if(bankBusy)return false;
  bankBusy=true;if(name!=='edit')render();
  try{
    const next=await bankRequest(name,fields);
    bank=next;bankWarning='';if(name!=='edit')bankPage=0;
    const failures=next.results?.filter(x=>!x.ok)||[];
    if(failures.length)bankWarning='Some connections could not sync. Check the connection status and reconnect if necessary.';
    notify(failures.length?'Some bank connections need attention.':message,Boolean(failures.length));return true;
  }catch(e){bankWarning=e.message;notify(e.message,true);if(dialog.open)dialog.querySelector('#form-error').textContent=e.message;return false;}
  finally{bankBusy=false;render();}
}
let plaidScript;
function getPlaid(){
  if(window.Plaid)return Promise.resolve(window.Plaid);
  if(!plaidScript)plaidScript=new Promise((resolve,reject)=>{
    const s=document.createElement('script');s.src='https://cdn.plaid.com/link/v2/stable/link-initialize.js';s.async=true;
    s.onload=()=>window.Plaid?resolve(window.Plaid):reject(Error('Plaid Link could not initialize.'));
    s.onerror=()=>reject(Error('Plaid Link could not load. Check your connection or content blocker.'));
    document.head.append(s);
  }).catch(e=>{plaidScript=null;throw e;});
  return plaidScript;
}
function savedLink(){try{return JSON.parse(sessionStorage.getItem(LINK_STORAGE)||'null');}catch{return null;}}
function removeLink(){try{sessionStorage.removeItem(LINK_STORAGE);}catch{}}
async function openBankLink(itemId='',resume=null){
  if(bankBusy||!bank.configured)return;
  bankBusy=true;render();
  try{
    const flow=resume||await bankRequest('link',itemId?{itemId}:{});
    // Link token is short-lived. Neither access tokens nor API secrets ever reach the browser.
    if(!resume)try{sessionStorage.setItem(LINK_STORAGE,JSON.stringify({...flow,email:account.email}));}catch{}
    const Plaid=await getPlaid();
    const options={token:flow.linkToken,onSuccess:async(publicToken)=>{
      removeLink();if(new URLSearchParams(window.location.search).has('oauth_state_id'))window.history.replaceState(null,'','/');bankBusy=false;linkHandler?.destroy();linkHandler=null;
      await bankAction(flow.mode==='reconnect'?'reconnect':'exchange',{flow:flow.flow,...(flow.mode==='reconnect'?{}:{publicToken})},flow.mode==='reconnect'?'Bank reconnected.':'Bank connected. Transactions may take time to arrive.');
    },onExit:()=>{removeLink();if(new URLSearchParams(window.location.search).has('oauth_state_id'))window.history.replaceState(null,'','/');bankBusy=false;linkHandler?.destroy();linkHandler=null;render();}};
    if(resume)options.receivedRedirectUri=window.location.href;
    linkHandler=Plaid.create(options);linkHandler.open();
  }catch(e){removeLink();if(new URLSearchParams(window.location.search).has('oauth_state_id'))window.history.replaceState(null,'','/');bankBusy=false;bankWarning=e.message;notify(e.message,true);render();}
}
function bankResume(){
  const query=new URLSearchParams(window.location.search);
  if(!query.has('oauth_state_id'))return;
  if(!enabled('finance')){removeLink();window.history.replaceState(null,'','/');return;}
  const flow=savedLink();page='finance';render();
  if(flow&&flow.email===account.email&&bank.configured){
    // Give Plaid the complete original return URL before cleaning the browser address.
    openBankLink('',flow);
  }else{removeLink();window.history.replaceState(null,'','/');bankWarning='Bank authorization expired. Start the connection again.';render();}
}
function bankAmount(t){
  let formatted;try{formatted=C.money(Math.abs(t.amount),t.currency);}catch{formatted=String(Math.abs(t.amount))+' '+t.currency;}
  return (t.amount>0?'−':'+')+formatted;
}
function bankPanel(){
  const connections=bank.connections||[],transactions=bank.transactions||[];
  const disabled=bankBusy?'disabled':'';
  const intro=bankWarning?'<p class="bank-alert" role="alert">'+esc(bankWarning)+'</p>':'';
  if(!bank.configured)return panel('Bank connections',intro+'<p class="muted">Link your checking accounts and credit cards to import and categorize transactions automatically. Configure Plaid on the server to enable this feature.</p>'+button('Refresh connection status','bank-reload','reset','secondary'),{icon:'finance',className:'full-panel bank-panel'});
  const cards=connections.map(c=>'<div class="bank-connection"><div class="bank-connection-head"><div><strong>'+esc(c.name)+'</strong><small>'+esc(c.lastSyncAt?'Last checked '+new Date(c.lastSyncAt).toLocaleString():'Waiting for first sync')+'</small></div><span class="bank-status '+(c.error?'attention':'')+'">'+(c.error?'Needs attention':'Connected')+'</span></div><div class="bank-account-list">'+c.accounts.map(a=>'<div>'+icon('finance',16)+'<span>'+esc(a.name)+(a.mask?' · •••• '+esc(a.mask):'')+'</span><small>'+esc(a.subtype||a.type)+'</small></div>').join('')+'</div>'+(c.error?'<p class="bank-alert">'+esc(c.error)+'</p>':'')+'<div class="button-group">'+button('Sync','bank-sync','reset','secondary','data-id="'+esc(c.id)+'" '+disabled)+button('Reconnect','bank-reconnect','','secondary','data-id="'+esc(c.id)+'" '+disabled)+button('Disconnect','bank-disconnect','','danger-btn','data-id="'+esc(c.id)+'" '+disabled)+'</div></div>').join('');
  const nonCurrency=transactions.filter(t=>t.currency!==state.profile.currency).length;
  const possibleDuplicates=bank.environment==='production'&&!state.demo?state.transactions.filter(m=>transactions.some(t=>!t.pending&&t.type===m.type&&t.currency===state.profile.currency&&t.date===m.date&&Math.abs(t.amount)===m.amount&&(t.category===m.category||t.parts||m.parts))).length:0;
  const body=intro+(possibleDuplicates?'<p class="bank-alert">'+possibleDuplicates+' manual entries may duplicate bank records (same date and amount, with matching category or a split). Review them before relying on totals.</p>':'')+'<p class="muted">'+(bank.environment==='sandbox'?'Sandbox mode · sample bank data only; excluded from real dashboard totals. ':'Production · read-only transaction access. ')+(bank.automaticSync?'Scheduled daily sync enabled.':'Use Sync to fetch newly available data.')+' Bank posting delays apply.</p>'+(state.demo?'<p class="bank-alert">Demo mode does not include bank records in totals. Start tracking to see actual imported records.</p>':'')+(nonCurrency?'<p class="bank-alert">'+nonCurrency+' transactions use a different currency and are excluded from totals. No conversion is performed.</p>':'')+'<div class="bank-connections">'+(cards||'<p class="muted">No institutions connected yet.</p>')+'</div><div class="button-group">'+button(bankBusy?'Working…':'Connect bank','bank-link','plus','primary',disabled)+button('Sync all','bank-sync','reset','secondary',disabled+(connections.length?'':' disabled'))+button('Reload','bank-reload','reset','secondary',disabled)+'</div>';
  return panel('Bank connections',body,{icon:'finance',className:'full-panel bank-panel'});
}
function bankRowActions(t){
  const attrs='data-id="'+esc(t.id)+'" data-item="'+esc(t.itemId)+'"';
  return '<div class="split-row-actions">'+button('Categorize','bank-edit','edit','secondary',attrs)+(t.amount>0&&t.type!=='income'?button(t.parts?'Edit split':'Split','bank-split','','secondary',attrs):'')+'</div>';
}
function bankTransactionsPanel(){
  if(!bank.configured||!bank.connections.length)return '';
  const tx=bank.transactions,review=tx.filter(t=>t.review&&!t.pending).length;
  const filtered=tx.filter(t=>bankFilter==='all'||bankFilter==='review'&&t.review&&!t.pending||bankFilter==='excluded'&&t.type==='exclude'&&!t.pending||bankFilter==='pending'&&t.pending);
  const pages=Math.max(1,Math.ceil(filtered.length/40));bankPage=Math.min(bankPage,pages-1);
  const rows=filtered.slice(bankPage*40,(bankPage+1)*40).map(t=>'<tr data-finance-row="'+esc(JSON.stringify([t.itemId,t.id]))+'"><td>'+esc(t.date)+'</td><td><strong>'+esc(t.merchant||t.name)+'</strong><small class="bank-source">'+esc(t.institution+' · '+t.account)+'</small></td><td>'+esc(t.pending?'Pending':t.category)+splitSummary(t.parts,t.currency)+(t.review?' <span class="bank-status attention">Review</span>':'')+'</td><td class="'+(t.amount<0?'positive':'negative')+'"><strong>'+esc(bankAmount(t))+'</strong></td><td>'+ (t.pending?'—':bankRowActions(t))+'</td></tr>');
  const filters='<div class="bank-filter">'+[['all','All'],['review','Review ('+review+')'],['excluded','Excluded'],['pending','Pending']].map(([k,v])=>button(v,'bank-filter','',k===bankFilter?'primary':'secondary','data-filter="'+k+'"')).join('')+'</div>';
  return panel('Imported bank transactions', '<p class="muted">All imported history. Pending and excluded transfers are not included in totals. Refunds reduce expenses. Review categories and remove matching manual entries to avoid duplicates.</p>'+filters+(rows.length?'<div class="bank-record-table">'+tableWrap(['Date','Merchant / account','Category','Amount','Actions'],rows,'imported')+'</div>':'<p class="muted">No transactions in this view.</p>')+'<div class="bank-pager"><span>'+filtered.length+' records · Page '+(bankPage+1)+' of '+pages+'</span><div class="button-group">'+button('Previous','bank-prev','left','secondary',bankPage===0?'disabled':'')+button('Next','bank-next','right','secondary',bankPage>=pages-1?'disabled':'')+'</div></div>'+button('Export imported CSV','bank-export','download','secondary'),{icon:'list',className:'full-panel bank-panel'});
}
function splitSummary(parts,cc){
  if(!parts?.length)return '';
  return '<div class="split-breakdown">'+parts.map(p=>'<div><span>'+esc(p.category)+(p.note?' · '+esc(p.note):'')+'</span><strong>'+esc(C.money(p.amount,cc))+'</strong></div>').join('')+'</div>';
}
function splitRow(part,index){
  return '<div class="split-row" data-split-row><div class="split-line-head"><strong>Allocation '+index+'</strong><button type="button" class="icon-btn split-remove" aria-label="Remove allocation '+index+'" title="Remove allocation">'+icon('trash',17)+'</button></div><div class="split-line-fields"><label>Category<select class="split-category" aria-label="Allocation '+index+' category">'+C.CATEGORIES.map(c=>option(c,c,part.category||'Groceries')).join('')+'</select></label><label>Amount<input class="split-amount" aria-label="Allocation '+index+' amount" type="number" min="0.01" max="1000000000" step="0.01" inputmode="decimal" value="'+esc(part.amount??'')+'"></label></div><label>Item / note (optional)<input class="split-note" aria-label="Allocation '+index+' note" maxlength="120" value="'+esc(part.note??'')+'" placeholder="e.g. Lamp"></label></div>';
}
function splitEditor(parts,visible){
  const initial=parts?.length?parts:[{category:'Groceries'},{category:'Household'}];
  return '<section id="split-editor" class="split-editor" '+(visible?'':'hidden')+'><div class="split-heading"><div><h3>Split payment</h3><p class="muted">Allocate the original payment to 2–'+C.MAX_SPLIT_PARTS+' categories.</p></div></div><div class="split-totals"><div><small>Original payment</small><strong data-split-total>—</strong></div><div><small>Allocated</small><strong data-split-allocated>—</strong></div><div><small>Remaining</small><strong data-split-remaining aria-live="polite">—</strong></div></div><div id="split-lines">'+initial.map((p,i)=>splitRow(p,i+1)).join('')+'</div><div class="split-editor-actions"><button type="button" class="btn secondary split-add">'+icon('plus',17)+' Add category</button><button type="button" class="btn secondary split-fill">Fill remaining</button></div></section>';
}
function installSplitEditor(getAmount,cc){
  const editor=dialog.querySelector('#split-editor');
  // The application owns all fields within this editor; no values are taken from another transaction.
  const rows=()=>Array.from(editor.querySelectorAll('[data-split-row]'));
  function parts(){
    return rows().map(row=>({category:row.querySelector('.split-category').value,amount:Number(row.querySelector('.split-amount').value)||0,note:row.querySelector('.split-note').value.trim()}));
  }
  function update(){
    if(typeof editor.querySelectorAll!=='function')return;
    for(const input of editor.querySelectorAll('.split-category,.split-amount,.split-note'))input.disabled=editor.hidden;
    if(editor.hidden)return;
    const amount=getAmount(),allocated=parts().reduce((n,p)=>n+C.cents(p.amount),0),total=Number.isFinite(amount)?C.cents(amount):0,left=total-allocated;
    editor.querySelector('[data-split-total]').textContent=C.money(total/100,cc);
    editor.querySelector('[data-split-allocated]').textContent=C.money(allocated/100,cc);
    const remainder=editor.querySelector('[data-split-remaining]');remainder.textContent=left<0?'Over '+C.money(-left/100,cc):C.money(left/100,cc);remainder.className=left===0&&total>0?'positive':left<0?'negative':'';
    const lines=rows();
    lines.forEach((row,i)=>{
      row.querySelector('.split-line-head strong').textContent='Allocation '+(i+1);
      const remove=row.querySelector('.split-remove');remove.disabled=lines.length<=2;remove.setAttribute('aria-label','Remove allocation '+(i+1));
      for(const [cls,label] of [['.split-category','category'],['.split-amount','amount'],['.split-note','note']])row.querySelector(cls).setAttribute('aria-label','Allocation '+(i+1)+' '+label);
    });
    editor.querySelector('.split-add').disabled=lines.length>=C.MAX_SPLIT_PARTS;
    editor.querySelector('.split-fill').disabled=left<=0;
    const error=dialog.querySelector('#form-error');
    if(C.validParts(parts(),amount)&&error.textContent==='Split allocations must be positive and equal the original payment exactly.')error.textContent='';
  }
  editor.addEventListener('input',update);
  editor.addEventListener('click',e=>{
    const add=e.target.closest('.split-add'),remove=e.target.closest('.split-remove'),fill=e.target.closest('.split-fill');
    if(add&&rows().length<C.MAX_SPLIT_PARTS){
      editor.querySelector('#split-lines').insertAdjacentHTML('beforeend',splitRow({category:'Other'},rows().length+1));
      rows().at(-1).querySelector('.split-amount').focus();
    }
    if(remove&&rows().length>2)remove.closest('[data-split-row]').remove();
    if(fill){
      const left=C.cents(getAmount()||0)-parts().reduce((n,p)=>n+C.cents(p.amount),0);
      if(left>0){
        const inputs=rows().map(row=>row.querySelector('.split-amount')),target=inputs.find(input=>!input.value||Number(input.value)===0)||inputs.at(-1);
        target.value=((C.cents(Number(target.value)||0)+left)/100).toFixed(2);target.focus();
      }
    }
    update();
  });
  // The small VM-based UI harness has no real DOM collection API. Browser tests exercise these controls.
  if(typeof editor.querySelectorAll==='function')update();
  return {update,read(){
    const p=parts();
    if(!C.validParts(p,getAmount()))throw Error('Split allocations must be positive and equal the original payment exactly.');
    return C.cleanParts(p);
  }};
}
function bankEdit(itemId,transactionId,forceSplit=false,trigger=null){
  const t=bank.transactions.find(x=>x.itemId===itemId&&x.id===transactionId),item=bank.connections.find(x=>x.id===itemId);
  if(!t||!item||t.pending)return;
  const cc=t.classification||{},value=(cc.parts||forceSplit&&t.amount>0)?'split':cc.type==='exclude'?'exclude':cc.type+':'+cc.category;
  const opts=option('exclude','Exclude from finances',value)+C.CATEGORIES.map(c=>option('expense:'+c,c,value)).join('')+(t.amount<0?C.INCOME_CATEGORIES.map(c=>option('income:'+c,c,value)).join(''):'')+(t.amount>0?option('split','Split payment',value):'');
  let editor;
  modal(forceSplit||cc.parts?'Split payment':'Categorize bank transaction','<p><strong>'+esc(t.merchant||t.name)+'</strong> · '+esc(bankAmount(t))+'</p><label>Classification<select name="classification">'+opts+'</select></label>'+splitEditor(cc.parts,value==='split')+'<label class="bank-check"><input type="checkbox" name="remember" value="yes" '+(value==='split'?'disabled':'')+'> Apply the same category to this merchant and payment direction</label><label class="bank-check"><input type="checkbox" name="reset" value="yes"> Remove this transaction override (merchant rules still apply)</label>','Save category',async form=>{
    const selectedValue=String(form.get('classification'));let classification;
    if(form.get('reset')==='yes')return bankAction('edit',{itemId,transactionId,revision:item.revision,reset:true},'Category reset.');
    if(selectedValue==='split')classification={type:'expense',category:'Other',parts:editor.read()};
    else if(selectedValue==='exclude')classification={type:'exclude',category:''};
    else {const [type,category]=selectedValue.split(':');classification={type,category};}
    return bankAction('edit',{itemId,transactionId,revision:item.revision,classification,remember:form.get('remember')==='yes'&&selectedValue!=='split'},'Category saved.');
  },{wide:true,trigger});
  editor=installSplitEditor(()=>t.amount,t.currency);
  dialog.querySelector('[name="classification"]').addEventListener('change',e=>{
    dialog.querySelector('#split-editor').hidden=e.target.value!=='split';
    dialog.querySelector('[name="remember"]').disabled=e.target.value==='split';
    editor.update();
  });
}
function bankCSV(){
  const rows=[['Date','Institution','Account','Merchant','Currency','Bank amount (positive debit)','Category','Type','Pending','Review','Split']];
  for(const t of bank.transactions)rows.push([t.date,t.institution,t.account,t.merchant||t.name,t.currency,t.amount,t.category,t.type,t.pending,t.review,t.parts?JSON.stringify(t.parts):'']);
  return rows.map(row=>row.map(C.csvEscape).join(',')).join('\r\n');
}

const authMessages={cancelled:'Google sign-in was cancelled. You can try again.',invalid:'Sign-in could not be verified. Start a new Google sign-in.',not_allowed:'This Google account is not on the approved account list.',unavailable:'The sign-in service is temporarily unavailable.'};
let legacy=null;
try{const raw=localStorage.getItem(C.KEY);if(raw)legacy=C.validateState(JSON.parse(raw));}catch{/* Legacy data is untouched. */}
function loginView(message='',configured=true){
  document.documentElement.dataset.theme='minimal';
  document.title='Sign in · Life Analytics 2027';
  app.innerHTML='<main class="auth-screen" id="main"><div class="auth-layout"><section class="auth-intro"><div class="auth-brand"><span class="brand-mark">'+icon('logo',26)+'</span><span>Life Analytics <strong>2027</strong></span></div><div><h1>Your life.<br>Your progress.</h1><p>Track activity, health and money in a single private workspace.</p><div class="auth-metrics"><span>'+icon('steps',18)+' Activity</span><span>'+icon('health',18)+' Health</span><span>'+icon('finance',18)+' Finance</span></div></div><div class="auth-bottom">'+icon('shield',18)+' Your records are tied to your Google account.</div></section><section class="auth-card"><span class="auth-icon">'+icon('shield',30)+'</span><h2>Welcome back</h2><p class="muted">Sign in with an approved Google account to access your dashboard on any device.</p>'+(message?'<div class="auth-alert" role="alert">'+esc(message)+'</div>':'')+(configured?'<a class="google-signin" href="/api/auth/login"><span class="google-g" aria-hidden="true">G</span> Continue with Google '+icon('right',18)+'</a>':button('Try again','reload-cloud','reset','primary'))+'<p class="auth-note">Google verifies your identity. Life Analytics stores your records in its own private database. Google sign-in does not request Google Drive, Gmail or financial permissions.</p></section></div></main>';
}
function loadingView(){document.documentElement.dataset.theme='minimal';app.innerHTML='<main class="auth-screen" id="main"><div class="loading-card"><span class="brand-mark">'+icon('logo',25)+'</span><h2>Life Analytics 2027</h2><p class="muted">Connecting to your private workspace…</p><span class="spinner" aria-label="Loading"></span></div></main>';}
async function loadCloud({initial=false}={}){
  if(syncBusy)return;
  syncBusy=true;
  if(initial)loadingView();
  else if(dialog.open)closeModal(true);
  try{
    const response=await fetch('/api/dashboard',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
    if(response.status===401){clearBank();state=null;account=null;revision=null;pendingDraft=null;conflict=false;storageWarning='';const e=new URLSearchParams(window.location.search).get('authError');loginView(authMessages[e]??'');if(e)window.history.replaceState(null,'','/');return;}
    if(!response.ok){
      if(!state){
        let detail;try{detail=await response.json();}catch{}
        const message=detail?.error==='wrong_origin'?'This address does not match APP_URL in Vercel. Use the configured production URL, or update APP_URL and redeploy.':
          response.status===404?'The cloud API is missing. Verify the Vercel project root and deployment settings.':
          'The cloud service is not configured or temporarily unavailable. Verify the Vercel environment variables and database migration.';
        loginView(message,false);
      }
      else {storageWarning='Could not load the latest cloud records. Your displayed data may be out of date.';conflict=true;render();}
      return;
    }
    const data=await response.json();
    const next=C.validateState(data.state);
    if(!data.account||typeof data.account.email!=='string'||!Number.isInteger(data.revision)||data.revision<0)throw Error('Invalid cloud response');
    if(account&&account.email!==data.account.email)clearBank();account=data.account;state=next;revision=data.revision;updatedAt=data.updatedAt;storageWarning='';conflict=false;
    if(initial)pendingDraft=null;
    if(enabled('finance'))await refreshBanks();render();if(initial)bankResume();
    if(!initial)notify('Latest cloud records loaded.');
  }catch{
    if(!state)loginView('Unable to connect. Check your internet connection and cloud configuration, then try again.',false);
    else {storageWarning='Cloud connection failed. No records were overwritten.';conflict=true;render();}
  }finally{syncBusy=false;}
}
async function signOut(){
  if(syncBusy||bankBusy)return;
  if(pendingDraft&&!window.confirm('There is an unsaved change. Export it first or continue signing out without it.'))return;
  syncBusy=true;
  try{
    const response=await fetch('/api/auth/logout',{method:'POST',credentials:'same-origin',cache:'no-store'});
    if(!response.ok)throw Error('Sign out failed');
    clearBank();state=null;account=null;revision=null;pendingDraft=null;conflict=false;storageWarning='';page='dashboard';loginView();notify('Signed out.');
  }catch{notify('Sign-out could not be confirmed. Please try again.',true);}
  finally{syncBusy=false;}
}
const currency=()=>state.profile.currency;
const cash=n=>C.money(n,currency());
const current=()=>C.getDay(state,selected);
const today=()=>C.dateKey();
const fmtDate=(d=selected)=>C.dateLabel(d);
const button=(label,act,ico='',cls='secondary',extra='')=>'<button type="button" class="btn '+cls+'" data-action="'+act+'" '+extra+'>'+(ico?icon(ico,17):'')+esc(label)+'</button>';
const iconBtn=(label,act,ico,extra='')=>'<button type="button" class="icon-btn" aria-label="'+esc(label)+'" title="'+esc(label)+'" data-action="'+act+'" '+extra+'>'+icon(ico,18)+'</button>';
const option=(v,label,selectedValue)=>'<option value="'+esc(v)+'" '+(v===selectedValue?'selected':'')+'>'+esc(label)+'</option>';
function notify(msg,error=false){toast.textContent=msg;toast.className='visible '+(error?'error':'');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.className='',4500);}
async function save(next,message){
  if(syncBusy){notify('A cloud update is already in progress.',true);return false;}
  if(conflict){notify('Reload the latest cloud records before saving.',true);return false;}
  let clean;
  try{clean=C.validateState(next);}catch(e){if(dialog.open)dialog.querySelector('#form-error').textContent=e.message;notify(e.message,true);return false;}
  const body=JSON.stringify({revision,state:clean});
  if(new TextEncoder().encode(body).byteLength>3*1024*1024){notify('Dashboard exceeds the 3 MB cloud limit.',true);return false;}
  syncBusy=true;
  try{
    const response=await fetch('/api/dashboard',{method:'PUT',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/json'},body});
    if(response.status===401){
      clearBank();state=null;account=null;revision=null;pendingDraft=null;conflict=false;closeModal(true);loginView('Your session expired. Sign in again; the unsaved change was not stored.');return false;
    }
    if(response.status===409){
      pendingDraft=clean;conflict=true;storageWarning='Another device changed the dashboard. Your attempted change was not saved. Export the unsaved draft if needed, then reload the latest cloud records.';
      render();if(dialog.open)dialog.querySelector('#form-error').textContent=storageWarning;notify('Cloud conflict. No data overwritten.',true);return false;
    }
    if(!response.ok){
      let err;try{err=await response.json();}catch{}
      if(response.status===400||response.status===413||response.status===415){const msg=err?.message||'The server rejected this record.';if(dialog.open)dialog.querySelector('#form-error').textContent=msg;notify(msg,true);render();return false;}
      throw new Error('Unable to confirm the cloud save');
    }
    const data=await response.json(),saved=C.validateState(data.state);
    if(!Number.isInteger(data.revision)||data.revision!==revision+1)throw Error('Unexpected revision');
    state=saved;revision=data.revision;updatedAt=data.updatedAt;pendingDraft=null;storageWarning='';conflict=false;render();
    if(message)notify(message+' Synced to cloud.');return true;
  }catch{
    pendingDraft=clean;conflict=true;storageWarning='Cloud save could not be confirmed. Export the unsaved draft if needed, then reload cloud records before making another change.';
    render();if(dialog.open)dialog.querySelector('#form-error').textContent=storageWarning;notify('Save not confirmed. Reload before retrying.',true);return false;
  }finally{syncBusy=false;}
}
function replace(next,message){return save(next,message);}
function mutate(fn,message){if(!state)return false;const next=structuredClone(state);fn(next);return save(next,message);}
function initials(){return state.profile.name.trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('');}
function greet(){const h=new Date().getHours();return h<12?'Good morning':h<18?'Good afternoon':'Good evening';}
const enabled = k => C.featureEnabled(state,k);
const tracking = k => enabled(C.metricFeature(k));
const allowedPage = p => p==='dashboard'||p==='settings'||(Object.hasOwn(C.FEATURES,p)&&enabled(p));
const hasTracking = () => enabled('health')||enabled('finance');
const setupMessage = () => panel('Choose what to track',empty('Enable a tracking feature in Settings to get started.',button('Open settings','navigate','settings','primary','data-page="settings"')),{icon:'settings'});
function navHTML(){return nav.filter(([k])=>allowedPage(k)).map(([k,ico,label])=>'<button type="button" class="nav-item '+(page===k?'active':'')+'" data-action="navigate" data-page="'+k+'" aria-label="'+esc(label)+'" '+(page===k?'aria-current="page"':'')+'>'+icon(ico,21)+'<span>'+label+'</span></button>').join('');}
function render(){
  if(!state||!account){loginView();return;}
  if(!allowedPage(page))page='dashboard';
  document.documentElement.dataset.theme=state.profile.theme;
  document.title=pageNames[page]+' · Life Analytics 2027';
  const theme=state.profile.theme, defaultTitle=page==='dashboard'?greet()+', '+state.profile.name.split(/\s+/)[0]:pageNames[page];
  app.innerHTML='<div class="shell">'+(mobileNav?'<button class="nav-scrim" type="button" data-action="toggle-nav" aria-label="Close navigation"></button>':'')+'<aside class="sidebar '+(mobileNav?'open':'')+'"><div class="brand"><span class="brand-mark">'+icon('logo',25)+'</span><span><strong>Life Analytics</strong><small>2027</small></span>'+iconBtn('Close navigation','toggle-nav','close','data-nav-close')+'</div><nav aria-label="Main navigation">'+navHTML()+'</nav><div class="sidebar-foot"><div class="local-badge">'+icon('shield',17)+'<span>Private workspace<small>Synced to your account</small></span></div><button class="profile-mini" data-action="navigate" data-page="settings"><span class="avatar">'+esc(initials())+'</span><span><strong>'+esc(state.profile.name)+'</strong><small>'+esc(account.email)+'</small></span>'+icon('right',16)+'</button>'+button('Sign out','logout','logout','secondary')+'</div></aside><div class="main-shell"><header class="topbar"><div class="topbar-left">'+iconBtn('Toggle navigation','toggle-nav','menu')+'<span class="breadcrumb">Life Analytics <span>/</span> '+esc(pageNames[page])+'</span></div><div class="topbar-controls"><label class="theme-picker">'+icon('palette',17)+'<select id="theme-select" aria-label="Dashboard style">'+Object.entries(themes).map(([k,v])=>option(k,v,theme)).join('')+'</select></label><div class="date-picker">'+iconBtn('Previous day','date-prev','left')+'<label class="date-input-label">'+icon('calendar',18)+'<input type="date" id="selected-date" aria-label="Selected date" min="1900-01-01" max="2200-12-31" value="'+selected+'"></label>'+iconBtn('Next day','date-next','right')+'</div>'+button('Today','today','','secondary','aria-label="Go to today"')+'</div></header><main id="main" tabindex="-1"><div class="page-heading"><div><div class="eyebrow">'+(page==='dashboard'?'YOUR PERSONAL DASHBOARD':esc(fmtDate()))+'</div><h1>'+esc(defaultTitle)+'</h1><p>'+esc(page==='dashboard'?'Your enabled tracking features in one place.':{health:'Track your daily activity, recovery and workouts.',finance:'Understand what comes in, what goes out and what remains.',calendar:'Review your daily records across the month.',goals:'Set your own targets and monitor progress.',reports:'Explore your recorded data over time.',settings:'Manage your profile, goals and cloud records.'}[page])+'</p></div><div class="heading-actions">'+(page==='finance'?button('Add manual expense','transaction','plus','primary','data-kind="expense"')+button('Add manual income','transaction','plus','secondary','data-kind="income"'):enabled('health')?button('Log daily metrics','daily','plus','primary'):enabled('finance')&&page!=='settings'?button('Add expense','transaction','plus','primary','data-kind="expense"'):'')+'</div></div>'+
  (storageWarning?'<div class="warning cloud-warning" role="alert"><span>'+icon('info',20)+esc(storageWarning)+'</span><div>'+button('Reload cloud records','reload-cloud','reset','secondary')+(pendingDraft?button('Export unsaved draft','export-draft','download','secondary'):'')+'</div></div>':'')+
  (enabled('finance')&&bankWarning&&page!=='finance'?'<div class="warning cloud-warning" role="alert"><span>'+icon('info',18)+' Bank records may be out of date. Open Finances to review.</span>'+button('Open Finances','navigate','','secondary','data-page="finance"')+'</div>':'')+
  (state.demo?'<div class="demo-banner"><div>'+icon('info',18)+'<span><strong>Demo mode</strong> · These are illustrative records, not your real data.</span></div>'+button('Start tracking','start-real','', 'secondary')+'</div>':'')+
  ({dashboard:dashboard,health:health,finance:financePage,calendar:calendarPage,goals:goalsPage,reports:reportsPage,settings:settingsPage}[page]())+
  '<footer>Life Analytics 2027 <span>•</span> '+(storageWarning?'Cloud sync needs attention.':'Saved to your Google-linked cloud workspace.')+'</footer></main></div></div>';
  // Add proper mobile-only class without duplicate attributes.
  const toggle=app.querySelector('.topbar-left [data-action="toggle-nav"]');toggle.classList.add('mobile-toggle');toggle.setAttribute('aria-expanded',String(mobileNav));
  if(dialog.open&&modalViewport)restoreModalViewport(modalViewport);
}
function quickActions(){
  return '<div class="quick-actions">'+[['steps','Log steps','daily','steps'],['weight','Log weight','daily','weight'],['sleep','Log sleep','daily','sleep'],['water','Log water','daily','water'],['workout','Log workout','workout',''],['expense','Add expense','transaction','expense'],['salary','Add income','transaction','income']].filter(([ico])=>tracking(ico)).map(([ico,label,act,type])=>'<button class="quick-btn" data-action="'+act+'" data-kind="'+type+'" style="--metric:'+metricColor[ico]+'">'+icon(ico,20)+'<span>'+label+'</span></button>').join('')+'</div>';
}
function healthCards(includeFinance=false){
  const d=current(),g=state.goals,w=C.inPeriod(state.workouts,selected,selected),lastW=C.latestMetric(state,'weight',selected),month=C.finance(financialState(),C.monthStart(selected),selected);
  const prevW=C.latestMetric(state,'weight',C.addDays(selected,-7))?.value;
  const delta=lastW&&prevW!=null?C.round(lastW.value-prevW,1):null;
  const cards=[
    ['steps','Steps',C.formatNum(d.steps),d.steps==null?'Not logged':'of '+C.formatNum(g.steps)+' steps',d.steps==null?null:C.percent(d.steps,g.steps),'daily','steps'],
    ['weight','Weight',lastW?C.formatNum(lastW.value,1)+' kg':'—',lastW?(lastW.date===selected?(delta==null?'Logged today':(delta>0?'+':'')+delta+' kg vs 7 days ago'):'Last logged '+C.dateLabel(lastW.date,{month:'short',day:'numeric'})):'Not logged',null,'daily','weight'],
    ['sleep','Sleep',C.duration(d.sleep),d.sleep==null?'Not logged':'Target '+C.duration(g.sleep),d.sleep==null?null:C.percent(d.sleep,g.sleep),'daily','sleep'],
    ['water','Water',d.water==null?'—':C.formatNum(d.water,2)+' L',d.water==null?'Not logged':'of '+C.formatNum(g.water,2)+' L',d.water==null?null:C.percent(d.water,g.water),'daily','water'],
    ['workout','Workout',w.length?(w.length===1?w[0].type:w.length+' sessions'):'—',w.length?w.reduce((a,x)=>a+x.minutes,0)+' min logged':'Not logged',w.length?100:null,'workout','']
  ];
  if(enabled('finance')&&(includeFinance||!enabled('health')))cards.push(['expense','Expenses (MTD)',cash(month.spent),'of '+cash(g.budget)+' budget',C.percent(month.spent,g.budget),'transaction','expense'],['salary','Salary (MTD)',cash(month.salary),'Received this month',null,'transaction','income']);
  return '<div class="metric-grid adaptive-metrics '+(includeFinance?'seven':'')+'">'+cards.filter(([k])=>tracking(k)).map(([k,label,value,sub,p,act,kind])=>'<button class="metric-card metric-'+k+'" data-action="'+act+'" data-kind="'+kind+'" aria-label="'+esc(label+': '+value+'. Log '+label)+'" style="--metric:'+metricColor[k]+'"><div class="metric-top"><span class="metric-icon">'+icon(k,23)+'</span><span>'+esc(label)+'</span>'+icon('plus',15)+'</div><strong class="metric-value">'+esc(value)+'</strong><div class="metric-sub">'+esc(sub)+'</div>'+(p!==null?'<div class="metric-progress">'+progress(p,metricColor[k])+'<small>'+p+'%</small></div>':'<div class="metric-bottom-line"></div>')+'</button>').join('')+'</div>';
}
function glance(){
  const d=current(),g=state.goals,s=C.score(state,selected),workouts=C.inPeriod(state.workouts,selected,selected);
  const rows=[['steps','Steps',d.steps==null?'—':C.formatNum(d.steps)+' / '+C.formatNum(g.steps)],['weight','Weight',textMetric('weight',d.weight)],['sleep','Sleep',textMetric('sleep',d.sleep)],['water','Water',d.water==null?'—':C.formatNum(d.water,2)+' / '+g.water+' L'],['workout','Workout',workouts.length?workouts.length+' logged':'Not logged']];
  return panel(selected===today()?'Today at a glance':'Selected day at a glance','<div class="glance-layout">'+ring(s,'Logged goals',s==null?'var(--track)':'var(--accent)')+'<div class="glance-list">'+rows.map(([k,label,value])=>'<div><span style="color:'+metricColor[k]+'">'+icon(k,19)+'</span><span>'+label+'</span><strong>'+esc(value)+'</strong></div>').join('')+'</div></div><p class="muted fine">Score averages recorded step, sleep, water and completed-workout targets; missing metrics are excluded.</p>',{icon:'health',className:'glance-panel'});
}
function expensePanel(){
  const f=C.finance(financialState(),C.monthStart(selected),selected),p=C.percent(f.spent,state.goals.budget);
  return panel('Expenses · '+C.dateLabel(selected,{month:'short'}),'<div class="panel-value-row"><div><strong class="large-number">'+esc(cash(f.spent))+'</strong><p class="muted">of '+esc(cash(state.goals.budget))+' budget</p></div><span class="pill '+(p>100?'danger':'')+'">'+p+'% used</span></div>'+progress(p,p>100?'var(--danger)':'var(--accent)')+donut(f.categories,f.spent,currency()),{icon:'expense',className:'expense-panel',action:iconBtn('Add expense','transaction','plus','data-kind="expense"')});
}
function salaryPanel(){
  const f=C.finance(financialState(),C.monthStart(selected),selected),p=f.savingsRate;
  return panel('Salary & cash flow','<div class="salary-highlight"><span>'+icon('salary',21)+' Salary received</span><strong>'+esc(cash(f.salary))+'</strong></div><div class="finance-list">'+[['Total income',f.received,'positive'],['Expenses',f.spent,'negative'],['Net cash flow',f.savings,f.savings>=0?'positive':'negative']].map(([label,n,cls])=>'<div><span>'+label+'</span><strong class="'+cls+'">'+esc(label==='Expenses'&&n>0?'−'+cash(n):cash(n))+'</strong></div>').join('')+'<div><span>Savings rate</span><strong class="'+(p!=null&&p<0?'negative':'positive')+'">'+(p==null?'—':p+'%')+'</strong></div></div>',{icon:'salary',className:'salary-panel',action:iconBtn('Add income','transaction','plus','data-kind="income"')});
}
function rangeControl(){return '<div class="segments" aria-label="Report period">'+C.PERIODS.map(p=>'<button data-action="period" data-period="'+p+'" aria-pressed="'+(period===p)+'" class="'+(period===p?'selected':'')+'">'+p+'</button>').join('')+'</div>';}
function metricControl(){return '<div class="segments metric-segments" aria-label="Metric selection">'+Object.keys(C.METRICS).map(k=>'<button data-action="metric" data-metric="'+k+'" aria-pressed="'+(chartMetric===k)+'" class="'+(chartMetric===k?'selected':'')+'">'+C.METRICS[k].label+'</button>').join('')+'</div>';}
function trendsPanel(title='Health trends',showRange=true){
  const start=C.periodStart(selected,period),avg=C.metricAverage(state,chartMetric,start,selected),values=C.metricValues(state,chartMetric,start,selected);
  return panel(title,'<div class="trend-controls">'+metricControl()+'<div class="trend-value"><strong>'+esc(textMetric(chartMetric,avg))+'</strong><small>Average · logged days</small></div></div>'+trendChart(values,chartMetric,metricColor[chartMetric],state.goals[chartMetric]),{icon:'trend',className:'trend-panel',action:showRange?rangeControl():''});
}
function weeklyPanel(){
  const start=C.weekStart(selected),end=C.addDays(start,6),w=C.workoutWeek(state,selected);
  const days=C.dateRange(start,end);
  const count=days.map(d=>{const x=C.getDay(state,d);const has=Object.keys(x).length||w.items.some(a=>a.date===d)||(enabled('finance')&&financialState().transactions.some(a=>a.date===d));return '<button class="week-day '+(d===selected?'selected':'')+'" data-action="select-date" data-date="'+d+'" aria-label="'+esc(fmtDate(d)+(has?' recorded':' not recorded'))+'" aria-pressed="'+(d===selected)+'"><small>'+C.dateLabel(d,{weekday:'short'})+'</small><span class="'+(has?'done':'')+'">'+(has?icon('check',15):C.fromKey(d).getDate())+'</span></button>';}).join('');
  const averageTo=selected<end?selected:end;
  return panel('This week','<div class="week-days">'+count+'</div><div class="week-stats"><div><span>'+icon('steps',16)+' Avg. steps</span><strong>'+C.formatNum(C.metricAverage(state,'steps',start,averageTo))+'</strong></div><div><span>'+icon('sleep',16)+' Avg. sleep</span><strong>'+C.duration(C.metricAverage(state,'sleep',start,averageTo))+'</strong></div><div><span>'+icon('workout',16)+' Workout days</span><strong>'+w.days+' / '+state.goals.workouts+'</strong></div></div>',{icon:'calendar',className:'week-panel',action:enabled('calendar')?button('Calendar','navigate','','text-btn','data-page="calendar"'):''});
}
function goalsList(compact=false){
  const rows=C.goalRows(financialState(),selected).filter(x=>tracking(x.key)),shown=compact?rows.filter(x=>['steps','weight','workout','salary'].includes(x.key)):rows;
  if(!shown.length)return empty('Enable health or finances in Settings to track targets.');
  return '<div class="goal-list">'+shown.map(x=>{const format=v=>v==null?'—':x.unit==='money'?cash(v):C.formatNum(v,2)+x.unit;return '<div class="goal-row"><span class="goal-icon" style="--metric:'+metricColor[x.key]+'">'+icon(x.key,19)+'</span><div><div class="goal-label"><strong>'+esc(x.label)+'</strong><span>'+esc(format(x.current))+'</span></div>'+progress(x.progress,x.key==='expense'&&x.progress>100?'var(--danger)':metricColor[x.key])+'<div class="goal-target"><small>Target: '+esc(format(x.target))+'</small><small>'+(x.progress==null?'—':x.progress+'%')+'</small></div></div></div>';}).join('')+'</div>';
}
function goalsPanel(){return panel('Goals & progress',goalsList(true),{icon:'goals',className:'goals-panel',action:button('View all','navigate','','text-btn','data-page="goals"')});}
function sleepPanel(){const start=C.addDays(selected,-6),vals=C.metricValues(state,'sleep',start,selected);return panel('Sleep overview','<div class="panel-value-row"><strong class="large-number">'+C.duration(C.metricAverage(state,'sleep',start,selected))+'</strong><span class="muted">7-day average</span></div>'+barChart(vals.map(x=>({...x,label:C.dateLabel(x.date,{weekday:'short'})})),metricColor.sleep,'hours',state.goals.sleep),{icon:'sleep',className:'sleep-panel'});}
function workoutPanel(){const w=C.workoutWeek(state,selected);return panel('Workout & activity','<div class="workout-overview"><div><span>Sessions this week</span><strong>'+w.items.length+'</strong></div><div><span>Total duration</span><strong>'+w.items.reduce((a,x)=>a+x.minutes,0)+' min</strong></div><div><span>Current streak</span><strong>'+C.workoutStreak(state,selected)+' days</strong></div></div>'+progress(C.percent(w.days,state.goals.workouts),metricColor.workout)+'<p class="muted fine">'+w.days+' of '+state.goals.workouts+' target workout days this week.</p>',{icon:'workout',className:'workout-panel',action:iconBtn('Log workout','workout','plus')});}
function dashboard(){
  const theme=state.profile.theme,h=enabled('health'),f=enabled('finance'),g=enabled('goals');
  if(!hasTracking())return setupMessage()+(enabled('calendar')?calendarLayout():'');
  if(theme==='calendar'&&enabled('calendar'))return healthCards(true)+calendarLayout()+'<div class="dashboard-grid feature-grid calendar-bottom">'+(h?trendsPanel():'')+(f?salaryPanel():'')+(g?goalsPanel():'')+'</div>'+quickActions();
  const hero=theme==='analyst'?'<section class="analyst-hero"><div><h2>Life Analytics 2027</h2><p>'+[h?'Health & fitness':'',f?'Finance':''].filter(Boolean).join(' · ')+'</p></div>'+(h?'<div><span>Days recorded in '+selected.slice(0,4)+'</span><strong>'+Object.keys(state.days).filter(d=>d.slice(0,4)===selected.slice(0,4)&&d<=selected).length+'</strong></div>':'')+(f?'<div><span>Annual net savings</span><strong>'+esc(cash(C.finance(financialState(),selected.slice(0,4)+'-01-01',selected).savings))+'</strong></div>':'')+'</section>':'';
  return hero+healthCards(theme==='analyst'||theme==='midnight')+'<div class="dashboard-grid layout-'+theme+((!h||!f||!g)?' feature-grid':'')+'">'+(h?glance():'')+(f?expensePanel()+salaryPanel():'')+(h?trendsPanel()+weeklyPanel():'')+(g?goalsPanel():'')+(h?workoutPanel()+sleepPanel():'')+'</div>'+quickActions();
}
function dateCalendar(){
  const start=C.monthStart(selected),first=C.addDays(start,-C.fromKey(start).getDay());
  const month=selected.slice(0,7);
  const days=C.dateRange(first,C.addDays(first,Math.ceil((C.fromKey(start).getDay()+C.fromKey(C.monthEnd(selected)).getDate())/7)*7-1));
  const records=days.map(d=>{
    const e=C.getDay(state,d),w=enabled('health')&&state.workouts.some(x=>x.date===d),f=enabled('finance')&&financialState().transactions.some(x=>x.date===d);
    const dots=[...Object.keys(C.METRICS).filter(k=>enabled('health')&&e[k]!=null),...(w?['workout']:[]),...(f?['expense']:[])];
    const outside=!d.startsWith(month);
    return '<button class="calendar-day '+(outside?'outside':'')+' '+(d===selected?'selected':'')+' '+(d===today()?'today':'')+'" data-action="select-date" data-date="'+d+'" aria-pressed="'+(d===selected)+'" aria-label="'+esc(fmtDate(d)+', '+dots.length+' tracked categories')+'"><span>'+C.fromKey(d).getDate()+'</span><div class="calendar-dots">'+dots.map(k=>'<i style="background:'+metricColor[k]+'"></i>').join('')+'</div><small>'+(enabled('health')&&e.steps!=null?C.formatNum(e.steps)+' steps':dots.length?'Logged':'')+'</small></button>';
  }).join('');
  return '<div class="calendar-toolbar"><h3>'+esc(C.dateLabel(selected,{month:'long',year:'numeric'}))+'</h3><div>'+iconBtn('Previous month','month-prev','left')+iconBtn('Next month','month-next','right')+button('Today','today','','secondary')+'</div></div><div class="calendar-grid"><div class="week-header">'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>'<span>'+x+'</span>').join('')+'</div><div class="month-grid">'+records+'</div></div><div class="calendar-legend">'+Object.entries(metricColor).filter(([k])=>k!=='salary'&&tracking(k)).map(([k,c])=>'<span><i style="background:'+c+'"></i>'+esc(k[0].toUpperCase()+k.slice(1))+'</span>').join('')+'</div>';
}
function dayDetails(){
  const d=current(),f=C.finance(financialState(),selected,selected),w=C.inPeriod(state.workouts,selected,selected),h=enabled('health');
  const rows=[...Object.keys(C.METRICS).map(k=>[k,C.METRICS[k].label,textMetric(k,d[k])]),['workout','Workouts',w.length],['expense','Expenses',cash(f.spent)],['salary','Income',cash(f.received)]].filter(([k])=>tracking(k));
  return '<div class="day-detail"><div class="detail-title"><h3>'+esc(fmtDate())+'</h3>'+(h?iconBtn('Edit daily metrics','daily','edit'):'')+'</div><div class="detail-list">'+rows.map(([k,label,value])=>'<div><span style="color:'+metricColor[k]+'">'+icon(k,19)+'</span><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>').join('')+'</div>'+(h?'<div class="notes-box"><div><strong>Notes</strong>'+iconBtn('Edit day notes','daily','edit','data-kind="notes"')+'</div><p>'+esc(d.notes||'No notes for this day.')+'</p></div>':'')+(!rows.length?'<p class="muted">No tracking features enabled.</p>':'')+'</div>';
}
function calendarLayout(){return '<div class="calendar-layout '+(!hasTracking()?'calendar-only':'')+'">'+panel('Activity calendar','<div class="calendar-content">'+dateCalendar()+dayDetails()+'</div>',{icon:'calendar',className:'calendar-panel'})+(hasTracking()?'<div class="calendar-aside">'+(enabled('finance')?expensePanel():'')+(enabled('health')?weeklyPanel():'')+'</div>':'')+'</div>';}
function calendarPage(){return calendarLayout()+'<div class="dashboard-grid feature-grid">'+(enabled('health')?trendsPanel():'')+(enabled('finance')?salaryPanel():'')+(enabled('goals')&&hasTracking()?goalsPanel():'')+'</div>';}
function tableWrap(headers,rows,scope=''){return '<div class="table-scroll"'+(scope?' data-finance-table="'+esc(scope)+'"':'')+'><table><thead><tr>'+headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';}
function workoutTable(items){
  if(!items.length)return empty('No workouts logged in this period.',button('Log workout','workout','plus','primary'));
  return tableWrap(['Date','Workout','Duration','Calories','Notes','Actions'],items.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(w=>'<tr><td>'+esc(C.dateLabel(w.date,{month:'short',day:'numeric',year:'numeric'}))+'</td><td><strong>'+esc(w.type)+'</strong></td><td>'+w.minutes+' min</td><td>'+ (w.calories==null?'—':C.formatNum(w.calories))+'</td><td class="wrap-cell">'+esc(w.notes||'—')+'</td><td class="table-actions">'+iconBtn('Edit workout','workout','edit','data-id="'+esc(w.id)+'"')+iconBtn('Delete workout','delete-workout','trash','data-id="'+esc(w.id)+'"')+'</td></tr>'));
}
function health(){
  const start=C.periodStart(selected,period),d=current();
  return healthCards()+'<div class="dashboard-grid health-grid">'+trendsPanel()+sleepPanel()+weeklyPanel()+workoutPanel()+'</div>'+
  panel('Daily log · '+fmtDate(),'<div class="daily-summary">'+Object.entries(C.METRICS).map(([k,m])=>'<div><small>'+esc(m.label)+'</small><strong>'+esc(textMetric(k,d[k]))+'</strong></div>').join('')+'</div><div class="notes-box"><strong>Notes</strong><p>'+esc(d.notes||'No notes for this day.')+'</p></div>',{icon:'note',className:'full-panel',action:button('Edit day','daily','edit','secondary')})+
  panel('Workout history',workoutTable(C.inPeriod(state.workouts,start,selected)),{icon:'workout',className:'full-panel',action:button('Log workout','workout','plus','primary')})+quickActions();
}
function transactionTable(items){
  if(!items.length)return empty('No transactions recorded through this date.',button('Add expense','transaction','plus','primary','data-kind="expense"'));
  return tableWrap(['Date','Category','Type','Amount','Note','Actions'],items.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(t=>{
    const refund=t.type==='expense'&&t.amount<0,positive=t.type==='income'||refund;
    const actions=t.bankId?bankRowActions({...t,id:t.bankId,itemId:t.bankItem}):'<div class="split-row-actions">'+iconBtn('Edit transaction','transaction','edit','data-id="'+esc(t.id)+'"')+iconBtn('Delete transaction','delete-transaction','trash','data-id="'+esc(t.id)+'"')+(t.type==='expense'?button(t.parts?'Edit split':'Split','manual-split','','secondary','data-id="'+esc(t.id)+'"'):'')+'</div>';
    return '<tr data-finance-row="'+esc(t.id)+'"><td>'+esc(C.dateLabel(t.date,{month:'short',day:'numeric',year:'numeric'}))+'</td><td><strong>'+esc(t.parts?'Split':t.category)+'</strong>'+splitSummary(t.parts,currency())+'</td><td><span class="type-pill '+t.type+'">'+esc(refund?'refund':t.type)+'</span></td><td class="'+(positive?'positive':'negative')+'"><strong>'+esc((positive?'+':'−')+cash(Math.abs(t.amount)))+'</strong></td><td class="wrap-cell">'+esc(t.note||'—')+(t.bankId?'<small class="bank-source">'+esc(t.institution)+' · Imported</small>':'')+'</td><td class="table-actions">'+actions+'</td></tr>';
  }),'ledger');
}
function financePage(){
  const f=C.finance(financialState(),C.monthStart(selected),selected),year=C.finance(financialState(),selected.slice(0,4)+'-01-01',selected);
  return bankPanel()+'<div class="summary-grid">'+[['Income (MTD)',f.received,'salary'],['Expenses (MTD)',f.spent,'expense'],['Net cash flow (MTD)',f.savings,'finance'],['Net savings (YTD)',year.savings,'goals']].map(([label,v,k])=>'<div class="summary-card"><span>'+icon(k,20)+esc(label)+'</span><strong>'+esc(cash(v))+'</strong></div>').join('')+'</div><div class="dashboard-grid finance-grid">'+expensePanel()+salaryPanel()+panel('Monthly budget','<strong class="large-number">'+esc(cash(state.goals.budget-f.spent))+'</strong><p class="muted">'+(f.spent>state.goals.budget?'Over budget':'Budget remaining')+'</p>'+progress(C.percent(f.spent,state.goals.budget),f.spent>state.goals.budget?'var(--danger)':'var(--accent)')+'<div class="spacer-small"></div>'+(enabled('goals')?button('Edit budget','edit-goals','edit','secondary'):''),{icon:'goals',className:'budget-panel'})+'</div>'+
  panel('Transactions · '+C.dateLabel(selected,{month:'long',year:'numeric'}),'<p class="muted fine">Month-to-date through '+esc(fmtDate())+'. Includes manual entries and posted bank transactions. Avoid adding the same payment twice.</p>'+transactionTable([...f.expenses,...f.income]),{icon:'finance',className:'full-panel',action:'<div class="button-group">'+button('Add expense','transaction','plus','secondary','data-kind="expense"')+button('Add income','transaction','plus','primary','data-kind="income"')+'</div>'})+bankTransactionsPanel();
}
function goalsPage(){return '<div class="dashboard-grid goals-grid">'+panel('Your targets',goalsList(false),{icon:'goals',action:hasTracking()?button('Edit targets','edit-goals','edit','primary'):''})+panel('How progress is calculated','<div class="explanation">'+(enabled('health')?'<p>Steps, sleep and water use the average of logged values in the last seven days.</p><p>Weight compares the latest recorded value with your earliest recorded baseline and target.</p><p>Workout goals count distinct workout days in the Monday–Sunday week.</p>':'')+(enabled('finance')?'<p>Budget shows expenses through the selected date. Annual net savings is income minus expenses from January 1.</p>':'')+'<p>Targets are editable tracking preferences, not medical or financial recommendations.</p></div>',{icon:'info'})+'</div>';}
function reportTable(start,end){
 const rows=Object.keys(state.days).filter(d=>d>=start&&d<=end).sort().reverse().map(d=>{const day=state.days[d];return '<tr><td>'+esc(fmtDate(d))+'</td>'+Object.keys(C.METRICS).map(k=>'<td>'+esc(textMetric(k,day[k]))+'</td>').join('')+'<td class="wrap-cell">'+esc(day.notes||'—')+'</td><td>'+iconBtn('Edit record for '+fmtDate(d),'daily','edit','data-date="'+d+'"')+'</td></tr>';});
 return rows.length?tableWrap(['Date','Steps','Weight','Sleep','Water','Notes','Actions'],rows):empty('No daily records in the selected period.');
}
function reportsPage(){
 const start=C.periodStart(selected,period),h=enabled('health'),fin=enabled('finance'),f=C.finance(financialState(),start,selected),w=C.inPeriod(state.workouts,start,selected);
 const months=[];let m=C.monthStart(start);while(m<=selected){const a=m<start?start:m,b=C.monthEnd(m)>selected?selected:C.monthEnd(m),v=C.finance(financialState(),a,b);months.push({label:C.dateLabel(m,{month:'short',year:'2-digit'}),value:v.spent});m=C.addMonths(m,1);}
 const summary=[...(h?[['Average steps',C.formatNum(C.metricAverage(state,'steps',start,selected)),'steps'],['Workouts',w.length,'workout']]:[]),...(fin?[['Income',cash(f.received),'salary'],['Net cash flow',cash(f.savings),'finance']]:[])];
 return '<div class="report-range"><div><strong>'+esc(fmtDate(start))+' → '+esc(fmtDate())+'</strong><span class="muted"> · '+C.dateRange(start,selected).length+' days</span></div>'+rangeControl()+'</div>'+
 (!hasTracking()?setupMessage(): '<div class="summary-grid report-summary">'+summary.map(([l,v,k])=>'<div class="summary-card"><span>'+icon(k,20)+l+'</span><strong>'+esc(v)+'</strong></div>').join('')+'</div>')+
 (h?'<div class="report-section"><h2>Health & fitness</h2><div class="report-charts health-report">'+trendsPanel('Health trends',false)+'</div></div>':'')+
 (fin?'<div class="report-section"><h2>Finances</h2><div class="report-charts finance-report">'+panel('Expenses by month','<div class="report-total"><strong class="large-number">'+esc(cash(f.spent))+'</strong><span class="muted">Selected period</span></div>'+'<div class="report-month-chart" style="--month-count:'+months.length+'">'+barChart(months,metricColor.expense,currency())+'</div>',{icon:'expense',className:'report-monthly'})+panel('Expense breakdown',donut(f.categories,f.spent,currency()),{icon:'finance',className:'report-breakdown'})+'</div></div>':'')+
 (hasTracking()?'<div class="report-section"><h2>Recorded activity</h2>'+(h?panel('Daily records',reportTable(start,selected),{icon:'list',className:'full-panel',action:button('Export all daily CSV','export-daily','download','secondary')})+panel('Workout records',workoutTable(w),{icon:'workout',className:'full-panel',action:button('Export all workouts CSV','export-workout','download','secondary')}):'')+(fin?panel('Finance records',transactionTable([...f.expenses,...f.income]),{icon:'finance',className:'full-panel',action:button('Export all finance CSV','export-finance','download','secondary')}):'')+'</div>':'');
}
function featurePanel(){
 const details={health:'Daily metrics, workouts and health trends',finance:'Income, expenses, bank connections and cash flow',calendar:'Date-by-date view of enabled tracking',goals:'Personal targets and progress',reports:'Charts and record history'};
 return panel('Tracking features','<p class="muted">Choose the sections you want to use. Turning a feature off hides it without deleting records. Bank connections remain active until disconnected in Finances.</p><div class="feature-list">'+Object.entries(C.FEATURES).map(([k,label])=>'<label class="feature-row"><span class="feature-icon">'+icon(k,22)+'</span><span class="feature-copy"><strong>'+esc(label)+'</strong><small>'+esc(details[k])+'</small></span><input type="checkbox" role="switch" aria-label="'+esc(label)+'" data-feature="'+k+'" '+(enabled(k)?'checked':'')+'><span class="feature-switch" aria-hidden="true"></span></label>').join('')+'</div>',{icon:'settings',className:'feature-panel'});
}

function settingsPage(){
 return '<div class="settings-grid">'+featurePanel()+panel('Profile & appearance','<form id="profile-form" class="settings-form"><label>Display name<input name="name" maxlength="80" required value="'+esc(state.profile.name)+'"></label><label>Currency<select name="currency">'+C.CURRENCIES.map(x=>option(x,x,state.profile.currency)).join('')+'</select><small>Changes display currency only; amounts are not converted.</small></label><label>Dashboard style<select name="theme">'+Object.entries(themes).map(([k,v])=>option(k,v,state.profile.theme)).join('')+'</select></label><button class="btn primary" type="submit">'+icon('check',17)+'Save preferences</button></form>',{icon:'settings'})+
 panel('Google account & sync','<div class="account-status"><span class="avatar">'+esc(initials())+'</span><div><strong>'+esc(account.name)+'</strong><small>'+esc(account.email)+'</small></div></div><p class="muted">Your dashboard is saved to the database for this Google account and reloaded when you sign in on another device. No cloud records are saved in browser localStorage.</p><div class="settings-actions">'+button('Reload cloud records','reload-cloud','reset','secondary')+button('Sign out','logout','logout','secondary')+'</div>',{icon:'shield'})+
 panel('Backup & export','<p class="muted">A JSON backup includes all manual records and preferences, even hidden features. Imported bank data is stored separately; enable Finances to export it. CSV files can be opened in a spreadsheet.</p><div class="settings-actions">'+button('Export JSON backup','export-json','download','primary')+button('Import JSON backup','import-json','upload','secondary')+'<input id="import-file" type="file" accept=".json,application/json" hidden>'+(enabled('health')?button('Export daily metrics CSV','export-daily','download','secondary')+button('Export all workouts CSV','export-workout','download','secondary'):'')+(enabled('finance')?button('Export all finance CSV','export-finance','download','secondary'):'')+(pendingDraft?button('Export unsaved draft','export-draft','download','secondary'):'')+'</div>',{icon:'download'})+
 panel('Cloud records','<div class="data-counts">'+(enabled('health')?'<div><strong>'+Object.keys(state.days).length+'</strong><small>Days recorded</small></div><div><strong>'+state.workouts.length+'</strong><small>Workouts</small></div>':'')+(enabled('finance')?'<div><strong>'+state.transactions.length+'</strong><small>Transactions</small></div>':'')+'</div><p class="muted">Revision '+revision+' · '+esc(updatedAt?new Date(updatedAt).toLocaleString():'Cloud records ready')+'. Clearing manual dashboard records affects this account across devices. Bank connections and imports are managed separately.</p><div class="settings-actions">'+button('Clear all records','reset','trash','danger-btn')+button('Load sample records','load-demo','reset','secondary')+'</div>',{icon:'finance'})+
 (legacy?panel('Previous browser version','<p class="muted">A dashboard from the older local-only version was found in this browser. It has not been uploaded. Import it only if it belongs to you. Import replaces the current cloud records; export a backup first if needed.</p><div class="settings-actions">'+button('Import previous browser data','import-legacy','upload','primary')+button('Export previous browser data','export-legacy','download','secondary')+button('Remove previous browser copy','remove-legacy','trash','danger-btn')+'</div>',{icon:'info'}):'')+
 (enabled('goals')&&hasTracking()?panel('Goals & targets','<p class="muted">Manage targets for your enabled tracking features.</p>'+button('Edit targets','edit-goals','edit','primary'),{icon:'goals'}):'')+'</div>';
}
function field(label,name,type,value,attrs='',help=''){return '<label>'+esc(label)+'<input type="'+type+'" name="'+name+'" value="'+esc(value??'')+'" '+attrs+'>'+(help?'<small>'+esc(help)+'</small>':'')+'</label>';}
function inputDate(d){return field('Date','date','date',d,'required min="1900-01-01" max="2200-12-31"');}
function textarea(label,name,value,max=500){return '<label>'+esc(label)+'<textarea name="'+name+'" maxlength="'+max+'" rows="3" placeholder="Optional">'+esc(value??'')+'</textarea></label>';}
function captureModalViewport(trigger){
  const saved={page,x:window.scrollX||0,y:window.scrollY||0,tables:[],anchor:null};
  if(typeof app.querySelectorAll!=='function')return saved;
  const tables=Array.from(app.querySelectorAll('[data-finance-table]'));
  saved.tables=tables.map(table=>({scope:table.dataset.financeTable,x:table.scrollLeft,y:table.scrollTop}));
  const row=trigger?.closest?.('[data-finance-row]'),table=row?.closest('[data-finance-table]');
  if(row&&table){
    const rows=Array.from(table.querySelectorAll('[data-finance-row]')),index=rows.indexOf(row);
    const candidates=[row,...rows.slice(index+1),...rows.slice(0,index).reverse()].map(r=>r.dataset.financeRow);
    const top=row.getBoundingClientRect().top;
    saved.anchor={scope:table.dataset.financeTable,candidates,top,relativeTop:top-table.getBoundingClientRect().top,action:trigger.dataset.action};
  }
  return saved;
}
function restoreModalViewport(saved,focus=false){
  if(!saved||saved.page!==page||!state||!account)return;
  let target=null,anchorRow=null,anchorTable=null;
  if(typeof app.querySelectorAll==='function'){
    const tables=Array.from(app.querySelectorAll('[data-finance-table]'));
    for(const position of saved.tables){
      const table=tables.find(t=>t.dataset.financeTable===position.scope);
      if(table){table.scrollLeft=position.x;table.scrollTop=position.y;}
    }
    const anchor=saved.anchor;
    if(anchor){
      anchorTable=tables.find(t=>t.dataset.financeTable===anchor.scope);
      const rows=anchorTable?Array.from(anchorTable.querySelectorAll('[data-finance-row]')):[];
      const byKey=new Map(rows.map(row=>[row.dataset.financeRow,row]));
      anchorRow=anchor.candidates.map(key=>byKey.get(key)).find(Boolean);
      if(anchorRow){
        // Restore the row's position within a scrollable table before positioning the page.
        anchorTable.scrollTop+=anchorRow.getBoundingClientRect().top-anchorTable.getBoundingClientRect().top-anchor.relativeTop;
        const actions=Array.from(anchorRow.querySelectorAll('button[data-action]:not(:disabled)'));
        target=actions.find(button=>button.dataset.action===anchor.action)||actions[0];
      }else if(anchor.scope==='imported')target=app.querySelector('.bank-filter [data-filter="'+bankFilter+'"]');
    }
  }
  if(focus){
    // render() replaces the original button. Never focus a distant page-header action.
    const element=modalFocus?.isConnected?modalFocus:target||app.querySelector('#main');
    element?.focus?.({preventScroll:true});
  }
  const y=anchorRow?window.scrollY+anchorRow.getBoundingClientRect().top-saved.anchor.top:saved.y;
  window.scrollTo({left:saved.x,top:Math.max(0,y),behavior:'instant'});
}
function modal(title,body,submitLabel='Save',submitFn=null,{wide=false, focus='',trigger=null}={}){
  modalFocus=trigger||document.activeElement;
  modalViewport=captureModalViewport(modalFocus);
  dialog.className=wide?'wide':'';
  dialog.innerHTML='<div class="dialog-header"><h2 id="dialog-title">'+esc(title)+'</h2>'+iconBtn('Close dialog','close','close')+'</div><form id="modal-form"><div class="dialog-body">'+body+'<p class="form-error" role="alert" id="form-error"></p></div><div class="dialog-footer">'+button('Cancel','close','','secondary')+'<button type="submit" class="btn primary">'+esc(submitLabel)+'</button></div></form>';
  dialog.querySelector('form').addEventListener('submit',async e=>{
    e.preventDefault();if(syncBusy)return;
    const submit=e.target.querySelector('button[type="submit"]');if(submit)submit.disabled=true;
    try{const result=await submitFn?.(new FormData(e.target));if(result!==false)closeModal(true);}
    catch(err){if(dialog.open)dialog.querySelector('#form-error').textContent=err.message;}
    finally{if(submit)submit.disabled=false;}
  });
  if(!dialog.open)dialog.showModal();
  if(focus)dialog.querySelector('[name="'+focus+'"]')?.focus({preventScroll:true});
}
function closeModal(force=false){if(dialog.open&&(!(syncBusy||bankBusy)||force))dialog.close();}
dialog.addEventListener('cancel',e=>{if(syncBusy||bankBusy)e.preventDefault();});
dialog.addEventListener('close',()=>{restoreModalViewport(modalViewport,true);modalFocus=null;modalViewport=null;});
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});
function readNumber(form,k){const raw=String(form.get(k)??'').trim();if(!raw)return null;const n=Number(raw);if(!Number.isFinite(n))throw Error('Enter a valid number.');return n;}
function dailyModal(kind='',date=selected){
  const d=C.getDay(state,date);
  modal('Log daily metrics','<p class="muted">Edit the selected day. Leave a metric blank to mark it as not logged.</p>'+inputDate(date)+'<div class="form-grid">'+Object.entries(C.METRICS).map(([k,m])=>field(m.label+' ('+m.unit+')',k,'number',d[k],'min="'+m.min+'" max="'+m.max+'" step="'+m.step+'"',k==='sleep'?'Decimal hours: 7.5 = 7 h 30 m.':'')).join('')+'</div>'+textarea('Notes','notes',d.notes,2000),'Save daily log',form=>{
    const date=String(form.get('date'));if(!C.validDate(date))throw Error('Choose a valid date.');
    const record={};for(const k of Object.keys(C.METRICS)){const v=readNumber(form,k);if(v!==null)record[k]=v;}
    const notes=String(form.get('notes')??'').trim();if(notes)record.notes=notes;
    selected=date;return mutate(s=>{if(Object.keys(record).length)s.days[date]=record;else delete s.days[date];},'Daily log saved.');
  },{wide:true,focus:kind});
  // A changed date loads that day's data, avoiding accidental copies or replacement.
  const dateInput=dialog.querySelector('[name="date"]');
  dateInput.addEventListener('change',()=>{if(C.validDate(dateInput.value)){const entry=C.getDay(state,dateInput.value);for(const k of Object.keys(C.METRICS))dialog.querySelector('[name="'+k+'"]').value=entry[k]??'';dialog.querySelector('[name="notes"]').value=entry.notes??'';}});
}
function workoutModal(id=''){
  const existing=state.workouts.find(w=>w.id===id);
  const w=existing??{date:selected,type:'Chest',minutes:45,calories:null,notes:''};
  modal(existing?'Edit workout':'Log workout',inputDate(w.date)+'<label>Workout type<select name="type">'+C.WORKOUTS.map(k=>option(k,k,w.type)).join('')+'</select></label><div class="form-grid">'+field('Duration (minutes)','minutes','number',w.minutes,'required min="1" max="1440" step="1"')+field('Calories (optional)','calories','number',w.calories,'min="0" max="100000" step="1"')+'</div>'+textarea('Notes (exercises, sets, reps)','notes',w.notes),'Save workout',form=>{
    const record={id:existing?.id??C.uid(),date:String(form.get('date')),type:String(form.get('type')),minutes:readNumber(form,'minutes'),calories:readNumber(form,'calories'),notes:String(form.get('notes')??'').trim()};
    if(!C.validDate(record.date))throw Error('Choose a valid date.');
    selected=record.date;return mutate(s=>{s.workouts=s.workouts.filter(x=>x.id!==record.id);s.workouts.push(record);},existing?'Workout updated.':'Workout logged.');
  },{focus:'type'});
}
function transactionModal(type='expense',id='',forceSplit=false,trigger=null){
  const existing=state.transactions.find(t=>t.id===id);
  const t=existing??{date:selected,type:type==='income'?'income':'expense',category:type==='income'?'Salary':'Groceries',amount:null,note:''};
  const chosen=t.parts||forceSplit&&t.type==='expense'?'split':t.category;
  const opts=(type,selected)=> (type==='income'?C.INCOME_CATEGORIES:C.CATEGORIES).map(x=>option(x,x,selected)).join('')+(type==='expense'?option('split','Split payment',selected):'');
  let editor;
  modal(forceSplit||t.parts?'Split payment':existing?'Edit transaction':t.type==='income'?'Add income':'Add expense',inputDate(t.date)+'<div class="form-grid"><label>Transaction type<select name="type">'+option('expense','Expense',t.type)+option('income','Income',t.type)+'</select></label><label>Category<select name="category">'+opts(t.type,chosen)+'</select></label></div>'+field('Original payment ('+currency()+')','amount','number',t.amount,'required min="0.01" max="1000000000" step="0.01"')+textarea('Merchant / note','note',t.note)+splitEditor(t.parts,chosen==='split'),'Save transaction',form=>{
    const kind=String(form.get('type')),category=String(form.get('category')),record={id:existing?.id??C.uid(),date:String(form.get('date')),type:kind,category:category==='split'?'Other':category,amount:readNumber(form,'amount'),note:String(form.get('note')??'').trim()};
    if(!C.validDate(record.date))throw Error('Choose a valid date.');
    if(category==='split'){
      if(kind!=='expense')throw Error('Only expense payments can be split.');
      record.parts=editor.read();
    }
    selected=record.date;return mutate(s=>{s.transactions=s.transactions.filter(x=>x.id!==record.id);s.transactions.push(record);},existing?'Transaction updated.':'Transaction added.');
  },{wide:true,focus:'amount',trigger});
  const amount=dialog.querySelector('[name="amount"]'),category=dialog.querySelector('[name="category"]');
  editor=installSplitEditor(()=>Number(amount.value)||0,currency());
  const toggle=()=>{dialog.querySelector('#split-editor').hidden=category.value!=='split';if(typeof dialog.querySelector('#split-editor').querySelectorAll==='function')editor.update();};
  dialog.querySelector('[name="type"]').addEventListener('change',e=>{category.innerHTML=opts(e.target.value,e.target.value==='income'?'Salary':'Groceries');toggle();});
  category.addEventListener('change',toggle);
  amount.addEventListener('input',()=>editor.update());
}
function goalModal(){
  const labels={steps:'Daily steps',weight:'Target weight (kg)',sleep:'Daily sleep (hours)',water:'Daily water (L)',workouts:'Workout days per week',budget:'Monthly expense budget ('+currency()+')',savings:'Annual net savings target ('+currency()+')'};
  modal('Edit goals & targets','<p class="muted">Set personal tracking targets. These are not health or financial recommendations.</p><div class="form-grid">'+Object.entries(C.GOAL_LIMITS).filter(([k])=>tracking(k)).map(([k,[min,max]])=>field(labels[k],k,'number',state.goals[k],'required min="'+min+'" max="'+max+'" step="'+(['steps','workouts'].includes(k)?1:.01)+'"')).join('')+'</div>','Save targets',form=>mutate(s=>{for(const k of Object.keys(C.GOAL_LIMITS).filter(tracking))s.goals[k]=readNumber(form,k);},'Goals updated.'),{wide:true});
}
function confirmModal(title,description,label,fn){modal(title,'<p>'+esc(description)+'</p>',label,fn);}
function switchPage(p){if(!allowedPage(p))return;page=p;mobileNav=false;render();window.scrollTo({top:0,behavior:'instant'});}
function setDate(d){if(C.validDate(d)){selected=d;render();}else {render();notify('Date is outside the supported range.',true);}}
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Export prepared.');}
function exportJSON(){download('life-analytics-backup-'+today()+'.json',JSON.stringify(state,null,2),'application/json');}
function action(e){
  const el=e.target.closest('[data-action]');if(!el)return;
  const a=el.dataset.action;
  if(a==='reload-cloud'){if(!syncBusy)loadCloud({initial:!state});return;}
  if(a==='logout'){signOut();return;}
  if(!state||!account||syncBusy||bankBusy)return;
  if(!enabled('finance')&&(a.startsWith('bank-')||['transaction','manual-split','delete-transaction'].includes(a)))return;
  if(!enabled('health')&&['daily','workout','delete-workout','metric'].includes(a))return;
  if(a==='edit-goals'&&(!enabled('goals')||!hasTracking()))return;
  switch(a){
    case 'bank-link':openBankLink();break;
    case 'bank-sync':bankAction('sync',el.dataset.id?{itemId:el.dataset.id}:{},'Bank sync finished.');break;
    case 'bank-reconnect':openBankLink(el.dataset.id);break;
    case 'bank-reload':if(!bankBusy){bankBusy=true;refreshBanks().finally(()=>{bankBusy=false;render();});}break;
    case 'bank-disconnect':confirmModal('Disconnect this institution?','Plaid access will be revoked and this institution’s imported records removed from reports. Export imported CSV first if you want a copy. Your manual entries are unchanged.','Disconnect',()=>bankAction('disconnect',{itemId:el.dataset.id},'Bank disconnected.'));break;
    case 'bank-edit':bankEdit(el.dataset.item,el.dataset.id,false,el);break;
    case 'bank-split':bankEdit(el.dataset.item,el.dataset.id,true,el);break;
    case 'manual-split':transactionModal('expense',el.dataset.id,true,el);break;
    case 'bank-filter':bankFilter=el.dataset.filter;bankPage=0;render();break;
    case 'bank-prev':bankPage=Math.max(0,bankPage-1);render();break;
    case 'bank-next':bankPage++;render();break;
    case 'bank-export':download('life-analytics-imported-bank.csv',bankCSV(),'text/csv;charset=utf-8');break;
    case 'navigate':switchPage(el.dataset.page);break;
    case 'toggle-nav':mobileNav=!mobileNav;render();break;
    case 'date-prev':setDate(C.addDays(selected,-1));break;
    case 'date-next':setDate(C.addDays(selected,1));break;
    case 'today':setDate(today());break;
    case 'select-date':setDate(el.dataset.date);break;
    case 'month-prev':setDate(C.addMonths(selected,-1));break;
    case 'month-next':setDate(C.addMonths(selected,1));break;
    case 'period':if(C.PERIODS.includes(el.dataset.period)){period=el.dataset.period;render();}break;
    case 'metric':if(Object.hasOwn(C.METRICS,el.dataset.metric)){chartMetric=el.dataset.metric;render();}break;
    case 'daily':dailyModal(el.dataset.kind,el.dataset.date??selected);break;
    case 'workout':workoutModal(el.dataset.id);break;
    case 'transaction':transactionModal(el.dataset.kind,el.dataset.id,false,el);break;
    case 'edit-goals':goalModal();break;
    case 'close':closeModal();break;
    case 'delete-workout':confirmModal('Delete workout?','This workout will be removed permanently unless you restore a previous backup.','Delete workout',()=>mutate(s=>{s.workouts=s.workouts.filter(x=>x.id!==el.dataset.id);},'Workout deleted.'));break;
    case 'delete-transaction':confirmModal('Delete transaction?','This transaction will be removed permanently unless you restore a previous backup.','Delete transaction',()=>mutate(s=>{s.transactions=s.transactions.filter(x=>x.id!==el.dataset.id);},'Transaction deleted.'));break;
    case 'start-real':confirmModal('Start your real dashboard?','All sample records, including any records added in demo mode, will be removed. Your style and targets stay the same.','Start tracking',()=>replace({...C.blankState(),profile:{...state.profile},goals:{...state.goals}},'Ready to track.'));break;
    case 'reset':confirmModal('Clear all records?','This permanently removes manual daily logs, workouts and transactions in your cloud account. Imported bank records are managed separately in Finances. Export a backup first if you want to retain them.','Clear records',()=>replace({...C.blankState(),profile:{...state.profile},goals:{...state.goals}},'All records cleared.'));break;
    case 'load-demo':confirmModal('Replace with sample records?','Your manual records will be replaced by illustrative demo data. Bank records are unchanged and hidden from demo totals. Export a backup first if needed.','Load sample data',()=>replace({...C.demoState(selected),profile:{...state.profile},goals:{...state.goals}},'Sample records loaded.'));break;
    case 'export-json':exportJSON();break;
    case 'export-draft':if(pendingDraft)download('life-analytics-unsaved-draft-'+today()+'.json',JSON.stringify(pendingDraft,null,2),'application/json');break;
    case 'export-legacy':if(legacy)download('life-analytics-legacy-'+today()+'.json',JSON.stringify(legacy,null,2),'application/json');break;
    case 'import-legacy':if(legacy)confirmModal('Import previous browser data?','This uploads the old browser data to the currently signed-in account and replaces the existing cloud dashboard.','Import to cloud',()=>replace(legacy,'Previous data imported.'));break;
    case 'remove-legacy':if(legacy)confirmModal('Remove previous browser copy?','This removes only the old local browser copy. It does not delete the cloud records.','Remove old copy',()=>{try{localStorage.removeItem(C.KEY);legacy=null;render();notify('Old browser copy removed.');}catch{notify('Could not remove browser copy.',true);return false;}});break;
    case 'export-daily':download('life-analytics-daily.csv',C.dailyCSV(state),'text/csv;charset=utf-8');break;
    case 'export-finance':download('life-analytics-finance.csv',C.financeCSV(financialState()),'text/csv;charset=utf-8');break;
    case 'export-workout':download('life-analytics-workouts.csv',C.workoutCSV(state),'text/csv;charset=utf-8');break;
    case 'import-json':app.querySelector('#import-file')?.click();break;
  }
}
app.addEventListener('click',action);dialog.addEventListener('click',action);
app.addEventListener('change',async e=>{
  const el=e.target;
  if(!state||!account||syncBusy||bankBusy)return;
  if(el.dataset?.feature&&Object.hasOwn(C.FEATURES,el.dataset.feature)){
    el.disabled=true;const k=el.dataset.feature;
    const ok=await mutate(s=>{s.profile.features[k]=Boolean(el.checked);},'Feature preferences updated.');
    if(ok&&k==='finance'){if(enabled(k))await refreshBanks();else clearBank();}
    render();
    return;
  }
  if(el.id==='theme-select')await mutate(s=>{s.profile.theme=el.value;},'Style updated.');
  if(el.id==='selected-date')setDate(el.value);
  if(el.id==='import-file'&&el.files?.[0]){
    try{
      const file=el.files[0];if(file.size>3*1024*1024)throw Error('Backup is too large (maximum 3 MB).');
      const imported=C.validateState(JSON.parse(await file.text()));
      el.value='';
      confirmModal('Restore backup?','This replaces all current cloud records and preferences with the selected backup.','Restore backup',()=>replace(imported,'Backup restored.'));
    }catch(err){el.value='';notify('Import failed: '+err.message,true);}
  }
});
app.addEventListener('submit',async e=>{
  if(e.target.id!=='profile-form'||!state||syncBusy||bankBusy)return;e.preventDefault();
  const form=new FormData(e.target),name=String(form.get('name')??'').trim();
  if(!name){notify('Enter a display name.',true);return;}
  await mutate(s=>{s.profile={...s.profile,name,currency:String(form.get('currency')),theme:String(form.get('theme'))};},'Preferences saved.');
});
// Refresh the account on demand; edits use optimistic concurrency, so a stale
// device can never silently overwrite a newer cloud revision.
loadCloud({initial:true});
