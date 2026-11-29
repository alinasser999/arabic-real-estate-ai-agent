import {expect,test,vi} from 'vitest';
import {createDemo} from '../src/testing.js';
import {requiredToolForClearRequest,superlativeIntent} from '../src/intent-routing.js';
import {lastRowCount} from '../src/row-reference.js';
import {addedDateMs} from '../src/sheet-text.js';
import {areaBound} from '../src/address-fields.js';
import {intentCalls} from '../src/understand.js';
import type {ModelMessage,Property} from '../src/types.js';

const searchCall=(args:unknown)=>({id:'c1',type:'function' as const,function:{name:'search_properties',arguments:JSON.stringify(args)}});
const understandCall=(payload:unknown):ModelMessage=>({role:'assistant',content:null,tool_calls:[{id:'u1',type:'function',function:{name:'understand',arguments:JSON.stringify(payload)}}]});
const replyFromTool=(m:ModelMessage[]):ModelMessage=>{
  const lastTool=m.findLast(x=>x.role==='tool');
  const parsed=lastTool?.content?JSON.parse(lastTool.content) as {error?:string}:undefined;
  return {role:'assistant',content:parsed?.error??'تم.'};
};

test('unit-in-sheet requests never route to export, while explicit file requests still do',async()=>{
  for(const text of ['ابعتلي اخر وحده فالشيت','ابعتلي اخر شقه فالشيت','ابعتلي ارخص شقة في الشيت','ابعتلي احدث فيلا فالشيت','ابعتلي الصف 5 في الشيت'])
    expect(requiredToolForClearRequest(text)).not.toBe('request_authorized_export');
  for(const text of ['ابعتلي الشيت','ابعتلي الشيت كله','ابعتلي نسخة من الشيت','ابعتلي ملف الشيت','ابعتلي ملف excel'])
    expect(requiredToolForClearRequest(text)).toBe('request_authorized_export');
  const demo=await createDemo();
  try{
    const unitReply=(await demo.say('100','ابعتلي اخر وحده فالشيت')).join('\n');
    expect(unitReply).toContain('M-19');
    expect(unitReply).not.toContain('معاينة إرسال نسخة');
    expect(await demo.pending('100')).toBeUndefined();
    const exportReply=(await demo.say('100','ابعتلي الشيت كله')).join('\n');
    expect(exportReply).toContain('معاينة إرسال نسخة');
    expect((await demo.pending('100'))?.kind).toBe('export');
  }finally{await demo.close();}
});

test('singular last-unit queries return the last data row, ignore prior filters, and keep broker privacy',async()=>{
  for(const text of ['ابعتلي اخر شقه فالشيت','ابعتلي اخر وحده فالشيت','اخر شقه نزلت عندك','الشقة الاخيرة فالشيت','اجدد شقة عندنا'])
    expect(lastRowCount(text)).toBe(1);
  expect(lastRowCount('اخر 5 صفوف')).toBe(5);
  expect(lastRowCount('وريني صور آخر شقه انت بعتها')).toBeUndefined();
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B11',area:100});
    await demo.say('101','عايز شقة في B11 مدينتي');
    for(const text of ['ابعتلي اخر شقه فالشيت','ابعتلي اخر وحده فالشيت','اخر شقه نزلت عندك']){
      const replies=await demo.say('101',text);
      expect(replies).toHaveLength(1);
      expect(replies[0]).toContain('M-19');
      expect(replies[0]).not.toMatch(/مالك تجريبي|00000000000|عنوان تجريبي|معاينة إرسال نسخة|تصدير الشيت/);
    }
    await demo.manualEdit('M-05',{sheet:{'تاريخ الإضافة':'19/11/2026'}});
    await demo.manualEdit('M-19',{sheet:{'تاريخ الإضافة':'10/11/2026'}});
    const newest=(await demo.say('101','اجدد شقة عندنا')).join('\n');
    expect(newest).toContain('M-05');
    expect(newest).not.toContain('M-19');
  }finally{await demo.close();}
});

