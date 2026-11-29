import {describe,it,expect} from 'vitest';
import {GroqThenOpenAIModel,chainStepsFromConfig,type ChainStep} from '../src/groq-openai-model.js';

const groqStep:ChainStep={name:'groq',label:'Groq',url:'https://api.groq.com/openai/v1/chat/completions',model:'openai/gpt-oss-120b',key:'test-groq'};
const nvidiaStep:ChainStep={name:'nvidia',label:'NVIDIA NIM',url:'https://integrate.api.nvidia.com/v1/chat/completions',model:'test-nim-fast',key:'test-nvidia'};
const openaiStep:ChainStep={name:'openai',label:'OpenAI',url:'https://api.openai.com/v1/chat/completions',model:'gpt-6-luna',key:'test-openai'};
const tools=[{type:'function',function:{name:'search_properties',description:'search',parameters:{type:'object',properties:{},additionalProperties:false}}}];
const messages=[{role:'user' as const,content:'عايز شقة'}];
const text=(content:string)=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{role:'assistant',content}}]}),{status:200});
const toolCall=(name:string)=>new Response(JSON.stringify({choices:[{finish_reason:'tool_calls',message:{role:'assistant',content:null,tool_calls:[{id:'c1',type:'function',function:{name,arguments:'{}'}}]}}]}),{status:200});
const failure=(status:number)=>new Response('{}',{status});

// Each request is answered from a queue keyed by provider host; every call is recorded for assertions.
function fakeTransport(answers:Record<string,Response[]>){
  const calls:{url:string;body:any}[]=[];
  const transport=(async (url:string,init:any)=>{
    calls.push({url,body:JSON.parse(init.body)});
    const host=url.includes('groq')?'groq':url.includes('nvidia')?'nvidia':'openai';
    const next=answers[host]?.shift();
    if(!next)throw new Error(`no answer queued for ${host}`);
    return next;
  }) as unknown as typeof fetch;
  return {transport,calls};
}

