import {it,expect} from 'vitest';
import {GroqThenOpenAIModel,type ChainStep} from '../src/groq-openai-model.js';

const groq:ChainStep={name:'groq',label:'Groq',url:'https://api.groq.com/x',model:'g',key:'k'};
const openai:ChainStep={name:'openai',label:'OpenAI',url:'https://api.openai.com/x',model:'o',key:'k'};
const ok=()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{role:'assistant',content:'تمام'}}]}),{status:200});

// A hung/failed Groq call falls through to OpenAI and Groq is skipped for the cooldown instead of being retried every turn.
it('skips a hung provider for two minutes after a transport failure',async()=>{
  let now=1000;const hosts:string[]=[];
  const transport=(async(url:string)=>{const host=new URL(url).host;hosts.push(host);if(host.includes('groq'))throw new Error('timeout');return ok();}) as unknown as typeof fetch;
  const model=new GroqThenOpenAIModel([groq,openai],{transport,now:()=>now});
  expect((await model.complete([{role:'user',content:'هاي'}],[])).content).toBe('تمام');
  now+=60000;await model.complete([{role:'user',content:'هاي'}],[]);
  expect(hosts).toEqual(['api.groq.com','api.openai.com','api.openai.com']);
  now+=61000;await model.complete([{role:'user',content:'هاي'}],[]);
  expect(hosts.at(-2)).toBe('api.groq.com');
});
