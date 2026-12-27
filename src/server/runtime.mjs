import {database} from './db.mjs';
import {config} from './config.mjs';
import {verifyProvider} from './verify.mjs';
import {createAuth} from './auth.mjs';
export function runtime(){
 const cfg=config();
 return {cfg,auth:createAuth({db:database(),provider:verifyProvider(cfg),key:cfg.key})};
}
export const cookieNames=secure=>({flow:secure?'__Host-abyar-flow':'abyar-flow',session:secure?'__Host-abyar-session':'abyar-session'});
export const cookieOpts=(secure,maxAge)=>({httpOnly:true,secure,sameSite:'strict',path:'/',maxAge});
