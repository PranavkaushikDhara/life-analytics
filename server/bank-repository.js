export function createBankRepository(sql){
  return {
    async list(sub,env){return sql`SELECT * FROM la_bank_items WHERE google_sub=${sub} AND environment=${env} ORDER BY created_at`;},
    async all(env){return sql`SELECT i.*,u.email FROM la_bank_items i JOIN la_users u ON u.google_sub=i.google_sub WHERE i.environment=${env} ORDER BY i.last_sync_at NULLS FIRST LIMIT 100`;},
    async item(sub,env,id){const r=await sql`SELECT * FROM la_bank_items WHERE id=${id} AND google_sub=${sub} AND environment=${env}`;return r[0]||null;},
    async flow(sub,env,hash,reconnect){await sql`DELETE FROM la_bank_flows WHERE expires_at<=now()`;await sql`INSERT INTO la_bank_flows(id_hash,google_sub,environment,reconnect_item,expires_at) VALUES (${hash},${sub},${env},${reconnect},now()+interval '4 hours')`;},
    async consumeFlow(sub,env,hash){const r=await sql`DELETE FROM la_bank_flows WHERE id_hash=${hash} AND google_sub=${sub} AND environment=${env} AND expires_at>now() RETURNING reconnect_item`;return r[0]||null;},
    async hasPlaidItem(env,id){const r=await sql`SELECT id FROM la_bank_items WHERE environment=${env} AND plaid_item_id=${id}`;return !!r.length;},
    async add(item){const r=await sql`INSERT INTO la_bank_items(id,google_sub,environment,plaid_item_id,institution_id,institution_name,encrypted_token,accounts) VALUES (${item.id},${item.sub},${item.env},${item.plaidId},${item.institutionId},${item.name},${item.encrypted},${JSON.stringify(item.accounts)}::jsonb) ON CONFLICT DO NOTHING RETURNING id`;return !!r.length;},
    async sync(item,accounts,tx,cursor){const r=await sql`UPDATE la_bank_items SET accounts=${JSON.stringify(accounts)}::jsonb,transactions=${JSON.stringify(tx)}::jsonb,cursor=${cursor},revision=revision+1,last_sync_at=now(),sync_error=NULL WHERE id=${item.id} AND google_sub=${item.google_sub} AND environment=${item.environment} AND revision=${item.revision} RETURNING id`;return !!r.length;},
    async error(item,code){await sql`UPDATE la_bank_items SET sync_error=${code} WHERE id=${item.id} AND google_sub=${item.google_sub} AND environment=${item.environment} AND revision=${item.revision}`;},
    async override(item,next){const r=await sql`UPDATE la_bank_items SET overrides=${JSON.stringify(next)}::jsonb,revision=revision+1 WHERE id=${item.id} AND google_sub=${item.google_sub} AND environment=${item.environment} AND revision=${item.revision} RETURNING id`;return !!r.length;},
    async rules(sub,env){return sql`SELECT merchant_key,direction,classification FROM la_bank_rules WHERE google_sub=${sub} AND environment=${env}`;},
    async rule(sub,env,merchant,direction,classification){await sql`INSERT INTO la_bank_rules(google_sub,environment,merchant_key,direction,classification) VALUES (${sub},${env},${merchant},${direction},${JSON.stringify(classification)}::jsonb) ON CONFLICT (google_sub,environment,merchant_key,direction) DO UPDATE SET classification=EXCLUDED.classification`;},
    async remove(sub,env,id){await sql`DELETE FROM la_bank_items WHERE id=${id} AND google_sub=${sub} AND environment=${env}`;},
  };
}
