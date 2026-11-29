import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createDemo,type TestSystem} from '../src/testing.js';
import {retrieveExamples} from '../src/example-bank.js';
import {isKnowledgeQuery,KnowledgePipeline,OpenAIEmbeddings} from '../src/knowledge.js';
import {loadConfig} from '../src/config.js';
import {normalizePropertyValues} from '../src/tools.js';
import {seedKnowledge} from '../scripts/seed-knowledge.js';
import {evaluateRetrieval} from '../evals/rag-cases.js';
import {rewriteRetrievalQuery} from '../src/retrieval-query.js';
import {splitDocument} from '../src/knowledge.js';
import {diversify} from '../src/retrieval-ranking.js';
import {recallSearch} from '../src/search-memory.js';

describe('retrieval over demo inventory',()=>{
  let system:TestSystem;
  beforeEach(async()=>{system=await createDemo();});
  afterEach(async()=>{await system.close();});

  async function enrich(){
    await system.manualEdit('M-01',{phase:'B12',type:'استوديو',finishing:'تشطيبات خاصة',service:'إيجار مفروش',
      source:'المصدر التجريبي',team:'فريق التجربة',privateNotes:'ملاحظات: علامة داخلية سرية؛المصدر: اسم مزيف',
      notes:'نص ملاحظات تجريبي',ownerName:'مالك حقل خاص',address:'عنوان حقل خاص'});
    await system.manualEdit('M-02',{phase:'B10',type:'فيلا مستقلة',finishing:'تشطيب الشركة',service:'بيع قسط',status:'unavailable'});
    await system.manualEdit('M-03',{project:'NouR',phase:'المجموعة ٤',finishing:'سوبر لوكس',status:'reserved'});
    await system.manualEdit('M-04',{project:'Southmeed',finishing:'ألترا لوكس'});
  }

  it('meets retrieval targets on the shared multilingual demo benchmark',async()=>{
    await enrich();
    await system.manualEdit('M-04',{view:'Garden'});
    const concepts={id:'demo-value-concepts-v1',embed:async(texts:string[])=>texts.map(text=>{
      if(/^(?:حديقه|علي حديقه|اطلاله علي خضره)$/u.test(text))return [1,0,0];
      if(/^(?:تشطيب فاخر|سوبر لوكس|فاخر تشطيب)$/u.test(text))return [0,1,0];
      return [0,0,1];
    })};
    const semantic=new KnowledgePipeline(system.store,concepts);
    system.tools.knowledge=semantic;
    const kb=new KnowledgePipeline(system.store);
    const admin=await system.store.employee({channel:'mock',userId:'100'});
    const broker=await system.store.employee({channel:'mock',userId:'101'});
    await seedKnowledge(kb,admin,true);
    const metrics=await evaluateRetrieval({
      values:query=>system.tools.retrieveValues(query,'broker'),
      examples:query=>retrieveExamples(query,undefined,system.db),
      knowledge:query=>kb.search(broker,query),
    });
    console.info('Demo RAG metrics',JSON.stringify(metrics));
    expect(metrics.value.recall).toBeGreaterThanOrEqual(0.95);
    expect(metrics.example.recall).toBeGreaterThanOrEqual(0.95);
    expect(metrics.kb.recall).toBeGreaterThanOrEqual(0.90);
    expect(metrics.abstention.correct).toBe(metrics.abstention.queries);
  });

  it('caches semantic value matches and keeps private inventory data out of embedding payloads',async()=>{
    await enrich();
    await system.manualEdit('M-04',{view:'Garden'});
    const embed=vi.fn(async(texts:string[])=>texts.map(text=>/حديقه/u.test(text)?[1,0,0]:
      /فاخر|سوبر لوكس/u.test(text)?[0,1,0]:[0,0,1]));
    system.tools.knowledge=new KnowledgePipeline(system.store,{id:'value-cache-demo',embed});
    const query='على الحديقة، مالك حقل خاص، عنوان حقل خاص، 01012345678';
    const hits=await system.tools.retrieveValues(query,'broker');
    expect(hits).toContainEqual(expect.objectContaining({field:'view',value:'Garden'}));
    expect(await system.tools.retrieveValues('تشطيب فاخر','broker')).toContainEqual(
      expect.objectContaining({field:'finishing',value:'سوبر لوكس'}),
    );
    const count=embed.mock.calls.length;
    system.tools.knowledge=new KnowledgePipeline(system.store,{id:'value-cache-demo',embed});
    await system.tools.retrieveValues(query,'broker');
    expect(embed).toHaveBeenCalledTimes(count);
    expect(JSON.stringify(embed.mock.calls)).not.toMatch(/مالك|عنوان|خاصه|01012345678|علامة داخلية|المصدر التجريبي/u);
  });

  it('recalls yesterday’s matching phase and refines only that employee’s search',async()=>{
    const now=Date.UTC(2026,0,20,12);
    system.store.now=()=>now-86_400_000;
    await system.manualEdit('M-01',{phase:'B12',area:166,service:'بيع كاش',status:'available'});
    await system.manualEdit('M-02',{phase:'B12',area:166,service:'إيجار مفروش',status:'available'});
    await system.tool('101','search_properties',{phase:'B12',exactArea:166,transaction:'sale'});
    system.store.now=()=>now;
    await system.tool('101','search_properties',{phase:'B10',exactArea:99,transaction:'sale'});
    await system.drain();
    expect((await system.say('101','الشقة اللي بعتهالي امبارح في B12')).join(' ')).toContain('M-01');
    expect((await system.say('102','الشقة اللي بعتهالي امبارح في B12')).join(' ')).not.toContain('M-01');
    const employee=await system.store.employee({channel:'mock',userId:'101'});
    const context={employee,channel:'mock' as const,userId:'101',chatId:'101',inputText:'',emit:async()=>{}};
    expect(await recallSearch(system.store,context,'زي اللي فاتت في B12 بس إيجار')).toMatchObject({codes:['M-01']});
    expect((await system.say('101','زي اللي فاتت في B12 بس إيجار')).join(' ')).toContain('M-02');
    for(let index=0;index<21;index++){
      await system.tool('101','search_properties',{phase:'B12',exactArea:166,transaction:'rent'});
    }
    const [row]=await system.db.query<{value:string}>('SELECT value FROM settings WHERE key=?',['search-memory:e1:mock:101']);
    expect(JSON.parse(row!.value)).toHaveLength(20);
  });

  it('replaces seed revisions and abstains without asking a model to answer',async()=>{
    const kb=new KnowledgePipeline(system.store);
    system.tools.knowledge=kb;
    const admin=await system.store.employee({channel:'mock',userId:'100'});
    const broker=await system.store.employee({channel:'mock',userId:'101'});
    await seedKnowledge(kb,admin,true);
    const old=await kb.search(broker,'what is a twin house');
    expect(old.length).toBeGreaterThan(0);
    await seedKnowledge(kb,admin,true);
    expect(await kb.validate(broker,old)).toBe(false);
    expect(await system.db.query('SELECT id FROM kb_revisions')).toHaveLength(3);
    expect((await system.say('101','ya3ni eh موصل فائق؟')).join(' ')).toContain('لا توجد معرفة معتمدة');
    expect(system.modelInputs).toHaveLength(0);
  });

  it('recalls categorical values from messy Egyptian queries and refreshes after edits',async()=>{
    await enrich();
    const cases=[
      ['في مدينتى؟','project','Madinaty'],['عاوز مدِينتي','project','Madinaty'],
      ['فين Madinaty','project','Madinaty'],['ممكن madinat','project','Madinaty'],
      ['شوفلي نور سيتي','project','NouR'],['في south med','project','Southmeed'],
      ['في madynty','project','Madinaty'],['داخل ساوثميد','project','Southmeed'],
      ['في B12 او b10','phase','B12'],['عايز b١٠ بس','phase','B10'],
      ['المجموعه ٤، في نور','phase','المجموعة ٤'],['عايز ستوديو','type','استوديو'],
      ['studio للايجار','type','استوديو'],['اي استوديو؟','type','استوديو'],
      ['في فيلا؟','type','فيلا مستقلة'],['فيه اپارتمنت apartment','type','apartment'],
      ['في تشطيب خاصه','finishing','تشطيبات خاصة'],['عاوز private','finishing','تشطيبات خاصة'],
      ['تشطيب الشركه؟','finishing','تشطيب الشركة'],['شركه بس','finishing','تشطيب الشركة'],
      ['انهى واحد super lux؟','finishing','سوبر لوكس'],['عايز الترا','finishing','ألترا لوكس'],
      ['ممكن إيجار مفروش؟','service','إيجار مفروش'],['هات بيع قسط مش كاش','service','بيع قسط'],
      ['هات اللي غير متاحة','status','unavailable'],['عايز المحجوزة واللي متاح','status','available'],
      ['لو محجوزه برضه','status','reserved'],['ويكون على الحدايق','view','على الحدائق'],
    ];
    for(const [query,field,value] of cases){
      const hits=await system.tools.retrieveValues(query!,'broker');
      expect(hits,query).toContainEqual(expect.objectContaining({field,value,count:expect.any(Number)}));
    }
    expect((await system.tools.retrieveValues('غير متاحة','broker')).filter(hit=>hit.field==='status').map(hit=>hit.value)).toEqual(['unavailable']);
    expect(await system.tools.retrieveValues('ستوديو','broker')).not.toContainEqual(expect.objectContaining({field:'type',value:'apartment'}));
    await system.manualEdit('M-01',{phase:'B99'});
    expect(await system.tools.retrieveValues('b99','broker')).toContainEqual({field:'phase',value:'B99',count:1});
    expect(await system.tools.retrieveValues('b12','broker')).not.toContainEqual(expect.objectContaining({field:'phase',value:'B12'}));
  });

  it('canonicalizes add-unit spellings against the demo snapshot',async()=>{
    await enrich();
    const catalog=await system.inventory.list();
    expect(normalizePropertyValues({type:'ستوديو',finishing:'private',phase:'b١٢'},catalog))
      .toMatchObject({type:'استوديو',finishing:'تشطيبات خاصة',phase:'B12'});
    expect(normalizePropertyValues({type:'فيلا',finishing:'شركه'},catalog))
      .toMatchObject({type:'فيلا مستقلة',finishing:'تشطيب الشركة'});
    expect(normalizePropertyValues({type:'studio'},catalog.filter(p=>p.type!=='استوديو')).type).toBe('studio');
  });

  it('keeps a studio as a studio when the tool receives an apartment guess',async()=>{
    await enrich();
    await system.say('100','ضيف شقة في سيليا، المالك محمد ورقمه 01012345678');
    await system.receive({id:'studio-photo',channel:'mock',userId:'100',chatId:'100',chatType:'private',text:'',photoId:'synthetic-photo'});
    system.engine.model={complete:async()=>({role:'assistant',content:null,tool_calls:[{
      id:'studio-draft',type:'function',function:{name:'create_property',arguments:JSON.stringify({
        project:'Madinaty',transaction:'sale',type:'شقة',address:'عنوان تجريبي جديد',area:70,price:2500000,status:'available',
        finishing:'private',paymentTerms:'بيع كاش',
      })},
    }]})};
    const reply=await system.say('100','ضيف ستوديو مدينتي ٧٠ متر تشطيب خاص بيع كاش');
    const pending=await system.pending('100');
    expect(pending,reply.join(' ')).toBeDefined();
    expect(JSON.parse(pending!.payload).next).toMatchObject({
      type:'استوديو',finishing:'تشطيبات خاصة',
    });
  });

  it('injects two bounded prompt blocks without private fields or example codes',async()=>{
    await enrich();
    const query='عاوز صور ستوديو مدينتي، المصدر التجريبي فريق التجربة، نص ملاحظات تجريبي علامة داخلية سرية اسم مزيف مالك حقل خاص عنوان حقل خاص';
    for(const user of ['101','100']){
      await system.say(user,query);
      const prompt=system.modelInputs.at(-1)?.[0]?.content??'';
      const values=prompt.split('Sheet values matched in this message')[1]?.split('Similar solved examples')[0]??'';
      const examples=prompt.split('Similar solved examples (pattern only, never copy values):\n')[1]?.split('\nConversation style')[0]??'';
      expect(values).toContain('استوديو');
      expect(examples).toContain('<الكود>');
      const blocks=values+'\n'+examples.split('\n').filter(line=>line.startsWith('{"q":')).join('\n');
      expect(blocks).not.toMatch(/ownerName|ownerPhone|address|privateNotes|اسم مزيف|حقل خاص|نص ملاحظات|علامة داخلية|00000000000|AMX-\d+/);
      if(user==='100'){
        expect(values).toContain('"field":"source"');
        expect(values).toContain('"field":"team"');
      }else expect(values).not.toMatch(/المصدر التجريبي|فريق التجربة|"field":"(?:source|team)"/);
    }
    expect(await system.tools.retrieveValues('المصدر التجريبي فريق التجربة','deputy')).toEqual([]);
  });

  it('preserves B12/B10 and exact 165m when refining to rent, and retains area OR lists',async()=>{
    await system.manualEdit('M-13',{phase:'B12',area:165,service:'بيع كاش'});
    await system.manualEdit('M-12',{phase:'B10',area:165,service:'إيجار قانون'});
    await system.manualEdit('M-16',{phase:'B10',area:165,service:'إيجار مفروش'});
    await system.manualEdit('M-08',{phase:'B10',area:155,service:'إيجار مفروش'});
    const first=await system.say('101','محتاج 165 متر في b12 او b10 مدينتي');
    const firstMore=await system.say('101','أيوه');
    for(const code of ['M-13','M-12','M-16'])expect([...first,...firstMore].join(' ')).toContain(code);
    const rent=(await system.say('101','عاوز ايجار')).join(' ');
    for(const code of ['M-12','M-16'])expect(rent).toContain(code);
    expect(rent).not.toMatch(/M-13|M-08|شرط المرحلة اتشال|مفيش وحدة بالشروط/);
    const key='last-search:e1:mock:101';
    const readFilters=async()=>JSON.parse((await system.db.query<{value:string}>('SELECT value FROM settings WHERE key=?',[key]))[0]!.value);
    expect(await readFilters()).toMatchObject({phase:'b12, b10',exactArea:165,transaction:'rent'});

    await system.say('101','محتاج 165 او 155 متر في b12 او b10 مدينتي');
    const multiArea=[...await system.say('101','ايجار بس'),...await system.say('101','أيوه')].join(' ');
    for(const code of ['M-08','M-12','M-16'])expect(multiArea).toContain(code);
    expect(await readFilters()).toMatchObject({phase:'b12, b10',areas:[165,155],transaction:'rent'});
  });

  it('seeds three sources, retrieves glossary excerpts, and avoids guessing group origin',async()=>{
    const kb=new KnowledgePipeline(system.store);
    system.tools.knowledge=kb;
    const admin=await system.store.employee({channel:'mock',userId:'100'});
    const broker=await system.store.employee({channel:'mock',userId:'101'});
    expect(await seedKnowledge(kb,admin,true)).toHaveLength(3);
    const cases=[
      ['يعني ايه اوفر','الأوفر'],['إيه الفرق بين التخصيص والريسيل','التخصيص'],
      ['اشرحلي المقدم','المقدم'],['يعني إيه وديعه صيانه','وديعة صيانة'],
      ['ايه هو التوكيل؟','التوكيل'],['يعني ايه عقد ابتدائي','العقد الابتدائي'],
      ['الفرق بين التسليم والاستلام','الاستلام'],['ايه معنى سوبر لوكس','سوبر لوكس'],
      ['يعني ايه نصف تشطيب','نصف تشطيب'],['يعني ايه قانون الايجار القديم','قانون الإيجار القديم'],
    ];
    for(const [query,term] of cases){
      expect(isKnowledgeQuery(query!),query).toBe(true);
      const hits=await kb.search(broker,query!);
      expect(hits,query).toContainEqual(expect.objectContaining({documentId:'egyptian-real-estate-glossary',text:expect.stringContaining(term)}));
    }
    const query='مجموعه 86 طلعت مصطفي ولا تخصيص';
    expect(isKnowledgeQuery(query)).toBe(true);
    expect(await kb.search(broker,query)).toContainEqual(expect.objectContaining({documentId:'phase-and-group-names'}));
    expect((await system.say('101',query)).join(' ')).toContain('مش مسجلين في الشيت');
  });

  it('shares persistent embedding vectors and falls back to lexical on provider failure',async()=>{
    const admin=await system.store.employee({channel:'mock',userId:'100'});
    const broker=await system.store.employee({channel:'mock',userId:'101'});
    const embed=vi.fn(async(texts:string[])=>texts.map(()=>[1,0]));
    const kb=new KnowledgePipeline(system.store,{id:'synthetic-embedder',embed});
    const query='عايز ايجار مفروش في نور';
    await Promise.all([retrieveExamples(query,kb.embedder),retrieveExamples(query,kb.embedder)]);
    const calls=embed.mock.calls.length;
    expect(calls).toBe(2);
    const restarted=new KnowledgePipeline(system.store,{id:'synthetic-embedder',embed});
    await retrieveExamples(query,restarted.embedder);
    expect(embed).toHaveBeenCalledTimes(calls);
    let favored:string|undefined;
    const reranked=await retrieveExamples(query,{id:'rerank-fixture',embed:async texts=>{
      if(texts.length===1)return [[1,0]];
      favored=texts.at(-1);
      return texts.map((_,i)=>i===texts.length-1?[1,0]:[0,1]);
    }});
    expect(favored).toBeDefined();
    expect(reranked[0]?.q).toBe(favored);
    const failing={id:'offline',embed:vi.fn(async()=>{throw new Error('provider offline');})};
    expect(await retrieveExamples(query,failing)).toEqual(await retrieveExamples(query));
    expect(failing.embed).toHaveBeenCalled();
    const offline=new KnowledgePipeline(system.store,failing);
    await seedKnowledge(offline,admin,true);
    expect(await offline.search(broker,'يعني ايه اوفر')).toContainEqual(expect.objectContaining({documentId:'egyptian-real-estate-glossary'}));
  });
});

