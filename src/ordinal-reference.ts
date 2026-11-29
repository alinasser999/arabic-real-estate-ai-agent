/** «أول وحدة في مدينتي» / «الوحدة رقم 7 في نور» / «awel wa7da fi madinaty»: positional unit references. */
export type ProjectKey='madinaty'|'nour'|'southmeed'|'rehab'|'celia'|'tagamo3'|'shorouk';
export interface ProjectInfo{ar:string;aliases:string[];catalog:RegExp}
export const projectInfo:Record<ProjectKey,ProjectInfo>={
 madinaty:{ar:'مدينتي',aliases:['مدينتي','madinaty','madinty','madinati'],catalog:/madinaty/},
 nour:{ar:'نور',aliases:['نور سيتي','نور','nour city','nour','noor'],catalog:/nour|noor/},
 southmeed:{ar:'ساوث ميد',aliases:['ساوث ميد','ساوثميد','سوث ميد','سوثميد','south meed','south med','southmeed','southmed'],catalog:/southme/},
 rehab:{ar:'الرحاب',aliases:['الرحاب','رحاب','el rehab','el-rehab','elrehab','rehab'],catalog:/rehab/},
 celia:{ar:'سيليا',aliases:['سيليا','celia','cellia'],catalog:/celia/},
 tagamo3:{ar:'التجمع',aliases:['التجمع الخامس','التجمع','el tagamo3','tagamo3','tagamoa','tagamo','tgamo3','tgamoa'],catalog:/tgamo|tagamo/},
 shorouk:{ar:'الشروق',aliases:['الشروق','el shorouk','shorouk','shorok','shourouk'],catalog:/shorou?k/},
};
/** Length-preserving normalisation so match offsets map back onto the original text. */
const norm=(t:string)=>t.toLowerCase().replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
const B='(?<![\\p{L}\\p{N}])',E='(?![\\p{L}\\p{N}])';
const words:Record<string,number>={
 اول:1,اولي:1,اولاني:1,awel:1,awal:1,awl:1,first:1,
 تاني:2,ثاني:2,tany:2,tani:2,thani:2,second:2,
 تالت:3,ثالث:3,talet:3,talt:3,thalet:3,third:3,
 رابع:4,rabe3:4,rabea:4,fourth:4,
 خامس:5,khames:5,khamis:5,'5ames':5,'5amis':5,fifth:5,
 سادس:6,sades:6,sixth:6,
 سابع:7,sabe3:7,seventh:7,
 تامن:8,ثامن:8,tamen:8,eighth:8,
 تاسع:9,tase3:9,ninth:9,
 عاشر:10,'3asher':10,asher:10,tenth:10,
};
const wordRe=Object.keys(words).sort((a,b)=>b.length-a.length).join('|');
const noun='(?:ال)?(?:وحده|واحده|واحد|شقه|فيلا|عقار|ستوديو|استوديو|unit|apartment|flat|property|villa|studio|wa7da|wahda|we7da|wa7de|sha2a|shaqa|shaqqa|apt)';
const ordinalRe=new RegExp(`${B}(?:(?:ال)?(${wordRe})ه?|(\\d{1,3})(?:st|nd|rd|th))\\s+${noun}${E}`,'gu');
const numberRe=new RegExp(`${B}${noun}\\s*(?:رقم|number|no\\.?|#|raqam|ra2m)\\s*(\\d{1,3})${E}`,'gu');
// «رقم 7 في ساوث ميد»: allowed without a noun only when a project is named, so phone numbers never match.
const bareNumberRe=new RegExp(`${B}(?:رقم|number|no\\.?|#)\\s*(\\d{1,3})${E}`,'gu');
const projectRes=(Object.keys(projectInfo) as ProjectKey[]).map(key=>({key,re:new RegExp(`${B}(?:${projectInfo[key].aliases.sort((a,b)=>b.length-a.length).map(a=>a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s*')).join('|')})${E}`,'gu')}));

export interface Mention{key:ProjectKey;start:number;end:number}
export function projectMentions(text:string):Mention[]{
 const n=norm(text);const all:Mention[]=[];
 for(const {key,re} of projectRes)for(const m of n.matchAll(re))all.push({key,start:m.index!,end:m.index!+m[0].length});
 all.sort((a,b)=>a.start-b.start||b.end-a.end);
 const out:Mention[]=[];for(const m of all)if(!out.length||m.start>=out.at(-1)!.end)out.push(m);
 return out;
}
export interface PositionRef{n:number;start:number;end:number;project?:ProjectKey}
/** Every positional unit reference in the text, each bound to the nearest project named after it (else the nearest before it). */
export function unitPositionRefs(text:string):PositionRef[]{
 const n=norm(text);const mentions=projectMentions(text);const refs:PositionRef[]=[];
 const add=(m:RegExpMatchArray,value:number)=>{if(value>=1&&!refs.some(r=>m.index!<r.end&&m.index!+m[0].length>r.start))refs.push({n:value,start:m.index!,end:m.index!+m[0].length});};
 for(const m of n.matchAll(ordinalRe))add(m,m[2]?Number(m[2]):words[m[1]!]!);
 for(const m of n.matchAll(numberRe))add(m,Number(m[1]));
 if(mentions.length)for(const m of n.matchAll(bareNumberRe))add(m,Number(m[1]));
 refs.sort((a,b)=>a.start-b.start);
 for(const r of refs){const p=mentions.find(x=>x.start>=r.end)??[...mentions].reverse().find(x=>x.end<=r.start);if(p)r.project=p.key;}
 return refs;
}
/** Catalog project (tab) name for a key among the inventory's projects, or undefined. */
export function catalogProject(key:ProjectKey,projects:string[]):string|undefined{
 return projects.find(p=>projectInfo[key].catalog.test(p.toLowerCase().replace(/[^a-z0-9]/g,'')));
}
/** Project named in recent chat messages (newest first), ignoring messages that name several. */
export function recentProject(messages:{content?:string|null}[]):ProjectKey|undefined{
 for(const m of [...messages].slice(-8).reverse()){const keys=new Set(projectMentions(m.content??'').map(x=>x.key));if(keys.size===1)return [...keys][0];}
 return undefined;
}
/** Swap each reference span for the resolved code so every downstream path sees a normal code. */
export function replaceRefs(text:string,refs:PositionRef[],codes:string[]):string{
 let out=text;for(let i=refs.length-1;i>=0;i--)out=out.slice(0,refs[i]!.start)+codes[i]+out.slice(refs[i]!.end);return out;
}
