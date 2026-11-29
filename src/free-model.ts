import {z} from 'zod';
import {UserError,type Model,type ModelCallOptions,type ModelMessage,type ModelHealthSnapshot} from './types.js';
import {nullableOptionalSchema,omitOptionalNulls} from './tool-wire.js';

// Fixed allowlist: NIM and OpenRouter use pinned free endpoints/models only.
// Provider quotas can still apply; fallback must never select a paid model.
export const FREE_MODELS={
 nvidia:{url:'https://integrate.api.nvidia.com/v1/chat/completions',model:'nvidia/nemotron-3.5-super-vl-120b-a12b'},
 groq:{url:'https://api.groq.com/openai/v1/chat/completions',model:'openai/gpt-oss-120b'},
 openrouter:{url:'https://openrouter.ai/api/v1/chat/completions',model:'nvidia/nemotron-3-ultra-550b-a55b:free'}
} as const;
// OpenRouter accepts at most three model IDs per fallback request. Pin only
// zero-priced variants, then let its free router choose a compatible endpoint.
export const OPENROUTER_FREE_MODELS=[
 'nvidia/nemotron-3-ultra-550b-a55b:free',
 'nvidia/nemotron-3.5-super-vl:free',
 'baidu/ernie-5.5-flash-preview:free'
] as const;
type Provider=keyof typeof FREE_MODELS;
const toolCallSchema=z.object({
 id:z.string().min(1),
 type:z.literal('function'),
 function:z.object({
  name:z.string().min(1),
  arguments:z.string().refine(value=>{try{const a=JSON.parse(value);return !!a&&typeof a==='object'&&!Array.isArray(a);}catch{return false;}})
 })
});
const replySchema=z.object({
 role:z.literal('assistant'),
 content:z.string().nullable().optional(),
 reasoning_content:z.string().nullable().optional(),
 tool_calls:z.array(toolCallSchema).max(100).optional()
});
const exhausted=()=>new UserError('مش قادر أرد دلوقتي؛ كل الموديلات المجانية مشغولة أو وصلت للحد. جرّب تاني بعد شوية.');

