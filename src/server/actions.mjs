import {AppError,toAppError} from './errors.mjs';
import {members} from './modules/members.mjs';
import {identity} from './modules/identity.mjs';
import {polls} from './modules/polls.mjs';
import {meetings} from './modules/meetings.mjs';
import {ledger} from './modules/ledger.mjs';
import {content} from './modules/content.mjs';
import {disclosures} from './modules/disclosures.mjs';
import {institutional} from './modules/institutional.mjs';
import {technical} from './modules/technical.mjs';
import {account} from './modules/account.mjs';
// Central registry: role and step-up requirements are declared next to each action and enforced here, once.
export const actions={...members,...identity,...polls,...meetings,...ledger,...content,...disclosures,...institutional,...account,...technical};
export const hasRole=(member,role)=>role==='account'||(role==='technical'&&member.isTechnical)||(role==='member'&&!member.isTechnical)||(role==='board'&&member.isBoard)||(role==='admin'&&member.isAdmin);
// Runs fn in the caller's transaction after re-reading the live session, role and step-up state from the database.
export async function authorized(auth,token,{role,fresh=false},fn){
 const r=await auth.withMember(token,async(c,member,m)=>{
  if(!hasRole(member,role))throw new AppError('forbidden',403);
  if(fresh&&!m.fresh)throw new AppError('reauth_required',428);
  return {value:await fn(c,member,m)};
 });
 if(!r)throw new AppError('unauthenticated',401);
 return r.value;
}
export async function runAction(auth,token,name,body,deps={}){
 const a=Object.hasOwn(actions,name)?actions[name]:null;
 if(!a)throw new AppError('not_found',404);
 try{
  const result=await authorized(auth,token,a,async(c,member,m)=>a.run(c,{member,m,input:a.input(body),deps}));
  // Side effects that need a committed reservation run only after the transaction succeeds.
  return a.afterCommit?await a.afterCommit(result,{auth,token,deps}):result;
 }
 catch(e){throw toAppError(e)||e;}
}
