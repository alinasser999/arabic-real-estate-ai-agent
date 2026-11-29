import {z} from 'zod';
import type {Property} from './types.js';
import {phaseMatches} from './phase.js';
import {sameProject,transactionOf} from './sheet-text.js';

// Aggregate answers ("كم", "متوسط", "حسب المرحلة") over inventory. Returns numbers and labels only:
// no owner, no private notes, no unit cards. Only archived units are excluded by default; «متاح/متاحة» questions must pass status=available.
export const inventoryStatsSchema=z.object({
  project:z.string().max(100).optional(),
  transaction:z.enum(['sale','rent']).optional(),
  status:z.enum(['available','reserved','sold','rented','unavailable','archived']).optional(),
  phase:z.string().max(100).optional().describe('Phase (المرحلة) as the sheet writes it, for example B1, بريفادو, المجموعة 4, Lagoon. Matched by token; never pass it as view.'),
  type:z.string().max(100).optional().describe('Property type exactly as the sheet writes it in Arabic, for example شقة, فيلا مستقلة, تاون هاوس, بنتهاوس. Do not translate it to English.'),
  minPrice:z.number().positive().optional(),maxPrice:z.number().positive().optional(),
  minArea:z.number().positive().optional(),maxArea:z.number().positive().optional(),
  bedrooms:z.number().int().min(0).max(100).optional(),
  source:z.string().min(1).max(100).optional().describe('Source (المصدر) who brought the unit, as written in the sheet, for example عمر ايهاب. Matched as a normalized contains; private, management only.'),
  team:z.string().min(1).max(100).optional().describe('Team (الفريق) as written in the sheet. Matched as a normalized contains; private, management only.'),
  groupBy:z.enum(['none','project','status','type','transaction','stage','phase','finishing','view','source','team']).optional().describe('source/team group by the «المصدر»/«الفريق» values inside privateNotes; units without one go to غير مسجل. Management only.'),
}).strict();
export type InventoryStatsQuery=z.infer<typeof inventoryStatsSchema>;

/** Normalized Arabic key: lowercase, أإآ→ا, ة→ه, ى→ي, collapsed spaces. */
export const arabicKey=(v:string)=>v.toLowerCase().trim().replace(/[أإآ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/\s+/g,' ');
/** privateNotes is «المصدر: X؛الفريق: Y؛ملاحظات: Z» (sheet-import.ts). */
export const noteValue=(notes:string|undefined,label:string)=>{const part=notes?.split('؛').map(s=>s.trim()).find(s=>s.startsWith(label+':'));return part===undefined?undefined:part.slice(label.length+1).trim()||undefined;};
/** A unit without the label never matches. */
export const noteMatches=(notes:string|undefined,label:string,query:string)=>{const value=noteValue(notes,label);return value!==undefined&&arabicKey(value).includes(arabicKey(query));};

const keyOf=(p:Property,groupBy:InventoryStatsQuery['groupBy'])=>{
  switch(groupBy){
    case 'project':return p.project;
    case 'source':return noteValue(p.privateNotes,'المصدر')??'غير مسجل';
    case 'team':return noteValue(p.privateNotes,'الفريق')??'غير مسجل';
    case 'status':return p.status;
    case 'type':return p.type;
    case 'transaction':return transactionOf(p);
    case 'phase':case 'stage':return p.phase??p.sheet?.['المرحلة']??'غير محدد';
    case 'finishing':return p.finishing??'غير محدد';
    case 'view':return p.view??'غير محدد';
    default:return 'الكل';
  }
};

// Missing price/area (not in the sheet) are left out of sums, averages and min/max, never counted as 0.
const summarize=(list:Property[])=>{
  const prices=list.map(p=>transactionOf(p)==='rent'&&p.rentPeriod==='year'&&p.price!==undefined?p.price/12:p.price).filter((x):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>0),areas=list.map(p=>p.area).filter((x):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>0);
  const sum=(xs:number[])=>Math.round(xs.reduce((s,x)=>s+x,0));
  return {
    count:list.length,priceCount:prices.length,areaCount:areas.length,totalPrice:sum(prices),avgPrice:prices.length?Math.round(sum(prices)/prices.length):undefined,
    minPrice:prices.length?Math.min(...prices):undefined,maxPrice:prices.length?Math.max(...prices):undefined,avgArea:areas.length?Math.round(sum(areas)/areas.length):undefined,
  };
};

export function inventoryStats(units:Property[],q:InventoryStatsQuery){
  const matches=units.filter(p=>
    (q.status?p.status===q.status:p.status!=='archived')&&
    (!q.project||sameProject(p.project,q.project))&&
    (!q.transaction||transactionOf(p)===q.transaction)&&
    (!q.type||p.type===q.type)&&(!q.phase||phaseMatches(p.phase,q.phase))&&
    (q.minPrice===undefined||(p.price!==undefined&&p.price>=q.minPrice))&&(q.maxPrice===undefined||(p.price!==undefined&&p.price<=q.maxPrice))&&
    (q.minArea===undefined||(p.area!==undefined&&p.area>=q.minArea))&&(q.maxArea===undefined||(p.area!==undefined&&p.area<=q.maxArea))&&
    (q.bedrooms===undefined||p.bedrooms===q.bedrooms)&&
    (!q.source||noteMatches(p.privateNotes,'المصدر',q.source))&&(!q.team||noteMatches(p.privateNotes,'الفريق',q.team)));
  const groups=new Map<string,Property[]>();
  for(const p of matches){const key=keyOf(p,q.groupBy);groups.set(key,[...(groups.get(key)??[]),p]);}
  const statusLabels:Record<string,string>={available:'المتاحة بس',reserved:'المحجوزة بس',sold:'المباعة بس',rented:'المؤجرة بس',unavailable:'غير المتاحة بس',archived:'المؤرشفة بس'};
  const statusScope=q.status?statusLabels[q.status]??q.status:'شامل المتاح وغير المتاح';
  return {
    total:matches.length,
    statusScope,
    groups:[...groups]
      .sort((a,b)=>b[1].length-a[1].length)
      .slice(0,30)
      .map(([key,list])=>{
        const sale=list.filter(p=>transactionOf(p)==='sale'),rent=list.filter(p=>transactionOf(p)==='rent');
        if(!sale.length||!rent.length)return {key,...summarize(list),transaction:rent.length?'rent':'sale',priceUnit:rent.length?'جنيه شهريًا':'جنيه'};
        const {count,areaCount,avgArea}=summarize(list);
        return {key,count,areaCount,avgArea,prices:[{transaction:'sale',label:'بيع',priceUnit:'جنيه',...summarize(sale)},{transaction:'rent',label:'إيجار',priceUnit:'جنيه شهريًا',...summarize(rent)}]};
      }),
    base:{sale:matches.filter(p=>transactionOf(p)==='sale').length,rent:matches.filter(p=>transactionOf(p)==='rent').length,total:matches.length},
  };
}
