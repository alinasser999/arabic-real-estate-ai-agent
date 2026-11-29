import {expect,test} from 'vitest';
import {createDemo} from '../src/testing.js';
import {cairoNow,runDueDailyReview} from '../src/scheduled-reports.js';
import {AdminService} from '../src/admin-service.js';
import type {Model,Outbound} from '../src/types.js';

test('daily review runs after Cairo time, validates JSON, redacts each exchange and reports once',async()=>{
  const demo=await createDemo();
  try{
    let now=Date.parse('2026-11-19T21:25:00Z');
    demo.store.now=()=>now;
    const director=await demo.store.employee({channel:'mock',userId:'100'});
    await demo.store.addEmployee(director,'telegram','200');
    await demo.store.addEmployee(director,'dashboard',director.id);
    const summary:Outbound[]=[];
    demo.engine.providers.set('telegram',{channel:'telegram',send:async(_to,message)=>{summary.push(message);}});
    const unit=await demo.property('M-01');
    await demo.manualEdit('M-01',{address:'86-973A-612'});
    await demo.say('100','عايز بيانات صاحب الوحدة M-01');
    await demo.say('100','عايز تفاصيل M-02');
    const [privateReply]=await demo.db.query<{id:string}>("SELECT id FROM answer_exchanges WHERE employee_id='e0' ORDER BY created_at LIMIT 1");
    expect(privateReply).toBeDefined();
    await demo.db.query('UPDATE transcripts SET content=? WHERE id=?',[
      'المالك '+unit.ownerName+' '+unit.ownerPhone+' العنوان 86-973A-612',privateReply!.id]);
    const calls:string[]=[];
    const judge:Model={complete:async(messages,tools,options)=>{
      expect(tools).toEqual([]);
      expect(options?.jsonSchema?.name).toBe('exchange_review');
      calls.push(messages[1]!.content!);
      return {role:'assistant',content:messages[1]!.content!.includes('M-01')
        ?JSON.stringify({ok:false,issue:'ignored_condition',note:'الرد تجاهل المطلوب'})
        :JSON.stringify({ok:false,issue:'unrecognized',note:'invalid verdict'})};
    }};
    await runDueDailyReview(demo.engine);
    expect(calls).toEqual([]);
    demo.engine.dailyReview={model:judge,time:'23:30'};
    expect(cairoNow(now).time).toBe('23:25');
    await runDueDailyReview(demo.engine);
    expect(calls).toEqual([]);
    now+=10*60*1000;
    await runDueDailyReview(demo.engine);
    await runDueDailyReview(demo.engine);
    await demo.drain();
    expect(calls).toHaveLength(2);
    expect(calls.join(' ')).not.toContain(unit.ownerName);
    expect(calls.join(' ')).not.toContain(unit.ownerPhone);
    expect(calls.join(' ')).not.toContain('86-973A-612');
    expect(await demo.db.query('SELECT ok,issue FROM review_findings')).toEqual([{ok:0,issue:'ignored_condition'}]);
    expect(summary).toHaveLength(1);
    expect(summary[0]?.text).toContain('ignored_condition · 1');
    expect(summary[0]?.text).not.toContain(unit.ownerName);
    const service=new AdminService(demo.store,demo.tools);
    expect((await service.replyQuality(director)).items).toMatchObject([{kind:'judge',rating:'ignored_condition',reason:'الرد تجاهل المطلوب'}]);
  }finally{await demo.close();}
});

test('daily judge caps at 200 distinct exchanges and ignores the previous Cairo day',async()=>{
  const demo=await createDemo();
  try{
    const now=Date.parse('2026-11-19T21:35:00Z');
    demo.store.now=()=>now;
    const [base]=await demo.db.query<{id:string}>("SELECT id FROM employees WHERE id='e1'");
    await demo.db.transaction(async()=>{
      for(let i=0;i<202;i++){
        const at=i===201?now-86400000:now-10000+i;
        const id='fake-'+i;
        await demo.db.query('INSERT INTO transcripts(id,employee_id,channel,role,content,created_at) VALUES(?,?,?,?,?,?)',[id,base!.id,'mock','user','طلب '+i,at]);
        for(const suffix of ['a','b']){
          await demo.db.query('INSERT INTO transcripts(id,employee_id,channel,role,content,created_at) VALUES(?,?,?,?,?,?)',[id+suffix,base!.id,'mock','assistant','رد '+suffix,at]);
          await demo.db.query('INSERT INTO answer_exchanges(id,question_id,employee_id,channel,chat_id,created_at) VALUES(?,?,?,?,?,?)',[id+suffix,id,base!.id,'mock','101',at]);
        }
      }
    });
    const seen:string[]=[];
    demo.engine.dailyReview={time:'23:30',model:{complete:async(messages)=>{
      seen.push(messages[1]!.content!);
      return {role:'assistant',content:'{"ok":true,"issue":null,"note":"تمام"}'};
    }}};
    await runDueDailyReview(demo.engine);
    expect(seen).toHaveLength(200);
    expect(new Set(seen).size).toBe(200);
    expect(seen.every(item=>item.includes('رد a')&&item.includes('رد b'))).toBe(true);
    expect(seen.join(' ')).not.toContain('طلب 201');
    expect(await demo.db.query('SELECT COUNT(*) AS total FROM review_findings')).toEqual([{total:200}]);
  }finally{await demo.close();}
});
