import {runDailyReview} from './daily-review.js';
import type {Engine} from './engine.js';
import {qualityReportText} from './data-quality.js';
export function cairoNow(ms:number){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return {date:`${p.year}-${p.month}-${p.day}`,time:`${p.hour}:${p.minute}`};}
// At-most-once: last_run_date is claimed before the synthetic message is queued; the normal engine path (model, tools, role checks) produces the report.
export async function runDueReports(engine:Engine){
  const {store}=engine;const {date,time}=cairoNow(store.now());
  const due=await store.db.query<{id:string;channel:string;user_id:string;chat_id:string;time_hhmm:string;instructions:string}>("SELECT s.id,s.channel,s.user_id,s.chat_id,s.time_hhmm,s.instructions FROM report_schedules s JOIN employees e ON e.id=s.employee_id JOIN identities i ON i.employee_id=e.id AND i.channel=s.channel AND i.user_id=s.user_id WHERE s.active=1 AND e.active=1 AND e.role IN ('director','deputy') AND s.time_hhmm<=? AND (s.last_run_date IS NULL OR s.last_run_date<>?)",[time,date]);
  for(const r of due){
    const claimed=await store.db.query('UPDATE report_schedules SET last_run_date=? WHERE id=? AND (last_run_date IS NULL OR last_run_date<>?) RETURNING id',[date,r.id,date]);if(!claimed.length)continue;
    await store.accept({id:`sched-${r.id}-${date}`,channel:r.channel as any,userId:r.user_id,chatId:r.chat_id,chatType:'private',text:`تقرير مجدول (الساعة ${r.time_hhmm}): ${r.instructions}`});
    await store.accept({id:`sched-${r.id}-${date}-chart`,channel:r.channel as any,userId:r.user_id,chatId:r.chat_id,chatType:'private',text:'اعمل شارت للمتاح والمحجوز والمباع حسب المشروع'});
  }
  await runWeeklyDataQuality(engine,date,time);

}

export async function runDueDailyReview(engine:Engine){
  if(!engine.dailyReview)return;
  const {date,time}=cairoNow(engine.store.now());
  if(time>=engine.dailyReview.time)await runDailyReview(engine,date,engine.dailyReview.model);
}

async function runWeeklyDataQuality(engine:Engine,date:string,time:string){
  const {store,tools}=engine;
  if(process.env.LEADER_WEEKLY_DATA_QUALITY==='false'||!tools.inventory.dataQuality||!engine.providers.has('telegram')
    ||time<'10:00'||new Date(date+'T00:00:00Z').getUTCDay()!==0)return;
  const recipients=await store.db.query<{employee_id:string;user_id:string}>(
    "SELECT e.id AS employee_id,MIN(i.user_id) AS user_id FROM employees e JOIN identities i ON i.employee_id=e.id WHERE e.active=1 AND e.role='director' AND i.channel='telegram' GROUP BY e.id",
  );
  if(!recipients.length)return;
  const key='weekly-data-quality';
  if((await store.db.query('SELECT key FROM settings WHERE key=? AND value=?',[key,date])).length)return;
  const text=qualityReportText(await tools.inventory.dataQuality());
  await store.db.transaction(async()=>{
    const claimed=await store.db.query('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE settings.value<excluded.value RETURNING key',[key,date]);
    if(!claimed.length)return;
    for(const recipient of recipients){
      const input={id:key,channel:'telegram' as const,userId:recipient.user_id,chatId:recipient.user_id,chatType:'private',text:''};
      const employee=await store.employee(input).catch(()=>undefined);
      if(employee?.id===recipient.employee_id&&employee.role==='director')await engine.context(input,employee).emit({text});
    }
  });
}