test('broker search drops or remaps model-invented source/team filters, but still denies explicit source/team queries',async()=>{
  const query='عايزه شقه ايجار مفروش فرش فندقي ف B11 3 غرف و2 حمام';
  const demo=await createDemo({model:{complete:async m=>m.some(x=>x.role==='tool')?replyFromTool(m):{role:'assistant',content:null,tool_calls:[searchCall({transaction:'rent',furnished:true,phase:'B11',bedrooms:3,source:'فندقي'})]}}});
  try{
    await demo.manualEdit('M-08',{phase:'B11',paymentTerms:'إيجار مفروش',transaction:'rent',bedrooms:3,bathrooms:2,privateNotes:'المصدر: عمر ايهاب؛الفريق: ألفا'});
    const first=(await demo.say('101',query)).join('\n');
    expect(first).toContain('M-08');
    expect(first).not.toContain('البحث بالمصدر أو الفريق');
    expect(first).not.toMatch(/عمر ايهاب|ألفا|مالك تجريبي|00000000000/);

    await demo.manualEdit('M-08',{finishing:'تشطيب فندقي'});
    await demo.manualEdit('M-04',{phase:'B11',paymentTerms:'إيجار مفروش',transaction:'rent',bedrooms:3,bathrooms:2,finishing:'تشطيب الشركة'});
    const remapped=(await demo.say('101',query)).join('\n');
    expect(remapped).toContain('M-08');
    expect(remapped).not.toContain('M-04');

    const explicit=(await demo.say('101','عايز شقق مصدرها عمر ايهاب')).join('\n');
    expect(explicit).toContain('البحث بالمصدر أو الفريق متاح للقائد ونائب القائد بس.');
    await expect(demo.tool('101','search_properties',{source:'عمر ايهاب'})).rejects.toThrow('البحث بالمصدر أو الفريق متاح للقائد ونائب القائد بس.');
    await expect(demo.tool('101','inventory_stats',{groupBy:'source'})).rejects.toThrow('البحث بالمصدر أو الفريق متاح للقائد ونائب القائد بس.');
  }finally{await demo.close();}
});

test('broker exact-area reply with typo «غايز» reruns last search and never opens add-unit missing fields',async()=>{
  const demo=await createDemo({model:{complete:async m=>m.some(x=>x.role==='tool')?replyFromTool(m):{role:'assistant',content:null,tool_calls:[searchCall({project:'Madinaty',phase:'B12'})]}}});
  try{
    await demo.manualEdit('M-13',{phase:'B12',area:165});
    await demo.manualEdit('M-14',{phase:'B12',area:170});
    let turn=0;
    demo.engine.understandingModel={complete:async()=>{
      turn++;
      return turn===1
        ?understandCall({intents:[{kind:'search',filters:{project:'Madinaty',phases:['B12']}}],language:'ar',tone:'neutral',confidence:0.95})
        :understandCall({intents:[{kind:'add_unit',changes:{area:165}}],language:'ar',tone:'neutral',confidence:0.95});
    }};
    await demo.say('101','عايز شقة في B12 مدينتي');
    const before=demo.messages.length;
    await demo.receive({id:'reply-typo',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'انا غايز مساحه 165 بالظبط',replyToText:'الوحدة M-14 — شقة للبيع\nتاريخ الإضافة: 15/11/2026\nالمساحة: 170 م²'});
    const replies=demo.messages.slice(before).map(m=>m.text).join('\n');
    expect(replies).toContain('M-13');
    expect(replies).not.toContain('M-14');
    expect(replies).not.toMatch(/عشان أجهز معاينة الإضافة|ناقصني|مالك تجريبي|00000000000/);

    const guarded=(await demo.say('101','شقة في B12 165 متر')).join('\n');
    expect(guarded).toContain('M-13');
    expect(guarded).not.toMatch(/عشان أجهز معاينة الإضافة|ناقصني/);
  }finally{await demo.close();}
});