describe('Groq first, then OpenAI fallback',()=>{
 it('answers from Groq and never calls OpenAI when Groq is healthy',async()=>{
  const {transport,calls}=fakeTransport({groq:[text('أهلًا')],openai:[]});
  const model=new GroqThenOpenAIModel([groqStep,openaiStep],{transport});
  const reply=await model.complete(messages,tools);
  expect(reply.content).toBe('أهلًا');
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url).toContain('groq');
 });
 it('moves to OpenAI gpt-6-luna when Groq hits its limit',async()=>{
  const {transport,calls}=fakeTransport({groq:[failure(429)],openai:[text('من OpenAI')]});
  const model=new GroqThenOpenAIModel([groqStep,openaiStep],{transport});
  const reply=await model.complete(messages,tools);
  expect(reply.content).toBe('من OpenAI');
  expect(calls[1]!.url).toContain('api.openai.com');
  expect(calls[1]!.body.model).toBe('gpt-6-luna');
  expect(calls[1]!.body.max_completion_tokens).toBe(4096);
  expect(calls[1]!.body.max_tokens).toBeUndefined();
 });
 it('stops with a polite error when OpenAI is not approved and Groq is limited',async()=>{
  const {transport,calls}=fakeTransport({groq:[failure(429)],openai:[]});
  const model=new GroqThenOpenAIModel([groqStep],{transport});
  await expect(model.complete(messages,tools)).rejects.toThrow('مش قادر أرد');
  expect(calls).toHaveLength(1);
 });
 it('cools Groq down after a limit and skips it on the next turn',async()=>{
  const {transport,calls}=fakeTransport({groq:[failure(429)],openai:[text('أولى'),text('تانية')]});
  const model=new GroqThenOpenAIModel([groqStep,openaiStep],{transport,now:()=>1000});
  await model.complete(messages,tools);
  await model.complete(messages,tools);
  expect(calls.filter(c=>c.url.includes('groq'))).toHaveLength(1);
  expect(calls.filter(c=>c.url.includes('api.openai.com'))).toHaveLength(2);
 });
 it('moves to OpenAI when a forced tool does not come back from Groq',async()=>{
  const {transport,calls}=fakeTransport({groq:[text('ممكن أساعدك')],openai:[toolCall('search_properties')]});
  const model=new GroqThenOpenAIModel([groqStep,openaiStep],{transport});
  const reply=await model.complete(messages,tools,{requiredTool:'search_properties'});
  expect(reply.tool_calls?.[0]?.function.name).toBe('search_properties');
  expect(calls).toHaveLength(2);
 });
 it('retries a 400 tool_use_failed once and accepts a text clarification without the paid step',async()=>{
  const toolFailed=new Response(JSON.stringify({error:{code:'tool_use_failed',message:'Tool choice is required, but model did not call a tool'}}),{status:400});
  const {transport,calls}=fakeTransport({groq:[toolFailed,text('أي مدينة تقصد؟')],openai:[]});
  const model=new GroqThenOpenAIModel([groqStep,openaiStep],{transport});
  const reply=await model.complete(messages,tools,{requiredTool:'search_properties'});
  expect(reply.content).toBe('أي مدينة تقصد؟');
  expect(calls).toHaveLength(2);
  expect(calls.every(c=>c.url.includes('groq'))).toBe(true);
  expect(calls[1]!.body.tool_choice).toBe('auto');
  expect(calls[1]!.body.max_tokens).toBe(1500);
 });
 it('keeps strict extraction forced when falling through after tool_use_failed',async()=>{
  const rejected=Response.json({error:{code:'tool_use_failed'}},{status:400});
  const {transport,calls}=fakeTransport({groq:[rejected],openai:[toolCall('search_properties')]});
  const model=new GroqThenOpenAIModel([groqStep,openaiStep],{transport});
  await model.complete(messages,tools,{requiredTool:'search_properties',requireToolCall:true});
  expect(calls.map(call=>call.body.tool_choice)).toEqual([
    {type:'function',function:{name:'search_properties'}},
    {type:'function',function:{name:'search_properties'}},
  ]);
 });
 it('moves from Groq to NVIDIA NIM before the paid OpenAI step',async()=>{
  const {transport,calls}=fakeTransport({groq:[failure(429)],nvidia:[text('من NVIDIA')],openai:[]});
  const model=new GroqThenOpenAIModel([groqStep,nvidiaStep,openaiStep],{transport});
  const reply=await model.complete(messages,tools);
  expect(reply.content).toBe('من NVIDIA');
  expect(calls[1]!.url).toContain('nvidia');
  expect(calls.filter(c=>c.url.includes('api.openai.com'))).toHaveLength(0);
 });
 it('falls through when NVIDIA final text contains an unexpected script',async()=>{
  const {transport,calls}=fakeTransport({nvidia:[text('تمام 可以')],openai:[text('تمام من البديل')]});
  const model=new GroqThenOpenAIModel([nvidiaStep,openaiStep],{transport});
  expect((await model.complete(messages,tools)).content).toBe('تمام من البديل');
  expect(calls).toHaveLength(2);
 });
 it('strips unexpected-script characters when NVIDIA is the last available step',async()=>{
  const {transport,calls}=fakeTransport({nvidia:[text('تمام Привет')]});
  const model=new GroqThenOpenAIModel([nvidiaStep],{transport});
  expect((await model.complete(messages,tools)).content).toBe('تمام');
  expect(calls).toHaveLength(1);
 });
 it('moves to the next model when a response ends at the token limit',async()=>{
  const length=new Response(JSON.stringify({choices:[{finish_reason:'length',message:{role:'assistant',content:'غير مكتمل'}}]}),{status:200});
  const {transport,calls}=fakeTransport({groq:[length],nvidia:[text('رد كامل')]});
  const model=new GroqThenOpenAIModel([groqStep,nvidiaStep],{transport});
  expect((await model.complete(messages,tools)).content).toBe('رد كامل');expect(calls).toHaveLength(2);
 });
 it('moves to the next model when a response is empty',async()=>{
  const empty=text('');
  const {transport,calls}=fakeTransport({groq:[empty],nvidia:[text('رد بديل')]});
  const model=new GroqThenOpenAIModel([groqStep,nvidiaStep],{transport});
  expect((await model.complete(messages,tools)).content).toBe('رد بديل');expect(calls).toHaveLength(2);
 });
 it('builds the chain from config: NVIDIA only when keyed, OpenAI only when approved',()=>{
  const base={GROQ_API_KEY:'g',NVIDIA_NIM_API_KEY:'n',NVIDIA_CHAT_MODEL:'nim-fast',PAID_FALLBACK_APPROVED:'false' as const,OPENAI_CHAT_MODEL:'gpt-6-luna',OPENAI_API_KEY:'o'};
  expect(chainStepsFromConfig(base).map(s=>s.name)).toEqual(['groq','nvidia']);
  expect(chainStepsFromConfig(base)[1]!.model).toBe('nim-fast');
  expect(chainStepsFromConfig({...base,NVIDIA_NIM_API_KEY:undefined,PAID_FALLBACK_APPROVED:'true'}).map(s=>s.name)).toEqual(['openai','groq']);
 });
});
