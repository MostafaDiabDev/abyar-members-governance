// Runs a command against a throw-away local PostgreSQL cluster (no container, no cloud). Usage: node scripts/pg-test.mjs <command...>
import {execFileSync,spawn} from 'node:child_process';
import {mkdtempSync,rmSync,existsSync,readdirSync,chownSync} from 'node:fs';
import net from 'node:net';import os from 'node:os';import path from 'node:path';
const base='/usr/lib/postgresql',bin=process.env.PG_BIN||(existsSync(base)?path.join(base,readdirSync(base).sort((a,b)=>b-a)[0],'bin'):null);
if(!bin)throw Error('PostgreSQL server binaries not found; set PG_BIN');
const root=process.getuid?.()===0,dir=mkdtempSync(path.join(os.tmpdir(),'abyar-pg-'));
if(root){const [uid,gid]=['-u','-g'].map(f=>+execFileSync('id',[f,'postgres']));chownSync(dir,uid,gid);}
const run=(cmd,args)=>root?execFileSync('runuser',['-u','postgres','--',path.join(bin,cmd),...args],{cwd:dir,stdio:['ignore','ignore','inherit']}):execFileSync(path.join(bin,cmd),args,{cwd:dir,stdio:['ignore','ignore','inherit']});
const port=await new Promise(r=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});});
const data=path.join(dir,'data');let code=1;
try{
 run('initdb',['-D',data,'-U','postgres','-A','trust','-E','UTF8','--locale=C']);
 run('pg_ctl',['-D',data,'-w','-l',path.join(dir,'log'),'-o',`-p ${port} -k ${dir} -c listen_addresses=127.0.0.1 -c fsync=off`,'start']);
 const [cmd,...args]=process.argv.slice(2),child=spawn(cmd,args,{stdio:'inherit',env:{...process.env,PG_BIN:bin,TEST_PG_URL:`postgres://postgres@127.0.0.1:${port}/postgres`}});
 for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>child.kill(s));
 code=await new Promise(r=>child.on('exit',c=>r(c??1)));
}finally{try{run('pg_ctl',['-D',data,'-m','immediate','stop']);}catch{}rmSync(dir,{recursive:true,force:true});}
process.exitCode=code;