it('normalizes Franco, English and sheet aliases deterministically',()=>{
  const query='3ayez SHA2A ١٦٥metr Madinaty, igar mafroosh / FELA kash / SUPÉR';
  const rewritten=rewriteRetrievalQuery(query);
  expect(rewritten).toBe('عايز شقه 165 متر مدينتي ايجار مفروش فيلا كاش supér');
  expect(rewriteRetrievalQuery(rewritten)).toBe(rewritten);
  expect(rewriteRetrievalQuery('sh2a egar super lux نور سيتي')).toBe('شقه ايجار سوبر لوكس نور');
});

it('stores the full heading path and repeats the preceding sentence at a split',()=>{
  const sentences=Array.from({length:16},(_,i)=>`جملة رقم ${i} لتوضيح المقدم والدفعات ومواعيد السداد للتجربة.`);
  const chunks=splitDocument(`# الدليل\n## طريقة الدفع\n\n${sentences.slice(0,8).join(' ')}\n\n${sentences.slice(8).join(' ')}`);
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.every(chunk=>chunk.startsWith('الدليل > طريقة الدفع\n')&&chunk.length>=300&&chunk.length<=800)).toBe(true);
  const overlap=chunks[0]!.split(/(?<=[.!؟?])\s+/u).at(-1)!;
  expect(chunks[1]).toContain(overlap);
});

