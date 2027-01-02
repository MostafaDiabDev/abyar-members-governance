import {spawn} from 'node:child_process';import {existsSync} from 'node:fs';import {mkdtemp,rm} from 'node:fs/promises';import {randomBytes} from 'node:crypto';import net from 'node:net';import os from 'node:os';import path from 'node:path';
import {world,at,testDb} from '../helpers/db.mjs';
import {castVote} from '../../src/server/voting.mjs';import {createStorage} from '../../src/server/storage.mjs';import {uploadDocument} from '../../src/server/files.mjs';
const root=new URL('../../',import.meta.url).pathname,pdf=t=>Buffer.from('%PDF-1.4\n% synthetic '+t);
export async function start({authMode='otp',empty=false}={}){
 if(!process.env.TEST_PG_URL)throw Error('Run through scripts/pg-test.mjs');if(!existsSync(root+'.next/BUILD_ID'))throw Error('Run npm run build first');
 const w=empty?{...await testDb(),key:randomBytes(32)}:await world(),dir=await mkdtemp(path.join(os.tmpdir(),'abyar-e2e-')),fileKey=randomBytes(32);
 const clam=net.createServer(s=>{let b=Buffer.alloc(0);s.on('error',()=>{});s.on('data',d=>{b=Buffer.concat([b,d]);if(b.length>13&&b.subarray(-4).equals(Buffer.alloc(4)))s.end(b.includes('EICAR')?'stream: Eicar FOUND\0':'stream: OK\0');});});await new Promise(r=>clam.listen(0,'127.0.0.1',r));
 const free=()=>new Promise(r=>{const s=net.createServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p));});}),port=Number(process.env.E2E_PORT)||await free(),url='http://localhost:'+port;
 const standalone=process.env.E2E_STANDALONE==='1';
 const child=spawn(process.execPath,standalone?['.next/standalone/server.js']:['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{cwd:root,stdio:['ignore','pipe','pipe'],env:{PATH:process.env.PATH,HOME:process.env.HOME,LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH,HOSTNAME:'127.0.0.1',PORT:String(port),NODE_ENV:'production',NODE_OPTIONS:'--import '+root+'tests/e2e/network-stub.mjs',APP_STAGE:'staging',PRODUCTION_APPROVED:'false',APP_ORIGIN:url,AUTH_MODE:authMode,DATABASE_URL:w.urls('abyar_app'),TOTP_ENCRYPTION_KEY:w.key.toString('base64'),TWILIO_API_KEY:authMode==='otp'?'test':'',TWILIO_API_SECRET:authMode==='otp'?'test':'',TWILIO_PHONE_VERIFY_SERVICE_SID:authMode==='otp'?'phone':'',TWILIO_EMAIL_VERIFY_SERVICE_SID:authMode==='otp'?'email':'',WHATSAPP_APPROVED:process.env.E2E_WHATSAPP_APPROVED==='true'?'true':'false',FILE_STORAGE_DIR:dir,FILE_ENCRYPTION_KEY:fileKey.toString('base64'),CLAMAV_HOST:'127.0.0.1',CLAMAV_PORT:String(clam.address().port)}});
 let logs='';for(const s of [child.stdout,child.stderr])s.on('data',d=>{logs+=d;});
 for(let i=0;;i++){try{if((await fetch(url+'/api/health?ready=1')).ok)break;}catch{}if(i>150||child.exitCode!==null)throw Error('server did not start\n'+logs);await new Promise(r=>setTimeout(r,200));}
 if(!empty)await seed(w,createStorage({dir,key:fileKey}));
 return {w,url,logs:()=>logs,async stop(){child.kill();await new Promise(r=>child.on('exit',r));clam.close();await rm(dir,{recursive:true,force:true});await w.close();}};
}
// Entirely synthetic and named as such. Never imported by the application.
async function seed(w,storage){
 const {act,admin,board,board2,member,other,pg}=w,files={storage,scanner:{scan:async()=>'clean'}},upload=(f,t)=>uploadDocument(w.auth,admin.token,pdf(t),t+'.pdf',f,files),past=async(id,t='polls')=>{if(t==='polls'){await pg.query('ALTER TABLE portal.polls DISABLE TRIGGER poll_guard');await pg.query("UPDATE portal.polls SET opens_at=now()-interval '3 days',closes_at=now()-interval '1 day' WHERE id=$1",[id]);await pg.query('ALTER TABLE portal.polls ENABLE TRIGGER poll_guard');}else await pg.query("UPDATE portal.meetings SET starts_at=now()-interval '2 days',ends_at=now()-interval '47 hours' WHERE id=$1",[id]);};
 const vote=async(p,who,k)=>castVote(w.auth,who.token,p,(await pg.query('SELECT id FROM portal.poll_options WHERE poll_id=$1 AND kind=$2 ORDER BY label LIMIT 1',[p,k])).rows[0].id);
 for(let i=1;i<=12;i++)await act(admin,'members.create',{memberNo:'D'+String(i).padStart(3,'0'),name:'عضو افتراضي '+i,phone:'+9665100000'+String(i).padStart(2,'0'),email:`demo${i}@example.invalid`,joinedOn:'2026-01-01',isBoard:false});
 const rule=(await act(admin,'rules.create',{label:'قاعدة اختبار افتراضية',numerator:1,denominator:4,abstentionCounts:'yes',reference:'بيانات اختبار، ليست قاعدة معتمدة',approvedOn:'2026-01-01'})).id;
 const doc=await upload({purpose:'document',title:'تقرير افتراضي للاختبار',category:'report',scope:'all'},'report');await act(admin,'documents.publish_version',{id:doc.versionId});
 const secret=await upload({purpose:'document',title:'مذكرة مجلس افتراضية',category:'governance',scope:'board'},'board');await act(admin,'documents.publish_version',{id:secret.versionId});
 const base={description:'نص توضيحي لبيانات اختبار افتراضية.',opensAt:at(-60),closesAt:at(4000),allowAbstain:true};
 const open=(await act(admin,'polls.save',{...base,title:'اعتماد خطة العمل الافتراضية',kind:'decision',audience:'all',ruleId:rule,documentIds:[doc.versionId]})).id;await act(admin,'polls.publish',{id:open});await vote(open,admin,'yes');await vote(open,board,'yes');
 const boardPoll=(await act(admin,'polls.save',{...base,title:'تصويت مجلس افتراضي',kind:'decision',audience:'board',ruleId:rule,documentIds:[]})).id;await act(admin,'polls.publish',{id:boardPoll});
 const survey=(await act(admin,'polls.save',{...base,title:'استطلاع أوقات الاجتماعات',kind:'survey',audience:'all',options:'صباحاً\nمساءً\nعن بُعد',documentIds:[]})).id;await act(admin,'polls.publish',{id:survey});
 const closed=(await act(admin,'polls.save',{...base,title:'قرار افتراضي مغلق',kind:'decision',audience:'all',ruleId:rule,documentIds:[]})).id;await act(admin,'polls.publish',{id:closed});for(const [p,k] of [[admin,'yes'],[board,'yes'],[board2,'no'],[member,'yes'],[other,'abstain']])await vote(closed,p,k);await past(closed);await w.db.tx(c=>c.query('SELECT close_due_polls()'));
 await act(admin,'polls.certify',{id:closed,statement:'مصادقة افتراضية للاختبار'});const r=(await act(admin,'resolutions.create',{pollId:closed,title:'قرار افتراضي للاختبار',body:'نص قرار افتراضي لا يمثل قراراً فعلياً.',reference:'TEST-01'})).id;await act(admin,'resolutions.publish',{id:r});await act(admin,'actions.create',{title:'متابعة افتراضية',resolutionId:r,assigneeId:member.id,dueOn:'2027-03-01'});
 const m={kind:'assembly',audience:'all',description:'',location:'قاعة افتراضية',agenda:'افتتاح الاجتماع\nمناقشة التقرير الافتراضي\nما يستجد من أعمال'};
 const next=(await act(admin,'meetings.save',{...m,title:'الجمعية العمومية الافتراضية',startsAt:at(3000),endsAt:at(3120)})).id;await act(admin,'meetings.schedule',{id:next});await act(board,'meetings.respond',{id:next,response:'accepted'});
 const held=(await act(admin,'meetings.save',{...m,title:'اجتماع افتراضي منعقد',startsAt:at(60),endsAt:at(120)})).id;await act(admin,'meetings.schedule',{id:held});await past(held,'meetings');
 await act(admin,'meetings.attendance',{id:held,records:(await pg.query('SELECT member_id FROM portal.meeting_invites WHERE meeting_id=$1',[held])).rows.map((x,i)=>({memberId:x.member_id,present:i%4!==0}))});await act(admin,'meetings.finalize',{id:held});await upload({purpose:'minutes',meetingId:held},'minutes');
 for(const [p,q,a] of [[member,40,'4000.00'],[other,25,'2500.50'],[board,60,'6000.00']])await act(admin,'shares.record',{memberId:p.id,kind:'contribution',quantity:q,amount:a,effectiveOn:'2026-02-01',reason:'مساهمة افتراضية',reference:'TEST-'+q});
 const n=(await act(admin,'news.save',{title:'خبر افتراضي للاختبار',body:'هذا نص تجريبي لعرض صفحة الأخبار.',audience:'all'})).id;await act(admin,'news.publish',{id:n});
 const s=(await act(member,'support.create',{kind:'data',subject:'استفسار افتراضي',body:'نص استفسار للاختبار.'})).id;
 await act(admin,'settings.set',{key:'policy.institutional_workspace',enabled:true,reference:'TEST POLICY ONLY'});
 const inst=(await act(admin,'institution.space_save',{kind:'project',title:'مشروع افتراضي للاختبار',description:'بيانات اختبار فقط',audience:'board',status:'active',progress:30,reference:'TEST-SCOPE'})).id;
 await act(admin,'institution.item_save',{spaceId:inst,kind:'task',title:'مهمة افتراضية',audience:'board',status:'open',assigneeId:board.id,reference:'TEST-TASK'});
 w.ids={open,boardPoll,survey,closed,next,held,doc:doc.versionId,secret:secret.versionId,support:s,inst};
}