test('search_properties sort applies before paging, puts missing values last, and parses d/m/yyyy dates safely',async()=>{
  const demo=await createDemo();
  try{
    await demo.db.query('DELETE FROM demo_inventory');
    const make=(code:string,over:Partial<Property>):Property=>({
      code,project:'Madinaty',transaction:'sale',type:'apartment',address:`عنوان ${code}`,status:'available',
      area:120,price:4000000,bedrooms:3,bathrooms:2,paymentTerms:'بيع كاش',ownerName:'مالك سري',ownerPhone:'01099999999',
      images:[],aiTouched:false,...over,
    });
    const rows:Property[]=[
      make('M-01',{phase:'B9',price:5000000,area:150,date:'14/5/2026'}),
      make('M-02',{phase:'B9',price:undefined,area:200,sheet:{'تاريخ الإضافة':'2/10/2026'}}),
      make('M-03',{phase:'B9',price:2000000,area:undefined,sheet:{'تاريخ الإضافة':'14/5/2026'}}),
      make('M-04',{phase:'B9',price:8000000,area:90,sheet:{'تاريخ الإضافة':'31/2/2026'}}),
      make('M-05',{phase:'B10',price:3500000,area:120}),
      make('M-06',{phase:'B10',price:6500000,area:180,sheet:{'تاريخ الإضافة':'1/1/2026'}}),
      make('M-07',{phase:'B10',price:4000000,area:110,sheet:{'تاريخ الإضافة':'20/9/2026'}}),
    ];
    for(const p of rows)await demo.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[p.code,JSON.stringify(p)]);

    expect(addedDateMs(rows[0]!)).toBe(Date.UTC(2026,4,14));
    expect(addedDateMs(rows[1]!)).toBe(Date.UTC(2026,9,2));
    expect(addedDateMs(rows[3]!)).toBeUndefined();

    expect((await demo.tool('101','search_properties',{phase:'B9',sort:{field:'price',direction:'asc'},limit:4})).codes).toEqual(['M-03','M-01','M-04','M-02']);
    expect((await demo.tool('101','search_properties',{phase:'B9',sort:{field:'price',direction:'desc'},limit:4})).codes).toEqual(['M-04','M-01','M-03','M-02']);
    expect((await demo.tool('101','search_properties',{phase:'B9',sort:{field:'area',direction:'asc'},limit:4})).codes).toEqual(['M-04','M-01','M-02','M-03']);
    expect((await demo.tool('101','search_properties',{phase:'B9',sort:{field:'area',direction:'desc'},limit:4})).codes).toEqual(['M-02','M-01','M-04','M-03']);
    expect((await demo.tool('101','search_properties',{phase:'B9',sort:{field:'date',direction:'desc'},limit:4})).codes).toEqual(['M-02','M-03','M-01','M-04']);
    expect((await demo.tool('101','search_properties',{phase:'B9',sort:{field:'date',direction:'asc'},limit:4})).codes).toEqual(['M-01','M-03','M-02','M-04']);
    expect((await demo.tool('101','search_properties',{phase:'B9',sort:{field:'row',direction:'asc'},limit:4})).codes).toEqual(['M-01','M-02','M-03','M-04']);
    expect((await demo.tool('101','search_properties',{phase:'B9',sort:{field:'row',direction:'desc'},limit:4})).codes).toEqual(['M-04','M-03','M-02','M-01']);

    const paged=await demo.tool('101','search_properties',{project:'Madinaty',sort:{field:'price',direction:'desc'}});
    expect(paged.truncated).toBe(true);
    expect(paged.codes).toEqual(['M-04','M-06']);
    await demo.drain();
    const nextPage=await demo.say('101','كمل');
    expect(nextPage[0]).toContain('M-01');
    expect(nextPage[1]).toContain('M-07');

    await expect(demo.tool('101','search_properties',{project:'Madinaty',sort:{field:'source',direction:'asc'}})).rejects.toThrow();
  }finally{await demo.close();}
});

