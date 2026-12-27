import {unzipSync,strFromU8} from 'fflate';
import {AppError} from './errors.mjs';
const fail=()=>{throw new AppError('import_format',400);};
export function parseCsv(text){
 text=text.replace(/^\ufeff/,'');const first=text.split(/\r?\n/,1)[0],sep=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?';':',';
 const out=[];let row=[],cell='',q=false,i=0;
 for(;i<text.length;i++){const ch=text[i];
  if(q){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++;}else q=false;}else cell+=ch;}
  else if(ch==='"'&&cell==='')q=true;else if(ch===sep){row.push(cell);cell='';}
  else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);out.push(row);row=[];cell='';}
  else cell+=ch;}
 if(q)fail();if(cell!==''||row.length){row.push(cell);out.push(row);}
 return out;
}
const xml=s=>s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi,(_,h,d,n)=>n?{amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[n.toLowerCase()]:String.fromCodePoint(Math.min(h?parseInt(h,16):+d,0x10ffff)));
const texts=s=>[...s.replace(/<rPh[\s\S]*?<\/rPh>/g,'').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>xml(m[1])).join('');
// First worksheet, values only: no formulas are evaluated, no external entity is ever resolved, decompressed size is capped.
export function parseXlsx(data){
 let total=0,files;
 try{files=unzipSync(data,{filter:f=>{if(!/^xl\/(sharedStrings|styles)\.xml$|^xl\/worksheets\/sheet1\.xml$/.test(f.name))return false;total+=f.originalSize;if(total>20*1024*1024)fail();return true;}});}catch(e){if(e instanceof AppError)throw e;fail();}
 const sheet=files['xl/worksheets/sheet1.xml'];if(!sheet)fail();
 const shared=files['xl/sharedStrings.xml']?[...strFromU8(files['xl/sharedStrings.xml']).matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m=>texts(m[1])):[];
 const styles=files['xl/styles.xml']?strFromU8(files['xl/styles.xml']):'',custom=new Set([...styles.matchAll(/<numFmt\s[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].filter(m=>/[ymd]/i.test(m[2].replace(/\[[^\]]*\]|"[^"]*"/g,''))).map(m=>+m[1]));
 const xfs=[...(styles.match(/<cellXfs[\s\S]*?<\/cellXfs>/)?.[0]||'').matchAll(/<xf\s[^>]*?numFmtId="(\d+)"/g)].map(m=>+m[1]),isDate=s=>{const f=xfs[s];return (f>=14&&f<=22)||custom.has(f);};
 const out=[];
 for(const r of strFromU8(sheet).matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)){
  const row=[];
  for(const c of r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
   const ref=c[1].match(/r="([A-Z]+)\d+"/)?.[1];if(!ref||ref.length>2)fail();
   const col=[...ref].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1,type=c[1].match(/\st="(\w+)"/)?.[1]??(/^t="(\w+)"/.exec(c[1])?.[1]),raw=c[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1];
   let val=type==='s'?shared[+raw]??'':type==='inlineStr'?texts(c[2]||''):raw===undefined?'':xml(raw);
   if(!type||type==='n'){if(raw!==undefined&&isDate(+(c[1].match(/s="(\d+)"/)?.[1]??-1)))val=new Date(Math.round((+raw-25569)*864e5)).toISOString().slice(0,10);else if(/e\+/i.test(val))val=BigInt(Math.round(+val)).toString();}
   row[col]=val;
  }
  out.push(Array.from(row,x=>x??''));
 }
 return out;
}
export function parseTable(data){
 const rows=(data[0]===0x50&&data[1]===0x4b?parseXlsx(data):parseCsv(new TextDecoder('utf-8',{fatal:false}).decode(data))).filter(r=>r.some(x=>String(x).trim()!==''));
 if(rows.length<2||rows.length>1001)fail();return rows.map(r=>r.map(x=>String(x).trim()));
}
// Leading = + - @ would be executed as formulas by spreadsheet software; signed numbers are left intact.
export const toCsv=rows=>'\ufeff'+rows.map(r=>r.map(x=>{let s=x===null||x===undefined?'':x instanceof Date?x.toISOString():String(x);if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\n\r;]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}).join(',')).join('\r\n')+'\r\n';
