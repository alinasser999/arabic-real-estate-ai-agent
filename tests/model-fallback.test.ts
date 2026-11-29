import {describe,it,expect,vi} from 'vitest';
import {FreeFallbackModel,OPENROUTER_FREE_MODELS} from '../src/free-model.js';
import {loadConfig} from '../src/config.js';
import type {ModelMessage} from '../src/types.js';
import {createDemo} from '../src/testing.js';

const answer=(content='تمام')=>Response.json({choices:[{finish_reason:'stop',message:{role:'assistant',content}}]});
const input=():ModelMessage[]=>[{role:'system',content:'Egyptian Arabic'},{role:'user',content:'هات شقة'}];
const toolReply=(maxPrice=5000000)=>Response.json({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,reasoning_content:'opaque-reasoning',tool_calls:[{id:'call-1',type:'function',function:{name:'search_properties',arguments:JSON.stringify({maxPrice,transaction:'sale'})}}]}}]});
const settings={MODEL_PROVIDER:'nvidia_groq',NVIDIA_NIM_API_KEY:'nvidia-test',GROQ_API_KEY:'groq-test',MODEL_FREE_TIER_CONFIRMED:'true'};

describe('free model configuration',()=>{
 it('requires both keys and explicit free-account acknowledgement',()=>{
  expect(loadConfig(settings).MODEL_PROVIDER).toBe('nvidia_groq');
  for(const field of ['NVIDIA_NIM_API_KEY','GROQ_API_KEY','MODEL_FREE_TIER_CONFIRMED'])expect(()=>loadConfig({...settings,[field]:''})).toThrow();
 });
 it('retains real-data privacy gates for the entire fallback chain',()=>{
  expect(()=>loadConfig({...settings,INVENTORY_PROVIDER:'google',MODEL_REAL_DATA_APPROVED:'true'})).toThrow();
  expect(()=>loadConfig({...settings,RAG_REAL_DATA_APPROVED:'true',MODEL_REAL_DATA_APPROVED:'true'})).toThrow();
 });
});