test('superlatives return sorted cards («ارخص شقه» -> 1 card, «اغلى 3 شقق في B12» -> 3 desc, filtered newest respects filters)',async()=>{
  for(const text of ['عايز ارخص شقه عندنا','ارخص شقة في B12 ايجار','اغلى 3 شقق في B12','اكبر مساحة في مدينتي','اصغر شقة في مدينتي','اجدد شقه في B12','اخر شقة نزلت','آخر حاجة اتضافت','اقدم شقة عندنا'])
    expect(requiredToolForClearRequest(text)).toBe('search_properties');
  expect(superlativeIntent('شقة أكبر من 150 متر')).toBeUndefined();
  expect(superlativeIntent('اغلى 3 شقق في B12')).toEqual({sort:{field:'price',direction:'desc'},limit:3});

  const demo=await createDemo();
  try{
    await demo.manualEdit('M-08',{phase:'B11',price:14000,transaction:'rent',bedrooms:3,sheet:{'تاريخ الإضافة':'22/5/2026'}});
    await demo.manualEdit('M-11',{phase:'B12',price:7000000,transaction:'sale',sheet:{'تاريخ الإضافة':'10/5/2026'}});
    await demo.manualEdit('M-12',{phase:'B12',price:16000,transaction:'rent',bedrooms:3,sheet:{'تاريخ الإضافة':'18/5/2026'}});
    await demo.manualEdit('M-13',{phase:'B12',price:9500000,transaction:'sale',sheet:{'تاريخ الإضافة':'12/5/2026'}});
    await demo.manualEdit('M-14',{phase:'B12',price:8200000,transaction:'sale',sheet:{'تاريخ الإضافة':'11/5/2026'}});
    await demo.manualEdit('M-15',{phase:'B12',price:4500000,transaction:'sale',sheet:{'تاريخ الإضافة':'9/5/2026'}});
    await demo.manualEdit('M-16',{phase:'B12',price:22000,transaction:'rent',bedrooms:2,sheet:{'تاريخ الإضافة':'20/5/2026'}});
    await demo.manualEdit('M-19',{phase:'B11',price:4900000,transaction:'sale',sheet:{'تاريخ الإضافة':'25/5/2026'}});

    const cheapest=await demo.say('101','عايز ارخص شقه عندنا');
    expect(cheapest).toHaveLength(1);
    expect(cheapest[0]).toContain('M-04');
    expect(cheapest[0]).not.toContain('لقيت');
    expect(cheapest[0]).not.toMatch(/مالك تجريبي|00000000000|عنوان تجريبي/);

    const cheapestRentB12=await demo.say('101','ارخص شقة في B12 ايجار');
    expect(cheapestRentB12).toHaveLength(1);
    expect(cheapestRentB12[0]).toContain('M-12');
    expect(cheapestRentB12[0]).not.toContain('لقيت');

    const top3B12=await demo.say('101','اغلى 3 شقق في B12');
    expect(top3B12).toHaveLength(3);
    expect(top3B12[0]).toContain('M-13');
    expect(top3B12[1]).toContain('M-14');
    expect(top3B12[2]).toContain('M-11');
    expect(top3B12.join('\n')).not.toMatch(/مالك تجريبي|00000000000|عنوان تجريبي/);

    const newestB12=await demo.say('101','اجدد شقه في B12');
    expect(newestB12).toHaveLength(1);
    expect(newestB12[0]).toContain('M-16');
    expect(newestB12[0]).not.toContain('M-19');

    const lastRent3Rooms=await demo.say('101','اخر شقة ايجار في مدينتي 3 غرف');
    expect(lastRent3Rooms).toHaveLength(1);
    expect(lastRent3Rooms[0]).toContain('M-08');
    expect(lastRent3Rooms[0]).not.toContain('M-19');
  }finally{await demo.close();}
});

test('group-by phases for area 85 starts fresh without carrying prior filters unless «نفس الشروط»',async()=>{
  expect(requiredToolForClearRequest('ايه المراحل اللي فيها مساحات 85 متر')).toBe('query_inventory');
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B11',area:85,paymentTerms:'بيع قسط',transaction:'sale'});
    await demo.manualEdit('M-02',{phase:'B11',area:85,paymentTerms:'بيع كاش',transaction:'sale'});
    await demo.manualEdit('M-03',{phase:'B12',area:85,paymentTerms:'إيجار مفروش',transaction:'rent'});
    await demo.manualEdit('M-05',{phase:'B15',area:120,paymentTerms:'بيع كاش',transaction:'sale'});

    await demo.say('101','عايز شقة كاش في B15');
    const fresh=(await demo.say('101','ايه المراحل اللي فيها مساحات 85 متر')).join('\n');
    expect(fresh).toContain('B11 (2)');
    expect(fresh).toContain('B12 (1)');
    expect(fresh).not.toContain('كاش');
    expect(fresh).not.toContain('B15');
    expect(fresh).not.toMatch(/مالك تجريبي|00000000000|عنوان تجريبي/);

    const carried=(await demo.say('101','ايه المراحل اللي فيها مساحات 85 متر بنفس الشروط')).join('\n');
    expect(carried).toContain('B11 (1)');
    expect(carried).not.toContain('B12');
  }finally{await demo.close();}
});

