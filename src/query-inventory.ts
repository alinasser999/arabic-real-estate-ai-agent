import {addressFloor,addressGroup} from './address-fields.js';
import {z} from 'zod';
import type {Employee,Inventory,Property} from './types.js';
import {canReadPrivate,isAdmin,UserError} from './types.js';
import {noteValue} from './inventory-stats.js';
import {phaseMatches} from './phase.js';
import {NOT_IN_SHEET} from './property-presentation.js';
import {rentKindOf} from './sheet-text.js';
import {latinDigits,nk,parseNum,projectKey,projectName,serviceOf,transactionOf} from './sheet-text.js';

// One flexible read-only query over the whole sheet: any column, any intersection, any aggregate.
const val=z.union([z.string(),z.number(),z.boolean()]);
const filter=z.object({field:z.string().min(1).max(60),op:z.enum(['eq','neq','contains','not_contains','gt','gte','lt','lte','between','missing','present','in']),value:z.union([val,z.array(val).max(50)]).optional()}).strict();
export const queryInventorySchema=z.object({
  project:z.string().max(100).optional().describe('Project name or alias (مدينتي, نور, ساوث ميد, الرحاب, سيليا, التجمع, madinaty...).'),
  row:z.number().int().positive().optional().describe('With project: the 1-based data row of that project tab (blank rows count) — «الصف 5 في مدينتي».'),
  filters:z.array(filter).max(15).optional(),
  select:z.array(z.string().max(60)).max(25).optional().describe('Fields to return (default: code, project, status, service, type, phase, area, price, bedrooms).'),
  sort:z.object({field:z.string().max(60),direction:z.enum(['asc','desc']).optional()}).strict().optional(),
  limit:z.number().int().min(1).max(100).optional(),offset:z.number().int().min(0).max(100000).optional(),
  groupBy:z.string().max(60).optional(),
  metrics:z.array(z.object({op:z.enum(['count','sum','avg','min','max']),field:z.string().max(60).optional()}).strict()).max(6).optional(),
  distinct:z.string().max(60).optional().describe('List the distinct values (with counts) of this field.'),
}).strict();
export type QueryInventoryArgs=z.infer<typeof queryInventorySchema>;

