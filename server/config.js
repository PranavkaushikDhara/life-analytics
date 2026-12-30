export class ConfigError extends Error {}
export function readConfig(env=process.env){
  const raw=String(env.APP_URL??'').trim();
  let url;
  try {url=new URL(raw);}catch{throw new ConfigError('APP_URL is missing or invalid.');}
  const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if((url.protocol!=='https:'&&!(local&&url.protocol==='http:'))||url.username||url.password||url.pathname!=='/'||url.search||url.hash)
    throw new ConfigError('APP_URL must be an HTTPS origin, or local HTTP for development.');
  const allowed=String(env.ALLOWED_GOOGLE_EMAILS??'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(!allowed.length||allowed.some(x=>!/^\S+@\S+\.\S+$/.test(x)))throw new ConfigError('ALLOWED_GOOGLE_EMAILS must contain approved Google account emails.');
  const clientId=String(env.GOOGLE_CLIENT_ID??'').trim(),clientSecret=String(env.GOOGLE_CLIENT_SECRET??'').trim();
  if(!clientId||!clientSecret)throw new ConfigError('Google OAuth credentials are missing.');
  const databaseUrl=String(env.DATABASE_URL||env.POSTGRES_URL||'').trim();
  if(!databaseUrl)throw new ConfigError('DATABASE_URL is missing.');
  let db;
  try{db=new URL(databaseUrl);}catch{throw new ConfigError('DATABASE_URL is invalid.');}
  if(!['postgres:','postgresql:'].includes(db.protocol)||!db.hostname)throw new ConfigError('DATABASE_URL is invalid.');
  return Object.freeze({
    origin:url.origin,redirectUri:url.origin+'/api/auth/callback',secure:url.protocol==='https:',
    clientId,clientSecret,databaseUrl,allowedEmails:new Set(allowed),
    sessionCookie:url.protocol==='https:'?'__Host-life_analytics_session':'life_analytics_session_dev',
    flowCookie:url.protocol==='https:'?'__Host-life_analytics_oauth':'life_analytics_oauth_dev'
  });
}
