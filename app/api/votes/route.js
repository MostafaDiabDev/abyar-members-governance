import {NextResponse} from 'next/server';
import {runtime,cookieNames} from '../../../src/server/runtime.mjs';
import {castVote} from '../../../src/server/voting.mjs';
const json=(body,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(req){
 try{
  const {cfg,auth}=runtime();
  if(req.headers.get('origin')!==cfg.origin||!req.headers.get('content-type')?.startsWith('application/json'))return json({error:'Forbidden'},403);
  const text=await req.text();if(text.length>1024)return json({error:'Invalid request'},413);
  let body;try{body=JSON.parse(text)}catch{return json({error:'Invalid request'},400);}
  const token=req.cookies.get(cookieNames(cfg.secure).session)?.value;
  const ok=await castVote(auth,token,body?.pollId,body?.optionId);
  return ok?json({ok:true}):json({error:'تعذر تسجيل الصوت. تحقق من الأهلية وموعد التصويت.'},409);
 }catch(e){return json({error:'تعذر تسجيل الصوت. إذا انتهى التصويت فلن يمكن إعادة المحاولة.'},e?.code==='23514'?409:503);}
}
