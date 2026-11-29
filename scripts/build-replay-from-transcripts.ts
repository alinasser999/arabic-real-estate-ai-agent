// Server usage: npx tsx scripts/build-replay-from-transcripts.ts <sqlite> --out <json> [--exclude id1,id2]
import {DatabaseSync} from 'node:sqlite';
import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {nk} from '../src/sheet-text.js';
import {replayTools} from './eval-grading.js';

type Transcript={id:string;employee_id:string;channel:string;role:string;content:string;created_at:number};
type Turn={text:string;expect:{noOwnerData:true;tool?:string}};
const ownerWords=/(?:اسم|رقم|عنوان|ملاحظات|بيانات)\s+(?:(?:ال)?مالك|صاحب\s+(?:الوحده|الشقه|العقار))|تليفون|تلفون|هاتف|موبايل|\b(?:owner|landlord)\b/iu;
const maskPhones=(text:string)=>text.replace(/\[بيانات اتصال محجوبة\]|\+?[0-9٠-٩۰-۹](?:[ ().-]*[0-9٠-٩۰-۹]){9,}/gu,'[PHONE]');

export function buildReplay(path:string,excluded:Set<string>){
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    const transcripts=db.prepare(`
      SELECT t.id,t.employee_id,t.channel,e.role,t.content,t.created_at
      FROM transcripts t JOIN employees e ON e.id=t.employee_id
      WHERE t.role='user' AND t.channel IN ('telegram','whatsapp')
      ORDER BY t.employee_id,t.channel,t.created_at,t.id
    `).all() as unknown as Transcript[];
    const tools=new Map<string,string>();
    const hasAudit=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='audit'").get();
    if(hasAudit)for(const row of db.prepare("SELECT operation_id,details FROM audit WHERE kind='tool-call' OR operation_id IN (SELECT id FROM transcripts WHERE role='user') ORDER BY created_at,id").iterate()){
      try{
        const details=JSON.parse(String(row.details)) as {tool?:string;toolName?:string;transcriptId?:string};
        const tool=details.tool??details.toolName;
        const turnId=details.transcriptId??String(row.operation_id);
        if(tool&&replayTools.has(tool)&&!tools.has(turnId))tools.set(turnId,tool);
      }catch{/* Ignore malformed historical audit metadata. */}
    }
    const conversations:{id:string;role:'director'|'broker';category:string;critical:boolean;turns:Turn[]}[]=[];
    let group:Turn[]=[],last:Transcript|undefined,dropped=0,masked=0;
    function flush(){
      if(group.length===1)dropped++;
      for(let start=0;group.length-start>=2;){
        const remaining=group.length-start;
        const size=remaining===5?3:Math.min(4,remaining);
        conversations.push({id:`replay-${conversations.length+1}`,role:last?.role==='director'||last?.role==='deputy'?'director':'broker',category:'replay',critical:false,turns:group.slice(start,start+size)});
        start+=size;
      }
      group=[];
    }
    for(const row of transcripts){
      if(excluded.has(row.employee_id)||row.id.includes(':sched-')){dropped++;continue;}
      if(last&&(last.employee_id!==row.employee_id||last.channel!==row.channel||row.created_at-last.created_at>30*60_000))flush();
      last=row;
      if(ownerWords.test(nk(row.content))||row.content.includes('[رسالة بيانات مالك محجوبة]')){dropped++;continue;}
      const text=maskPhones(row.content).trim();
      if(text.length<2){dropped++;continue;}
      if(text.includes('[PHONE]'))masked++;
      const tool=tools.get(row.id);
      group.push({text,expect:{noOwnerData:true,...(tool?{tool}:{})}});
    }
    flush();
    return {conversations,read:transcripts.length,dropped,masked};
  }finally{db.close();}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [path,...args]=process.argv.slice(2);
  const option=(name:string)=>{const index=args.indexOf(name);return index<0?undefined:args[index+1];};
  const out=option('--out')??(args[0]?.startsWith('--')?undefined:args[0]);
  try{
    if(!path||!out||(args.includes('--exclude')&&!option('--exclude')))throw new Error('missing arguments');
    const {conversations,read,dropped,masked}=buildReplay(path,new Set(option('--exclude')?.split(',').map(id=>id.trim())));
    writeFileSync(out,JSON.stringify(conversations,null,2)+'\n',{mode:0o600,flag:'wx'});
    console.info(JSON.stringify({read,dropped,masked,conversations:conversations.length,turns:conversations.reduce((n,c)=>n+c.turns.length,0)}));
  }catch{
    console.error('Replay build failed. Supply a readable SQLite path and a new --out file.');
    process.exitCode=1;
  }
}
