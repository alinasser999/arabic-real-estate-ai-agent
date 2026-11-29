// Benchmark: picks the NVIDIA NIM model for the fast step. Sends sheet questions with the real tool
// definitions and reports, per model, whether it called a sensible inventory tool, the latency, and
// a short sample of its reply. Reads the key from .env; never prints it.
import '../src/config.js';
import {toolDefinitions} from '../src/tools.js';

const key=process.env.NVIDIA_NIM_API_KEY??'';
if(!key){console.error('NVIDIA_NIM_API_KEY is not set');process.exit(1);}
// Pass model IDs as arguments to test a subset; defaults to the full candidate list.
const models=process.argv.length>2?process.argv.slice(2):[
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3.5-bolt-e4b',
  'minimaxai/minimax-m3.1-flash',
  'z-ai/glm-5.3-flash',
  'openai/gpt-oss-20b',
  'google/gemma-4-31b-it',
];
const questions=['كم وحدة متاحة في مدينتي؟','كام فيلا مستقلة عندنا في نور سيتي؟','متوسط سعر الوحدات في Celia كام؟'];
const system='You are a real-estate assistant for a broker team in Egypt. Use the inventory tools for any inventory fact; never guess numbers. Reply in Egyptian Arabic, briefly.';

for(const model of models){
  for(const question of questions){
    const started=Date.now();
    try{
      const res=await fetch('https://integrate.api.nvidia.com/v1/chat/completions',{method:'POST',
        headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},
        body:JSON.stringify({model,messages:[{role:'system',content:system},{role:'user',content:question}],tools:toolDefinitions,tool_choice:'auto',max_tokens:600,temperature:0.1}),
        signal:AbortSignal.timeout(60000)});
      const ms=Date.now()-started;
      const text=await res.text();
      if(!res.ok){console.info(`${model} | ${ms}ms | HTTP ${res.status} | ${text.slice(0,160)}`);continue;}
      const json=JSON.parse(text) as any;
      const message=json.choices?.[0]?.message??{};
      const calls=(message.tool_calls??[]).map((c:any)=>`${c.function?.name}${c.function?.arguments?` ${String(c.function.arguments).slice(0,120)}`:''}`);
      console.info(`${model} | ${ms}ms | "${question}" | tools: ${calls.length?calls.join(' ; '):'none'} | text: ${String(message.content??'').replace(/\s+/g,' ').slice(0,120)}`);
    }catch(error){console.info(`${model} | ${Date.now()-started}ms | ERROR ${error instanceof Error?error.message:String(error)}`);}
  }
}
