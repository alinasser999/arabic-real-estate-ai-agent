import {latinDigits,nk,parseNum} from './sheet-text.js';
import {countArabic} from './property-presentation.js';

const dateOrCode=/\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z?)?|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|[A-Z][A-Z\d]{0,7}[-_]\d+[A-Z\d]*|(?!EGP\d|USD\d)[A-Z]{1,5}\d+[A-Z\d]*)\b/gi;
const namedDate=/(?:(?<!\d)\d{1,2}\s+|(?<!\p{L}))(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر|January|February|March|April|May|June|July|August|September|October|November|December)(?!\p{L})(?:\s+\d{1,4}(?!\d))?/giu;
const numeric=/(?<!\d)-?(?:\d{1,3}(?:\.\d{3}){2,}(?![\d.])|\d+(?:[,٬، \u00a0\u202f]\d{3}(?!\d))*(?:[.٫]\d+)?|[.٫]\d+)(?:\s*(?:مليار|ملايين|مليون|[أاآ]لاف|[أإا]لف|billion|million|thousand)(?!\p{L})(?:\s*و\s*\d+(?:[.٫]\d+)?\s*[أإا]لف(?!\p{L}))?)?/giu;
const countWords=/^\s*(?:وحد[ةه]|وحدات|صفوف|صف|نتائج|نتيجة|عقارات|عقار|شقق|شق[ةه]|غرف[ةه]?|حمامات?|rooms?|units?|results?)(?!\p{L})/iu;
const spokenCounts:Record<string,number>={واحد:1,واحده:1,اتنين:2,اثنين:2,تلاته:3,ثلاثه:3,اربعه:4,خمسه:5,سته:6,سبعه:7,تمانيه:8,ثمانيه:8,تسعه:9,عشره:10};
const spokenPattern=new RegExp(`(?<!\\p{L})(?:${Object.keys(spokenCounts).join('|')}|مليون(?:ين|ان)?|الف)(?!\\p{L})(?: (?:مليون|الف))?`,'gu');

export function numericValue(raw:string):number|undefined{
  const parts=raw.split(/\s*و\s*(?=\d)/u);
  const values=parts.map(part=>parseNum(part.replace(/\b\d{1,3}(?:\.\d{3}){2,}\b/g,amount=>amount.replace(/\./g,''))
    .replace(/[\u00a0\u202f]/g,' ').replace(/،/g,',').replace(/آلاف/g,'الاف').replace(/^-/,'').trim().replace(/^[.٫]/,'0.')));
  if(values.some(value=>value===undefined))return;
  const value=values.reduce<number>((total,n)=>total+n!,0)*(raw.startsWith('-')?-1:1);
  return Number.isFinite(value)?Number(value.toPrecision(15)):undefined;
}

export function replaceNumericText(text:string,replace:(raw:string,index:number,source:string)=>string){
  return latinDigits(text).replace(numeric,replace);
}

function mentions(text:string){
  const gap=(match:string)=>' '.repeat(match.length);
  const clean=latinDigits(text).replace(dateOrCode,gap).replace(namedDate,gap);
  const mention=(value:number,scale:number,prefix:string,suffix:string)=>({value,
      approx:/حوالي\s*$/u.test(prefix)&&(countWords.test(suffix)||/(?:عدد\s+(?:الوحدات|النتائج|الصفوف)|لقيت|وجدت)\s*[:=]?\s*حوالي\s*$/u.test(prefix)),
      average:/(?:متوسط|average|\bavg\b)[^\d\n،؛]{0,40}$/iu.test(prefix)||/^\s+(?:في المتوسط|on average)(?!\p{L})/iu.test(suffix),
      scale});
  const digits=[...clean.matchAll(numeric)].flatMap(match=>{
    const value=numericValue(match[0]);
    if(value===undefined)return [];
    const scale=/مليون|ملايين|million/iu.test(match[0])?1e6:/ألف|الف|آلاف|thousand/iu.test(match[0])?1000:1;
    return [mention(value,scale,clean.slice(0,match.index),clean.slice(match.index+match[0].length))];
  });
  const words=nk(clean.replace(numeric,gap));
  for(const match of words.matchAll(spokenPattern)){
    const [word,unit]=match[0].split(' ');
    const suffix=words.slice(match.index+match[0].length);
    const scale=word?.startsWith('مليون')||unit==='مليون'?1e6:word==='الف'||unit==='الف'?1000:1;
    if(scale===1&&!countWords.test(suffix))continue;
    const value=(spokenCounts[word!]??(/^مليون(?:ين|ان)$/.test(word!)?2:1))*scale;
    digits.push(mention(value,scale,words.slice(0,match.index),suffix));
  }
  return digits;
}

