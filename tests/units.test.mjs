import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {parseCsv,parseTable,toCsv} from '../src/server/sheets.mjs';
import {v,shape} from '../src/server/validate.mjs';
import {config,isStaging} from '../src/server/config.mjs';
import {sniff,cleanName} from '../src/server/files.mjs';
import {deviceLabel} from '../src/server/auth.mjs';
import {randomBytes} from 'node:crypto';
const env={APP_ORIGIN:'http://localhost:3000',TOTP_ENCRYPTION_KEY:randomBytes(32).toString('base64'),TWILIO_API_KEY:'x',TWILIO_API_SECRET:'y',TWILIO_PHONE_VERIFY_SERVICE_SID:'a',TWILIO_EMAIL_VERIFY_SERVICE_SID:'b'};
test('CSV: quotes, separators, BOM, malformed',()=>{assert.deepEqual(parseCsv('\ufeffa;b\r\n"x;1";"q""q"\r\n'),[['a','b'],['x;1','q"q']]);assert.throws(()=>parseCsv('"open'));assert.equal(toCsv([['-5','@x','a,b']]),'\ufeff-5,\'@x,"a,b"\r\n');});
test('XLSX: shared strings, dates, large numbers; oversized content refused',()=>{
 const z=s=>Buffer.from(zipSync({'xl/worksheets/sheet1.xml':strToU8(s),'xl/sharedStrings.xml':strToU8('<sst><si><t>اسم &amp; لقب</t></si></sst>'),'xl/styles.xml':strToU8('<styleSheet><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>')}));
 assert.deepEqual(parseTable(z('<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>x</t></is></c></row><row r="2"><c r="A2"><v>9.66501234567E+11</v></c><c r="B2" s="1"><v>46023</v></c></row></sheetData>')),[['اسم & لقب','','x'],['966501234567','2026-01-01']]);
 assert.throws(()=>parseTable(z('<row>'+' '.repeat(21*1024*1024)+'</row>')),{code:'import_format'});assert.throws(()=>parseTable(Buffer.from('PK\x03\x04junk')),{code:'import_format'});
});
test('validation: Riyadh time, money strings, bidi controls, prototype keys',()=>{assert.equal(v.time('2026-12-27T10:00'),'2026-12-27T07:00:00.000Z');assert.equal(v.money('١٬٠٠٠٫٥٠'),'1000.50');assert.throws(()=>v.money('1e5'));assert.equal(v.text(1,9)('a\u202eb'),'ab');assert.throws(()=>v.url('javascript:alert(1)'));assert.throws(()=>v.url('https://u:p@x.y'));assert.throws(()=>shape({constructor:v.text(1,5)})({}));});
test('file type comes from content and names are neutralized',()=>{assert.equal(sniff(Buffer.from('MZ')),null);assert.equal(sniff(Buffer.from('PK\x03\x04[Content_Types].xml word/ vbaProject.bin','latin1')),null);assert.equal(cleanName('../../a<b>.exe','pdf'),'ab.pdf');});
test('device label keeps no raw user agent',()=>assert.equal(deviceLabel('Mozilla/5.0 (iPhone; CPU) Version/17 Safari/605'),'Safari · iOS'));
test('staging is host-limited and never satisfies the production gate',()=>{
 const live={...env,NODE_ENV:'production'};assert.throws(()=>config(live));assert.throws(()=>config({...live,APP_STAGE:'staging',APP_ORIGIN:'https://portal.example.invalid'}));assert.throws(()=>config({...live,APP_STAGE:'staging',APP_ORIGIN:'http://staging.example.invalid'}));
 assert(config({...live,APP_STAGE:'staging',APP_ORIGIN:'https://abyar-staging.example.invalid'}).staging);assert(!isStaging({...live,APP_STAGE:'staging',PRODUCTION_APPROVED:'true'}));
});
test('file storage requires its own key',()=>{assert.equal(config(env).files,null);assert.throws(()=>config({...env,FILE_STORAGE_DIR:'/x',FILE_ENCRYPTION_KEY:env.TOTP_ENCRYPTION_KEY}));assert.throws(()=>config({...env,TRUSTED_PROXY_HOPS:'-1'}));});
