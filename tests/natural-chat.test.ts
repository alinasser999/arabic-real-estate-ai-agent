import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {KnowledgePipeline} from '../src/knowledge.js';
import {FreeFallbackModel} from '../src/free-model.js';

describe('natural chat turns',()=>{
 it('answers "انت شغال دلوقتي؟" from the model without offering inventory tools',async()=>{
  const s=await createDemo();try{
   let toolsSeen:unknown[]=[];
   s.engine.model={complete:async(_messages,tools)=>{toolsSeen=tools;return {role:'assistant',content:'أيوه شغال، إزيك؟ تحب نبدأ في إيه؟'};}};
   const replies=(await s.say('100','انت شغال دلوقتي؟')).join(' ');
   expect(toolsSeen).toHaveLength(0);expect(replies).toContain('أيوه شغال');expect(replies).not.toContain('شرط');
  }finally{await s.close();}
 });
 it('gives a failed search back to the model instead of sending the tool error as the reply',async()=>{
  const s=await createDemo();try{
   let turn=0;let sawToolError=false;
   s.engine.model={complete:async(messages)=>{turn++;
     if(turn===1)return {role:'assistant',content:null,tool_calls:[{id:'bad-search',type:'function',function:{name:'search_properties',arguments:'{}'}}]};
     sawToolError=messages.some(m=>m.role==='tool'&&String(m.content).includes('شرط'));
     return {role:'assistant',content:'تحب أدور على إيه بالظبط؟ قولّي المشروع أو الميزانية.'};}};
   const replies=(await s.say('100','عايز أشوف حاجة في المخزون')).join(' ');
   expect(sawToolError).toBe(true);expect(replies).toContain('تحب أدور على إيه');expect(replies).not.toContain('مش هبعت المخزون كله');
  }finally{await s.close();}
 });
 it('explains a short follow-up from the conversation instead of a knowledge-gap notice',async()=>{
  const s=await createDemo();try{
   s.tools.knowledge=new KnowledgePipeline(s.store);
   let toolsSeen:unknown[]=[];
   s.engine.model={complete:async(_messages,tools)=>{toolsSeen=tools;return {role:'assistant',content:'يعني البحث كان بدون شرط محدد، فمقدرتش أعرض المخزون كله.'};}};
   const replies=(await s.say('100','يعني ايه')).join(' ');
   expect(toolsSeen).toHaveLength(0);expect(replies).toContain('يعني البحث');expect(replies).not.toContain('لا توجد معرفة معتمدة');
  }finally{await s.close();}
 });
 it('abstains from policy answers when no approved source matches',async()=>{
  const s=await createDemo();try{
   s.tools.knowledge=new KnowledgePipeline(s.store);
   let calls=0;
   s.engine.model={complete:async()=>{calls++;return {role:'assistant',content:'إجابة من ذاكرة الموديل.'};}};
   const replies=(await s.say('100','ايه سياسة الشركة في العمولة؟')).join(' ');
   expect(calls).toBe(0);expect(replies).toContain('لا توجد معرفة معتمدة');
  }finally{await s.close();}
 });
 it('sends frustration and a bare check-in to the model instead of canned replies',async()=>{
  const s=await createDemo();try{
   let calls=0;const toolCounts:number[]=[];
   s.engine.model={complete:async(_messages,tools)=>{calls++;toolCounts.push(tools.length);return {role:'assistant',content:calls===1?'آسف إن الرد كان مزعج، قولّي المطلوب بالظبط.':'أيوه، سامعك. قولّي.'};}};
   const first=(await s.say('100','يا غبي')).join(' ');
   const second=(await s.say('100','الو')).join(' ');
   expect(toolCounts).toEqual([0,0]);expect(first).toContain('آسف إن الرد');expect(second).toContain('سامعك');
  }finally{await s.close();}
 });
 it('answers a stray confirmation with nothing pending without calling the model',async()=>{
  const s=await createDemo();try{
   let calls=0;s.engine.model={complete:async()=>{calls++;return {role:'assistant',content:'تمام'};}};
   const replies=(await s.say('100','تأكيد')).join(' ');
   expect(calls).toBe(0);expect(replies).toContain('مفيش طلب معلق');expect(replies).not.toContain('لا يوجد طلب معلق.');
  }finally{await s.close();}
 });
 it('treats a bare yes with nothing pending as ordinary chat',async()=>{
  const s=await createDemo();try{
   s.engine.model={complete:async()=>({role:'assistant',content:'تمام، تحب أعمل إيه؟'})};
   const replies=(await s.say('100','أيوه')).join(' ');
   expect(replies).toContain('تمام، تحب أعمل إيه');
  }finally{await s.close();}
 });
 it('keeps a sheet question as chat and never lets the model claim the sheet was sent',async()=>{
  const s=await createDemo();try{
   let toolsSeen:unknown[]=[];
   s.engine.model={complete:async(_messages,tools)=>{toolsSeen=tools;return {role:'assistant',content:'بعتّلك الشيت دلوقتي على الشات.'};}};
   const replies=(await s.say('100','الشيت فيه كام صف؟')).join(' ');
   expect(toolsSeen.length).toBeGreaterThan(0);
   expect(replies).toContain('لسه ما اتبعتش');expect(replies).not.toContain('بعتّلك الشيت');
   expect(s.messages.some(m=>m.media?.kind==='document')).toBe(false);
  }finally{await s.close();}
 });
 it('always writes a reply, even when the first model turn comes back empty',async()=>{
  const s=await createDemo();try{
   let turn=0;let finalTools:unknown[]|undefined;
   s.engine.model={complete:async(_messages,tools)=>{turn++;if(turn===1)return {role:'assistant',content:''};finalTools=tools;return {role:'assistant',content:'أيوه، قولّي تحب أدور على إيه؟'};}};
   const replies=(await s.say('100','تمام')).join(' ');
   expect(replies).toContain('أيوه، قولّي');expect(turn).toBe(2);expect(finalTools).toHaveLength(0);
  }finally{await s.close();}
 });
 it('keeps old canned notices out of the model history without deleting the conversation',async()=>{
  const s=await createDemo();try{
   s.engine.model={complete:async()=>({role:'assistant',content:'أهلاً بيك!'})};
   await s.say('100','ازيك');
   const employee=await s.store.employee({channel:'mock',userId:'100'});
   await s.store.historySave(employee.id,'mock',[{role:'user',content:'ازيك'},{role:'assistant',content:'لديك طلب معلق. أكده أو ألغه قبل طلب تعديل جديد.'},{role:'assistant',content:'أهلاً بيك! تحب نساعد في إيه؟'}]);
   const captured:string[]=[];
   s.engine.model={complete:async(messages)=>{captured.push(JSON.stringify(messages));return {role:'assistant',content:'تمام، قولّي.'};}};
   await s.say('100','تمام');
   const sent=captured[0]??'';
   expect(sent).toContain('ازيك');expect(sent).not.toContain('لديك طلب معلق');expect(sent).not.toContain('أهلاً بيك');
  }finally{await s.close();}
 });
});

