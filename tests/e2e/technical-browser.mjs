import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {start} from './harness.mjs';
import {hashPassword} from '../../src/server/passwords.mjs';
import * as OTPAuth from 'otpauth';
const s=await start({authMode:'password',empty:true}),{url,w}=s;
let browser;
try{browser=await chromium.launch(process.env.PW_CHROMIUM?{executablePath:process.env.PW_CHROMIUM}:{});}catch(e){await s.stop();throw e;}
const temp='First-Password#799SYN',personal='Private-Password#587SYN',dirTemp='Client-Password#867SYN';
async function login(p,u,pw){await p.goto(url+'/login');await p.getByLabel('اسم المستخدم',{exact:true}).fill(u);await p.getByLabel('كلمة المرور',{exact:true}).fill(pw);await p.getByRole('button',{name:'تسجيل الدخول',exact:true}).click();}
test('technical operator browser: mobile setup, TOTP, no corporate pages, first director form',async()=>{
 const {id}=(await w.pg.query("INSERT INTO portal.members(name,email,status,username,password_hash,password_temp_expires_at) VALUES('Synthetic technician','tech@example.invalid','technical','technical.test',$1,now()+interval '7 days') RETURNING id",[await hashPassword(temp)])).rows[0];
 const c=await browser.newContext({viewport:{width:390,height:844},locale:'ar-SA'}),p=await c.newPage();
 try{
  await login(p,'technical.test',temp);
  await p.getByLabel('كلمة المرور الجديدة',{exact:true}).fill(personal);await p.getByLabel('تأكيد كلمة المرور الجديدة').fill(personal);await p.getByRole('button',{name:'حفظ وتسجيل الدخول'}).click();
  await p.waitForURL('**/technical');await p.getByRole('heading',{name:'إعداد المنصة'}).waitFor();
  await p.goto(url+'/admin');await p.getByRole('heading',{name:'الصفحة غير متاحة'}).waitFor();
  await p.goto(url+'/security');await p.getByRole('button',{name:'تفعيل تطبيق المصادقة'}).click();
  const secret=await p.locator('.secret').textContent(),gen=new OTPAuth.TOTP({secret:OTPAuth.Secret.fromBase32(secret),digits:6,period:30});
  await p.getByLabel('رمز التطبيق الحالي').fill(gen.generate());await p.getByRole('button',{name:'تأكيد التفعيل وإعادة الدخول'}).click();await p.waitForURL('**/login');
  await w.pg.query('UPDATE portal.members SET totp_last_step=0 WHERE id=$1',[id]); // fixture time advance only
  await login(p,'technical.test',personal);
  await p.getByLabel('رمز التحقق').fill(gen.generate());await p.getByRole('button',{name:'متابعة'}).click();
  await p.waitForURL('**/technical');
  await p.getByRole('button',{name:'إضافة المدير العام'}).click();const d=p.getByRole('dialog');
  await d.getByLabel('الاسم الكامل').fill('Synthetic director');await d.getByLabel('رقم العضوية المعتمد').fill('SYN-DIR');await d.getByLabel('تاريخ الانضمام').fill('2026-01-01');await d.getByLabel('رقم الجوال').fill('0500000001');await d.getByLabel('البريد الإلكتروني').fill('director@example.invalid');await d.getByLabel('اسم المستخدم').fill('director.test');await d.getByLabel('كلمة المرور المؤقتة').fill(dirTemp);await d.getByRole('button',{name:'إنشاء الحساب'}).click();
  await p.getByText('اكتمل إعداد المدير العام',{exact:true}).waitFor();
  assert.equal(await p.getByRole('button',{name:'إضافة المدير العام'}).count(),0);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 }finally{await c.close();}
});
test.after(async()=>{await browser.close();await s.stop();});
