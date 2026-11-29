import {expect,test} from 'vitest';
import {AdminService} from '../src/admin-service.js';
import {retrieveExamples} from '../src/example-bank.js';
import {createDemo} from '../src/testing.js';
import type {Inbound,Outbound} from '../src/types.js';

test('Telegram feedback is scoped to the reply and consumes one text reason',async()=>{
  const demo=await createDemo();
  try{
    const broker=await demo.store.employee({channel:'mock',userId:'101'});
    const director=await demo.store.employee({channel:'mock',userId:'100'});
    await demo.store.addEmployee(broker,'telegram','201');
    await demo.store.addEmployee(broker,'dashboard',broker.id);
    await demo.store.addEmployee(director,'dashboard',director.id);
    const telegram:Outbound[]=[];
    demo.engine.providers.set('telegram',{channel:'telegram',send:async(_to,message)=>{telegram.push(message);}});
    const turn=(id:string,text:string,callback?:string,chatId='201'):Inbound=>({id,channel:'telegram',userId:'201',chatId,chatType:'private',text,callback});
    await demo.receive(turn('rating-question','عايز تفاصيل M-01'));
    expect(telegram.at(-1)?.buttons?.map(b=>b.label)).toEqual(['👍','👎']);
    const callback=telegram.at(-1)?.buttons?.[1]?.data;
    await demo.receive(turn('wrong-chat','',callback,'202'));
    expect(await demo.db.query('SELECT id FROM feedback')).toEqual([]);
    await demo.receive(turn('vote','',callback));
    expect(telegram.at(-1)?.text).toBe('إيه اللي كان غلط؟');
    await demo.receive(turn('reason','كان محتاج يراجع السعر'));
    expect(telegram.at(-1)?.text).toBe('سجلت ملاحظتك.');
    await demo.receive(turn('repeated-vote','',callback));
    await demo.receive(turn('new-question','اكتب تفاصيل M-02'));
    expect(telegram.at(-1)?.text).toContain('M-02');
    expect(await demo.db.query("SELECT rating,reason,reason_pending FROM feedback WHERE rating='down'")).toEqual([{rating:'down',reason:'كان محتاج يراجع السعر',reason_pending:0}]);
    const service=new AdminService(demo.store,demo.tools);
    await expect(service.replyQuality(broker)).rejects.toThrow();
    const [item]=(await service.replyQuality(director)).items;
    expect(item).toMatchObject({rating:'down',question:'عايز تفاصيل M-01',reply:expect.stringContaining('M-01')});
    await service.reviewReply(director,'feedback',item!.id,'reviewed');
    expect((await service.replyQuality(director)).items[0]?.review_status).toBe('reviewed');
    await expect(service.reviewReply(director,'feedback',item!.id,'example','get_property_details',{wrong:true})).rejects.toThrow();
    await service.reviewReply(director,'feedback',item!.id,'example','get_property_details',{code:'M-01'});
    await service.reviewReply(director,'feedback',item!.id,'example','get_property_details',{code:'M-01'});
    expect(await demo.db.query('SELECT q,args,approved_by FROM learned_examples')).toEqual([{q:'عايز تفاصيل <الكود>',args:'{"code":"<الكود>"}',approved_by:director.id}]);
    expect(await retrieveExamples('عايز تفاصيل M-01',undefined,demo.db)).toContainEqual(expect.objectContaining({q:'عايز تفاصيل <الكود>',args:{code:'<الكود>'}}));
  }finally{await demo.close();}
});

test('near repeats within three turns and corrections are recorded as implicit feedback',async()=>{
  const demo=await createDemo();
  try{
    await demo.say('101','عايز تفاصيل الوحدة M-01 في مدينتي');
    await demo.say('101','شكرا');
    await demo.say('101','تمام');
    await demo.say('101','عايز تفاصيل الوحدة M-01 في مدينتي؟');
    await demo.say('101','لا مش ده اللي طلبته');
    const rows=await demo.db.query('SELECT rating,reason FROM feedback ORDER BY created_at');
    expect(rows).toEqual([{rating:'implicit',reason:'تكرار السؤال'},{rating:'implicit',reason:'تصحيح أو اعتراض'}]);
  }finally{await demo.close();}
});
