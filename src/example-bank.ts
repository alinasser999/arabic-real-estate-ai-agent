import type {Database} from './db.js';
import data from './example-bank.json' with {type:'json'};
import {bm25,terms} from './bm25.js';
import type {Embedder} from './knowledge.js';
import {cosine,diversify,fuse} from './retrieval-ranking.js';
import {publicEmbeddingQuery,rewriteRetrievalQuery} from './retrieval-query.js';
import {unitCodeMentions} from './intent-routing.js';
import {sanitize} from './security.js';

interface Example {
  q:string;
  tool:string|null;
  args:Record<string,unknown>;
  note:string;
}
const staticExamples:Example[]=[...data,
  {q:'عايز شقة في مجموعة 86',tool:'search_properties',args:{group:'86',type:'شقة'},note:'Use the numeric group as written by the employee.'},
  {q:'كام وحدة في مجموعه ٨٦',tool:'query_inventory',args:{filters:[{field:'group',op:'eq',value:86}],metrics:[{op:'count'}]},note:'Count across statuses unless an explicit status is requested.'},
  {q:'المجموعات اللي فيها 77 متر في B8',tool:'query_inventory',args:{filters:[{field:'phase',op:'eq',value:'B8'},{field:'area',op:'eq',value:77}],distinct:'group'},note:'Distinct group results include counts.'}
];
export function replaceExampleCodes(value:string,codes:string[]){
  let result=value;
  for(const code of new Set([...codes,...unitCodeMentions(value)])){
    const escaped=code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/[-\s]+/g,'[-\\s]*');
    result=result.replace(new RegExp('(?<![\\p{L}\\d])'+escaped+'(?![\\p{L}\\d])','giu'),'<الكود>');
  }
  return result;
}
const staticExampleVectors=new WeakMap<Embedder,Promise<number[][]>>();
function embedStaticExamples(embedder:Embedder){
  let pending=staticExampleVectors.get(embedder);
  if(!pending){
    pending=embedder.embed(staticExamples.map(example=>example.q)).then(vectors=>{
      if(vectors.length!==staticExamples.length)throw new Error('invalid-example-vectors');
      return vectors;
    }).catch(error=>{staticExampleVectors.delete(embedder);throw error;});
    staticExampleVectors.set(embedder,pending);
  }
  return pending;
}
export async function warmExamples(embedder?:Embedder){
  if(embedder)await embedStaticExamples(embedder);
}
export async function retrieveExamples(message:string,embedder?:Embedder,db?:Database):Promise<Example[]>{
  const learned=await db?.query<Pick<Example,'q'|'tool'>&{args:string}>('SELECT q,tool,args FROM learned_examples ORDER BY created_at DESC LIMIT 200')
    .catch((error:unknown)=>{
      if((error as {code?:string}).code==='42P01'||/no such table: learned_examples/i.test(String(error)))return [];
      throw error;
    });
  const reviewed=(learned??[]).flatMap(example=>{
    if(!staticExamples.some(entry=>entry.tool===example.tool))return [];
    const publicText=publicEmbeddingQuery(example.q);
    if(!publicText)return [];
    const q=rewriteRetrievalQuery(example.q).replace(/[<>]/g,'')===publicText?example.q:publicText;
    let args:Example['args']={};
    try{
      const stored:unknown=JSON.parse(example.args);
      if(stored&&typeof stored==='object'&&'code' in stored&&stored.code==='<الكود>')args={code:stored.code};
    }catch{/* Use the public example text if the legacy arguments are malformed. */}
    return [{q,tool:example.tool,args,note:'Reviewed example for tool selection.'}];
  });
  const examples=[...reviewed,...staticExamples];
  const tokens=examples.map(example=>terms(rewriteRetrievalQuery(example.q)));
  const raw=sanitize(message).slice(0,2000);
  const query=rewriteRetrievalQuery(raw);
  const lexicalQuery=unitCodeMentions(raw).length?query+' الكود':query;
  const lexical=bm25(lexicalQuery,tokens).filter(hit=>hit.score>0).sort((a,b)=>b.score-a.score)
    .map(hit=>hit.index);
  const safeQuery=publicEmbeddingQuery(lexicalQuery);
  if(embedder&&safeQuery)try{
    // Dense rerank is optional: a slow embeddings call must not delay the reply, lexical ranking is used instead.
    const timeout=new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error('example-embedding-timeout')),800).unref?.());
    const [[input,...reviewedVectors],staticVectors]=await Promise.race([
      Promise.all([embedder.embed([safeQuery,...reviewed.map(example=>example.q)]),embedStaticExamples(embedder)]),
      timeout,
    ]);
    const vectors=[...reviewedVectors,...staticVectors];
    if(!input||vectors.length!==examples.length||vectors.some(vector=>vector.length!==input.length))throw new Error('invalid-example-vectors');
    const dense=vectors.map((vector,index)=>({index,score:cosine(input,vector)}))
      .filter(hit=>hit.score>=0.6).sort((a,b)=>b.score-a.score).map(hit=>hit.index);
    return diversify(fuse(lexical,dense),vectors,input,tokens,4).map(hit=>examples[hit.index]!);
  }catch{/* Use the lexical ranking when embeddings are unavailable. */}
  return diversify(fuse(lexical),[],[],tokens,4).map(hit=>examples[hit.index]!);
}
export function examplesPrompt(examples:Example[]){
  return examples.length?'\nSimilar solved examples (pattern only, never copy values):\n'
    +examples.map(example=>JSON.stringify(example)).join('\n'):'';
}
