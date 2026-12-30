import test from 'node:test';import {availableParallelism} from 'node:os';import assert from 'node:assert/strict';import {mkdirSync} from 'node:fs';import {writeFile,readFile} from 'node:fs/promises';
import {chromium} from 'playwright';import {AxeBuilder} from '@axe-core/playwright';import {start} from './harness.mjs';
const part=process.env.E2E_PART,only=p=>({skip:part&&part!==p?'other part':false});const s=await start(),{w,url}=s,{ids}=w,shots=process.env.E2E_SHOTS;if(shots)mkdirSync(shots,{recursive:true});
const browser=await chromium.launch(process.env.PW_CHROMIUM?{executablePath:process.env.PW_CHROMIUM}:{}),problems=[];
const as=async(who,opt={})=>{const c=await browser.newContext({viewport:{width:1440,height:900},locale:'ar-SA',...opt});if(who)await c.addCookies([{name:'abyar-session',value:who.token,url,httpOnly:true,sameSite:'Strict'}]);c.on('page',p=>{p.on('console',m=>{if(m.type()==='error'&&!/status of 4\d\d/.test(m.text()))problems.push(p.url()+' '+m.text());});p.on('pageerror',e=>problems.push(p.url()+' '+e.message));});c.setDefaultTimeout(8000);return c;};
const open=async(c,path)=>{const p=await c.newPage();await p.goto(url+path);await p.waitForLoadState('networkidle');return p;};
const api=(who,path,body,headers={})=>fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:url,Cookie:'abyar-session='+who.token,...headers},body:JSON.stringify(body)});
const toast=p=>p.locator('.toast').waitFor();
test('login: email first, explicit SMS choice, no partial session, logout ends it',only('flows'),async()=>{
 await w.pg.query('DELETE FROM portal.auth_limits');const c=await as(null),p=await open(c,'/login');await p.getByLabel('رقم الجوال').fill(w.board2.phone);await p.keyboard.press('Enter');await p.getByText('التحقق من البريد').waitFor();
 await p.getByLabel('رمز التحقق').fill('999999');await p.getByRole('button',{name:'متابعة'}).click();await p.getByRole('alert').filter({hasText:'تعذر'}).waitFor();await p.getByLabel('رمز التحقق').fill('222222');await p.getByRole('button',{name:'متابعة'}).click();await p.getByText('اختيار طريقة التحقق').waitFor();await p.reload();const whatsapp=process.env.E2E_WHATSAPP_APPROVED==='true';await p.getByLabel('طريقة إرسال الرمز').selectOption(whatsapp?'whatsapp':'sms');if(!whatsapp)await p.getByText('واتساب غير متاح حالياً.').waitFor();await p.getByRole('button',{name:'إرسال الرمز'}).click();await p.getByText('التحقق من الجوال').waitFor();
 const q=await c.newPage();await q.goto(url+'/dashboard');assert.match(q.url(),/login/);await q.close();await p.getByLabel('رمز التحقق').fill('111111');await p.getByRole('button',{name:'متابعة'}).click();await p.waitForURL('**/dashboard');
 const k=(await c.cookies()).find(x=>x.name==='abyar-session');assert(k.httpOnly&&k.sameSite==='Strict');await p.getByRole('button',{name:'تسجيل الخروج'}).click();await p.waitForURL('**/login');await p.goto(url+'/dashboard');assert.match(p.url(),/login/);await c.close();
});
test('direct requests: role, origin, IDOR, headers',only('flows'),async()=>{
 assert.equal((await api(w.member,'/api/actions/polls.publish',{id:ids.survey})).status,403);assert.equal((await api(w.admin,'/api/actions/news.save',{},{Origin:'https://evil.invalid'})).status,403);assert.equal((await api({token:'x'},'/api/actions/news.save',{})).status,401);assert.equal((await api(w.admin,'/api/actions/news.save',{})).status,400);
 assert.equal((await api(w.member,'/api/votes',{pollId:ids.boardPoll,optionId:ids.boardPoll})).status,409);assert.equal((await api(w.member,'/api/exports/members',{})).status,403);
 const get=(who,p)=>fetch(url+p,{headers:{Cookie:'abyar-session='+who.token},redirect:'manual'});assert.equal((await get(w.member,'/api/files/'+ids.secret)).status,404);const f=await get(w.board,'/api/files/'+ids.secret);assert.equal(f.status,200);assert.match(f.headers.get('content-disposition'),/^attachment/);assert.match(f.headers.get('content-security-policy'),/sandbox/);
 for(const p of ['/admin','/admin/institution','/admin/institution/'+ids.inst,'/admin/members','/admin/audit','/polls/'+ids.boardPoll,'/approvals','/support/'+ids.boardPoll]){const t=await (await get(w.member,p)).text();assert(/الصفحة غير متاحة/.test(t)&&!/مجلس افتراضي/.test(t),p);}
 assert.equal((await get(w.other,'/support/'+ids.support)).status===200&&/نص استفسار للاختبار/.test(await (await get(w.other,'/support/'+ids.support)).text()),false);
 const h=(await fetch(url+'/login')).headers;assert.match(h.get('content-security-policy'),/script-src 'self' 'nonce-[^']+' 'strict-dynamic'; style-src 'self' 'nonce/);assert.equal(h.get('x-frame-options'),'DENY');assert.match(h.get('cache-control'),/no-store/);assert.equal(h.get('x-powered-by'),null);
 assert.equal((await fetch(url+'/api/actions/news.save',{method:'POST',headers:{'Content-Type':'application/json',Origin:url,Cookie:'abyar-session='+w.admin.token},body:JSON.stringify({body:'x'.repeat(70000)})})).status,413);
});
test('member votes once through review and confirmation; RSVP',only('flows'),async()=>{
 const c=await as(w.member),p=await open(c,'/polls/'+ids.open);await p.getByLabel('موافق',{exact:true}).check();await p.getByRole('button',{name:'مراجعة الاختيار'}).click();await p.getByRole('button',{name:'تأكيد وإرسال الصوت'}).click();await p.getByText('سُجل صوتك: موافق').waitFor();assert.equal(await p.getByRole('radio').count(),0);
 const o=(await w.pg.query("SELECT id FROM portal.poll_options WHERE poll_id=$1 AND kind='no'",[ids.open])).rows[0].id;assert.equal((await api(w.member,'/api/votes',{pollId:ids.open,optionId:o})).status,409);
 await p.goto(url+'/meetings/'+ids.next);await p.getByRole('button',{name:'سأحضر'}).click();await toast(p);await p.locator('.badge',{hasText:'سيحضر'}).waitFor();await c.close();
});
test('administrator: step-up dialog, draft to publication, certified result, no choices while open',only('flows'),async()=>{
 const c=await as(w.admin),p=await open(c,'/admin/polls/new');await p.getByLabel('الموضوع').fill('استطلاع من المتصفح');await p.getByLabel('الفئة المؤهلة').selectOption('all');const t=await import('../helpers/db.mjs');await p.getByLabel('يفتح').fill(t.at(-5));await p.getByLabel('يغلق').fill(t.at(600));await p.getByLabel('الخيارات').fill('أول\nثان');await p.getByRole('button',{name:'إنشاء مسودة'}).click();await p.waitForURL(/polls\/[0-9a-f-]{36}/);
 await w.pg.query("UPDATE portal.sessions SET created_at=now()-interval '1 hour',reauth_at=NULL WHERE member_id=$1",[w.admin.id]);await w.pg.query('DELETE FROM portal.auth_limits');
 await p.getByRole('button',{name:'نشر التصويت'}).click();await p.getByRole('dialog').getByRole('button',{name:'نشر التصويت'}).click();await p.getByText('أرسلنا رمزاً إلى جوالك').waitFor();await p.locator('#proof').fill('111111');await p.getByRole('button',{name:'تأكيد',exact:true}).click();await p.getByText('بريدك المسجل').waitFor();await p.locator('#proof').fill('222222');await p.getByRole('button',{name:'تأكيد',exact:true}).click();await toast(p);await p.locator('.page-head .badge',{hasText:'مفتوح'}).waitFor();
 await p.goto(url+'/admin/polls/'+ids.open);const body=await p.locator('main').innerText();assert(/صوّت/.test(body)&&/الاختيارات لا تُعرض قبل الإغلاق/.test(body)&&!/الاختيار\n|الاختيار\t/.test(body));await p.goto(url+'/admin/polls/'+ids.closed);await p.getByText('تمت الموافقة').first().waitFor();await c.close();
});
test('administrator: add member, import preview, upload and publish document, export',only('flows'),async()=>{
 const c=await as(w.board2);await c.close();const a=await as(w.admin),p=await open(a,'/admin/members');await w.pg.query('UPDATE portal.sessions SET reauth_at=now() WHERE member_id=$1',[w.admin.id]);
 await p.getByRole('button',{name:'إضافة عضو'}).click();const d=p.getByRole('dialog');await d.getByLabel('رقم العضوية').fill('E1');await d.getByLabel('الاسم الكامل').fill('عضو من المتصفح');await d.getByLabel('رقم الجوال').fill('123');await d.getByLabel('البريد').fill('e1@example.invalid');await d.getByLabel('تاريخ الانضمام').fill('2026-05-01');await d.getByRole('button',{name:'إضافة عضو'}).click();await d.getByText('رقم جوال غير صالح').waitFor();await d.getByLabel('رقم الجوال').fill('0520000001');await d.getByRole('button',{name:'إضافة عضو'}).click();await p.waitForURL(/members\/[0-9a-f-]{36}/);await p.getByRole('heading',{name:'عضو من المتصفح'}).waitFor();
 await p.goto(url+'/admin/imports');const csv='رقم العضوية,الاسم,الجوال,البريد الإلكتروني,تاريخ الانضمام,عضو مجلس\nE1,مكرر,0520000002,e2@example.invalid,2026-01-01,لا\n';await p.getByLabel('ملف الأعضاء').setInputFiles({name:'m.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await p.getByRole('button',{name:'معاينة وتحقق'}).first().click();await p.getByText('مسجل لعضو حالي').waitFor();assert.equal(await p.getByRole('button',{name:/اعتماد استيراد/}).count(),0);
 await p.goto(url+'/admin/documents');await p.getByRole('button',{name:'رفع مستند'}).click();const u=p.getByRole('dialog');await u.getByLabel('العنوان').fill('سياسة من المتصفح');await u.getByLabel('التصنيف').selectOption('policy');await u.getByLabel('النطاق').selectOption('all');await u.getByLabel('الملف').setInputFiles({name:'x.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 EICAR')});await u.getByRole('button',{name:'رفع'}).click();await u.getByText('لم يجتز فحص').waitFor();await u.getByLabel('الملف').setInputFiles({name:'x.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 fine')});await u.getByRole('button',{name:'رفع'}).click();await toast(p);
 await p.getByRole('row',{name:/سياسة من المتصفح/}).getByRole('button',{name:'نشر'}).click();await p.getByRole('dialog').getByRole('button',{name:'نشر'}).click();await p.getByText('نُشر المستند').waitFor();
 await p.goto(url+'/admin/members');const dl=p.waitForEvent('download');await p.getByRole('button',{name:'تصدير CSV'}).click();assert.match((await dl).suggestedFilename(),/^abyar-members-.*csv$/);await a.close();
});
test('approved disclosure and calendar workflows: policy controls, administrator entry, own CSV and ICS',only('flows'),async()=>{
 const ac=await as(w.admin),adminPage=await open(ac,'/admin/settings');
 await w.pg.query('UPDATE portal.sessions SET reauth_at=now() WHERE member_id=$1',[w.admin.id]);
 for(const title of ['الإفصاحات المالية للأعضاء','تنزيل مواعيد الاجتماعات']){
  const panel=adminPage.locator('section.panel').filter({has:adminPage.getByRole('heading',{name:title,exact:true})});
  await panel.getByRole('button',{name:'تسجيل الاعتماد والتفعيل'}).click();const dlg=adminPage.getByRole('dialog');
  await dlg.getByLabel('مرجع الاعتماد').fill('SYNTHETIC-E2E');await dlg.getByRole('button',{name:'تفعيل',exact:true}).click();
  await panel.getByText('مفعلة',{exact:true}).waitFor();
 }
 await adminPage.goto(url+'/admin/shares/disclosures');await adminPage.getByRole('button',{name:'تسجيل إفصاح'}).click();
 let dlg=adminPage.getByRole('dialog');await dlg.getByLabel('العضو').selectOption(w.member.id);await dlg.getByLabel('النوع').selectOption('ownership');
 await dlg.getByLabel('تاريخ سريان القيمة').fill('2026-04-01');await dlg.getByLabel('القيمة المعتمدة').fill('12.3456');await dlg.getByLabel('مرجع اعتماد القيمة أو التصحيح').fill('E2E-OWN-REF');
 await dlg.getByRole('button',{name:'تسجيل إفصاح'}).click();await adminPage.getByText('E2E-OWN-REF',{exact:true}).waitFor();
 await w.act(w.admin,'disclosures.record',{memberId:w.other.id,kind:'valuation',effectiveOn:'2026-04-01',amount:'9999.9999',reference:'E2E-OTHER-REF'});
 const mc=await as(w.member),mp=await open(mc,'/portfolio');await mp.getByText('E2E-OWN-REF',{exact:true}).waitFor();assert(!(await mp.locator('main').innerText()).includes('E2E-OTHER-REF'));
 let dl=mp.waitForEvent('download');await mp.getByRole('button',{name:'تنزيل كشف مساهماتي CSV'}).click();let download=await dl;assert.equal(download.suggestedFilename(),'abyar-my-portfolio.csv');
 let content=await readFile(await download.path(),'utf8');assert.match(content,/E2E-OWN-REF/);assert.doesNotMatch(content,/E2E-OTHER-REF/);
 await mp.goto(url+'/meetings/'+ids.next);dl=mp.waitForEvent('download');await mp.getByRole('button',{name:'تنزيل الموعد للتقويم'}).click();download=await dl;assert.equal(download.suggestedFilename(),'abyar-meeting.ics');content=await readFile(await download.path(),'utf8');assert.match(content,/BEGIN:VCALENDAR/);assert.doesNotMatch(content,/قاعة افتراضية|الجمعية العمومية/);
 await adminPage.goto(url+'/admin/shares/disclosures');await adminPage.getByRole('row',{name:/E2E-OWN-REF/}).getByRole('button',{name:'تصحيح أو سحب'}).click();
 dlg=adminPage.getByRole('dialog');await dlg.getByLabel('سحب الإفصاح').check();await dlg.getByLabel('مرجع اعتماد القيمة أو التصحيح').fill('E2E-WITHDRAWAL');await dlg.getByRole('button',{name:'تصحيح أو سحب'}).click();await adminPage.getByText('E2E-WITHDRAWAL',{exact:true}).waitFor();
 await mp.goto(url+'/portfolio');assert(!(await mp.locator('main').innerText()).includes('E2E-OWN-REF'));assert.equal((await api(w.member,'/api/exports/portfolio',{id:w.other.id})).status,400);
 await mc.close();await ac.close();
});
test('institutional workflows: admin records, board task, private search/export, dark mode, print and install assets',only('flows'),async()=>{
 const ac=await as(w.admin),p=await open(ac,'/admin/institution');
 await w.pg.query('UPDATE portal.sessions SET reauth_at=now() WHERE member_id=$1',[w.admin.id]);
 await p.getByRole('button',{name:'إضافة مساحة عمل'}).click();let dlg=p.getByRole('dialog');
 await dlg.getByLabel('نوع المساحة').selectOption('project');await dlg.getByLabel('العنوان').fill('مشروع المتصفح الخاص');await dlg.getByLabel('نطاق الاطلاع').selectOption('board');await dlg.getByLabel('الحالة').selectOption('active');await dlg.getByLabel('نسبة الإنجاز من 0 إلى 100').fill('35');await dlg.getByLabel('الميزانية المعتمدة').fill('1234.56');await dlg.getByLabel('مرجع المصدر أو الاعتماد').fill('TEST-BROWSER');
 await dlg.getByRole('button',{name:'إضافة مساحة عمل'}).click();await p.waitForURL(/admin\/institution\/[0-9a-f-]{36}/);
 await p.getByRole('heading',{name:'مشروع المتصفح الخاص'}).waitFor();const id=p.url().split('/').at(-1);
 await p.getByRole('button',{name:'إضافة بند'}).click();dlg=p.getByRole('dialog');await dlg.getByLabel('نوع البند').selectOption('task');await dlg.getByLabel('العنوان').fill('متابعة المتصفح');await dlg.getByLabel('نطاق الاطلاع').selectOption('board');await dlg.getByLabel('مسؤول المتابعة').selectOption(w.board.id);await dlg.getByLabel('مرجع المصدر أو الاعتماد').fill('TEST-BROWSER-TASK');await dlg.getByRole('button',{name:'إضافة بند'}).click();await p.getByRole('region',{name:'مهمة',exact:true}).getByText('متابعة المتصفح',{exact:true}).waitFor();
 await w.act(w.admin,'institution.item_save',{spaceId:id,kind:'contract',title:'ADMIN-ONLY-E2E-CONTRACT',audience:'admin',status:'open',contractAmount:'500.00',reference:'TEST-PRIVATE'});
 const bc=await as(w.board),bp=await open(bc,'/institution/'+id);
 assert(!(await bp.locator('main').innerText()).includes('ADMIN-ONLY-E2E-CONTRACT'));
 await bp.getByRole('button',{name:'بدء',exact:true}).click();await bp.getByText('قيد التنفيذ',{exact:true}).waitFor();
 await bp.getByRole('button',{name:'إنجاز',exact:true}).click();await bp.getByText('مكتمل',{exact:true}).waitFor();
 await bp.getByRole('link',{name:'بحث',exact:true}).click();await bp.getByRole('searchbox').fill('ADMIN-ONLY-E2E-CONTRACT');await bp.getByRole('button',{name:'بحث',exact:true}).click();await bp.getByText('لا توجد نتائج متاحة').waitFor();
 await bp.goto(url+'/institution/'+id);
 await bp.getByRole('button',{name:'الوضع الداكن'}).click();assert.equal(await bp.locator('html').getAttribute('data-theme'),'dark');
 const dark=(await new AxeBuilder({page:bp}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()).violations;assert.deepEqual(dark.map(x=>[x.id,x.nodes[0].target,x.nodes[0].failureSummary]),[]);
 await bp.reload();await bp.getByRole('button',{name:'الوضع الفاتح'}).waitFor();await bp.getByRole('button',{name:'الوضع الفاتح'}).click();
 const mc=await as(w.member),mp=await open(mc,'/institution/'+id);assert(!(await mp.locator('body').innerText()).includes('مشروع المتصفح الخاص'));
 await mp.goto(url+'/portfolio');await mp.emulateMedia({media:'print'});assert(await mp.locator('.print-only').isVisible());assert(!(await mp.getByRole('button',{name:'طباعة / PDF'}).isVisible()));await mp.emulateMedia({media:'screen'});
 const manifest=await (await fetch(url+'/manifest.webmanifest')).json();assert.equal(manifest.start_url,'/dashboard');assert.equal(manifest.display,'standalone');for(const icon of manifest.icons)assert.equal((await fetch(url+icon.src)).status,200);
 await p.reload();const dl=p.waitForEvent('download');await p.getByRole('button',{name:'تصدير البنود'}).click();const download=await dl;assert.match(await readFile(await download.path(),'utf8'),/ADMIN-ONLY-E2E-CONTRACT/);
 await ac.close();await bc.close();await mc.close();
});
test('every page: no overflow at three widths, no WCAG A/AA violations, keyboard menu',only('pages'),async()=>{
 const member=['/dashboard','/polls','/polls/'+ids.survey,'/polls/'+ids.closed,'/meetings','/meetings/'+ids.next,'/minutes','/portfolio','/documents','/news','/search','/notifications','/support','/support/'+ids.support,'/profile','/security'],admin=['/admin','/admin/institution','/admin/institution/'+ids.inst,'/admin/members','/admin/members/'+w.member.id,'/admin/shares','/admin/shares/disclosures','/admin/polls','/admin/polls/new','/admin/polls/'+ids.closed,'/admin/meetings','/admin/meetings/new','/admin/meetings/'+ids.next,'/admin/minutes','/admin/documents','/admin/news','/admin/support','/admin/imports','/admin/audit','/admin/settings','/approvals'];
 const jobs=[[null,['/login']],[w.member,member],[w.board,['/institution','/institution/'+ids.inst]],[w.admin,admin]].flatMap(([who,paths])=>paths.map(path=>({who,path}))),issues=[];
 await w.pg.query('UPDATE portal.sessions SET last_seen=now()');
 const run=async()=>{for(let j;(j=jobs.shift());){const c=await as(j.who),p=await open(c,j.path);for(const [name,width,height] of [['desktop',1440,900],['tablet',768,1024],['mobile',390,844]]){await p.setViewportSize({width,height});const over=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);if(over>0)issues.push(`${j.path} ${name}: overflow ${over}px`);if(shots)await p.screenshot({path:`${shots}/${j.path.replace(/[0-9a-f-]{36}/,'id').replace(/\W+/g,'_')}-${name}.png`,fullPage:name!=='desktop'});
   if(name!=='tablet')for(const x of (await new AxeBuilder({page:p}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()).violations)issues.push(`${j.path} ${name}: ${x.id} ${x.nodes[0].target} ${x.nodes[0].failureSummary?.slice(0,200)}`);}await c.close();}};
 await Promise.all(Array.from({length:Math.min(6,Math.max(3,availableParallelism()))},run));assert.deepEqual(issues,[]);
 const c=await as(w.member,{viewport:{width:390,height:844}}),p=await open(c,'/dashboard'),b=p.getByRole('button',{name:'القائمة'});assert.equal(await p.locator('#nav').isVisible(),false);await b.focus();await p.keyboard.press('Enter');assert(await p.locator('#nav').isVisible());await p.keyboard.press('Escape');assert.equal(await p.locator('#nav').isVisible(),false);await c.close();
});
test('suspended member loses an open page immediately',only('flows'),async()=>{const c=await as(w.other),p=await open(c,'/portfolio');assert.match(p.url(),/portfolio/);await w.act(w.admin,'members.set_status',{id:w.other.id,status:'disabled',reason:'اختبار الإيقاف'});await p.goto(url+'/portfolio');assert.match(p.url(),/login/);await c.close();});
test('no CSP violation, script error or sensitive value in server output',async()=>{assert.deepEqual(problems,[]);const l=s.logs();assert(!/\+9665|@example|111111|222222/.test(l),'sensitive value logged');if(shots)await writeFile(shots+'/server.log',l);});
test.after(async()=>{await browser.close();await s.stop();});
