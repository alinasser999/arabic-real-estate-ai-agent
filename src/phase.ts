import {projectName} from './sheet-text.js';
import type {Property} from './types.js';
import {projectNames,searchName} from './property-presentation.js';

// Phase (المرحلة) matching. Sheet values and employee text share one token space, so «b1», «B-1», «بي 1»
// and «منطقة العمارات B1» meet, while «B10», «B11» and «B12» never match «b1» (tokens are compared whole).
const ORDINALS=['اولي','تانيه','تالته','رابعه','خامسه','سادسه','سابعه','تامنه','تاسعه','عاشره'];
const ORDINAL_WORDS:Record<string,string>={اول:'اولي',اولي:'اولي',ثاني:'تانيه',ثانيه:'تانيه',تاني:'تانيه',تانيه:'تانيه',ثالث:'تالته',ثالثه:'تالته',تالت:'تالته',تالته:'تالته',رابع:'رابعه',رابعه:'رابعه',خامس:'خامسه',خامسه:'خامسه',سادس:'سادسه',سادسه:'سادسه',سابع:'سابعه',سابعه:'سابعه',ثامن:'تامنه',ثامنه:'تامنه',تامن:'تامنه',تامنه:'تامنه',تاسع:'تاسعه',تاسعه:'تاسعه',عاشر:'عاشره',عاشره:'عاشره'};
// Spellings, applied to sheet values and to employee text alike. Code joins («b 1», «B-1») run before these.
const ALIASES:[RegExp,string][]=[
  [/(?<![\p{L}\p{N}])(?:privado|بريفادوا?|برفادو)(?![\p{L}\p{N}])/gu,'privado'],
  [/(?<![\p{L}\p{N}])فال(?![\p{L}\p{N}])/gu,'في'],
  [/(?<![\p{L}\p{N}])(?:phase|مرحلة)(?![\p{L}\p{N}])/gu,'مرحله'],
  [/(?<![\p{L}\p{N}])(?:group|جروب|جروپ)(?![\p{L}\p{N}])/gu,'مجموعه'],
  [/(?<![\p{L}\p{N}])vg(?![\p{L}\p{N}])/gu,'منطقه فيلات'],
  [/(?<![\p{L}\p{N}])(?:فيلا|فلل|فيلل)(?![\p{L}\p{N}])/gu,'فيلات'],
  [/(?<![\p{L}\p{N}])(?:lagoon|لاجون|لاجوون)(?![\p{L}\p{N}])/gu,'lagoon'],
  [/(?<![\p{L}\p{N}])(?:beachfront|بيتش(?:\s*فرونت)?)(?![\p{L}\p{N}])/gu,'beachfront'],
  [/(?<![\p{L}\p{N}])(?:marina|مارينا)(?![\p{L}\p{N}])/gu,'marina'],
  [/(?<![\p{L}\p{N}])(?:sunset|صن\s*ست|سانست|سنست)(?![\p{L}\p{N}])/gu,'sunset'],
  [/(?<![\p{L}\p{N}])كابين(?:ه|ات)?(?![\p{L}\p{N}])/gu,'كابينات'],
  [/(?<![\p{L}\p{N}])(?:تاون\s*هاوس|townhouse)(?![\p{L}\p{N}])/gu,'townhouse'],
];
// Words too common to identify a phase on their own («فيلات», «نور», «اول»). A run is a mention only when a value contains it.
const GENERIC=new Set(['في','منطقه','مرحله','مجموعه','فيلات','عماره','عمارات','نور','townhouse','الكل','وحدات',...ORDINALS]);
const MARKER=new Set(['مرحله','مجموعه','منطقه']);
const hasLetter=(t:string)=>/\p{L}/u.test(t);
const qualifies=(run:string[])=>run.some(t=>hasLetter(t)&&/\d/.test(t))||run.some(t=>hasLetter(t)&&!GENERIC.has(t))||(run.length>1&&run.some(t=>MARKER.has(t)));
const contains=(hay:string[],needle:string[])=>needle.length>0&&hay.some((_,i)=>needle.every((t,j)=>hay[i+j]===t));

export function phaseTokens(text:string):string[]{
  const s=text.normalize('NFKC').toLowerCase().replace(/[ً-ٰٟـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/(?<![\p{L}\p{N}])ال(?=\p{L})/gu,'').replace(/(?<![\p{L}\p{N}])بي(?=[\s-]*\d)/gu,'b').replace(/(?<![a-z])([a-z]{1,4})[\s-]+(?=\d)/g,'$1');
  const out:string[]=[];
  for(const t of ALIASES.reduce((x,[re,to])=>x.replace(re,to),s).split(/[^\p{L}\p{N}]+/u).filter(Boolean)){
    const prev=out[out.length-1];
    out.push(prev==='مرحله'&&/^(?:[1-9]|10)$/.test(t)?ORDINALS[Number(t)-1]!:ORDINAL_WORDS[t]??t);
  }
  return out;
}
/** True when the query's tokens appear as one contiguous run inside the unit's phase («b1» in «منطقة العمارات B1», never in «B10»). */
export const phaseMatches=(value:string|undefined,query:string)=>query.split(/[,،]|\s+(?:أو|او|or)\s+/iu).some(part=>contains(phaseTokens(value??''),phaseTokens(part)));
/** The longest phrase of the employee text that names a phase in the inventory vocabulary, normalised; undefined when none. */
export function phaseMention(text:string,phases:string[]):string|undefined{
  const tokens=phaseTokens(text);const vocab=phases.map(phaseTokens);let best:string[]=[];
  for(let start=0;start<tokens.length;start++)for(let len=1;len<=4&&start+len<=tokens.length;len++){
    const run=tokens.slice(start,start+len);
    if(run.length>best.length&&!projectName(run.join(' '))&&qualifies(run)&&vocab.some(v=>contains(v,run)))best=run;
  }
  return best.length?best.join(' '):undefined;
}
export const phaseCodesInText=(text:string)=>[...new Set(phaseTokens(text).filter(token=>/^(?:b(?:[1-9]|1[0-5])|vg\d+|privado)$/.test(token)))];
export const phaseValues=(units:Property[])=>[...new Set(units.flatMap(p=>p.phase?[p.phase]:[]))];
/** Zero-result reply for a phase search: no external offer, the other conditions to relax, and the phases that do have stock. */
export function phaseZeroNote(phase:string,units:Property[],project?:string){
  const scope=units.filter(p=>p.status==='available'&&p.phase&&(!project||searchName(p.project)===searchName(project)));
  const counts=new Map<string,number>();
  for(const p of scope){const key=project?p.phase!:`${projectNames[searchName(p.project)]??p.project} - ${p.phase}`;counts.set(key,(counts.get(key)??0)+1);}
  const list=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,15).map(([key,n])=>`${key} (${n})`).join('، ');
  const where=project?` في ${projectNames[searchName(project)]??project}`:'';
  return `ملقيتش وحدات متاحة في المرحلة ${phase}${where} بالمواصفات دي. ممكن نوسّع الميزانية أو المساحة أو نجرّب مرحلة تانية.${list?`\nالمراحل المتاحة${where}: ${list}.`:''}`;
}
