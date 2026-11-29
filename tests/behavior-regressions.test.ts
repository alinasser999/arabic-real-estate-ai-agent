import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import type {ModelMessage} from '../src/types.js';

const call=(name:string,args:Record<string,unknown>,content:string|null=null):ModelMessage=>({role:'assistant',content,tool_calls:[{id:'call-1',type:'function',function:{name,arguments:JSON.stringify(args)}}]});

describe('demo-discovered conversation regressions',()=>{
 it('answers an authorized owner request directly from the protected tool result',async()=>{
  const s=await createDemo();try{
   await s.manualEdit('M-01',{ownerName:'Owner Test',ownerPhone:'01012345678'});
   let modelCalls=0;s.engine.model={complete:async()=>{modelCalls++;return call('get_property_details',{code:'M-01'});}};
   const reply=(await s.say('100','مين صاحب الوحدة M-01 وإيه رقمه؟')).join('\n');
   expect(reply).toContain('Owner Test');expect(reply).toContain('01012345678');expect(modelCalls).toBe(1);
  }finally{await s.close();}
 });

 it('uses the exact explicit code for listing posts and refuses a sold unit',async()=>{
  const s=await createDemo();try{
   await s.manualEdit('M-01',{status:'sold'});
   const calls:{name:string;args:any}[]=[];const original=s.tools.call.bind(s.tools);
   s.tools.call=async(ctx,name,args)=>{calls.push({name,args});return original(ctx,name,args);};
   s.engine.model={complete:async()=>call('generate_listing_post',{code:'M-02'},'I will use a different unit.')};
   const replies=(await s.say('101','اعمل بوست للوحدة M-01')).join('\n');
   expect(calls[0]).toMatchObject({name:'generate_listing_post',args:{code:'M-01'}});
   expect(calls.some(x=>x.name==='search_properties')).toBe(false);expect(replies).toContain('الوحدة مباعة');expect(replies).not.toContain('different unit');
  }finally{await s.close();}
 });

 it('asks which unit when a demonstrative reference has no prior unit context',async()=>{
  const s=await createDemo();try{
   const toolCalls:string[]=[];const original=s.tools.call.bind(s.tools);
   s.tools.call=async(ctx,name,args)=>{toolCalls.push(name);return original(ctx,name,args);};
   const replies=(await s.say('101','الوحدة دي كام؟')).join('\n');
   expect(toolCalls).toEqual([]);expect(replies).toContain('أنهي وحدة');
  }finally{await s.close();}
 });

 it('offers a confirmed external search for a missing unit code without calling the provider',async()=>{
  const external=async()=>[{title:'Example listing',url:'https://example.com/listing'}];const s=await createDemo({externalSearch:external});try{
   const calls:string[]=[];const original=s.tools.call.bind(s.tools);
   s.tools.call=async(ctx,name,args)=>{calls.push(name);return original(ctx,name,args);};
   s.engine.model={complete:async()=>call('get_property_details',{code:'Z-999'})};
   const replies=(await s.say('101','عايز تفاصيل الوحدة Z-999')).join('\n');
   expect(calls).toEqual(['get_property_details','request_external_search']);expect(replies).toContain('تحب أدور برة؟');
   expect(s.messages.at(-1)?.buttons?.map(x=>x.label)).toEqual(['تأكيد','إلغاء']);expect(await s.pending('101')).toMatchObject({kind:'external'});
  }finally{await s.close();}
 });

 it('does not run a broader second search after an empty result or send tool-call interim text',async()=>{
  const s=await createDemo();try{
   let modelCalls=0;const tools:string[]=[];const original=s.tools.call.bind(s.tools);
   s.tools.call=async(ctx,name,args)=>{tools.push(name);return original(ctx,name,args);};
   s.engine.model={complete:async()=>{modelCalls++;return call('search_properties',{project:'DefinitelyMissing',type:'شقة',transaction:'sale',maxPrice:4000000},'INTERIM: ملقيتش نتائج');}};
   const replies=(await s.say('101','عايز شقة للبيع في مشروع خيالي تحت ٤ مليون')).join('\n');
   expect(modelCalls).toBe(1);expect(tools).toEqual(['search_properties']);expect(replies).not.toContain('INTERIM');expect(replies).toContain('ملقيتش');
  }finally{await s.close();}
 });

 it('removes assistant text that accompanies a successful tool call from the next model turn',async()=>{
  const s=await createDemo();try{
   let modelCalls=0;let nextMessages:ModelMessage[]=[];
   s.engine.model={complete:async(messages)=>{modelCalls++;if(modelCalls===1)return call('search_properties',{project:'Madinaty',transaction:'sale',maxPrice:3600000},'INTERIM: no matches');nextMessages=structuredClone(messages);return {role:'assistant',content:'بعتلك الوحدات المطابقة.'};}};
   const replies=(await s.say('101','هات شقق للبيع تحت ٣٫٦ مليون')).join('\n');
   const toolAssistant=nextMessages.find(m=>m.role==='assistant'&&m.tool_calls?.length);
   // A search that already sent its summary + cards ends the turn: no second model call, no interim text.
   expect(toolAssistant?.content??null).toBeNull();expect(modelCalls).toBe(1);expect(replies).not.toContain('INTERIM');
  }finally{await s.close();}
 });
});
