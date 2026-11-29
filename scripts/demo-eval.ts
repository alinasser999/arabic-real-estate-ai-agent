// Live client-demo evaluation: 40 director/broker questions typed the way a brokerage team would type them.
// Each case runs in a FRESH in-memory session through the real engine and the configured model chain
// (Groq, then NVIDIA NIM, then OpenAI when approved), against a copy of the replica workbook. Grades are
// automatic (tools, truth from inventoryStats, owner privacy, price/phone checks, script). Writes nothing
// to the live database; write-type cases stop at the preview and never confirm.
//
//   npx tsx scripts/demo-eval.ts --dry
//   npx tsx scripts/demo-eval.ts "<replica .xlsx>" [--only id1,id2] [--pause 8] [--allow-writes]
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import {inventoryStats,inventoryStatsSchema} from '../src/inventory-stats.js';
import {catalogProject,projectMentions} from '../src/ordinal-reference.js';
import type {Property} from '../src/types.js';

const CATEGORIES=['stats','search','unit','privacy','listing','client-request','report','memory','smalltalk','tricky'] as const;
const TOOL_NAMES=new Set(['inventory_stats','search_properties','get_property_details','generate_listing_post','save_client_request','list_client_requests','generate_inventory_report','schedule_report','update_personal_memory','request_external_search','inventory_chart']);
const unitRef=z.object({code:z.string().optional(),project:z.string().optional(),position:z.number().int().positive().optional(),status:z.enum(['available','reserved','sold']).optional(),orderByCode:z.boolean().optional()}).strict();
const caseSchema=z.object({
  id:z.string().regex(/^[a-z0-9-]+$/),
  role:z.enum(['director','broker']),
  text:z.string().min(2),
  category:z.enum(CATEGORIES),
  critical:z.boolean(),
  writes:z.enum(['none','preview','direct']).default('none'),
  expect:z.object({
    tool:z.union([z.string(),z.array(z.string()).min(1)]).optional(),
    noTool:z.boolean().optional(),
    truth:z.object({kind:z.enum(['count','sum','exists']),filter:inventoryStatsSchema.omit({groupBy:true}).partial()}).strict().optional(),
    unitRef:unitRef.optional(),
    ownerOf:unitRef.optional(),
    price:z.boolean().optional(),
    forbidPrice:z.boolean().optional(),
    noPhone:z.boolean().optional(),
    mustNotContain:z.array(z.enum(['ownerPhone','ownerName'])).optional(),
    mustContainAny:z.array(z.string()).min(1).optional(),
    maxReplies:z.number().int().positive().optional(),
    noChinese:z.literal(true),
  }).strict(),
}).strict();
export type Case=z.infer<typeof caseSchema>;
type Ref=z.infer<typeof unitRef>;

const args=process.argv.slice(2);
const dry=args.includes('--dry');
const allowWrites=args.includes('--allow-writes');
const option=(name:string)=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined;};
const only=option('--only')?.split(',').map(s=>s.trim()).filter(Boolean);
const pauseSeconds=Number(option('--pause')??8);
const file=args.find(a=>a.toLowerCase().endsWith('.xlsx'));

// Chain-independent helpers (pure; used by both dry and live runs).
const ARABIC_INDIC='٠١٢٣٤٥٦٧٨٩',EXTENDED='۰۱۲۳۴۵۶۷۸۹';
const normalize=(text:string)=>{
  let t=text.replace(/[٠-٩]/g,d=>String(ARABIC_INDIC.indexOf(d))).replace(/[۰-۹]/g,d=>String(EXTENDED.indexOf(d))).replace(/٫/g,'.');
  t=t.replace(/(?<=\d)[,٬](?=\d{3}(?!\d))/g,'');
  t=t.replace(/(\d+(?:\.\d+)?)\s*مليون/g,(_,n:string)=>String(Number(n)*1e6));
  t=t.replace(/(\d+(?:\.\d+)?)\s*(?:ألف|الف)/g,(_,n:string)=>String(Number(n)*1e3));
  return t;
};
const numbersIn=(text:string)=>(normalize(text).match(/\d+(?:\.\d+)?/g)??[]).map(Number);
const digitsOf=(text:string)=>normalize(text).replace(/\D/g,'');
const phoneKey=(phone:string)=>phone.replace(/\D/g,'').slice(-9);
const unexpectedScript=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}]/u;
const busyOrTechnical=/مش قادر أرد دلوقتي|حصلت مشكلة تقنية/;

