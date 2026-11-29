import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {createDemo,type TestSystem} from '../src/testing.js';
import {KnowledgePipeline} from '../src/knowledge.js';
import {seedKnowledge} from '../scripts/seed-knowledge.js';

describe('T11 conversation follow-ups and Telegram reply-to',()=>{
  let system:TestSystem;
  beforeEach(async()=>{system=await createDemo();});
  afterEach(async()=>{await system.close();});

  it('resolves reply-to unit code even when card contains director owner phone, and overrides wrong model code',async()=>{
    await system.manualEdit('M-01',{ownerName:'مالك سري',ownerPhone:'01012345678',images:['fixture-house']});
    await system.manualEdit('M-02',{ownerName:'مالك آخر',ownerPhone:'01099999999',images:['fixture-house']});
    const calledCodes:string[]=[];
    system.engine.model={complete:async(messages)=>{
      const sys=messages[0]?.content??'';
      expect(sys).toContain('"replyTo":{"unitCodes":["M-01"]}');
      const last=messages.at(-1);
      if(last?.role==='tool'){
        calledCodes.push(JSON.parse(last.content??'{}').code??'');
        return {role:'assistant',content:'بعتلك صور الوحدة M-01.'};
      }
      // Simulate model hallucinating wrong unit M-02; engine must deterministically replace with M-01.
      return {role:'assistant',content:null,tool_calls:[{id:'img1',type:'function',function:{name:'get_property_images',arguments:'{"code":"M-02"}'}}]};
    }};
    await system.receive({
      id:'r1',channel:'mock',userId:'100',chatId:'100',chatType:'private',
      text:'ابعتلي صور الوحده دي',
      replyToText:'الوحدة M-01 — شقة للإيجار\nالمشروع: Madinaty\nاسم المالك: مالك سري\nتواصل المالك: 01012345678',
    });
    const sentPhotos=system.messages.filter(m=>m.media||m.photoAlbum);
    expect(sentPhotos.length).toBeGreaterThan(0);
    expect(system.messages.map(m=>m.text).join(' ')).not.toContain('M-02');
    expect(system.modelInputs.flat().map(m=>m.content??'').join('\n')).not.toContain('01012345678');
  });

  it('resolves codeAbk in reply-to and never leaks owner data to brokers',async()=>{
    await system.manualEdit('M-01',{codeAbk:'AMX-860',ownerName:'محمد السري',ownerPhone:'01055556666',address:'عمارة 99 شقة 5'});
    system.engine.model={complete:async(messages)=>{
      const sys=messages[0]?.content??'';
      expect(sys).toContain('"replyTo":{"unitCodes":["M-01"]}');
      if(messages.at(-1)?.role==='tool')return {role:'assistant',content:'تفاصيل M-01 جاهزة.'};
      return {role:'assistant',content:null,tool_calls:[{id:'d1',type:'function',function:{name:'get_property_details',arguments:'{"code":"M-01"}'}}]};
    }};
    await system.receive({
      id:'r2',channel:'mock',userId:'101',chatId:'101',chatType:'private',
      text:'سعرها كام؟',
      replyToText:'كود مختصر: AMX-860\nاسم المالك: محمد السري\nتواصل المالك: 01055556666',
    });
    const allOut=system.messages.map(m=>m.text).join('\n');
    expect(allOut).not.toMatch(/محمد السري|01055556666|عمارة 99/);
    expect(system.modelInputs.flat().map(m=>m.content??'').join('\n')).not.toMatch(/محمد السري|01055556666|عمارة 99/);
  });

  it('updates focus unit after single-unit details so «عندها صور؟» checks the new unit instead of an old shown unit',async()=>{
    await system.manualEdit('M-01',{images:[]});
    await system.manualEdit('M-02',{images:['fixture-house']});
    await system.store.db.query('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['shown-results:e0:mock:100',JSON.stringify(['M-01'])]);
    let step=0;
    system.engine.model={complete:async(messages)=>{
      if(messages.at(-1)?.role==='tool')return {role:'assistant',content:'دي تفاصيل M-02.'};
      step++;
      return {role:'assistant',content:null,tool_calls:[{id:`d${step}`,type:'function',function:{name:'get_property_details',arguments:'{"code":"M-02"}'}}]};
    }};
    await system.say('100','m-02');
    const reply=await system.say('100','عندها صور؟');
    expect(reply.join(' ')).toContain('M-02');
    expect(reply.join(' ')).not.toContain('M-01');
  });

  it('suggests codeAbk / same-number match with a button when requested code does not exist',async()=>{
    await system.manualEdit('M-03',{codeAbk:'AMX-250',status:'unavailable'});
    system.engine.model={complete:async()=>({role:'assistant',content:null,tool_calls:[{id:'m1',type:'function',function:{name:'get_property_images',arguments:'{"code":"M-250"}'}}]})};
    const reply=await system.say('100','صور وحده m250');
    expect(reply.join(' ')).toContain('M-250');
    expect(reply.join(' ')).toContain('AMX-250');
    expect(reply.join(' ')).toContain('M-03');
    expect(reply.join(' ')).toContain('مش متاحة دلوقتي');
    expect(system.messages.at(-1)?.buttons?.some(b=>b.label==='M-03')).toBe(true);
  });

  it('never sends raw KB dumps or [KB:id] citations and answers newest-in-sheet from facts',async()=>{
    const kb=new KnowledgePipeline(system.store);
    system.tools.knowledge=kb;
    const admin=await system.store.employee({channel:'mock',userId:'100'});
    await seedKnowledge(kb,admin,true);

    // 1) Normal KB query must never emit [KB:...] or raw dump header.
    system.engine.model={complete:async()=>({role:'assistant',content:'الأوفر هو مبلغ زيادة عن المدفوع في حالات إعادة البيع.'})};
    const kbReply=await system.say('101','يعني ايه اوفر');
    expect(kbReply.join(' ')).not.toContain('[KB:');
    expect(kbReply.join(' ')).not.toContain('من المصادر المعتمدة المتاحة:');

    // 2) Reply-to unit asking if it is the newest in sheet must include type-aware newest facts, not KB dump.
    await system.manualEdit('M-01',{type:'شقة',date:'19-11-2026'});
    await system.manualEdit('M-02',{type:'فيلا',date:'19-11-2026'});
    system.engine.model={complete:async(messages)=>{
      const sys=messages[0]?.content??'';
      expect(sys).toContain('SHOWN_UNITS_FACT_SHEET');
      expect(sys).toContain('"isNewestOfTypeInSheet":true');
      return {role:'assistant',content:'أيوه، M-01 آخر شقة اتضافت، بس اتضافت فيلا M-02 في نفس اليوم.'};
    }};
    await system.receive({
      id:'kb-unit-1',channel:'mock',userId:'100',chatId:'100',chatType:'private',
      text:'هل انت متاكد ان دي اخر وحده اتضافت فالشيت',
      replyToText:'الوحدة M-01 — شقة للبيع',
    });
    expect(system.messages.at(-1)?.text).not.toContain('[KB:');
  });

  it('treats «اخر شقه» as newest apartment and mentions newer units of other types',async()=>{
    await system.manualEdit('M-01',{type:'شقة',date:'19-11-2026',status:'available'});
    await system.manualEdit('M-02',{type:'فيلا',date:'20-11-2026',status:'available'});
    const reply=await system.say('100','ابعتلي اخر شقه نزلت');
    const joined=reply.join('\n');
    expect(joined).toContain('M-01');
    expect(joined).toContain('M-02');
  });

  it('allows broker furnished hotel-style search in B11 with 3 bedrooms and 2 bathrooms without source/team error',async()=>{
    await system.manualEdit('M-04',{project:'Madinaty',phase:'B11',transaction:'rent',service:'إيجار مفروش',type:'شقة',bedrooms:3,bathrooms:2,finishing:'فرش فندقي',status:'available'});
    const reply=await system.say('101','عايزه شقه ايجار مفروش فرش فندقي ف B11 3 غرف و2 حمام');
    const joined=reply.join('\n');
    expect(joined).not.toContain('البحث بالمصدر أو الفريق متاح');
    expect(joined).toContain('M-04');
  });
});
