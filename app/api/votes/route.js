import {mutate,readJson,json} from '../../../src/server/http.mjs';
import {castVote} from '../../../src/server/voting.mjs';
import {AppError} from '../../../src/server/errors.mjs';
export async function POST(req){
 return mutate(req,'votes.cast',async({auth,token})=>{
  if(!await auth.member(token))throw new AppError('unauthenticated',401);
  const {pollId,optionId}=await readJson(req,1024);
  return await castVote(auth,token,pollId,optionId)?json({ok:true}):json({error:'تعذر تسجيل الصوت. تحقق من الأهلية وموعد التصويت، أو حدّث الصفحة إن كنت قد صوّت.'},409);
 });
}
