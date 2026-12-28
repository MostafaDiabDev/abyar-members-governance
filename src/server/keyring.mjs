import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

// IDs are non-secret; the keys themselves live only in an approved secret manager.
const ID=/^[a-zA-Z0-9_-]{1,32}$/;
const MAGIC=Buffer.from('ABYAR\x00GCM\x01','binary');
const MAX_KEYS=16;
function keyBytes(value){
 if(Buffer.isBuffer(value)&&value.length===32)return Buffer.from(value);
 if(typeof value!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(value))throw Error('invalid encryption key (expected base64 of 32 bytes)');
 const key=Buffer.from(value,'base64');
 if(key.length!==32||key.toString('base64')!==value)throw Error('invalid encryption key (expected canonical base64)');
 return key;
}
export function makeKeyring({active,keys,legacy}){
 if(!keys||typeof keys!=='object'||Array.isArray(keys))throw Error('invalid encryption keyring');
 const entries=Object.entries(keys);
 if(entries.length>MAX_KEYS)throw Error('too many encryption keys');
 const map=new Map();
 for(const [id,value] of entries){if(!ID.test(id))throw Error('invalid encryption key id');map.set(id,keyBytes(value));}
 if(legacy!==undefined&&legacy!==null){
  const key=keyBytes(legacy);
  if(map.has('legacy')&&!map.get('legacy').equals(key))throw Error('conflicting legacy key');
  map.set('legacy',key);
 }
 if(!ID.test(active||'')||!map.has(active))throw Error('active encryption key not found');
 // Duplicate IDs with the same secret are ambiguous during retirement and provide no real rotation.
 const values=new Set([...map.values()].map(k=>k.toString('base64')));
 if(values.size!==map.size)throw Error('duplicate encryption key material');
 return Object.freeze({active,keys:map});
}
export function asKeyring(key){
 return Buffer.isBuffer(key)?makeKeyring({active:'legacy',keys:{},legacy:key}):key;
}
export function configuredKeyring(env,prefix,{optional=false}={}){
 const raw=env[prefix+'_KEYRING'],legacy=env[prefix+'_ENCRYPTION_KEY']||undefined,active=env[prefix+'_ACTIVE_KEY_ID'];
 if(!raw&&!legacy&&!active){if(optional)return null;throw Error(prefix+' encryption key required');}
 let keys={};
 if(raw){try{keys=JSON.parse(raw);}catch{throw Error(prefix+' invalid keyring JSON');}if(!active)throw Error(prefix+' active key id required');}
 return makeKeyring({active:active||'legacy',keys,legacy});
}
export function distinctKeyrings(a,b){
 if(!a||!b)return true;
 return ![...a.keys.values()].some(x=>[...b.keys.values()].some(y=>x.equals(y)));
}
function aad(domain,subject,id){return Buffer.from(JSON.stringify(['abyar-gcm-v1',domain,subject,id]));}
// Versioned binary format: magic, key-id length, key ID, IV, tag, ciphertext.
// The key ID, domain and stable object/member ID are authenticated, not merely labels.
export function seal(data,ring,domain,subject){
 const r=asKeyring(ring),id=r.active,label=Buffer.from(id),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',r.keys.get(id),iv);
 cipher.setAAD(aad(domain,subject,id));const body=Buffer.concat([cipher.update(data),cipher.final()]);
 return Buffer.concat([MAGIC,Buffer.from([label.length]),label,iv,cipher.getAuthTag(),body]);
}
export function openEnvelope(raw,ring,domain,subject,{legacy=false}={}){
 const r=asKeyring(ring);
 if(!Buffer.isBuffer(raw))raw=Buffer.from(raw);
 if(!raw.subarray(0,MAGIC.length).equals(MAGIC)){
  if(!legacy||raw.length<28||!r.keys.has('legacy'))throw Error('unknown encryption format or unavailable legacy key');
  const d=createDecipheriv('aes-256-gcm',r.keys.get('legacy'),raw.subarray(0,12));
  d.setAAD(Buffer.from(subject));d.setAuthTag(raw.subarray(12,28));
  return {data:Buffer.concat([d.update(raw.subarray(28)),d.final()]),keyId:'legacy',version:0};
 }
 const n=raw[MAGIC.length],start=MAGIC.length+1,end=start+n;
 if(!n||n>32||raw.length<end+28)throw Error('invalid encryption envelope');
 const id=raw.subarray(start,end).toString('ascii');
 if(!ID.test(id)||!r.keys.has(id))throw Error('unavailable encryption key version');
 const d=createDecipheriv('aes-256-gcm',r.keys.get(id),raw.subarray(end,end+12));
 d.setAAD(aad(domain,subject,id));d.setAuthTag(raw.subarray(end+12,end+28));
 return {data:Buffer.concat([d.update(raw.subarray(end+28)),d.final()]),keyId:id,version:1};
}
