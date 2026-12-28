// Run in the actual service context before exposing the reverse proxy.
import pg from 'pg';
import {requireHostingStage,requireRoleURL,verifyHostingRole} from '../src/server/hosting.mjs';
import {config} from '../src/server/config.mjs';
import {createScanner} from '../src/server/scanner.mjs';
import {access,stat} from 'node:fs/promises';
import {constants} from 'node:fs';
const mode=process.argv[2];
const roles={web:['DATABASE_URL','abyar_app'],worker:['WORKER_DATABASE_URL','abyar_worker'],owner:['MIGRATION_DATABASE_URL','abyar_owner']};
async function main(){
 if(!Object.hasOwn(roles,mode))throw Error('Choose web, worker or owner');
 const {localTest}=requireHostingStage();
 const [variable,role]=roles[mode],url=process.env[variable];requireRoleURL(url,role,{tls:!localTest});
 if(mode==='web'){
  const cfg=config();
  if(!cfg.files||!cfg.files.clamHost)throw Error('Private storage and scanner required for hosting');
  if(cfg.files.backend!=='s3'){
   if(!(await stat(cfg.files.dir)).isDirectory())throw Error('Private storage directory required');
   await access(cfg.files.dir,constants.R_OK|constants.W_OK);
  }
  if(await createScanner(cfg.files).scan(Buffer.from('ABYAR staging readiness: harmless test text'))!=='clean')throw Error('Scanner not ready');
 }else if(mode==='worker'){const {emailTransportConfig}=await import('../src/server/email-transport.mjs');emailTransportConfig();}
 const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:8000});await db.connect();
 try{await verifyHostingRole((s,p)=>db.query(s,p),role,{tls:!localTest,schema:!process.argv.includes('--before-migration')});}
 finally{await db.end();}
 console.log('Hosting check passed: '+mode+' (no delivery attempted)');
}
main().catch(()=>{console.error('Hosting check failed: check role, TLS, schema, scanner and service configuration. No secret values shown.');process.exitCode=1;});
