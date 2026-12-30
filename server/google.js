import { createHash } from 'node:crypto';
export function createGoogleProvider(client,config){
  return {
    authorizationUrl({state,nonce,verifier}){
      const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search=new URLSearchParams({
        client_id:config.clientId,redirect_uri:config.redirectUri,response_type:'code',
        scope:'openid email profile',state,nonce,prompt:'select_account',
        code_challenge:createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method:'S256'
      }).toString();
      return url.toString();
    },
    async exchange(code,verifier,nonce){
      const {tokens}=await client.getToken({code,codeVerifier:verifier,redirect_uri:config.redirectUri});
      if(!tokens.id_token)throw Error('Missing ID token');
      const ticket=await client.verifyIdToken({idToken:tokens.id_token,audience:config.clientId});
      const claim=ticket.getPayload();
      if(!claim||claim.nonce!==nonce||claim.email_verified!==true||typeof claim.sub!=='string'||!claim.sub||claim.sub.length>255||
          typeof claim.email!=='string'||!claim.email||claim.email.length>320)
        throw Error('Invalid Google identity');
      const name=(typeof claim.name==='string'?claim.name.trim().slice(0,80):'')||claim.email.split('@')[0].slice(0,80)||'My dashboard';
      return {sub:claim.sub,email:claim.email.trim().toLowerCase(),name};
    }
  };
}
