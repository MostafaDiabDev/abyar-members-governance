// Preloaded only by the test harness (node --import). Replaces the HTTPS call to Twilio inside the test server process;
// application code is unchanged and contains no such path.
import {randomBytes} from 'node:crypto';
const real=globalThis.fetch,issued=new Map();
globalThis.fetch=async(url,opt)=>{
 if(!String(url?.url||url).startsWith('https://verify.twilio.com/'))return real(url,opt);
 const b=new URLSearchParams(opt.body.toString());
 if(String(url).endsWith('/Verifications')){const sid='VE'+randomBytes(16).toString('hex');const channel=b.get('Channel'),service=new URL(String(url)).pathname.split('/')[3];if(!['email','sms','whatsapp'].includes(channel)||(channel==='email'?service!=='email':service!=='phone'))return new Response(null,{status:400});issued.set(sid,{code:channel==='email'?'222222':'111111',service});return Response.json({sid,status:'pending'});}
 const sid=b.get('VerificationSid'),entry=issued.get(sid),ok=entry?.code===b.get('Code')&&entry?.service===new URL(String(url)).pathname.split('/')[3];if(ok)issued.delete(sid);return Response.json({sid,status:ok?'approved':'pending'});
};
