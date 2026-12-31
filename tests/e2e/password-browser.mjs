import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {start} from './harness.mjs';
import {hashPassword} from '../../src/server/passwords.mjs';
const s=await start({authMode:'password'}),{url,w}=s;
const temp='First-Password#799SYN',personal='Private-Password#587SYN',changed='Changed-Password#867SYN',adminPW='Admin-Test#795private';
let browser;
try{browser=await chromium.launch(process.env.PW_CHROMIUM?{executablePath:process.env.PW_CHROMIUM}:{});}
catch(e){await s.stop();throw e;}
const login=async(p,u,pw)=>{await p.goto(url+'/login');await p.getByLabel('اسم المستخدم',{exact:true}).fill(u);await p.getByLabel('كلمة المرور',{exact:true}).fill(pw);await p.getByRole('button',{name:'تسجيل الدخول',exact:true}).click();};
test('browser: administrator creates login, member must change temporary password and can rename credentials',async()=>{
 await w.pg.query("UPDATE portal.members SET username='director.test',password_hash=$2 WHERE id=$1",[w.admin.id,await hashPassword(adminPW)]);
 const ac=await browser.newContext({viewport:{width:1440,height:900},locale:'ar-SA'}),a=await ac.newPage();
 const mc=await browser.newContext({viewport:{width:390,height:844},locale:'ar-SA'}),m=await mc.newPage();
 try{
  await login(a,'director.test',adminPW);await a.waitForURL('**/dashboard');await a.goto(url+'/admin/members');
  await a.getByRole('button',{name:'إضافة عضو'}).click();const d=a.getByRole('dialog');
  await d.getByLabel('رقم العضوية').fill('BROWSER-PW');await d.getByLabel('الاسم الكامل').fill('عضو اختبار الدخول');await d.getByLabel('رقم الجوال').fill('0523456789');await d.getByLabel('البريد الإلكتروني').fill('browser-pw@example.invalid');await d.getByLabel('تاريخ الانضمام').fill('2026-01-01');await d.getByLabel('اسم المستخدم').fill('browser.member');await d.getByLabel('كلمة المرور المؤقتة').fill(temp);await d.getByRole('button',{name:'إضافة عضو'}).click();await a.waitForURL(/admin\/members\/[0-9a-f-]{36}/);
  await a.getByText('browser.member',{exact:true}).waitFor();
  await login(m,'browser.member',temp);await m.getByRole('heading',{name:'تعيين كلمة مرور جديدة'}).waitFor();
  await m.reload();await m.getByRole('heading',{name:'تعيين كلمة مرور جديدة'}).waitFor();
  const other=await mc.newPage();await other.goto(url+'/dashboard');assert.match(other.url(),/login/);await other.close();
  await m.getByLabel('كلمة المرور الجديدة',{exact:true}).fill(personal);await m.getByLabel('تأكيد كلمة المرور الجديدة').fill(personal);await m.getByRole('button',{name:'حفظ وتسجيل الدخول'}).click();await m.waitForURL('**/dashboard');
  await m.goto(url+'/profile');await m.getByRole('button',{name:'تغيير اسم المستخدم'}).click();let dlg=m.getByRole('dialog');await dlg.getByLabel('كلمة المرور الحالية').fill(personal);await dlg.getByLabel('اسم المستخدم الجديد').fill('member.renamed');await dlg.getByRole('button',{name:'تغيير اسم المستخدم'}).click();await m.waitForURL('**/login');
  await login(m,'member.renamed',personal);await m.waitForURL('**/dashboard');await m.goto(url+'/profile');await m.getByRole('button',{name:'تغيير كلمة المرور'}).click();dlg=m.getByRole('dialog');await dlg.getByLabel('كلمة المرور الحالية').fill(personal);await dlg.getByLabel('كلمة المرور الجديدة',{exact:true}).fill(changed);await dlg.getByLabel('تأكيد كلمة المرور الجديدة').fill(changed);await dlg.getByRole('button',{name:'تغيير كلمة المرور'}).click();await m.waitForURL('**/login');
  await login(m,'member.renamed',changed);await m.waitForURL('**/dashboard');
 }finally{await ac.close();await mc.close();}
});
test.after(async()=>{await browser.close();await s.stop();});