type Kind='text'|'num';
interface Def{key:string;kind:Kind;admin?:boolean;aliases:string[];get:(p:Property)=>string|number|undefined;norm?:(s:string)=>string;plain?:boolean}
const sheet=(label:string)=>(p:Property)=>p.sheet?.[label]||undefined;
const sheetNum=(label:string)=>(p:Property)=>parseNum(p.sheet?.[label],true);
const note=(label:string)=>(p:Property)=>noteValue(p.privateNotes,label);
const STATUS:Record<string,string>={available:'available',متاح:'available',متاحه:'available',reserved:'reserved',hold:'reserved',محجوز:'reserved',محجوزه:'reserved',sold:'sold',مباع:'sold',مباعه:'sold',rented:'rented',مؤجر:'rented',مأجر:'rented',مؤجره:'rented',archived:'archived',مؤرشف:'archived',unavailable:'unavailable','not available':'unavailable','غير متاح':'unavailable','غير متاحه':'unavailable','مش متاح':'unavailable','مش متاحه':'unavailable'};
const DEFS:Def[]=[
  {key:'code',kind:'text',aliases:['الكود','كود'],get:p=>p.code,norm:s=>nk(s).replace(/ /g,'')},
  {key:'codeAbk',kind:'text',aliases:['code abk','كود مختصر'],get:sheet('كود مختصر')},
  {key:'project',kind:'text',aliases:['المشروع','مشروع','tab'],get:p=>p.project,norm:projectKey},
  {key:'status',kind:'text',aliases:['الحاله','حاله'],get:p=>p.status,norm:s=>STATUS[nk(s)]??nk(s)},
  {key:'service',kind:'text',aliases:['الخدمه','خدمه','payment','paymentterms'],get:serviceOf},
  {key:'rentKind',kind:'text',aliases:[],get:rentKindOf},
  {key:'cash',kind:'text',aliases:[],get:p=>String(/كاش|نقد|cash/iu.test(serviceOf(p)??''))},
  {key:'hasGarden',kind:'text',aliases:[],get:p=>p.garden===undefined?undefined:String(p.garden>0)},
  {key:'hasView',kind:'text',aliases:[],get:p=>String(Boolean(p.view?.trim()))},
  {key:'transaction',kind:'text',aliases:['العمليه','عمليه'],get:transactionOf,norm:s=>/ايجار|rent/.test(nk(s))?'rent':/بيع|sale/.test(nk(s))?'sale':nk(s)},
  {key:'type',kind:'text',aliases:['نوع العقار','النوع','نوع'],get:p=>p.type==='غير محدد'?undefined:p.type},
  {key:'phase',kind:'text',aliases:['المرحله','مرحله'],get:p=>p.phase||p.sheet?.['المرحلة']||undefined},
  {key:'address',kind:'text',admin:true,aliases:['العنوان','عنوان'],get:p=>p.address||undefined},
  {key:'group',kind:'num',plain:true,aliases:['مجموعة','مجموعه','جروب'],get:addressGroup},
  {key:'floor',kind:'num',plain:true,aliases:['دور','الدور'],get:p=>addressFloor(p.address)},
  {key:'area',kind:'num',plain:true,aliases:['المساحه','مساحه','مساحة الوحدة'],get:p=>p.area},
  {key:'garden',kind:'num',plain:true,aliases:['مساحه الجاردن','جاردن','حديقه'],get:p=>p.garden},
  {key:'bedrooms',kind:'num',plain:true,aliases:['عدد الغرف','غرف','غرف نوم','rooms'],get:p=>p.bedrooms},
  {key:'bathrooms',kind:'num',plain:true,aliases:['عدد الحمامات','حمامات'],get:p=>p.bathrooms},
  {key:'view',kind:'text',aliases:['الاطلاله','اطلاله'],get:p=>p.view},
  {key:'finishing',kind:'text',aliases:['تشطيب','التشطيب'],get:p=>p.finishing},
  {key:'price',kind:'num',aliases:['الاجمالي','سعر','السعر','total'],get:p=>p.price},
  {key:'required',kind:'num',aliases:['المطلوب'],get:sheetNum('المطلوب (المدفوع + الأوفر)')},
  {key:'remaining',kind:'num',aliases:['المتبقي'],get:sheetNum('المتبقي')},
  {key:'paid',kind:'num',aliases:['المدفوع'],get:p=>p.paid},
  {key:'monthlyInstallment',kind:'num',aliases:['القسط الشهري','قسط شهري'],get:p=>p.monthlyInstallment},
  {key:'yearlyInstallment',kind:'num',aliases:['القسط السنوي','قسط سنوي'],get:p=>p.yearlyInstallment},
  {key:'installmentDuration',kind:'text',aliases:['مده التقسيط','مده القسط'],get:p=>p.installmentDuration},
  {key:'reservedOn',kind:'text',aliases:['تاريخ الحجز'],get:p=>p.reservedOn},
  {key:'overage',kind:'num',aliases:['الاوفر'],get:p=>p.overage},
  {key:'deposit',kind:'num',aliases:['وديعه الصيانه','وديعه'],get:sheetNum('وديعة الصيانة')},
  {key:'lastUpdate',kind:'text',aliases:['اخر ابديت','اخر تحديث','ابديت'],get:p=>p.lastUpdate},
  {key:'dateAdded',kind:'text',aliases:['التاريخ','تاريخ الاضافه','date added','date'],get:sheet('تاريخ الإضافة')},
  {key:'ownerName',kind:'text',admin:true,aliases:['اسم المالك','المالك','owner'],get:p=>p.ownerName||undefined},
  {key:'ownerPhone',kind:'text',admin:true,aliases:['رقم المالك','تليفون المالك','موبايل المالك'],get:p=>p.ownerPhone||undefined,norm:s=>nk(s).replace(/ /g,'')},
  {key:'source',kind:'text',admin:true,aliases:['المصدر'],get:note('المصدر')},
  {key:'team',kind:'text',admin:true,aliases:['الفريق','team'],get:note('الفريق')},
  {key:'notes',kind:'text',admin:true,aliases:['ملاحظات','ملاحظات عامه'],get:note('ملاحظات')},
];
const BY_NAME=new Map<string,Def>(DEFS.flatMap(d=>[d.key,...d.aliases].map(a=>[nk(a).replace(/ /g,''),d] as [string,Def])));
// Keep the generic-sounding aliases from shadowing real keys.
for(const d of DEFS)BY_NAME.set(nk(d.key).replace(/ /g,''),d);
const fieldOf=(name:string)=>{const d=BY_NAME.get(nk(name).replace(/ /g,''));if(!d)throw new UserError(`العمود «${name}» مش معروف. الأعمدة: ${DEFS.filter(x=>!x.admin).map(x=>x.key).join('، ')}.`);return d;};
const PUBLIC_DEFAULT=['code','project','status','service','type','phase','area','price','bedrooms'];
const normText=(d:Def,s:unknown)=>d.norm?d.norm(String(s)):nk(s);
const missing=(v:unknown)=>v===undefined||v===null||v===''||(typeof v==='number'&&Number.isNaN(v));
const lead=(v:string|number|undefined)=>typeof v==='number'?v:parseNum(latinDigits(String(v??'')).match(/\d+(?:\.\d+)?/)?.[0]);
const denied='البيانات دي للقائد ونائب القائد بس.';

