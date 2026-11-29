import {unzipSync,strFromU8} from 'fflate';
import type {Property} from './types.js';

// Reads the replica workbook (xlsx zip) into canonical Property rows. Read-only; no network.
// Owner name/phone and internal columns (source, team, notes) go only to private fields,
// which project() exposes to directors/deputies and never to brokers.

export interface ReplicaTabReport {tab:string;project:string;imported:number;skipped:Record<string,number>}
export interface ReplicaImport {properties:Property[];tabs:ReplicaTabReport[];skippedTabs:{tab:string;reason:string}[]}

const decode=(s:string)=>s
  .replace(/&#x([0-9a-f]+);/gi,(_,h:string)=>String.fromCodePoint(parseInt(h,16)))
  .replace(/&#(\d+);/g,(_,d:string)=>String.fromCodePoint(Number(d)))
  .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
const textRuns=(xml:string)=>[...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>m[1]!).join('');
const attr=(tag:string,name:string)=>{const m=new RegExp(`\\s${name}="([^"]*)"`).exec(tag);return m?decode(m[1]!):undefined;};

function sharedStrings(xml:string){return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m=>decode(textRuns(m[1]!)));}

function cellText(attrs:string,inner:string,shared:string[]):string|undefined{
  const type=/\st="([^"]+)"/.exec(attrs)?.[1];
  if(type==='inlineStr')return decode(textRuns(inner));
  const v=/<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
  if(v===undefined)return undefined;
  return type==='s'?shared[Number(v)]:decode(v);
}

