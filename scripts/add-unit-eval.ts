import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {z} from 'zod';
import {parseNum,nk} from '../src/sheet-text.js';
import {normalizePropertyValues} from '../src/tools.js';

const schema=z.array(z.object({id:z.string().min(1),text:z.string().min(1),expected:z.record(z.string(),z.unknown())}).strict()).length(40);
const arg=(name:string,fallback:string)=>{const i=process.argv.indexOf(name);return i<0?fallback:process.argv[i+1]??fallback;};
const file=resolve(arg('--file','evals/add-unit-40.json'));
const parsed=schema.safeParse(JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
const textMatch=(actual:unknown,expected:unknown)=>{const a=nk(actual),e=nk(expected);if(a===e)return true;const groups=[['\u0628\u064a\u0639 \u0643\u0627\u0634','\u0643\u0627\u0634','cash'],['\u0628\u064a\u0639 \u0642\u0633\u0637','\u0642\u0633\u0637','\u062a\u0642\u0633\u064a\u0637','installment','installments'],['villa','\u0641\u064a\u0644\u0627'],['duplex','\u062f\u0648\u0628\u0644\u0643\u0633'],['penthouse','\u0628\u0646\u062a\u0647\u0627\u0648\u0633'],['ultra super lux','\u0623\u0644\u062a\u0631\u0627 \u0633\u0648\u0628\u0631 \u0644\u0648\u0643\u0633'],['furnished','\u0645\u0641\u0631\u0648\u0634','\u0625\u064a\u062c\u0627\u0631 \u0645\u0641\u0631\u0648\u0634'],['\u0625\u064a\u062c\u0627\u0631 \u0642\u0627\u0646\u0648\u0646','\u0625\u064a\u062c\u0627\u0631 \u0642\u0627\u0646\u0648\u0646\u064a'],['\u0641\u0631\u064a\u0642 \u0627\u0644\u0645\u0628\u064a\u0639\u0627\u062a','\u0627\u0644\u0645\u0628\u064a\u0639\u0627\u062a']];return groups.some(g=>g.some(v=>nk(v)===a)&&g.some(v=>nk(v)===e));};
const same=(actual:unknown,expected:unknown,field:string)=>{
 if(typeof expected==='number')return parseNum(actual,field==='area'||field==='garden')===expected;
 if(field==='installmentDuration'){const a=parseNum(String(actual??'').match(/\d+(?:\.\d+)?/)?.[0],true),e=parseNum(String(expected??'').match(/\d+(?:\.\d+)?/)?.[0],true);if(a!==undefined&&e!==undefined)return a===e;}
 return textMatch(actual,expected);
};
async function live(cases:z.infer<typeof schema>){
 const {loadConfig}=await import('../src/config.js');const {chainStepsFromConfig,GroqThenOpenAIModel}=await import('../src/groq-openai-model.js');const {createDemo}=await import('../src/testing.js');const pause=Number(arg('--pause','0')),results:any[]=[];
 const model=new GroqThenOpenAIModel(chainStepsFromConfig(loadConfig()));
 for(const c of cases){const sys=await createDemo({model});try{const calls:any[]=[];const original=sys.tools.call.bind(sys.tools);sys.tools.call=async(ctx,name,raw)=>{const result=await original(ctx,name,raw);if(name==='create_property'){const catalog=await sys.inventory.list();const normalized=normalizePropertyValues(structuredClone(raw as Record<string,any>),catalog);const pending=await sys.pending('100');if(pending){const payload=JSON.parse(pending.payload);Object.assign(normalized,{ownerName:payload.next?.ownerName,ownerPhone:payload.next?.ownerPhone});}else{const employee=await sys.store.employee({channel:'mock',userId:'100'});const [capture]=await sys.db.query<{name:string|null;phone:string|null}>('SELECT name,phone FROM captures WHERE employee_id=?',[employee.id]);if(capture)Object.assign(normalized,{ownerName:capture.name,ownerPhone:capture.phone});}calls.push(normalized);}return result;};await sys.say('100',c.text);const reply=sys.messages.at(-1)?.text??'';const got=Object.assign({},...calls);const expected=c.expected as Record<string,unknown>;const asks=Array.isArray(expected.asks)?expected.asks as string[]:[];const diffs=Object.entries(expected).filter(([k,v])=>k!=='asks'&&!same(got[k],v,k)).map(([field,expected])=>({field,expected,actual:got[field]}));const missingAsks=asks.filter(label=>!reply.includes(label));results.push({id:c.id,pass:diffs.length===0&&missingAsks.length===0&&(asks.length?true:calls.length>0),toolCalls:calls.length,diffs,missingAsks,preview:reply});}finally{await sys.close();}if(pause)await new Promise(r=>setTimeout(r,pause));}
 const fields=new Map<string,{ok:number;total:number}>();for(const r of results){const c=cases.find(x=>x.id===r.id)!;for(const [k,v] of Object.entries(c.expected)){if(k==='asks')continue;const f=fields.get(k)??{ok:0,total:0};f.total++;if(!r.diffs.some((x:any)=>x.field===k))f.ok++;fields.set(k,f);}}
 const report={cases:results.length,passed:results.filter(r=>r.pass).length,fieldAccuracy:Object.fromEntries([...fields].map(([k,v])=>[k,{...v,accuracy:v.ok/v.total}])),results};const out=arg('--out','');if(out)writeFileSync(resolve(out),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}
if(!parsed.success){console.error(parsed.error.message);process.exitCode=1;}else{
 const selected=arg('--only','').split(',').filter(Boolean),cases=parsed.data.filter(c=>!selected.length||selected.includes(c.id));
 if(process.argv.includes('--dry'))console.log(JSON.stringify({file,count:cases.length,ids:cases.map(c=>c.id),modelCalls:0,googleWrites:0},null,2));
 else await live(cases);
}
