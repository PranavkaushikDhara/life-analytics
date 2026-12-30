import { blankState,validateState } from '../src/core.js';
export function createRepository(sql){
  return {
    async createAttempt(attempt){
      await sql`DELETE FROM la_oauth_attempts WHERE expires_at <= now()`;
      await sql`INSERT INTO la_oauth_attempts (state_hash,browser_hash,nonce,code_verifier,expires_at)
        VALUES (${attempt.stateHash},${attempt.browserHash},${attempt.nonce},${attempt.verifier},${attempt.expiresAt})`;
    },
    async consumeAttempt(stateHash,browserHash){
      // Atomic one-time consumption prevents replay and correlates the browser.
      const rows=await sql`DELETE FROM la_oauth_attempts
        WHERE state_hash=${stateHash} AND browser_hash=${browserHash} AND expires_at>now()
        RETURNING nonce,code_verifier`;
      return rows[0]?{nonce:rows[0].nonce,verifier:rows[0].code_verifier}:null;
    },
    async createSession(user,tokenHash,expiresAt){
      await sql`INSERT INTO la_users (google_sub,email,display_name)
        VALUES (${user.sub},${user.email},${user.name})
        ON CONFLICT (google_sub) DO UPDATE SET email=EXCLUDED.email,display_name=EXCLUDED.display_name,last_login_at=now()`;
      await sql`DELETE FROM la_sessions WHERE expires_at <= now()`;
      await sql`INSERT INTO la_sessions (token_hash,google_sub,expires_at) VALUES (${tokenHash},${user.sub},${expiresAt})`;
    },
    async findSession(tokenHash){
      const rows=await sql`SELECT u.google_sub,u.email,u.display_name FROM la_sessions s
        JOIN la_users u ON u.google_sub=s.google_sub
        WHERE s.token_hash=${tokenHash} AND s.expires_at>now()`;
      const row=rows[0];
      return row?{sub:row.google_sub,email:row.email,name:row.display_name}:null;
    },
    async deleteSession(tokenHash){
      await sql`DELETE FROM la_sessions WHERE token_hash=${tokenHash}`;
    },
    async getDashboard(user){
      // Insert only if the account has never had a dashboard. Existing state
      // is never replaced by the initial default.
      const initial=blankState();
      initial.profile.name=user.name||'My dashboard';
      await sql`INSERT INTO la_dashboards(google_sub,state) VALUES (${user.sub},${JSON.stringify(initial)}::jsonb)
        ON CONFLICT (google_sub) DO NOTHING`;
      const rows=await sql`SELECT state,revision,updated_at FROM la_dashboards WHERE google_sub=${user.sub}`;
      const row=rows[0];
      if(!row)throw Error('Dashboard not initialized');
      return {state:validateState(row.state),revision:row.revision,updatedAt:row.updated_at};
    },
    async saveDashboard(user,next,revision){
      // The authenticated subject is server-derived, never accepted from a client body.
      const rows=await sql`UPDATE la_dashboards SET state=${JSON.stringify(next)}::jsonb,revision=revision+1,updated_at=now()
        WHERE google_sub=${user.sub} AND revision=${revision}
        RETURNING revision,updated_at`;
      return rows[0]?{revision:rows[0].revision,updatedAt:rows[0].updated_at}:null;
    }
  };
}
