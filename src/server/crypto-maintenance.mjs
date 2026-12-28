import {rotateSecret,readSecret} from './totp.mjs';

// Used by an offline operator with the schema owner login, never an application route.
// TOTP rotation is one transaction. The caller must stop the web/worker during rotation.
export async function rotateTotp(client,key,{apply=false}={}){
 await client.query('BEGIN');
 let count=0,rotated=0;
 try{
  for(const [table,id,column] of [['members','id','totp_secret'],['totp_enrollments','member_id','encrypted_secret']]){
   const rows=(await client.query(`SELECT ${id} AS member_id,${column} AS ciphertext FROM portal.${table} WHERE ${column} IS NOT NULL FOR NO KEY UPDATE`)).rows;
   for(const row of rows){
    count++;readSecret(row.ciphertext,key,row.member_id);
    const next=rotateSecret(row.ciphertext,key,row.member_id);
    if(next!==row.ciphertext){rotated++;if(apply)await client.query(`UPDATE portal.${table} SET ${column}=$2 WHERE ${id}=$1`,[row.member_id,next]);}
   }
  }
  await client.query(apply?'COMMIT':'ROLLBACK');
  return {checked:count,rotationNeeded:rotated,rotated:apply?rotated:0};
 }catch(e){await client.query('ROLLBACK');throw e;}
}
export async function maintainFiles(client,{source,target=source,mode='verify',apply=false}){
 const rows=(await client.query('SELECT storage_key,sha256 FROM portal.document_versions ORDER BY id')).rows;
 // Preflight the entire source before changes. A missing retired key or altered object must fail closed.
 const keys=Object.create(null);for(const f of rows){const v=await source.verify(f.storage_key,f.sha256);keys[v.keyId]=(keys[v.keyId]||0)+1;}
 let changed=0;
 if(apply){
  if(!['rotate','copy'].includes(mode))throw Error('invalid file maintenance mode');
  for(const f of rows){
   if(mode==='rotate'){if(await source.rotate(f.storage_key,f.sha256))changed++;}
   else{await target.copyFrom(source,f.storage_key,f.sha256);changed++;}
  }
 }
 return {checked:rows.length,keys,processed:changed};
}
