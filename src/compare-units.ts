import type {Property} from './types.js';
import {chartTypeLabel} from './inventory-chart.js';
import {egp,NOT_IN_SHEET} from './property-presentation.js';

export type CompareUnit=Pick<Property,'code'|'project'|'type'|'area'|'price'|'bedrooms'|'bathrooms'|'finishing'|'view'|'status'>;
const xml=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
// Arabic and English values render as-is (resvg shapes Arabic); only control characters are dropped.
const cell=(value:unknown)=>String(value??'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,22);
// Price per m² needs both values; undefined when either is not in the sheet.
const perSqm=(u:CompareUnit)=>u.price===undefined||!u.area?undefined:Math.round(u.price/u.area);
const englishType=(u:CompareUnit)=>chartTypeLabel(u.type)??cell(u.type);

export function compareUnitsSummary(units:CompareUnit[]){
  const withSqm=units.filter(u=>perSqm(u)!==undefined),withArea=units.filter(u=>u.area!==undefined);
  const cheapest=withSqm.length?withSqm.reduce((best,u)=>perSqm(u)!<perSqm(best)!?u:best):undefined;
  const biggest=withArea.length?withArea.reduce((best,u)=>u.area!>best.area!?u:best):undefined;
  const first=cheapest?`الأرخص في سعر المتر: ${cheapest.code} (${egp(perSqm(cheapest)!)} جنيه للمتر).`:'سعر المتر مش هقدر أحسبه: السعر أو المساحة مش موجودين في الشيت للوحدات دي.';
  const second=!biggest?'':biggest.code===cheapest?.code?`وهي كمان الأكبر مساحة (${egp(biggest.area!)} م²).`:`الأكبر مساحة: ${biggest.code} (${egp(biggest.area!)} م²).`;
  // Listing every price keeps follow-ups like «التانية أرخص بكام؟» answerable from the chat history.
  const prices=`الأسعار: ${units.map(u=>`${u.code} ${u.price===undefined?NOT_IN_SHEET:`${egp(u.price)} جنيه`}`).join(' · ')}.`;
  return [first,second,prices].filter(Boolean).join('\n');
}

export function buildCompareUnitsSvg(units:CompareUnit[]):string{
  const width=1200,height=700,left=40,labelWidth=250,top=120,rowHeight=50;
  const colWidth=(width-left*2-labelWidth)/units.length;
  const bestIndex=units.reduce((best,u,i)=>(perSqm(u)??Infinity)<(perSqm(units[best]!)??Infinity)?i:best,0);
  const rows:[string,(u:CompareUnit)=>string][]=[
    ['Project',u=>cell(u.project)||'-'],['Type',u=>englishType(u)||'-'],['Area (m²)',u=>u.area===undefined?NOT_IN_SHEET:egp(u.area)],['Price (EGP)',u=>u.price===undefined?NOT_IN_SHEET:egp(u.price)],['Price per m² (EGP)',u=>perSqm(u)===undefined?NOT_IN_SHEET:egp(perSqm(u)!)],
    ['Bedrooms',u=>u.bedrooms===undefined?'-':String(u.bedrooms)],['Bathrooms',u=>u.bathrooms===undefined?'-':String(u.bathrooms)],['Finishing',u=>cell(u.finishing)||'-'],['View',u=>cell(u.view)||'-'],['Status',u=>cell(u.status)||'-']
  ];
  const tableBottom=top+rows.length*rowHeight;
  const highlight=`<rect x="${left+labelWidth+colWidth*bestIndex}" y="${top}" width="${colWidth}" height="${rows.length*rowHeight}" fill="#e7f5ef"/><text x="${left+labelWidth+colWidth*bestIndex+colWidth/2}" y="${tableBottom+30}" text-anchor="middle" class="best">Lowest price per m²</text>`;
  const grid=rows.map((_,r)=>`<line x1="${left}" y1="${top+r*rowHeight}" x2="${width-left}" y2="${top+r*rowHeight}" stroke="#e6ebf0"/>`).join('')+`<line x1="${left}" y1="${tableBottom}" x2="${width-left}" y2="${tableBottom}" stroke="#e6ebf0"/>`;
  const headers=units.map((u,i)=>`<text x="${left+labelWidth+colWidth*i+colWidth/2}" y="${top-22}" text-anchor="middle" class="code">${xml(cell(u.code))}</text>`).join('');
  const body=rows.map(([label,value],r)=>`<text x="${left+14}" y="${top+r*rowHeight+31}" class="label">${xml(label)}</text>`+units.map((u,i)=>`<text x="${left+labelWidth+colWidth*i+colWidth/2}" y="${top+r*rowHeight+31}" text-anchor="middle" class="value">${xml(value(u))}</text>`).join('')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="700" viewBox="0 0 1200 700"><style>text{font-family:Arial,'Noto Sans','Noto Naskh Arabic','DejaVu Sans',sans-serif;fill:#253345}.title{font-size:30px;font-weight:700}.subtitle{font-size:16px;fill:#687789}.code{font-size:18px;font-weight:700}.label{font-size:15px;font-weight:600;fill:#4a5a6e}.value{font-size:16px}.best{font-size:14px;font-weight:700;fill:#14866d}</style><rect width="1200" height="700" fill="#fff"/><text x="${left}" y="56" class="title">Acme Realty - Unit comparison</text><text x="${left}" y="88" class="subtitle">Prices in EGP</text>${highlight}${grid}${headers}${body}</svg>`;
}
