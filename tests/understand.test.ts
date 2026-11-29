import {afterEach,describe,expect,it,vi} from 'vitest';
import {createDemo,type TestSystem} from '../src/testing.js';
import {intentCalls,understand,understandingSchema,type Understanding} from '../src/understand.js';
import {configSchema} from '../src/config.js';
import type {Model,ModelMessage} from '../src/types.js';

type Intent=Understanding['intents'][number];
const response=(intents:Intent[],options:Partial<Understanding>={}):Understanding=>({
  intents,language:'ar',tone:'neutral',confidence:0.94,...options,
});
const fake=(data:unknown)=>vi.fn<Model['complete']>(async ()=>({
  role:'assistant',content:null,tool_calls:[{id:'fixture',type:'function',
    function:{name:'understand',arguments:JSON.stringify(data)}}],
}));
const search=(filters:Intent['filters']):Intent=>({kind:'search',filters});
const unit=(kind:Intent['kind'],code:string,field?:string):Intent=>({kind,codes:[code],field});
type Case=[string,Intent[],string[],Partial<Understanding>?];
const cases:Case[]=[
  ['لو سمحت ممكن شقة في مدينتي؟',[search({project:'Madinaty',type:'شقة'})],['search_properties'],{tone:'polite'}],
  ['يا عم مش دي! عايز في ب١٢',[search({phases:['B12']})],['search_properties'],{tone:'frustrated'}],
  ['3ayez sha2a fi b12 150 metr',[search({phases:['B12'],exactArea:150,type:'شقة'})],['search_properties'],{language:'franco'}],
  ['plz find a villa in Celia',[search({project:'Celia',type:'فيلا'})],['search_properties'],{language:'en'}],
  ['شئه غرفتين للاجار بسرعه',[search({type:'شقة',bedrooms:2,transaction:'rent'})],['search_properties'],{tone:'urgent'}],
  ['ابعتلي rent furnished في الرحاب',[search({project:'Elrehab',transaction:'rent',rentKind:'furnished'})],['search_properties'],{language:'mixed'}],
  ['عاوز شقه مش مفروشة',[search({rentKind:'unfurnished'})],['search_properties']],
  ['إيجار قانون جديد بالله عليك',[search({rentKind:'law'})],['search_properties']],
  ['عايز من غير جاردن',[search({hasGarden:false})],['search_properties']],
  ['محتاج جنينة وحمامين',[search({hasGarden:true,bathrooms:2})],['search_properties']],
  ['دور ارضي او تاني',[search({floors:[0,2]})],['search_properties']],
  ['عايز مساحة ١٥٠ أو ١٦٥ متر',[search({areas:[150,165]})],['search_properties']],
  ['أقل من ١٧٠ متر',[search({maxArea:170,maxAreaExclusive:true})],['search_properties']],
  ['الميزانية بين ٤ و٥ مليون',[search({minPrice:4e6,maxPrice:5e6})],['search_properties']],
  ['cash تحت ٥ مليون',[search({cash:true,transaction:'sale',maxPrice:5e6,maxPriceExclusive:true})],['search_properties']],
  ['عايز تشطيب خاص وفيو نادي',[search({finishing:'تشطيب خاص',view:'نادي'})],['search_properties']],
  ['فرجني على ب١ وب٢',[search({phases:['B1','B2']})],['search_properties']],
  ['هات من الفريق ده',[search({team:'فريق تجريبي'})],['search_properties']],
  ['وريني اللي جاية من المصدر التجريبي',[search({source:'مصدر تجريبي'})],['search_properties']],
  ['ممكن تشوف المحجوز؟',[search({status:'reserved'})],['search_properties']],
  ['كام وحدة متاحة في مدينتي',[{kind:'stats',filters:{project:'Madinaty',status:'available'}}],['inventory_stats']],
  ['عددهم حسب المرحله',[{kind:'stats',metric:'count',groupBy:'phase'}],['inventory_stats']],
  ['how many with two bathrooms?', [{kind:'stats',filters:{bathrooms:2}}],['query_inventory']],
  ['متوسط أسعار البيع', [{kind:'stats',metric:'avg',field:'price',filters:{transaction:'sale'}}],['query_inventory']],
  ['إجمالي المساحات', [{kind:'stats',metric:'sum',field:'area'}],['query_inventory']],
  ['أرخص سعر كام', [{kind:'stats',metric:'min',field:'price'}],['query_inventory']],
  ['اكبر مساحه', [{kind:'stats',metric:'max',field:'area'}],['query_inventory']],
  ['التشطيبات المتسجلة ايه', [{kind:'stats',metric:'list_distinct',field:'finishing'}],['query_inventory']],
  ['هات AMX-12 بالتفصيل',[unit('unit_details','AMX-12')],['get_property_details']],
  ['AMX-١٢ بكااام',[unit('unit_field','AMX-12','price')],['get_property_details']],
  ['sowar amx-12 lw sama7t',[unit('photos','amx-12')],['get_property_images']],
  ['التانية مساحتها ايه',[{kind:'unit_field',ordinal:2,field:'area'}],['get_property_details']],
  ['قارن AMX-12 و AMX-13',[{kind:'compare',codes:['AMX-12','AMX-13']}],['compare_units']],
  ['عايز تفاصيل وصور AMX-12',[unit('unit_details','AMX-12'),unit('photos','AMX-12')],['get_property_details','get_property_images']],
  ['شقة بيع في ب١ وكمان كام وحدة للإيجار؟',[search({phases:['B1'],transaction:'sale'}),{kind:'stats',filters:{transaction:'rent'}}],['search_properties','inventory_stats']],
  ['طب من غير شرط المساحة',[{kind:'refine_previous',removeConditions:['area']}],['search_properties']],
  ['خليها إيجار بدل بيع',[{kind:'refine_previous',filters:{transaction:'rent'}}],['search_properties']],
  ['مش عايز احذف AMX-12',[{...unit('delete_unit','AMX-12'),negated:true}],[]],
  ['مش عايز صور AMX-12، السعر بس',[{...unit('photos','AMX-12'),negated:true},unit('unit_field','AMX-12','price')],['get_property_details']],
  ['زودلي وحدة بيع في ب١٢',[{kind:'add_unit',changes:{transaction:'sale',phase:'B12'}}],['create_property']],
  ['عدل سعر AMX-12 لخمس مليون',[{...unit('edit_unit','AMX-12'),changes:{price:5e6}}],['propose_property_update']],
  ['شيل AMX-12 من العرض',[unit('delete_unit','AMX-12')],['archive_property']],
  ['حذف نهائي AMX-12',[{...unit('delete_unit','AMX-12'),deletion:'permanent'}],['propose_permanent_delete']],
  ['يعني ايه اوفر؟',[{kind:'knowledge'}],['search_knowledge']],
  ['AMX-12 على ٥ سنين بمقدم ٢٠٪',[{...unit('payment_plan','AMX-12'),payment:{years:5,downPaymentPercent:20}}],['payment_plan']],
  ['send the sheet as Excel',[{kind:'export'}],['request_authorized_export']],
];

