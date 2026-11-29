import {it,expect} from 'vitest';
import {GroqThenOpenAIModel,type ChainStep} from '../src/groq-openai-model.js';

// gpt-6-luna reasons with function tools only on /v1/responses; the bridge must round-trip tool calls.
it('OpenAI step sends reasoning + tools to /v1/responses and maps function calls back',async()=>{
 const step:ChainStep={name:'openai',label:'OpenAI',url:'https://api.openai.com/v1/responses',model:'gpt-6-luna',key:'k',effort:'medium'};
 const bodies:any[]=[];
 const transport=(async (_url:string,init:any)=>{bodies.push(JSON.parse(init.body));
  return new Response(JSON.stringify({status:'completed',output:[{type:'reasoning'},{type:'function_call',call_id:'c9',name:'get_property_details',arguments:'{"code":"M-111"}'}]}),{status:200});}) as unknown as typeof fetch;
 const tools=[{type:'function',function:{name:'get_property_details',description:'d',parameters:{type:'object',properties:{code:{type:'string'}}}}}];
 const reply=await new GroqThenOpenAIModel([step],{transport}).complete([
  {role:'system',content:'s'},{role:'user',content:'u'},
  {role:'assistant',content:null,tool_calls:[{id:'c1',type:'function',function:{name:'get_property_details',arguments:'{}'}}]},
  {role:'tool',tool_call_id:'c1',content:'{"ok":1}'}],tools);
 expect(reply.tool_calls?.[0]).toMatchObject({id:'c9',function:{name:'get_property_details',arguments:'{"code":"M-111"}'}});
 const b=bodies[0];
 expect(b.reasoning).toEqual({effort:'medium'});
 expect(b.tools[0]).toMatchObject({type:'function',name:'get_property_details',strict:false});
 expect(b.input).toContainEqual({type:'function_call',call_id:'c1',name:'get_property_details',arguments:'{}'});
 expect(b.input).toContainEqual({type:'function_call_output',call_id:'c1',output:'{"ok":1}'});
});

it('drops a whole foreign-script word from a final reply',async()=>{
 const step:ChainStep={name:'openai',label:'OpenAI',url:'https://api.openai.com/v1/responses',model:'gpt-6-luna',key:'k'};
 const transport=(async ()=>new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'لقيت 3 شقق. карточاتهم اتبعتلك.'}]}]}),{status:200})) as unknown as typeof fetch;
 const reply=await new GroqThenOpenAIModel([step],{transport}).complete([{role:'user',content:'u'}],[]);
 expect(reply.content).toBe('لقيت 3 شقق. اتبعتلك.');
});
