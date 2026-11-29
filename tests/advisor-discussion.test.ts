import {expect,test} from 'vitest';
import {createDemo} from '../src/testing.js';
import type {ModelMessage} from '../src/types.js';

const understandCall=(args:unknown)=>({
  id:'understand-1',
  type:'function' as const,
  function:{name:'understand',arguments:JSON.stringify(args)},
});

test('advisory discussion after search skips clarify, avoids re-search, and passes shown-unit facts',async()=>{
  const demo=await createDemo({
    model:{
      complete:async(messages:ModelMessage[])=>{
        const sys=messages[0]?.content??'';
        if(sys.includes('SHOWN_UNITS_FACT_SHEET')){
          return {role:'assistant',content:'أحسن واحدة فيهم M-01: سعر المتر 25,000 جنيه أقل من متوسط المرحلة، وتشطيب خاص. تحب أسأل العميل ميزانيته بالظبط؟'};
        }
        return {role:'assistant',content:null,tool_calls:[{id:'s1',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'Madinaty',phase:'B11',transaction:'sale',maxPrice:5000000})}}]};
      },
    },
  });
  try{
    await demo.manualEdit('M-01',{phase:'B11',area:120,price:3000000,finishing:'تشطيب خاص',notes:'السعر قابل للتفاوض',source:'عمر',team:'A1'});
    await demo.manualEdit('M-02',{phase:'B11',area:110,price:3300000,images:[]});
    await demo.manualEdit('M-03',{phase:'B11',area:115,price:3400000,images:[]});
    await demo.manualEdit('M-05',{phase:'B11',area:125,price:3600000,images:[]});
    await demo.manualEdit('M-06',{phase:'B11',area:130,price:3900000,images:[]});
    // Explicit count wins over the default page of 2, so all five seeded units are on screen.
    const searchReplies=await demo.say('100','ابعتلي 5 شقق للبيع في مدينتي لحد 5 مليون');
    expect(searchReplies.filter(t=>t.startsWith('الوحدة '))).toHaveLength(5);

    // Even if understandingModel tries to clarify, discussion path answers directly without clarify buttons or cards.
    demo.engine.understandingModel={
      complete:async()=>({role:'assistant',content:null,tool_calls:[understandCall({intents:[],turnKind:'unclear',language:'ar',tone:'neutral',confidence:0.3,clarify:'تقصد إيه؟',clarifyOptions:['آه','لا']})]}),
    };
    const msgCountBefore=demo.messages.length;
    const opinionReplies=await demo.say('100','دول انت ترشحهولو؟');
    const sentOpinion=demo.messages.slice(msgCountBefore);
    expect(sentOpinion.some(m=>Boolean(m.buttons?.length))).toBe(false);
    expect(opinionReplies.some(t=>t.startsWith('الوحدة '))).toBe(false);
    const advisorInput=demo.modelInputs.at(-1)?.[0]?.content??'';
    expect(advisorInput).toContain('SHOWN_UNITS_FACT_SHEET');
    expect(advisorInput).toContain('pricePerSqm');
    expect(advisorInput).toContain('phaseAvgPricePerSqm');
    expect(advisorInput).toContain('photosCount');
    expect(advisorInput).toContain('السعر قابل للتفاوض');

    const pickCountBefore=demo.messages.length;
    const pickReplies=await demo.say('100','انت بترشحلي انهي واحده م الخمسه دول طيب');
    expect(demo.messages.slice(pickCountBefore).some(m=>m.text.startsWith('الوحدة '))).toBe(false);
    expect(pickReplies.join(' ')).toMatch(/M-01/);
  }finally{await demo.close();}
});

