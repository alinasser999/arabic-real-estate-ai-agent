// Sheet-backed, read-only evaluation of the real inventory query flow.
import {mkdirSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {connect,SCHEMA} from '../src/db.js';
import {Store} from '../src/store.js';
import {GoogleClient} from '../src/google.js';
import {createGoogleInventory,RealSheetInventory} from '../src/google-real.js';
import {noteValue} from '../src/inventory-stats.js';
import {matchesEvalText,normalizeEvalText,semanticGrade} from './eval-grading.js';
import {serviceOf,transactionOf} from '../src/sheet-text.js';
import type {Property} from '../src/types.js';

const args=process.argv.slice(2),opt=(n:string)=>{const i=args.indexOf(n);return i<0?undefined:args[i+1];};
const judgeEnabled=args.includes('--judge'),demo=args.includes('--demo');
const dry=args.includes('--dry'),limit=Number(opt('--limit')??1000),seed=Number(opt('--seed')??7),pauseMs=Number(opt('--pause')??0),only=opt('--only')?.split(','),outPath=opt('--out')??'./var-eval/sheet-qa-eval-results.json';
interface Case{id:string;group:string;q:string;expect:string[][]}

// Normalize both the wanted value and reply. Keep alternatives within a group; all groups must match.
const norm=normalizeEvalText;
const aliases:[RegExp,string[]][]=[
 [/\bstreet\b|شارع/,['street','شارع']], [/\bgarden\b|حديقه|جاردن/,['garden','حديقه','جاردن']], [/\bpool\b|حمام سباحه/,['pool','حمام سباحه']], [/\blake\b|بحيره/,['lake','بحيره']], [/\blandscape\b|لاندسكيب/,['landscape','لاندسكيب']], [/\bclub\b|نادي/,['club','نادي']], [/open view|فيو مفتوح/,['open view','فيو مفتوح']],
 [/ultra|altra super lux|الترا سوبر لوكس|ألترا سوبر لوكس/,['ultra super lux','altra super lux','الترا سوبر لوكس']], [/super lux|سوبر لوكس/,['super lux','سوبر لوكس']], [/semi finished|نص تشطيب/,['semi finished','نص تشطيب']], [/core ?& ?shell|core shell/,['core & shell','core shell']], [/بيع قسط|بيع بالتقسيط|تقسيط/,['بيع قسط','بيع بالتقسيط','تقسيط']], [/بيع كاش|كاش/,['بيع كاش','كاش']], [/ايجار مفروش|إيجار مفروش/,['ايجار مفروش','إيجار مفروش']], [/ايجار قانون|إيجار قانون جديد/,['ايجار قانون','إيجار قانون جديد']], [/\blux\b|لوكس/,['lux','لوكس']]
];
const numberWords:Record<string,string>={'واحد':'1','واحدة':'1','وحده':'1','اتنين':'2','اثنين':'2','تنين':'2','تلاتة':'3','ثلاثة':'3','اربعة':'4','أربعة':'4','خمسة':'5','ستة':'6','سبعة':'7','تمانية':'8','ثمانية':'8','تسعة':'9','عشرة':'10'};
const variants=(value:string)=>{
 const n=norm(value),out=new Set([n]);
 for(const [word,digit] of Object.entries(numberWords))if(n===digit||n===norm(word))out.add(n===digit?norm(word):digit);
 for(const [re,vs] of aliases)if(re.test(n))for(const alias of vs)out.add(norm(alias));
 return [...out].filter(Boolean);
};
const hit=(reply:string,want:string)=>variants(want).some(value=>matchesEvalText(reply,value));
const grade=(c:Case,reply:string)=>c.expect.flatMap((alts)=>alts.some(w=>hit(reply,w))?[]:[alts.join(' | ')]);

const rng=(s:number)=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};
const aliasesProject:Record<string,string[]>={Madinaty:['مدينتي','madinaty'],NouR:['نور','noor'],Southmeed:['ساوث ميد','southmeed'],Elrehab:['الرحاب','rehab'],Celia:['سيليا','celia'],'EL - Tgamo3':['التجمع','tagamo3']};
const money=(n:number)=>[String(n)];
const value=(p:Property,k:string):string|number|undefined=>{
 const direct:Record<string,()=>unknown>={phase:()=>p.phase,address:()=>p.address,type:()=>p.type,area:()=>p.area,garden:()=>p.garden,bedrooms:()=>p.bedrooms,bathrooms:()=>p.bathrooms,view:()=>p.view,finishing:()=>p.finishing,price:()=>p.price,paid:()=>p.paid,monthlyInstallment:()=>p.monthlyInstallment,yearlyInstallment:()=>p.yearlyInstallment,installmentDuration:()=>p.installmentDuration,reservedOn:()=>p.reservedOn,overage:()=>p.overage,deposit:()=>p.sheet?.['وديعة الصيانة'],lastUpdate:()=>p.lastUpdate,dateAdded:()=>p.sheet?.['تاريخ الإضافة'],service:()=>serviceOf(p),status:()=>p.status,ownerName:()=>p.ownerName,ownerPhone:()=>p.ownerPhone,source:()=>noteValue(p.privateNotes,'المصدر'),team:()=>noteValue(p.privateNotes,'الفريق')};
 const v=direct[k]?.();return v===undefined||v===''?undefined:String(v);
};
const columnNames=['phase','address','type','area','garden','bedrooms','bathrooms','view','finishing','price','paid','monthlyInstallment','yearlyInstallment','installmentDuration','reservedOn','overage','deposit','lastUpdate','dateAdded','service','status','ownerName','ownerPhone','source','team'];
const messy=(code:string,i:number)=>[code,code.toLowerCase().replace('-',' '),code.replace('-','- '),code.replace('-',''),`m ${code.replace(/\D/g,'')}`,`م-${code.replace(/\D/g,'')}`,`M${code.replace(/\D/g,'')}`][i%7]!;
function generate(all:Property[]):Case[]{
 const rand=rng(seed),pick=<T,>(xs:T[])=>xs[Math.floor(rand()*xs.length)]!,cases:Case[]=[];let id=0;const add=(g:string,q:string,e:string[][])=>cases.push({id:`${g}-${++id}`,group:g,q,expect:e});
 const live=all.filter(p=>p.status!=='archived'),avail=live.filter(p=>p.status==='available'),projects=[...new Set(live.map(p=>p.project))],sorted=[...projects].sort((a,b)=>live.filter(p=>p.project===b).length-live.filter(p=>p.project===a).length),projName=(p:string)=>pick(aliasesProject[p]??[p]);
 // Cell coverage: every requested property field with data, sampled deterministically; 25 field cases minimum.
 for(const key of columnNames){const eligible=live.filter(p=>value(p,key)!==undefined);if(!eligible.length)continue;const p=pick(eligible),v=String(value(p,key)),code=messy(p.code,id);
  const label:Record<string,string>={phase:'مرحلة',address:'عنوان',type:'نوع الوحدة',area:'مساحة',garden:'مساحة الجاردن',bedrooms:'عدد غرف النوم',bathrooms:'عدد الحمامات',view:'الإطلالة',finishing:'التشطيب',price:'السعر',paid:'المدفوع',monthlyInstallment:'القسط الشهري',yearlyInstallment:'القسط السنوي',installmentDuration:'مدة التقسيط',reservedOn:'تاريخ الحجز',overage:'الأوفر',deposit:'وديعة الصيانة',lastUpdate:'آخر تحديث',dateAdded:'تاريخ الإضافة',service:'الخدمة',status:'الحالة',ownerName:'اسم المالك',ownerPhone:'رقم المالك',source:'المصدر',team:'الفريق'};
  add(key==='address'||['ownerName','ownerPhone','source','team'].includes(key)?'director-cell':'cell',`${pick([label[key]!,`ممكن اعرف ${label[key]} بتاعة`,`هو ${label[key]} بتاع`])} ${code}؟`,[[v]]);
 }
 // At least two phrase and code variants per representative cell field.
 for(const p of [pick(live.filter(x=>x.area)),pick(live.filter(x=>x.price))]){const k=p.area?'area':'price',v=k==='area'?String(p.area):String(p.price),q=`${k==='area'?'mosa7et':'se3r'} ${messy(p.code,3)} kam?`;add('messy',q,[k==='price'?money(Number(v)):[v]]);}
 {const candidates=live.filter(x=>x.area&&x.price&&x.finishing&&x.phase);if(candidates.length){const p=pick(candidates);add('multi-unit',`قولي مساحة وسعر وتشطيب ${p.code} ومرحلتها`,[[String(p.area)],money(p.price!),[p.finishing!],[p.phase!]]);}}
 // Counts, intersections and status semantics: no explicit status excludes archived only.
 for(const project of sorted.slice(0,5)){const k=avail.filter(p=>p.project===project).length;add('intersection',`كام وحدة متاحة في ${projName(project)}؟`,[[String(k)]]);}
 for(const p of sorted.slice(0,4)){const ps=avail.filter(x=>x.project===p&&x.price!==undefined);if(ps.length){const a=Math.min(...ps.map(x=>x.price!)),b=Math.max(...ps.map(x=>x.price!));const mid=(a+b)/2,k=ps.filter(x=>x.price!>=a&&x.price!<=mid).length;add('ranges',`كام وحدة متاحة في ${projName(p)} سعرها بين ${Math.round(a/1e6)} و ${Math.ceil(mid/1e6)} مليون؟`,[[String(k)],[String(ps.filter(x=>x.price!>=a&&x.price!<=mid).length)]]);}}
 const rents=avail.filter(p=>transactionOf(p)==='rent').length,sales=avail.filter(p=>transactionOf(p)==='sale').length;add('rent-sale','كام وحدة إيجار متاحة مقابل البيع؟',[[String(rents)],[String(sales)]]);
 const gardens=avail.filter(p=>p.garden!==undefined&&p.garden>0).length;add('intersection',`كام وحدة متاحة فيها جاردن؟`,[[String(gardens)]]);
 const bedroomVals=[...new Set(avail.map(p=>p.bedrooms).filter((x):x is number=>x!==undefined))];if(bedroomVals.length){const b=pick(bedroomVals),k=avail.filter(p=>p.bedrooms===b).length;add('intersection',`عدد الوحدات المتاحة اللي فيها ${b} غرف نوم كام؟`,[[String(k)]]);}
 // Aggregate values and extrema, accepting common display rounding.
 for(const project of sorted.slice(0,4))for(const field of ['price','area'] as const){const xs=avail.filter(p=>p.project===project&&p[field]!==undefined).map(p=>p[field]!);if(!xs.length)continue;for(const op of ['avg','min','max','sum'] as const){const n=op==='sum'?xs.reduce((a,b)=>a+b,0):op==='avg'?Math.round(xs.reduce((a,b)=>a+b,0)/xs.length):op==='min'?Math.min(...xs):Math.max(...xs);const ex=field==='price'?money(n):[String(n),String(Math.round(n/1000)*1000)];add('aggregate',`${op==='avg'?'متوسط':op==='sum'?'إجمالي':op==='min'?'أقل': 'أعلى'} ${field==='price'?'السعر':'المساحة'} في ${projName(project)} كام؟`,[ex]);}}
 for(const project of sorted.slice(0,4))for(const [field,label,dir] of [['price','أغلى',1],['price','أرخص',-1],['area','أكبر مساحة',1],['area','أصغر مساحة',-1]] as const){const xs=avail.filter(p=>p.project===project&&p[field]!==undefined);if(!xs.length)continue;const extremum=(dir===1?Math.max:Math.min)(...xs.map(p=>p[field]!)),ties=xs.filter(p=>p[field]===extremum);add('superlative',`${label} وحدة متاحة في ${projName(project)}؟`,[ties.map(p=>p.code)]);}
 for(const project of sorted.slice(0,2)){const row=awaitRow(all,project,1);if(row)add('row',`الصف 1 في ${projName(project)} فيه كود ايه؟`,[[row.code]]);}
 for(const project of sorted.slice(0,2)){const pool=avail.filter(p=>p.project===project);if(pool.length){const p=pick(pool),f=p.finishing&&p.view; if(f){const k=pool.filter(x=>x.finishing===p.finishing&&x.view===p.view).length;add('intersection',`كام وحدة متاحة في ${projName(project)} تشطيب ${p.finishing} وإطلالة ${p.view}؟`,[[String(k)]]);}}}
 const missing=live.find(p=>p.price===undefined);if(missing)add('missing',`سعر ${missing.code} كام؟`,[['مش موجود في الشيت','غير موجود في الشيت','غير متوفر في الشيت']]);const missingArea=live.find(p=>p.area===undefined);if(missingArea)add('missing',`مساحة ${missingArea.code} كام؟`,[['مش موجود في الشيت','غير موجود في الشيت','غير متوفر في الشيت']]);
 for(const field of ['service','finishing'] as const){const vals=[...new Set(live.map(p=>field==='service'?serviceOf(p):p.finishing).filter((x):x is string=>!!x))];if(vals.length>=3)add('distinct',`اذكر 3 قيم مختلفة على الأقل من ${field==='service'?'الخدمات':'التشطيبات'} الموجودة`,vals.slice(0,3).map(v=>[v]));}
 if(sorted.length>=2){const [a,b]=sorted;const ca=avail.filter(p=>p.project===a).length,cb=avail.filter(p=>p.project===b).length;add('comparison',`${projName(a)} ولا ${projName(b)} فيها وحدات متاحة أكتر؟`,ca===cb?[[projName(a),projName(b)]]:[[projName(ca>cb?a:b)]]);}
 // Ten multipart cases; all requested values are required.
 const multipart=live.filter(x=>x.area&&x.price&&x.finishing&&x.phase);for(let i=0;i<10&&multipart.length;i++){const p=pick(multipart);add('multipart',`عايز مساحة وسعر ${p.code}، وكمان تشطيبه ومرحلة الوحدة؟`,[[String(p.area)],money(p.price!),[p.finishing!],[p.phase!]]);}
 return cases;
}
// Inventory rowAt is one-based, with the header excluded and blank rows retaining positions.
const rowCache=new Map<string,Property|null>();function awaitRow(_all:Property[],project:string,n:number){return rowCache.get(`${project}#${n}`)??null;}

