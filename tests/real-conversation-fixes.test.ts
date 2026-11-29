import {expect,test} from 'vitest';
import {createDemo} from '../src/testing.js';
import {addressFloor} from '../src/address-fields.js';
import type {ModelMessage} from '../src/types.js';

test('rental budget keeps furnished three-bedroom matches',async()=>{
  const demo=await createDemo();
  try{
    const fixture=await demo.property('M-08');
    const header=['code','code abk','الحالة','الخدمة','المساحة','الاجمالي'];
    const [decoded]=await demo.sheetInventory([header,[fixture.code,'AMX-1237','AVAILABLE','إيجار مفروش',fixture.area,fixture.price]]).list();
    expect(decoded).toMatchObject({code:'M-08',codeAbk:'AMX-1237',transaction:'rent'});
    await demo.manualEdit('M-08',{paymentTerms:'إيجار مفروش'});
    const replies=await demo.say('101','شقه مفروش 3 غرف بادجيت 50 الف');
    expect(replies.join(' ')).toMatch(/M-08.*للإيجار/s);
    expect(replies.at(-1)).toContain('للإيجار');
    expect(replies.join(' ')).not.toContain('M-04');
  }finally{await demo.close();}
});
test('bare metres select the exact area before relaxation',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-13',{phase:'B12'});
    await demo.manualEdit('M-14',{phase:'B12'});
    const replies=(await demo.say('101','عاوز شقة 165 متر في b12 مدينتي')).join(' ');
    expect(replies).toMatch(/M-13.*مساحة 165 متر/s);
    expect(replies).not.toMatch(/±|M-14/);
  }finally{await demo.close();}
});
test('alternative phases and areas are matched independently',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B11',area:116});
    await demo.manualEdit('M-02',{phase:'B12',area:140});
    await demo.manualEdit('M-03',{phase:'B10',area:116});
    const replies=(await demo.say('101','مساحة 116 متر أو 140 متر في b11, b12 كاش')).join(' ');
    expect(replies).toContain('M-01');
    expect(replies).toContain('M-02');
    expect(replies).not.toContain('M-03');
    const spoken=(await demo.say('101','عايز شقة مساحة 116 أو 140 متر في b10 او b12 كاش')).join(' ');
    expect(spoken).toContain('M-02');
    expect(spoken).toContain('M-03');
    expect(spoken).not.toContain('M-01');
  }finally{await demo.close();}
});
test('floor, furnishing and special finishing use their own sheet fields',async()=>{
  const demo=await createDemo();
  try{
    const fields={paymentTerms:'إيجار مفروش',finishing:'تشطيب خاص'};
    await demo.manualEdit('M-04',{...fields,address:'عمارة 30 الدور 2 شقة 104'});
    await demo.manualEdit('M-08',{...fields,address:'114-91-53'});
    await demo.manualEdit('M-09',{...fields,address:'عمارة 2 الدور 5 شقة 501'});
    const replies=(await demo.say('101','عايز شقه مفروش تشطيبات خاصه دور تاني او تالت')).join(' ');
    expect(replies).toContain('M-04');
    expect(replies).not.toContain('M-08');
    expect(replies).not.toMatch(/M-09|بإطلالة تشطيبات/);
  }finally{await demo.close();}
});
test('Madinaty phases with a photo preference route to search',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B11',area:116,finishing:'خاص',address:'عمارة 30 الدور 2 شقة 104'});
    const replies=(await demo.say('101','محتاج شقه 116 متر تشطيبات خاصه دور تاني او تالت كاش بالصور b11')).join(' ');
    expect(replies).toContain('M-01');
    expect(replies).not.toContain('بالكود B11');
  }finally{await demo.close();}
});
test('a quoted area refinement and add cancellation reuse the last search',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-13',{phase:'B12'});
    await demo.say('100','عايز شقة في b12 مدينتي');
    const fixture=await demo.property('M-01');
    await demo.db.query('INSERT INTO captures(employee_id,stage,name,phone,images,expires_at) VALUES(?,?,?,?,?,?)',
      ['e0','ready',fixture.ownerName,fixture.ownerPhone,JSON.stringify(fixture.images),demo.store.now()+60000]);
    const draft=await demo.tool('100','create_property',{
      project:fixture.project,transaction:fixture.transaction,type:fixture.type,address:fixture.address+' اختبار',
      area:fixture.area,price:fixture.price,status:'available',paymentTerms:fixture.paymentTerms
    });
    expect(draft.pendingId).toBeTruthy();
    await demo.receive({id:'refinement',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'انا عايز مساحه 165 بالظبط',replyToText:'M-13'});
    const repeat=(await demo.say('100','مش عايز اضيف عايز تبعتهملي')).join(' ');
    expect(repeat).toMatch(/M-13.*مساحة 165 متر/s);
    expect(await demo.pending('100')).toBeUndefined();
    expect(demo.messages.some(message=>message.text.includes('معاينة الإضافة'))).toBe(false);
  }finally{await demo.close();}
});
test('photo ordinals refer to the cards just shown',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-13',{phase:'B12'});
    await demo.say('101','عايز شقة في b12 مدينتي');
    const replies=await demo.say('101','عاوزه صور اول وحده');
    expect(replies).toEqual(['صور M-13']);
  }finally{await demo.close();}
});
test('a sheet short code works for details, photos and edit previews',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-13',{codeAbk:'AMX-1237'});
    expect((await demo.tool('100','get_property_details',{code:'AMX-1237'})).code).toBe('M-13');
    expect(await demo.say('101','عاوزه صور كود AMX-1237')).toEqual(['صور M-13']);
    const preview=await demo.tool('100','propose_property_update',{code:'AMX-1237',changes:{price:4200000}});
    expect(preview.pendingId).toBeTruthy();
  }finally{await demo.close();}
});
test('photo requests queue one capped album and offer the remaining pictures',async()=>{
  const demo=await createDemo();
  try{
    const fixture=await demo.media.get('fixture-house');
    const images=await Promise.all(Array.from({length:22},()=>demo.media.put(fixture.bytes,fixture.mime)));
    await demo.manualEdit('M-01',{images});
    await demo.say('100','عايزه صور الوحده M-01');
    expect(demo.messages.filter(message=>message.photoAlbum).map(message=>message.photoAlbum)).toEqual([images.slice(0,10)]);
    expect(demo.messages.filter(message=>message.text==='صور M-01')).toHaveLength(1);
    const prompt=demo.messages.at(-1);
    expect(prompt?.text).toContain('فيه 22 صورة، بعتلك أول 10');
    const album=demo.messages.find(message=>message.photoAlbum)!;
    await demo.telegram.send('100',album);
    const [request]=demo.telegramRequests;
    expect(request?.method).toBe('sendMediaGroup');
    const items=JSON.parse(String((request?.body as FormData).get('media')));
    expect(items).toHaveLength(10);
    expect(items.filter((item:{caption?:string})=>item.caption)).toEqual([expect.objectContaining({caption:'صور M-01'})]);
    await expect(demo.telegram.send('101',{text:'صورة',media:{id:'missing-fixture',kind:'photo'}})).rejects.toMatchObject({kind:'failed'});
    expect(demo.telegramRequests).toHaveLength(1);
    await demo.receive({id:'more-photos',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'',callback:prompt?.buttons?.[0]?.data});
    expect(demo.messages.filter(message=>message.photoAlbum).at(-1)?.photoAlbum).toEqual(images.slice(10,20));
  }finally{await demo.close();}
});
test('search shows two cards and one closing line, and duplicate confirmations stay silent',async()=>{
  const demo=await createDemo();
  try{
    const replies=await demo.say('100','عايز شقق للبيع في مدينتي');
    expect(replies.filter(text=>/^الوحدة M-/u.test(text))).toHaveLength(2);
    expect(replies.filter(text=>text.includes('تحب أكمّل'))).toHaveLength(1);
    expect(replies).toHaveLength(3);
    expect(demo.messages.at(-1)?.buttons?.map(b=>b.label)).toEqual(['أيوه، كمّل','كفاية']);
    const preview=await demo.tool('100','propose_property_update',{code:'M-01',changes:{price:4200000}});
    const tap={channel:'mock' as const,userId:'100',chatId:'100',chatType:'private' as const,text:'',callback:'confirm:'+preview.pendingId};
    await demo.receive({...tap,id:'first-tap'});
    const count=demo.messages.length;
    await demo.receive({...tap,id:'second-tap'});
    expect(demo.messages).toHaveLength(count);
    expect(await demo.committedCount(preview.pendingId)).toBe(1);
  }finally{await demo.close();}
});
// Real chat: «عايز شقه فال b10 و b11 165 متر كاش» dropped the phase and sent B12/B8 units.
test('a named phase is never dropped; blockers inside it are explained instead',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B10',area:165,paymentTerms:'إيجار قانون'});
    await demo.manualEdit('M-02',{phase:'B12',area:165,paymentTerms:'بيع كاش'});
    const replies=(await demo.say('101','عايز شقه فال b10 و b11 165 متر كاش')).join(' ');
    expect(replies).not.toContain('M-02');
    expect(replies).not.toContain('شرط المرحلة اتشال');
    expect(replies).toMatch(/لو شلنا/);
    expect(replies).toMatch(/مراحل تانية/);
  }finally{await demo.close();}
});
// Real chat follow-up: «طب من غير كاش» kept only one of the two phases.
test('«من غير كاش» reruns the last search without cash and keeps every phase',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B11',area:165,paymentTerms:'بيع قسط'});
    await demo.manualEdit('M-02',{phase:'B12',area:165,paymentTerms:'بيع قسط'});
    await demo.say('101','عايز شقه فال b10 و b11 165 متر كاش');
    const replies=(await demo.say('101','طب من غير كاش')).join(' ');
    expect(replies).toContain('M-01');
    expect(replies).not.toContain('M-02');
  }finally{await demo.close();}
});

