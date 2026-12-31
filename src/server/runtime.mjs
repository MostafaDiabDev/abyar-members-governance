import {after} from 'next/server';
import {database} from './db.mjs';
import {config} from './config.mjs';
import {verifyProvider} from './verify.mjs';
import {createAuth} from './auth.mjs';
import {createStorage} from './storage.mjs';
import {createScanner} from './scanner.mjs';
import {log} from './log.mjs';
export function runtime(){
 const cfg=config(),provider=cfg.authMode==='otp'?verifyProvider(cfg):{send:async()=>null,check:async()=>false};
 const auth=createAuth({db:database(),authMode:cfg.authMode,provider,key:cfg.key,defer:fn=>{after(fn);},log,smsDailyLimit:cfg.smsDailyLimit,emailDailyLimit:cfg.emailDailyLimit,phoneChannels:cfg.phoneChannels});
 return {cfg,auth,deps:{provider,authMode:cfg.authMode,log,smsDailyLimit:cfg.smsDailyLimit,storage:cfg.files&&createStorage(cfg.files),scanner:cfg.files&&createScanner(cfg.files)}};
}
export const cookieNames=secure=>({flow:secure?'__Host-abyar-flow':'abyar-flow',session:secure?'__Host-abyar-session':'abyar-session'});
export const cookieOpts=(secure,maxAge)=>({httpOnly:true,secure,sameSite:'strict',path:'/',maxAge});
