import {readFile} from 'node:fs/promises';
import {neon} from '@neondatabase/serverless';
const url=process.env.DATABASE_URL||process.env.POSTGRES_URL;
if(!url){console.error('Set DATABASE_URL in .env.local or your environment.');process.exit(1);}
const sql=neon(url);
try{
  // Statements come only from the checked-in migration, never from user input.
  const text=(await readFile(new URL('./schema.sql',import.meta.url),'utf8')).replace(/^--.*$/gm,'');
  const statements=text.split(';').map(x=>x.trim()).filter(Boolean);
  await sql.transaction(statements.map(statement=>sql.query(statement,[])));
  console.log('Life Analytics database schema is ready.');
}catch{
  console.error('Migration failed. Check the database connection and table permissions. No credentials are printed.');
  process.exitCode=1;
}
