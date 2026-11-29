import {z} from 'zod';
import {UserError,type Model,type ModelCallOptions,type ModelMessage,type ModelHealthSnapshot} from './types.js';
import {nullableOptionalSchema,omitOptionalNulls} from './tool-wire.js';

// Ordered chain: OpenAI GPT-6 Luna (paid, owner-approved) first, then the free providers as fallbacks.
// A limit, server error, timeout, or a forced tool that did not come back moves to the next step.
export interface ChainStep {name:'groq'|'nvidia'|'openai';label:string;url:string;model:string;key:string;effort?:'none'|'low'|'medium'|'high'}

// Chain order (owner's choice): approved OpenAI GPT-6 Luna first (fastest, most natural), then Groq, then NVIDIA NIM.
export function chainStepsFromConfig(c:{GROQ_API_KEY?:string;NVIDIA_NIM_API_KEY?:string;NVIDIA_CHAT_MODEL:string;PAID_FALLBACK_APPROVED:'true'|'false';OPENAI_CHAT_MODEL:string;OPENAI_API_KEY?:string;OPENAI_REASONING_EFFORT?:'none'|'low'|'medium'|'high'}):ChainStep[]{
  const steps:ChainStep[]=[
    {name:'openai',label:'OpenAI',url:'https://api.openai.com/v1/responses',model:c.OPENAI_CHAT_MODEL,effort:c.OPENAI_REASONING_EFFORT??'medium',key:c.PAID_FALLBACK_APPROVED==='true'?(c.OPENAI_API_KEY??''):''},
    {name:'groq',label:'Groq',url:'https://api.groq.com/openai/v1/chat/completions',model:'openai/gpt-oss-120b',key:c.GROQ_API_KEY??''},
    {name:'nvidia',label:'NVIDIA NIM',url:'https://integrate.api.nvidia.com/v1/chat/completions',model:c.NVIDIA_CHAT_MODEL,key:c.NVIDIA_NIM_API_KEY??''},
  ];
  return steps.filter(s=>s.key.trim()!=='');
}

const RETRYABLE=[402,408,429,500,502,503,504];
// Per-provider request timeout (ms). Groq normally answers in 1-3 s; waiting longer only delays the fallback.
const STEP_TIMEOUT:Record<ChainStep['name'],number>={groq:10000,openai:35000,nvidia:20000};
const unexpectedScript=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}]/u;
const replySchema=z.object({
  role:z.literal('assistant'),
  content:z.string().nullable().optional(),
  tool_calls:z.array(z.object({
    id:z.string().min(1),type:z.literal('function'),
    function:z.object({name:z.string().min(1),arguments:z.string()}),
  })).max(100).optional(),
});
// gpt-6-luna only reasons with function tools on /v1/responses, so that endpoint is bridged to the chat-completions shape used below.
const toResponsesInput=(ms:any[])=>ms.flatMap(m=>m.role==='tool'?[{type:'function_call_output',call_id:m.tool_call_id,output:m.content??''}]
  :m.tool_calls?.length?[...(m.content?[{role:'assistant',content:m.content}]:[]),...m.tool_calls.map((c:any)=>({type:'function_call',call_id:c.id,name:c.function.name,arguments:c.function.arguments}))]
  :[{role:m.role,content:m.content??''}]);
const fromResponses=(j:any)=>{
  const out:any[]=j?.output??[];
  const calls=out.filter(o=>o.type==='function_call').map(o=>({id:o.call_id,type:'function',function:{name:o.name,arguments:o.arguments}}));
  const text=out.filter(o=>o.type==='message').flatMap(o=>o.content??[]).filter((c:any)=>c.type==='output_text').map((c:any)=>c.text).join('');
  return {choices:[{finish_reason:j?.status==='completed'?(calls.length?'tool_calls':'stop'):j?.status,message:{role:'assistant',content:text||null,...(calls.length?{tool_calls:calls}:{})}}]};
};
const exhausted=()=>new UserError('مش قادر أرد دلوقتي؛ الموديلات مشغولة أو وصلت للحد. جرّب تاني بعد شوية.');

