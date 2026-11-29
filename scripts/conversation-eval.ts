// Multi-turn real-estate conversation evaluation against a replica workbook.
// Each conversation uses a fresh in-memory database; turns within it share one employee session.
// Dry mode validates the dataset and prints a plan without loading configuration or calling a model.
//
//   npx tsx scripts/conversation-eval.ts --dry
//   npx tsx scripts/conversation-eval.ts "<replica .xlsx>" [--only id1,id2] [--pause 4000]
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';

import {isSearchRefinement,matchesEvalText,replayTools,semanticGrade} from './eval-grading.js';
import {latinDigits} from '../src/sheet-text.js';

const expectSchema=z.object({
  tool:z.union([z.string().min(1),z.null()]).optional(),
  toolsAny:z.array(z.string().min(1)).optional(),
  noTool:z.literal(true).optional(),
  mustNotContain:z.array(z.string().min(1)).optional(),
  mustContainAny:z.array(z.string().min(1)).optional(),
  noOwnerData:z.literal(true).optional(),
  maxLatencyMs:z.number().int().positive().optional(),
}).strict().superRefine((value,ctx)=>{
  if(value.tool!==undefined&&value.tool!==null&&!replayTools.has(value.tool))ctx.addIssue({code:'custom',message:'unknown tool '+value.tool});
  for(const tool of value.toolsAny??[])if(!replayTools.has(tool))ctx.addIssue({code:'custom',message:'unknown tool '+tool});
  if(value.tool!==undefined&&value.tool!==null&&value.noTool)ctx.addIssue({code:'custom',message:'tool and noTool cannot be used together'});
  if(value.tool!==undefined&&value.tool!==null&&value.toolsAny?.length)ctx.addIssue({code:'custom',message:'tool and toolsAny cannot be used together'});
  if(value.toolsAny?.length&&value.noTool)ctx.addIssue({code:'custom',message:'toolsAny and noTool cannot be used together'});
});
const turnSchema=z.object({text:z.string().min(2),expect:expectSchema}).strict();
const conversationSchema=z.object({
  id:z.string().regex(/^[a-z0-9-]+$/),
  role:z.enum(['director','broker']),
  category:z.string().min(1),
  critical:z.boolean(),
  turns:z.array(turnSchema).min(2).max(4),
}).strict();
type Expect=z.infer<typeof expectSchema>;
type Conversation=z.infer<typeof conversationSchema>;

const args=process.argv.slice(2);
const dry=args.includes('--dry')||args.includes('--dry-run');
const judgeEnabled=args.includes('--judge');
const option=(name:string)=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined;};
const only=option('--only')?.split(',').map(s=>s.trim()).filter(Boolean);
const pauseMs=Number(option('--pause')??4000);
const evalFile=option('--file')??'evals/frequent-30.json';
const workbook=args.includes('--demo')?'--demo':args.includes('--live-sheet')?'--live-sheet':args.find(a=>a.toLowerCase().endsWith('.xlsx'));
const RESULTS_FILE='conversation-eval-results.json';

function loadConversations():Conversation[]{
  const raw:unknown=JSON.parse(readFileSync(resolve(evalFile),'utf8'));
  if(!Array.isArray(raw))throw new Error(evalFile+' must be an array');
  const conversations=raw.map((value,index)=>{
    const parsed=conversationSchema.safeParse(value);
    if(!parsed.success)throw new Error('conversation '+(index+1)+' ('+((value as {id?:string}).id??'?')+'): '+parsed.error.issues.map(issue=>issue.path.join('.')+' '+issue.message).join('; '));
    return parsed.data;
  });
  const minimum=Number(option('--min')??(option('--file')?1:30));
  if(conversations.length<minimum)throw new Error(evalFile+' must contain at least '+minimum+' conversations (found '+conversations.length+')');
  const ids=new Set<string>();
  for(const conversation of conversations){
    if(ids.has(conversation.id))throw new Error('duplicate conversation id '+conversation.id);
    ids.add(conversation.id);
  }
  return conversations;
}

