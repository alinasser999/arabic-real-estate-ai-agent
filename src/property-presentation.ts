import {catalogProject,projectMentions} from './ordinal-reference.js';
import {latinDigits,projectName} from './sheet-text.js';
export const formatNumber=(v:unknown)=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(Number(v));
const number=formatNumber;
export const egp=(value:number)=>formatNumber(value);
export type CountNoun='unit'|'apartment'|'villa'|'studio'|'photo'|'video';
const COUNT_FORMS:Record<CountNoun,[string,string,string,string]>={
 unit:['وحدة واحدة','وحدتين','وحدات','وحدة'],
 apartment:['شقة واحدة','شقتين','شقق','شقة'],
 villa:['فيلا واحدة','فيلتين','فيلات','فيلا'],
 studio:['ستوديو واحد','ستوديوهين','ستوديوهات','ستوديو'],
 photo:['صورة واحدة','صورتين','صور','صورة'],
 video:['فيديو واحد','فيديوين','فيديوهات','فيديو'],
};
export function countArabic(count:number,noun:CountNoun='unit'):string{
 const n=Math.max(0,Math.trunc(count));
 const [one,two,few,many]=COUNT_FORMS[noun];
 if(n===1)return one;
 if(n===2)return two;
 const mod=n%100;
 return `${formatNumber(n)} ${mod>=3&&mod<=10?few:many}`;
}
export function nounForType(type?:unknown):CountNoun{
 const key=typeof type==='string'?searchName(type):'';
 if(key==='apartment'||key==='شقه')return 'apartment';
 if(key==='villa'||key==='فيلا')return 'villa';
 if(key==='studio'||key==='ستوديو')return 'studio';
 return 'unit';
}
export const canonical=(v:string)=>v.toLowerCase().trim().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه');
const aliases:Record<string,string>={'مدينتي':'madinaty','نور':'nour','ساوثميد':'southmeed','ساوث ميد':'southmeed','سوثميد':'southmeed','سوث ميد':'southmeed','الرحاب':'elrehab','سيليا':'celia','التجمع':'el - tgamo3','الشروق':'el shorouk','شقه':'apartment','شقق':'apartment','فيلا':'villa','فيلات':'villa','ستوديو':'studio'};
export const searchName=(v:string)=>{const name=projectName(v);return name?canonical(name):aliases[canonical(v)]??canonical(v);};
export const projectNames:Record<string,string>={madinaty:'مدينتي',nour:'نور',southmeed:'ساوثميد',elrehab:'الرحاب',celia:'سيليا','el - tgamo3':'التجمع','el shorouk':'الشروق'};
export const types:Record<string,string>={apartment:'شقة',villa:'فيلا',studio:'ستوديو'};
export function inferCatalogValue(text:string,values:string[],labels:Record<string,string>){
 const normalized=canonical(text).replace(/\s+/g,' ');const mentioned=projectMentions(text).map(m=>m.key);
 const matches=[...new Set(values)].filter(value=>{
  const key=canonical(value);const label=labels[key];
  return normalized.includes(key)||(!!label&&normalized.includes(canonical(label)))||mentioned.some(k=>catalogProject(k,[value])===value);
 });
 return matches.length===1||(matches.length>1&&new Set(matches.map(m=>searchName(m))).size===1)?matches[0]:undefined;
}
const statuses:Record<string,string>={available:'متاحة',reserved:'محجوزة',sold:'مباعة',rented:'مؤجرة',unavailable:'غير متاحة',archived:'مؤرشفة'};
/** Shown in place of a value the sheet does not record (missing price, area, etc.). */
export const NOT_IN_SHEET='مش موجود في الشيت';
/** Ordered unit-card fields the director can toggle. Labels are the sheet titles. Header, project and status are always shown. */
export const CARD_FIELDS:readonly {key:string;label:string}[]=[
 {key:'lastUpdate',label:'آخر تحديث'},{key:'addedDate',label:'تاريخ الإضافة'},{key:'shortCode',label:'كود مختصر'},
 {key:'phase',label:'المرحلة'},{key:'address',label:'العنوان'},{key:'area',label:'المساحة'},{key:'garden',label:'مساحة الجاردن'},
 {key:'bedrooms',label:'عدد الغرف'},{key:'bathrooms',label:'عدد الحمامات'},{key:'view',label:'الاطلالة'},{key:'finishing',label:'تشطيب'},
 {key:'price',label:'الإجمالي'},{key:'required',label:'المطلوب (المدفوع + الأوفر)'},{key:'remaining',label:'المتبقي'},{key:'paid',label:'المدفوع'},
 {key:'monthly',label:'القسط الشهري'},{key:'yearly',label:'القسط السنوي'},{key:'installmentDuration',label:'مدة التقسيط'},{key:'bookingDate',label:'تاريخ الحجز'},
 {key:'overage',label:'الأوفر'},{key:'maintenanceDeposit',label:'وديعة الصيانة'},
 {key:'ownerName',label:'اسم المالك'},{key:'ownerPhone',label:'تواصل المالك'},{key:'privateNotes',label:'ملاحظات الإدارة'},
];
export const CARD_FIELD_KEYS=new Set(CARD_FIELDS.map(f=>f.key));
/** Unit fields a director or deputy can require (or make optional) before a new unit is added. Labels match CARD_FIELDS where the key overlaps. */
export const REQUIRABLE_FIELDS:readonly {key:string;label:string}[]=[
 {key:'project',label:'المشروع'},{key:'transaction',label:'نوع العملية'},{key:'type',label:'نوع العقار'},{key:'address',label:'العنوان'},{key:'area',label:'المساحة'},{key:'price',label:'الإجمالي'},{key:'status',label:'الحالة'},
 {key:'phase',label:'المرحلة'},{key:'garden',label:'مساحة الجاردن'},{key:'bedrooms',label:'عدد الغرف'},{key:'bathrooms',label:'عدد الحمامات'},{key:'view',label:'الاطلالة'},{key:'finishing',label:'تشطيب'},
 {key:'paid',label:'المدفوع'},{key:'monthlyInstallment',label:'القسط الشهري'},{key:'yearlyInstallment',label:'القسط السنوي'},{key:'installmentDuration',label:'مدة التقسيط'},{key:'reservedOn',label:'تاريخ الحجز'},
 {key:'overage',label:'الأوفر'},{key:'paymentTerms',label:'نظام السداد'},{key:'rentPeriod',label:'فترة الإيجار'},{key:'ownerName',label:'اسم المالك'},{key:'ownerPhone',label:'تواصل المالك'},{key:'images',label:'الصور'},
];
export const REQUIRABLE_FIELD_KEYS=REQUIRABLE_FIELDS.map(f=>f.key) as [string,...string[]];
/** Always required; never configurable. */
export const CORE_REQUIRED_FIELDS:readonly string[]=['project','transaction','type','address','area','price','status'];
/** Defaults before any global policy: owner data, photos, and the installment/rent terms. */
export const DEFAULT_REQUIRED_FIELDS:ReadonlySet<string>=new Set(['ownerName','ownerPhone','images','paymentTerms','rentPeriod']);
export const requirableLabel=(key:string)=>REQUIRABLE_FIELDS.find(f=>f.key===key)?.label??key;
export const CARD_HIDDEN_SETTING='card-hidden-fields';
/** Parses the stored JSON array of hidden keys; unknown keys and bad JSON are ignored. */
export function parseHiddenCardFields(raw:unknown):Set<string>{
 try{const list:unknown=typeof raw==='string'?JSON.parse(raw):raw;return new Set(Array.isArray(list)?list.filter((k):k is string=>typeof k==='string'&&CARD_FIELD_KEYS.has(k)):[]);}catch{return new Set();}
}
export function propertyCard(p:Record<string,unknown>,hidden:ReadonlySet<string>=new Set()):string{
 const type=types[String(p.type)]??String(p.type??'عقار');
 const rent=p.transaction==='rent';
 const sheet=(p.sheet??{}) as Record<string,string>;
 const has=(v:unknown)=>v!==undefined&&v!==null&&String(v).trim()!=='';
 const sv=(label:string)=>has(sheet[label])?String(sheet[label]).trim():'';
 const sheetNumber=(label:string)=>{const raw=sv(label).replace(/[\s,]/g,'');return /^\d+(\.\d+)?$/.test(raw)?Number(raw):undefined;};
 const sheetMoney=(label:string)=>{const n=sheetNumber(label);return n===undefined?sv(label):`${egp(n)} جنيه`;};
 const sheetArea=(label:string)=>{const n=sheetNumber(label);return n===undefined?sv(label):`${number(n)} م²`;};
 const paid=p.paid;
 const values:Record<string,string>={
  lastUpdate:has(p.lastUpdate)?String(p.lastUpdate):sv('آخر تحديث'),
  addedDate:sv('تاريخ الإضافة'),
  shortCode:sv('كود مختصر'),
  phase:has(p.phase)?String(p.phase):sv('المرحلة'),
  address:has(p.address)?String(p.address):'',
  area:has(p.area)?`${number(p.area)} م²`:NOT_IN_SHEET,
  garden:has(p.garden)?`${number(p.garden)} م²`:sheetArea('مساحة الجاردن'),
  bedrooms:has(p.bedrooms)?number(p.bedrooms):'',
  bathrooms:has(p.bathrooms)?number(p.bathrooms):'',
  view:has(p.view)?String(p.view):'',
  finishing:has(p.finishing)?String(p.finishing):'',
  price:has(p.price)?`${number(p.price)} جنيه${rent?(p.rentPeriod==='year'?' سنويًا':' شهريًا'):''}`:NOT_IN_SHEET,
  required:sheetMoney('المطلوب (المدفوع + الأوفر)'),
  remaining:sv('المتبقي')?sheetMoney('المتبقي'):has(paid)&&has(p.price)?`${egp(Math.max(0,Number(p.price)-Number(paid)))} جنيه`:'',
  paid:has(paid)?`${egp(Number(paid))} جنيه`:sheetMoney('المدفوع'),
  monthly:has(p.monthlyInstallment)?`${egp(Number(p.monthlyInstallment))} جنيه`:sheetMoney('القسط الشهري'),
  yearly:has(p.yearlyInstallment)?`${egp(Number(p.yearlyInstallment))} جنيه`:sheetMoney('القسط السنوي'),
  installmentDuration:has(p.installmentDuration)?String(p.installmentDuration):sv('مدة التقسيط'),
  bookingDate:has(p.reservedOn)?String(p.reservedOn):sv('تاريخ الحجز'),
  overage:has(p.overage)?`${egp(Number(p.overage))} جنيه`:sheetMoney('الأوفر'),
  maintenanceDeposit:sheetMoney('وديعة الصيانة'),
  ownerName:has(p.ownerName)?String(p.ownerName):'',
  ownerPhone:has(p.ownerPhone)?String(p.ownerPhone):'',
  privateNotes:has(p.privateNotes)?String(p.privateNotes):'',
 };
 const lines=[`الوحدة ${p.code} — ${type} ${rent?'للإيجار':'للبيع'}`,`المشروع: ${projectNames[String(p.project).toLowerCase()]??p.project}`,`الحالة: ${statuses[String(p.status)]??p.status}`];
 if(has(p.floor))lines.push(`الدور ${p.floor}`);
 for(const {key,label} of CARD_FIELDS){if(hidden.has(key))continue;const value=values[key];if(value)lines.push(`${label}: ${value}`);}
 return lines.join('\n');
}
export interface SearchReplyFacts{
 count:number;
 sentCount?:number;
 appliedFilters?:Record<string,unknown>;
 truncated?:boolean;
 nearbyOffered?:boolean;
 nearbyCount?:number;
 relaxNotes?:string[];
 areaRange?:[number,number];
 phaseNote?:string;
 newerOtherNote?:string;
 skipSummary?:boolean;
 pageToken?:string;
}
function describeFilters(filters:Record<string,unknown>|undefined):string{
 if(!filters)return '';
 const parts:string[]=[];
 if(filters.transaction)parts.push(filters.transaction==='sale'?'للبيع':'للإيجار');
 if(filters.transaction==='rent'&&filters.rentPeriod)parts.push(filters.rentPeriod==='year'?'سنوي':'شهري');
 if(filters.project)parts.push(`في ${projectNames[String(filters.project).toLowerCase()]??filters.project}`);
 if(filters.phase)parts.push(`في ${String(filters.phase).replace(/\s*,\s*/g,' و')}`);
 if(filters.group!==undefined)parts.push(`مجموعة ${latinDigits(String(filters.group))}`);
 if(Array.isArray(filters.floors))parts.push(`دور ${filters.floors.map(formatNumber).join(' أو ')}`);
 if(filters.finishing)parts.push(String(filters.finishing));
 if(filters.cash)parts.push('كاش');
 if(filters.furnished)parts.push('مفروشة');
 if(filters.bedrooms)parts.push(`${formatNumber(filters.bedrooms)} غرف`);
 if(filters.view)parts.push(`بإطلالة ${String(filters.view)}`);
 else if(filters.hasView)parts.push('بإطلالة');
 if(filters.minPrice===filters.maxPrice&&filters.maxPrice)parts.push(`بسعر ${formatNumber(filters.maxPrice)} جنيه بالظبط`);
 else if(filters.minPrice&&filters.maxPrice){
  const lo=Number(filters.minPrice),hi=Number(filters.maxPrice),mid=(lo+hi)/2;
  if(Math.abs(lo-mid*0.9)<=1&&Math.abs(hi-mid*1.1)<=1){
   if(mid>=1e6){const m=(v:number)=>Number((v/1e6).toFixed(2));parts.push(`حوالين ${m(mid)} مليون (${m(lo)}–${m(hi)})`);}
   else parts.push(`حوالين ${formatNumber(mid)} جنيه (${formatNumber(lo)}–${formatNumber(hi)})`);
  }else{
   parts.push(`لحد ${formatNumber(hi)} جنيه`);
   parts.push(`من ${formatNumber(lo)} جنيه`);
  }
 }else{
  if(filters.maxPrice)parts.push(`${filters.maxPriceExclusive?'أقل من':'لحد'} ${formatNumber(filters.maxPrice)} جنيه`);
  if(filters.minPrice)parts.push(`من ${formatNumber(filters.minPrice)} جنيه`);
 }
 if(filters.maxArea)parts.push(`تحت ${formatNumber(filters.maxArea)} متر`);
 if(filters.minArea)parts.push(`فوق ${formatNumber(filters.minArea)} متر`);
 if(Array.isArray(filters.areas))parts.push(`مساحة ${filters.areas.map(formatNumber).join(' أو ')} متر`);
 if(filters.exactArea)parts.push(`مساحة ${formatNumber(filters.exactArea)} متر`);
 return parts.join(' ');
}
export function searchReplyText(facts:SearchReplyFacts):string{
 const noun=nounForType(facts.appliedFilters?.type);
 if(facts.skipSummary&&(facts.sentCount??0)>0)return facts.newerOtherNote??'';
 if(facts.nearbyOffered){
  const n=facts.nearbyCount??facts.count;
  const details=[...(facts.relaxNotes??[]),...(facts.areaRange?[`المساحة ${formatNumber(facts.areaRange[0])}–${formatNumber(facts.areaRange[1])} متر`]:[])];
  const hint=details.length?` (${details.join('، ')})`:'';
  return `مفيش بالظبط كده. فيه ${countArabic(n,noun)} ${n===2?'قريبين':'قريبة'}${hint} — أبعتهم؟${facts.phaseNote?'\n'+facts.phaseNote:''}`;
 }
 if(facts.phaseNote)return facts.phaseNote;
 const desc=describeFilters(facts.appliedFilters);
 if(!facts.count)return `ملقيتش حاجة ${desc?desc+' ':''}دلوقتي — تحب نغيّر حاجة في المواصفات؟`;
 const shown=facts.sentCount??facts.count;
 if(facts.truncated&&facts.count>shown){
  return `دول أول ${countArabic(shown,noun)} من ${countArabic(facts.count,noun)}${desc?' '+desc:''} 👌 تحب أكمّل الباقي؟`;
 }
 return `${facts.count===1?'دي':'دول'} ${countArabic(facts.count,noun)}${desc?' '+desc:''}.`;
}
export function searchSummary(count:number,filters:Record<string,unknown>,shown=count):string{
 return searchReplyText({count,sentCount:shown,appliedFilters:filters,truncated:count>shown&&shown>0});
}