test('photo availability questions on shown units answer from media counts without sending photos',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B11',images:['fixture-house']});
    await demo.manualEdit('M-02',{phase:'B11',images:['fixture-house']});
    await demo.manualEdit('M-03',{phase:'B11',images:[]});
    await demo.manualEdit('M-05',{phase:'B11',images:[]});
    await demo.manualEdit('M-06',{phase:'B11',images:[]});
    await demo.say('100','ابعتلي 5 شقق للبيع في مدينتي في B11');
    await demo.drain();

    const beforePlural=demo.messages.length;
    const pluralReplies=await demo.say('100','طب هل الوحدات دي ليهم صور؟');
    const pluralText=pluralReplies.join(' ');
    expect(pluralText).not.toContain('محتاج تفاصيل أكتر');
    expect(pluralText).toContain('M-01');
    expect(pluralText).toContain('M-02');
    expect(pluralText).not.toContain('M-03');
    expect(demo.messages.slice(beforePlural).some(m=>Boolean(m.photoAlbum||m.media))).toBe(false);

    const ordinalReplies=await demo.say('100','التالتة ليها صور؟');
    expect(ordinalReplies.join(' ')).toContain('M-03');
    expect(ordinalReplies.join(' ')).toContain('مفيهاش صور');

    // Ambiguous «الوحدة دي» across 5 shown units asks with code buttons; tapping one answers from media count.
    const beforeSingle=demo.messages.length;
    await demo.say('100','هل الوحده دي ليها صور؟');
    const prompt=demo.messages.slice(beforeSingle).at(-1);
    expect(prompt?.text).not.toContain('محتاج تفاصيل أكتر');
    expect(prompt?.buttons?.map(b=>b.label)).toEqual(['M-01','M-02','M-03','M-05','M-06']);
    await demo.receive({id:'pick-m01-photo',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'',callback:prompt?.buttons?.[0]?.data});
    expect(demo.messages.at(-1)?.text).toContain('M-01');
    expect(demo.messages.at(-1)?.text).toContain('صورة');
  }finally{await demo.close();}
});

test('broker discussion fact sheet excludes owner name, phone, address, notes, source and team',async()=>{
  const demo=await createDemo({
    model:{
      complete:async(messages:ModelMessage[])=>{
        const sys=messages[0]?.content??'';
        if(sys.includes('SHOWN_UNITS_FACT_SHEET')){
          return {role:'assistant',content:'أرشحلك M-01 عشان سعر المتر أنسب. العميل بيدفع كاش ولا قسط؟'};
        }
        return {role:'assistant',content:null,tool_calls:[{id:'s1',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'Madinaty',transaction:'sale'})}}]};
      },
    },
  });
  try{
    await demo.manualEdit('M-01',{
      address:'86-973A-612',
      ownerName:'محمد السري',
      ownerPhone:'01099887766',
      notes:'ملاحظة إدارية سرية',
      privateNotes:'المصدر: شركة سرية؛الفريق: فريق خاص',
      source:'شركة سرية',
      team:'فريق خاص',
    });
    await demo.say('101','عايز شقق للبيع في مدينتي');
    await demo.say('101','ترشحلي أنهي واحدة من دول؟');
    const advisorInput=JSON.stringify(demo.modelInputs.at(-1));
    expect(advisorInput).toContain('SHOWN_UNITS_FACT_SHEET');
    expect(advisorInput).not.toMatch(/محمد السري|01099887766|86-973A-612|ملاحظة إدارية سرية|شركة سرية|فريق خاص/);
  }finally{await demo.close();}
});

test('empty intentCalls falls back to the free model turn instead of canned text',async()=>{
  const demo=await createDemo({
    model:{
      complete:async()=>({role:'assistant',content:'ممكن توضحلي تحب أدورلك في أنهي مشروع؟'}),
    },
  });
  try{
    demo.engine.understandingModel={
      complete:async()=>({role:'assistant',content:null,tool_calls:[understandCall({intents:[{kind:'unit_field'}],turnKind:'followup_question',language:'ar',tone:'neutral',confidence:0.9})]}),
    };
    const replies=await demo.say('100','كام سعرها؟');
    expect(replies.join(' ')).not.toContain('محتاج تفاصيل أكتر');
    expect(replies.join(' ')).toContain('أنهي مشروع');
  }finally{await demo.close();}
});
