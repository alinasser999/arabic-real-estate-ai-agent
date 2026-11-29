import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createDemo} from '../src/testing.js';
import {DemoInventory} from '../src/inventory.js';
import {canonicalUnitMentions} from '../src/intent-routing.js';
import {projectMentions} from '../src/ordinal-reference.js';
import {normalizeStatus} from '../src/tools.js';
import type {ModelMessage} from '../src/types.js';

/** Demo units plus a Southmeed tab with SM- codes (same shape as the production sheet). */
class SouthInventory extends DemoInventory{
  async list(){const base=await super.list();const mk=(code:string)=>({...base[0]!,code,project:'Southmeed',address:`ساوثميد ${code}`,status:'available' as const});return [...base,...['SM-01','SM-02','SM-03'].map(mk)];}
}
const toolCall=(name:string,args:unknown)=>({role:'assistant',content:null,tool_calls:[{id:`${name}-1`,type:'function',function:{name,arguments:JSON.stringify(args)}}]}) as unknown as ModelMessage;
const text=(content:string)=>({role:'assistant',content}) as ModelMessage;
const lastUser=(messages:ModelMessage[])=>messages.at(-1)?.content??'';
const ARABIC_MONTHS=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

describe('conversation repairs (R1-R12)',()=>{
  it('R1 stores every handled user turn exactly once, including early clarifications',async()=>{
    const s=await createDemo({model:{complete:async()=>text('تمام')}});
    try{
      const early='عايزك أول صف اللي عدلي المبلغ الإجمالي بتاعه بخلي 5,000,000';
      await s.say('100',early);
      expect(await s.db.query("SELECT id FROM transcripts WHERE role='user' AND content=?",[early])).toHaveLength(1);
      const id=(await s.store.employee({channel:'mock',userId:'100'})).id;
      expect((await s.store.history(id,'mock')).filter(m=>m.role==='user'&&m.content?.startsWith(early))).toHaveLength(1);
      await s.say('100','مرحبا بيك');
      expect(await s.db.query("SELECT id FROM transcripts WHERE role='user' AND content=?",['مرحبا بيك'])).toHaveLength(1);
    }finally{await s.close();}
  });

  it('R2 records a confirm press and answers with the concrete diff, not a generic success line',async()=>{
    const s=await createDemo({model:{complete:async()=>text('تمام')}});
    try{
      await s.say('100','مرحبا بيك');
      const pending=await s.tool('100','propose_property_update',{code:'M-02',changes:{paid:7000000}}) as {pendingId:string};
      await s.receive({id:'cb-r2',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'',callback:`confirm:${pending.pendingId}`});
      const reply=s.messages.at(-1)?.text??'';
      expect(reply).toContain('تم ✅');expect(reply).toContain('M-02');expect(reply).toContain('7,000,000');
      expect(reply).not.toContain('تم تنفيذ العملية والتحقق من نتيجتها.');
      const history=await s.store.history((await s.store.employee({channel:'mock',userId:'100'})).id,'mock');
      expect(history.some(m=>m.role==='user'&&m.content?.startsWith('[ضغط تأكيد على معاينة'))).toBe(true);
      expect((await s.property('M-02')).paid).toBe(7000000);
    }finally{await s.close();}
  });

  it('R3 maps paid, installment, overage and last update columns and never maps formula columns',async()=>{
    const mapped=readFileSync('config/sheet-map.json','utf8');
    for(const key of ['paid','monthlyInstallment','yearlyInstallment','overage','lastUpdate'])expect(mapped).toContain(`"${key}"`);
    const indexes=[...mapped.matchAll(/"index":\s*(\d+)/g)].map(m=>Number(m[1]));
    for(const formula of [17,18,25])expect(indexes).not.toContain(formula);
    const s=await createDemo({model:{complete:async()=>text('تمام')}});
    try{
      const r=await s.tool('100','propose_property_update',{code:'M-02',changes:{paid:7000000,monthlyInstallment:150000}}) as {pendingId:string};
      expect(r.pendingId).toBeTruthy();
      expect((await s.pending('100'))?.payload).toContain('"paid":7000000');
    }finally{await s.close();}
  });

  it('R4 stamps lastUpdate with the Cairo month on writes and normalises an explicit value',async()=>{
    const s=await createDemo({model:{complete:async()=>text('تمام')}});
    try{
      const r=await s.tool('100','propose_property_update',{code:'M-02',changes:{paid:7000000,lastUpdate:'2026/11'}}) as {pendingId:string};
      await s.confirm('100',r.pendingId);
      expect((await s.property('M-02')).lastUpdate).toBe('نوفمبر 2026');
      const auto=await s.tool('100','propose_property_update',{code:'M-03',changes:{paid:1000}}) as {pendingId:string};
      await s.confirm('100',auto.pendingId);
      const stamped=(await s.property('M-03')).lastUpdate??'';
      expect(ARABIC_MONTHS).toContain(stamped.split(' ')[0]);expect(stamped).toMatch(/ 20\d{2}$/);
    }finally{await s.close();}
  });

  it('R5 canonicalises spaced and unpadded codes and keeps unrelated numbers untouched',async()=>{
    const codes=['SM-01','SM-02','M-01'];
    expect(canonicalUnitMentions('Sm 1',codes)).toBe('SM-01');
    expect(canonicalUnitMentions('sm01',codes)).toBe('SM-01');
    expect(canonicalUnitMentions('SM1',codes)).toBe('SM-01');
    expect(canonicalUnitMentions('m 01',codes)).toBe('M-01');
    expect(canonicalUnitMentions('شقة 3 غرف',codes)).toBe('شقة 3 غرف');
    const s=await createDemo({model:{complete:async(messages)=>lastUser(messages).includes('M-01')?toolCall('propose_property_update',{code:'M-01',changes:{price:5000000}}):text('تمام')}});
    try{
      const replies=(await s.say('100','عايزك أول صف اللي m 01 عدلي المبلغ الإجمالي بخلي 5000000')).join(' ');
      expect(replies).not.toContain('تقصد أنهي وحدة');expect(replies).toContain('M-01');
    }finally{await s.close();}
  });

  it('R6 continues an unfinished edit after the clarification question',async()=>{
    const s=await createDemo({model:{complete:async(messages)=>lastUser(messages).includes('Referenced property code: M-01')?toolCall('propose_property_update',{code:'M-01',changes:{price:5000000}}):text('تمام')}});
    try{
      (s.tools as any).inventory=new SouthInventory(s.db);
      const first=(await s.say('100','عايزك أول صف عدلي الإجمالي بخلي 5000000')).join(' ');
      expect(first).toContain('تقصد أنهي وحدة');
      const second=(await s.say('100','قصدي أول صف في مدينتي')).join(' ');
      expect(second).toContain('معاينة تعديل الوحدة M-01');expect(second).toContain('5,000,000');
    }finally{await s.close();}
  });

  it('R7 passes the quoted reply to the model and keeps it in history',async()=>{
    const s=await createDemo({model:{complete:async()=>text('تمام')}});
    try{
      await s.receive({id:'r7',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'دا',replyToText:'عايزك أول صف عدلي الإجمالي بخلي 5000000'});
      expect(lastUser(s.modelInputs.at(-1)!)).toContain('[رد على رسالة: "عايزك أول صف عدلي الإجمالي بخلي 5000000"]');
    }finally{await s.close();}
  });

  it('R8 keeps at least the last twenty turns in the model history',async()=>{
    const s=await createDemo();
    try{
      const id=(await s.store.employee({channel:'mock',userId:'100'})).id;
      await s.store.historySave(id,'mock',Array.from({length:60},(_,n)=>({role:'user' as const,content:`رسالة ${n}`})));
      const saved=await s.store.history(id,'mock');expect(saved.length).toBeGreaterThanOrEqual(40);expect(saved.at(-1)?.content).toBe('رسالة 59');
    }finally{await s.close();}
  });

  it.each(['ساوثميد','ساوث ميد','سوث ميد','southmed','south meed'])('R9 resolves «%s» to Southmeed',alias=>{
    expect(projectMentions(`عايزك تعدلي اول صف ف ${alias}`).map(m=>m.key)).toEqual(['southmeed']);
  });

  it('R9 edits the first Southmeed row from an Arabic project name without asking which unit',async()=>{
    const s=await createDemo({model:{complete:async(messages)=>lastUser(messages).includes('SM-01')?toolCall('propose_property_update',{code:'SM-01',changes:{status:'sold'}}):text('تمام')}});
    try{
      (s.tools as any).inventory=new SouthInventory(s.db);
      const replies=(await s.say('100','عايزك تعدلي اول صف ف ساوثميد خليه سولد')).join(' ');
      expect(replies).not.toContain('تقصد أنهي');expect(replies).toContain('SM-01');expect(replies).toContain('مباعة');
    }finally{await s.close();}
  });

  it.each([['Sm 1','SM-01'],['sm01','SM-01'],['SM1','SM-01'],['sm-1','SM-01'],['m 01','M-01']])('R10 reads «%s» as %s',(typed,code)=>{
    expect(canonicalUnitMentions(typed,['SM-01','M-01'])).toBe(code);
  });

  it('R11 maps Egyptian status words to the status enum on update',async()=>{
    expect(normalizeStatus('سولد')).toBe('sold');expect(normalizeStatus('أفيلابل')).toBe('available');expect(normalizeStatus('متاح')).toBe('available');
    expect(normalizeStatus('ريزرفد')).toBe('reserved');expect(normalizeStatus('هولد')).toBe('reserved');
    const s=await createDemo({model:{complete:async()=>text('تمام')}});
    try{
      await s.tool('100','propose_property_update',{code:'M-01',changes:{status:'سولد'}});
      expect((await s.pending('100'))?.payload).toContain('"status":"sold"');
    }finally{await s.close();}
  });

  it('R12 continues a pending edit when the employee replies with a code, and produces the preview',async()=>{
    const s=await createDemo({model:{complete:async(messages)=>lastUser(messages).includes('SM-01')?toolCall('propose_property_update',{code:'SM-01',changes:{status:'sold'}}):text('تمام')}});
    try{
      (s.tools as any).inventory=new SouthInventory(s.db);
      const first=(await s.say('100','عايزك تعدلي أول صف خليه سولد')).join(' ');
      expect(first).toContain('تقصد أنهي وحدة');
      const second=(await s.say('100','sm01')).join(' ');
      expect(second).not.toContain('تقصد أنهي');expect(second).toContain('SM-01');expect(second).toContain('مباعة');
    }finally{await s.close();}
  });
});
