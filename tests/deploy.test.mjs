import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,copyFile,mkdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
test('VPS health and backup-cycle fail safely, check approval and never restart after failed backup (mocked Docker/curl)',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'abyar-ops-'));
 try{
  await mkdir(path.join(dir,'config'));await mkdir(path.join(dir,'bin'));await copyFile(new URL('../deploy/vps.sh',import.meta.url),path.join(dir,'vps.sh'));
  const configure=async(stage,host,approved)=>{
   await writeFile(path.join(dir,'config/edge.env'),'ABYAR_HOST='+host+'\n');
   for(const kind of ['web','worker','owner']) await writeFile(path.join(dir,'config',kind+'.env'),'APP_STAGE='+stage+'\nAPP_ORIGIN=https://'+host+'\nPRODUCTION_APPROVED='+approved+'\n');
  };
  await configure('staging','staging.example.com','false');
  await writeFile(path.join(dir,'bin/docker'),[
   '#!/bin/bash','echo "docker $*" >> "$TRACE"','if [ "$1" = inspect ]; then',' case "$4" in',
   " edge) echo 'running none';;",' worker) echo "running $WORKER_STATE";;'," *) echo 'running healthy';;",' esac',
   'elif [ "$1" = compose ]; then',' shift 3',' if [ "$1" = ps ]; then echo "$3"; fi',
   ' if [[ "$*" == *scripts/backup.sh* && "$FAIL_BACKUP" = 1 ]]; then exit 1; fi','fi','exit 0',''
  ].join('\n'),{mode:0o700});
  await writeFile(path.join(dir,'bin/curl'),['#!/bin/bash','echo "curl $*" >> "$TRACE"','if [ "$FAIL_HTTP" = 1 ]; then exit 22; fi',"echo '{\"ok\":true}'",''].join('\n'),{mode:0o700});
  const trace=path.join(dir,'trace'),run=(args,env={})=>spawnSync('bash',[path.join(dir,'vps.sh'),...args],{encoding:'utf8',env:{...process.env,PATH:path.join(dir,'bin')+':'+process.env.PATH,TRACE:trace,WORKER_STATE:'healthy',FAIL_BACKUP:'0',FAIL_HTTP:'0',...env}});
  const log=()=>readFile(trace,'utf8');
  assert.equal(run(['health']).status,0);
  assert.match(await log(),/curl .*https:\/\/staging.example.com\/api\/health/);
  assert.notEqual(run(['health'],{WORKER_STATE:'unhealthy'}).status,0);
  assert.notEqual(run(['health'],{FAIL_HTTP:'1'}).status,0);
  await writeFile(trace,'');
  assert.notEqual(run(['backup-cycle']).status,0);assert.equal(await log(),'');
  assert.notEqual(run(['backup-cycle','--approved-window'],{WORKER_STATE:'unhealthy'}).status,0);assert.doesNotMatch(await log(),/stop edge/);
  await writeFile(trace,'');
  assert.notEqual(run(['backup-cycle','--approved-window'],{FAIL_BACKUP:'1'}).status,0);assert.match(await log(),/stop edge web worker/);assert.doesNotMatch(await log(),/up -d/);
  await writeFile(trace,'');
  assert.equal(run(['backup-cycle','--approved-window']).status,0);
  assert.match(await log(),/stop edge web worker[\s\S]*scripts\/backup.sh[\s\S]*up -d edge/);
  // A production plan must not reach compose without explicit flags AND evidence.
  await configure('production','portal.example.com','false');await writeFile(trace,'');
  for(const cmd of [['prepare'],['bootstrap'],['start'],['upgrade','--approved'],['backup-cycle','--approved-window']]) assert.notEqual(run(cmd).status,0);
  assert.equal(await log(),'');
  await configure('production','portal.example.com','true');
  const blocked=run(['start']);assert.notEqual(blocked.status,0);assert.match(blocked.stderr,/private release evidence required/);
  assert.equal(await log(),'');
  await writeFile(path.join(dir,'config/worker.env'),'APP_STAGE=staging\nAPP_ORIGIN=https://portal.example.com\nPRODUCTION_APPROVED=true\n');
  assert.notEqual(run(['start']).status,0);assert.equal(await log(),'');
  await configure('staging','staging.example.com','true');
  assert.notEqual(run(['start']).status,0);assert.equal(await log(),'');
 }finally{await rm(dir,{recursive:true,force:true});}
});
