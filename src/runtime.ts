import {connect,SCHEMA,type Database} from './db.js';
import {Store} from './store.js';
import {DemoInventory,seed} from './inventory.js';
import {LocalMedia,HybridMedia,xlsx} from './media.js';
import {GoogleClient,DriveMedia} from './google.js';
import {createGoogleInventory} from './google-real.js';
import {Tools,toolDefinitions} from './tools.js';
import {Engine} from './engine.js';
import {NanobotBridgeClient} from './nanobot-bridge.js';
import {DemoModel,OpenRouterModel} from './model.js';
import {FreeFallbackModel} from './free-model.js';
import {GroqThenOpenAIModel,chainStepsFromConfig} from './groq-openai-model.js';
import {TelegramAdapter} from './telegram.js';
import type {Config} from './config.js';
import type {MediaStore,MessagingProvider,Inventory} from './types.js';
import {mkdir,open,unlink,readFile,stat} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {LocalWhisperSpeech,OpenAISpeech} from './speech.js';
import {KnowledgePipeline,configuredEmbedder} from './knowledge.js';
import {createTavilySearch} from './external-search.js';
import {createLangfuseTelemetry} from './observability.js';
import type {TelemetrySink} from './observability.js';

// A crashed worker leaves its lock file behind; reclaim it only when the recorded PID is gone.
// ponytail: small race if two starts reclaim at the same instant; systemd runs one instance.
// ponytail: PID reuse after a reboot can look alive; add a boot-id check if that ever happens.
export async function acquireWorkerLock(lockPath:string){
  for(let attempt=0;attempt<2;attempt++){
    try{const file=await open(lockPath,'wx',0o600);await file.writeFile(String(process.pid));return file;}
    catch(error){
      if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;
      if(attempt===1||!(await lockIsStale(lockPath)))break;
      await unlink(lockPath).catch(()=>{});
    }
  }
  throw new Error('Worker lock exists. Stop the other worker; verify stale lock before manual removal.');
}
async function lockIsStale(lockPath:string){
  const text=await readFile(lockPath,'utf8').catch(()=>undefined);
  if(text===undefined)return true;
  const pid=Number(text.trim());
  if(Number.isSafeInteger(pid)&&pid>0){
    try{process.kill(pid,0);return false;}// alive (or owned by another user): keep the lock
    catch(error){return (error as NodeJS.ErrnoException).code==='ESRCH';}
  }
  // Empty or half-written file: another worker may be between open and write. Reclaim only if clearly old.
  const info=await stat(lockPath).catch(()=>undefined);
  return !!info&&Date.now()-info.mtimeMs>10000;
}