describe('NVIDIA NIM primary / Groq fallback',()=>{
 it('accepts omitted optional Groq arguments represented as null without changing required fields',async()=>{
  const tools=[{type:'function',function:{name:'search_properties',parameters:{type:'object',properties:{project:{type:'string'},maxPrice:{type:'number'},minPrice:{type:'number'}},required:['project']}}}];
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:429})).mockImplementationOnce(async(_url,init)=>{
   const body=JSON.parse(String(init?.body));
   expect(body.tools[0].function.parameters.properties.minPrice.anyOf).toContainEqual({type:'null'});
   expect(body.tools[0].function.parameters.properties.project).toEqual({type:'string'});
   return Response.json({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'s1',type:'function',function:{name:'search_properties',arguments:JSON.stringify({project:'Madinaty',maxPrice:4000000,minPrice:null})}}]}}]});
  });
  const reply=await new FreeFallbackModel('g','q',{transport}).complete(input(),tools,{requiredTool:'search_properties'});
  expect(JSON.parse(reply.tool_calls![0]!.function.arguments)).toEqual({project:'Madinaty',maxPrice:4000000});
 });
 it('allows one search clarification after Groq rejects a forced tool, without claiming quota exhaustion',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:429}))
   .mockResolvedValueOnce(Response.json({error:{code:'tool_use_failed'}},{status:400}))
   .mockResolvedValueOnce(answer('الإطلالة مش ضمن فلاتر البحث المتاحة. في أي مشروع وميزانيتك كام؟'));
  const tools=[{type:'function',function:{name:'search_properties',parameters:{type:'object'}}}];
  const model=new FreeFallbackModel('g','q',{transport});
  const reply=await model.complete([{role:'user',content:'عايز شقة بإطلالة حلوة'}],tools,{requiredTool:'search_properties'});
  expect(reply.content).toContain('ميزانيتك');expect(transport).toHaveBeenCalledTimes(3);
  const retry=JSON.parse(transport.mock.calls[2]![1]!.body as string);
  expect(String(transport.mock.calls[2]![0])).toContain('api.groq.com');expect(retry.tool_choice).toBe('auto');
  expect(retry.tools.map((t:any)=>t.function.name)).toEqual(['search_properties']);
 });
 it('does not relax required write tools after a forced-tool rejection',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:429}))
   .mockResolvedValueOnce(Response.json({error:{code:'tool_use_failed'}},{status:400}));
  const model=new FreeFallbackModel('g','q',{transport});
  await expect(model.complete(input(),[{type:'function',function:{name:'create_property'}}],{requiredTool:'create_property'})).rejects.toThrow();
  expect(transport).toHaveBeenCalledTimes(2);
 });
 it('distinguishes a rejected request from quota exhaustion when fallback is unavailable',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(new Response('',{status:400}));
  const model=new FreeFallbackModel('g','q',{transport});
  await expect(model.complete(input(),[])).rejects.toThrow(/مشكلة تقنية/);
 });
 it('does not reuse an old configuration failure to mislabel a later quota-only failure',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:403})).mockResolvedValue(new Response('',{status:429}));
  const model=new FreeFallbackModel('g','q',{transport});
  await expect(model.complete(input(),[])).rejects.toThrow(/مشكلة تقنية/);
  await expect(model.complete(input(),[])).rejects.toThrow(/المجانية/);
 });
 it('uses only the fixed NVIDIA NIM Free Endpoint/model when healthy',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(answer());const model=new FreeFallbackModel('nvidia-test','groq-test',{transport});
  expect((await model.complete(input(),[])).content).toBe('تمام');
  expect(transport).toHaveBeenCalledTimes(1);expect(String(transport.mock.calls[0]![0])).toBe('https://integrate.api.nvidia.com/v1/chat/completions');
  const body=JSON.parse(transport.mock.calls[0]![1]!.body as string);expect(body.model).toBe('nvidia/nemotron-3.5-super-vl-120b-a12b');expect(body.stream).toBe(false);expect(body.reasoning_effort).toBe('low');
 });
 it('forces the single create tool for a clearly stated natural-language addition',async()=>{
  const tools=[{type:'function',function:{name:'create_property',parameters:{type:'object'}}},{type:'function',function:{name:'search_properties',parameters:{type:'object'}}}];
  const transport=vi.fn<typeof fetch>().mockImplementation(async(_url,init)=>{
   const body=JSON.parse(String(init?.body));expect(body.tool_choice).toEqual({type:'function',function:{name:'create_property'}});expect(body.tools.map((x:any)=>x.function.name)).toEqual(['create_property']);
   return Response.json({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'create',type:'function',function:{name:'create_property',arguments:'{"transaction":"sale"}'}}]}}]});
  });
  const model=new FreeFallbackModel('g','q',{transport});const reply=await model.complete(input(),tools,{requiredTool:'create_property'});
  expect(reply.tool_calls?.[0]?.function.name).toBe('create_property');expect(transport).toHaveBeenCalledTimes(1);
 });
 it('falls back on quota failure, honors cooldown and probes NVIDIA NIM again later',async()=>{
  let now=1000;const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:429,headers:{'retry-after':'120'}})).mockResolvedValueOnce(answer('احتياطي')).mockResolvedValueOnce(answer('احتياطي')).mockResolvedValueOnce(answer('أساسي'));
  const model=new FreeFallbackModel('nvidia-test','groq-test',{transport,now:()=>now});
  expect((await model.complete(input(),[])).content).toBe('احتياطي');await model.complete(input(),[]);now+=120001;
  expect((await model.complete(input(),[])).content).toBe('أساسي');
  expect(transport.mock.calls.map(c=>JSON.parse(c[1]!.body as string).model)).toEqual(['nvidia/nemotron-3.5-super-vl-120b-a12b','openai/gpt-oss-120b','openai/gpt-oss-120b','nvidia/nemotron-3.5-super-vl-120b-a12b']);
 });
 it.each([408,500,502,503,504])('falls back on transient HTTP %s',async status=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status})).mockResolvedValueOnce(answer());
  await new FreeFallbackModel('g','q',{transport}).complete(input(),[]);expect(transport).toHaveBeenCalledTimes(2);
 });
 it('falls back after a network timeout without leaking exception details',async()=>{
  const transport=vi.fn<typeof fetch>().mockRejectedValueOnce(new Error('nvidia-test secret')).mockResolvedValueOnce(answer());
  expect((await new FreeFallbackModel('nvidia-test','q',{transport}).complete(input(),[])).content).toBe('تمام');
 });
 it.each([400,401,403,404])('falls through configuration/auth failures without leaking secrets HTTP %s',async status=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response('nvidia-test sensitive text',{status}));
  await expect(new FreeFallbackModel('nvidia-test','q',{transport}).complete(input(),[])).rejects.not.toThrow('nvidia-test');expect(transport).toHaveBeenCalledTimes(2);
 });
 it('stops when both providers are exhausted; never calls OpenRouter or a third model',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response('',{status:429}));const model=new FreeFallbackModel('g','q',{transport});
  await expect(model.complete(input(),[])).rejects.toThrow('المجانية');await expect(model.complete(input(),[])).rejects.toThrow('المجانية');
  expect(transport).toHaveBeenCalledTimes(2);expect(transport.mock.calls.map(c=>new URL(String(c[0])).hostname)).toEqual(['integrate.api.nvidia.com','api.groq.com']);
 });
 it('preserves NIM reasoning for tool continuation and strips it for Groq',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(toolReply()).mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(answer());
  const model=new FreeFallbackModel('g','q',{transport});const messages=input();messages.push(await model.complete(messages,[]),{role:'tool',tool_call_id:'call-1',content:'{"count":1}'});
  await model.complete(messages,[]);
  expect(transport.mock.calls[1]![1]!.body).toContain('opaque-reasoning');expect(transport.mock.calls[2]![1]!.body).not.toContain('opaque-reasoning');
  expect(JSON.parse(transport.mock.calls[2]![1]!.body as string).messages.at(-1).tool_call_id).toBe('call-1');
 });
 it('keeps a fallback tool turn on Groq even when primary cooldown expires',async()=>{
  let now=0;const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(toolReply()).mockResolvedValueOnce(answer());
  const model=new FreeFallbackModel('g','q',{transport,now:()=>now});const messages=input();messages.push(await model.complete(messages,[]),{role:'tool',tool_call_id:'call-1',content:'{}'});now=100000;
  await model.complete(messages,[]);expect(String(transport.mock.calls[2]![0])).toContain('api.groq.com');
 });
 it('rejects truncated or malformed tool responses before executing any tool',async()=>{
  for(const body of [{choices:[{finish_reason:'length',message:{role:'assistant',content:null,tool_calls:[{id:'x'}]}}]},{choices:[{finish_reason:'stop',message:{role:'assistant',content:null}}]},{choices:[{finish_reason:'tool_calls',message:{role:'assistant',tool_calls:[{id:'x',type:'function',function:{name:'search_properties',arguments:'{broken'}}]}}]}]){
   const transport=vi.fn<typeof fetch>().mockResolvedValue(Response.json(body));await expect(new FreeFallbackModel('g','q',{transport}).complete(input(),[])).rejects.toThrow();expect(transport).toHaveBeenCalledTimes(1);
  }
 });
 it('resumes after an executed tool without restarting the employee request',async()=>{
  const s=await createDemo();try{
   const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(toolReply(3200000)).mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(answer('تم البحث'));
   s.engine.model=new FreeFallbackModel('g','q',{transport});const call=vi.spyOn(s.tools,'call');await s.say('101','عايز شقة بخمسة مليون');
   expect(call.mock.calls.filter(c=>c[1]==='search_properties')).toHaveLength(1);expect(s.messages.filter(m=>m.text.includes('الوحدة M-'))).toHaveLength(2);
  }finally{await s.close();}
 });
 it('does not repeat a pending write proposal across fallback and confirms it once',async()=>{
  const s=await createDemo();try{
   const proposal=Response.json({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'update',type:'function',function:{name:'propose_property_update',arguments:'{"code":"M-01","changes":{"price":5900000}}'}}]}}]});
   const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(proposal).mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(answer('راجع المعاينة'));
   s.engine.model=new FreeFallbackModel('g','q',{transport});const call=vi.spyOn(s.tools,'call');const original=(await s.property('M-01')).price;
   await s.say('100','غير سعر M-01 إلى 5900000');const pending=await s.pending('100');expect(pending).toBeTruthy();expect((await s.property('M-01')).price).toBe(original);
   expect(call.mock.calls.filter(c=>c[1]==='propose_property_update')).toHaveLength(1);
   await s.say('100','تأكيد');await s.say('100','تأكيد');expect((await s.property('M-01')).price).toBe(5900000);expect(await s.committedCount(pending!.id)).toBe(1);expect(transport).toHaveBeenCalledTimes(1);
  }finally{await s.close();}
 });
 it('keeps eight simultaneous fallback conversations separate',async()=>{
  const transport=vi.fn<typeof fetch>().mockImplementation(async(url,init)=>{
   if(String(url).includes('integrate.api.nvidia.com'))return new Response('',{status:429});
   const request=JSON.parse(init!.body as string);return answer(request.messages.at(-1).content);
  });
  const model=new FreeFallbackModel('g','q',{transport});const replies=await Promise.all(Array.from({length:8},(_,i)=>model.complete([{role:'user',content:`employee-${i}`}],[])));
  expect(replies.map(m=>m.content)).toEqual(Array.from({length:8},(_,i)=>`employee-${i}`));
 });
});