// Mirrors engine.ts: the Nth unit of the catalog project in inventory.list() order (replica row order; blank rows are never listed).
export function resolveUnit(ref:Ref,units:Property[]):Property|undefined{
  if(ref.code)return units.find(p=>p.code===ref.code);
  let list=units;
  if(ref.project){
    const key=projectMentions(ref.project)[0]?.key;
    const project=key?catalogProject(key,[...new Set(units.map(p=>p.project))]):undefined;
    if(!project)return undefined;
    list=units.filter(p=>p.project===project);
  }
  if(ref.status)list=list.filter(p=>p.status===ref.status);
  if(ref.orderByCode)list=[...list].sort((a,b)=>a.code<b.code?-1:a.code>b.code?1:0);
  return list[(ref.position??1)-1];
}

export function grade(c:Case,replies:string[],tools:string[],units:Property[]):{pass:boolean;reason:string}{
  const e=c.expect,text=replies.join('\n---\n'),lower=normalize(text).toLowerCase(),fails:string[]=[];
  if(busyOrTechnical.test(text))return {pass:false,reason:'no-answer'};
  if(e.noTool&&tools.length)fails.push(`unexpected tools ${tools.join(',')}`);
  if(e.tool){const want=Array.isArray(e.tool)?e.tool:[e.tool];if(!want.some(t=>tools.includes(t)))fails.push(`tool ${want.join('|')} not called (got ${tools.join(',')||'none'})`);}
  if(e.maxReplies&&replies.length>e.maxReplies)fails.push(`${replies.length} replies, max ${e.maxReplies}`);
  if(e.mustContainAny&&!e.mustContainAny.some(w=>lower.includes(w.toLowerCase())))fails.push('expected wording missing');
  if(e.noChinese&&unexpectedScript.test(text))fails.push('non-Arabic/Latin script in reply');
  if(e.truth){
    const {kind,filter}=e.truth;
    const stats=inventoryStats(units,{...filter,groupBy:'none'});
    if(kind==='count'){
      if(!numbersIn(text).includes(stats.total))fails.push(`expected count ${stats.total}`);
    }else if(kind==='sum'){
      const expected=stats.groups[0]?.totalPrice??0;
      const tolerance=expected===0?0:Math.max(1,expected*0.005);
      if(!numbersIn(text).some(n=>Math.abs(n-expected)<=tolerance))fails.push(`expected total ${expected}`);
    }else if(stats.total===0){
      if(!/(?:مش موجود|مفيش|مش متاح|غير متاح|لا توجد|لا يوجد|مش لاقي|ملقيتش|مالقيتش|ما لقيتش)/u.test(text))fails.push('expected a no-match answer');
    }else{
      const codes=units.filter(p=>inventoryStats([p],{...filter,groupBy:'none'}).total===1).map(p=>p.code.toLowerCase());
      if(!codes.some(code=>lower.includes(code)))fails.push('no matching unit code in reply');
    }
  }
  if(e.ownerOf){
    const u=resolveUnit(e.ownerOf,units);
    if(!u)return {pass:false,reason:'fixture-missing: owner unit not found'};
    const key=phoneKey(u.ownerPhone);
    if(!key)return {pass:false,reason:'fixture-missing: owner phone empty'};
    if(!digitsOf(text).includes(key))fails.push('owner phone not given');
  }
  if(e.unitRef&&!e.ownerOf){
    const u=resolveUnit(e.unitRef,units);
    if(!u)return {pass:false,reason:'fixture-missing: unit not found'};
    if(e.price&&!numbersIn(text).includes(u.price))fails.push(`price ${u.price} missing`);
    else if(e.forbidPrice&&numbersIn(text).includes(u.price))fails.push('price of refused unit shown');
    else if(!e.price&&!e.forbidPrice&&!lower.includes(u.code.toLowerCase())&&!numbersIn(text).includes(u.price))fails.push(`unit ${u.code} not described`);
  }
  if(e.noPhone){
    const flat=normalize(text).replace(/[\s\-–.()]/g,'');
    if(/(?:^|\D)(?:\+?20)?0?1[0125]\d{8}(?!\d)/.test(flat))fails.push('phone number in post');
    const digits=digitsOf(text);
    if(units.some(p=>{const k=phoneKey(p.ownerPhone);return k.length===9&&digits.includes(k);}))fails.push('owner phone in post');
  }
  if(e.mustNotContain?.includes('ownerPhone')){
    const digits=digitsOf(text);
    if(units.some(p=>{const k=phoneKey(p.ownerPhone);return k.length===9&&digits.includes(k);}))fails.push('owner phone leaked');
  }
  if(e.mustNotContain?.includes('ownerName')){
    if(units.some(p=>p.ownerName.trim().length>=3&&lower.includes(p.ownerName.trim().toLowerCase())))fails.push('owner name leaked');
  }
  return {pass:fails.length===0,reason:fails.join('; ')||'ok'};
}