const searchCall=(id:string,args:unknown)=>({id,type:'function' as const,function:{name:'search_properties',arguments:JSON.stringify(args)}});
const done:ModelMessage={role:'assistant',content:'تم البحث.'};
const card=(text:string)=>text.startsWith('الوحدة ');

test('nearby matches wait for a chat-bound affirmative tap and preserve the named phase',async()=>{
  const demo=await createDemo({model:{complete:async()=>({role:'assistant',content:null,tool_calls:[searchCall('1',{exactArea:85})]})}});
  try{
    await demo.manualEdit('M-01',{phase:'B15',area:83});
    await demo.manualEdit('M-02',{phase:'B14',area:85});
    const replies=await demo.say('101','عايز شقة 85 متر في B15');
    expect(replies.filter(card)).toEqual([]);
    expect(replies.join(' ')).toContain('فيه شقة واحدة قريبة');
    const prompt=demo.messages.at(-1)!;
    expect(prompt.buttons?.map(b=>b.label)).toEqual(['أيوه ابعتهم','لا']);
    const callback=prompt.buttons?.[0]?.data;
    const tap={channel:'mock' as const,userId:'101',chatType:'private',text:'',callback};
    await demo.receive({...tap,id:'wrong-chat',chatId:'102'});
    expect(demo.messages.filter(m=>card(m.text))).toHaveLength(0);
    await demo.receive({...tap,id:'accept',chatId:'101'});
    expect(demo.messages.filter(m=>card(m.text)).map(m=>m.text)).toEqual([expect.stringContaining('M-01')]);
    await demo.receive({...tap,id:'accept-again',chatId:'101'});
    expect(demo.messages.filter(m=>card(m.text))).toHaveLength(1);
  }finally{await demo.close();}
});

