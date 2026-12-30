import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
export class BankError extends Error {
  constructor(code,message,status=400){super(message);this.code=code;this.status=status;}
}
const text=(v)=>typeof v==='string'?v.trim():'';
export function readPlaidConfig(env=process.env){
  const clientId=text(env.PLAID_CLIENT_ID),secret=text(env.PLAID_SECRET),environment=text(env.PLAID_ENV||'sandbox');
  const encoded=text(env.PLAID_TOKEN_ENCRYPTION_KEY);
  if(!clientId||!secret||!['sandbox','production'].includes(environment)||!/^[a-fA-F0-9]{64}$/.test(encoded))
    return null;
  return {clientId,secret,environment,key:Buffer.from(encoded,'hex'),cronSecret:text(env.CRON_SECRET),base:'https://'+environment+'.plaid.com'};
}
export const hash=v=>createHash('sha256').update(v).digest('hex');
export function encryptToken(token,key,aad){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(aad));
  const encrypted=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);
  return [iv,cipher.getAuthTag(),encrypted].map(b=>b.toString('base64url')).join('.');
}
export function decryptToken(value,key,aad){
  const parts=value.split('.').map(v=>Buffer.from(v,'base64url'));
  if(parts.length!==3||parts[0].length!==12||parts[1].length!==16)throw Error('Invalid encrypted token');
  const decipher=createDecipheriv('aes-256-gcm',key,parts[0]);decipher.setAAD(Buffer.from(aad));decipher.setAuthTag(parts[1]);
  return Buffer.concat([decipher.update(parts[2]),decipher.final()]).toString('utf8');
}
export function createPlaidClient(config,fetcher=fetch){
  return async(path,body)=>{
    let response,data;
    try{
      response=await fetcher(config.base+path,{method:'POST',headers:{'Content-Type':'application/json','PLAID-CLIENT-ID':config.clientId,'PLAID-SECRET':config.secret,'Plaid-Version':'2020-09-14'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
      data=await response.json();
    }catch{throw new BankError('PLAID_UNAVAILABLE','Plaid could not be reached. Try again later.',502);}
    if(!response.ok){
      const code=typeof data?.error_code==='string'&&/^[A-Z0-9_]{1,80}$/.test(data.error_code)?data.error_code:'PLAID_ERROR';
      // Never disclose provider messages, which can contain account details.
      const messages={ITEM_LOGIN_REQUIRED:'Your bank needs you to reconnect.',INVALID_LINK_TOKEN:'The bank connection expired. Start again.',INVALID_PUBLIC_TOKEN:'This bank connection could not be verified. Start again.',PRODUCT_NOT_READY:'The bank is still preparing transactions. Try again later.',INVALID_CONFIGURATION:'Check the Plaid application configuration.',INVALID_API_KEYS:'Verify the Plaid credentials and environment.',UNAUTHORIZED_ENVIRONMENT:'The Plaid account is not approved for this environment.',INVALID_FIELD:'Verify Plaid redirect URI and application settings.'};
      throw new BankError(code,messages[code]||'Plaid request failed ('+code+').',502);
    }
    return data;
  };
}
