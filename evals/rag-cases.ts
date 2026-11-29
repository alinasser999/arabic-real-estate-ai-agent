import type {KnowledgeHit} from '../src/knowledge.js';
import type {SheetValue} from '../src/value-index.js';
import {nk} from '../src/sheet-text.js';

const glossary='egyptian-real-estate-glossary', phases='phase-and-group-names', sheet='sheet-guide';

export const valueCases=[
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
  ['3ayez fela fe madinaty','type','فيلا مستقلة'],['egar mafroosh law sama7t','service','إيجار مفروش'],
  ['offer bee3 2est','service','بيع قسط'],['need a flat in B10','type','apartment'],
  ['على الحديقة','view','Garden'],['تشطيب فاخر','finishing','سوبر لوكس'],
  ['view overlooking greenery','view','Garden'],['high end finishing','finishing','سوبر لوكس'],
] as const;

export const exampleCases=[
  ['محتاج ١٧٠متر للبيع في مدينتي','search_properties'],['شقه ١٦٠ متر بالضبط','search_properties'],
  ['محتاج ما بين ١٠٠ لحد ١٤٠ متر','query_inventory'],['عاوز شقق في b8 او b6','search_properties'],
  ['ممكن ١٣٠ او ١٤٠ متر','search_properties'],['الدور التاني او التالت في نور','search_properties'],
  ['ايجار مفروش شهري عاوز','search_properties'],['فيلا للبيع كاش','search_properties'],
  ['بادجيت تحت اربع مليون','search_properties'],['عايز ارخص وحدة متاحة','query_inventory'],
  ['اعلى أوفر عندنا ايه','query_inventory'],['ايه الوحدات اللي من غير تشطيب مسجل','query_inventory'],
  ['احصائية كام وحدة في كل مرحلة','inventory_stats'],['عدد الشقق المتاحة حسب المشروع','inventory_stats'],
  ['القسط الشهري كام للوحدة كود M-03','get_property_details'],['AMX-999 الكود المختصر وريني التفاصيل','get_property_details'],
  ['ابعت صور تاني واحده','get_property_images'],['وريني صور ثالث وحدة من اللي فوق','get_property_images'],
  ['ضيف ستوديو في مدينتي تشطيب خاص ٧٥ متر','create_property'],['سجل دوبلكس في الرحاب ٣ أوض','create_property'],
  ['عدل سعر M-05 لسبعة مليون','propose_property_update'],['صحح المرحلة للكود M-02 خليها b10','propose_property_update'],
  ['مش عايز أضيف الوحدة',null],['الغى الاضافه خلاص',null],
  ['3ayez sha2a 165metr B12','search_properties'],['3ayez fela bee3 kash','search_properties'],
  ['deef studio fe madinaty','create_property'],['3adel price M-08','propose_property_update'],
  ['photos for M-07','get_property_images'],['available apartment count by project','inventory_stats'],
  ['furnished apartment for rent','search_properties'],['show code M-11 details','get_property_details'],
] as const;

