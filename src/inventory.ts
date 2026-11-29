import type { Database } from './db.js';
import type { Inventory, Property } from './types.js';
import { UserError } from './types.js';
import { fingerprint } from './security.js';

export class DemoInventory implements Inventory {
  constructor(private db: Database) {}
  async list() { return (await this.db.query<{body:string}>('SELECT body FROM demo_inventory ORDER BY code')).map(r=>JSON.parse(r.body) as Property); }
  async rowAt(position:number,project:string){return (await this.list()).filter(p=>p.project===project)[position-1]??null;}
  async mutateMany(changes:{code:string;expected:string;next:Property}[],op:string,authorize?:()=>Promise<void>){
    await this.db.transaction(async()=>{
      const current=await this.list();
      for(const c of changes)if(fingerprint(current.find(p=>p.code===c.code)??null)!==c.expected)throw new UserError('بيانات إحدى الوحدات تغيرت؛ اطلب معاينة جديدة.');
      await authorize?.();
      for(const c of changes)await this.db.query('UPDATE demo_inventory SET body=? WHERE code=?',[JSON.stringify(c.next),c.code]);
    });
  }
  async allocate(project:string) {
    if(project!=='Madinaty') throw new UserError('قواعد أكواد هذا المشروع غير معتمدة.');
    const used=new Set((await this.list()).map(p=>p.code));
    const deleted=new Set((await this.db.query<{code:string}>('SELECT code FROM tombstones')).map(r=>r.code));
    for(let i=1;i<=100;i++){const code=`M-${String(i).padStart(2,'0')}`;if(!used.has(code)&&!deleted.has(code))return code;}
    throw new UserError('نفدت الأكواد الجاهزة؛ راجع الإدارة.');
  }
  async mutate(code:string, expected:string, next:Property|null, operationId:string,authorize?:()=>Promise<void>) {
    const current=(await this.list()).find(p=>p.code===code)??null;
    if(fingerprint(current)!==expected)throw new UserError('بيانات الوحدة تغيرت؛ اطلب معاينة جديدة.');
    await authorize?.();
    if(next)await this.db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?) ON CONFLICT(code) DO UPDATE SET body=excluded.body',[code,JSON.stringify(next)]);
    else {await this.db.query('INSERT INTO tombstones(code,operation_id) VALUES(?,?) ON CONFLICT(code) DO NOTHING',[code,operationId]);await this.db.query('DELETE FROM demo_inventory WHERE code=?',[code]);}
  }
}
export async function seed(db:Database) {
  const seeded=(await db.query('SELECT value FROM settings WHERE key=?',['demo-seeded'])).length>0;
  const fixtureViews=['على الحدائق','على المساحات الخضراء','على الممشى','مفتوحة على النادي'];
  if(seeded){
    // Demo-only fixture enrichment for existing local databases. Never runs for
    // a Google Sheets inventory; existing explicitly entered views are kept.
    const rows=await db.query<{code:string;body:string}>('SELECT code,body FROM demo_inventory');
    for(const row of rows){
      const property=JSON.parse(row.body) as Property;
      const number=Number(row.code.match(/-(\d+)$/)?.[1]);
      if(!property.view&&Number.isFinite(number)&&number%5!==0){property.view=fixtureViews[number%fixtureViews.length]!;await db.query('UPDATE demo_inventory SET body=? WHERE code=?',[JSON.stringify(property),row.code]);}
    }
    return;
  }
  for(let i=1;i<=20;i++) {
    const p:Property={code:`M-${String(i).padStart(2,'0')}`,project:'Madinaty',transaction:i%4===0?'rent':'sale',type:'apartment',address:`عنوان تجريبي ${i}، مدينتي`,area:100+i*5,price:i%4===0?10000+i*500:3000000+i*100000,status:i===20?'archived':'available',bedrooms:i%3+1,bathrooms:2,paymentTerms:'نقدي',...(i%4===0?{rentPeriod:'month' as const}:{}),...(i%5!==0?{view:fixtureViews[i%fixtureViews.length]}:{}),ownerName:`مالك تجريبي ${i}`,ownerPhone:'00000000000',images:['fixture-house'],aiTouched:false};
    await db.query('INSERT INTO demo_inventory(code,body) VALUES(?,?) ON CONFLICT(code) DO NOTHING',[p.code,JSON.stringify(p)]);
  }
  await db.query('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO NOTHING',['demo-seeded','true']);
}