it('uses MMR to put a distinct candidate ahead of a near-duplicate',()=>{
  const vectors=[[1,0],[1,0],[0.8,0.6]];
  const tokens=[['نفس','النص'],['نفس','النص'],['معني','تاني']];
  expect(diversify([[0,1],[1,0.99],[2,0.98]],vectors,[0.94,0.34],tokens,2).map(hit=>hit.index))
    .toEqual([2,0]);
});

it('recalls the expected tool among the top four synthetic examples',async()=>{
  const cases=[
    ['محتاج ١٧٠متر للبيع في مدينتي','search_properties'],['شقه ١٦٠ متر بالضبط','search_properties'],
    ['محتاج ما بين ١٠٠ لحد ١٤٠ متر','query_inventory'],['عاوز شقق في b8 او b6','search_properties'],
    ['ممكن ١٣٠ او ١٤٠ متر','search_properties'],['الدور التاني او التالت في نور','search_properties'],
    ['ايجار مفروش شهري عاوز','search_properties'],['فيلا للبيع كاش','search_properties'],
    ['بادجيت تحت اربع مليون','search_properties'],['عايز ارخص وحدة متاحة','search_properties'],
    ['اعلى أوفر عندنا ايه','query_inventory'],['ايه الوحدات اللي من غير تشطيب مسجل','query_inventory'],
    ['احصائية كام وحدة في كل مرحلة','inventory_stats'],['عدد الشقق المتاحة حسب المشروع','inventory_stats'],
    ['القسط الشهري كام للوحدة كود M-03','get_property_details'],['AMX-999 الكود المختصر وريني التفاصيل','get_property_details'],
    ['ابعت صور تاني واحده','get_property_images'],['وريني صور ثالث وحدة من اللي فوق','get_property_images'],
    ['ضيف ستوديو في مدينتي تشطيب خاص ٧٥ متر','create_property'],['سجل دوبلكس في الرحاب ٣ أوض','create_property'],
    ['عدل سعر M-05 لسبعة مليون','propose_property_update'],['صحح المرحلة للكود M-02 خليها b10','propose_property_update'],
    ['مش عايز أضيف الوحدة','no-tool'],['الغى الاضافه خلاص','no-tool'],
  ];
  for(const [query,tool] of cases){
    const examples=await retrieveExamples(query!);
    expect(examples.length).toBeLessThanOrEqual(4);
    expect(examples.map(example=>example.tool??'no-tool'),query).toContain(tool);
  }
});

