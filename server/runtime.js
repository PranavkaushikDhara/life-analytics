import {readConfig} from './config.js';
import {createRepository} from './repository.js';
import {createGoogleProvider} from './google.js';
import {createHandlers,configResponse} from './handlers.js';
import {readPlaidConfig,createPlaidClient} from './plaid.js';
import {createBankRepository} from './bank-repository.js';
import {createBankService} from './bank-service.js';
import {createBankHandlers} from './bank-handlers.js';
let runtime;
async function getRuntime(){
  if(!runtime){
    runtime=(async()=>{
      const config=readConfig();
      const [{neon},{OAuth2Client}]=await Promise.all([import('@neondatabase/serverless'),import('google-auth-library')]);
      const sql=neon(config.databaseUrl),repository=createRepository(sql);
      const client=new OAuth2Client(config.clientId,config.clientSecret,config.redirectUri);
      const handlers=createHandlers({config,repository,google:createGoogleProvider(client,config)});
      const pc=readPlaidConfig(),service=pc?createBankService({config:pc,origin:config.origin,repo:createBankRepository(sql),plaid:createPlaidClient(pc),allowedEmails:config.allowedEmails}):null;
      return {...handlers,...createBankHandlers({service,auth:handlers.authenticate,origin:config.origin})};
    })();
    runtime.catch(()=>{runtime=null});
  }
  return runtime;
}
export async function dispatch(name,request){
  try {const handlers=await getRuntime();return await handlers[name](request);}
  catch {return configResponse();}
}