type Row=Record<string,string>;
function parseRows(xml:string,shared:string[]):Row[]{
  return [...xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map(rowMatch=>{
    const row:Row={};
    for(const c of (rowMatch[1]??'').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
      const ref=/\br="([A-Z]+)\d+"/.exec(c[1]!)?.[1];if(!ref)continue;
      const text=cellText(c[1]!,c[2]??'',shared);if(text!==undefined&&text.trim())row[ref]=text.trim();
    }
    return row;
  });
}

function workbookSheets(files:Record<string,Uint8Array>){
  const wb=strFromU8(files['xl/workbook.xml']!);
  const rels=files['xl/_rels/workbook.xml.rels']?strFromU8(files['xl/_rels/workbook.xml.rels']):'';
  const targets=new Map<string,string>();
  for(const m of rels.matchAll(/<Relationship\b([^>]*)\/>/g)){const id=attr(m[1]!,'Id');const target=attr(m[1]!,'Target');if(id&&target)targets.set(id,target);}
  return [...wb.matchAll(/<sheet\b([^>]*)\/>/g)].map(m=>{
    const target=(targets.get(attr(m[1]!,'r:id')??'')??'').replace(/^\//,'');
    return {name:(attr(m[1]!,'name')??'').trim(),path:target.startsWith('xl/')?target:`xl/${target}`};
  });
}

export const STATUS:Record<string,Property['status']>={AVAILABLE:'available',SOLD:'sold',RESERVED:'reserved',HOLD:'reserved'};
const HEADER_OK=/^c[o0]de\b/i;

// Sheet columns the model may see for broker-level answers (labels are what the model reads).
export const PUBLIC_COLUMNS:Record<string,string>={
  'كود مختصر':'B','تاريخ الإضافة':'C','آخر تحديث':'F','المرحلة':'H','مساحة الجاردن':'L',
  'الإجمالي':'Q','المطلوب (المدفوع + الأوفر)':'R','المتبقي':'S','المدفوع':'T','القسط الشهري':'U',
  'القسط السنوي':'V','مدة التقسيط':'W','تاريخ الحجز':'X','الأوفر':'Y','وديعة الصيانة':'Z',
};

export function parseMoney(text:string|undefined){
  if(!text)return undefined;
  // The live sheet mixes separators in typed prices: «6,507.070», «8574.780», «2.200.000» are all whole pounds.
  // Any trailing group of exactly 3 digits after «.» or «,» is a thousands group, never a fraction.
  let s=text.replace(/\s/g,'');
  s=/^\d+([.,]\d{3})+$/.test(s)?s.replace(/[.,]/g,''):s.replace(/,/g,'');
  const n=Number(s);return Number.isFinite(n)&&n>0?n:undefined;
}
const whole=(text:string|undefined)=>{const n=parseInt(text??'',10);return Number.isFinite(n)&&n>=0?n:undefined;};

function toProperty(project:string,r:Row):{property:Property}|{skip:string}{
  const code=r.A;if(!code)return {skip:'blank'};
  const status=STATUS[(r.D??'').toUpperCase()];
  if(!status)return {skip:r.D?'unknown-status':'missing-status'};
  const price=parseMoney(r.Q);if(!price)return {skip:'missing-price'};
  const area=parseMoney(r.K);if(!area)return {skip:'missing-area'};
  const privateNotes=[r.AC&&`المصدر: ${r.AC}`,r.AD&&`الفريق: ${r.AD}`,r.AE&&`ملاحظات: ${r.AE}`].filter(Boolean).join('؛');
  const sheet:Record<string,string>={};
  for(const [label,col] of Object.entries(PUBLIC_COLUMNS))if(r[col])sheet[label]=r[col];
  const bedrooms=whole(r.M),bathrooms=whole(r.N);
  const nonnegative=(v:string|undefined)=>v?.trim()==='0'?0:parseMoney(v);
  const property:Property={
    code,project,transaction:'sale',type:r.J??'غير محدد',address:r.I??'',area,price,status,
    ...(bedrooms!==undefined?{bedrooms}:{}),...(bathrooms!==undefined?{bathrooms}:{}),
    ...(r.P?{finishing:r.P}:{}),...(r.O?{view:r.O}:{}),...(r.H?{phase:r.H}:{}),
    ...(r.G||r.W?{paymentTerms:[r.G,r.W].filter(Boolean).join(' - ')}:{}),
    ...(nonnegative(r.L)!==undefined?{garden:nonnegative(r.L)}:{}),...(r.W?{installmentDuration:r.W}:{}),...(r.X?{reservedOn:r.X}:{}),
    ...(r.F?{lastUpdate:r.F}:{}),...(nonnegative(r.T)!==undefined?{paid:nonnegative(r.T)}:{}),...(nonnegative(r.U)!==undefined?{monthlyInstallment:nonnegative(r.U)}:{}),...(nonnegative(r.V)!==undefined?{yearlyInstallment:nonnegative(r.V)}:{}),...(nonnegative(r.Y)!==undefined?{overage:nonnegative(r.Y)}:{}),
    ownerName:r.AA??'',ownerPhone:r.AB??'',...(privateNotes?{privateNotes}:{}),
    images:[],aiTouched:false,...(Object.keys(sheet).length?{sheet}:{}),
  };
  return {property};
}

export function importReplicaWorkbook(bytes:Uint8Array):ReplicaImport{
  const files=unzipSync(bytes);
  const shared=files['xl/sharedStrings.xml']?sharedStrings(strFromU8(files['xl/sharedStrings.xml'])):[];
  const properties:Property[]=[];const tabs:ReplicaTabReport[]=[];const skippedTabs:{tab:string;reason:string}[]=[];
  for(const sheet of workbookSheets(files)){
    const part=files[sheet.path];
    if(!part){skippedTabs.push({tab:sheet.name,reason:'missing-part'});continue;}
    const rows=parseRows(strFromU8(part),shared);
    if(!HEADER_OK.test(rows[0]?.A??'')){skippedTabs.push({tab:sheet.name,reason:'no-code-header'});continue;}
    const report:ReplicaTabReport={tab:sheet.name,project:sheet.name,imported:0,skipped:{}};
    for(const r of rows.slice(1)){
      const result=toProperty(sheet.name,r);
      if('skip' in result){if(result.skip!=='blank')report.skipped[result.skip]=(report.skipped[result.skip]??0)+1;continue;}
      properties.push(result.property);report.imported++;
    }
    tabs.push(report);
  }
  const counts=new Map<string,number>();for(const p of properties)counts.set(p.code,(counts.get(p.code)??0)+1);
  const duplicates=[...counts].filter(([,n])=>n>1).map(([code])=>code);
  if(duplicates.length)throw new Error(`duplicate-codes:${duplicates.length}`);
  return {properties,tabs,skippedTabs};
}
