import {addressGroup,groupMention} from './address-fields.js';
import {latinDigits,nk,projectKey,serviceOf} from './sheet-text.js';
import {phaseTokens} from './phase.js';
import {redactOwnerData,sanitize} from './security.js';
import type {Property,Role} from './types.js';
import type {Embedder} from './knowledge.js';
import {cosine} from './retrieval-ranking.js';
import {publicEmbeddingQuery,rewriteRetrievalQuery} from './retrieval-query.js';

const fields=['project','phase','group','type','view','finishing','service','status','source','team'] as const;
type Field=typeof fields[number];
export interface SheetValue {field:Field;value:string;count:number}
const groups:Partial<Record<Field,string[][]>>={
  finishing:[
    ['تشطيبات خاصة','تشطيب خاص','تشطيب خاصه','خاص','خاصة','private','private finishing'],
    ['شركة','تشطيب الشركة','تشطيب شركة','الشركة','company','company finishing'],
    ['سوبر لوكس','super lux','superlux','تشطيب سوبر لوكس'],
    ['ألترا','ألترا لوكس','ultra','ultra lux','تشطيب ألترا لوكس'],
    ['فندقي','فرش فندقي','تشطيب فندقي','hotel','hotel finishing'],
  ],
  type:[['ستوديو','استوديو','studio'],['فيلا','villa','فيلا مستقلة','detached villa'],['دوبلكس','duplex'],['بنتهاوس','penthouse'],['شقة','شقق','apartment','flat']],
  status:[['available','متاح','متاحة','أفيلابل'],['reserved','محجوز','محجوزة'],['sold','مباع','مباعة','سولد'],['rented','مؤجر','مؤجرة'],['unavailable','not available','غير متاح','غير متاحة','غير المتاح','غير المتاحة','مش متاح','مش متاحة'],['archived','مؤرشف']],
};
const aliases=new Map(Object.entries(groups).map(([field,sets])=>[field,new Map(sets.flatMap(set=>set.map(word=>[nk(word),nk(set[0])] as const)))]));
function aliasKey(field:Field,text:string){
  if(field==='project')return projectKey(text);
  if(field==='phase')return phaseTokens(text).join(' ');
  if(field==='group')return groupMention(text)??text;
  if(field==='status')text=text.replace(/^ال(?=\p{Script=Arabic}{3})/u,'');
  return aliases.get(field)?.get(text)??text;
}
function tokens(text:string){return nk(text).match(/[\p{L}\p{N}]+/gu)?.join(' ')??'';}
function trigrams(text:string){
  const grams=new Set<string>();
  for(let i=0;i+3<=text.length;i++)grams.add(text.slice(i,i+3));
  return grams;
}
function jaccard(a:Set<string>,b:Set<string>){
  let common=0;
  for(const gram of a)if(b.has(gram))common++;
  return common/(a.size+b.size-common||1);
}
/** Fast owner-data test (no per-unit regex building): names/notes/addresses compared after nk() normalisation,
 *  phones compared on digits only (so «010 1234 5678» still matches), and any 10+ digit run is treated as a phone. */
