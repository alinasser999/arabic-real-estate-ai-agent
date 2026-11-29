import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {TelegramDeliveryError} from '../src/telegram.js';
import {searchReplyText,searchSummary} from '../src/property-presentation.js';
describe('conversational property search',()=>{
 it.each([['اول صف', 'M-01'],['الصف التاني','M-02'],['التاني','M-02'],['الصف ٣','M-03']])('resolves %s to a unit before creating a confirmation preview',async(label,code)=>{
  const s=await createDemo();try{
   s.engine.model={complete:async(messages)=>{
    const text=messages.at(-1)?.content??'';const match=text.match(/Referenced property code: (M-\d+)/);
    if(!match)return {role:'assistant',content:'ابعت الكود'};
    return {role:'assistant',content:null,tool_calls:[{id:'edit',type:'function',function:{name:'propose_property_update',arguments:JSON.stringify({code:match[1],changes:{price:4000000}})}}]};
   }};
   const before=(await s.property(code)).price;
   const replies=await s.say('100',`عدل ${label} خلي السعر ٤ مليون`);
   expect((await s.pending('100'))?.kind).toBe('update');expect(replies.join(' ')).toContain(code);
   expect((await s.property(code)).price).toBe(before);
   await s.say('100','تأكيد');expect((await s.property(code)).price).toBe(4000000);
  }finally{await s.close();}
 });
 it('asks for the project when row numbers refer to multiple project sheets',async()=>{
  const s=await createDemo();try{
   await s.manualEdit('M-02',{project:'Rehab'});let calls=0;
   s.engine.model={complete:async()=>{calls++;return {role:'assistant',content:'invalid'};}};
   const reply=(await s.say('100','عدل الصف الاول خلي السعر ٤ مليون')).join(' ');
   expect(calls).toBe(0);expect(reply).toMatch(/مشروع|تبويب/);expect(await s.pending('100')).toBeUndefined();
  }finally{await s.close();}
 });
 it('routes a clear inventory request through the search tool instead of free-form model prose',async()=>{
  const s=await createDemo();try{
   const called:string[]=[];const original=s.tools.call.bind(s.tools);
   s.tools.call=async(ctx,name,args)=>{called.push(name);return original(ctx,name,args);};
   const reply=(await s.say('101','هات شقق متاحة للبيع في مدينتي بحد أقصى ٥ مليون')).join(' ');
   expect(called).toContain('search_properties');expect(reply).toContain('M-');
  }finally{await s.close();}
 });

 it('treats a past-tense change statement as clarification, never a new edit request',async()=>{
  const s=await createDemo();try{
   let calls=0;s.engine.model={complete:async()=>{calls++;return {role:'assistant',content:null,tool_calls:[{id:'wrong-edit',type:'function',function:{name:'propose_property_update',arguments:JSON.stringify({code:'M-05',changes:{price:3400000}})}}]};}};
   const reply=(await s.say('100','تم تعديل M-05 إلى ٣٫٤ مليون')).join(' ');
   expect(calls).toBe(0);expect(reply).toMatch(/تقصد|أساعدك/);expect(await s.pending('100')).toBeUndefined();expect((await s.property('M-05')).price).toBe(3500000);
  }finally{await s.close();}
 });

 it('searches approximate budgets without blocking for a user-defined range',async()=>{
  const s=await createDemo();try{
   let calls=0;s.engine.model={complete:async()=>{calls++;return {role:'assistant',content:'لقيت شقق مناسبة.'};}};
   const reply=(await s.say('101','هات شقق حوالي ٥ مليون')).join(' ');
   expect(calls).toBeGreaterThan(0);expect(reply).not.toMatch(/نطاق|من كام|إلى كام/);expect(reply).not.toContain('M-');
  }finally{await s.close();}
 });

 it('ignores vague size adjectives instead of blocking a search',async()=>{
  const s=await createDemo();try{
   let calls=0;s.engine.model={complete:async()=>{calls++;return {role:'assistant',content:'لقيت شقق واسعة.'};}};
   const reply=(await s.say('101','عايز شقة واسعة في مدينتي')).join(' ');
   expect(calls).toBeGreaterThan(0);expect(reply).not.toMatch(/مساحة أكبر من كام|حدد الحد الأدنى/);expect(reply).not.toContain('M-');
  }finally{await s.close();}
 });

 it('handles attention nudges and frustration as natural chat without replaying search results or offering tools',async()=>{
  const s=await createDemo();try{
   await s.say('101','هات الشقق في مدينتي للبيع تحت 3.6 مليون');const messagesBefore=s.messages.length;const toolCounts:number[]=[];s.engine.model={complete:async(_messages,tools)=>{toolCounts.push(tools.length);return {role:'assistant',content:'أيوه، سامعك. قولّي تحب أكمل في إيه؟'};}};
   const replies=[] as string[];for(const text of ['ها','رد عليا','يا بضان'])replies.push(...await s.say('101',text));
   expect(toolCounts).toEqual([0,0,0]);expect(s.messages).toHaveLength(messagesBefore+3);
   expect(replies.join(' ')).toContain('سامعك');expect(replies.join(' ')).not.toContain('M-');
  }finally{await s.close();}
 });
 it('answers admin model-provider status from sanitized local health instead of operation reports',async()=>{
  const s=await createDemo();try{
   let modelCalls=0;
   s.engine.model={complete:async()=>{modelCalls++;return {role:'assistant',content:'تقرير عمليات غير متعلق بالخدمات'};},health:()=>({providers:[
    {name:'NVIDIA NIM',configured:true,state:'cooldown',lastHttpStatus:503,cooldownSeconds:12},
    {name:'Groq',configured:true,state:'cooldown',lastHttpStatus:429,cooldownSeconds:55},
    {name:'OpenRouter',configured:true,state:'cooldown',lastHttpStatus:429,cooldownSeconds:58},
   ]})} as any;
   const reply=(await s.say('100','حالة مزودات الذكاء الاصطناعي ايه؟')).join(' ');
   expect(modelCalls).toBe(0);expect(reply).toContain('NVIDIA NIM');expect(reply).toContain('503');expect(reply).toContain('Groq');expect(reply).toContain('429');
   expect(reply).toMatch(/مش كفاية|مش معناه|مش دليل/);expect(reply).toContain('مفيش تعديل');expect(reply).not.toContain('تقرير عمليات');
  }finally{await s.close();}
 });
 it('does not expose provider status to brokers',async()=>{
  const s=await createDemo();try{
   let modelCalls=0;s.engine.model={complete:async()=>{modelCalls++;return {role:'assistant',content:'fallback'};},health:()=>({providers:[{name:'NVIDIA NIM',configured:true,state:'cooldown',lastHttpStatus:503}]})} as any;
   const reply=(await s.say('101','هل NVIDIA NIM وGroq شغالين؟')).join(' ');
   expect(modelCalls).toBe(0);expect(reply).not.toContain('NVIDIA NIM');expect(reply).not.toContain('Groq');expect(reply).not.toContain('503');
  }finally{await s.close();}
 });
 it('does not let an unsupported model summary invent a minimum price after search',async()=>{
  const s=await createDemo();try{let turn=0;s.engine.model={complete:async()=>++turn===1?{role:'assistant',content:null,tool_calls:[{id:'s',type:'function',function:{name:'search_properties',arguments:'{"transaction":"sale","maxPrice":5000000}'}}]}:{role:'assistant',content:'كل الأسعار تبدأ من ستة مليون ومفيش أقل.'}};await s.say('101','عايز شقة بخمسة مليون');expect(s.messages.map(m=>m.text).join(' ')).not.toContain('ستة مليون');}finally{await s.close();}
 });
 it('renders Arabic cards, states the budget, sorts nearest the ceiling and separates sale from rent',async()=>{
  const s=await createDemo();try{
   const result=await s.tool('101','search_properties',{maxPrice:5000000,transaction:'sale'});await s.drain();
   expect(result.count).toBe(15);const cards=s.messages.filter(m=>m.text.includes('M-'));expect(cards[0]?.text).toContain('M-19');
   expect(cards.every(m=>m.text.includes('للبيع'))).toBe(true);expect(cards.every(m=>!m.text.includes('ownerPhone:')&&!m.text.includes('project:'))).toBe(true);
   expect(searchReplyText(result)).toContain('لحد 5,000,000 جنيه');
  }finally{await s.close();}
 });
 it('supports exact price and Arabic project/type names without inventing near-price ranges',async()=>{
  const s=await createDemo();try{const result=await s.tool('101','search_properties',{project:'مدينتي',type:'شقة',transaction:'sale',minPrice:4900000,maxPrice:4900000});expect(result.codes).toEqual(['M-19']);}finally{await s.close();}
 });
 it('applies explicit rent period and transaction constraints in the backend search',async()=>{
  const s=await createDemo();try{
   await s.manualEdit('M-04',{rentPeriod:'year'});
   const employee=await s.store.employee({channel:'mock',userId:'101'});
   const inbound={id:'monthly-rent-search',channel:'mock' as const,userId:'101',chatId:'101',chatType:'private' as const,text:'هات إيجار شهري في مدينتي'};
   const result=await s.tools.call(s.engine.context(inbound,employee),'search_properties',{project:'Madinaty'});
   expect(result.appliedFilters).toMatchObject({transaction:'rent',rentPeriod:'month'});expect(result.codes).toContain('M-08');expect(result.codes).not.toContain('M-04');
  }finally{await s.close();}
 });
 it('excludes a property priced exactly at an explicit under-budget threshold',async()=>{
  const s=await createDemo();try{
   const employee=await s.store.employee({channel:'mock',userId:'101'});
   const ctx=s.engine.context({id:'strict-budget',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'هات شقق للبيع تحت ٣٫٥ مليون'},employee);
   const result=await s.tools.call(ctx,'search_properties',{transaction:'sale',maxPrice:3500000});
   expect(result.codes).not.toContain('M-05');
   await s.drain();expect(searchReplyText(result)).toContain('أقل من 3,500,000');
  }finally{await s.close();}
 });
 it('treats Franco Arabic ta7t as a strict under-budget boundary',async()=>{
  const s=await createDemo();try{
   const employee=await s.store.employee({channel:'mock',userId:'101'});
   const ctx=s.engine.context({id:'franco-strict-budget',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'3ayez sha2a fel madinaty ta7t 3.5 million'},employee);
   const result=await s.tools.call(ctx,'search_properties',{project:'Madinaty',transaction:'sale',maxPrice:3500000});
   expect(result.appliedFilters.maxPriceExclusive).toBe(true);expect(result.codes).not.toContain('M-05');
  }finally{await s.close();}
 });
 it('derives the exact numeric filter from an explicit exact-price request',async()=>{
  const s=await createDemo();try{
   const employee=await s.store.employee({channel:'mock',userId:'101'});
   const ctx=s.engine.context({id:'exact-budget',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'هات شقق للبيع بسعر ٣٫٥ مليون بالضبط'},employee);
   const result=await s.tools.call(ctx,'search_properties',{transaction:'sale'});
   expect(result.codes).toEqual(['M-05']);
  }finally{await s.close();}
 });
 it('applies Egyptian ±10% range for an approximate price when bounds are omitted',async()=>{
  const s=await createDemo();try{
   const employee=await s.store.employee({channel:'mock',userId:'101'});
   const ctx=s.engine.context({id:'approx-budget',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'هات شقق حوالي ٥ مليون'},employee);
   const res=await s.tools.call(ctx,'search_properties',{transaction:'sale'});
   expect(res.appliedFilters).toMatchObject({minPrice:4500000,maxPrice:5500000});
  }finally{await s.close();}
 });
 it('uses grammatically correct Arabic property counts in search summaries',()=>{
  expect(searchSummary(1,{transaction:'sale'})).toContain('وحدة واحدة');
  expect(searchSummary(2,{transaction:'sale'})).toContain('وحدتين');
  expect(searchSummary(4,{transaction:'sale'})).toContain('4 وحدات');
  expect(searchSummary(1,{minPrice:3500000,maxPrice:3500000})).not.toContain('سقف الميزانية');
 });
 it('resolves a natural follow-up like photos of the second result to the prior search code',async()=>{
  const s=await createDemo();try{
   await s.say('101','هات الشقق في مدينتي للبيع تحت 3.6 مليون');
   await s.say('101','ابعت صور التانية');
   expect(s.messages.filter(m=>m.media?.kind==='photo').map(m=>m.text)).toEqual(['صور M-03']);
  }finally{await s.close();}
 });
 it('sends details and photos together while enforcing the employee field projection',async()=>{
  const s=await createDemo();try{
   const called:string[]=[];const original=s.tools.call.bind(s.tools);
   s.tools.call=async(ctx,name,args)=>{called.push(name);return original(ctx,name,args);};
   await s.say('101','هات تفاصيل وصور M-05');
   const brokerMessages=s.messages.filter(message=>message.to==='101');
   expect(called).toEqual(['get_property_details','get_property_images']);
   expect(brokerMessages.some(message=>message.text.includes('الوحدة M-05')&&message.text.includes('المساحة'))).toBe(true);
   expect(brokerMessages.some(message=>message.media?.kind==='photo'&&message.text==='صور M-05')).toBe(true);
   expect(brokerMessages.map(message=>message.text).join(' ')).not.toContain('مالك تجريبي 5');
   expect(brokerMessages.map(message=>message.text).join(' ')).not.toContain('ownerPhone');
   await s.say('100','هات تفاصيل وصور M-05');
   const adminMessages=s.messages.filter(message=>message.to==='100');
   expect(adminMessages.some(message=>message.text.includes('مالك تجريبي 5')&&message.text.includes('00000000000'))).toBe(true);
   expect(adminMessages.some(message=>message.media?.kind==='photo'&&message.text==='صور M-05')).toBe(true);
  }finally{await s.close();}
 });
 it('does not send excluded photos or add excluded details in a mixed request',async()=>{
  const s=await createDemo();try{
   const called:string[]=[];const original=s.tools.call.bind(s.tools);
   s.tools.call=async(ctx,name,args)=>{called.push(name);return original(ctx,name,args);};
   await s.say('101','هات تفاصيل M-05 من غير صور');
   expect(called[0]).toBe('get_property_details');expect(s.messages.some(message=>message.to==='101'&&message.media?.kind==='photo')).toBe(false);
   const beforeNegatedAction=s.messages.length;const calledBeforeNegatedAction=called.length;await s.say('101','هات تفاصيل M-05 ومش عايز تبعت صور');
   expect(called[calledBeforeNegatedAction]).toBe('get_property_details');expect(s.messages.slice(beforeNegatedAction).some(message=>message.to==='101'&&message.media?.kind==='photo')).toBe(false);
   const before=s.messages.length;await s.say('101','هات صور M-05 من غير تفاصيل');
   const photoReplies=s.messages.slice(before).filter(message=>message.to==='101');
   expect(called.at(-1)).toBe('get_property_images');expect(photoReplies.some(message=>message.media?.kind==='photo')).toBe(true);
   expect(photoReplies.some(message=>message.text.includes('المساحة:'))).toBe(false);
  }finally{await s.close();}
 });
 it('applies the stated budget when the model omitted it from tool input, never broadcasting unfiltered listings',async()=>{
  const s=await createDemo();try{const e=await s.store.employee({channel:'mock',userId:'101'});const ctx=s.engine.context({id:'q',channel:'mock',userId:'101',chatId:'101',chatType:'private',text:'عايز شقة بخمسة مليون'},e);const r=await s.tools.call(ctx,'search_properties',{});const catalog=await s.tools.inventory.list();const prices=(r.codes as string[]).map(code=>catalog.find(p=>p.code===code)!.price!);expect(prices.length).toBeGreaterThan(0);for(const price of prices){expect(price).toBeGreaterThanOrEqual(4_500_000);expect(price).toBeLessThanOrEqual(5_500_000);}}finally{await s.close();}
 });
 it('answers a greeting conversationally without inventory tools or bulk cards',async()=>{
  const s=await createDemo();try{
   let toolsSeen:unknown[]=[];s.engine.model={complete:async(_messages,tools)=>{toolsSeen=tools;return {role:'assistant',content:'أهلاً بيك! أخبارك إيه؟ تحب نساعد في إيه؟'};}};
   const replies=(await s.say('100','ازيك')).join(' ');
   expect(toolsSeen).toHaveLength(0);expect(replies).toContain('أهلاً');expect(replies).not.toContain('لقيت');
   expect(s.messages.some(message=>message.text.includes('الوحدة M-'))).toBe(false);
  }finally{await s.close();}
 });
 it('answers a complaint about unwanted messages without searching or resending inventory',async()=>{
  const s=await createDemo();try{
   let toolsSeen:unknown[]=[];s.engine.model={complete:async(_messages,tools)=>{toolsSeen=tools;return {role:'assistant',content:'آسف على الإزعاج، وقفت الإرسال. تحب أكمل في طلب معين؟'};}};
   const replies=(await s.say('100','بس انت ليه بتبعتهم انا مقولتلكس تبعتهم؟')).join(' ');
   expect(toolsSeen).toHaveLength(0);expect(replies).toContain('آسف');expect(replies).not.toContain('لقيت');
   expect(s.messages.some(message=>message.text.includes('الوحدة M-'))).toBe(false);
  }finally{await s.close();}
 });
 it('caps a broad search at two cards and sends the backend continuation prompt',async()=>{
  const s=await createDemo();try{
   let turn=0;s.engine.model={complete:async()=>{turn++;return turn===1?{role:'assistant',content:null,tool_calls:[{id:'broad',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'Madinaty',transaction:'sale'})}}]}:{role:'assistant',content:'دول أقرب ٥ وحدات للبيع في مدينتي. تحب نفلتر بميزانية أو مساحة؟'};}};
   const replies=(await s.say('100','هات شقق للبيع في مدينتي')).join(' ');
   expect(replies).toContain('دول أول وحدتين من');expect(replies).toContain('تحب أكمّل الباقي؟');expect(s.messages.at(-1)?.buttons?.map(b=>b.label)).toEqual(['أيوه، كمّل','كفاية']);expect(replies).not.toContain('دول أقرب ٥');expect(replies).not.toContain('بعتّلك كل الوحدات');
   expect(s.messages.filter(message=>message.text.includes('الوحدة M-'))).toHaveLength(2);
  }finally{await s.close();}
 });
 it('rejects an inventory search with no filter at all',async()=>{
  const s=await createDemo();try{
   await expect(s.tool('100','search_properties',{})).rejects.toThrow(/شرط/);expect(s.messages).toEqual([]);
  }finally{await s.close();}
 });
 it('does not repeat already delivered details or fail when a model requests every search hit',async()=>{
  const s=await createDemo();try{
   let turn=0;s.engine.model={complete:async()=>{turn++;return turn===1?{role:'assistant',content:null,tool_calls:[{id:'search',type:'function',function:{name:'search_properties',arguments:JSON.stringify({maxPrice:5e6,transaction:'sale'})}}]}:{role:'assistant',content:null,tool_calls:Array.from({length:15},(_,i)=>({id:`details-${i}`,type:'function' as const,function:{name:'get_property_details',arguments:JSON.stringify({code:['M-01','M-02','M-03','M-05','M-06','M-07','M-09','M-10','M-11','M-13','M-14','M-15','M-17','M-18','M-19'][i]})}}))};}};
   await s.say('101','فيه عميل عايز شقه بخمسه مليون عندك شقق مطابقه؟');
   expect(s.messages.filter(m=>m.text.includes('الوحدة M-'))).toHaveLength(2);expect(s.messages.map(m=>m.text).join(' ')).not.toContain('خطوات كثيرة');expect(turn).toBeLessThanOrEqual(3);
  }finally{await s.close();}
 });
 it('does not let the model claim a queued property photo was delivered',async()=>{
  const s=await createDemo();try{
   let turns=0;s.engine.model={complete:async()=>{turns++;return {role:'assistant',content:null,tool_calls:[{id:'photo',type:'function',function:{name:'get_property_images',arguments:'{"code":"M-01"}'}}]};}};
   await s.say('100','ابعت صورة الوحدة M-01');
   expect(turns).toBe(1);expect(s.messages.some(m=>m.media?.kind==='photo')).toBe(true);
   expect(s.messages.filter(m=>m.media?.kind!=='photo').map(m=>m.text).join(' ')).not.toMatch(/دي صورة|بعتلك الصورة|تم إرسال الصورة/);
  }finally{await s.close();}
 });
 it('reports an uncertain photo delivery without retrying the photo',async()=>{
  const s=await createDemo();try{
   const provider=s.engine.providers.get('mock')!;const send=provider.send.bind(provider);let sends=0;provider.send=async(to,message)=>{if(++sends===1)throw new TelegramDeliveryError('uncertain');await send(to,message);};
   s.engine.model={complete:async()=>({role:'assistant',content:null,tool_calls:[{id:'photo',type:'function',function:{name:'get_property_images',arguments:'{"code":"M-01"}'}}]})};
   await s.say('100','ابعت صورة الوحدة M-01');expect(s.messages).toHaveLength(0);
   s.store.now=()=>Date.now()+60000;await s.drain();
   const status=await s.db.query('SELECT status,COUNT(*) AS n FROM outbox GROUP BY status');expect(s.messages,JSON.stringify(status)).toHaveLength(1);expect(s.messages[0]?.text).toContain('ماقدرتش أتأكد');expect(s.messages[0]?.media).toBeUndefined();
  }finally{await s.close();}
 });
 it('does not claim a property update succeeded before confirmation',async()=>{
  const s=await createDemo();try{
   const before=await s.property('M-05');let turns=0;s.engine.model={complete:async()=>++turns===1?{role:'assistant',content:null,tool_calls:[{id:'update',type:'function',function:{name:'propose_property_update',arguments:JSON.stringify({code:'M-05',changes:{price:3450000}})}}]}:{role:'assistant',content:'تم تعديل السعر إلى 3,450,000 جنيه.'}};
   const reply=(await s.say('100','غير سعر الوحدة M-05 إلى 3,450,000 جنيه')).join(' ');
   expect(turns).toBe(1);expect(reply).toContain('3,500,000');expect(reply).toContain('3,450,000');expect(reply).toContain('لم يتم التعديل');expect(reply).not.toContain('ownerPhone');expect(reply).not.toMatch(/تم تعديل السعر|تم تغيير السعر/);expect((await s.property('M-05')).price).toBe(before.price);
  }finally{await s.close();}
 });
 it('asks for exactly the missing creation fields instead of inventing owner details',async()=>{
  const s=await createDemo();try{
   let turns=0;s.engine.model={complete:async()=>++turns===1?{role:'assistant',content:null,tool_calls:[{id:'create',type:'function',function:{name:'create_property',arguments:JSON.stringify({project:'Madinaty',transaction:'sale',type:'apartment',address:'عنوان اختبار 99',area:200,price:5000000,status:'available',paymentTerms:'نقدي'})}}]}:{role:'assistant',content:'المالك أحمد ورقمه 01123456789. ابعت الصور.'}};
   const reply=(await s.say('101','ضيف شقة للبيع في مدينتي 200 متر بسعر 5 مليون وعنوانها عنوان اختبار 99 والحالة متاحة وكاش')).join(' ');
   expect(turns).toBe(1);expect(reply).toContain('بيانات المالك');expect(reply).toContain('صورة');expect(reply).not.toContain('أحمد');expect(reply).not.toContain('01123456789');expect(await s.pending('101')).toBeUndefined();expect((await s.inventory.list()).some(p=>p.address==='عنوان اختبار 99')).toBe(false);
  }finally{await s.close();}
 });
 it('recovers the Arabic project and type already stated when the model omits their canonical values',async()=>{
  const s=await createDemo();try{
   const calls:unknown[]=[];s.engine.model={complete:async(_messages,_tools,options)=>{calls.push(options);return {role:'assistant',content:null,tool_calls:[{id:'create',type:'function',function:{name:'create_property',arguments:JSON.stringify({transaction:'sale',address:'عنوان اختبار ١٠٣',area:200,price:5000000,status:'available',paymentTerms:'نقدي'})}}]};}};
   const reply=(await s.say('101','ضيف شقة للبيع في مدينتي، 200 متر، بسعر 5 مليون، عنوانها عنوان اختبار ١٠٣، متاحة وكاش')).join(' ');
   expect(calls).toContainEqual(expect.objectContaining({requiredTool:'create_property'}));
   expect(reply).not.toContain('المشروع');expect(reply).not.toContain('نوع العقار');expect(reply).toContain('بيانات المالك');expect(reply).toContain('صورة');
   expect(await s.pending('101')).toBeUndefined();expect((await s.inventory.list()).some(p=>p.address==='عنوان اختبار ١٠٣')).toBe(false);
  }finally{await s.close();}
 });
 it('captures owner details written naturally before the model sees the property request',async()=>{
  const s=await createDemo();try{
   const privateName='مالك اصطناعي للاختبار';const privatePhone='01000000000';const seen:unknown[]=[];
   s.engine.model={complete:async(messages)=>{seen.push(structuredClone(messages));return {role:'assistant',content:null,tool_calls:[{id:'create',type:'function',function:{name:'create_property',arguments:JSON.stringify({project:'Madinaty',transaction:'sale',type:'apartment',address:'عنوان اختبار ١٠١',area:200,price:5000000,status:'available',paymentTerms:'نقدي'})}}]};}};
   const reply=(await s.say('100',`ضيف شقة للبيع في مدينتي 200 متر بسعر 5 مليون وعنوانها عنوان اختبار ١٠١ والحالة متاحة وكاش. المالك ${privateName} ورقمه ${privatePhone}`)).join(' ');
   expect(JSON.stringify(seen)).not.toContain(privateName);expect(JSON.stringify(seen)).not.toContain(privatePhone);
   expect(JSON.stringify(await s.db.query('SELECT content FROM transcripts'))).not.toContain(privatePhone);
   expect(reply).toContain('صورة');expect(reply).not.toContain(privateName);expect(reply).not.toContain(privatePhone);
   expect(await s.pending('100')).toBeUndefined();expect((await s.inventory.list()).some(p=>p.address==='عنوان اختبار ١٠١')).toBe(false);
  }finally{await s.close();}
 });
 it('does not claim lead search exists or ask for private client details when no lead source is configured',async()=>{
  const s=await createDemo();try{
   let turns=0;s.engine.model={complete:async()=>{turns++;return {role:'assistant',content:'ابعت اسم العميل ورقم تليفونه وأنا هبحث عنه في النظام.'};}};
   const reply=(await s.say('101','دور لي على الـ lead')).join(' ');
   expect(turns).toBe(0);expect(reply).toContain('سجل العملاء المحتملين');expect(reply).toContain('غير متصل');expect(reply).not.toMatch(/اسم العميل|رقم تليفون|ابعت.*رقم/);
  }finally{await s.close();}
 });
 it('does not invent web listings when Facebook or Dubizzle search was explicitly requested but is not configured',async()=>{
  const s=await createDemo();try{
   let turns=0;s.engine.model={complete:async()=>{turns++;return {role:'assistant',content:'وجدت لك شقق على Dubizzle.'};}};
   const reply=(await s.say('101','دور لي على شقق في Facebook وDubizzle')).join(' ');
   expect(turns).toBe(0);expect(reply).toContain('مش متاح من البوت حاليًا');expect(reply).not.toContain('وجدت لك');expect(await s.pending('101')).toBeUndefined();
  }finally{await s.close();}
 });
  it('turns an explicit missing-listing search into a confirmation preview before calling the web provider',async()=>{
   const s=await createDemo();try{
    let searchCalls=0;const search=async()=>{searchCalls++;return [{title:'شقة في Dubizzle',url:'https://dubizzle.com.eg/property/example',snippet:'شقة 160 متر في الساحل الشمالي بسعر 4 مليون.'}];};
    Object.assign(s.tools,{externalSearch:search});let turn=0;
    s.engine.model={complete:async()=>{
     turn++;
     if(turn===1)return {role:'assistant',content:null,tool_calls:[{id:'internal',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'الساحل الشمالي'})}}]};
     if(turn===2)return {role:'assistant',content:null,tool_calls:[{id:'external-preview',type:'function',function:{name:'request_external_search',arguments:JSON.stringify({query:'شقة للبيع في الساحل الشمالي'})}}]};
     return {role:'assistant',content:'تم.'};
    }};
    const reply=(await s.say('101','دور لي على شقة في الساحل الشمالي على Dubizzle لو مش موجودة عندنا')).join(' ');
    expect(reply).toContain('تأكيد');expect(reply).toContain('نتائج');expect(reply).toContain('شقة للبيع في الساحل الشمالي');expect(searchCalls).toBe(0);
    const pending=await s.pending('101');expect(pending?.kind).toBe('external');
    await s.confirm('101',pending!.id);expect(searchCalls).toBe(1);await s.drain();
    const delivered=s.messages.map(m=>m.text).join('\n');expect(delivered).toContain('https://dubizzle.com.eg/property/example');expect(delivered).toContain('اتأكد من السعر والتوافر');
   }finally{await s.close();}
  });
 it('rejects a model write to a different property than the resolved row',async()=>{
  const s=await createDemo();try{
   let turns=0;let sawError=false;s.engine.model={complete:async(messages)=>{turns++;sawError=sawError||messages.some(m=>m.role==='tool'&&String(m.content).includes('لا تطابق الصف'));return {role:'assistant',content:null,tool_calls:[{id:'wrong-row',type:'function',function:{name:'propose_property_update',arguments:JSON.stringify({code:'M-05',changes:{status:'reserved'}})}}]};}};
   const reply=(await s.say('101','غير الحالة في الصف 1 إلى محجوز')).join(' ');
   expect(sawError).toBe(true);expect(turns).toBeLessThanOrEqual(7);expect(reply.length).toBeGreaterThan(0);expect(await s.pending('101')).toBeUndefined();expect((await s.property('M-05')).status).toBe('available');
  }finally{await s.close();}
 });
});