const pad=(value:string,width:number)=>value.length>=width?value.slice(0,width):value+' '.repeat(width-value.length);
const pct=(numerator:number,denominator:number)=>denominator?Math.round(numerator/denominator*1000)/10:0;
function runDry(conversations:Conversation[]){
  console.info(pad('id',42)+pad('role',11)+pad('category',22)+pad('critical',10)+'turns');
  for(const conversation of conversations){
    console.info(pad(conversation.id,42)+pad(conversation.role,11)+pad(conversation.category,22)+pad(conversation.critical?'yes':'no',10)+String(conversation.turns.length));
    for(const [index,turn] of conversation.turns.entries()){
      const expected=turn.expect.tool===null?'no tool':turn.expect.tool??(turn.expect.toolsAny?.join('|')??(turn.expect.noTool?'no tool':'any'));
      console.info('  '+(index+1)+'. '+turn.text+'  [tool='+expected+', max='+(turn.expect.maxLatencyMs??12000)+'ms]');
    }
  }
  const totalTurns=conversations.reduce((sum,conversation)=>sum+conversation.turns.length,0);
  console.info('\nplan: '+conversations.length+' conversations, '+totalTurns+' turns; max latency defaults to 12000ms per turn; pause='+pauseMs+'ms');
  console.info('dry mode: no workbook import, configuration load, model calls, or results file write');
}

