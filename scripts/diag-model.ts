// Diagnostic: sends one bot-style request (real tool definitions) through the Groq-then-OpenAI chain
// and prints each provider's HTTP status with a short error snippet. Never prints keys.
import {loadConfig} from '../src/config.js';
import {toolDefinitions} from '../src/tools.js';
import {GroqThenOpenAIModel,type ChainStep} from '../src/groq-openai-model.js';

const c=loadConfig();
const steps:ChainStep[]=[
  {name:'groq',label:'Groq',url:'https://api.groq.com/openai/v1/chat/completions',model:'openai/gpt-oss-120b',key:c.GROQ_API_KEY!},
  ...(c.PAID_FALLBACK_APPROVED==='true'?[{name:'openai' as const,label:'OpenAI',url:'https://api.openai.com/v1/chat/completions',model:c.OPENAI_CHAT_MODEL,key:c.OPENAI_API_KEY!}]:[]),
];
const transport=(async (url:string,init:RequestInit)=>{
  const res=await fetch(url,init);
  const body=res.ok?'':(await res.clone().text()).slice(0,300);
  console.info(`${new URL(url).host} -> HTTP ${res.status} ${body}`);
  return res;
}) as unknown as typeof fetch;
const model=new GroqThenOpenAIModel(steps,{transport,onModelSelected:(name,selected)=>console.info(`selected ${name} ${selected}`)});
try{
  const reply=await model.complete([{role:'system',content:'You are a real-estate assistant. Use tools for inventory.'},{role:'user',content:'كم وحدة متاحة في مدينتي؟'}],toolDefinitions);
  console.info(`OK: ${JSON.stringify(reply).slice(0,300)}`);
}catch(error){console.info(`ERR: ${error instanceof Error?error.message:String(error)}`);}
