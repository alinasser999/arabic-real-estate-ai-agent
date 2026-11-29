import type {Property} from './types.js';

// One shared Arabic normalizer + project aliases + service/transaction helpers for every inventory question.
const DIG='٠١٢٣٤٥٦٧٨٩',DIG2='۰۱۲۳۴۵۶۷۸۹';
export const latinDigits=(s:string)=>s.replace(/[٠-٩]/g,d=>String(DIG.indexOf(d))).replace(/[۰-۹]/g,d=>String(DIG2.indexOf(d)));
/** lowercase, no tashkeel/tatweel, أإآ→ا, ة→ه, ى→ي, Arabic-Indic digits→Latin, punctuation→space, common sheet misspellings fixed («بيغ»→«بيع», «فانون»→«قانون»). */
// nk() is pure and runs ~15 regexes; search filtering calls it hundreds of thousands of times over the same sheet strings.
// ponytail: memo cleared at 50k entries; switch to an LRU if the sheet grows a lot.
const nkMemo=new Map<string,string>();
export const nk=(v:unknown)=>{const key=String(v??'');const hit=nkMemo.get(key);if(hit!==undefined)return hit;if(nkMemo.size>50000)nkMemo.clear();const out=nkRaw(key);nkMemo.set(key,out);return out;};
const nkRaw=(v:unknown)=>latinDigits(String(v??'').normalize('NFKC').toLowerCase()).replace(/[ً-ٰٟـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/بيغ/g,'بيع').replace(/فانون/g,'قانون').replace(/\s*\+\s*/g,'+').replace(/[-_/\.,،؛;:()]+/g,' ').replace(/\s+/g,' ').trim();

const PROJECTS:Record<string,string[]>={
  Madinaty:['مدينتي','madinaty','madinty','madynty','مدينتى'],
  NouR:['نور','نور سيتي','نور سيتى','noor','nour','noor city','nour city','النور'],
  Southmeed:['ساوث ميد','ساوثميد','سوث ميد','سوثميد','southmed','south med','southmeed','south meed'],
  Elrehab:['الرحاب','رحاب','rehab','elrehab','el rehab'],
  Celia:['سيليا','celia','سيلا','سيليا'],
  'EL - Tgamo3':['التجمع','التجمع الخامس','tagamo3','tgamo3','el tagamoa','el tgamo3','tagamoa','el tagamo3','التجمع الخامس'],
};
const PROJECT_ALIAS=new Map<string,string>(Object.entries(PROJECTS).flatMap(([name,list])=>[...list,name].map(a=>[nk(a),name] as [string,string])));
/** Canonical sheet project name for a spoken/typed alias; undefined when unknown. */
export const projectName=(v:string)=>PROJECT_ALIAS.get(nk(v));
/** Comparison key: alias-resolved project, else the normalized text. */
export const projectKey=(v:string)=>nk(projectName(v)??v);
export const sameProject=(a:string,b:string)=>projectKey(a)===projectKey(b);

/** Raw الخدمة text («بيع قسط», «ايجار مفروش»…): paymentTerms is «service - duration» in google-real.ts decode(). */
export function serviceOf(p:Property):string|undefined{
  if(p.service?.trim())return p.service.trim();
  const raw=p.paymentTerms?.trim();if(!raw)return;
  const d=p.installmentDuration?.trim();
  const s=d?(raw===d?'':raw.endsWith(' - '+d)?raw.slice(0,-(d.length+3)):raw):raw;
  return s.trim()||undefined;
}
/** rent/sale from the الخدمة text; falls back to p.transaction. */
export function transactionOf(p:Property):'sale'|'rent'{
  const s=nk(serviceOf(p));
  return /ايجار|rent/.test(s)?'rent':/بيع|sale|كاش|قسط/.test(s)?'sale':p.transaction;
}
export const isRent=(p:Property)=>transactionOf(p)==='rent';
export function rentKindOf(p:Property){
  if(!isRent(p))return;
  const service=nk(serviceOf(p));
  if(/قانون|law/u.test(service))return 'law';
  if(/(?:غير|بدون) مفروش|فاضي|فاضيه|unfurnished|empty/u.test(service))return 'unfurnished';
  if(/مفروش|furnished/u.test(service))return 'furnished';
}

const AR_UNITS:Record<string,number>={
  واحد:1,واحده:1,احد:1,اتنين:2,اثنين:2,اتنان:2,اثنان:2,تلاته:3,تلات:3,ثلاثه:3,ثلاث:3,
  اربعه:4,اربع:4,خمسه:5,خمس:5,سته:6,ست:6,سبعه:7,سبع:7,تمانيه:8,تمان:8,ثمانيه:8,ثمان:8,
  تسعه:9,تسع:9,عشره:10,عشر:10,حداشر:11,احداشر:11,احدعشر:11,احدعشره:11,
  اتناشر:12,اثناشر:12,تلتاشر:13,تلاتاشر:13,ثلاثاشر:13,اربعتاشر:14,خمستاشر:15,
  ستاشر:16,سبعتاشر:17,تمنتاشر:18,ثمنتاشر:18,تسعتاشر:19,
};
const AR_TEENS:Record<string,number>={
  'احد عشر':11,'احد عشره':11,'اثنا عشر':12,'اثني عشر':12,'اتنا عشر':12,'اتني عشر':12,
  'ثلاثه عشر':13,'تلاته عشر':13,'ثلاث عشر':13,'تلات عشر':13,'اربعه عشر':14,'اربع عشر':14,
  'خمسه عشر':15,'خمس عشر':15,'سته عشر':16,'ست عشر':16,'سبعه عشر':17,'سبع عشر':17,
  'ثمانيه عشر':18,'تمانيه عشر':18,'ثماني عشر':18,'تسعه عشر':19,'تسع عشر':19,
};
const AR_TENS:Record<string,number>={
  عشرين:20,عشرون:20,تلاتين:30,ثلاثين:30,تلاتون:30,ثلاثون:30,اربعين:40,اربعون:40,
  خمسين:50,خمسون:50,ستين:60,ستون:60,سبعين:70,سبعون:70,تمانين:80,ثمانين:80,تمانون:80,ثمانون:80,تسعين:90,تسعون:90,
};
const AR_HUNDREDS:Record<string,number>={
  ميه:100,ميت:100,مايه:100,مايهه:100,ميتين:200,مايتين:200,
  تلتميه:300,تلتميت:300,ثلاثميه:300,ثلاثمايه:300,ثلاثميت:300,
  ربعميه:400,ربعميت:400,اربعميه:400,اربعمايه:400,اربعميت:400,
  خمسميه:500,خمسميت:500,خمسمايه:500,ستميه:600,ستميت:600,ستمايه:600,
  سبعميه:700,سبعميت:700,سبعمايه:700,تمنميه:800,تمنميت:800,ثمانميه:800,ثمانمايه:800,
  تسعميه:900,تسعميت:900,تسعمايه:900,
};
const AR_FRACTIONS:Record<string,number>={
  نص:0.5,نصف:0.5,ربع:0.25,تلت:1/3,ثلث:1/3,تلتين:2/3,ثلثين:2/3,'تلات ارباع':0.75,'ثلاثه ارباع':0.75,'تلات تربع':0.75,
};

function parseSimpleArNum(raw:string):number|undefined{
  const s=raw.trim();
  if(!s)return undefined;
  if(/^\d+(?:\.\d+)?$/.test(s))return Number(s);
  if(AR_FRACTIONS[s]!==undefined)return AR_FRACTIONS[s];
  if(AR_HUNDREDS[s]!==undefined)return AR_HUNDREDS[s];
  if(AR_TEENS[s]!==undefined)return AR_TEENS[s];
  if(AR_TENS[s]!==undefined)return AR_TENS[s];
  if(AR_UNITS[s]!==undefined)return AR_UNITS[s];
  const hundredCompound=/^(\S+)\s+و\s*(.+)$/.exec(s);
  if(hundredCompound&&AR_HUNDREDS[hundredCompound[1]!]!==undefined){
    const rest=parseSimpleArNum(hundredCompound[2]!);
    if(rest!==undefined&&rest<100)return AR_HUNDREDS[hundredCompound[1]!]!+rest;
  }
  const tenCompound=/^(\S+)\s+و\s*(\S+)$/.exec(s);
  if(tenCompound){
    const u=AR_UNITS[tenCompound[1]!],t=AR_TENS[tenCompound[2]!];
    if(u!==undefined&&u<10&&t!==undefined)return u+t;
    const f=AR_FRACTIONS[tenCompound[2]!];
    const base=/^\d+(?:\.\d+)?$/.test(tenCompound[1]!)?Number(tenCompound[1]!):AR_UNITS[tenCompound[1]!]??AR_TENS[tenCompound[1]!]??AR_HUNDREDS[tenCompound[1]!];
    if(base!==undefined&&f!==undefined)return base+f;
  }
  return undefined;
}

/** «٥ مليون», «5م», «2.5 مليون», «500 الف», «5,000,000», «1.2k», and Egyptian number words. `plain` ignores م/m/k suffixes (cell values, areas). */
export function parseNum(v:unknown,plain=false):number|undefined{
  if(typeof v==='number')return Number.isFinite(v)?v:undefined;
  let s=latinDigits(String(v??'')).toLowerCase().replace(/[ً-ٰٟـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ئ/g,'ي').replace(/٫/g,'.').replace(/٬/g,',').replace(/(?:جنيه|egp|ج\.?م)/g,' ').replace(/(?<=\d)[\s,](?=\d{3}(?!\d))/g,'').replace(/,/g,'').replace(/\s+/g,' ').trim();
  if(!s)return undefined;
  const compact=s.replace(/\s+/g,'');
  const direct=/^(\d+(?:\.\d+)?)(مليار|billion|b|ملايين|مليون|million|m|م|الاف|الف|thousand|k|ك)?$/.exec(compact);
  if(direct){
    const n=Number(direct[1]);if(!direct[2]||plain&&/^(?:m|م|k|ك)$/.test(direct[2]))return n;
    const u=direct[2];return n*(/^(?:مليار|billion|b)$/.test(u)?1e9:/^(?:ملايين|مليون|million|m|م)$/.test(u)?1e6:1e3);
  }
  // Normalize «ونص» / «وربع» / «و200» (attached و) into «و نص» / «و 200» without touching words like «واحد».
  const spaced=s.replace(/\s+و(?!احد(?:ه)?(?:\s|$))(?=[ا-ي\d])/g,' و ');
  const scaleUnit='(?:مليارين|ملياران|مليار|مليونين|مليونان|ملايين|مليون|الفين|الفان|الاف|الف)';
  const nonScale=`(?:(?!${scaleUnit}(?=\\s|$))\\S+)`;
  const scaleRe=new RegExp(`(?:^|\\s)و?\\s*(?:(${nonScale}(?:\\s+${nonScale})*)\\s+)?(${scaleUnit})(?=\\s|$)`,'g');
  const matches=[...spaced.matchAll(scaleRe)];
  if(matches.length){
    let total=0,lastScale=0,consumed=0;
    for(const m of matches){
      const prefix=spaced.slice(consumed,m.index).trim();
      const rawCount=(prefix?`${prefix} `:'')+(m[1]??'');
      const countStr=rawCount.replace(/^و\s*/,'').trim();
      const unit=m[2]!;
      const scale=/مليار/.test(unit)?1e9:/مليون|ملايين/.test(unit)?1e6:1e3;
      const dual=/^(?:مليارين|ملياران|مليونين|مليونان|الفين|الفان)$/.test(unit);
      let count:number|undefined=dual?2:1;
      if(countStr){
        count=countStr==='تلت'?3:parseSimpleArNum(countStr);
        if(count===undefined)return undefined;
      }
      total+=count*scale;
      lastScale=scale;
      consumed=(m.index??0)+m[0].length;
    }
    const tail=spaced.slice(consumed).trim().replace(/^و\s*/,'').trim();
    if(tail){
      const frac=AR_FRACTIONS[tail];
      if(frac!==undefined&&lastScale>0)total+=frac*lastScale;
      else return undefined;
    }
    return total;
  }
  return parseSimpleArNum(spaced);
}

export interface ParsedBudget {minPrice?:number;maxPrice?:number;maxPriceExclusive?:boolean;amount?:number;mode:'around'|'max'|'min'|'exact'}
const BUDGET_UNIT='(?:مليار(?:ين|ان)?|مليون(?:ين|ان)?|ملايين|الف(?:ين|ان)?|الاف|جنيه|egp|ج\\.?م|million|thousand|billion)';
const AR_NUM_WORD='(?:\\d+(?:[.,٫]\\d+)?|واحد|واحده|اتنين|اثنين|تلاته?|ثلاثه?|اربعه?|خمسه?|سته?|سبعه?|تمانيه?|ثمانيه?|تسعه?|عشره?|حداشر|احداشر|اتناشر|اثناشر|تلتاشر|تلاتاشر|اربعتاشر|خمستاشر|ستاشر|سبعتاشر|تمنتاشر|تسعتاشر|عشرين|تلاتين|ثلاثين|اربعين|خمسين|ستين|سبعين|تمانين|ثمانين|تسعين|ميه|ميت|مايه|ميتين|تلتميه|ربعميه|خمسميه|ستميه|سبعميه|تمنميه|تسعميه|نص|نصف|ربع|تلت|ثلث)';
const BUDGET_PHRASE=`(?:${AR_NUM_WORD}(?:\\s+و?\\s*${AR_NUM_WORD})*\\s*${BUDGET_UNIT}(?:\\s+و?\\s*(?:${AR_NUM_WORD}\\s*(?:${BUDGET_UNIT})?|نص|نصف|ربع|تلت|ثلث))?|\\d+(?:[.,٫]\\d+)?\\s*[mk](?=\\s|$))`;

export function extractBudgetFromText(text:string):ParsedBudget|undefined{
  const norm=latinDigits(text).toLowerCase().replace(/[ً-ٰٟـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ئ/g,'ي').replace(/٫/g,'.').replace(/٬/g,',').replace(/(?<=\d)[\s,](?=\d{3}(?!\d))/g,'').replace(/,/g,'').replace(/\s+/g,' ').trim();
  if(!norm)return undefined;
  const rangeMatch=new RegExp(`(?:بين|من)\\s+(${AR_NUM_WORD}(?:\\s+و?\\s*${AR_NUM_WORD})*(?:\\s*${BUDGET_UNIT})?)\\s+(?:و|الي|لحد|ل)\\s+(${BUDGET_PHRASE})`,'iu').exec(norm);
  if(rangeMatch){
    let lo=parseNum(rangeMatch[1]!);
    const hi=parseNum(rangeMatch[2]!);
    if(lo!==undefined&&hi!==undefined){
      if(lo<1000&&hi>=1e6&&!/مليون|الف/.test(rangeMatch[1]!))lo*=1e6;
      else if(lo<1000&&hi>=1e3&&!/مليون|الف/.test(rangeMatch[1]!))lo*=1e3;
      if(lo<=hi)return {minPrice:lo,maxPrice:hi,mode:'exact'};
    }
  }
  const cueMatch=new RegExp(`(تحت|اقل\\s*من|لحد|بحد\\s*اقصي|حد\\s*اقصي|ميزانيه|ميزانيته|ميزانيتها|بادجيت|budget|under|below|less\\s+than|فوق|اكتر\\s*من|بسعر|سعر|ب\\s*|يبقو\\s+ب\\s*|يبقي\\s+ب\\s*)?\\s*(${BUDGET_PHRASE})(?:\\s+(بالظبط|بالضبط|exact(?:ly)?))?`,'iu').exec(norm);
  if(!cueMatch)return undefined;
  const amount=parseNum(cueMatch[2]!);
  if(amount===undefined||amount<=0)return undefined;
  const prefix=cueMatch[1]??'';
  const suffix=cueMatch[3]??'';
  const fullWindow=norm.slice(Math.max(0,(cueMatch.index??0)-15),Math.min(norm.length,(cueMatch.index??0)+cueMatch[0].length+15));
  if(suffix||/بالظبط|بالضبط|exact/i.test(fullWindow))return {amount,minPrice:amount,maxPrice:amount,mode:'exact'};
  if(/تحت|اقل\s*من|under|below|less\s+than/i.test(prefix))return {amount,maxPrice:amount,maxPriceExclusive:true,mode:'max'};
  if(/لحد|حد\s*اقصي|ميزاني|بادجيت|budget/i.test(prefix))return {amount,maxPrice:amount,mode:'max'};
  if(/فوق|اكتر\s*من/i.test(prefix))return {amount,minPrice:amount,mode:'min'};
  if(/حوالي|تقريبا|في\s+حدود|around|about/i.test(fullWindow)||/^ب\s*|^يبق/.test(prefix))return {amount,minPrice:Math.round(amount*0.9),maxPrice:Math.round(amount*1.1),mode:'around'};
  return {amount,maxPrice:amount,mode:'max'};
}

/** Parse sheet «التاريخ» / `date` (d/m/yyyy, ISO, or Excel serial) to UTC ms; undefined when missing or invalid. */
export function addedDateMs(p:Property):number|undefined{
  const raw=(p.date??p.sheet?.['تاريخ الإضافة']??p.sheet?.['التاريخ'])?.trim();if(!raw)return undefined;
  const d=latinDigits(raw);
  if(/^\d{4,6}$/.test(d))return (Number(d)-25569)*86400000;
  const dmy=/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(d);
  if(dmy){
    const a=Number(dmy[1]),b=Number(dmy[2]),y=Number(dmy[3])<100?2000+Number(dmy[3]):Number(dmy[3]);
    const m=b>12&&a<=12?a:b,day=b>12&&a<=12?b:a;
    if(m<1||m>12||day<1||day>31)return undefined;
    const ms=Date.UTC(y,m-1,day),dt=new Date(ms);
    return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===day?ms:undefined;
  }
  const iso=/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(d);
  if(iso){
    const y=Number(iso[1]),m=Number(iso[2]),day=Number(iso[3]);
    if(m<1||m>12||day<1||day>31)return undefined;
    const ms=Date.UTC(y,m-1,day),dt=new Date(ms);
    return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===day?ms:undefined;
  }
  const ms=Date.parse(d);return Number.isFinite(ms)?ms:undefined;
}