describe('OpenRouter third free fallback',()=>{
 it('uses an ordered free-only model chain with zero price caps after both providers fail',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:503})).mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(answer('third'));
  const model=new FreeFallbackModel('g','q',{transport,openrouterKey:'test-only'});
  expect((await model.complete(input(),[])).content).toBe('third');
  const request=transport.mock.calls[2]!;
  expect(String(request[0])).toBe('https://openrouter.ai/api/v1/chat/completions');
  const body=JSON.parse(request[1]!.body as string);
  expect(body.model).toBe(OPENROUTER_FREE_MODELS[0]);
  expect(body.models).toEqual(OPENROUTER_FREE_MODELS);
  expect(body.models).toHaveLength(3);
  expect(body.route).toBe('fallback');
  expect(body.provider.max_price).toEqual({prompt:0,completion:0});
  expect(body.provider.allow_fallbacks).toBe(true);
 });
 it('continues completed tools on the third provider without replaying tools',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(toolReply()).mockResolvedValueOnce(new Response('',{status:503})).mockResolvedValueOnce(answer('continued'));
  const model=new FreeFallbackModel('g','q',{transport,openrouterKey:'test-only'});const messages=input();
  messages.push(await model.complete(messages,[]),{role:'tool',tool_call_id:'call-1',content:'{}'});
  expect((await model.complete(messages,[])).content).toBe('continued');
  const request=transport.mock.calls[3]!;expect(String(request[0])).toContain('openrouter.ai');
  expect(JSON.parse(request[1]!.body as string).messages.at(-1).tool_call_id).toBe('call-1');
  expect(request[1]!.body).not.toContain('opaque-signature');
 });
 it('returns a safe capacity message when all three fail and respects cooldowns',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValue(new Response('',{status:429}));
  const model=new FreeFallbackModel('g','q',{transport,openrouterKey:'test-only'});
  await expect(model.complete(input(),[])).rejects.toThrow();
  await expect(model.complete(input(),[])).rejects.toThrow();expect(transport).toHaveBeenCalledTimes(3);
 });
 it('records safe provider status codes and cooldowns for an admin health reply',async()=>{
  let now=1000;const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('',{status:503})).mockResolvedValueOnce(new Response('',{status:429})).mockResolvedValueOnce(new Response('',{status:429}));
  const model=new FreeFallbackModel('nvidia-secret','groq-secret',{transport,openrouterKey:'router-secret',now:()=>now});
  await expect(model.complete(input(),[])).rejects.toThrow();
  expect(model.health().providers).toEqual([
   {name:'NVIDIA NIM',configured:true,state:'cooldown',lastHttpStatus:503,cooldownSeconds:15},
   {name:'Groq',configured:true,state:'cooldown',lastHttpStatus:429,cooldownSeconds:60},
   {name:'OpenRouter',configured:true,state:'cooldown',lastHttpStatus:429,cooldownSeconds:60},
  ]);
  expect(JSON.stringify(model.health())).not.toContain('secret');now+=61000;
  expect(model.health().providers.every(p=>p.state==='unknown')).toBe(true);
 });
});
