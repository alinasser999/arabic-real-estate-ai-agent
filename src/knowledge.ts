import {nk} from './sheet-text.js';
import {bm25,terms} from './bm25.js';
import type {Config} from './config.js';
export {terms} from './bm25.js';
import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {Store} from './store.js';
import {isAdmin,UserError,type Employee,type Property} from './types.js';
import {fingerprint,redactOwnerData,sanitize} from './security.js';
import {publicEmbeddingQuery,rewriteRetrievalQuery} from './retrieval-query.js';
import {cosine,diversify,fuse} from './retrieval-ranking.js';
export {cosine} from './retrieval-ranking.js';

export const documentSchema=z.object({id:z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),title:z.string().min(3).max(180),kind:z.enum(['domain','company']),audience:z.enum(['all','management']),source:z.string().min(3).max(500).refine(s=>/^(manual:|https:\/\/|file:)/.test(s),'Use a source reference, not an executable URL'),text:z.string().min(30).max(100000),expiresAt:z.number().positive().optional(),demo:z.boolean().optional()}).strict();
export type KnowledgeDocument=z.infer<typeof documentSchema>;
export interface Embedder{id:string;embed(texts:string[]):Promise<number[][]>}
export interface KnowledgeHit{citation:string;chunkId:string;documentId:string;revisionId:string;title:string;source:string;kind:string;text:string;demo:boolean;score:number}
type Row={id:string;revision_id:string;document_id:string;title:string;kind:string;audience:string;source:string;content:string;vector:string;demo:number;embedding_model:string};
export function isGroupOriginQuery(s:string){
 const text=nk(s);
 return /(?:مجموعه|جروب|group)\s*\d+.*(?:تخصيص|ريسيل|مصطفي|اعاده بيع)/iu.test(text)
  &&/(?:ولا|طلعت|طالعه|تبع|اصل|هل|[؟?])/u.test(text);
}
const legacyKnowledgeQuery=(s:string)=>isGroupOriginQuery(s)||/يعني|ايه هو|إيه هو|ايه الفرق|إيه الفرق|الفرق بين|اشرح|شرح|معني|معنى|سياس[ةه]|قواعد|اجراء|إجراء|شروط الشرك[ةه]|(?:ما|ايه|إيه)\s+شروط(?:\s|$|[؟?])|طريقة الشغل|شغل الشرك[ةه]|what is|what are|explain|policy|procedure|how does|(?:شكل|أعمدة|الأعمدة)\s+.*(?:الشيت|ملف\s*(?:الإكسل|الاكسل))|(?:هو|هل|ما|ايه|إيه)\s+.*(?:جوجل\s*شيت|google\s*sheets?|ملف\s*(?:الإكسل|الاكسل))/i.test(s);
export function isKnowledgeQuery(text:string){
 const rewritten=rewriteRetrievalQuery(text);
 return legacyKnowledgeQuery(text)||/^(?:يعني\s+ايه|اشرح)\s/u.test(rewritten)
  || /^ازاي\s+.*(?:بحث|ابحث|ادور|ضيف|اضيف|اضاف|عدل|اعدل|تعديل|صور|تقرير|شيت)(?!\p{L})/u.test(rewritten);
}
export function splitDocument(raw:string):string[]{
 const normalized=raw.replace(/\r\n/g,'\n').trim();
 if(normalized.length<=800&&!/^#{1,6}\s/mu.test(normalized))return normalized?[normalized]:[];

 type Passage={path:string;text:string;paragraph:boolean};
 const passages:Passage[]=[];
 const headings:{level:number;text:string}[]=[];
 let path='';
 for(const block of normalized.split(/\n\s*\n|\n(?=#{1,6}\s)/u)){
  let paragraph=block.trim();
  const heading=/^(#{1,6})\s+([^\n]+)(?:\n|$)/u.exec(paragraph);
  if(heading){
   const level=heading[1]!.length;
   while(headings.length&&headings.at(-1)!.level>=level)headings.pop();
   headings.push({level,text:heading[2]!.trim()});
   path=headings.map(item=>item.text).join(' > ').slice(0,200);
   paragraph=paragraph.slice(heading[0].length).trim();
  }
  let first=true;
  for(const sentence of paragraph.split(/(?<=[.!؟?])\s+|\n+/u)){
   let remaining=sentence.trim();
   while(remaining){
    const boundary=remaining.length>450?remaining.lastIndexOf(' ',450):-1;
    const end=boundary>0?boundary:450;
    passages.push({path,text:remaining.slice(0,end).trim(),paragraph:first});
    first=false;
    remaining=remaining.slice(end).trim();
   }
  }
 }

 function append(chunk:string,priorPath:string,passage:Passage){
  const heading=passage.path!==priorPath&&passage.path;
  const separator=chunk?(passage.paragraph||heading?'\n\n':' '):'';
  return chunk+separator+(heading?heading+'\n':'')+passage.text;
 }
 const chunks:string[]=[];
 for(let start=0;start<passages.length;){
  let chunk='', headingBreak=0, paragraphBreak=0, end=start;
  const rendered=new Map<number,string>();
  for(;end<passages.length;end++){
   const passage=passages[end]!;
   const priorPath=end>start?passages[end-1]!.path:'';
   if(chunk.length>=300){
    if(passage.path!==priorPath)headingBreak=end;
    else if(passage.paragraph)paragraphBreak=end;
   }
   const next=append(chunk,priorPath,passage);
   if(next.length>800)break;
   chunk=next;
   rendered.set(end+1,chunk);
  }
  const preferred=headingBreak||(end<passages.length?paragraphBreak:0);
  if(preferred&&passages.length-preferred>1)end=preferred;
  if(end<passages.length&&passages.length-end<=2){
   const lengthFrom=(offset:number)=>passages.slice(offset).reduce((text,item,index)=>
    append(text,index?passages[offset+index-1]!.path:'',item),'').length;
   while(end>start+2&&lengthFrom(end-1)<300&&(rendered.get(end-1)?.length??0)>=300)end--;
  }
  chunks.push(rendered.get(end)!);
  if(end===passages.length)break;
  const overlap=append(append('','',passages[end-1]!),passages[end-1]!.path,passages[end]!);
  start=end>start+1&&overlap.length<=800?end-1:end;
 }
 return chunks;
}
const validVector=(v:unknown):v is number[]=>Array.isArray(v)&&v.length>0&&v.every(n=>typeof n==='number'&&Number.isFinite(n))&&v.some(n=>n!==0);
function parseVector(serialized:string){
 try{
  const vector:unknown=JSON.parse(serialized);
  return validVector(vector)?vector:[];
 }catch{return [];}
}
// One eligible lexical ranking can pass. Dense-only hits need strong semantic evidence.
const MIN_FUSED_SCORE=1/72;
class HttpEmbeddings implements Embedder{
 constructor(private key:string,public id:string,private model:string,private endpoint:string,private transport:typeof fetch){}
 async embed(texts:string[]){
  const res=await this.transport(this.endpoint,{method:'POST',headers:{Authorization:`Bearer ${this.key}`,'Content-Type':'application/json'},body:JSON.stringify({model:this.model,input:texts,encoding_format:'float'}),signal:AbortSignal.timeout(5000)}).catch(()=>{throw new UserError('خدمة فهرسة المعرفة غير متاحة.');});
  if(!res.ok)throw new UserError('تعذر حساب تمثيل المعرفة؛ راجع إعدادات الخدمة.');
  const body=await res.json() as any;const rows=body.data;
  if(!Array.isArray(rows)||rows.length!==texts.length)throw new Error('invalid-embeddings');
  const vectors=new Array<number[]>(texts.length);for(const row of rows){if(!Number.isInteger(row.index)||row.index<0||row.index>=texts.length||vectors[row.index]||!validVector(row.embedding))throw new Error('invalid-embedding-index');vectors[row.index]=row.embedding;}
  if(vectors.some(v=>v.length!==vectors[0]!.length))throw new Error('embedding-dimension-mismatch');return vectors;
 }
}
export class OpenRouterEmbeddings extends HttpEmbeddings{
 constructor(key:string,model:string,transport:typeof fetch=fetch){
  super(key,model,model,'https://openrouter.ai/api/v1/embeddings',transport);
 }
}
export class OpenAIEmbeddings extends HttpEmbeddings{
 constructor(key:string,model='text-embedding-3-small',transport:typeof fetch=fetch){
  super(key,'openai:'+model,model,'https://api.openai.com/v1/embeddings',transport);
 }
}
export function configuredEmbedder(c:Config):Embedder|undefined{
 if(c.RAG_EMBEDDINGS_PROVIDER==='openrouter')return new OpenRouterEmbeddings(c.OPENROUTER_API_KEY!,c.RAG_EMBEDDINGS_MODEL);
 if(c.RAG_EMBEDDINGS_PROVIDER==='openai')return new OpenAIEmbeddings(c.OPENAI_API_KEY!,c.RAG_EMBEDDINGS_MODEL);
}

class CachedEmbeddings implements Embedder{
 private queue:Promise<unknown>=Promise.resolve();
 constructor(private store:Store,private provider:Embedder,private persist:boolean){}
 get id(){return this.provider.id;}
 embed(texts:string[]):Promise<number[][]>{
  const job=this.queue.then(()=>this.load(texts));
  this.queue=job.catch(()=>{});
  return job;
 }
 private async load(texts:string[]){
  const hashes=texts.map(text=>createHash('sha256').update(this.id+'\0'+text).digest('hex'));
  const vectors=new Map<string,number[]>();
  const unique=[...new Map(hashes.map((hash,index)=>[hash,texts[index]!] as const))];
  for(let start=0;start<unique.length;start+=128){
   const keys=unique.slice(start,start+128).map(([hash])=>hash);
   const slots=keys.map(()=>'?').join(',');
   const rows=await this.store.db.query<{hash:string;vector:string}>(
    `SELECT hash,vector FROM embedding_cache WHERE model=? AND hash IN (${slots})`,[this.id,...keys],
   );
   for(const row of rows){
    const vector=parseVector(row.vector);
    if(vector.length)vectors.set(row.hash,vector);
   }
  }
  const missing=unique.filter(([hash])=>!vectors.has(hash));
  for(let start=0;start<missing.length;start+=128){
   const entries=missing.slice(start,start+128);
   const batch=await this.provider.embed(entries.map(([,text])=>text));
   if(batch.length!==entries.length||batch.some(vector=>!validVector(vector)||vector.length!==batch[0]!.length))throw new Error('invalid-embeddings');
   for(const [i,[hash]] of entries.entries()){
    const vector=batch[i]!;
    if(this.persist)await this.store.db.query('INSERT INTO embedding_cache(hash,model,vector) VALUES(?,?,?) ON CONFLICT(hash) DO UPDATE SET model=excluded.model,vector=excluded.vector',[hash,this.id,JSON.stringify(vector)]);
    vectors.set(hash,vector);
   }
  }
  return hashes.map(hash=>vectors.get(hash)!);
 }
}

export class KnowledgePipeline{
 readonly embedder?:Embedder;
 constructor(public store:Store,embedder?:Embedder,private allowDemo=true,private allowReal=false,
  private options:{cacheWrites?:boolean;inventory?:()=>Promise<Property[]>}={}){
  if(embedder)this.embedder=new CachedEmbeddings(store,embedder,options.cacheWrites??true);
 }
 private async authorized(e:Employee){const [r]=await this.store.db.query<{active:number;role:string;permissions:string}>('SELECT active,role,permissions FROM employees WHERE id=?',[e.id]);if(!r?.active||r.role!==e.role||fingerprint(JSON.parse(r.permissions))!==fingerprint(e.permissions))throw new UserError('صلاحيات الوصول للمعرفة تغيرت.');}
 async publish(employee:Employee,raw:unknown,options:{replaceSeedRevisions?:boolean}={}){
  await this.authorized(employee);if(!isAdmin(employee))throw new UserError('اعتماد المعرفة للإدارة فقط.');const d=documentSchema.parse(raw);
  if(d.demo&&!this.allowDemo)throw new UserError('المعرفة التجريبية ممنوعة في بيئة الشركة.');
  if(!d.demo&&!this.allowReal)throw new UserError('المستندات الحقيقية تحتاج اعتماد خصوصية مزودي المعرفة والمحادثة أولًا.');
  if(d.expiresAt&&d.expiresAt<=this.store.now())throw new UserError('المستند منتهي الصلاحية.');
  const noPrivate=(text:string)=>{const normalized=text.replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)));return normalized.match(/[\s\S]{1,10000}/g)!.every(p=>sanitize(p)===p);};
  const containsSecret=(value:string)=>/(?:sk-or-v1-|sk-proj-|sk-)[A-Za-z0-9_-]{24,}|gsk_[A-Za-z0-9_-]{24,}|AIza[A-Za-z0-9_-]{30,}|(?:api[-_ ]?key|access[-_ ]?token|bot[-_ ]?token|password|secret)\s*[:=]\s*\S{12,}/i.test(value);
  const fields=[d.title,d.text,d.source];
  const privateLabel=/(?:عنوان (?:الوحدة|المالك)|ملاحظات خاصة|اسم المالك|owner address|private notes|owner name)\s*[:=：]\s*\S/iu;
  const inventory=await this.options.inventory?.()??[];
  const containsInventoryData=(value:string)=>(value.match(/[\s\S]{1,10000}/g)??[])
   .some(part=>redactOwnerData(part,inventory)!==sanitize(part));
  if(fields.some(value=>!noPrivate(value)||containsSecret(value)||privateLabel.test(value)||containsInventoryData(value))||/docs\.google\.com|drive\.google\.com|(?:token|secret|api_key)=/i.test(d.source))throw new UserError('المعرفة لا تقبل بيانات اتصال أو أسرارًا تشغيلية أو روابط شيت خاصة؛ استخدم مسار البيانات المحمي.');
  await this.store.db.query('INSERT INTO kb_documents(id,active_version,revoked) VALUES(?,NULL,0) ON CONFLICT(id) DO NOTHING',[d.id]);
  const [previous]=await this.store.db.query<{active_version:string|null;revoked:number}>('SELECT active_version,revoked FROM kb_documents WHERE id=?',[d.id]);
  const chunks=splitDocument(/^#{1,6}\s/mu.test(d.text)?'# '+d.title+'\n\n'+d.text:d.text);
  const vectors:number[][]=[];
  if(this.embedder)try{
   for(let i=0;i<chunks.length;i+=16)vectors.push(...await this.embedder.embed(chunks.slice(i,i+16)));
  }catch(error){
   if(previous?.active_version&&!previous.revoked)throw error;
   vectors.length=0;
  }
  return this.store.db.transaction(async()=>{
  await this.authorized(employee);
  const revision=randomUUID();
  await this.store.db.query('INSERT INTO kb_revisions(id,document_id,title,kind,audience,source,expires_at,demo,approved_by,approved_at,embedding_model) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[revision,d.id,d.title,d.kind,d.audience,d.source,d.expiresAt??null,d.demo?1:0,employee.id,this.store.now(),vectors.length?this.embedder!.id:'lexical']);
  for(const [ordinal,content]of chunks.entries())await this.store.db.query('INSERT INTO kb_chunks(id,revision_id,ordinal,content,vector) VALUES(?,?,?,?,?)',[randomUUID(),revision,ordinal,content,JSON.stringify(vectors[ordinal]??[])]);
  await this.store.audit(employee.id,'knowledge','publish',d.id,{revision,chunks:chunks.length,audience:d.audience,kind:d.kind},'intent',revision);
  await this.authorized(employee);
  const activated=await this.store.db.query('UPDATE kb_documents SET active_version=?,revoked=0 WHERE id=? AND revoked=? AND (active_version=? OR (active_version IS NULL AND ? IS NULL)) RETURNING id',[revision,d.id,previous?.revoked??0,previous?.active_version??null,previous?.active_version??null]);
  if(!activated.length)throw new UserError('المعرفة تغيرت أثناء النشر؛ راجع النسخة الحالية.');
  if(options.replaceSeedRevisions){
   const retired='SELECT id FROM kb_revisions WHERE document_id=? AND source=? AND id<>?';
   const args=[d.id,d.source,revision];
   await this.store.db.query(`DELETE FROM kb_chunks WHERE revision_id IN (${retired})`,args);
   await this.store.db.query(`DELETE FROM kb_revisions WHERE id IN (${retired})`,args);
  }
  await this.store.audit(employee.id,'knowledge','publish',d.id,{revision},'committed',revision);
  return {documentId:d.id,revision,chunks:chunks.length};
  });
 }
 async revoke(e:Employee,id:string){await this.authorized(e);if(!isAdmin(e))throw new UserError('غير مسموح.');await this.store.audit(e.id,'knowledge','revoke',id,{},'intent');await this.store.db.query('UPDATE kb_documents SET revoked=1 WHERE id=?',[id]);await this.store.audit(e.id,'knowledge','revoke',id,{});}
 private async rows(e:Employee):Promise<Row[]>{
  await this.authorized(e);
  return this.store.db.query<Row>(`SELECT c.*,r.document_id,r.title,r.kind,r.audience,r.source,r.demo,r.embedding_model FROM kb_chunks c JOIN kb_revisions r ON r.id=c.revision_id JOIN kb_documents d ON d.id=r.document_id AND d.active_version=r.id WHERE d.revoked=0 AND (r.expires_at IS NULL OR r.expires_at>?) AND (?=1 OR r.audience='all') AND (?=1 OR r.demo=0) AND (?=1 OR r.demo=1)`,[this.store.now(),isAdmin(e)?1:0,this.allowDemo?1:0,this.allowReal?1:0]);
 }
 async search(e:Employee,query:string):Promise<KnowledgeHit[]>{
  let rows=await this.rows(e);
  if(/الشرك[ةه]|شركتنا|the leader|company|our policy/i.test(query))rows=rows.filter(r=>r.kind==='company');
  if(!rows.length)return [];
  const text=rewriteRetrievalQuery(query);
  const q=new Set(terms(text));if(!q.size)return [];
  const tokens=rows.map(r=>terms(rewriteRetrievalQuery(r.title+' '+r.content)));
  const lexical=bm25(text,tokens).flatMap(({index,score,matches})=>{
   const r=rows[index]!;
   const headingTerms=terms(rewriteRetrievalQuery(r.content.split('\n')[0]??r.title));
   const headingMatches=headingTerms.filter(term=>q.has(term)).length;
   return score>0&&(matches>=Math.min(2,q.size)||headingMatches>0)?[{index,score:score+0.8*headingMatches}]:[];
  }).sort((a,b)=>b.score-a.score);
  let dense:{index:number;score:number}[]=[];
  let queryVector:number[]=[];
  const vectors=rows.map(r=>r.embedding_model===this.embedder?.id?parseVector(r.vector):[]);
  if(this.embedder&&rows.some(r=>r.embedding_model===this.embedder!.id&&r.vector!=='[]'))try{
   const safeQuery=publicEmbeddingQuery(text);
   if(safeQuery){
    const [vector]=await this.embedder.embed([safeQuery]);
    if(!validVector(vector))throw new Error('invalid-query-vector');
    queryVector=vector;
    const lexicalIndices=new Set(lexical.map(hit=>hit.index));
    dense=vectors.map((value,index)=>({index,score:cosine(vector,value)}))
     .filter(hit=>hit.score>=(lexicalIndices.has(hit.index)?0.6:0.76)).sort((a,b)=>b.score-a.score);
   }
  }catch{/* Lexical fallback, never fabricate an embedding. */}
  const ranked=fuse(lexical.map(hit=>hit.index),dense.map(hit=>hit.index));
  const fresh=new Set((await this.rows(e)).map(r=>r.id));
  return diversify(ranked.filter(([index,score])=>score>=MIN_FUSED_SCORE&&fresh.has(rows[index]!.id)),
   vectors,queryVector,tokens,3).map(({index,score})=>{
   const r=rows[index]!;
   return {citation:`[KB:${r.id}]`,chunkId:r.id,documentId:r.document_id,revisionId:r.revision_id,title:r.title,source:r.source,kind:r.kind,text:r.content,demo:!!r.demo,score};
  });
 }
 async validate(e:Employee,hits:Pick<KnowledgeHit,'chunkId'>[]){const rows=await this.rows(e);const valid=new Set(rows.map(r=>r.id));return hits.every(h=>valid.has(h.chunkId));}
 async snapshot(e:Employee,id:string){await this.authorized(e);if(!isAdmin(e))throw new UserError('غير مسموح.');const [row]=await this.store.db.query<{active_version:string|null;revoked:number}>('SELECT active_version,revoked FROM kb_documents WHERE id=?',[id]);return row??null;}
 ground(answer:string,hits:KnowledgeHit[]):string{
  if(!hits.length)return 'لا توجد معرفة معتمدة كافية للإجابة. اطلب من الإدارة إضافة مصدر موثوق؛ بيانات الوحدات تُراجع من الشيت مباشرة.';
  // Valid-looking citations alone do not prove a generated policy claim. Return
  // exact approved excerpts until claim-level synthesis has its own acceptance gate.
  return 'من المصادر المعتمدة المتاحة:\n'+hits.slice(0,3).map(h=>`${h.demo?'[مثال تجريبي] ':''}${h.title}: ${h.text}\n${h.citation}`).join('\n\n');
 }
 sources(hits:KnowledgeHit[]){return hits.length?'\n\nالمصادر:\n'+hits.map(h=>`${h.citation} ${h.title}${h.demo?' — مثال تجريبي':''} — ${h.source}`).join('\n'):'';}
 async list(e:Employee){await this.authorized(e);if(!isAdmin(e))throw new UserError('غير مسموح.');return this.store.db.query('SELECT d.id,d.revoked,r.title,r.source,r.audience,r.approved_at,r.expires_at FROM kb_documents d LEFT JOIN kb_revisions r ON r.id=d.active_version ORDER BY d.id');}
}