async function main(){
 const {createDemo}=await import('../src/testing.js');
 const fixture=demo?await createDemo():undefined;
 const db=fixture?.db??await connect('sqlite::memory:');
 if(!fixture)await db.exec(SCHEMA);
 try{
 const inv=fixture?.inventory??await createGoogleInventory(new GoogleClient(),process.env.GOOGLE_SHEET_MAP??'config/sheet-map.json',new Store(db),process.env.GOOGLE_INTEGRATION_EMAIL!,false) as RealSheetInventory;
 const all=await inv.list(),projects=[...new Set(all.map(p=>p.project))];for(const project of projects)rowCache.set(`${project}#1`,await inv.rowAt(1,project));
 console.info(`sheet: ${all.length} units, projects ${projects.join(', ')}`);let cases=generate(all);if(only)cases=cases.filter(c=>only.includes(c.id));cases=cases.slice(0,limit);
 if(dry){for(const c of cases)console.info(`${c.id.padEnd(22)} [${c.group}] ${c.q} => ${JSON.stringify(c.expect)}`);console.info(`\n${cases.length} cases (dry)`);return;}
 const {loadConfig}=await import('../src/config.js'),{chainStepsFromConfig,GroqThenOpenAIModel}=await import('../src/groq-openai-model.js');
 const steps=chainStepsFromConfig(loadConfig()),model=new GroqThenOpenAIModel(steps,{});
 const judgeModel=judgeEnabled?new GroqThenOpenAIModel(steps,{}):undefined;
 const results:Record<string,unknown>[]=[];const byGroup=new Map<string,[number,number]>();let pass=0,stringPassed=0,judgePassed=0;
 for(const [i,c] of cases.entries()){const sys=await createDemo({model});(sys.tools as any).inventory=inv;const called:string[]=[],orig=sys.tools.call.bind(sys.tools);sys.tools.call=async(ctx,name,raw)=>{called.push(name);return orig(ctx,name,raw);};let reply='',error='';try{reply=(await sys.say('100',c.q)).join('\n');}catch(e){error=(e as Error).message.slice(0,200);}finally{await sys.close();}
  const missing=grade(c,reply);
  const hardFailure=called.includes('request_authorized_export')||!!error;
  const stringPass=!hardFailure&&!missing.length;
  const judge=judgeModel&&!hardFailure?await semanticGrade(judgeModel,c.q,reply,c.expect):undefined;
  const judgePass=!hardFailure&&judge?.pass===true;
  if(called.includes('request_authorized_export'))missing.push('called request_authorized_export');
  if(error)missing.push('error: '+error);
  const ok=stringPass||judgePass;if(ok)pass++;if(stringPass)stringPassed++;if(judgePass)judgePassed++;
  const g=byGroup.get(c.group)??[0,0];g[1]++;if(ok)g[0]++;byGroup.set(c.group,g);
  console.info(`${ok?'PASS':'FAIL'} ${i+1}/${cases.length} ${c.id} expected=${JSON.stringify(c.expect)} reply=${reply.replace(/\s+/g,' ').slice(0,300)}${ok?'':` missing=${missing.join('; ')}`}`);results.push({...c,ok,stringPass,judgePass,judge,missing,reply,tools:called});if(pauseMs>0&&i<cases.length-1)await new Promise(r=>setTimeout(r,pauseMs));
 }
 const rate=(n:number)=>cases.length?Math.round(1000*n/cases.length)/10:0;
 const stringPassRate=rate(stringPassed),judgePassRate=judgeEnabled?rate(judgePassed):null;
 console.info(`String pass rate ${stringPassRate}%${judgeEnabled?`, judge pass rate ${judgePassRate}%`:''}`);
 console.info(`\nSUMMARY ${pass}/${cases.length} passed`);for(const [g,[p,t]] of byGroup)console.info(`  ${g}: ${p}/${t}`);
 const dest=resolve(outPath);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,JSON.stringify({at:new Date().toISOString(),seed,pass,stringPassRate,judgePassRate,total:cases.length,groups:Object.fromEntries(byGroup),results},null,2));console.info(`results: ${dest}`);if(pass!==cases.length)process.exitCode=1;
 }finally{if(fixture)await fixture.close();else await db.close();}
}
await main();