const digitsOnly=(x:string)=>latinDigits(x).replace(/\D/g,'');
function containsSecret(text:string,texts:string[],phones:string[]){
  if(/(?:\d[\s().-]*){10,}/.test(latinDigits(text)))return true;
  const normalized=nk(text),digits=digitsOnly(text);
  return texts.some(x=>{const t=nk(x);return t.length>=3&&normalized.includes(t);})
    ||(digits.length>=7&&phones.some(x=>{const d=digitsOnly(String(x));return d.length>=7&&digits.includes(d);}));
}
export class ValueIndex {
  private readonly entries;
  private readonly catalog:Property[];
  constructor(catalog:readonly Property[], private embedder?:Embedder){
    this.catalog=[...catalog];
    const counts=new Map<string,SheetValue>();
    for(const p of catalog)for(const field of fields){
      const group=field==='group'?addressGroup(p):undefined;
      const value=field==='group'?(group===undefined?undefined:String(group)):(field==='service'?serviceOf(p):p[field])?.trim();
      // Cheap per-unit secret test (the regex redaction here ran ~13,000 times per index build: ~13 s).
      if(!value||value.length>200||/[\r\n]/.test(value))continue;
      if(containsSecret(value,[p.ownerName,p.privateNotes??'',field==='group'?'':p.address??''],[p.ownerPhone]))continue;
      const key=field+'\0'+value;
      const entry=counts.get(key);
      if(entry)entry.count++;
      else counts.set(key,{field,value,count:1});
    }
    this.entries=[...counts.values()].map(hit=>{
      const text=tokens(hit.value);
      return {hit,text,alias:aliasKey(hit.field,text),grams:trigrams(text)};
    });
  }
  // Owner secrets of the whole catalog, lowercased once: a cheap «contains» test replaces running the regex redaction
  // over all ~1300 units for every value on every message (that cost ~24 s per message).
  private hasSecret(text:string){return containsSecret(text,this.catalog.flatMap(p=>[p.ownerName,p.privateNotes??'',p.address??'']),this.catalog.map(p=>p.ownerPhone));}
  // Value texts and their vectors are computed once per index (the catalog snapshot), not per message.
  private denseValues?:Promise<{hit:SheetValue;vector:number[]}[]>;
  private valueVectors(){
    return this.denseValues??=(async()=>{
      const candidates=this.entries.flatMap(({hit})=>{
        if(!['view','finishing','type','service'].includes(hit.field)||this.hasSecret(hit.value))return [];
        const value=publicEmbeddingQuery(hit.value);
        return value?[{hit,value}]:[];
      });
      const out:{hit:SheetValue;vector:number[]}[]=[];
      for(let start=0;start<candidates.length;start+=256){
        const batch=candidates.slice(start,start+256);
        const vectors=await this.embedder!.embed(batch.map(({value})=>value));
        if(vectors.length!==batch.length)throw new Error('invalid-value-vectors');
        vectors.forEach((vector,index)=>out.push({hit:batch[index]!.hit,vector}));
      }
      return out;
    })().catch(error=>{this.denseValues=undefined;throw error;});
  }
  canonical(field:Field,value:string){
    const text=tokens(value);
    const candidates=this.entries.filter(entry=>entry.hit.field===field);
    return candidates.find(entry=>entry.text===text)?.hit.value
      ??candidates.filter(entry=>entry.alias===aliasKey(field,text)).sort((a,b)=>b.hit.count-a.hit.count)[0]?.hit.value;
  }
  async retrieveValues(message:string,role:Role):Promise<SheetValue[]>{
    if(this.hasSecret(message))message=redactOwnerData(message,this.catalog);
    const rewritten=rewriteRetrievalQuery(message);
    const group=groupMention(message)??groupMention(rewritten);
    const words=tokens(message).split(' ').slice(0,250);
    const phrases=new Set<string>();
    for(const variant of [words,tokens(rewritten).split(' ').slice(0,250)]){
      for(let i=0;i<variant.length;i++)for(let n=1;n<=3&&i+n<=variant.length;n++)phrases.add(variant.slice(i,i+n).join(' '));
    }
    const grams=[...phrases].map(phrase=>trigrams(phrase));
    // A recognized multiword status takes precedence over statuses inside it.
    const statuses=new Set<string>();
    const statusAliases=aliases.get('status')!;
    for(let i=0;i<words.length;i++){
      for(let n=Math.min(3,words.length-i);n>0;n--){
        const key=aliasKey('status',words.slice(i,i+n).join(' '));
        if(!statusAliases.has(key))continue;
        statuses.add(key);
        i+=n-1;
        break;
      }
    }
    const keys=new Map(fields.map(field=>[field,new Set([...phrases].map(phrase=>aliasKey(field,phrase)))]));
    const dense=new Map<SheetValue,number>();
    const safeQuery=publicEmbeddingQuery(rewritten);
    if(this.embedder&&safeQuery){
      try{
        // Semantic value matching is a bonus over the instant lexical match: never let a slow embeddings call hold the reply.
        const timeout=new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('value-embedding-timeout')),800).unref?.());
        const [[query],values]=await Promise.race([Promise.all([this.embedder.embed([safeQuery]),this.valueVectors()]),timeout]);
        if(!query)throw new Error('invalid-query-vector');
        for(const {hit,vector} of values){const similarity=cosine(query,vector);if(similarity>=0.6)dense.set(hit,similarity);}
      }catch{dense.clear();}
    }
    const hits=this.entries.flatMap(({hit,text,alias,grams:valueGrams})=>{
      if(hit.field==='group')return group!==undefined&&Number(latinDigits(group))===Number(hit.value)?[{hit:{...hit,value:group},score:3}]:[];
      if(role!=='director'&&(hit.field==='source'||hit.field==='team'))return [];
      if(hit.field==='status'&&statuses.size&&!statuses.has(alias))return [];
      const lexical=phrases.has(text)?2:keys.get(hit.field)!.has(alias)?1.5:
        grams.reduce((best,g)=>Math.max(best,jaccard(g,valueGrams)),0);
      const score=Math.max(lexical,dense.get(hit)??0);
      return score>=0.6?[{hit,score}]:[];
    });
    return hits.sort((a,b)=>b.score-a.score||b.hit.value.length-a.hit.value.length||b.hit.count-a.hit.count)
      .slice(0,11).map(({hit})=>({...hit}));
  }
}
export function sheetValuesPrompt(hits:SheetValue[]){
  return hits.length?'\nSheet values matched in this message (use these exact spellings and fields in tool filters):\n'
    +hits.map(hit=>JSON.stringify(hit)).join('\n'):'';
}