describe('free model sampling and fallback',()=>{
 it('sets supported NVIDIA NIM request options and a chat temperature for Groq',async()=>{
  const bodies:Record<string,any>={};
  const transport=(async(url:string|URL|Request,init?:RequestInit)=>{
    const nvidia=String(url).includes('integrate.api.nvidia.com');
    bodies[nvidia?'nvidia':'groq']=JSON.parse(String(init?.body));
    if(nvidia)return new Response('busy',{status:503});
    return Response.json({model:'groq-test',choices:[{finish_reason:'stop',message:{role:'assistant',content:'تمام'}}]});
  }) as unknown as typeof fetch;
  await new FreeFallbackModel('g','q',{transport}).complete([{role:'user',content:'ازيك'}],[]);
  expect(bodies.nvidia.stream).toBe(false);expect(bodies.nvidia.reasoning_effort).toBe('low');expect(bodies.nvidia.temperature).toBe(0.7);expect(bodies.groq.temperature).toBe(0.7);
 });
 it('does not cool a provider down when it misses a forced tool call',async()=>{
  let nvidiaCalls=0;
  const transport=(async(url:string|URL|Request)=>{
    if(String(url).includes('integrate.api.nvidia.com')){nvidiaCalls++;return Response.json({model:'nvidia-test',choices:[{finish_reason:'stop',message:{role:'assistant',content:'تمام'}}]});}
    return Response.json({model:'groq-test',choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'forced',type:'function',function:{name:'search_properties',arguments:'{}'}}]}}]});
  }) as unknown as typeof fetch;
  const model=new FreeFallbackModel('g','q',{transport});
  const tools=[{type:'function',function:{name:'search_properties',parameters:{type:'object',properties:{}}}}];
  await model.complete([{role:'user',content:'هات شقق'}],tools,{requiredTool:'search_properties'});
  await model.complete([{role:'user',content:'هات شقق تانية'}],tools,{requiredTool:'search_properties'});
  expect(nvidiaCalls).toBe(2);
 });
});
