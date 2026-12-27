// Preloaded only by the test harness (node --import). Replaces the HTTPS call to Twilio inside the test server process;
// application code is unchanged and contains no such path.
import {randomBytes} from 'node:crypto';
const real=globalThis.fetch,issued=new Map();
globalThis.fetch=async(url,opt)=>{
 if(!String(url?.url||url).startsWith('https://verify.twilio.com/'))return real(url,opt);
 const b=new URLSearchParams(opt.body.toString());
 if(String(url).endsWith('/Verifications')){const sid='VE'+randomBytes(16).toString('hex');issued.set(sid,b.get('Channel')==='email'?'222222':'111111');return Response.json({sid,status:'pending'});}
 const sid=b.get('VerificationSid'),ok=issued.get(sid)===b.get('Code');if(ok)issued.delete(sid);return Response.json({sid,status:ok?'approved':'pending'});
};
