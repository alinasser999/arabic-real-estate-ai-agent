import {addressFloor} from './address-fields.js';
import { createHash } from 'node:crypto';
import type { Employee, Property } from './types.js';
import { canReadPrivate } from './types.js';

const stable=(p:unknown):unknown=>Array.isArray(p)?p.map(stable):p&&typeof p==='object'?Object.fromEntries(Object.entries(p).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)])):p;
export const fingerprint = (p: unknown) => createHash('sha256').update(JSON.stringify(stable(p))).digest('hex');
export const authorizationStamp=(e:Employee)=>fingerprint({id:e.id,role:e.role,permissions:e.permissions.filter(p=>e.role!=='broker'||p!=='contacts.read').sort(),active:e.active});
export function project(p: Property,e:Employee): Record<string,unknown> {
  if(canReadPrivate(e))return {...p};
  const {ownerName,ownerPhone,privateNotes,address,source,team,notes,...safe}=p;
  // Images remain opaque media IDs, never Drive/file URLs in model output.
  const floor=addressFloor(address);
  return {...cleanPublic(safe,p) as Record<string,unknown>,...(floor===undefined?{}:{floor})};
}
/** The unit address is private like owner data. Only strings >=6 chars that are not the project, phase or type are redacted (short addresses such as «B1» are common words). */
const addressSecret=(p:Property)=>{const a=(p.address??'').trim();return (a.length>=6||/^\s*[0-9٠-٩۰-۹]+\s*-\s*[0-9٠-٩۰-۹]/u.test(a))&&![p.project,p.phase,p.type].some(x=>x&&a.toLowerCase()===String(x).trim().toLowerCase())?[a]:[];};
const arabicDigits='٠١٢٣٤٥٦٧٨٩',easternDigits='۰۱۲۳۴۵۶۷۸۹';
interface PreparedSecret{variants:{lower:string;escaped:string;regex?:RegExp}[];digitsStr?:string;digitsPattern?:string;digitsRegex?:RegExp}
const secretCache=new WeakMap<readonly Property[],PreparedSecret[]>();
function preparedSecrets(properties:readonly Property[]):PreparedSecret[]{
  const cached=secretCache.get(properties);
  if(cached)return cached;
  const list:PreparedSecret[]=[];
  for(const p of properties)for(const secret of [p.ownerName,p.ownerPhone,p.privateNotes??'',...addressSecret(p)]){
    if(!secret||secret.length<3)continue;
    const variants=[...new Set([secret,sanitize(secret)])].filter(v=>v.length>=3).map(variant=>({
      lower:variant.toLowerCase(),
      escaped:variant.replace(/[.*+?^$()|[\]\\]/g,'\\$&').replace(/\{/g,'\\{').replace(/\}/g,'\\}'),
    }));
    const digits=[...secret].map(d=>/[0-9]/u.test(d)?Number(d):arabicDigits.includes(d)?arabicDigits.indexOf(d):easternDigits.includes(d)?easternDigits.indexOf(d):-1).filter(d=>d>=0);
    const digitsStr=digits.length>=7?digits.join(''):undefined;
    const digitsPattern=digits.length>=7?digits.map(d=>'['+d+arabicDigits[d]+easternDigits[d]+']').join('[^\\p{N}]*'):undefined;
    if(variants.length||digitsStr)list.push({variants,digitsStr,digitsPattern});
  }
  secretCache.set(properties,list);
  return list;
}
export function redactOwnerData(value:string,properties:Property[]){
  let result=sanitize(value);
  let lowerResult=result.toLowerCase();
  let resultDigits=result.replace(/[٠-٩]/g,d=>String(arabicDigits.indexOf(d))).replace(/[۰-۹]/g,d=>String(easternDigits.indexOf(d))).replace(/\D/g,'');
  for(const secret of preparedSecrets(properties)){
    for(const v of secret.variants){
      if(!lowerResult.includes(v.lower))continue;
      v.regex??=new RegExp(v.escaped,'giu');
      result=result.replace(v.regex,'[محجوب]');
      lowerResult=result.toLowerCase();
    }
    if(secret.digitsStr&&resultDigits.includes(secret.digitsStr)){
      secret.digitsRegex??=new RegExp(secret.digitsPattern!,'gu');
      result=result.replace(secret.digitsRegex,'[محجوب]');
      resultDigits=result.replace(/[٠-٩]/g,d=>String(arabicDigits.indexOf(d))).replace(/[۰-۹]/g,d=>String(easternDigits.indexOf(d))).replace(/\D/g,'');
    }
  }
  return result;
}
export function redactConversationAddresses(text:string){
  return text.replace(/(?<![\p{L}\d-])\d{1,3}\s*-\s*\d{1,4}[a-z]?(?:\s*-\s*(?:\d{1,4}|floor\s*\d+|(?:land|ground)\s+floor))?(?![\p{L}\d-])/giu,'[عنوان محجوب]');
}
function cleanPublic(value:unknown,p:Property):unknown{
  if(typeof value==='string'){let result=value;for(const secret of [p.ownerName,p.ownerPhone,p.privateNotes??'',...addressSecret(p)].filter(s=>s.length>=3))result=result.split(secret).join('[محجوب]');return sanitize(result);}
  if(Array.isArray(value))return value.map(x=>cleanPublic(x,p));
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,k==='images'?v:cleanPublic(v,p)]));
  return value;
}
export function safeAudit(p: Property|null): unknown {
  if(!p) return null;
  const {ownerName,ownerPhone,privateNotes,...safe}=p;
  return cleanPublic(safe,p);
}
export function sanitize(text: string): string {
  return text
    .replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/(?:\+?\d[\s().-]*){10,15}/g,'[بيانات اتصال محجوبة]')
    // Mask only a supplied name («اسم المالك: أحمد», «اسم المالك هو أحمد»), never a question about it («اسم المالك بتاع M-111؟»):
    // masking the question hid the unit code and the model guessed another unit.
    .replace(/(?:اسم\s*(?:المالك|صاحب\s*(?:الشقة|الوحدة))|owner\s*name)\s*([:：]|هو\s|هي\s|is\s)?\s*([^\n،,;]+)/gi,(m,sep:string|undefined,value:string)=>{
      const hasCode=/[A-Za-z]{1,3}\s*-?\s*\d{1,5}/u.test(value);
      const question=hasCode||/[؟?]|(?:^|\s)(?:بتاع|بتاعة|بتاعت|للوحدة|الوحدة|وحدة|ايه|إيه|مين|كام|of|for)(?:\s|$)/iu.test(value);
      return question&&(!sep||hasCode)?m:'[اسم المالك محجوب]';})
    .slice(0,12000);
}
export const safeError = (e:unknown) => e instanceof Error && e.name==='UserError'? e.message:'تعذر تنفيذ الطلب حاليًا. لم يتم تأكيد نجاح العملية؛ حاول لاحقًا أو راجع الإدارة.';
