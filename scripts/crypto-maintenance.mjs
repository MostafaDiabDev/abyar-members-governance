import pg from 'pg';
import {configuredKeyring} from '../src/server/keyring.mjs';
import {filesConfig} from '../src/server/config.mjs';
import {createStorage} from '../src/server/storage.mjs';
import {rotateTotp,maintainFiles} from '../src/server/crypto-maintenance.mjs';

const [mode,...args]=process.argv.slice(2),apply=args.includes('--apply'),targetArg=args.find(x=>x.startsWith('--target-dir='))?.slice(13);
if(!['totp','files-verify','files-rotate','migrate-to-s3','export-local'].includes(mode))throw Error('choose totp | files-verify | files-rotate | migrate-to-s3 | export-local');
if(args.some(a=>a!=='--apply'&&!a.startsWith('--target-dir=')))throw Error('invalid argument');
if(apply&&process.env.MAINTENANCE_CONFIRMED!=='true')throw Error('owner-confirmed offline maintenance required for writes');
if(!process.env.MIGRATION_DATABASE_URL)throw Error('MIGRATION_DATABASE_URL required');
const db=new pg.Client({connectionString:process.env.MIGRATION_DATABASE_URL});await db.connect();
try{
 let result;
 if(mode==='totp')result=await rotateTotp(db,configuredKeyring(process.env,'TOTP'),{apply});
 else{
  const cfg=filesConfig(process.env,configuredKeyring(process.env,'TOTP',{optional:true}));if(!cfg)throw Error('storage unconfigured');
  let source=createStorage(cfg),target=source;
  if(mode==='migrate-to-s3'){
   if(!cfg.s3||!cfg.dir)throw Error('configure hybrid storage with a source directory for migration');
   source=createStorage({...cfg,backend:'local'});target=createStorage({...cfg,backend:'s3'});
  }
  if(mode==='export-local'){
   if(!targetArg)throw Error('--target-dir required');
   target=createStorage({...cfg,backend:'local',dir:targetArg});
  }
  result=await maintainFiles(db,{source,target,mode:mode==='files-rotate'?'rotate':mode==='files-verify'?'verify':'copy',apply:apply&&mode!=='files-verify'});
 }
 console.log(JSON.stringify({mode,applied:apply&&mode!=='files-verify',...result}));
}catch(e){console.error('Maintenance failed; review protected operational logs/configuration and keep all keys. '+(e.code||e.constructor.name));process.exitCode=1;}
finally{await db.end();}
