import {describe,it,expect,vi} from 'vitest';
import {createDemo} from '../src/testing.js';
import {TelegramAdapter} from '../src/telegram.js';
describe('external search full conversation',()=>{
 it('sends one Telegram confirmation keyboard and delivers external results after its callback',async()=>{
  const search=vi.fn(async()=>[{title:'نتيجة تجريبية',url:'https://www.dubizzle.com.eg/property/telegram-flow',snippet:'شقة عامة للاختبار'}]);
  const telegramCalls:Record<string,any>[]=[];
  const transport:typeof fetch=async(_url,init)=>{telegramCalls.push(JSON.parse(String(init?.body)));return Response.json({ok:true,result:{message_id:telegramCalls.length}});};
  const s=await createDemo({externalSearch:search});try{
   s.engine.providers.set('mock',new TelegramAdapter('synthetic-telegram-token',s.media,transport));
   s.engine.model={complete:async()=>({role:'assistant',content:null,tool_calls:[{id:'inventory-search',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'مشروع غير موجود',type:'apartment',transaction:'sale'})}}]})};
   await s.say('101','دورلي على شقة للبيع في مشروع مش موجود، ولو مش عندنا ابحث أونلاين');
   const preview=telegramCalls.find(call=>String(call.text).includes('معاينة بحث خارجي'));
   expect(preview?.reply_markup?.inline_keyboard?.[0]?.map((button:any)=>button.text)).toEqual(['تأكيد','إلغاء']);
   expect(search).not.toHaveBeenCalled();
   const pending=await s.pending('101');expect(pending?.kind).toBe('external');
   await s.receive({id:'telegram-callback-test',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',callback:`confirm:${pending!.id}`});
   expect(search).toHaveBeenCalledTimes(1);
   expect(telegramCalls.some(call=>String(call.text).includes('telegram-flow'))).toBe(true);
   expect(telegramCalls.some(call=>String(call.text).includes('غير مؤكدة'))).toBe(true);
  }finally{await s.close();}
 });

 it('offers a confirmed Telegram web search after an ordinary inventory miss',async()=>{
  const search=vi.fn(async()=>[{title:'إعلان عام للاختبار',url:'https://www.dubizzle.com.eg/property/offered-flow',snippet:'شقة في مدينتي'}]);
  const telegramCalls:Record<string,any>[]=[];
  const transport:typeof fetch=async(_url,init)=>{telegramCalls.push(JSON.parse(String(init?.body)));return Response.json({ok:true,result:{message_id:telegramCalls.length}});};
  const s=await createDemo({externalSearch:search});try{
   s.engine.providers.set('mock',new TelegramAdapter('synthetic-telegram-token',s.media,transport));
   let modelCalls=0;
   s.engine.model={complete:async(_messages,_tools,options)=>{
    modelCalls++;
    if(modelCalls===1){return {role:'assistant',content:null,tool_calls:[{id:'inventory-search',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'مشروع غير موجود',type:'apartment',transaction:'sale'})}}]};}
    return {role:'assistant',content:null,tool_calls:[{id:'offer-external',type:'function',function:{name:'request_external_search',arguments:JSON.stringify({query:'شقة للبيع في مشروع غير موجود'})}}]};
   }};
   await s.say('101','دورلي على شقة للبيع في مشروع مش موجود');
   const preview=telegramCalls.find(call=>String(call.text).includes('معاينة بحث خارجي'));
   expect(preview?.reply_markup?.inline_keyboard?.[0]?.map((button:any)=>button.text)).toEqual(['تأكيد','إلغاء']);
   expect(search).not.toHaveBeenCalled();expect(modelCalls).toBe(1);
   const pending=await s.pending('101');expect(pending?.kind).toBe('external');
   await s.receive({id:'telegram-offer-callback',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'',callback:`confirm:${pending!.id}`});
   expect(search).toHaveBeenCalledTimes(1);
   expect(telegramCalls.some(call=>String(call.text).includes('offered-flow'))).toBe(true);
   expect(telegramCalls.some(call=>String(call.text).includes('غير مؤكدة'))).toBe(true);
  }finally{await s.close();}
 });

 it('treats a natural continue reply as confirmation for the pending external search',async()=>{
  const search=vi.fn(async()=>[{title:'نتيجة عامة تجريبية',url:'https://www.dubizzle.com.eg/property/continue',snippet:'شقة تجريبية'}]);
  const s=await createDemo({externalSearch:search});try{
   let modelCalls=0;
   s.engine.model={complete:async()=>{
    modelCalls++;
    if(modelCalls===1)return {role:'assistant',content:null,tool_calls:[{id:'inventory-search',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'مشروع غير موجود',type:'apartment',transaction:'sale'})}}]};
    return {role:'assistant',content:'تمام، محتاج تأكيد البحث الخارجي.'};
   }};
   const preview=(await s.say('101','دورلي على شقة للبيع في مشروع مش موجود، ولو مش عندنا ابحث أونلاين')).join(' ');
   expect(preview).toContain('معاينة بحث خارجي');expect(search).not.toHaveBeenCalled();
   expect((await s.pending('101'))?.kind).toBe('external');
   const replies=(await s.say('101','آه كمل البحث')).join(' ');
   expect(search).toHaveBeenCalledTimes(1);expect(replies).toContain('نتيجة خارجية');expect(replies).toContain('/continue');
  }finally{await s.close();}
 });

 it('does not treat a natural search continuation as confirmation for a pending inventory update',async()=>{
  const s=await createDemo();try{
   await s.say('100','هات تفاصيل M-01');
   const original=(await s.property('M-01')).price;
   const pending=await s.tool('100','propose_property_update',{code:'M-01',changes:{price:4000000}});
   await s.say('100','آه كمل البحث');
   expect((await s.property('M-01')).price).toBe(original);expect((await s.pending('100'))?.id).toBe(pending.pendingId);
  }finally{await s.close();}
 });

 it('omits results with an explicit price above the confirmed budget and labels remaining results as unverified',async()=>{
  const s=await createDemo({externalSearch:async()=>[
   {title:'إعلان أعلى من الميزانية',url:'https://www.dubizzle.com.eg/property/too-high',snippet:'السعر 12,000,000 ج.م'},
   {title:'إعلان يحتاج مراجعة',url:'https://www.dubizzle.com.eg/property/unknown',snippet:'شقة في مدينتي'}
  ]});try{
   await s.tool('100','search_properties',{project:'Unknown'});
   const p=await s.tool('100','request_external_search',{query:'شقة للبيع في مدينتي سعر بحد أقصى 4000000 جنيه'});
   await s.confirm('100',p.pendingId);await s.drain();const delivered=s.messages.map(m=>m.text).join('\n');
   expect(delivered).not.toContain('too-high');expect(delivered).toContain('/unknown');expect(delivered).toContain('غير مؤكدة');expect(delivered).toContain('مش قادر أؤكد توافقه مع الميزانية');
  }finally{await s.close();}
 });
 it('omits a result when any listed price or range endpoint exceeds the confirmed budget',async()=>{
  const s=await createDemo({externalSearch:async()=>[
   {title:'سعر البداية مناسب لكن السعر النهائي أعلى',url:'https://www.dubizzle.com.eg/property/mixed-prices',snippet:'مقدم 300,000 ج.م، والسعر النهائي 4,200,000 ج.م'},
   {title:'نطاق سعر يتجاوز الحد',url:'https://www.dubizzle.com.eg/property/range',snippet:'السعر من 3 مليون إلى 5 مليون جنيه'}
  ]});try{
   await s.tool('100','search_properties',{project:'Unknown'});
   const p=await s.tool('100','request_external_search',{query:'شقة للبيع في مدينتي سعر بحد أقصى 4000000 جنيه'});
   await s.confirm('100',p.pendingId);await s.drain();const delivered=s.messages.map(m=>m.text).join('\n');
   expect(delivered).not.toContain('mixed-prices');expect(delivered).not.toContain('/range');expect(delivered).toContain('ملقيتش نتائج عامة مناسبة');
  }finally{await s.close();}
 });
 it('normalizes Arabic price digits and explicitly marks unknown-price ads as unverified against budget',async()=>{
  const s=await createDemo({externalSearch:async()=>[
   {title:'سعر أعلى من الحد',url:'https://www.dubizzle.com.eg/property/arabic-high',snippet:'السعر ٤٫٢ مليون جنيه'},
   {title:'إعلان بلا سعر ظاهر',url:'https://www.dubizzle.com.eg/property/arabic-unknown',snippet:'شقة في مدينتي'}
  ]});try{
   await s.tool('100','search_properties',{project:'Unknown'});
   const p=await s.tool('100','request_external_search',{query:'شقة للبيع في مدينتي سعر بحد أقصى ٤ مليون جنيه'});
   await s.confirm('100',p.pendingId);await s.drain();const delivered=s.messages.map(m=>m.text).join('\n');
   expect(delivered).not.toContain('/arabic-high');expect(delivered).toContain('/arabic-unknown');expect(delivered).toContain('مش قادر أؤكد توافقه مع الميزانية');
  }finally{await s.close();}
 });
 it('fails closed before provider access when the external query has a price without a clear ceiling',async()=>{
  const search=vi.fn(async()=>[{title:'إعلان',url:'https://www.dubizzle.com.eg/property/x',snippet:'شقة'}]);
  const s=await createDemo({externalSearch:search});try{
   await s.tool('100','search_properties',{project:'Unknown'});
   await expect(s.tool('100','request_external_search',{query:'شقة للبيع في مدينتي 4000000 جنيه'})).rejects.toThrow(/حد أقصى/);
   expect(search).not.toHaveBeenCalled();
  }finally{await s.close();}
 });
 it('applies an Arabic «تحت» ceiling before showing external results',async()=>{
  const s=await createDemo({externalSearch:async()=>[
   {title:'إعلان فوق الحد',url:'https://www.dubizzle.com.eg/property/high',snippet:'السعر 12,000,000 ج.م'},
   {title:'إعلان داخل الحد',url:'https://www.dubizzle.com.eg/property/ok',snippet:'السعر 3,000,000 ج.م'}
  ]});try{
   await s.tool('100','search_properties',{project:'Unknown'});
   const p=await s.tool('100','request_external_search',{query:'شقة للبيع في مدينتي تحت 4000000 جنيه'});
   await s.confirm('100',p.pendingId);await s.drain();const delivered=s.messages.map(m=>m.text).join('\n');
   expect(delivered).not.toContain('/high');expect(delivered).toContain('/ok');expect(delivered).toContain('غير مؤكدة');
  }finally{await s.close();}
 });
 it('keeps exact area separate from budget, previews once, and sends results only after confirmation',async()=>{
  const search=vi.fn(async()=>[{title:'شقة تجريبية',url:'https://www.dubizzle.com.eg/property/test',snippet:'إعلان عام'}]);
  const s=await createDemo({externalSearch:search});try{
   s.engine.model={complete:async()=>({role:'assistant',content:null,tool_calls:[{id:'search',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'Celia',type:'apartment',transaction:'sale',maxPrice:4000000,minArea:200})}}]})};
   const replies=(await s.say('100','دور على شقة للبيع في مدينتي ٢٠٠ متر بالضبط بحد أقصى ٤ مليون ولو مفيش ابحث أونلاين')).join(' ');
   expect(replies).toContain('معاينة بحث خارجي');expect(replies).toContain('بحد أقصى');expect(replies).not.toContain('جنيه بالضبط');
   expect(search).not.toHaveBeenCalled();expect(s.messages.filter(m=>m.buttons)).toHaveLength(1);
   const p=await s.pending('100');expect(p?.kind).toBe('external');
   const query=JSON.parse(p!.payload).query;expect(query).toContain('200 متر بالضبط');expect(query).toContain('4000000');
   const delivered=(await s.say('100','تأكيد')).join(' ');expect(search).toHaveBeenCalledTimes(1);expect(delivered).toContain('نتيجة خارجية');
   await s.say('100','تأكيد');expect(search).toHaveBeenCalledTimes(1);
  }finally{await s.close();}
 });

 it('miss -> offer -> «أيوه» calls provider once with criteria only; «لا» does not call',async()=>{
  const search=vi.fn(async(_q:string)=>[{title:'شقة 3 غرف مدينتي',url:'https://www.dubizzle.com.eg/property/ok',snippet:'السعر 5,500,000 ج.م'},{title:'غالية',url:'https://www.dubizzle.com.eg/property/pricey',snippet:'السعر 9,000,000 ج.م'}]);
  const s=await createDemo({externalSearch:search});try{
   s.engine.model={complete:async()=>({role:'assistant',content:null,tool_calls:[{id:'i',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'Unknown',type:'apartment',transaction:'sale',bedrooms:3,maxPrice:6000000})}}]})};
   const offer=(await s.say('101','عايز شقة 3 غرف تحت 6 مليون، العميل أحمد 01012345678 ولو مفيش دور برة')).join(' ');
   expect(offer).toContain('معاينة بحث خارجي');expect(search).not.toHaveBeenCalled();
   const yes=(await s.say('101','أيوه')).join(' ');
   expect(search).toHaveBeenCalledTimes(1);
   const q=search.mock.calls[0]![0];expect(q).not.toMatch(/01012345678|أحمد/);expect(q).toContain('3 غرف');expect(q).toContain('6000000');
   expect(yes).toContain('/ok');expect(yes).not.toContain('/pricey');expect(yes).toContain('غير مؤكدة');
   await s.say('101','عايز شقة 3 غرف تحت 6 مليون ولو مفيش دور برة');
   await s.say('101','لا');expect(search).toHaveBeenCalledTimes(1);
  }finally{await s.close();}
 });
});
