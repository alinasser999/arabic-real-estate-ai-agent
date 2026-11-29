import {bm25,terms} from './bm25.js';
import {rewriteRetrievalQuery} from './retrieval-query.js';
import {authorizationStamp} from './security.js';
import type {Store} from './store.js';
import type {Context} from './tools.js';

export const searchMemoryKey=(ctx:Context)=>`search-memory:${ctx.employee.id}:${ctx.channel}:${ctx.chatId}`;
const filterFields=['group','floors','finishing','cash','areas','furnished','project','transaction',
  'rentPeriod','minPrice','maxPrice','maxPriceExclusive','minArea','maxArea','maxAreaExclusive',
  'exactArea','bedrooms','bathrooms','type','phase','view','hasView','hasGarden','rentKind','status'];
type Search = {filters:Record<string,unknown>;codes:string[];time:number;auth:string;incomplete?:boolean};

async function read(store:Store,ctx:Context):Promise<Search[]>{
  const [row]=await store.db.query<{value:string}>('SELECT value FROM settings WHERE key=?',[searchMemoryKey(ctx)]);
  return row?JSON.parse(row.value) as Search[]:[];
}

export async function saveSearch(store:Store,ctx:Context,filters:Record<string,unknown>,codes:string[],clean:(text:string)=>string){
  const auth=authorizationStamp(ctx.employee);
  const safeFilters=Object.fromEntries(filterFields.flatMap(key=>{
    const value=filters[key];
    if(value===undefined || typeof value==='string'&&clean(value)!==value)return [];
    return [[key,value]];
  }));
  const incomplete=Object.entries(filters).some(([key,value])=>value!==undefined&&!(key in safeFilters));
  await store.db.transaction(async db=>{
    const previous=(await read(store,ctx)).filter(search=>search.auth===auth);
    const search={filters:safeFilters,codes:codes.filter(code=>clean(code)===code),time:store.now(),auth,incomplete};
    await db.query('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      [searchMemoryKey(ctx),JSON.stringify([search,...previous].slice(0,20))]);
  });
}

const reference=/اللي\s+(?:بعتهالي|بعتها لي|بعتلي|فاتت|فات|قبل كده)|(?:زي|نفس)\s+(?:اللي|البحث)|like (?:the last|the one)|(?:last|previous) search|sent (?:me|yesterday)/iu;
const cairoDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',dateStyle:'short'});

export async function recallSearch(store:Store,ctx:Context,message:string) {
  if(!reference.test(message))return;
  const query=rewriteRetrievalQuery(message);
  const priorDay=/امبارح|مبارح|امس|yesterday/iu.test(query);
  const date=cairoDate.format(store.now()-86_400_000);
  const auth=authorizationStamp(ctx.employee);
  const phases=query.match(/(?<![\p{L}\d])b\d{1,3}(?![\p{L}\d])/giu)??[];
  const searches=(await read(store,ctx)).filter(search=>search.auth===auth
    &&(!priorDay||cairoDate.format(search.time)===date)
    &&phases.every(phase=>terms(String(search.filters.phase??'')).includes(phase)));
  const documents=searches.map(({filters,codes})=>terms(rewriteRetrievalQuery([
    ...Object.values(filters).flat(),...codes,
  ].join(' '))));
  const originalCriteria=query.replace(/(?:بس|لكن|but)\s+(?:ايجار|بيع|كاش)(?!\p{L}).*/u,'');
  const ranked=bm25(originalCriteria,documents).sort((a,b)=>b.score-a.score||a.index-b.index);
  return searches[ranked[0]?.index??0];
}

export function searchReference(message:string){
  const q=rewriteRetrievalQuery(message);
  if(/(?:فالشيت|في\s+الشيت|ف\s+الشيت|كل\s+الوحدات)/u.test(q)&&!/نفس\s+(?:الشروط|المواصفات|الفلتر)/u.test(q))return false;
  return reference.test(message)
    &&/^(?:(?:طب|طيب)\s+)?(?:زي|نفس|like |(?:ابعت|وريني|هات|فين)\s+|(?:الشقه|الوحده|الفيلا)\s+|the (?:one|unit|apartment)|(?:last|previous) search)/iu.test(q);
}
