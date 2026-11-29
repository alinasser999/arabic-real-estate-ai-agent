import type {Model,ModelCallOptions,ModelMessage,ToolCall} from './types.js';
import {UserError} from './types.js';
import {isKnowledgeQuery} from './knowledge.js';
import {extractBudgetFromText,projectName} from './sheet-text.js';
import {superlativeIntent} from './intent-routing.js';
import {groupMention} from './address-fields.js';
import {groundedSummary} from './grounding.js';
import {countArabic,propertyCard} from './property-presentation.js';

export class OpenRouterModel implements Model {
  constructor(private key:string,private model:string){}
  async complete(messages:ModelMessage[],tools:unknown[],options:ModelCallOptions={}):Promise<ModelMessage>{
    const activeTools=options.requiredTool?tools.filter((tool:any)=>tool?.function?.name===options.requiredTool):tools;
    const res=await fetch('https://openrouter.ai/api/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${this.key}`,'Content-Type':'application/json'},body:JSON.stringify({model:this.model,messages,tools:activeTools,tool_choice:options.requiredTool?{type:'function',function:{name:options.requiredTool}}:'auto',temperature:0.1,max_tokens:1600}),signal:AbortSignal.timeout(45000)});
    if(!res.ok)throw new UserError(res.status===429?'وصلنا لحد استخدام النموذج. حاول لاحقًا.':'خدمة الذكاء الاصطناعي غير متاحة حاليًا.');
    const body=await res.json() as any; const m=body.choices?.[0]?.message;
    if(!m||!['assistant'].includes(m.role))throw new Error('invalid-model-response');
    if(options.requiredTool&&(m.tool_calls?.length!==1||m.tool_calls[0]?.function?.name!==options.requiredTool))throw new UserError('لم ينتج النموذج أداة الإضافة المطلوبة؛ لم تُنفذ أي كتابة.');
    return {role:'assistant',content:typeof m.content==='string'?m.content:null,...(Array.isArray(m.tool_calls)?{tool_calls:m.tool_calls as ToolCall[]}: {})};
  }
}
// Offline demo only; natural-language understanding uses a configured remote provider.
export class DemoModel implements Model {
  async complete(messages:ModelMessage[],_tools:unknown[]=[],options:ModelCallOptions={}):Promise<ModelMessage>{
    const last=messages.at(-1)!;
    const sys=messages[0]?.content??'';
    const hintsMatch=/\nPARSED_HINTS:\n([^\n]+)/.exec(sys);
    const hints=hintsMatch?JSON.parse(hintsMatch[1]!) as {
      turnKind?:string;confidence?:number;clarify?:string;isQuestionAboutShown?:boolean;missingKeyCriteria?:boolean;
      ambiguousUnitRef?:boolean;recallNotFound?:boolean;shownUnits?:string[];suggestedCalls?:{name:string;args:Record<string,unknown>}[];
      intents?:{kind?:string;negated?:boolean}[];
      parsedBudget?:{minPrice?:number;maxPrice?:number;maxPriceExclusive?:boolean};
    }:undefined;
    const factMatch=/\nSHOWN_UNITS_FACT_SHEET:\n(\[[^\n]+\])/.exec(sys);
    const factSheet=factMatch?JSON.parse(factMatch[1]!) as {code:string;dateAdded?:string;pricePerSqm?:number|string;phaseAvgPricePerSqm?:number|string}[] :undefined;
    const lastTool=[...messages].reverse().find(m=>m.role==='tool');
    if(last.role==='tool'||(last.role==='system'&&lastTool)){
      const trailingTools:Record<string,any>[]=[];
      for(let idx=messages.length-1;idx>=0;idx--){
        const m=messages[idx]!;
        if(m.role==='tool'&&m.content){try{trailingTools.unshift(JSON.parse(m.content));}catch{}}
        else if(m.role!=='system')break;
      }
      const details=trailingTools.find(p=>p&&typeof p.code==='string'&&typeof p.project==='string');
      if(details)return {role:'assistant',content:propertyCard(details)};
      const raw=last.role==='tool'?last.content:lastTool?.content;
      if(raw){
        try{
          const parsed=JSON.parse(raw) as Record<string,any>;
          const scope=typeof parsed.statusScope==='string'?` (${parsed.statusScope})`:'';
          if(parsed.base&&Array.isArray(parsed.groups)&&parsed.groups[0]?.prices){
            const prices=parsed.groups[0].prices as Record<string,any>[];
            const lines=prices.map(b=>{
              const opKey=['avg_price','sum_price','min_price','max_price'].find(k=>typeof b[k]==='number'||b[k]===null);
              const val=opKey&&typeof b[opKey]==='number'?`${Number(b[opKey]).toLocaleString('en-US')} ${b.priceUnit??'جنيه'}`:'السعر مش موجود في الشيت';
              return `${b.transaction==='rent'?'إيجار':'بيع'}: ${val}`;
            });
            return {role:'assistant',content:`${parsed.base.sale} بيع + ${parsed.base.rent} إيجار من ${parsed.base.total} وحدة${scope}.\n${lines.join('، ')}`};
          }
          if(parsed.groupBy&&Array.isArray(parsed.groups)&&parsed.groups.length&&parsed.groups[0]?.key!==undefined){
            const list=parsed.groups.filter((g:any)=>g.key!=='مش موجود في الشيت').map((g:any)=>`${g.key} (${g.count})`).join('، ');
            return {role:'assistant',content:list?`${list}${scope}`:'مفيش نتائج مسجلة بالشروط دي.'};
          }
          if(typeof parsed.total==='number'&&!parsed.codes){
            const userText=messages.findLast(m=>m.role==='user')?.content??'';
            const grp=groupMention(userText);
            if(grp)return {role:'assistant',content:`فيه ${countArabic(parsed.total,'unit')} في مجموعة ${grp}${scope}.`};
            return {role:'assistant',content:groundedSummary([parsed],0)};
          }
        }catch{}
      }
      return {role:'assistant',content:raw??'تم.'};
    }
    if(hints?.clarify&&(hints.turnKind==='unclear'||(hints.confidence!==undefined&&hints.confidence<0.6))&&!hints.isQuestionAboutShown){
      return {role:'assistant',content:hints.clarify};
    }
    if(!options.requiredTool&&hints?.intents?.length&&hints.intents.every(it=>it.negated)){
      return {role:'assistant',content:'تمام، مش هنفذ أي إجراء.'};
    }
    if(hints?.ambiguousUnitRef){
      return {role:'assistant',content:'تقصد أنهي وحدة بالظبط؟ ابعتلي كودها.'};
    }
    if(hints?.recallNotFound){
      return {role:'assistant',content:'ملقيتش بحث قديم مسجل لحسابك بالمواصفات دي.'};
    }
    if(options.requiredTool){
      const hinted=hints?.suggestedCalls?.filter(c=>c.name===options.requiredTool);
      if(hinted?.length)return {role:'assistant',content:null,tool_calls:hinted.map((c,idx)=>({id:`demo-required-tool-${idx}`,type:'function',function:{name:c.name,arguments:JSON.stringify(c.args)}}))};
      const text=last.content??'';const args:Record<string,unknown>={};
      const code=text.match(/\b([A-Z]{1,5}-\d+)\b/i)?.[1]?.toUpperCase();
      if(code&&['get_property_details','get_property_images','propose_property_update','archive_property','propose_permanent_delete','generate_listing_post','payment_plan'].includes(options.requiredTool))args.code=code;
      if(['compare_properties','compare_units'].includes(options.requiredTool))args.codes=[...text.matchAll(/\b([A-Z]{1,5}-\d+)\b/gi)].map(match=>match[1]!.toUpperCase()).slice(0,5);
      return {role:'assistant',content:null,tool_calls:[{id:'demo-required-tool',type:'function',function:{name:options.requiredTool,arguments:JSON.stringify(args)}}]};
    }
    if(hints?.suggestedCalls?.length){
      return {role:'assistant',content:null,tool_calls:hints.suggestedCalls.map((c,idx)=>({id:`demo-hint-${idx}`,type:'function',function:{name:c.name,arguments:JSON.stringify(c.args)}}))};
    }
    if(hints?.isQuestionAboutShown&&factSheet?.length){
      const u=factSheet[0]!;
      const dt=u.dateAdded&&u.dateAdded!=='مش مسجل'?` (${u.dateAdded})`:'';
      return {role:'assistant',content:`أيوه، ${u.code} هي آخر وحدة اتضافت${dt}.`};
    }
    if(sys.includes('ADVISOR_DISCUSSION_MODE')&&factSheet?.length){
      const u=factSheet[0]!;
      return {role:'assistant',content:`أحسن واحدة فيهم ${u.code}: سعر المتر ${u.pricePerSqm??'مش مسجل'} جنيه. تحب نركز على أنهي مواصفات للعميل؟`};
    }
    if(hints?.missingKeyCriteria){
      return {role:'assistant',content:'تحب أدورلك في أنهي مشروع أو ميزانية؟ (مثلاً: مدينتي، الرحاب، أو ساوث ميد)'};
    }
    const text=last.content??'';
    if(/(?:رأيك|رايك|تنصح|ترشح|أحسن|احسن|الأفضل|الافضل|الفرق|نصيحة|نصيحه|ليه|إزاي|ازاي|شكرا|شكرًا|ازيك|إزيك|صباح|مساء|أهلا|اهلا|هلا|مرحبا|السلام\s+عليكم|hello|hi|hey)/iu.test(text)&&!/(?:ابعت|هات|وريني|دور|شقة\s+في|فيلا\s+في)/iu.test(text)){
      return {role:'assistant',content:'أهلاً بيك! أكيد، قولّي تفاصيل العميل أو اللي بتسأل عنه وأنا أساعدك.'};
    }
    let name='search_properties';let args:Record<string,unknown>={};
    const codes=[...new Set([...text.matchAll(/\b([A-Z]{1,5}-\d+)\b/gi)].map(m=>m[1]!.toUpperCase()))];
    const c=codes[0];
    if(codes.length>=2&&/قارن|مقارنة|compare/i.test(text)){name='compare_units';args={codes:codes.slice(0,4)};}
    else if(c){
      const imagesNegated=/(?:من\s+غير|بدون|مش\s+عايز[^.\n]{0,20}تبعت)\s*(?:ال)?صور/iu.test(text);
      if(/بوست|منشور|إعلان|اعلان|\bpost\b/i.test(text))name='generate_listing_post';
      else if(/صور|photo/i.test(text)&&!imagesNegated)name='get_property_images';
      else name='get_property_details';
      args={code:c};
    }
    if(/تقرير|report/i.test(text)){name='generate_inventory_report';args={kind:/تغير|تغيير|سعر/.test(text)?'changes':'inventory'};}
    if(/تصدير|export/i.test(text)){name='request_authorized_export';args={};}
    const sup=name==='search_properties'?superlativeIntent(text):undefined;
    if(sup){args.sort=sup.sort;args.limit=sup.limit;}
    const proj=text.match(/(?:مدينتي|madinaty|نور|noor|nour|الرحاب|rehab|سيليا|celia|ساوث\s*ميد|southmeed|التجمع|tagamo)/iu)?.[0];
    if(proj&&name==='search_properties'){const p=projectName(proj);if(p)args.project=p;}
    const isGroupDownPayment=Boolean(groupMention(text)&&/مقدم/u.test(text));
    const budget=name==='search_properties'&&!isGroupDownPayment?extractBudgetFromText(text):undefined;
    if(budget){
      if(budget.minPrice!==undefined)args.minPrice=budget.minPrice;
      if(budget.maxPrice!==undefined)args.maxPrice=budget.maxPrice;
      if(budget.maxPriceExclusive)args.maxPriceExclusive=true;
    }
    if(/ايجار|إيجار|rent/i.test(text)&&name==='search_properties')args.transaction='rent';
    if(/بيع|sale/i.test(text)&&name==='search_properties')args.transaction='sale';
    const area=text.match(/(?:[أا]ك[بتث]ر\s+من|فوق)\s*(?:ال[ـ\s]*)?(\d+)/);if(area&&name==='search_properties')args.minArea=Number(area[1]);
    if(isKnowledgeQuery(text)){name='search_knowledge';args={query:text};}
    return {role:'assistant',content:null,tool_calls:[{id:'demo-call',type:'function',function:{name,arguments:JSON.stringify(args)}}]};
  }
}