export function groundingFacts(results:unknown[],userText:string){
  const exact=new Set(mentions(userText).map(n=>n.value));
  const averages=new Set<number>(),counts=new Set<number>();
  function collect(value:unknown,key=''){
    if(/date|lastupdate|reservedon|code|url|^id$|_id$/i.test(key)||key.endsWith('Id'))return;
    if(typeof value==='number'&&Number.isFinite(value)){
      exact.add(value);
      if(/avg|average/i.test(key))averages.add(value);
      if(/^(?:count|total|returned|sentCount|priceCount|areaCount|available)$|^count_|_count$/i.test(key)&&Number.isInteger(value))counts.add(value);
    }else if(typeof value==='string'){
      for(const number of mentions(value))exact.add(number.value);
    }else if(Array.isArray(value)){
      for(const item of value)collect(item,key);
    }else if(value&&typeof value==='object'){
      for(const [name,item] of Object.entries(value))collect(item,name);
    }
  }
  for(const result of results)collect(result);
  return {exact,averages,counts};
}

export function unsupportedNumbers(reply:string,facts:ReturnType<typeof groundingFacts>){
  return mentions(reply).filter(({value,approx,average,scale})=>!facts.exact.has(value)
    &&!(approx&&Number.isInteger(value)&&[...facts.counts].some(count=>Math.abs(count-value)===1))
    &&!(average&&[...facts.averages].some(avg=>{
      const displayScale=scale===1&&Math.abs(value)>=1e6?1e6:scale;
      return Math.round(avg/displayScale*100)*displayScale/100===value;
    }))).length;
}

const labels:Record<string,string>={count:'العدد',total:'إجمالي النتائج',available:'المتاح',returned:'نتائج معروضة',price:'السعر',area:'المساحة',garden:'مساحة الجاردن',bedrooms:'الغرف',bathrooms:'الحمامات',paid:'المدفوع',monthlyInstallment:'القسط الشهري',yearlyInstallment:'القسط السنوي',avgPrice:'متوسط السعر',avgArea:'متوسط المساحة',minPrice:'أقل سعر',maxPrice:'أعلى سعر',totalPrice:'إجمالي الأسعار',priceCount:'عدد الوحدات بسعر مسجل',areaCount:'عدد الوحدات بمساحة مسجلة'};
const operations:Record<string,string>={avg:'متوسط',sum:'إجمالي',min:'أقل',max:'أعلى'};

export function groundedSummary(results:unknown[],cards:number){
  if(cards)return `دول ${countArabic(cards,'unit')}.`;
  const lines:string[]=[];
  function summarize(result:unknown){
    if(!result||typeof result!=='object'||lines.length>=10)return;
    if(Array.isArray(result)){for(const row of result)summarize(row);return;}
    const row=result as Record<string,unknown>;
    const scope=typeof row.statusScope==='string'?` (${row.statusScope})`:'';
    const base=row.base as {sale?:unknown;rent?:unknown;total?:unknown}|undefined;
    if(base&&[base.sale,base.rent,base.total].every(value=>typeof value==='number'))lines.push(`${base.sale} بيع + ${base.rent} إيجار من ${base.total} وحدة${scope}.`);
    const fields=Object.entries(row).flatMap(([key,value])=>{
      const metric=/^(avg|sum|min|max)_(\w+)$/.exec(key);
      const label=labels[key]??(metric&&labels[metric[2]!]?operations[metric[1]!]+ ' '+labels[metric[2]!]:undefined);
      const unit=/Price$|_price$/i.test(key)&&typeof row.priceUnit==='string'?' '+row.priceUnit:'';
      return label&&typeof value==='number'&&(!base||key!=='total')?[label+' '+value+unit+(key==='total'&&scope?scope:'')]:[];
    });
    const code=typeof row.code==='string'&&/^[A-Z0-9_-]{1,24}$/i.test(row.code)?row.code:'';
    const group=row.key??row.value??row.label??(row.transaction==='rent'?'إيجار':row.transaction==='sale'?'بيع':undefined);
    const label=typeof group==='string'||typeof group==='number'?String(group).slice(0,100):'';
    if(fields.length||code)lines.push([code||label,...fields].filter(Boolean).join('، '));
    for(const key of ['groups','prices','distinct','rows','unit'])for(const child of Array.isArray(row[key])?row[key]:[row[key]])summarize(child);
  }
  for(const result of results)summarize(result);
  return lines.join('\n')||'دي البيانات اللي قدرت أتحقق منها. لو محتاج رقم محدد، قول لي عايز تعرف إيه.';
}