function test(d:Def,p:Property,f:z.infer<typeof filter>):boolean{
  const raw=d.get(p),gone=missing(raw);
  if(f.op==='missing')return gone;if(f.op==='present')return !gone;
  const vals=(Array.isArray(f.value)?f.value:f.value===undefined?[]:[f.value]);
  if(!vals.length)throw new UserError(`الفلتر على «${d.key}» محتاج قيمة.`);
  if(gone)return f.op==='neq'||f.op==='not_contains';
  if(f.op==='between'&&vals.length!==2)throw new UserError('between محتاج قيمتين [من, إلى].');
  if(d.kind==='num'||(['gt','gte','lt','lte','between'].includes(f.op)&&!['project','status','transaction'].includes(d.key))){
    const a=d.kind==='num'?(raw as number):lead(raw as string);if(a===undefined)return false;
    const nums=vals.map(v=>{const n=parseNum(v,d.plain||d.kind==='text');if(n===undefined)throw new UserError(`القيمة «${v}» مش رقم مفهوم.`);return n;});
    switch(f.op){
      case 'eq':case 'contains':return a===nums[0];case 'neq':case 'not_contains':return a!==nums[0];case 'in':return nums.includes(a);
      case 'gt':return a>nums[0]!;case 'gte':return a>=nums[0]!;case 'lt':return a<nums[0]!;case 'lte':return a<=nums[0]!;case 'between':return a>=Math.min(...nums)&&a<=Math.max(...nums);
    }
  }
  const a=normText(d,raw),vs=vals.map(v=>normText(d,v));
  const has=(v:string)=>d.key==='phase'?phaseMatches(String(raw),v)||a.includes(v):v.split(' ').filter(Boolean).every(t=>a.includes(t));
  switch(f.op){
    case 'eq':return vs.includes(a)||(d.key==='phase'&&vals.some(v=>phaseMatches(String(raw),String(v))));
    case 'neq':return !vs.includes(a);case 'in':return vs.includes(a);
    case 'contains':return vs.some(has);case 'not_contains':return !vs.some(has);
    default:throw new UserError(`العملية ${f.op} مش مناسبة للعمود «${d.key}».`);
  }
}
const shown=(d:Def,p:Property)=>{const v=d.get(p);return missing(v)?NOT_IN_SHEET:v;};
const cmp=(d:Def,dir:number)=>(x:Property,y:Property)=>{
  const a=d.get(x),b=d.get(y);if(missing(a)||missing(b))return Number(missing(a))-Number(missing(b));
  return dir*(d.kind==='num'?(a as number)-(b as number):nk(a).localeCompare(nk(b),'ar'));
};