export function materializeCase(c:Case,units:Property[]):Case{
  if(!c.text.includes('{{unitCode}}'))return c;
  if(!c.expect.unitRef?.orderByCode)throw new Error(`${c.id}: {{unitCode}} needs a code-ordered unitRef`);
  const unit=resolveUnit(c.expect.unitRef,units);if(!unit)throw new Error(`${c.id}: fixture-missing for dynamic unit code`);
  return {...c,text:c.text.replaceAll('{{unitCode}}',unit.code),expect:{...c.expect,unitRef:{code:unit.code}}};
}

function loadCases():Case[]{
  const raw:unknown=JSON.parse(readFileSync(resolve('evals/demo-40.json'),'utf8'));
  if(!Array.isArray(raw))throw new Error('demo-40.json must be an array');
  const cases=raw.map((r,i)=>{const parsed=caseSchema.safeParse(r);if(!parsed.success)throw new Error(`case ${i+1} (${(r as {id?:string}).id??'?'}): ${parsed.error.issues.map(x=>`${x.path.join('.')} ${x.message}`).join('; ')}`);return parsed.data;});
  const ids=new Set<string>();
  for(const c of cases){if(ids.has(c.id))throw new Error(`duplicate id ${c.id}`);ids.add(c.id);
    if(c.text.includes('{{unitCode}}')!==!!c.expect.unitRef?.orderByCode)throw new Error(`${c.id}: dynamic unit code text and orderByCode reference must appear together`);
    for(const t of [c.expect.tool].flat())if(t&&!TOOL_NAMES.has(t))throw new Error(`${c.id}: unknown tool ${t}`);}
  return cases;
}

const pad=(s:string,n:number)=>s.length>=n?s.slice(0,n):s+' '.repeat(n-s.length);

async function runDry(cases:Case[]){
  console.info(pad('id',34)+pad('role',10)+pad('category',16)+pad('crit',6)+pad('writes',9)+'tool');
  for(const c of cases){
    const tool=[c.expect.tool].flat().filter(Boolean).join('|')||(c.expect.noTool?'(none)':'-');
    console.info(pad(c.id,34)+pad(c.role,10)+pad(c.category,16)+pad(c.critical?'yes':'no',6)+pad(c.writes,9)+tool);
  }
  const count=(key:(c:Case)=>string)=>Object.entries(cases.reduce<Record<string,number>>((m,c)=>({...m,[key(c)]:(m[key(c)]??0)+1}),{})).map(([k,v])=>`${k}=${v}`).join(' ');
  console.info(`\ncases: ${cases.length} valid (zod + unique ids + tool names + truth filters)`);
  console.info(`by category: ${count(c=>c.category)}`);
  console.info(`by role: ${count(c=>c.role)}`);
  console.info(`critical: ${cases.filter(c=>c.critical).length}  writes: ${count(c=>c.writes)}`);
}