export async function createRuntime(c:Config){
  let releaseLock=async()=>{};
  let cleanupDb:Database|undefined;
  let telemetry:TelemetrySink|undefined;
  try{
  if(c.LANGFUSE_ENABLED==='true')telemetry=await createLangfuseTelemetry({publicKey:c.LANGFUSE_PUBLIC_KEY!,secretKey:c.LANGFUSE_SECRET_KEY!,baseUrl:c.LANGFUSE_BASE_URL});
  if(c.DATABASE_URL.startsWith('sqlite:')){
    const lockPath=resolve(c.DATABASE_URL.slice(7)+'.worker-lock');await mkdir(dirname(lockPath),{recursive:true});
    const file=await acquireWorkerLock(lockPath);releaseLock=async()=>{await file.close();await unlink(lockPath);};
  }
  const db=await connect(c.DATABASE_URL);cleanupDb=db;
  if(c.DATABASE_URL.startsWith('postgres')){const [lock]=await db.query<{locked:boolean}>('SELECT pg_try_advisory_lock(714021901) AS locked');if(!lock?.locked){await db.close();throw new Error('another-worker-active');}}
  if(c.NODE_ENV!=='production'){
    if(c.DATABASE_URL.startsWith('postgres'))await db.exec('CREATE SCHEMA IF NOT EXISTS leader; REVOKE ALL ON SCHEMA leader FROM PUBLIC;');
    await db.exec(SCHEMA);
  }
  const store=new Store(db);
  let inventory:Inventory;let media:MediaStore;
  if(c.INVENTORY_PROVIDER==='fictional'){await seed(db);inventory=new DemoInventory(db);media=new LocalMedia(db,c.MEDIA_DIR);}
  else{const client=new GoogleClient();inventory=await createGoogleInventory(client,c.GOOGLE_SHEET_MAP,store,c.GOOGLE_INTEGRATION_EMAIL!,c.GOOGLE_WRITES_ENABLED==='true'&&c.GOOGLE_LOCK_PREFLIGHT_APPROVED==='true',c.GOOGLE_DRIVE_FOLDER_ID!);media=new HybridMedia(new LocalMedia(db,c.MEDIA_DIR),new DriveMedia(client,c.GOOGLE_DRIVE_FOLDER_ID!,store,id=>(inventory as any).isUnitFolder?.(id)===true));}
  const providers=new Map<string,MessagingProvider>();
  if(c.CHANNEL==='telegram')providers.set('telegram',new TelegramAdapter(c.TELEGRAM_BOT_TOKEN!,media));
  else providers.set('mock',{channel:'mock',send:async(to,m)=>{console.log(JSON.stringify({to,...m}));}});
  // Groq, then NVIDIA NIM, then OpenAI (paid, only when the owner has explicitly approved it).
  const groqOpenAISteps=c.MODEL_PROVIDER==='groq_openai'?chainStepsFromConfig(c):[];
  const model=c.MODEL_PROVIDER==='groq_openai'?new GroqThenOpenAIModel(groqOpenAISteps,{onModelSelected:(name,selected)=>console.info(`model-selected: ${name}; model=${selected}`)}):c.MODEL_PROVIDER==='nvidia_groq'?new FreeFallbackModel(c.NVIDIA_NIM_API_KEY!,c.GROQ_API_KEY!,{openrouterKey:c.OPENROUTER_API_KEY,onUnavailable:(provider,status)=>console.warn(`model-unavailable: ${provider}; status=${status}; free-chain-only`),onModelSelected:(provider,model)=>console.info(`model-selected: ${provider}; model=${model}`)}):c.MODEL_PROVIDER==='openrouter'?new OpenRouterModel(c.OPENROUTER_API_KEY!,c.OPENROUTER_MODEL):new DemoModel();
  const search=c.TAVILY_API_KEY&&c.EXTERNAL_SEARCH_SOURCES_APPROVED==='true'?createTavilySearch(c.TAVILY_API_KEY):undefined;
  const tools=new Tools(store,inventory,media,rows=>media.put(xlsx(rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),search);
  if(c.RAG_ENABLED==='true')tools.knowledge=new KnowledgePipeline(store,configuredEmbedder(c),c.INVENTORY_PROVIDER==='fictional',c.RAG_REAL_DATA_APPROVED==='true',{inventory:()=>inventory.list()});
  const engine=new Engine(store,tools,model,providers);
  if(c.UNDERSTAND_LAYER==='on'&&model instanceof GroqThenOpenAIModel)engine.understandingModel=model;
  const judgeSteps=chainStepsFromConfig(c).filter(step=>step.name==='groq'||(step.name==='openai'&&c.MODEL_PROVIDER==='groq_openai'));
  if(c.DAILY_REVIEW_ENABLED==='true'&&judgeSteps.length&&(c.INVENTORY_PROVIDER==='fictional'||c.MODEL_PROVIDER==='groq_openai')){
    engine.dailyReview={model:new GroqThenOpenAIModel(judgeSteps.sort((a,b)=>Number(b.name==='groq')-Number(a.name==='groq'))),time:c.DAILY_REVIEW_TIME};
  }
  const nanobotAgent=c.NANOBOT_AGENT_ENABLED==='true'?new NanobotBridgeClient(c.NANOBOT_RUNTIME_URL,c.NANOBOT_BRIDGE_SECRET!):undefined;
  if(nanobotAgent){engine.setNanobotAgent(nanobotAgent);await nanobotAgent.configure(toolDefinitions);}
  engine.telemetry=telemetry;
  engine.speechReplyMode=c.SPEECH_REPLY_MODE;
  let localSpeech:LocalWhisperSpeech|undefined;
  if(c.SPEECH_PROVIDER==='openai')engine.speech=new OpenAISpeech(c.OPENAI_API_KEY!,c.SPEECH_STT_MODEL,c.SPEECH_TTS_MODEL,c.SPEECH_VOICE);
  else if(c.SPEECH_PROVIDER==='local'){localSpeech=new LocalWhisperSpeech({python:c.SPEECH_PYTHON,model:c.SPEECH_MODEL,modelDir:c.SPEECH_MODEL_DIR,language:c.SPEECH_LANGUAGE,threads:c.SPEECH_CPU_THREADS});engine.speech=localSpeech;}
  // Interrupted inbound events are quarantined, not replayed over possible external writes.
  await db.query("UPDATE inbox SET status='interrupted' WHERE status='processing'");
  await db.query("UPDATE outbox SET status='uncertain' WHERE status='sending'");
  await db.query("UPDATE pending SET status='uncertain' WHERE status='executing'");
  return {db,store,inventory,media,tools,engine,providers,nanobotAgent,close:async()=>{await localSpeech?.close();await telemetry?.close?.().catch(()=>{});await db.close();await releaseLock();}};
  }catch(error){await telemetry?.close?.().catch(()=>{});await cleanupDb?.close().catch(()=>{});await releaseLock().catch(()=>{});throw error;}
}
