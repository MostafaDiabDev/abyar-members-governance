import pg from 'pg';
let pool;
export function database() {
 if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing');
 pool ??= new pg.Pool({connectionString:process.env.DATABASE_URL, max:10,connectionTimeoutMillis:5000, idleTimeoutMillis:30000});
 return {async tx(fn) {
  const c=await pool.connect();
  try {await c.query('BEGIN'); await c.query("SET LOCAL search_path=portal,pg_catalog"); const result=await fn(c); await c.query('COMMIT'); return result;}
  catch(err){await c.query('ROLLBACK'); throw err;} finally{c.release();}
 }};
}
