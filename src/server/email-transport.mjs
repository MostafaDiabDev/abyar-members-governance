import nodemailer from 'nodemailer';

const address=x=>typeof x==='string'&&x.length<=254&&/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(x);
export function emailTransportConfig(env=process.env){
 // No SMTP connection is attempted without explicit owner approval plus database notification policy.
 if(env.SMTP_APPROVED!=='true')return null;
 const host=env.SMTP_HOST,port=Number(env.SMTP_PORT||587),from=env.SMTP_FROM,origin=new URL(env.APP_ORIGIN||'');
 if(!host||!/^[a-z0-9.-]+$/i.test(host)||![465,587].includes(port)||!address(from)||!env.SMTP_USER||!env.SMTP_PASSWORD||origin.protocol!=='https:'||origin.username||origin.password)
  throw Error('approved TLS SMTP transport requires valid host, credentials, sender and HTTPS portal origin');
 return {host,port,from,user:env.SMTP_USER,password:env.SMTP_PASSWORD,origin:origin.origin};
}
export function createEmailTransport(cfg,{create=nodemailer.createTransport}={}){
 const client=create({host:cfg.host,port:cfg.port,secure:cfg.port===465,requireTLS:cfg.port===587,
  auth:{user:cfg.user,pass:cfg.password},tls:{minVersion:'TLSv1.2',rejectUnauthorized:true,servername:cfg.host},
  connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,disableFileAccess:true,disableUrlAccess:true});
 return {
  async send({to,idempotencyKey}){
   if(!address(to)||typeof idempotencyKey!=='string'||!/^[a-f0-9-]{36}$/i.test(idempotencyKey))return false;
   // Generic text only. Never pass a vote, board title, ledger amount, attachment or user-controlled header.
   const result=await client.sendMail({from:cfg.from,to,subject:'إشعار جديد في منصة أبيار',text:'لديك إشعار جديد. سجّل الدخول للاطلاع عليه: '+cfg.origin,
    messageId:'<'+idempotencyKey+'@'+cfg.from.split('@')[1]+'>',disableFileAccess:true,disableUrlAccess:true});
   return result.accepted?.some(x=>String(x).toLowerCase()===to.toLowerCase())===true;
  },
  close(){client.close?.();}
 };
}
