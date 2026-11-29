import {nk,latinDigits,projectName} from './sheet-text.js';
import type {Property} from './types.js';

export function addressGroup(p:Property):number|undefined{
  if(projectName(p.project)!=='Madinaty')return;
  const value=latinDigits(p.address??'').trim().match(/^([0-9]+)\s*-\s*[0-9]/u)?.[1];
  return value===undefined?undefined:Number(value);
}

export function addressFloor(address:string):number|undefined{
  const value=nk(address);
  if(/(?:^|[^\p{L}])(?:(?:land|ground)\s+floor|(?:ال)?ارضي)(?![\p{L}\d])/u.test(value))return 0;
  const floor=value.match(/(?:^|[^\p{L}\d])(?:الدور|floor)\s*(\d+)(?![\p{L}\d])/u)?.[1]
    ??value.match(/(?:^|[^\p{L}\d-])(\d+)\s+floor(?![\p{L}\d])/u)?.[1];
  return floor===undefined?undefined:Number(floor);
}

export const groupPattern=/(?:^|[^\p{L}\d])(?:ال)?(?:مجمو(?:عة|عه)|جروب|group)\s+([0-9٠-٩۰-۹]+)(?![\p{L}\d])/iu;
export function groupMention(text:string){return text.match(groupPattern)?.[1];}

export function areaBound(text:string){
  const normalized=text.replace(/[٠-٩۰-۹]/gu,d=>String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d)%10)).replace(/٫/g,'.');
  const match=normalized.match(/(فوق|تحت|[أا]ك[بتث]ر\s+من|[أا]قل\s+من)\s+(?:ال[ـ\s]*)?(\d+(?:\.\d+)?)(?:\s*(?:متر|م²|m2))?(?![\p{L}\d.])/iu);
  if(!match||(!/ال[ـ\s]*\d|متر|م²|m2/iu.test(match[0]))||/^\s*(?:مليون|ألف|الف|جنيه)/u.test(normalized.slice(match.index!+match[0].length)))return;
  return {text:match[0],key:/فوق|ك[بتث]ر/u.test(match[1]!)?'minArea':'maxArea',value:Number(match[2])} as const;
}
