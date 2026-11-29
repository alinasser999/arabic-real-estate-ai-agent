import {expect,it,vi} from 'vitest';
import {AdminService} from '../src/admin-service.js';
import {dataQuality} from '../src/data-quality.js';
import {runDueReports} from '../src/scheduled-reports.js';
import {createDemo} from '../src/testing.js';

const header=['code','الحالة','الاجمالي','المساحة','المرحلة','الخدمة','PICS LINK','اسم المالك','رقم المالك'];

it('reports skipped rows and decoded values with code-only examples',async()=>{
  const demo=await createDemo();
  try{
    const units=await demo.inventory.list();
    const codes=units.map(p=>p.code);
    const owner=units[0]!.ownerName;
    const phone=units[0]!.ownerPhone;
    const inventory=demo.sheetInventory([
      header,
      [codes[0],'AVAILABLE','8574.780',105,'B1','بيع كاش','https://drive.google.com/file/d/demo/view',owner,phone],
      [codes[1],'AVAILABLE',99_999,29,'','بيع كاش','https://drive.google.com/drive/folders/demo'],
      [codes[2],'AVAILABLE',1_000_001,1501,'B1','ايجار مفروش'],
      [codes[3],'AVAILABLE','',''],
      [codes[4],'INVALID'],
      [codes[5],''],
      ['', 'AVAILABLE'],
      [codes[6]!.toLowerCase(),'AVAILABLE'],
      [codes[6],'AVAILABLE'],
    ]);
    const report=await inventory.dataQuality();
    const expected:Record<string,string[]>={
      'duplicate-code':[codes[6]!.toLowerCase()],'missing-status':[codes[5]!],'unknown-status':[codes[4]!],
      'missing-code':[],'ambiguous-price':[codes[0]!],'invalid-pics-link':[codes[0]!],
      'low-sale-price':[codes[1]!],'high-rent-price':[codes[2]!],'area-outlier':[codes[1]!,codes[2]!],
      'missing-price':[codes[3]!],'missing-area':[codes[3]!],'missing-phase':[codes[1]!,codes[3]!],
    };
    expect(report.skippedRows).toBe(5);
    expect(Object.fromEntries(report.issues.map(i=>[i.issue,i.codes]))).toEqual(expected);
    expect(report.issues.find(i=>i.issue==='duplicate-code')?.count).toBe(2);
    expect(JSON.stringify(report)).not.toContain(owner);
    expect(JSON.stringify(report)).not.toContain(phone);
    expect(JSON.stringify(report)).not.toContain('https');
    expect((await demo.sheetInventory([['Unrecognized header']]).dataQuality()).issues).toMatchObject([{issue:'no-code-header',count:1,codes:[]}]);
  }finally{await demo.close();}
});

it('caps examples while retaining the full count',async()=>{
  const demo=await createDemo();
  try{
    const rows=(await demo.inventory.list()).slice(0,12).map(p=>[p.code,'AVAILABLE',p.price,p.area]);
    const report=await demo.sheetInventory([header,...rows]).dataQuality();
    expect(report.issues.find(i=>i.issue==='missing-phase')).toMatchObject({count:12,codes:rows.slice(0,10).map(r=>r[0])});
  }finally{await demo.close();}
});

it('restricts dashboard access and queues the Sunday Cairo report once for directors',async()=>{
  const demo=await createDemo();
  try{
    const director=await demo.store.employee({channel:'mock',userId:'100'});
    const broker=await demo.store.employee({channel:'mock',userId:'101'});
    await demo.store.addEmployee(director,'dashboard',director.id);
    await demo.store.addEmployee(broker,'dashboard',broker.id);
    await demo.store.addEmployee(director,'telegram','100');
    await demo.store.addEmployee(broker,'telegram','101');
    demo.tools.inventory.dataQuality=async()=>dataQuality({tabs:[],skippedTabs:[{}]});
    demo.engine.providers.set('telegram',demo.engine.providers.get('mock')!);
    const admin=new AdminService(demo.store,demo.tools);
    await expect(admin.dataQuality(broker)).rejects.toThrow('للإدارة');
    expect((await admin.dataQuality(director))?.issues).toHaveLength(1);
    vi.stubEnv('LEADER_WEEKLY_DATA_QUALITY','true');
    demo.store.now=()=>Date.UTC(2026,0,18,7,59);
    await runDueReports(demo.engine);await demo.drain();
    expect(demo.messages).toHaveLength(0);
    demo.store.now=()=>Date.UTC(2026,0,18,8,0);
    await Promise.all([runDueReports(demo.engine),runDueReports(demo.engine)]);
    await demo.drain();
    expect(demo.messages).toEqual([expect.objectContaining({to:'100',text:expect.stringContaining('تقرير جودة بيانات الشيت')})]);
    vi.stubEnv('LEADER_WEEKLY_DATA_QUALITY','false');
    demo.store.now=()=>Date.UTC(2026,0,25,8,0);
    await runDueReports(demo.engine);await demo.drain();
    expect(demo.messages).toHaveLength(1);
  }finally{vi.unstubAllEnvs();await demo.close();}
});
