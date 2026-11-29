import 'dotenv/config';
import {createDemo} from '../src/testing.js';
import {OpenRouterModel} from '../src/model.js';
const s=await createDemo();
try{
 if(!process.env.OPENROUTER_API_KEY)throw new Error('missing-key');
 const model=new OpenRouterModel(process.env.OPENROUTER_API_KEY,process.env.OPENROUTER_MODEL??'nvidia/nemotron-3.5-super-vl:free');
 const calls:unknown[]=[];
 s.engine.model={complete:async(messages,tools)=>{const r=await model.complete(messages,tools);calls.push({toolCalls:r.tool_calls?.map(c=>({name:c.function.name,args:c.function.arguments})),hasText:!!r.content});return r;}};
 await s.say('100','فيه عميل عايز شقه بخمسه مليون عندك شقق مطابقه؟');
 console.log(JSON.stringify({model:process.env.OPENROUTER_MODEL,calls,messages:s.messages.map(m=>({text:m.text.slice(0,350),hasButtons:!!m.buttons}))},null,2));
}catch{console.error('Synthetic reproduction failed; no credentials printed.');process.exitCode=1;}finally{await s.close();}
