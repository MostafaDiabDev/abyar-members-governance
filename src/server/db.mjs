import pg from 'pg';
import {requireHostingStage,requireRoleURL} from './hosting.mjs';
import {log} from './log.mjs';
let pool;
export function database() {
 if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing');
 if(process.env.NODE_ENV==='production')requireRoleURL(process.env.DATABASE_URL,'abyar_app',{tls:!requireHostingStage().localTest});
 pool ??= new pg.Pool({connectionString:process.env.DATABASE_URL, max:10,connectionTimeoutMillis:5000, idleTimeoutMillis:30000,statement_timeout:15000,idle_in_transaction_session_timeout:30000});
 pool.listenerCount('error')||pool.on('error',e=>log('db.pool_error',{kind:e.code||'connection'}));
 return {async tx(fn) {
  const c=await pool.connect();
  try {await c.query('BEGIN'); await c.query("SET LOCAL search_path=portal,pg_catalog"); const result=await fn(c); await c.query('COMMIT'); return result;}
  catch(err){await c.query('ROLLBACK').catch(()=>{}); throw err;} finally{c.release();}
 }};
}
