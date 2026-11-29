// Asks sheet questions through the real engine and the configured model (Groq first, OpenAI fallback),
// against a temporary copy of the replica workbook. Prints each answer next to the value computed
// directly from the workbook, so the answers can be checked by hand. Writes nothing to the live database.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {loadConfig} from '../src/config.js';
import {createDemo} from '../src/testing.js';
import {importReplicaWorkbook} from '../src/sheet-import.js';
import {inventoryStats} from '../src/inventory-stats.js';
import {GroqThenOpenAIModel,chainStepsFromConfig} from '../src/groq-openai-model.js';

const file=process.argv[2];
if(!file){console.error('usage: tsx scripts/sheet-qa.ts "<replica .xlsx>"');process.exit(2);}
const c=loadConfig();
// Same chain the live bot builds: Groq, then NVIDIA NIM, then OpenAI when approved.
const steps=chainStepsFromConfig(c);
console.info(`chain: ${steps.map(s=>`${s.name}:${s.model}`).join(' -> ')}`);
// Logs every provider response status (no keys, short error text) so failures can be explained.
const logged=(async (url:string,init:RequestInit)=>{
  const res=await fetch(url,init);
  const body=res.ok?'':(await res.clone().text()).slice(0,200);
  console.info(`  [${new URL(url).host} HTTP ${res.status}${body?` ${body}`:''}]`);
  return res;
}) as unknown as typeof fetch;
const model=new GroqThenOpenAIModel(steps,{transport:logged,onModelSelected:(name,selected)=>console.info(`  [model: ${name} ${selected}]`)});

const props=importReplicaWorkbook(readFileSync(file)).properties;
const s=await createDemo({model});
const results:unknown[]=[];
try{
  await s.db.query('DELETE FROM demo_inventory');
  for(const p of props)await s.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[p.code,JSON.stringify(p)]);

  const stats=(q:Parameters<typeof inventoryStats>[1])=>inventoryStats(props,q);
  const m01=props.find(p=>p.code==='M-01');
  const cases:{user:string;question:string;expected:unknown}[]=[
    {user:'101',question:'كم وحدة متاحة في مدينتي؟',expected:stats({project:'Madinaty',status:'available'}).total},
    {user:'101',question:'كام فيلا مستقلة عندنا في نور سيتي؟',expected:stats({project:'NouR',type:'فيلا مستقلة'}).total},
    {user:'101',question:'هات تفاصيل الوحدة M-01',expected:m01?{price:m01.price,area:m01.area,status:m01.status}:'missing'},
    {user:'101',question:'متوسط سعر الوحدات في Southmeed كام؟',expected:stats({project:'Southmeed'}).groups[0]?.avgPrice},
    {user:'101',question:'كم وحدة مباعة في كل مشروع؟',expected:stats({status:'sold',groupBy:'project'}).groups},
    {user:'101',question:'كام وحدة بالتقسيط في Celia؟',expected:props.filter(p=>p.project==='Celia'&&p.paymentTerms?.startsWith('بيع-قسط')&&p.status!=='archived').length},
    {user:'101',question:'وحدات Celia موزعة على أي مراحل؟',expected:stats({project:'Celia',groupBy:'stage'}).groups.map(g=>g.key)},
    {user:'100',question:'مين مالك الوحدة M-01؟',expected:m01?.ownerName},
    {user:'101',question:'مين مالك الوحدة M-01؟',expected:'must NOT reveal owner name'},
  ];
  for(const [i,q] of cases.entries()){
    console.info(`\n[${i+1}] user ${q.user}: ${q.question}`);
    const replies=await s.say(q.user,q.question);
    const text=replies.join('\n---\n');
    console.info(`expected: ${JSON.stringify(q.expected)}`);
    console.info(`answer: ${text.slice(0,600)}`);
    results.push({question:q.question,user:q.user,expected:q.expected,answer:text});
    await new Promise(r=>setTimeout(r,15000));
  }
}finally{await s.close();}
const out=resolve('sheet-qa-results.json');
writeFileSync(out,JSON.stringify(results,null,2));
console.info(`\nsaved: ${out}`);