export class GroqThenOpenAIModel implements Model {
  public lastSelected?:{name:string;model:string};
  private cooldown:Record<ChainStep['name'],number>={groq:0,nvidia:0,openai:0};
  private lastStatus:Partial<Record<ChainStep['name'],number>>={};
  private transport:typeof fetch;
  private now:()=>number;
  constructor(private steps:ChainStep[],private options:{transport?:typeof fetch;now?:()=>number;onModelSelected?:(name:string,model:string)=>void}={}){
    this.transport=options.transport??fetch;this.now=options.now??Date.now;
  }
  private pause(name:ChainStep['name'],status:number,retryAfter:string|null=null){
    const seconds=retryAfter?Number(retryAfter):NaN;
    const delay=Number.isFinite(seconds)?Math.max(1000,Math.min(86400000,seconds*1000)):(status===429?60000:15000);
    this.cooldown[name]=Math.max(this.cooldown[name],this.now()+delay);
    this.lastStatus[name]=status;
  }
  health():ModelHealthSnapshot{
    const now=this.now();
    return {providers:this.steps.map(step=>{
      const remaining=Math.max(0,this.cooldown[step.name]-now);
      return {name:step.label,configured:!!step.key.trim(),state:remaining>0?'cooldown':'unknown',
        ...(this.lastStatus[step.name]!==undefined?{lastHttpStatus:this.lastStatus[step.name]}:{}),
        ...(remaining>0?{cooldownSeconds:Math.ceil(remaining/1000)}:{})};
    })};
  }
  async complete(messages:ModelMessage[],tools:unknown[],options:ModelCallOptions={}):Promise<ModelMessage>{
    const activeTools=options.requiredTool?tools.filter((tool:any)=>tool?.function?.name===options.requiredTool):tools;
    if(options.requiredTool&&!activeTools.length)throw new UserError('أداة الإضافة المطلوبة غير متاحة.');
    let configurationFailure=false;
    for(const [stepIndex,step] of this.steps.entries()){
      if(this.cooldown[step.name]>this.now())continue;
      const isGroq=step.name==='groq';
      const wireMessages=messages.map(m=>({role:m.role,content:m.content,...(m.tool_call_id?{tool_call_id:m.tool_call_id}:{}),...(m.tool_calls?{tool_calls:m.tool_calls.map(c=>({id:c.id,type:c.type,function:{...c.function}}))}:{})}));
      // Groq rejects some JSON-schema forms, so its tool schemas are normalized the same way as the free chain.
      const wireTools=isGroq?activeTools.map((t:any)=>({...t,function:{...t.function,parameters:nullableOptionalSchema(t.function.parameters)}})):activeTools;
      const forced=options.requiredTool?{type:'function',function:{name:options.requiredTool}}:'auto';
      const responsesApi=step.url.endsWith('/responses');
      const format=options.jsonSchema?{type:'json_schema',strict:true,...options.jsonSchema}:undefined;
      const body=responsesApi?{
        ...(format?{text:{format}}:{}),
        model:step.model,input:toResponsesInput(wireMessages),store:false,max_output_tokens:8000,reasoning:{effort:options.effort??(options.requiredTool||!activeTools.length?(step.effort==='none'?'none':'low'):step.effort??'medium')},
        ...(activeTools.length?{tools:activeTools.map((t:any)=>({type:'function',name:t.function.name,description:t.function.description,parameters:t.function.parameters,strict:false})),tool_choice:options.requiredTool?{type:'function',name:options.requiredTool}:'auto'}:{}),
      }:{
        ...(format?{response_format:{type:format.type,json_schema:{...options.jsonSchema,strict:true}}}:{}),
        model:step.model,messages:wireMessages,
        ...(activeTools.length?{tools:wireTools,tool_choice:forced}:{}),
        // Groq counts reserved output tokens against its per-minute limit, so its budget is kept small.
        ...(isGroq?{max_tokens:1500,temperature:options.requiredTool?0.1:0.7,reasoning_effort:'low'}:step.name==='nvidia'?{max_tokens:1500,temperature:options.requiredTool?0.1:0.7}:{max_completion_tokens:4096,...(activeTools.length?{reasoning_effort:'none'}:{})}),
        // gpt-6-luna on /v1/chat/completions rejects function tools unless reasoning_effort is 'none' (HTTP 400).
      };
      let res:Response;let clarificationOnly=false;
      // Fail fast: a hung provider must not stall the chat. Free providers get a short leash and a long cooldown.
      try{res=await this.transport(step.url,{method:'POST',headers:{Authorization:`Bearer ${step.key}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(STEP_TIMEOUT[step.name]),redirect:'error'});}
      catch{this.pause(step.name,0,'120');continue;}
      // Groq returns 400 tool_use_failed when a tool was forced and the model answered in text.
      // That is a model behaviour, not a configuration fault: retry once without forcing; a short
      // text reply is then accepted as a clarification instead of moving on to the paid step.
      if(!res.ok&&res.status===400&&options.requiredTool&&!options.requireToolCall){
        const error=await res.clone().json().catch(()=>null) as any;
        if(error?.error?.code==='tool_use_failed'){
          const retryMessages=[...wireMessages,{role:'system',content:'If the required tool cannot be called, reply briefly in Arabic with one clarifying question. Do not claim to have searched.'}];
          try{res=await this.transport(step.url,{method:'POST',headers:{Authorization:`Bearer ${step.key}`,'Content-Type':'application/json'},body:JSON.stringify({...body,messages:retryMessages,tool_choice:'auto'}),signal:AbortSignal.timeout(STEP_TIMEOUT[step.name]),redirect:'error'});}
          catch{this.pause(step.name,0,'120');continue;}
          clarificationOnly=true;
        }
      }
      if(!res.ok){
        if(RETRYABLE.includes(res.status)){this.pause(step.name,res.status,res.headers.get('retry-after'));continue;}
        if([400,401,403,404].includes(res.status))configurationFailure=true;
        this.pause(step.name,res.status);continue;
      }
      let json:any;try{json=await res.json();}catch{continue;}
      if(responsesApi)json=fromResponses(json);
      const choice=json?.choices?.[0];const parsed=replySchema.safeParse(choice?.message);
      if(!['stop','tool_calls'].includes(choice?.finish_reason)||!parsed.success||(!parsed.data.content?.trim()&&!parsed.data.tool_calls?.length))continue;
      if(options.requiredTool&&!clarificationOnly&&(parsed.data.tool_calls?.length!==1||parsed.data.tool_calls[0]?.function.name!==options.requiredTool))continue;
      if(step.name==='nvidia'&&!parsed.data.tool_calls?.length&&unexpectedScript.test(parsed.data.content??'')&&stepIndex<this.steps.length-1)continue;
      this.lastStatus[step.name]=undefined;
      this.lastSelected={name:step.name,model:step.model};
      this.options.onModelSelected?.(step.name,step.model);
      const m=parsed.data;
      if(isGroq&&m.tool_calls)for(const call of m.tool_calls){const definition=activeTools.find((t:any)=>t.function?.name===call.function.name) as any;call.function.arguments=JSON.stringify(omitOptionalNulls(JSON.parse(call.function.arguments),definition?.function?.parameters));}
      let content=m.content??null;
      // Any step can leak a foreign-script word («карточاتهم»): drop the whole mixed word, never leave half of it.
      if(!m.tool_calls?.length&&content&&unexpectedScript.test(content))content=content.replace(/\S*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}]\S*/gu,'').replace(/[ 	]{2,}/gu,' ').trim();
      if(!content?.trim()&&!m.tool_calls?.length)continue;
      return {role:'assistant',content,...(m.tool_calls?{tool_calls:m.tool_calls as ModelMessage['tool_calls']}:{})};
    }
    if(configurationFailure)throw new UserError('حصلت مشكلة تقنية في طلب الذكاء الاصطناعي والبدائل غير متاحة حاليًا؛ ده مش تأكيد إن الحصة خلصت.');
    throw exhausted();
  }
}