test('T4(a,b): turnKind=new clears carried filters for full-scope queries and superlatives',async()=>{
  expect(intentCalls(
    {kind:'refine_previous',filters:{type:'شقة',sort:{field:'row',direction:'desc'},limit:1}},
    'ابعتلي اخر شقه فالشيت',
    {phase:'B1, B10',exactArea:85,cash:true},
    [],
    'new',
  )).toEqual([{name:'search_properties',args:{type:'شقة',sort:{field:'row',direction:'desc'},limit:1}}]);

  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B1',area:85,paymentTerms:'بيع كاش',transaction:'sale'});
    await demo.manualEdit('M-19',{phase:'B12',area:140,paymentTerms:'بيع قسط',transaction:'sale'});
    const seenPayloads:Record<string,unknown>[]=[];
    let turn=0;
    demo.engine.understandingModel={complete:async(msgs)=>{
      seenPayloads.push(JSON.parse(msgs[1]!.content!));
      turn++;
      if(turn===1)return understandCall({turnKind:'new',intents:[{kind:'search',filters:{phases:['B1','B10'],exactArea:85,cash:true}}],language:'ar',tone:'neutral',confidence:0.95});
      return understandCall({turnKind:'new',intents:[{kind:'search',filters:{type:'شقة',sort:{field:'row',direction:'desc'},limit:1}}],language:'ar',tone:'neutral',confidence:0.95});
    }};
    await demo.say('101','عايز شقة 85 متر كاش في B1 او B10');
    const replies=await demo.say('101','ابعتلي اخر شقه فالشيت');
    expect(seenPayloads[1]?.lastSearch).toBeUndefined();
    expect(replies.join('\n')).toContain('M-19');
    expect(replies.join('\n')).not.toMatch(/مالك تجريبي|00000000000|عنوان تجريبي/);
  }finally{await demo.close();}
});

test('T4(c): zero exact matches offer nearby consent with yes/no buttons, and strict mode disables relaxation completely',async()=>{
  const demo=await createDemo();
  try{
    await demo.db.query('DELETE FROM demo_inventory');
    const mk=(code:string,over:Partial<Property>):Property=>({
      code,project:'Madinaty',transaction:'sale',type:'apartment',address:`86-12 ${code}`,status:'available',
      area:168,price:6000000,bedrooms:3,bathrooms:2,paymentTerms:'بيع كاش',ownerName:'مالك سري',ownerPhone:'01099999999',
      images:[],aiTouched:false,phase:'B10',...over,
    });
    for(const p of [mk('M-10',{phase:'B10',area:168}),mk('M-11',{phase:'B11',area:120})])
      await demo.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[p.code,JSON.stringify(p)]);

    const beforeOffer=demo.messages.length;
    await demo.say('101','عايز شقة 165 متر كاش في B10 و B11');
    const offerMsgs=demo.messages.slice(beforeOffer);
    expect(offerMsgs.some(m=>m.text.includes('الوحدة M-10'))).toBe(false);
    const offer=offerMsgs.find(m=>m.buttons?.length);
    expect(offer?.text).toContain('مفيش بالظبط كده');
    expect(offer?.text).toContain('أبعتهم؟');
    const yesBtn=offer?.buttons?.find(b=>b.data.endsWith(':yes'));
    expect(yesBtn).toBeDefined();

    const beforeYes=demo.messages.length;
    await demo.receive({id:'cb-nearby-yes',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',callback:yesBtn!.data});
    await demo.drain();
    expect(demo.messages.slice(beforeYes).map(m=>m.text).join('\n')).toContain('M-10');

    // Director forbids changing conditions: no nearby relaxation offered at all.
    const beforeStrict=demo.messages.length;
    await demo.say('100','البحث يبقى في B10 وفي B11 165 متر كاش بس متغيرش شرط من نفسك');
    const strictMsgs=demo.messages.slice(beforeStrict);
    expect(strictMsgs.some(m=>m.text.includes('الوحدة M-10'))).toBe(false);
    expect(strictMsgs.some(m=>m.buttons?.some(b=>b.data.startsWith('more:')))).toBe(false);
    expect(strictMsgs.map(m=>m.text).join('\n')).not.toContain('أبعتهم؟');
  }finally{await demo.close();}
});

test('T4(d): «فوق ال150 متر» and «اكتر من 150 متر» filter minArea strictly and never say «150 م² بالضبط»',async()=>{
  expect(areaBound('محتاج شقة فوق ال150 متر')).toMatchObject({key:'minArea',value:150});
  expect(areaBound('شقة اكتر من 150 متر')).toMatchObject({key:'minArea',value:150});
  const demo=await createDemo();
  try{
    await demo.db.query('DELETE FROM demo_inventory');
    const mk=(code:string,area:number):Property=>({
      code,project:'Madinaty',transaction:'rent',type:'apartment',address:`10-1 ${code}`,status:'available',
      area,price:20000,bedrooms:3,bathrooms:2,paymentTerms:'إيجار مفروش',ownerName:'مالك سري',ownerPhone:'01099999999',
      images:[],aiTouched:false,phase:'B12',
    });
    for(const p of [mk('M-150',150),mk('M-175',175)])
      await demo.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[p.code,JSON.stringify(p)]);

    const replies=await demo.say('101','محتاج شقة فوق ال150 متر في مدينتي B12 ايجار');
    const joined=replies.join('\n');
    expect(joined).toContain('M-175');
    expect(joined).not.toContain('M-150');
    expect(joined).toContain('فوق 150 متر');
    expect(joined).not.toContain('150 م² بالضبط');

    // Structured intent guard: even if classifier emits exactArea=150 for «فوق ال150 متر», tools converts it to minArea=150.
    demo.engine.understandingModel={complete:async()=>understandCall({turnKind:'new',intents:[{kind:'search',filters:{project:'Madinaty',phases:['B12'],transaction:'rent',exactArea:150}}],language:'ar',tone:'neutral',confidence:0.95})};
    const guarded=(await demo.say('101','محتاج شقة فوق ال150 متر في مدينتي B12 ايجار')).join('\n');
    expect(guarded).toContain('M-175');
    expect(guarded).not.toContain('M-150');
    expect(guarded).not.toContain('بالضبط');
  }finally{await demo.close();}
});

