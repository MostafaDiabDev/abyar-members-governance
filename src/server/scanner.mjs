import net from 'node:net';
// ClamAV INSTREAM client. Returns clean | infected | pending. No scanner or any error means "pending": the file stays quarantined.
export function createScanner({clamHost,clamPort}){
 return {async scan(data){
  if(!clamHost)return 'pending';
  try{
   const reply=await new Promise((resolve,reject)=>{
    const s=net.createConnection({host:clamHost,port:clamPort});let out='';
    s.setTimeout(20000,()=>s.destroy(Error('timeout')));s.on('error',reject);s.on('data',d=>{out+=d;});s.on('close',()=>resolve(out));
    s.on('connect',()=>{s.write('zINSTREAM\0');for(let i=0;i<data.length;i+=65536){const part=data.subarray(i,i+65536),n=Buffer.alloc(4);n.writeUInt32BE(part.length);s.write(n);s.write(part);}s.write(Buffer.alloc(4));});
   });
   const text=reply.replace(/\0/g,'').trim();
   return text==='stream: OK'?'clean':/ FOUND$/.test(text)?'infected':'pending';
  }catch{return 'pending';}
 }};
}