export const knowledgeCases=[
  ['يعني ايه اوفر',glossary,'الأوفر'],['إيه الفرق بين التخصيص والريسيل',glossary,'التخصيص'],
  ['اشرحلي المقدم',glossary,'المقدم'],['يعني إيه وديعه صيانه',glossary,'وديعة صيانة'],
  ['ايه هو التوكيل؟',glossary,'التوكيل'],['يعني ايه عقد ابتدائي',glossary,'العقد الابتدائي'],
  ['الفرق بين التسليم والاستلام',glossary,'الاستلام'],['ايه معنى سوبر لوكس',glossary,'سوبر لوكس'],
  ['يعني ايه نصف تشطيب',glossary,'نصف تشطيب'],['يعني ايه قانون الايجار القديم',glossary,'قانون الإيجار القديم'],
  ['ya3ni eh mo2adam',glossary,'المقدم'],['ya3ny eh ta5sis',glossary,'التخصيص'],
  ['explain down payment',glossary,'المقدم'],['what is a maintenance deposit?',glossary,'وديعة صيانة'],
  ['meaning of core and shell',glossary,'كور آند شل'],['what is a townhouse',glossary,'تاون هاوس'],
  ['what is a twin house',glossary,'توين هاوس'],['what is a penthouse',glossary,'البنتهاوس'],
  ['what is a power of attorney',glossary,'التوكيل'],['اشرح التراس والمساحة الصافية',glossary,'التراس'],
  ['يعني ايه تريبلكس',glossary,'التريبلكس'],['ايه معنى دفعة الاستلام؟',glossary,'دفعة الاستلام'],
  ['مجموعه 86 طلعت مصطفي ولا تخصيص',phases,'أصل التخصيص'],
  ['اشرح خريطه مراحل مدِينتي B10',phases,'خريطة مراحل مدينتي'],
  ['what is phase B12 Madinaty',phases,'خريطة مراحل مدينتي'],
  ['يعني ايه المجموعة ٤ في نور سيتي',phases,'المجموعة 4'],
  ['explain group naming in NouR',phases,'أسماء المجموعات'],
  ['ايه معنى كود مختصر في الشيت',sheet,'code abk'],['اشرح حالة HOLD في الشيت',sheet,'RESERVED أو HOLD'],
  ['ايه الفرق بين الخدمة والحالة',sheet,'بيع كاش - قسط'],
  ['ازاي اقرا فاصل الآلاف في الرقم',sheet,'1234.5'],
  ['what are the sheet columns for monthly installments',sheet,'القسط الشهري'],
  ['how do I search using more than one phase',sheet,'البحث عن وحدة'],
  ['ازاي اضيف وحدة على البوت',sheet,'إضافة وحدة'],['ازاي اعدل حقول الوحدة',sheet,'تعديل وحدة'],
  ['كيف أطلب صور الوحدات؟',sheet,'صور الوحدات'],['how to request reports by status',sheet,'التقارير والإحصائيات'],
] as const;

export const abstentionCases=[
  'نتيجة مباراة كرة القدم','سياسة عمولة الشركة الحالية','يعني ايه فيزياء الجسيمات',
  'what is tectonic subduction','اشرح بروتوكول تشفير الأقمار الصناعية',
] as const;

export async function evaluateRetrieval(index:{
  values(query:string):Promise<SheetValue[]>;
  examples(query:string):Promise<{tool:string|null}[]>;
  knowledge(query:string):Promise<KnowledgeHit[]>;
}) {
  async function score<T,R>(
    cases:readonly T[], k:number, retrieve:(item:T)=>Promise<R[]>, relevant:(hit:R,item:T)=>boolean,
  ){
    const ranks:number[]=[];
    for(const item of cases){
      const hits=(await retrieve(item)).slice(0,k);
      ranks.push(hits.findIndex(hit=>relevant(hit,item))+1);
    }
    return {
      queries:cases.length,k,recall:ranks.filter(Boolean).length/cases.length,
      mrr:ranks.reduce((sum,rank)=>sum+(rank?1/rank:0),0)/cases.length,
    };
  }
  const [value,example,kb,abstentions]=await Promise.all([
    score(valueCases,5,([query])=>index.values(query),(hit,[,field,value])=>hit.field===field&&nk(hit.value)===nk(value)),
    score(exampleCases,4,([query])=>index.examples(query),(hit,[,tool])=>hit.tool===tool),
    score(knowledgeCases,3,([query])=>index.knowledge(query),(hit,[,id,text])=>hit.documentId===id&&nk(hit.text).includes(nk(text))),
    Promise.all(abstentionCases.map(async query=>(await index.knowledge(query)).length===0)),
  ]);
  return {value,example,kb,abstention:{queries:abstentions.length,correct:abstentions.filter(Boolean).length}};
}