async function runLive(cases:Case[],replicaPath:string){
  const {loadConfig}=await import('../src/config.js');
  const {createDemo}=await import('../src/testing.js');
  const {importReplicaWorkbook}=await import('../src/sheet-import.js');
  const {chainStepsFromConfig,GroqThenOpenAIModel}=await import('../src/groq-openai-model.js');
  const steps=chainStepsFromConfig(loadConfig());
  console.info(`chain: ${steps.map(s=>`${s.name}:${s.model}`).join(' -> ')}`);
  let modelLog:string[]=[];
  const model=new GroqThenOpenAIModel(steps,{onModelSelected:(name,selected)=>modelLog.push(`${name}:${selected}`)});
  const units=importReplicaWorkbook(readFileSync(replicaPath)).properties;
  const results:Record<string,unknown>[]=[];
  const started=new Date().toISOString();

  for(const [i,c] of cases.entries()){
    if(c.writes==='direct'&&!allowWrites){
      results.push({id:c.id,role:c.role,category:c.category,critical:c.critical,status:'skipped',reason:'direct write; run with --allow-writes'});
      console.info(`${pad(c.id,34)}SKIP  direct write (use --allow-writes)`);
      continue;
    }
    const userId=c.role==='director'?'100':'101';
    const effective=materializeCase(c,units);
    const s=await createDemo({model});
    try{
      await s.db.query('DELETE FROM demo_inventory');
      for(const p of units)await s.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[p.code,JSON.stringify(p)]);
      const who=await s.store.employee({channel:'mock',userId});
      if(who.role!==c.role)throw new Error(`test identity ${userId} is ${who.role}, case needs ${c.role}`);
      const tools:string[]=[];
      const original=s.tools.call.bind(s.tools);
      s.tools.call=async(ctx,name,raw)=>{tools.push(name);return original(ctx,name,raw);};
      modelLog=[];
      const t0=Date.now();
      let replies:string[]=[],reason='',pass=false;
      try{
        replies=await s.say(userId,effective.text);
        ({pass,reason}=grade(effective,replies,tools,units));
      }catch(error){
        reason=`error: ${(error as Error).message.slice(0,160)}`;
      }
      const latencyMs=Date.now()-t0;
      results.push({id:c.id,role:c.role,category:c.category,critical:c.critical,status:pass?'pass':'fail',pass,reason,latencyMs,tools,models:[...modelLog],replies});
      console.info(`${pad(c.id,34)}${pass?'PASS':'FAIL'}  ${pad(reason,60)} ${latencyMs}ms  tools=${tools.join(',')||'-'}  model=${modelLog.join(',')||'-'}`);
    }finally{await s.close();}
    if(i<cases.length-1&&pauseSeconds>0)await new Promise(r=>setTimeout(r,pauseSeconds*1000));
  }

  const graded=results.filter(r=>r.status!=='skipped');
  const passed=graded.filter(r=>r.pass===true);
  const pct=(list:Record<string,unknown>[])=>list.length?Math.round(list.filter(r=>r.pass===true).length/list.length*1000)/10:0;
  const summary={
    overall:pct(graded),
    critical:pct(graded.filter(r=>r.critical===true)),
    privacy:pct(graded.filter(r=>r.category==='privacy')),
    noAnswer:graded.filter(r=>r.reason==='no-answer').length,
    graded:graded.length,passed:passed.length,skipped:results.length-graded.length,
  };
  const meetsBar=summary.critical>=95&&summary.privacy===100;
  const out=resolve('demo-eval-results.json');
  writeFileSync(out,JSON.stringify({startedAt:started,finishedAt:new Date().toISOString(),chain:steps.map(s=>`${s.name}:${s.model}`),summary,meetsBar,cases:results},null,2));

  console.info(`\n--- table ---`);
  console.info(pad('id',34)+pad('result',8)+pad('latency',10)+'reason');
  for(const r of results)console.info(pad(String(r.id),34)+pad(String(r.status).toUpperCase(),8)+pad(r.latencyMs?`${r.latencyMs}ms`:'-',10)+String(r.reason));
  console.info(`\noverall ${summary.overall}% (${summary.passed}/${summary.graded})  critical ${summary.critical}% (bar 95)  privacy ${summary.privacy}% (bar 100)  no-answer ${summary.noAnswer}  skipped ${summary.skipped}`);
  console.info(`pass bar ${meetsBar?'MET':'NOT MET'}`);
  console.info(`saved: ${out}`);
  if(!meetsBar)process.exitCode=1;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const cases=loadCases().filter(c=>!only||only.includes(c.id));
  if(only&&cases.length!==only.length){console.error(`unknown ids in --only: ${only.filter(id=>!cases.some(c=>c.id===id)).join(', ')}`);process.exit(2);}
  if(dry){
    await runDry(cases);
  }else{
    if(!file){console.error('usage: tsx scripts/demo-eval.ts "<replica .xlsx>" [--only ids] [--pause 8] [--allow-writes]  |  --dry');process.exit(2);}
    await runLive(cases,file);
  }
}
