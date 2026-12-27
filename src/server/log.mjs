// Structured security/operational log: one JSON line per event. Callers pass identifiers only, never contacts, codes or tokens;
// the filter below is a second line of defence.
const forbidden=/phone|email|code|token|secret|password|authorization|cookie|sid|name/i;
export function log(event,data={}){
 const safe=Object.fromEntries(Object.entries(data).filter(([k])=>!forbidden.test(k)).map(([k,v])=>[k,typeof v==='string'?v.slice(0,200):v]));
 process.stdout.write(JSON.stringify({at:new Date().toISOString(),event,...safe})+'\n');
}
