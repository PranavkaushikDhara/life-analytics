import {readConfig} from './config.js';
import {createRepository} from './repository.js';
import {createGoogleProvider} from './google.js';
import {createHandlers,configResponse} from './handlers.js';
let runtime;
async function getRuntime(){
  if(!runtime){
    runtime=(async()=>{
      const config=readConfig();
      const [{neon},{OAuth2Client}]=await Promise.all([import('@neondatabase/serverless'),import('google-auth-library')]);
      const repository=createRepository(neon(config.databaseUrl));
      const client=new OAuth2Client(config.clientId,config.clientSecret,config.redirectUri);
      return createHandlers({config,repository,google:createGoogleProvider(client,config)});
    })();
    runtime.catch(()=>{runtime=null});
  }
  return runtime;
}
export async function dispatch(name,request){
  try {const handlers=await getRuntime();return await handlers[name](request);}
  catch {return configResponse();}
}
