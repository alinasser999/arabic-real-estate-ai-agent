import {loadConfig} from '../src/config.js';
import {TelegramAdapter} from '../src/telegram.js';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {parse} from 'dotenv';
for(const file of ['.env','.env.example','.env.txt'])if(existsSync(file)){
 const values=parse(readFileSync(file));const value=values.TELEGRAM_BOT_TOKEN;
 console.log(JSON.stringify({file,tokenPresent:!!value?.trim(),tokenFormatValid:/^\d+:[A-Za-z0-9_-]+$/.test(value??''),looksLikeUnassignedToken:/^\d+:[A-Za-z0-9_-]+$/m.test(readFileSync(file,'utf8'))}));
}
const wantPending=process.argv.includes('--telegram-pending');
try{
 const c=loadConfig();
 console.log(JSON.stringify({configuration:'valid',channel:c.CHANNEL,mode:c.TELEGRAM_MODE,inventory:c.INVENTORY_PROVIDER,model:c.MODEL_PROVIDER,tokenPresent:!!c.TELEGRAM_BOT_TOKEN,tokenFormatValid:/^\d+:[A-Za-z0-9_-]+$/.test(c.TELEGRAM_BOT_TOKEN??'')}));
 let lockRunning=false;let savedOffset:number|undefined;
 if(c.DATABASE_URL.startsWith('sqlite:')){
  const path=resolve(c.DATABASE_URL.slice(7)+'.worker-lock');
  if(existsSync(path)){const pid=Number(readFileSync(path,'utf8'));lockRunning=false;if(Number.isSafeInteger(pid)&&pid>0)try{process.kill(pid,0);lockRunning=true;}catch{}console.log(JSON.stringify({workerLock:true,processRunning:lockRunning,pid}));}
  const file=c.DATABASE_URL.slice(7);
  if(existsSync(file)){
   const db=new DatabaseSync(file,{readOnly:true});
   const count=(sql:string)=>{try{return Number((db.prepare(sql).get() as {n?:number}|undefined)?.n??0);}catch{return null;}};
   const [offsetRow]=db.prepare('SELECT value FROM settings WHERE key=?').all('telegram-offset') as {value:string}[];
   savedOffset=Number(offsetRow?.value);
   console.log(JSON.stringify({queues:{
    inboxQueued:count("SELECT COUNT(*) AS n FROM inbox WHERE status='queued'"),
    inboxProcessing:count("SELECT COUNT(*) AS n FROM inbox WHERE status='processing'"),
    inboxInterrupted:count("SELECT COUNT(*) AS n FROM inbox WHERE status='interrupted'"),
    outboxQueued:count("SELECT COUNT(*) AS n FROM outbox WHERE status='queued'"),
    outboxUncertain:count("SELECT COUNT(*) AS n FROM outbox WHERE status='uncertain'"),
    pendingActions:count("SELECT COUNT(*) AS n FROM pending WHERE status='pending'"),
   },telegramOffset:Number.isSafeInteger(savedOffset)?savedOffset:null}));
   db.close();
  }
 }
 if(c.CHANNEL==='telegram'){
  const tg=new TelegramAdapter(c.TELEGRAM_BOT_TOKEN!,{} as any);
  try{const me=await tg.api('getMe',{});console.log(JSON.stringify({telegramAuthentication:'ok',username:me.username}));}catch(error){console.log(JSON.stringify({telegramAuthentication:'failed',category:error instanceof Error?error.message:'unknown'}));}
  if(wantPending&&Number.isSafeInteger(savedOffset)){
   const offset=savedOffset as number;
   if(lockRunning)console.log(JSON.stringify({telegramPendingUpdates:'worker-lock-active; stop the worker before probing or the poller may be interrupted'}));
   else try{
    const updates=await tg.api('getUpdates',{offset,timeout:0,limit:100,allowed_updates:['message','callback_query']});
    console.log(JSON.stringify({telegramPendingUpdates:Array.isArray(updates)?updates.length:null}));
   }catch(error){console.log(JSON.stringify({telegramPendingUpdates:'probe-failed',category:error instanceof Error?error.message:'unknown'}));}
  }
 }
}catch(error){
 if(error&&typeof error==='object'&&'issues' in error)console.log(JSON.stringify({configuration:'invalid',fields:(error as any).issues.map((i:any)=>({path:i.path,code:i.code}))}));
 else console.log(JSON.stringify({configuration:'invalid',category:error instanceof Error?error.message:'unknown'}));
 process.exitCode=1;
}
