import {Resvg} from '@resvg/resvg-js';
import {z} from 'zod';
import type {Property} from './types.js';

export const inventoryChartSchema=z.object({groupBy:z.enum(['project','type']).default('project'),statuses:z.array(z.enum(['available','reserved','sold'])).min(1).max(3).refine(xs=>new Set(xs).size===xs.length).default(['available','reserved','sold'])}).strict();
export type InventoryChartStatus='available'|'reserved'|'sold';
export type InventoryChartBar={label:string;available:number;reserved:number;sold:number};
export const inventoryChartStatuses:InventoryChartStatus[]=['available','reserved','sold'];
export function cairoDate(ms:number){const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;}

const projects=['Madinaty','NouR','Southmeed','Elrehab','Celia','EL - Tgamo3'];
const typeLabels:[string,RegExp][]=[['Apartment',/(?:apartment|flat|شقق?)/iu],['Villa',/(?:villa|فلل?|فيلا)/iu],['Townhouse',/(?:town\s*house|townhouse|تاون\s*هاوس)/iu],['Duplex',/(?:duplex|دوبلكس)/iu],['Penthouse',/(?:penthouse|بنتهاوس)/iu],['Studio',/(?:studio|استوديو)/iu],['Chalet',/(?:chalet|شاليه)/iu],['Office',/(?:office|مكتب)/iu],['Land',/(?:land|أرض|ارض)/iu],['Building',/(?:building|عمارة)/iu]];
export const chartTypeLabel=(value:string)=>typeLabels.find(([,pattern])=>pattern.test(value))?.[0];
const projectKey=(value:string)=>value.normalize('NFKD').replace(/[^a-z0-9]/giu,'').toLowerCase();
function groupLabel(p:Property,groupBy:'project'|'type'){
  if(groupBy==='project')return projects.find(name=>projectKey(name)===projectKey(p.project))??'Other';
  return typeLabels.find(([,pattern])=>pattern.test(p.type))?.[0]??'Other';
}

export function inventoryChartBars(units:Property[],groupBy:'project'|'type',statuses:InventoryChartStatus[]):InventoryChartBar[]{
  const groups=new Map<string,InventoryChartBar>();
  if(groupBy==='project')for(const label of projects)groups.set(label,{label,available:0,reserved:0,sold:0});
  for(const p of units){
    if(!statuses.includes(p.status as InventoryChartStatus))continue;
    const label=groupLabel(p,groupBy);let bar=groups.get(label);
    if(!bar){bar={label,available:0,reserved:0,sold:0};groups.set(label,bar);}
    bar[p.status as InventoryChartStatus]++;
  }
  return [...groups.values()].filter(bar=>groupBy!=='project'||projects.includes(bar.label)||bar.available+bar.reserved+bar.sold>0);
}

const xml=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const asciiLabel=(value:string)=>value.replace(/[^A-Za-z0-9 &'\-]/g,'').trim().slice(0,24)||'Other';
const series:{key:InventoryChartStatus;label:string;color:string}[]=[{key:'available',label:'Available',color:'#14866d'},{key:'reserved',label:'Reserved',color:'#e0a12b'},{key:'sold',label:'Sold',color:'#5267a8'}];

export function buildInventoryChartSvg(bars:InventoryChartBar[],date:string,statuses:InventoryChartStatus[]=['available','reserved','sold'],groupBy:'project'|'type'='project'):string{
  const width=1200,height=700,left=94,right=54,top=150,bottom=555,plotWidth=width-left-right,plotHeight=bottom-top;
  const total=(bar:InventoryChartBar)=>statuses.reduce((n,key)=>n+bar[key],0);
  const maxTotal=Math.max(0,...bars.map(total));const tickStep=Math.max(1,Math.ceil(maxTotal/4));const yMax=tickStep*4;const scale=plotHeight/yMax;
  const step=plotWidth/Math.max(1,bars.length),barWidth=Math.min(96,step*.56);const safeBars=bars.length?bars:[{label:'Other',available:0,reserved:0,sold:0}];
  const ticks=Array.from({length:5},(_,i)=>i*tickStep);
  const grid=ticks.map(value=>{const y=bottom-value*scale;return `<line x1="${left}" y1="${y}" x2="${width-right}" y2="${y}" stroke="${value===0?'#9ca8b5':'#e6ebf0'}" stroke-width="${value===0?2:1}"/><text x="${left-16}" y="${y+5}" text-anchor="end" class="tick">${value}</text>`;}).join('');
  const barsSvg=safeBars.map((raw,index)=>{
    const label=asciiLabel(raw.label),x=left+step*(index+.5)-barWidth/2;let y=bottom;
    const segments=statuses.map(key=>{const value=raw[key],h=value*scale;y-=h;const entry=series.find(s=>s.key===key)!;return value?`<rect class="bar-${key}" x="${x}" y="${y}" width="${barWidth}" height="${h}" rx="${Math.min(5,h/3)}" fill="${entry.color}"/><title>${xml(label)} ${entry.label}: ${value}</title>${h>=18?`<text x="${x+barWidth/2}" y="${y+h/2+5}" text-anchor="middle" class="bar-value">${value}</text>`:''}`:'';}).join('');
    const count=total(raw),totalY=Math.max(top-10,bottom-count*scale-12);
    return `${segments}<text x="${x+barWidth/2}" y="${totalY}" text-anchor="middle" class="total">${count}</text><text x="${x+barWidth/2}" y="${bottom+30}" text-anchor="middle" class="label">${xml(label)}</text>`;
  }).join('');
  const legendItems=series.filter(s=>statuses.includes(s.key));const legendWidth=legendItems.length*170;const legendX=(width-legendWidth)/2;
  const legend=legendItems.map((s,i)=>{const x=legendX+i*170;return `<rect x="${x}" y="640" width="18" height="18" rx="4" fill="${s.color}"/><text x="${x+28}" y="654" class="legend">${s.label}</text>`;}).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700" viewBox="0 0 1200 700"><style>text{font-family:Arial,'Noto Sans','Noto Naskh Arabic','DejaVu Sans',sans-serif;fill:#253345}.title{font-size:30px;font-weight:700}.subtitle{font-size:16px;fill:#687789}.tick{font-size:14px;fill:#687789}.label{font-size:15px;font-weight:600}.total{font-size:15px;font-weight:700}.bar-value{font-size:14px;font-weight:700;fill:#fff}.legend{font-size:16px;font-weight:600}</style><rect width="1200" height="700" fill="#fff"/><text x="${left}" y="58" class="title">Acme Realty - Inventory ${xml(asciiLabel(date))}</text><text x="${left}" y="91" class="subtitle">Unit counts by ${groupBy}</text>${grid}${barsSvg}${legend}</svg>`;
}

export function renderInventoryChartSvg(svg:string):Buffer{return Buffer.from(new Resvg(svg,{background:'#ffffff'}).render().asPng());}
