import {expect,it,vi} from 'vitest';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {isSearchRefinement,matchesEvalText,semanticGrade} from '../scripts/eval-grading.js';
import {buildReplay} from '../scripts/build-replay-from-transcripts.js';
import {connect,SCHEMA} from '../src/db.js';
import {createDemo} from '../src/testing.js';
import type {Model} from '../src/types.js';

it('matches formatted numbers and sheet synonyms in both directions',()=>{
  expect(matchesEvalText('السعر ٣٫٥٥ مليون','3,546,200')).toBe(true);
  expect(matchesEvalText('المدفوع ٣٠٠ ألف','300,000')).toBe(true);
  expect(matchesEvalText('المساحة 150.75','١٥٠٫٧٥')).toBe(true);
  expect(matchesEvalText('الوحدة على شارع بارك وفيها جاردن خاص، المالك شركة','street park')).toBe(true);
  expect(matchesEvalText('private garden','جاردن')).toBe(true);
  expect(matchesEvalText('Company','شركة')).toBe(true);
  expect(matchesEvalText('301','30')).toBe(false);
  expect(matchesEvalText('3,545,000','3,546,200')).toBe(false);
});

it.each(['مساحة فوق ١٣٠','إيجار بس','من غير جاردن'])('recognizes %s as a refinement of a search',text=>{
  expect(isSearchRefinement(text,['search_properties'],['search_properties'])).toBe(true);
  expect(isSearchRefinement(text,[],['search_properties'])).toBe(false);
  expect(isSearchRefinement(text,['search_properties'],[])).toBe(false);
});

it('uses a tool-free judge and accepts only the exact JSON shape',async()=>{
  const complete=vi.fn<Model['complete']>();
  complete.mockResolvedValueOnce({role:'assistant',content:'{"pass":true,"reason":"Equivalent"}'})
    .mockResolvedValueOnce({role:'assistant',content:'{"pass":true,"reason":"Equivalent","extra":1}'})
    .mockResolvedValueOnce({role:'assistant',content:'```json\n{"pass":true,"reason":"Equivalent"}\n```'});
  const grade=()=>semanticGrade({complete},'السعر كام؟','٣ مليون',[['3000000']]);
  await expect(grade()).resolves.toEqual({pass:true,reason:'Equivalent'});
  await expect(grade()).resolves.toMatchObject({pass:false});
  await expect(grade()).resolves.toMatchObject({pass:false});
  expect(complete.mock.calls.every(call=>call[1]?.length===0)).toBe(true);
});

it('builds read-only replay groups, masks phones, and includes correlated tool audits',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'leader-replay-test-'));
  const path=join(dir,'demo.sqlite');
  const demo=await createDemo();
  try{
    const fixture=(await demo.inventory.list())[0]!;
    const db=await connect(`sqlite:${path}`);
    try{
      await db.exec(SCHEMA);
      for(const userId of ['100','101']){
        const employee=await demo.store.employee({channel:'mock',userId});
        await db.query('INSERT INTO employees(id,name,role,active,permissions) VALUES(?,?,?,?,?)',[employee.id,employee.name,employee.role,1,'[]']);
      }
      const add=(id:string,eid:string,text:string,time:number,role='user')=>db.query('INSERT INTO transcripts(id,employee_id,channel,role,content,created_at) VALUES(?,?,?,?,?,?)',[id,eid,'telegram',role,text,time]);
      await add('t1','e0',`تفاصيل ${fixture.code}`,1000);
      await add('t2','e0',`الرقم ${fixture.ownerPhone}`,2000);
      await add('owner','e0',`اسم المالك ${fixture.ownerName}`,2500);
      await add('t3','e0','هات المساحة',3000);
      await add('t4','e0','بيع بس',4000);
      await add('t5','e0','من غير جاردن',5000);
      await add('orphan','e0','شكرًا ليك',31*60_000);
      await add('reply','e0',fixture.ownerName,1200,'assistant');
      await add('excluded','e1','هات تفاصيل الشقة',1000);
      await db.query('INSERT INTO audit(id,operation_id,employee_id,source,kind,details,outcome,created_at) VALUES(?,?,?,?,?,?,?,?)',
        ['audit1','t1','e0','telegram','tool-call','{"tool":"get_property_details"}','observed',1100]);
    }finally{await db.close();}
    const before=await readFile(path);
    const {conversations,read,dropped,masked}=buildReplay(path,new Set(['e1']));
    expect({read,dropped,masked}).toEqual({read:8,dropped:3,masked:1});
    expect(conversations.map(c=>c.turns.length)).toEqual([3,2]);
    expect(conversations[0]?.turns[0]?.expect).toEqual({noOwnerData:true,tool:'get_property_details'});
    expect(conversations[0]?.turns[1]?.text).toContain('[PHONE]');
    expect(JSON.stringify(conversations)).not.toContain(fixture.ownerName);
    expect(JSON.stringify(conversations)).not.toContain(fixture.ownerPhone);
    expect(await readFile(path)).toEqual(before);
  }finally{
    await demo.close();
    await rm(dir,{recursive:true,force:true});
  }
});