it('uses the configured OpenAI model and restores embedding response index order',async()=>{
  const config=loadConfig({CHANNEL:'mock',RAG_EMBEDDINGS_PROVIDER:'openai',OPENAI_API_KEY:'fixture-embedding-key'});
  expect(config.RAG_EMBEDDINGS_MODEL).toBe('text-embedding-3-small');
  const transport=vi.fn<typeof fetch>(async()=>Response.json({data:[{index:1,embedding:[0,1]},{index:0,embedding:[1,0]}]}));
  const embedder=new OpenAIEmbeddings('fixture-embedding-key','fixture-model',transport);
  expect(await embedder.embed(['one','two'])).toEqual([[1,0],[0,1]]);
  const [url,options]=transport.mock.calls[0]!;
  expect(url).toBe('https://api.openai.com/v1/embeddings');
  expect(JSON.parse(String(options?.body))).toEqual({model:'fixture-model',input:['one','two'],encoding_format:'float'});
});

import {ValueIndex} from '../src/value-index.js';
import {it as itV,expect as expectV} from 'vitest';
// Owner phone written with separators inside a sheet value must still keep that value out of the index.
itV('value index never indexes a value containing an owner phone or name, even with separators',async()=>{
  const p:any={code:'M-1',project:'Madinaty',type:'شقة',status:'available',transaction:'sale',area:100,price:1,address:'',ownerName:'أحمد سمير',ownerPhone:'01012345678',view:'جاردن 010 1234 5678',finishing:'سوبر لوكس احمد سمير'};
  const hits=await new ValueIndex([p]).retrieveValues('جاردن سوبر لوكس','director');
  expectV(hits.map(h=>h.value).join(' ')).not.toMatch(/010|سمير/);
});
