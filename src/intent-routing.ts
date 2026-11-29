import {nk} from './sheet-text.js';
const isPhaseCode=(prefix:string,digits:string)=>/^(?:vg)$/i.test(prefix)||/^b$/i.test(prefix)&&Number(digits)>=1&&Number(digits)<=15;
const unitCodes=(text:string)=>[...text.matchAll(/(?<![A-Za-z0-9])([A-Za-z]{1,5})(?:\s*-\s*|\s+|(?=[0-9٠-٩]))([0-9٠-٩]{1,5})(?![A-Za-z0-9])/gu)]
  .filter(match=>!(match[0].toLowerCase()==='m2'&&/[0-9٠-٩]\s*$/u.test(text.slice(0,match.index))))
  .filter(match=>!isPhaseCode(match[1]!,match[2]!.replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x660))))
  .filter(match=>!/^(?:row|rows|unit|units|room|rooms|bed|beds|bedroom|bedrooms|floor|floors|group|groups)$/iu.test(match[1]!))
  // Real sheet code prefixes are 1-3 letters (M, N, SM, R, Ce, T, AMX); «Tgamo3» (EL - Tgamo3 project) is not a code.
  .filter(match=>match[1]!.length<=4)
  // «m 947» (space-separated) is a code only for a short prefix that is not an English/Franco word:
  // «a 2-bedroom», «under 4 million», «that 3», «tab 3 rooms» were read as codes A-2/UNDER-4/THAT-3/TAB-3.
  .filter(match=>!/^[A-Za-z]+\s+[0-9٠-٩]/u.test(match[0])||(match[1]!.length<=3&&!/^(?:a|an|at|in|on|of|to|by|or|is|it|be|do|go|me|my|we|us|up|no|so|if|as|and|the|for|tab|top|max|min|any|all|get|got|has|had|was|are|but|not|now|new|old|one|two|six|ten|per|via|fi|f|w|ya|la|el|al|wa|ma|ba|bas|lw|law|aw|mn|men|ana|ta|da|di|de)$/iu.test(match[1]!)))
  .map(match=>`${match[1]}-${match[2]!.replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))) }`.toUpperCase());
