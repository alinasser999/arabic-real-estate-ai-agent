import 'dotenv/config';
import {OpenRouterModel} from '../src/model.js';
import {toolDefinitions} from '../src/tools.js';
const key=process.env.OPENROUTER_API_KEY;if(!key)throw new Error('missing-key');
const available=await fetch('https://openrouter.ai/api/v1/models').then(r=>r.json()) as any;
const candidates=process.argv.length>2?process.argv.slice(2):[process.env.OPENROUTER_MODEL??'nvidia/nemotron-3.5-super-vl:free','nvidia/nemotron-3-ultra-550b-a55b:free'];
for(const id of candidates){
 if(!available.data?.some((m:any)=>m.id===id)){console.log(JSON.stringify({model:id,available:false}));continue;}
 try{
  const model=new OpenRouterModel(key,id);const system={role:'system' as const,content:'أنت مساعد Acme Realty الداخلي للعقارات. اتكلم مصري طبيعي ومختصر، من غير خلط كلمات إنجليزي في الكلام العربي أو عرض JSON. اقرأ القيود بدقة واستخدم الأدوات للمخزون. الميزانية سقف سعر ما لم يذكر بالضبط. search_properties بتبعت كارت كامل لكل وحدة بالفعل؛ لا تطلب تفاصيل كل نتيجة ولا تكرر الكروت. اسأل سؤال متابعة واحد طبيعي.'};
  const greeting=await model.complete([system,{role:'user',content:'ازيك، ممكن تساعدني في شغل العقارات؟'}],toolDefinitions);
  const search=await model.complete([system,{role:'user',content:'عايز شقق للبيع بحد أقصى خمسة مليون ومساحة أكبر من مية وخمسين متر'}],toolDefinitions);
  const summary=await model.complete([system,{role:'user',content:'فيه عميل عايز شقة بخمسة مليون، عندك شقق مطابقة؟'},{role:'assistant',content:null,tool_calls:[{id:'search',type:'function',function:{name:'search_properties',arguments:'{"maxPrice":5000000,"transaction":"sale"}'}}]},{role:'tool',tool_call_id:'search',content:JSON.stringify({count:15,codes:['M-19','M-18','M-17','M-15','M-14','M-13','M-11','M-10','M-09','M-07','M-06','M-05','M-03','M-02','M-01'],cardsAlreadySent:true,sentSeparately:true,appliedFilters:{maxPrice:5000000,transaction:'sale'}})}],toolDefinitions);
  console.log(JSON.stringify({model:id,greeting:greeting.content,searchCalls:search.tool_calls?.map(t=>({name:t.function.name,args:t.function.arguments})),summary:summary.content,redundantCalls:summary.tool_calls?.length??0}));
 }catch{console.log(JSON.stringify({model:id,check:'failed-or-rate-limited'}));}
}