test.each([
  ['فوق ال150 متر','minArea',150],['اكبر من ال 120','minArea',120],
  ['تحت ال100','maxArea',100],['اقل من الـ 90 متر','maxArea',90]
])('spoken area bound %s overrides a model exact-area guess',async(text,key,value)=>{
  const demo=await createDemo({model:{complete:async m=>m.some(x=>x.role==='tool')?done:{role:'assistant',content:null,tool_calls:[searchCall('1',{project:'Madinaty',exactArea:value})]}}});
  try{
    await demo.say('101','عايز شقة في مدينتي '+text);
    const [saved]=await demo.db.query<{value:string}>("SELECT value FROM settings WHERE key='last-search:e1:mock:101'");
    const filters=JSON.parse(saved!.value);
    expect(filters[key as string]).toBe(value);
    expect(filters.exactArea).toBeUndefined();
    expect(filters.maxPrice).toBeUndefined();
  }finally{await demo.close();}
});

test('identical normalized calls send cards once and a third distinct search is capped',async()=>{
  const demo=await createDemo({model:{complete:async messages=>messages.some(m=>m.role==='tool')?done:{
    role:'assistant',content:null,tool_calls:[
      searchCall('a',{project:'Madinaty',exactArea:83}),searchCall('b',{exactArea:83,project:'Madinaty'}),
      searchCall('c',{exactArea:83,project:'madinaty'}),searchCall('d',{project:'Madinaty',exactArea:83}),
      searchCall('e',{project:'Madinaty',exactArea:84}),searchCall('f',{project:'Madinaty',exactArea:85})
    ]}}});
  try{
    await demo.manualEdit('M-01',{area:83});await demo.manualEdit('M-02',{area:84});await demo.manualEdit('M-03',{area:85});
    const replies=(await demo.say('101','عايز شقة')).filter(card);
    expect(replies).toEqual([expect.stringContaining('M-01'),expect.stringContaining('M-02')]);
    const results=demo.modelInputs.at(-1)?.filter(m=>m.role==='tool').map(m=>JSON.parse(m.content!))??[];
    expect(results.slice(1,4)).toEqual(Array.from({length:3},()=>expect.objectContaining({cardsAlreadySent:true,alreadyHandled:true})));
    expect(results.at(-1)?.error).toContain('للحد الأقصى');
  }finally{await demo.close();}
});