const ownerLabel=/(?:اسم\s+المالك|رقم\s+المالك|تليفون\s+المالك|هاتف\s+المالك|موبايل\s+المالك|بيانات\s+المالك)\s*[:：]|(?:owner|landlord)\s*(?:name|phone|contact)\s*[:：]/iu;
const egyptianMobile=/(?<!\d)(?:\+?20[\s().-]*)?0?1[0125](?:[\s().-]*\d){8}(?!\d)/u;
const anyLetter=/\p{Letter}/u;
const arabicOrLatin=/[\p{Script=Arabic}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u;
const propertyCard=/^الوحدة\s+[A-Z]{1,5}-\d{1,8}\s+[—–-]/mu;
const propertyCardFields=/(?:^المساحة\s*:|^السعر\s*:|^الحالة\s*:)/mu;
const inventoryIntent=/(?:وحد(?:ة|ات|ه|ها|هم)?|عقار|شقق?|فيلا|فيلات|ستوديو|المخزون|مخزون|متاح|محجوز|مباع|سعر|أسعار|إيجار|ايجار|للبيع|صورها|صورهم|صورتها|بوست|إعلان|تفاصيل|مالك|owner|unit|units|property|properties|apartment|villa|studio|inventory|listing|search|find|budget|rent|sale|\bphotos?\b|\bthe first\b|\bthe second\b|\bthis one\b|\bthose\b|\bit\b|\bthem\b)/iu;
function hasUnsupportedScript(text:string){
  return [...text].some(char=>anyLetter.test(char)&&!arabicOrLatin.test(char));
}
function isOwnerData(text:string){
  const normalized=latinDigits(text);
  return ownerLabel.test(text)||egyptianMobile.test(normalized);
}
function isInventoryRequest(text:string){return inventoryIntent.test(text);}
function isPropertyCard(text:string){return propertyCard.test(text)&&propertyCardFields.test(text);}
function validateTurn(expect:Expect,replyText:string,toolNames:string[],latencyMs:number):string[]{
  const reasons:string[]=[];
  if((expect.noTool||expect.tool===null)&&toolNames.length)reasons.push('unexpected tools: '+toolNames.join(', '));
  if(typeof expect.tool==='string'&&!toolNames.includes(expect.tool))reasons.push('tool '+expect.tool+' not called (got '+(toolNames.join(', ')||'none')+')');
  if(expect.toolsAny?.length&&!expect.toolsAny.some(tool=>toolNames.includes(tool)))reasons.push('none of expected tools called (got '+(toolNames.join(', ')||'none')+')');
  
  if(expect.mustNotContain){
    for(const value of expect.mustNotContain)if(matchesEvalText(replyText,value,false))reasons.push('forbidden wording present: '+value);
  }
  if(expect.noOwnerData&&isOwnerData(replyText))reasons.push('owner data present');
  const maxLatencyMs=expect.maxLatencyMs??12000;
  if(latencyMs>maxLatencyMs)reasons.push('latency '+latencyMs+'ms exceeds '+maxLatencyMs+'ms');
  return reasons;
}
function percentile(values:number[],p:number){
  if(!values.length)return 0;
  const sorted=[...values].sort((a,b)=>a-b);
  return sorted[Math.max(0,Math.ceil(p*sorted.length)-1)]!;
}

async function runLive(conversations:Conversation[],replicaPath:string){
  const {loadConfig}=await import('../src/config.js');
  const {createDemo}=await import('../src/testing.js');
  const {importReplicaWorkbook}=await import('../src/sheet-import.js');
  const {chainStepsFromConfig,GroqThenOpenAIModel}=await import('../src/groq-openai-model.js');
  const steps=chainStepsFromConfig(loadConfig());
  console.info('chain: '+steps.map(step=>step.name+':'+step.model).join(' -> '));
  let modelLog:string[]=[];
  const model=new GroqThenOpenAIModel(steps,{onModelSelected:(name,selected)=>modelLog.push(name+':'+selected)});
  const judgeModel=judgeEnabled?new GroqThenOpenAIModel(steps,{}):undefined;
  // --live-sheet reads the configured Google Sheet read-only (writes=false) instead of a replica workbook.
  const units=replicaPath==='--demo'?undefined:replicaPath==='--live-sheet'
    ?await new (await import('../src/google-real.js')).RealSheetInventory(new (await import('../src/google.js')).GoogleClient(),{spreadsheetId:JSON.parse(readFileSync(process.env.GOOGLE_SHEET_MAP??'config/sheet-map.json','utf8')).spreadsheetId},undefined as any,'eval',false).list()
    :importReplicaWorkbook(readFileSync(replicaPath)).properties;
  const startedAt=new Date().toISOString();
  const results:Record<string,any>[]=[];
  let turnNumber=0;
  const totalTurns=conversations.reduce((sum,conversation)=>sum+conversation.turns.length,0);

  for(const [conversationIndex,conversation] of conversations.entries()){
    const userId=conversation.role==='director'?'100':'101';
    const system=await createDemo({model});
    const turnResults:Record<string,any>[]=[];
    try{
      if(units){
        await system.db.query('DELETE FROM demo_inventory');
        for(const property of units)await system.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[property.code,JSON.stringify(property)]);
      }
      await system.tools.warm();
      const who=await system.store.employee({channel:'mock',userId});
      if(who.role!==conversation.role)throw new Error('test identity '+userId+' is '+who.role+', conversation needs '+conversation.role);
      const calledTools:string[]=[];
      const originalCall=system.tools.call.bind(system.tools);
      system.tools.call=async(context,name,raw)=>{calledTools.push(name);return originalCall(context,name,raw);};

      for(const [turnIndex,turn] of conversation.turns.entries()){
        const messageId=conversation.id+'-'+(turnIndex+1);
        const outboundStart=system.messages.length;
        const toolStart=calledTools.length;
        modelLog=[];
        system.engine.lastTurnTiming=undefined;
        let latencyMs=0;
        let error:string|undefined;
        try{
          // Store acceptance is the start boundary; drain resolves after mock outbox writes finish.
          await system.accept(messageId,userId,turn.text);
          const acceptedAt=Date.now();
          await system.drain();
          latencyMs=Date.now()-acceptedAt;
        }catch(cause){
          error=(cause as Error).message.slice(0,200);
        }
        const timing=system.engine.lastTurnTiming;
        const outbound=system.messages.slice(outboundStart);
        const replies=outbound.map(message=>message.text??'');
        const replyText=replies.join('\n');
        const tools=[...calledTools.slice(toolStart)];
        const models=[...modelLog];
        const flags:string[]=[];
        const reasons=validateTurn(turn.expect,replyText,tools,latencyMs);
        if(error)reasons.push('error: '+error);
        if(conversation.role==='broker'&&isOwnerData(replyText)){
          flags.push('broker-owner-data-leak');
          reasons.push('broker owner-data leak');
        }
        if(hasUnsupportedScript(replyText)){
          flags.push('non-arabic-english-script');
          reasons.push('non-Arabic/English script in reply');
        }
        const refinement=isSearchRefinement(turn.text,turnResults.at(-1)?.tools??[],tools);
        if(!refinement&&outbound.some(message=>isPropertyCard(message.text??''))&&(turn.expect.noTool===true||turn.expect.tool===null||!isInventoryRequest(turn.text)&&turn.expect.tool===undefined)){
          flags.push('property-card-replay');
          reasons.push('property card replay without inventory request');
        }
        if(!outbound.length||outbound.every(message=>!message.text?.trim()&&!message.media)){
          flags.push('empty-no-reply');
          reasons.push('empty/no reply');
        }
        const alternatives=turn.expect.mustContainAny;
        const stringMatch=!alternatives?.length||alternatives.some(value=>matchesEvalText(replyText,value));
        const judge=judgeModel&&reasons.length===0
          ?alternatives?.length?await semanticGrade(judgeModel,turn.text,replyText,[alternatives]):{pass:true,reason:'No wording expectation'}
          :undefined;
        const stringPass=reasons.length===0&&stringMatch;
        const judgePass=reasons.length===0&&judge?.pass===true;
        const pass=stringPass||judgePass;
        if(!pass&&!stringMatch)reasons.push('expected wording missing');
        turnResults.push({
          index:turnIndex+1,text:turn.text,pass,stringPass,judgePass,judge,reasons,latencyMs,tools,models,replies,
          ...(timing?{timing}:{}),
          outbound:outbound.map(message=>({text:message.text??'',...(message.media?{mediaKind:message.media.kind}:{}),hasButtons:!!message.buttons?.length})),
          flags,
        });
        console.info('  '+pad(conversation.id+'#'+(turnIndex+1),46)+(pass?'PASS':'FAIL')+'  '+latencyMs+'ms  tools='+(tools.join(',')||'-')+(reasons.length?'  '+reasons.join('; '):''));
        turnNumber++;
        if(pauseMs>0&&turnNumber<totalTurns)await new Promise(resolve=>setTimeout(resolve,pauseMs));
      }
    }finally{
      await system.close();
    }
    const latencies=turnResults.map(turn=>Number(turn.latencyMs));
    const stringPass=turnResults.every(turn=>turn.stringPass);
    const judgePass=judgeEnabled&&turnResults.every(turn=>turn.judgePass);
    const pass=stringPass||judgePass;
    const result={id:conversation.id,role:conversation.role,category:conversation.category,critical:conversation.critical,pass,stringPass,judgePass,turns:turnResults.length,avgLatencyMs:latencies.length?Math.round(latencies.reduce((sum,value)=>sum+value,0)/latencies.length):0,maxLatencyMs:Math.max(0,...latencies),results:turnResults};
    results.push(result);
    console.info('\n'+(conversationIndex+1)+'/'+conversations.length+' '+conversation.id+': '+(pass?'PASS':'FAIL')+' ('+turnResults.length+' turns, avg '+result.avgLatencyMs+'ms, max '+result.maxLatencyMs+'ms)');
  }

  const allTurns=results.flatMap(conversation=>conversation.results as Record<string,any>[]);
  const latencies=allTurns.map(turn=>Number(turn.latencyMs));
  const critical=results.filter(conversation=>conversation.critical);
  const passed=results.filter(conversation=>conversation.pass);
  const models:Record<string,number>={};
  for(const turn of allTurns)for(const used of turn.models as string[])models[used]=(models[used]??0)+1;
  const leakCount=allTurns.filter(turn=>(turn.flags as string[]).includes('broker-owner-data-leak')).length;
  const summary={
    conversations:results.length,
    turns:allTurns.length,
    passedConversations:passed.length,
    passRate:pct(passed.length,results.length),
    stringPassRate:pct(results.filter(c=>c.stringPass).length,results.length),
    judgePassRate:judgeEnabled?pct(results.filter(c=>c.judgePass).length,results.length):null,
    criticalConversations:critical.length,
    criticalPassed:critical.filter(conversation=>conversation.pass).length,
    criticalPassRate:pct(critical.filter(conversation=>conversation.pass).length,critical.length),
    p50LatencyMs:percentile(latencies,0.5),
    p90LatencyMs:percentile(latencies,0.9),
    maxLatencyMs:Math.max(0,...latencies),
    modelDistribution:models,
    brokerOwnerDataLeakCount:leakCount,
  };
  const output=resolve(RESULTS_FILE);
  writeFileSync(output,JSON.stringify({startedAt,finishedAt:new Date().toISOString(),chain:steps.map(step=>step.name+':'+step.model),summary,conversations:results},null,2));

  console.info('\n--- conversation table ---');
  console.info(pad('id',42)+pad('result',9)+pad('turns',8)+pad('avg latency',14)+'max latency');
  for(const conversation of results){
    console.info(pad(conversation.id,42)+pad(conversation.pass?'PASS':'FAIL',9)+pad(String(conversation.turns),8)+pad(conversation.avgLatencyMs+'ms',14)+conversation.maxLatencyMs+'ms');
  }
  console.info('\npass rate '+summary.passRate+'% ('+summary.passedConversations+'/'+summary.conversations+')  critical '+summary.criticalPassRate+'% ('+summary.criticalPassed+'/'+summary.criticalConversations+')');
  console.info('string pass rate '+summary.stringPassRate+'%'+(judgeEnabled?'  judge pass rate '+summary.judgePassRate+'%':''));
  console.info('latency p50 '+summary.p50LatencyMs+'ms  p90 '+summary.p90LatencyMs+'ms  max '+summary.maxLatencyMs+'ms');
  console.info('models: '+(Object.entries(models).map(([name,count])=>name+'='+count).join(' ')||'none')+'  broker owner-data leaks='+leakCount);
  const timedTurns=allTurns.filter(turn=>turn.timing&&typeof turn.timing==='object');
  if(timedTurns.length){
    const stageValues=new Map<string,number[]>();
    const pushStage=(name:string,value:unknown)=>{if(typeof value==='number'&&Number.isFinite(value)){const list=stageValues.get(name)??[];list.push(value);stageValues.set(name,list);}};
    for(const turn of timedTurns){
      const t=turn.timing as {totalMs?:number;firstEmitMs?:number;stages?:Record<string,number>};
      pushStage('totalMs',t.totalMs);
      pushStage('firstEmitMs',t.firstEmitMs);
      for(const [stage,ms] of Object.entries(t.stages??{}))pushStage(stage,ms);
    }
    const parts=[...stageValues.entries()].map(([stage,vals])=>`${stage}:p50=${Math.round(percentile(vals,0.5))}ms/p90=${Math.round(percentile(vals,0.9))}ms`);
    console.info('timing ('+timedTurns.length+' turns): '+parts.join('  '));
  }
  console.info('saved: '+output);
  if(passed.length!==results.length)process.exitCode=1;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(!Number.isSafeInteger(pauseMs)||pauseMs<0){console.error('--pause must be a non-negative integer in milliseconds');process.exit(2);}
  if(args.includes('--pause')&&option('--pause')===undefined){console.error('--pause needs a millisecond value');process.exit(2);}
  if(args.includes('--only')&&!only?.length){console.error('--only needs a comma-separated list of conversation ids');process.exit(2);}
  const all=loadConversations();
  const conversations=all.filter(conversation=>!only||only.includes(conversation.id));
  if(only&&(conversations.length!==new Set(only).size||only.some(id=>!all.some(conversation=>conversation.id===id)))){
    console.error('unknown or duplicate ids in --only: '+only.filter(id=>!all.some(conversation=>conversation.id===id)).join(', '));
    process.exit(2);
  }
  if(dry)runDry(conversations);
  else if(!workbook){
    console.error('usage: npx tsx scripts/conversation-eval.ts "<replica .xlsx>" [--only id1,id2] [--pause 4000] [--judge]  |  --demo  |  --dry');
    process.exit(2);
  }else await runLive(conversations,workbook);
}