test('T4(e): unclear «اجمالي السعر» asks once with buttons (no tools), button re-runs, and aggregates share consistent statusScope',async()=>{
  const demo=await createDemo();
  try{
    await demo.db.query('DELETE FROM demo_inventory');
    const mk=(code:string,status:Property['status'],price:number):Property=>({
      code,project:'Madinaty',transaction:'sale',type:'شقة',address:`15-1 ${code}`,status,
      area:100,price,bedrooms:2,bathrooms:1,paymentTerms:'بيع كاش',ownerName:'مالك سري',ownerPhone:'01099999999',
      images:[],aiTouched:false,phase:'B15',
    });
    for(const p of [mk('M-01','available',3000000),mk('M-02','reserved',5000000),mk('M-03','archived',9000000)])
      await demo.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[p.code,JSON.stringify(p)]);

    // Consistent default status filter + statusScope across avg, sum, list, and inventory_stats.
    const avgRes=await demo.tool('101','query_inventory',{filters:[{field:'phase',op:'eq',value:'B15'},{field:'area',op:'eq',value:100}],metrics:[{op:'avg',field:'price'}]});
    const sumRes=await demo.tool('101','query_inventory',{filters:[{field:'phase',op:'eq',value:'B15'},{field:'area',op:'eq',value:100}],metrics:[{op:'sum',field:'price'}]});
    const listRes=await demo.tool('101','query_inventory',{filters:[{field:'phase',op:'eq',value:'B15'},{field:'area',op:'eq',value:100}]});
    const statRes=await demo.tool('101','inventory_stats',{phase:'B15',minArea:100,maxArea:100});
    expect([avgRes.total,sumRes.total,listRes.total,statRes.total]).toEqual([2,2,2,2]);
    expect([avgRes.statusScope,sumRes.statusScope,listRes.statusScope,statRes.statusScope]).toEqual([
      'شامل المتاح وغير المتاح','شامل المتاح وغير المتاح','شامل المتاح وغير المتاح','شامل المتاح وغير المتاح',
    ]);
    const availRes=await demo.tool('101','query_inventory',{filters:[{field:'phase',op:'eq',value:'B15'},{field:'status',op:'eq',value:'available'}]});
    expect(availRes.total).toBe(1);
    expect(availRes.statusScope).toBe('المتاحة بس');

    // Without understandingModel: bare «اجمالي السعر» asks with buttons instead of summing all units.
    const avgReply=(await demo.say('101','كام متوسط سعر شقق الb15 مساحة 100 متر')).join('\n');
    expect(avgReply).toContain('شامل المتاح وغير المتاح');
    const beforeBare=demo.messages.length;
    await demo.say('101','اجمالي السعر');
    const bareMsg=demo.messages.slice(beforeBare).at(-1);
    expect(bareMsg?.text).toContain('؟');
    expect(bareMsg?.buttons?.length).toBeGreaterThanOrEqual(2);
    expect(bareMsg?.text).not.toContain('8,000,000');

    // With understandingModel: turnKind='unclear' calls NO tools, emits buttons, and button press re-runs chosen reading.
    const toolSpy=vi.spyOn(demo.tools,'call');
    let step=0;
    demo.engine.understandingModel={complete:async()=>{
      step++;
      if(step===1)return understandCall({
        turnKind:'unclear',intents:[],language:'ar',tone:'neutral',confidence:0.9,
        clarify:'تقصد مجموع أسعار شقق B15 ولا عمود «الإجمالي» لكل شقة؟',
        clarifyOptions:['مجموع أسعار شقق B15 مساحة 100 متر','عمود الإجمالي لكل شقة في B15'],
      });
      return understandCall({
        turnKind:'followup_question',
        intents:[{kind:'stats',metric:'sum',field:'price',filters:{phases:['B15'],exactArea:100}}],
        language:'ar',tone:'neutral',confidence:0.95,
      });
    }};
    const beforeClarify=demo.messages.length;
    await demo.say('101','اجمالي السعر');
    expect(toolSpy).not.toHaveBeenCalled();
    const clarifyMsg=demo.messages.slice(beforeClarify).at(-1);
    expect(clarifyMsg?.text).toContain('تقصد مجموع أسعار شقق B15');
    expect(clarifyMsg?.buttons?.map(b=>b.label)).toEqual(['مجموع أسعار شقق B15 مساحة 100 متر','عمود الإجمالي لكل شقة في B15']);

    const beforePress=demo.messages.length;
    await demo.receive({id:'cb-clarify-0',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',callback:clarifyMsg!.buttons![0]!.data});
    await demo.drain();
    expect(toolSpy).toHaveBeenCalledWith(expect.anything(),'query_inventory',expect.objectContaining({metrics:[{op:'sum',field:'price'}]}));
    const afterPress=demo.messages.slice(beforePress).map(m=>m.text).join('\n');
    expect(afterPress).toContain('8000000');
    expect(afterPress).toContain('شامل المتاح وغير المتاح');
  }finally{await demo.close();}
});

test('T4(f): «مجموعه 86 مقدمها 4 مليون» maps to group filter and keeps unit address hidden from brokers',async()=>{
  const demo=await createDemo();
  try{
    await demo.db.query('DELETE FROM demo_inventory');
    const mk=(code:string,address:string):Property=>({
      code,project:'Madinaty',transaction:'sale',type:'apartment',address,status:'available',
      area:140,price:8000000,paid:4000000,bedrooms:3,bathrooms:2,paymentTerms:'بيع قسط',ownerName:'مالك سري',ownerPhone:'01099999999',
      images:[],aiTouched:false,phase:'B8',
    });
    for(const p of [mk('M-86','86-14 الدور الثاني شقة 22'),mk('M-70','70-5 الدور الأول شقة 11')])
      await demo.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?)',[p.code,JSON.stringify(p)]);

    demo.engine.understandingModel={complete:async()=>understandCall({turnKind:'new',intents:[{kind:'search',filters:{group:'86'}}],language:'ar',tone:'neutral',confidence:0.95})};
    const brokerReplies=(await demo.say('101','مجموعه 86 مقدمها 4 مليون')).join('\n');
    expect(brokerReplies).toContain('M-86');
    expect(brokerReplies).not.toContain('M-70');
    expect(brokerReplies).not.toContain('86-14');
    expect(brokerReplies).not.toMatch(/مالك سري|01099999999|مش واضحة كفلتر/);

    // Also works without understandingModel (legacy path).
    demo.engine.understandingModel=undefined;
    const legacyReplies=(await demo.say('101','مجموعه 86 مقدمها 4 مليون')).join('\n');
    expect(legacyReplies).toContain('M-86');
    expect(legacyReplies).not.toContain('M-70');
    expect(legacyReplies).not.toContain('86-14');
  }finally{await demo.close();}
});
