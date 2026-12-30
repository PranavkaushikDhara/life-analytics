import {CATEGORIES,INCOME_CATEGORIES,validDate,round,validParts,expenseCategory,cleanParts} from '../src/core.js';
const safe=(v,n=150)=>typeof v==='string'?v.slice(0,n):'';
export const merchantKey=t=>(t.merchant||t.name||'').toLowerCase().trim().replace(/\s+/g,' ').slice(0,150);
export const direction=t=>t.amount>0?'out':'in';
export function normalizeAccount(a){return {id:safe(a.account_id),name:safe(a.name),mask:safe(a.mask,4),type:safe(a.type,40),subtype:safe(a.subtype,60)};}
export function normalizeTransaction(t){
  if(!t||!safe(t.transaction_id)||!safe(t.account_id)||!validDate(t.date)||typeof t.amount!=='number'||!Number.isFinite(t.amount)||Math.abs(t.amount)>1e9)throw Error('Invalid transaction from provider');
  return {id:safe(t.transaction_id),accountId:safe(t.account_id),date:t.date,amount:round(t.amount),currency:safe(t.iso_currency_code||t.unofficial_currency_code||'UNKNOWN',20),name:safe(t.name),merchant:safe(t.merchant_name),pending:Boolean(t.pending),pendingId:safe(t.pending_transaction_id),primary:safe(t.personal_finance_category?.primary,80),detailed:safe(t.personal_finance_category?.detailed,100),confidence:safe(t.personal_finance_category?.confidence_level,30)};
}
export function validClassification(c){
  if(!c||!['expense','income','exclude'].includes(c.type))return false;
  return c.type==='exclude'||(c.type==='expense'?CATEGORIES.includes(expenseCategory(c.category)):INCOME_CATEGORIES.includes(c.category));
}
export function autoCategory(t){
  const p=t.primary,d=t.detailed,m=merchantKey(t);
  const out=t.amount>0;
  const result=(type,category,review=false)=>({type,category,review});
  if(!t.amount||p.startsWith('TRANSFER')||d==='LOAN_PAYMENTS_CREDIT_CARD_PAYMENT'||d.includes('CREDIT_CARD_PAYMENT')||/credit card payment|payment thank you|online payment thank|autopay payment/.test(m))return result('exclude','Transfer / repayment',true);
  if(p==='INCOME')return result(out?'exclude':'income',out?'Review':d==='INCOME_WAGES'?'Salary':'Other income',out||d!=='INCOME_WAGES');
  // Negative amounts in spending categories are refunds, reducing expenses, not new income.
  const expense=(category,review=false)=>result('expense',category,review);
  if(p==='RENT_AND_UTILITIES'||d.startsWith('RENT_AND_UTILITIES_')||/\brent payment\b|electric cooperative|electric utility|verizon|t-mobile|at&t wireless/.test(m))return expense('Rent + Utilities');
  if(/AUTO|CAR_|GAS_STATIONS|TRANSPORTATION_GAS$|PARKING|TOLLS/.test(d)||/toyota financial/.test(m))return expense('Car');
  if(/GROCERIES/.test(d)||/costco|kroger|aldi/.test(m))return expense('Groceries',!/GROCERIES/.test(d));
  if(p==='FOOD_AND_DRINK')return expense('Dining');
  if(p==='MEDICAL')return expense('Health');
  // The Transactions product does not prove recurrence. Flag subscription-like names for review;
  // manual overrides and remembered merchant rules still take priority.
  const details=(m+' '+String(t.name||'').toLowerCase());
  if(/\b(?:subscriptions?|netflix|spotify|hulu|disney\s*(?:\+|plus)|youtube\s+(?:premium|tv)|apple\s+music|icloud|chatgpt|microsoft\s+365)\b|\bdisney\s*\+/.test(details))return expense('Subscriptions',true);
  if(p==='PERSONAL_CARE')return expense('Self care',true);
  if(p==='TRAVEL')return expense('Travel');
  if(p==='HOME_IMPROVEMENT'||/FURNITURE|HOME_IMPROVEMENT|HOUSEHOLD|HOME_GOODS/.test(d))return expense('Household');
  if(p==='GENERAL_MERCHANDISE')return expense('Shopping',true);
  if(p==='ENTERTAINMENT')return expense('Luxury',true);
  if(!out)return result('exclude','Review incoming payment',true);
  return expense('Other',true);
}
export function validSplit(c,t){
  return c?.type==='expense'&&validParts(c.parts,t.amount);
}
export function classify(t,override,rule){
  if(validSplit(override,t)&&!t.pending)return {...t,type:'expense',category:'Split',classification:{...override,category:expenseCategory(override.category),parts:cleanParts(override.parts)},parts:cleanParts(override.parts),review:false,source:'manual'};
  const brokenSplit=Boolean(override?.parts);
  if(brokenSplit)override=null;
  const chosen=validClassification(override)?override:validClassification(rule)?rule:autoCategory(t);
  const c=chosen.type==='expense'?{...chosen,category:expenseCategory(chosen.category)}:chosen;
  // Never count pending or zero-value transactions. Permission to exclude can be overridden explicitly.
  const review=override||rule?false:Boolean(brokenSplit||c.review||['LOW','UNKNOWN','MEDIUM',''].includes(t.confidence));
  const effective=t.pending||!t.amount?'exclude':c.type;
  return {...t,type:effective,category:c.type==='exclude'?'Excluded':c.category,classification:{type:c.type,category:c.type==='exclude'?'':c.category},review:!t.pending&&review,source:override?'manual':rule?'rule':'automatic'};
}
