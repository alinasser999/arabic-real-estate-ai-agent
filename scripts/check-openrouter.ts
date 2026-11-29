import 'dotenv/config';
const key=process.env.OPENROUTER_API_KEY;
const model=process.env.OPENROUTER_MODEL??'nvidia/nemotron-3.5-super-vl:free';
if(!key){console.error('OpenRouter key missing.');process.exit(1);}
try{
 const headers={Authorization:`Bearer ${key}`,'Content-Type':'application/json'};
 const auth=await fetch('https://openrouter.ai/api/v1/key',{headers,signal:AbortSignal.timeout(15000)});
 console.log(JSON.stringify({authenticationStatus:auth.status}));
 if(!auth.ok)process.exitCode=1;
 else{
  const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers,signal:AbortSignal.timeout(90000),body:JSON.stringify({model,max_tokens:500,messages:[{role:'user',content:'اختبار بيانات وهمية: ابحث عن شقق بيع أقل من 5000000 جنيه باستخدام الأداة المتاحة.'}],tools:[{type:'function',function:{name:'search_properties',description:'Search fictional properties',parameters:{type:'object',properties:{maxPrice:{type:'number'},transaction:{type:'string',enum:['sale','rent']}},required:['maxPrice'],additionalProperties:false}}}],tool_choice:{type:'function',function:{name:'search_properties'}}})});
  const data=await response.json() as any;
  const calls=data.choices?.[0]?.message?.tool_calls??[];
  console.log(JSON.stringify({model,status:response.status,toolCallingWorking:calls.some((c:any)=>c.function?.name==='search_properties'),errorCode:data.error?.code??null}));
  if(!response.ok||!calls.length)process.exitCode=1;
 }
}catch{console.error('OpenRouter connection check failed; credentials and provider error bodies are hidden.');process.exitCode=1;}
