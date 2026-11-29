import type {Store} from './store.js';
import type {Context} from './tools.js';
import type {Property} from './types.js';
import {redactOwnerData} from './security.js';
import {nk} from './sheet-text.js';

type Scope=Pick<Context,'employee'|'channel'|'chatId'>;
const scope=(ctx:Scope)=>[ctx.employee.id,ctx.channel,ctx.chatId];

export async function receiveFeedback(store:Store,ctx:Context,callback:string|undefined,text:string,hasMedia:boolean,catalog:()=>Promise<Property[]>){
  const vote=callback?.match(/^rate:([0-9a-f-]{36}):(up|down)$/u);
  if(vote){
    const [exchange]=await store.db.query<{id:string}>('SELECT id FROM answer_exchanges WHERE id=? AND employee_id=? AND channel=? AND chat_id=? AND rateable=1',[vote[1],...scope(ctx)]);
    if(!exchange)return true;
    const rating=vote[2]!;
    const inserted=await store.db.transaction(async()=>{
      const rows=await store.db.query('INSERT INTO feedback(id,employee_id,channel,chat_id,transcript_id,rating,created_at,reason_pending) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id',[exchange.id,...scope(ctx),exchange.id,rating,store.stamp(),rating==='down'?1:0]);
      if(rows.length&&rating==='down')await store.db.query('UPDATE feedback SET reason_pending=0 WHERE employee_id=? AND channel=? AND chat_id=? AND id<>? AND reason_pending=1',[...scope(ctx),exchange.id]);
      return rows.length>0;
    });
    if(inserted&&rating==='down')await ctx.emit({text:'إيه اللي كان غلط؟'});
    return true;
  }
  if(callback||hasMedia||!text.trim()||text.startsWith('/'))return false;
  const [pending]=await store.db.query<{id:string}>('SELECT id FROM feedback WHERE employee_id=? AND channel=? AND chat_id=? AND reason_pending=1 ORDER BY created_at DESC LIMIT 1',scope(ctx));
  if(!pending)return false;
  const reason=redactOwnerData(text,await catalog()).slice(0,2000);
  const saved=await store.db.query('UPDATE feedback SET reason=?,reason_pending=0 WHERE id=? AND reason_pending=1 RETURNING id',[reason,pending.id]);
  if(saved.length)await ctx.emit({text:'سجلت ملاحظتك.'});
  return saved.length>0;
}

function trigrams(text:string){
  const value=nk(text);
  return new Set(Array.from({length:Math.max(0,value.length-2)},(_,i)=>value.slice(i,i+3)));
}
export function questionSimilarity(a:string,b:string){
  const left=trigrams(a),right=trigrams(b);
  let shared=0;
  for(const gram of left)if(right.has(gram))shared++;
  return shared/(left.size+right.size-shared||1);
}

export async function recordImplicitFeedback(store:Store,ctx:Context,current:string){
  if(!ctx.transcriptId||current.startsWith('[')||current.trim().startsWith('/'))return;
  const recent=await store.db.query<{id:string;question:string}>(`SELECT a.id,q.content AS question
    FROM answer_exchanges a JOIN transcripts q ON q.id=a.question_id
    WHERE a.employee_id=? AND a.channel=? AND a.chat_id=? AND a.question_id<>?
    AND q.id IN (SELECT id FROM conversation_questions WHERE employee_id=? AND channel=? AND chat_id=? AND id<>? ORDER BY created_at DESC LIMIT 3)
    ORDER BY a.created_at DESC LIMIT 12`,[...scope(ctx),ctx.transcriptId,...scope(ctx),ctx.transcriptId]);
  const correction=/لا\s+مش\s+ده|غلط|انت\s+عبيط|مش\s+ده\s+اللي\s+طلبته|متغيرش/u.test(nk(current));
  const target=correction?recent[0]:recent.find(row=>questionSimilarity(row.question,current)>=0.8);
  if(target)await store.db.query("INSERT INTO feedback(id,employee_id,channel,chat_id,transcript_id,rating,reason,created_at) VALUES(?,?,?,?,?,'implicit',?,?) ON CONFLICT(id) DO NOTHING",
    ['implicit:'+ctx.transcriptId,...scope(ctx),target.id,correction?'تصحيح أو اعتراض':'تكرار السؤال',store.stamp()]);
}