export class FreeFallbackModel implements Model {
 private transport:typeof fetch;
 private now:()=>number;
 private cooldown:Record<Provider,number>={nvidia:0,groq:0,openrouter:0};
 private lastFailure:Record<Provider,{status:number;at:number}|undefined>={nvidia:undefined,groq:undefined,openrouter:undefined};
 private lastSuccess:Record<Provider,number|undefined>={nvidia:undefined,groq:undefined,openrouter:undefined};
 // Same array lives for one Engine tool loop only; never shared across employees.
 private selected=new WeakMap<ModelMessage[],Provider>();
 constructor(private nvidiaKey:string,private groqKey:string,private options:{openrouterKey?:string;transport?:typeof fetch;now?:()=>number;onUnavailable?:(provider:Provider,status:number)=>void;onModelSelected?:(provider:Provider,model:string)=>void}={}){
  this.transport=options.transport??fetch;this.now=options.now??Date.now;
 }
 private pause(provider:Provider,status:number,retryAfter:string|null=null){
  const seconds=retryAfter?.trim()?Number(retryAfter):NaN;
  const requested=Number.isFinite(seconds)?seconds*1000:retryAfter?Date.parse(retryAfter)-this.now():NaN;
  const delay=Number.isFinite(requested)?Math.max(1000,Math.min(86400000,requested)):(status===429?60000:15000);
  this.cooldown[provider]=Math.max(this.cooldown[provider],this.now()+delay);
  this.lastFailure[provider]={status,at:this.now()};
  this.options.onUnavailable?.(provider,status);
 }
 health():ModelHealthSnapshot{
  const now=this.now();const labels:Record<Provider,string>={nvidia:'NVIDIA NIM',groq:'Groq',openrouter:'OpenRouter'};
  const providers=(Object.keys(FREE_MODELS) as Provider[]).map(provider=>{
   const remaining=Math.max(0,this.cooldown[provider]-now);const failure=this.lastFailure[provider];
   const state:ModelHealthSnapshot['providers'][number]['state']=remaining>0?'cooldown':this.lastSuccess[provider]!==undefined?'healthy':'unknown';
   return {name:labels[provider],configured:provider==='nvidia'?!!this.nvidiaKey.trim():provider==='groq'?!!this.groqKey.trim():!!this.options.openrouterKey?.trim(),state,
    ...(failure?{lastHttpStatus:failure.status}:{}),...(remaining>0?{cooldownSeconds:Math.ceil(remaining/1000)}:{})};
  });
  return {providers};
 }
 async complete(messages:ModelMessage[],tools:unknown[],options:ModelCallOptions={}):Promise<ModelMessage>{
  const activeTools=options.requiredTool?tools.filter((tool:any)=>tool?.function?.name===options.requiredTool):tools;
  if(options.requiredTool&&!activeTools.length)throw new UserError('أداة الإضافة المطلوبة غير متاحة.');
  // Keep tool-loop continuation on its selected provider first. NVIDIA's
  // reasoning_content is preserved only for NIM; other providers get standard messages.
  const selected=this.selected.get(messages);
  const order:Provider[]=selected==='openrouter'?['openrouter']:selected==='groq'?['groq','openrouter']:['nvidia','groq','openrouter'];
  let configurationFailure=false;
  for(const provider of order){
   if(this.cooldown[provider]>this.now()||(provider==='openrouter'&&!this.options.openrouterKey))continue;
   const wireMessages=messages.map(m=>({role:m.role,content:m.content,...(m.tool_call_id?{tool_call_id:m.tool_call_id}:{}),...(provider==='nvidia'&&m.reasoning_content?{reasoning_content:m.reasoning_content}:{}),...(m.tool_calls?{tool_calls:m.tool_calls.map(c=>({id:c.id,type:c.type,function:{...c.function}}))}:{})}));
   const wireTools=provider==='groq'?activeTools.map((t:any)=>({...t,function:{...t.function,parameters:nullableOptionalSchema(t.function.parameters)}})):activeTools;
   let res:Response;let searchClarificationRetry=false;
   try{
    const apiKey=provider==='nvidia'?this.nvidiaKey:provider==='groq'?this.groqKey:this.options.openrouterKey;
    const requestBody={model:FREE_MODELS[provider].model,...(provider==='openrouter'?{models:OPENROUTER_FREE_MODELS,route:'fallback'}:{}),messages:wireMessages,...(activeTools.length?{tools:wireTools,tool_choice:options.requiredTool?{type:'function',function:{name:options.requiredTool}}:'auto'}:{}),max_tokens:4096,...(provider==='nvidia'?{stream:false,temperature:options.requiredTool?0.2:0.7,reasoning_effort:'low'}:provider==='groq'?{temperature:options.requiredTool?0.1:0.7,reasoning_effort:'medium'}:{}),...(provider==='openrouter'?{temperature:options.requiredTool?0.1:0.7,reasoning_effort:'medium',provider:{max_price:{prompt:0,completion:0},require_parameters:true,allow_fallbacks:true}}:{})};
    res=await this.transport(FREE_MODELS[provider].url,{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},body:JSON.stringify(requestBody),signal:AbortSignal.timeout(45000),redirect:'error'});
    // A forced search can be impossible when the employee asks for a filter
    // absent from the schema. A rejected completion executed no backend tools.
    // Retry once with only that read tool available and allow clarification.
    if(provider==='groq'&&res.status===400&&options.requiredTool==='search_properties'){
     const errorBody=await res.clone().json().catch(()=>null) as any;
     if(errorBody?.error?.code==='tool_use_failed'){
      searchClarificationRetry=true;
      const clarificationInstruction={role:'system',content:'Use only supported search fields. If a requested criterion has no matching tool parameter, explain that limitation and ask ONE short question about project or budget. Do not give a numbered questionnaire or require area and rooms. Never claim to have searched or matched an unsupported criterion.'};
      res=await this.transport(FREE_MODELS.groq.url,{method:'POST',headers:{Authorization:`Bearer ${this.groqKey}`,'Content-Type':'application/json'},body:JSON.stringify({model:FREE_MODELS.groq.model,messages:[...wireMessages,clarificationInstruction],tools:wireTools,tool_choice:'auto',temperature:0.1,max_tokens:4096,reasoning_effort:'medium'}),signal:AbortSignal.timeout(45000),redirect:'error'});
     }
    }
   }catch{this.pause(provider,0);continue;}
   if(!res.ok){
    if([402,408,429,500,502,503,504].includes(res.status)){this.pause(provider,res.status,res.headers.get('retry-after'));continue;}
    // Never log provider bodies, URLs with keys, or employee input.
    if([400,401,403,404].includes(res.status))configurationFailure=true;
    this.pause(provider,res.status);continue;
   }
   let body:any;try{body=await res.json();}catch{throw new UserError('وصل رد غير صالح من النموذج؛ لم تُنفذ أدوات من هذا الرد.');}
   const choice=body?.choices?.[0];const parsed=replySchema.safeParse(choice?.message);
   if(!['stop','tool_calls'].includes(choice?.finish_reason)||!parsed.success||(!parsed.data.content?.trim()&&!parsed.data.tool_calls?.length)||new Set(parsed.data.tool_calls?.map(c=>c.id)).size!==(parsed.data.tool_calls?.length??0))throw new UserError('وصل رد غير مكتمل من النموذج؛ لم تُنفذ أدوات من هذا الرد.');
   const clarificationOnly=searchClarificationRetry&&!parsed.data.tool_calls?.length&&!!parsed.data.content?.trim();
   if(options.requiredTool&&!clarificationOnly&&(parsed.data.tool_calls?.length!==1||parsed.data.tool_calls[0]?.function.name!==options.requiredTool)){continue;}
   this.selected.set(messages,provider);
   this.lastFailure[provider]=undefined;this.lastSuccess[provider]=this.now();
   const resolvedModel=typeof body.model==='string'&&/^[a-zA-Z0-9._:/-]{1,200}$/.test(body.model)?body.model:FREE_MODELS[provider].model;
   this.options.onModelSelected?.(provider,resolvedModel);
   const m=parsed.data;
   if(provider==='groq'&&m.tool_calls)for(const call of m.tool_calls){const definition=activeTools.find((t:any)=>t.function?.name===call.function.name) as any;call.function.arguments=JSON.stringify(omitOptionalNulls(JSON.parse(call.function.arguments),definition?.function?.parameters));}
   return {...m,content:m.content??null};
  }
  if(configurationFailure)throw new UserError('حصلت مشكلة تقنية في طلب الذكاء الاصطناعي والبدائل غير متاحة حاليًا؛ ده مش تأكيد إن الحصة خلصت. جرّب طلبًا أوضح أو بلّغ الإدارة.');
  throw exhausted();
 }
}
