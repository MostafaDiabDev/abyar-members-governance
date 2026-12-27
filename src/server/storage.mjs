import {mkdir,open,readFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
// Private storage adapter: every object is AES-256-GCM encrypted with the storage key as associated data, outside the web root.
// Any future object-store adapter only needs put/get/remove.
export function createStorage({dir,key}){
 const root=path.resolve(dir),file=k=>{if(!/^[0-9a-f-]{36}$/.test(k))throw Error('bad storage key');return path.join(root,k.slice(0,2),k);};
 return {
  async put(data){
   const id=randomUUID(),iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from(id));
   const body=Buffer.concat([c.update(data),c.final()]),target=file(id);await mkdir(path.dirname(target),{recursive:true,mode:0o700});
   const h=await open(target,'wx',0o600);try{await h.writeFile(Buffer.concat([iv,c.getAuthTag(),body]));await h.sync();}finally{await h.close();}
   return id;
  },
  async get(id){const raw=await readFile(file(id)),d=createDecipheriv('aes-256-gcm',key,raw.subarray(0,12));d.setAAD(Buffer.from(id));d.setAuthTag(raw.subarray(12,28));return Buffer.concat([d.update(raw.subarray(28)),d.final()]);},
  async remove(id){await unlink(file(id)).catch(()=>{});}
 };
}