export async function queryInventory(inventory:Inventory,e:Employee,q:QueryInventoryArgs){
  const filters=(q.filters??[]).map(f=>({f,d:fieldOf(f.field)}));
  const sel=q.select?.map(fieldOf),sort=q.sort&&fieldOf(q.sort.field),group=q.groupBy?fieldOf(q.groupBy):undefined,dist=q.distinct?fieldOf(q.distinct):undefined;
  const metrics=(q.metrics??[]).map(m=>({m,d:m.field?fieldOf(m.field):undefined}));
  for(const m of metrics)if(m.m.op!=='count'&&!m.d)throw new UserError(`المقياس ${m.m.op} محتاج field.`);
  const touched=[...filters.map(x=>x.d),...(sel??[]),sort,group,dist,...metrics.map(x=>x.d)];
  if(!canReadPrivate(e)&&touched.some(d=>d?.admin))throw new UserError(denied);
  const all=await inventory.list();
  const projects=[...new Set(all.map(p=>p.project))];
  let scope=all;
  if(q.project){
    const key=projectKey(q.project),hit=projects.filter(n=>projectKey(n)===key);
    if(!hit.length)throw new UserError(`المشروع «${q.project}» مش موجود. المشاريع: ${projects.join('، ')}.`);
    scope=all.filter(p=>p.project===hit[0]);
  }
  const pub=DEFS.filter(d=>canReadPrivate(e)||!d.admin&&(d.key!=='group'||sel?.includes(d)||filters.some(entry=>entry.d===d)));
  if(q.row!==undefined){
    if(!q.project)throw new UserError('رقم الصف محتاج اسم المشروع.');
    if(!inventory.rowAt)throw new UserError('تحديد الصفوف غير متاح في مصدر المخزون الحالي.');
    const unit=await inventory.rowAt(q.row,scope[0]?.project??projectName(q.project)??q.project);
    if(!unit||(unit.status==='archived'&&!isAdmin(e)))return {found:false,message:`الصف ${q.row} فاضي أو خارج بيانات ${q.project}.`};
    return {found:true,row:q.row,unit:Object.fromEntries(pub.map(d=>[d.key,shown(d,unit)]))};
  }
  const statusFilters=filters.filter(x=>x.d.key==='status');
  const statusGiven=statusFilters.length>0;
  const rows=scope.filter(p=>(statusGiven?(isAdmin(e)||p.status!=='archived'):p.status!=='archived')&&filters.every(x=>test(x.d,p,x.f)));
  const statusLabels:Record<string,string>={available:'المتاحة بس',reserved:'المحجوزة بس',sold:'المباعة بس',rented:'المؤجرة بس',unavailable:'غير المتاحة بس',archived:'المؤرشفة بس'};
  const statusVal=statusFilters.length===1&&statusFilters[0]!.f.op==='eq'&&typeof statusFilters[0]!.f.value==='string'?STATUS[nk(statusFilters[0]!.f.value)]??nk(statusFilters[0]!.f.value):undefined;
  const statusScope=statusGiven?(statusVal&&statusLabels[statusVal]?statusLabels[statusVal]:'بالحالة اللي طلبتها'):'شامل المتاح وغير المتاح';
  const note=statusGiven?undefined:'كل الحالات ما عدا المؤرشف (متاح، محجوز، مباع، غير متاح...) — حط فلتر status لو عايز حالة معينة.';
  if(dist){
    const counts=new Map<string,number>();for(const p of rows){const v=dist.get(p);const k=missing(v)?NOT_IN_SHEET:String(v);counts.set(k,(counts.get(k)??0)+1);}
    return {total:rows.length,statusScope,field:dist.key,distinct:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,100).map(([value,count])=>({value,count})),note};
  }
  if(group||metrics.length){
    const groups=new Map<string,Property[]>();for(const p of rows){const v=group?group.get(p):'الكل';const k=missing(v)?NOT_IN_SHEET:String(v);groups.set(k,[...(groups.get(k)??[]),p]);}
    const priceMetrics=metrics.filter(({m,d})=>d?.key==='price'&&m.op!=='count');
    const aggregate=(list:Property[],series:typeof metrics)=>{
      const r:Record<string,unknown>={count:list.length};
      for(const {m,d} of series){
        if(m.op==='count'&&!d)continue;
        const xs=list.map(p=>d!.key==='price'&&transactionOf(p)==='rent'&&p.rentPeriod==='year'&&p.price!==undefined?p.price/12:d!.get(p)).filter((v):v is number=>typeof v==='number'&&Number.isFinite(v)&&(!['price','area'].includes(d!.key)||v>0)),name=`${m.op}_${d!.key}`;
        if(d!.kind!=='num'&&m.op!=='count')throw new UserError(`المقياس ${m.op} للأرقام بس، و«${d!.key}» نص.`);
        if(m.op==='count'){r[d?name:'count']=d?list.filter(p=>!missing(d.get(p))).length:list.length;continue;}
        r[`${name}_count`]=xs.length;
        r[name]=!xs.length?NOT_IN_SHEET:m.op==='sum'?Math.round(xs.reduce((s,x)=>s+x,0)):m.op==='avg'?Math.round(xs.reduce((s,x)=>s+x,0)/xs.length):m.op==='min'?Math.min(...xs):Math.max(...xs);
      }
      return r;
    };
    const out=[...groups].map(([key,list])=>{
      const sale=list.filter(p=>transactionOf(p)==='sale'),rent=list.filter(p=>transactionOf(p)==='rent');
      if(!priceMetrics.length)return {key,...aggregate(list,metrics),count:list.length};
      if(!sale.length||!rent.length)return {key,...aggregate(list,metrics),count:list.length,transaction:rent.length?'rent':'sale',priceUnit:rent.length?'جنيه شهريًا':'جنيه'};
      return {key,...aggregate(list,metrics.filter(metric=>!priceMetrics.includes(metric))),count:list.length,prices:[
        {transaction:'sale',label:'بيع',priceUnit:'جنيه',...aggregate(sale,priceMetrics)},
        {transaction:'rent',label:'إيجار',priceUnit:'جنيه شهريًا',...aggregate(rent,priceMetrics)}
      ]};
    }).sort((a,b)=>b.count-a.count).slice(0,60);
    const saleCount=rows.filter(p=>transactionOf(p)==='sale').length;
    const base=priceMetrics.length?{sale:saleCount,rent:rows.length-saleCount,total:rows.length}:undefined;
    return {total:rows.length,statusScope,groupBy:group?.key,groups:out,note,...(base?{base}:{})};
  }
  if(sort)rows.sort(cmp(sort,q.sort!.direction==='desc'?-1:1));
  const limit=q.limit??20,offset=q.offset??0,cols=sel??PUBLIC_DEFAULT.map(fieldOf);
  const list=rows.slice(offset,offset+limit).map(p=>({code:p.code,project:p.project,...Object.fromEntries(cols.filter(d=>d.key!=='code'&&d.key!=='project').map(d=>[d.key,shown(d,p)]))}));
  return {total:rows.length,statusScope,returned:list.length,offset,rows:list,...(rows.length>offset+limit?{more:true}:{}),note};
}