describe('structured understanding',()=>{
  let demo:TestSystem|undefined;
  afterEach(async()=>{await demo?.close();demo=undefined;});

  it.each(cases)('%s',async(message,intents,expected,options)=>{
    demo=await createDemo();
    await demo.manualEdit('M-01',{codeAbk:'AMX-12'});
    await demo.say('100','/help');
    const saved={project:'Madinaty',phase:'B1',exactArea:150};
    const shown=['AMX-12','AMX-13'];
    for(const [key,value] of Object.entries({'last-search':saved,'shown-results':shown})){
      await demo.db.query('INSERT INTO settings(key,value) VALUES(?,?)',[`${key}:e0:mock:100`,JSON.stringify(value)]);
    }
    const complete=fake(response(intents,options));
    demo.engine.understandingModel={complete};
    const tool=vi.spyOn(demo.tools,'call').mockResolvedValue({queued:1,code:'AMX-12',count:2,total:2});
    await demo.say('100',message);
    expect(complete).toHaveBeenCalledExactlyOnceWith(
      expect.any(Array),[expect.objectContaining({function:expect.objectContaining({name:'understand'})})],
      {requiredTool:'understand',requireToolCall:true},
    );
    const calls=understandingSchema.parse(response(intents,options)).intents.flatMap(intent=>intentCalls(intent,message,saved,shown)??[]);
    expect(tool.mock.calls.map(([,name])=>name)).toEqual(expected);
    for(const [idx,{name,args}] of calls.entries()){
      const actual=tool.mock.calls[idx]!;
      expect(actual[1]).toBe(name);
      if(name==='archive_property'&&args.code==='AMX-12')expect(actual[2]).toEqual({code:'M-01'});
      else if(name==='search_properties'||name==='create_property')expect(actual[2]).toMatchObject(args);
      else expect(actual[2]).toEqual(args);
    }
  });

  it('passes eight prior messages, saved filters, and indexed context to the classifier',async()=>{
    const complete=fake(response([]));
    const history:ModelMessage[]=Array.from({length:12},(_,i)=>({role:i%2?'assistant':'user',content:String(i)}));
    await understand({complete},'ب١٢ ١٥٠ متر',history,{phase:'B1'},'sheet hit and retrieved example');
    expect(JSON.parse(complete.mock.calls[0]![0][1]!.content!)).toEqual({
      message:'ب12 150 متر',history:history.slice(-8),lastSearch:{phase:'B1'},retrieval:'sheet hit and retrieved example',
    });
  });

  it('keeps unrelated filters and deletes the condition and its modifiers',()=>{
    expect(intentCalls({kind:'refine_previous',removeConditions:['price','phases'],filters:{exactArea:165}},'',
      {project:'Madinaty',phase:'B12',minArea:140,maxArea:160,maxAreaExclusive:true,maxPrice:5e6,maxPriceExclusive:true},[]))
      .toEqual([{name:'search_properties',args:{project:'Madinaty',exactArea:165}}]);
  });

  it('executes ordered searches and a refinement without borrowing filters from another clause',async()=>{
    demo=await createDemo();
    const complete=fake(response([
      search({project:'Madinaty',phases:['B12'],cash:true}),
      {kind:'refine_previous',removeConditions:['cash'],filters:{exactArea:150}},
      search({project:'Elrehab',phases:['B2'],transaction:'rent'}),
    ],{tone:'frustrated'}));
    demo.engine.understandingModel={complete};
    const call=vi.spyOn(demo.tools,'call');
    const replies=await demo.say('100','مش كده! مدينتي ب١٢ كاش وبعدها شيل الكاش و١٥٠ متر، وكمان إيجار الرحاب ب٢');
    expect(call.mock.calls.map(([,name,args])=>[name,args])).toEqual([
      ['search_properties',{project:'Madinaty',phase:'B12',cash:true}],
      ['search_properties',{project:'Madinaty',phase:'B12',exactArea:150}],
      ['search_properties',{project:'Elrehab',phase:'B2',transaction:'rent'}],
    ]);
    expect(replies[0]).toMatch(/^معاك حق، خليني أصلحها/u);
    expect(replies.join('\n').match(/معاك حق/gu)).toHaveLength(1);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(demo.modelInputs.length).toBeGreaterThan(0);
  });

  it('asks only the provided clarification without calling business tools',async()=>{
    demo=await createDemo();
    demo.engine.understandingModel={complete:fake(response([search({project:'Madinaty'})],{confidence:0.3,clarify:'تقصد أنهي مرحلة؟'}))};
    const call=vi.spyOn(demo.tools,'call');
    expect(await demo.say('101','في أي حتة هناك')).toEqual(['تقصد أنهي مرحلة؟']);
    expect(call).not.toHaveBeenCalled();
  });

  it.each([response([], {confidence:0.59}),{confidence:2}])('falls back for %j',async data=>{
    demo=await createDemo();
    demo.engine.understandingModel={complete:fake(data)};
    await demo.say('101','عايز شقة في مدينتي');
    expect(demo.modelInputs.length).toBeGreaterThan(0);
  });

  it('tries free tool choice before the regex inventory-count route',async()=>{
    const complete=vi.fn<Model['complete']>(async (_messages,tools)=>tools.length?{
      role:'assistant',content:null,tool_calls:[{id:'fixture-count',type:'function',function:{
        name:'inventory_stats',arguments:JSON.stringify({groupBy:'phase'}),
      }}],
    }:{role:'assistant',content:'دي الأعداد حسب المرحلة.'});
    demo=await createDemo({model:{complete}});
    demo.engine.understandingModel={complete:fake(response([],{confidence:0.5}))};
    const tool=vi.spyOn(demo.tools,'call');
    await demo.say('100','كام وحدة في مدينتي؟');
    expect(complete.mock.calls[0]?.[2]?.requiredTool).toBeUndefined();
    expect(tool.mock.calls[0]?.slice(1)).toEqual(['inventory_stats',{groupBy:'phase'}]);
  });

  it('resolves a real fixture short code and leaves a deletion as a preview',async()=>{
    demo=await createDemo();
    const [property]=await demo.inventory.list();
    await demo.manualEdit(property!.code,{codeAbk:'AMX-12'});
    demo.engine.understandingModel={complete:fake(response([unit('delete_unit','AMX-12')]))};
    await demo.say('100','ارشف AMX-12');
    expect(await demo.pending('100')).toMatchObject({kind:'archive'});
    expect((await demo.property(property!.code)).status).toBe(property!.status);
  });

  it('allows the layer to be switched off and defaults it on',()=>{
    expect(configSchema.parse({}).UNDERSTAND_LAYER).toBe('on');
    expect(configSchema.parse({UNDERSTAND_LAYER:'off'}).UNDERSTAND_LAYER).toBe('off');
  });
});