const imageWords=/(?:صور|صورة|صوره|فيديو(?:هات)?|photos?|images?|pictures?|videos?)/iu;
const detailWords=/(?:تفاصيل|معلومات|بيانات|details?|information)/iu;
const countWords=/(?<!\p{L})(?:كام|كم|عدد|إجمالي|اجمالي|how\s+many|total(?:\s+number)?\s+of)(?!\p{L})/iu;
const propertyWords=/(?:شقة|شقه|شقق|وحدة|وحده|وحدات|عقار|عقارات|فيلا|فلل|ستوديو|apartments?|properties|units?|villas?|studios?)/iu;
const exportFileCue=/(?:الشيت\s*(?:كله|كامل[ةه]?|بالكامل)|نسخ[ةه]|ملف|إكسل|اكسل|excel|exel|xlsx|تصدير|صدّر|(?<!م)صدر|export)/iu;
const unitOrRowAsk=/(?:^|[^\p{L}\p{N}])(?:(?:ال)?(?:شقة|شقه|وحدة|وحده|واحدة|واحده|عقار|فيلا|ستوديو|صف|صفين|صفوف|سطر|سطرين|unit|apartment|villa|studio|row|rows)|(?:آخر|اخر|الأخير[ةه]?|الاخير[ةه]?|أحدث|احدث|أجدد|اجدد|أرخص|ارخص|أغلى|اغلى|أكبر|اكبر|أصغر|اصغر|أول|اول|last|latest|newest|cheapest|first)\s+(?:[٠-٩\d]+\s+)?(?:ال)?(?:شقة|شقه|شقق|وحدة|وحده|واحدة|واحده|وحدات|عقار|عقارات|فيلا|فلل|ستوديو|صف(?:وف|ين)?|سطر(?:ين)?|units?|apartments?|properties|property|villas?|rows?))(?![\p{L}\p{N}])/iu;
export const isUnitInSheetRequest=(text:string)=>unitOrRowAsk.test(text)||(/(?:^|\s)(?:ف|في|فى)\s*الشيت/iu.test(text)&&!exportFileCue.test(text));
const negativeCuePrefix=/(?:من\s+غير|من\s+دون|بدون|بلا|بلاش|مش\s+(?:(?:عايز|محتاج|مطلوب)\s+(?:(?:إنك|انك)\s+)?(?:تبعت|ترسل)(?:لي|لنا|لهم)?|عايز|محتاج|مطلوب)|ما\s+(?:تبعتش|ترسلش)|لا\s+(?:تبعت|ترسل)|without(?:\s+(?:sending|including))?|no(?:\s+need\s+for)?|don't\s+(?:send|include)|not)\s*(?:(?:ال)?(?:أي|اي)\s*)?$/iu;
function cueIsNegated(text:string,cue:RegExp):boolean{
  for(const match of text.matchAll(new RegExp(cue.source,`${cue.flags}g`)))if(negativeCuePrefix.test(text.slice(0,match.index)))return true;
  return false;
}

export function combinedPropertyMediaRequest(text:string):string|undefined{
  const codes=[...new Set(unitCodes(text))];
  const requestsImages=imageWords.test(text)&&!cueIsNegated(text,imageWords);
  const requestsDetails=detailWords.test(text)&&!cueIsNegated(text,detailWords);
  return codes.length===1&&requestsImages&&requestsDetails?codes[0]:undefined;
}

// Service / finishing / view / garden / bathrooms / area / price / owner cues that inventory_stats cannot filter on.
const columnWords=/(?:ايجار|إيجار|مفروش|قانون|كاش|قسط|تقسيط|تشطيب|لوكس|سوبر|اطلال|إطلال|جاردن|حديق|حمام|مساح|سعر|بسعر|مليون|مالك|مصدر|فريق|rent|furnished|finish|garden|view|bath|price|مجموعة|مجموعه|جروب|group|دور|floor)/iu;
export const isInventoryCountRequest=(text:string)=>countWords.test(text)&&propertyWords.test(text);
export const explicitUnitCode=(text:string)=>{const codes=unitCodes(text);return codes.length===1?codes[0]:undefined;};
export const unitCodeMentions=(text:string)=>unitCodes(text);
const codeKey=(code:string)=>{const [prefix='',digits='']=code.split('-');return `${prefix.toUpperCase()}-${Number(digits.replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))))}`;};
/** «m 01», «sm1», «Sm-1» → the catalog's own code («M-01», «SM-01») when that unit exists; anything else (e.g. «m2» for square metres) is left alone. */
export function canonicalUnitMentions(text:string,codes:string[]){
  const byKey=new Map(codes.map(code=>[codeKey(code),code]));
  return text.replace(/(?<![A-Za-z0-9])(?<![0-9٠-٩]\s{0,2})([A-Za-z]{1,5})(?:\s*-\s*|\s+|(?=[0-9٠-٩]))([0-9٠-٩]{1,5})(?![A-Za-z0-9])/gu,(match,prefix:string,digits:string)=>byKey.get(codeKey(`${prefix}-${digits}`))??match);
}
export const isAmbiguousUnitReference=(text:string)=>unitCodes(text).length===0&&/(?:الوحدة|الوحده)\s+(?:دي|دى|ده|هذه)(?:\s+(?:كام|بكام|بكم|سعرها?|تكلفتها?))?/iu.test(text);

const sendPhotosCue=/(?:ابعت|ابعث|أبعت|وريني|وريلي|هات|ارسل|أرسل|عايز|عاوز|محتاج|send|show\s+me)\s+(?:ال)?صور/iu;
const photoAvailCue=/(?:ليها|ليهم|لها|لهم|فيها|فيهم|عندها|عندهم|معاها|معاهم)\s+(?:صور|صورة|صوره|فيديو(?:هات)?)|(?:هل|هو|هي|هم)\s+[\s\S]{0,40}(?:صور|صورة|صوره|فيديو)|(?:أنهي|انهي|اي|أي|مين)\s+(?:فيهم|منهم|واحد[ةه]?)\s+(?:ليها|ليه|عندها|فيها)\s+صور/iu;
export const asksToSendPhotos=(text:string)=>sendPhotosCue.test(text);
export const isPhotoAvailabilityQuestion=(text:string)=>photoAvailCue.test(text)&&!sendPhotosCue.test(text);
const advisoryCue=/(?:ترشح|ترشّح|رشح|رشّح|نرشح|ترشيح|رأيك|رايك|أحسن|احسن|الأفضل|الافضل|تنصح|تفضل|تفضّل|يستاهل|تستاهل|أنهي\s+(?:أحسن|احسن|أفضل|افضل|واحد|واحده|واحدة|فيهم)|انهي\s+(?:احسن|افضل|واحد|واحده|واحدة|فيهم)|قارن|الفرق|مناسب(?:ة|ه)?\s+للعميل|ينفع\s+للعميل|worth|recommend|better|best|which\s+one|compare)/iu;
const shownRefCue=/(?:^|[\s،,؟?])(?:دول|الوحدات\s+دي|الوحدات\s+دى|الشقق\s+دي|الشقق\s+دى|الخمسة\s+دول|الخمسه\s+دول|التلاتة\s+دول|اللي\s+فوق|الي\s+فوق|منهم|فيهم|م\s*الخمس[ةه]|من\s*الخمس[ةه]|الاختيارات\s+دي|الكروت\s+دي)(?=$|[\s،,؟?.!])/iu;
const newSearchCriteriaCue=/(?:مدينتي|madinaty|نور|nour|noor|الرحاب|rehab|سيليا|celia|ساوث\s*ميد|southmeed|التجمع|tagamo|\bb\d{1,2}\b|\d+\s*(?:متر|م²|m2|مليون|الف|ألف|غرف|اوض)|إيجار|ايجار|للبيع)/iu;
export function isDiscussionMessage(text:string,shown:string[]):boolean{
  if(!shown.length||isPhotoAvailabilityQuestion(text)||asksToSendPhotos(text))return false;
  if(/(?:امسح|احذف|أرشف|ارشف|عدل|عدّل|غير|غيّر|ضيف|أضف|سجل|تصدير|export|delete|archive|update)/iu.test(text))return false;
  if(advisoryCue.test(text)&&(shownRefCue.test(text)||!newSearchCriteriaCue.test(text)))return true;
  return shownRefCue.test(text)&&/(?:ليه|رأيك|رايك|أحسن|احسن|أنهي|انهي|مقارن|الفرق|يستاهل|مناسب)/iu.test(text);
}

export type SearchSort={field:'price'|'area'|'date'|'row';direction:'asc'|'desc'};
const superlativeNums:Record<string,number>={واحد:1,واحده:1,اتنين:2,اثنين:2,تلات:3,تلاته:3,ثلاث:3,ثلاثه:3,اربع:4,اربعه:4,خمس:5,خمسه:5,ست:6,سته:6,سبع:7,سبعه:7,تمان:8,تمانيه:8,ثمان:8,ثمانيه:8,تسع:9,تسعه:9,عشر:10,عشره:10,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
const superlativeNumPat=Object.keys(superlativeNums).sort((a,b)=>b.length-a.length).join('|');
const shownRef=/(?:اللي|الي|انت)\s+(?:بعت|عرضت|فاتت|فوق)|بعتها(?:لي)?|بعتتها|من\s+(?:النتيج|النتائج|الكروت|فوق)/u;
const superlativeEdit=/(?:^|\s)(?:عدل|(?<!من\s)غير|خلي|تعديل|تغيير|حدث|احجز|حجز|ارشف|امسح|احذف|حذف|تراجع|undo|update|change|modify|archive|delete|remove)(?=\s|$)/u;
const superlativeCompare=/(?:^|\s)(?:ولا|or|vs|versus)(?=\s|$)/u;
const superlativeProject=/(?:مدينتي|madinaty|نور|noor|nour|الرحاب|رحاب|rehab|سيليا|celia|ساوث\s*ميد|ساوثميد|southmeed|التجمع|tagamo|tgamo)/u;
const superlativeContext=/(?:شقه|شقق|شقتين|وحده|وحدات|وحدتين|واحده|حاجه|حاجات|عقار|عقارات|عقارين|فيلا|فلل|فيلات|فيلتين|ستوديو|استوديو|دوبلكس|بنتهاوس|تاون\s*هاوس|توين\s*هاوس|شاليه|مساحه|مساحات|ايجار|بيع|كاش|عندنا|الشيت|فالشيت|نزلت|نزلوا|اتضافت|اتضافوا|اضافت|متاح|متاحه|apartments?|units?|properties|property|villas?|studios?|area|rent|sale|b(?:[1-9]|1[0-5])\b)/u;
const lastItemNoun='(?:شقه|شقق|شقتين|وحده|وحدات|وحدتين|واحده|حاجه|حاجات|عقار|عقارات|عقارين|فيلا|فلل|فيلات|فيلتين|ستوديو|استوديو|دوبلكس|بنتهاوس|شاليه|ايجار|بيع|apartments?|units?|properties|property|villas?|studios?)';
const dualSuperlative=/^(?:شقتين|وحدتين|فيلتين|عقارين|صفين|سطرين|اتنين|اثنين)(?=\s|$)/u;
export function superlativeIntent(text:string):{sort:SearchSort;limit:number}|undefined{
  if(explicitUnitCode(text)||isInventoryCountRequest(text))return;
  const norm=nk(text);
  if(!norm||superlativeEdit.test(norm)||exportFileCue.test(text))return;
  if(superlativeCompare.test(norm)&&superlativeProject.test(norm))return;
  if(/(?:سعر\s+كام|كام\s+(?:ال)?سعر)/u.test(norm)&&!propertyWords.test(text))return;
  const rules:[RegExp,SearchSort][]=[
    [/(?:^|\s)(?:ال)?(ارخص|cheapest)(?!\s+من)(?=\s|$)/u,{field:'price',direction:'asc'}],
    [/(?:^|\s)(?:ال)?(اغلي|most\s+expensive|priciest)(?!\s+من)(?=\s|$)/u,{field:'price',direction:'desc'}],
    [/(?:^|\s)(?:ال)?(اكبر|largest|biggest)(?!\s+(?:من|عدد|اوفر|قسط|مقدم|مدفوع|حمام|غرف))(?=\s|$)/u,{field:'area',direction:'desc'}],
    [/(?:^|\s)(?:ال)?(اصغر|smallest)(?!\s+(?:من|عدد|اوفر|قسط|مقدم|مدفوع|حمام|غرف))(?=\s|$)/u,{field:'area',direction:'asc'}],
    [/(?:^|\s)(?:ال)?(اجدد|احدث|newest|latest)(?!\s+من)(?=\s|$)/u,{field:'date',direction:'desc'}],
    [/(?:^|\s)(?:ال)?(اقدم|oldest)(?!\s+من)(?=\s|$)/u,{field:'date',direction:'asc'}],
  ];
  let matched:RegExpExecArray|null=null;
  let sort:SearchSort|undefined;
  for(const [re,s] of rules){
    const m=re.exec(norm);
    if(m&&(superlativeContext.test(norm)||superlativeProject.test(norm))){matched=m;sort=s;break;}
  }
  if(!sort&&!shownRef.test(norm)){
    const lastRe=new RegExp(`(?:^|\\s)(اخر)(?=\\s+(?:(?:\\d+|${superlativeNumPat})\\s+)?(?:ال)?${lastItemNoun}(?=\\s|$))`,'u');
    const m=lastRe.exec(norm);
    const trailingLast=new RegExp(`(?:^|\\s)(?:ال)?${lastItemNoun}\\s+(الاخير[ه]?)(?=\\s|$)`,'u').exec(norm);
    if(m||trailingLast){
      matched=m??trailingLast;
      const sheetRow=/(?:^|\s)(?:فالشيت|في\s+الشيت|ف\s+الشيت)(?=\s|$)/u.test(norm)&&!/(?:نزلت|نزلوا|اتضافت|اتضافوا|اضافت)/u.test(norm);
      sort={field:sheetRow?'row':'date',direction:'desc'};
    }
  }
  if(!sort||!matched)return;
  const after=norm.slice(matched.index+matched[0].length).trimStart();
  const before=norm.slice(0,matched.index).trimEnd();
  let limit=1;
  if(dualSuperlative.test(after))limit=2;
  else{
    const countAfter=new RegExp(`^(\\d+|${superlativeNumPat})(?=\\s+(?!(?:غرف|غرفه|اوض|اوضه|حمام|حمامات|متر|م2|مليون|الف|جنيه|rooms?|baths?|m2)(?:\\s|$))|$)`,'u').exec(after);
    const countBefore=new RegExp(`(?:^|\\s)top\\s+(\\d+|${superlativeNumPat})$`,'u').exec(before);
    const raw=countAfter?.[1]??countBefore?.[1];
    const parsed=raw?(superlativeNums[raw]??Number(raw)):undefined;
    if(parsed!==undefined&&Number.isSafeInteger(parsed)&&parsed>=1)limit=Math.min(20,parsed);
  }
  return {sort,limit};
}

/**
 * A narrow backend router for explicit business commands. It only selects an
 * existing tool; model arguments still pass schema and authorization checks.
 */
export function requiredToolForClearRequest(text:string,propertyCreation=false,phaseMentioned=false):string|undefined{
  if(isAmbiguousUnitReference(text))return undefined;
  // A request to add/register a unit remains a creation workflow even when it
  // also mentions its payment terms or installments.
  if(propertyCreation&&!isInventoryCountRequest(text))return 'create_property';
  // Exact unit references are authoritative. Never let their area/price/etc.
  // be reinterpreted as a broad search or as a transaction type.
  const hasExplicitUnitCode=unitCodes(text).length>0;
  if(hasExplicitUnitCode&&/(?:مساح|سعر|إجمالي|اجمالي|تشطيب|مرحلة|فيز|غرف|حمام|إطلال|اطلال|حديق|جاردن|خدمة|قسط|مدفوع|أوفر|حالة|متاح|محجوز|مباع|عنوان|نوع|تاريخ|تحديث|كام|بكام|مشروع|price|area|finishing|phase|bedrooms?|bathrooms?|view|status|availability|address|project)/iu.test(text)&&!/(?:عدل|عدّل|أعدل|غير|غيّر|خلي\s+السعر|update|change|modify|قارن|مقارنة|compare|versus|\bvs\b|قسطلي|خطة\s+سداد|نظام\s+تقسيط|احسبلي|client\s+(?:wants?|needs?)|عميل|شيل|شيلها|اخفي|أخفي|أرشف|ارشيف|archive|remove|احذف|امسح)/iu.test(text))return 'get_property_details';
  // Project comparisons are numeric inventory questions, not unit searches.
  if(/(?:ولا|\bor\b|\bvs\.?\b|\bversus\b)/iu.test(text)&&/(?:أكتر|اكثر|أقل|اقل|أغلى|اغلى|أرخص|ارخص|متوسط|عدد|available|more|less|higher|lower|average)/iu.test(text)&&/(?:مدينتي|madinaty|نور|noor|nour|الرحاب|rehab|سيليا|celia|ساوث\s*ميد|southmeed|التجمع|tagamo)/iu.test(text))return 'query_inventory';
  if(/(?:متوسط|اجمالي|إجمالي|أقل|اقل|أعلى|اعلى|average|avg|sum|min|max)/iu.test(text)&&/(?:سعر|السعر|مساح|المساحة|price|area)/iu.test(text))return 'query_inventory';
  if(/(?:رسم(?:\s+بياني)?|شارت|(?<!\p{L})(?:chart|graph)(?!\p{L}))/iu.test(text))return 'inventory_chart';
  if(!hasExplicitUnitCode&&/(?:^|\s)(?:ال)?(?:مراحل|مجموعات)\s+(?:اللي|الي|فيها)/u.test(nk(text)))return 'query_inventory';
  // «أغلى/أرخص/أكبر/أصغر/أجدد/أقدم وحدة»: sorted unit search returning top 1 (or N) cards.
  if(superlativeIntent(text))return 'search_properties';
  if(/(?:أنواع|انواع|الخدماتs+(?:الموجودة|الموجوده)|بيعs+ولاs+ايجار)/iu.test(text)&&/(?:الشيت|الوحدات|وحدات|الخدمة|الخدمات)/iu.test(text))return 'query_inventory';
  if(isInventoryCountRequest(text))return columnWords.test(text)?'query_inventory':'inventory_stats';
  if(explicitUnitCode(text)&&/(?:عدل|عدّل|أعدل|(?<!من\s)غير|غيّر|خلي\s+السعر|خلّي\s+السعر|update|change|modify)/iu.test(text))return 'propose_property_update';
  if(explicitUnitCode(text)&&/(?:حذف\s+نهائي|احذف(?:هم|ها)?\s+نهائي|امسح(?:هم|ها)?\s+نهائي|حذف\s+نهائياً|permanently\s+delete|permanent\s+delete)/iu.test(text))return 'propose_permanent_delete';
  // «عايز فال b1» / «هاتلي كل الوحدات اللي ف b1»: a named phase is a search filter, never a view. Unit-level verbs keep their own tools.
  if(!hasExplicitUnitCode&&phaseMentioned&&(detailWords.test(text)||imageWords.test(text)))return 'search_properties';
  if(phaseMentioned&&!/(?:صور|صورة|صوره|تفاصيل|معلومات|مالك|غير|غيّر|عدل|عدّل|خلي|خلّي|احجز|حجز|أرشف|ارشف|حذف|امسح|بوست|منشور|قارن|قسط|تقسيط|تقرير|تقارير|تصدير|صدّر|صدر|شيت|إكسل|اكسل|photos?|images?|details?|owner|update|archive|delete|compare|payment|report|export|sheet|excel)/iu.test(text))return 'search_properties';

  if(/(?:تراجع|ارجع|إلغاء|الغاء|undo).*(?:آخر|اخر|previous|last).*(?:تحديث|تعديل|update|change)|(?:تراجع|undo).*(?:الذاكرة|memory)/iu.test(text))return 'undo_personal_memory';
  if(/(?:تفضيل|تفضيلي|الذاكرة|memory|طريقة\s+تعاملك|your\s+style)/iu.test(text)&&/(?:خلي|خلّي|غير|غيّر|حدّث|حدث|حفظ|سجل|change|update|save|remember)/iu.test(text))return 'update_personal_memory';
  if(/(?:إلزامي|اجباري|إجباري|required|اختياري|optional)/iu.test(text)&&/(?:حقل|الصور|صورة|مالك|عنوان|مساحة|سعر|تقسيط|payment|photo|field)/iu.test(text))return 'update_field_policy';
  if(/(?:مصدر|جايبها|جابها|مينs+جاب|source)/iu.test(text)&&explicitUnitCode(text)&&!/(?:تصدير|صدّر|export)/iu.test(text))return 'get_property_details';
  if(/(?:(?<!م)صدر|صدّر|تصدير|export)/iu.test(text)&&!/(?:عدل|عدّل|أعدل|غير|غيّر|خلي\s+السعر|خلّي\s+السعر)/iu.test(text))return 'request_authorized_export';
  const spreadsheet=/(?:الشيت|شيت|sheet|spreadsheet|ملف\s*(?:الإكسل|الاكسل|excel))/iu.test(text);
  const sendSpreadsheet=/(?:ابعت|ابعث|أبعت|ابعتي|أبعتي|تبعت(?:لي|لنا)?|يبعت(?:لي|لنا)?|ترسل|ارسل|أرسل|شارك|نزّل|نزل|send|share|attach|download)/iu.test(text);
  const negatedSend=/(?:ما\s*(?:تبعت(?:ليش|لناش|ش)?|ترسل(?:يش|ناش|ش)?)|لا\s*(?:تبعت|ترسل)|بلاش\s*(?:تبعت|ترسل)|مش\s+عايز(?:ة)?\s+(?:تبعت|ترسل)|don't\s+send|do\s+not\s+send|without\s+(?:sending|sharing))/iu.test(text);
  if(spreadsheet&&sendSpreadsheet&&!negatedSend&&!isUnitInSheetRequest(text))return 'request_authorized_export';
  if(/(?:تقرير|تقارير|report|statistics|احصائيات|إحصائيات)/iu.test(text))return 'generate_inventory_report';
  if(/(?:اعرض|أعرض|اقرأ|اقرا|راجع|read|show).*(?:محادثة|المحادثة|transcript|conversation)/iu.test(text))return 'read_conversation_transcript';
  if(/(?:اطلب|طلب|بلغ|بلّغ|نبه|نبّه).*(?:الإدارة|المدير|management|manager)|(?:request|contact).*(?:management|manager)/iu.test(text))return 'request_management_assistance';

  const codes=unitCodes(text);
  const hasUnitReference=codes.length>0||/Referenced property code:\s*[A-Z]{1,5}-\d+/i.test(text);
  const clientCriteria=/(?:شقق?|شقه|وحدات?|عقارات?|فيلا|ستوديو|غرف|bedrooms?|apartments?|properties|units?|villas?|مدينتي|الرحاب|التجمع|madinaty|southmeed|el\s*rehab|nour|celia|مليون|ألف|ميزانية|under|below|budget|between|from\s+\d|\d[\d,]*\s*(?:جنيه|egp|million|m\b))/iu.test(text);
  const clientNeed=/(?:عندي\s+عميل|client\s+(?:wants?|needs?|looking\s+for|is\s+looking\s+for))/iu.test(text);
  const clientReminder=/(?:فكرني|فكّرني|نبهني|نبّهني|بلغني|بلّغني|alert\s+me|notify\s+me)/iu.test(text);
  if(clientCriteria&&(clientNeed||clientReminder))return 'save_client_request';
  if(explicitUnitCode(text)&&/(?:بوست|منشور|إعلان|اعلان|(?<!\p{L})(?:post|caption)(?!\p{L}))/iu.test(text))return 'generate_listing_post';
  if(/(?:قارن|مقارنة|compare|versus|\bvs\b)/iu.test(text)&&new Set(codes).size>=2)return 'compare_units';
  const explicitPlan=/(?:احسب|حساب|خطة\s+سداد|نظام\s+تقسيط|تقسيط|قسّطلي|قسطلي|الأقساط\s+هتبقى\s+كام|calculate|payment\s+plan|اقساط?)/iu.test(text)&&(/\d/.test(text)||/\b[A-Z]{1,5}\s*-\s*\d+\b/iu.test(text));
  if(explicitPlan)return 'payment_plan';
  if(isPhotoAvailabilityQuestion(text))return undefined;
  if(advisoryCue.test(text)&&(shownRefCue.test(text)||!newSearchCriteriaCue.test(text)))return undefined;
  const requestsImages=imageWords.test(text);const requestsDetails=detailWords.test(text);
  const imagesNegated=cueIsNegated(text,imageWords);const detailsNegated=cueIsNegated(text,detailWords);
  if(hasUnitReference&&requestsImages&&requestsDetails){
    if(imagesNegated&&!detailsNegated)return 'get_property_details';
    if(detailsNegated&&!imagesNegated)return 'get_property_images';
    return undefined;
  }
  if(hasUnitReference&&requestsImages&&!imagesNegated)return 'get_property_images';
  if(hasUnitReference&&/(?:مالك|المالك|صاحب\s*(?:الوحدة|الوحده|العقار|الشقة|الشقه)|owner)/iu.test(text)&&/(?:اسم|رقم|تليفون|هاتف|موبايل|تواصل|name|phone|contact)/iu.test(text))return 'get_property_details';
  const propertySearch=/(?:عايز|عاوز|هات|دورلي|فيه|ابحث|أبحث|find|search|need|want)/iu.test(text)&&propertyWords.test(text)||/(?:ميزانية|غرف|غرفة|budget|bedrooms?)/iu.test(text)&&propertyWords.test(text);
  if(propertySearch&&!hasUnitReference&&!explicitPlan)return 'search_properties';
  if(hasUnitReference&&/(?:حذف\s+نهائي|احذف\s+نهائي|امسح\s+نهائي|permanently\s+delete|permanent\s+delete)/iu.test(text))return 'propose_permanent_delete';
  if(hasUnitReference&&/(?:أرشف|ارشف|أخرجها?\s+من\s+المتاح|(?:شيل|اخفي)(?:ها)?[\s\S]{0,60}من\s+المتاح|archive|remove\s+from\s+available)/iu.test(text))return 'archive_property';
  if(hasUnitReference&&/(?:(?<!من\s)غير|غيّر|عدل|عدّل|خلّي|خلي|احجز|حجز|update|change|modify|set\s+(?:the\s+)?(?:price|status))/iu.test(text))return 'propose_property_update';
  if(hasUnitReference&&!detailsNegated&&/(?:تفاصيل|معلومات|بيانات|اعرض|أعرض|رجع|رجّع|هات|شوف|show|details|information|retrieve|open)/iu.test(text))return 'get_property_details';

  const searchAction=/(?:دور(?:\s*لي)?|ابحث|أبحث|هات|عايز|عاوز|اريد|أريد|شوف|رشح(?:لي)?|رشّح(?:لي)?|ترشيح|اقترح|find|search|show|list|recommend|suggest|looking\s+for|need|want)/iu.test(text);
  const propertyCriteria=/(?:شقة|شقه|شقق|وحدة|وحده|عقار|عقارات|فيلا|ستوديو|إيجار|ايجار|للبيع|مدينتي|الرحاب|التجمع|property|properties|apartment|unit|villa|rent|sale|dubizzle|دوبيزل|facebook|فيسبوك)/iu.test(text);
  if(searchAction&&propertyCriteria)return 'search_properties';
  if(/(?:متاحة|المتاح|الوحدات|العقارات)/iu.test(text)&&/(?:مدينتي|الرحاب|التجمع|property|properties|units)/iu.test(text))return 'search_properties';
  return undefined;
}