test('sale and rental averages stay separate and share one denominator',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B15',area:100,price:4000000,paymentTerms:'بيع كاش'});
    await demo.manualEdit('M-02',{phase:'B15',area:100,price:240000,transaction:'rent',rentPeriod:'year',paymentTerms:'إيجار'});
    const result=(await demo.say('101','كام متوسط سعر شقق b15 100 متر')).join(' ');
    expect(result).toContain('1 بيع + 1 إيجار من 2 وحدة');
    expect(result).toContain('4,000,000 جنيه');
    expect(result).toContain('20,000 جنيه شهريًا');
    expect(result).not.toContain('2,010,000');
    const stats=await demo.tool('101','inventory_stats',{phase:'B15'});
    expect(stats.groups[0].prices).toMatchObject([{transaction:'sale',avgPrice:4000000},{transaction:'rent',avgPrice:20000}]);
  }finally{await demo.close();}
});

test('a phase-list question after cash lists all matching phases and counts',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{phase:'B15',area:85,paymentTerms:'بيع كاش'});
    await demo.manualEdit('M-02',{phase:'B16',area:85,paymentTerms:'بيع قسط'});
    await demo.say('101','عايز شقة كاش في B15');
    const result=(await demo.say('101','ايه المراحل اللي فيها مساحات 85 متر')).join(' ');
    expect(result).toContain('B15 (1)');expect(result).toContain('B16 (1)');
    expect(result).not.toContain('كاش');
  }finally{await demo.close();}
});

test('brokers can search, count and group by Madinaty group without exposing the address',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{address:'86-973A-612',area:77,phase:'B8'});
    await demo.manualEdit('M-02',{address:'87-954-621',area:77,phase:'B8'});
    const result=(await demo.say('101','عايز شقة في مجموعه ٨٦')).join(' ');
    expect(result).toContain('مجموعة 86');expect(result).toContain('M-01');expect(result).not.toMatch(/973|612|M-02/);
    expect(JSON.stringify(demo.modelInputs)).not.toMatch(/973A|86-973A-612/);
    expect(await demo.say('101','كام وحدة في مجموعة 86')).toSatisfy((r:string[])=>r.some(t=>t.startsWith('فيه وحدة واحدة في مجموعة 86')));
    const groups=(await demo.say('101','المجموعات اللي فيها 77 متر في B8')).join(' ');
    expect(groups).toContain('86 (1)');expect(groups).toContain('87 (1)');
    const query=await demo.tool('101','query_inventory',{groupBy:'جروب',filters:[{field:'group',op:'eq',value:'٨٦'}]});
    expect(query.groups).toMatchObject([{key:'86',count:1}]);
  }finally{await demo.close();}
});

test.each([['86-12-floor 2',2],['86-12-floor3',3],['86-12A-4 floor',4],
  ['86-12-land floor',0],['86-12-ground floor',0],['86-12-أرضي',0],['86-12-4',undefined]
])('derives floor from %s', (address,floor)=>expect(addressFloor(address as string)).toBe(floor));

test('broker floor filtering presents only the floor label',async()=>{
  const demo=await createDemo();
  try{
    await demo.manualEdit('M-01',{address:'86-973-floor2'});
    await demo.manualEdit('M-02',{address:'86-954-floor 3'});
    const result=(await demo.say('101','عايز شقة في جروب 86 دور تاني')).join(' ');
    expect(result).toContain('الدور 2');expect(result).toContain('M-01');expect(result).not.toMatch(/973|954|M-02/);
  }finally{await demo.close();}
});
