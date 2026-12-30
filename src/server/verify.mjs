// Twilio Verify API adapter. Only server calls this; codes never stored/logged.
export function verifyProvider(cfg, fetcher=fetch){
 const service=kind=>kind==='phone'?cfg.phoneService:cfg.emailService;
 async function request(kind,endpoint,data){
  const res=await fetcher('https://verify.twilio.com/v2/Services/'+encodeURIComponent(service(kind))+'/'+endpoint,{
   method:'POST',headers:{Authorization:'Basic '+Buffer.from(cfg.apiKey+':'+cfg.apiSecret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(data),signal:AbortSignal.timeout(5000),cache:'no-store'
  });
  if(!res.ok) return null;
  return res.json();
 }
 return {
  async send(kind,to,selected){const channel=kind==='phone'?(selected??cfg.channel):'email';if(kind==='phone'&&!(cfg.phoneChannels??[cfg.channel]).includes(channel))return null;const v=await request(kind,'Verifications',{To:to,Channel:channel});return v?.status==='pending'&&/^VE[a-f0-9]{32}$/i.test(v.sid)?v.sid:null;},
  async check(kind,sid,code){const v=await request(kind,'VerificationCheck',{VerificationSid:sid,Code:code});return v?.status==='approved'&&v.sid===sid;}
 };
}
