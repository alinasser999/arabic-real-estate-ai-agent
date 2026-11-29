import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {AdminAuth} from '../src/admin-auth.js';
import {AdminService} from '../src/admin-service.js';
import {createServer} from '../src/server.js';
import {loadConfig} from '../src/config.js';
import {CARD_FIELDS,CARD_HIDDEN_SETTING,parseHiddenCardFields,propertyCard} from '../src/property-presentation.js';

const sheet={'آخر تحديث':'2026-11-01','تاريخ الإضافة':'2026-10-01','كود مختصر':'S-1','المرحلة':'B1','مساحة الجاردن':'120','المطلوب (المدفوع + الأوفر)':'510000','المتبقي':'1500000','القسط السنوي':'300000','مدة التقسيط':'5 سنين','تاريخ الحجز':'2026-09-15','وديعة الصيانة':'5000'};
const unit={code:'M-1',project:'madinaty',transaction:'sale',type:'apartment',address:'شارع 1',area:150,price:2000000,status:'available',bedrooms:3,bathrooms:2,finishing:'سوبر لوكس',view:'جاردن',paid:500000,monthlyInstallment:25000,overage:10000,sheet};
const ownerUnit={...unit,ownerName:'Owner Person',ownerPhone:'01000000000',privateNotes:'مصدر داخلي'};

const password='Temporary-Password-123!';
async function setup(){
  const s=await createDemo();const auth=new AdminAuth(s.store);await auth.createAccount('e0','leader@example.com',password);
  const app=createServer(s.engine,loadConfig({NODE_ENV:'test',CHANNEL:'mock'}));await app.ready();return {s,app};
}
function cookieOf(response:any){const header=response.headers['set-cookie'];const first=Array.isArray(header)?header[0]:header;return String(first).split(';')[0];}
async function loginAs(app:any){
  const login=await app.inject({method:'POST',url:'/admin/api/auth/login',headers:{host:'leader.example',origin:'https://leader.example'},payload:{email:'leader@example.com',password}});
  const cookie=cookieOf(login);const csrf=login.json().csrf;
  const changed=await app.inject({method:'POST',url:'/admin/api/auth/password',headers:{host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf},payload:{currentPassword:password,newPassword:'New-Password-For-Acme-987!'}});
  expect(changed.statusCode,changed.body).toBe(200);
  return {cookie,csrf};
}

describe('unit card fields',()=>{
  it('prints every sheet column and typed field label when the value is present',()=>{
    const text=propertyCard(unit);
    for(const {label} of CARD_FIELDS.filter(f=>!['ownerName','ownerPhone','privateNotes'].includes(f.key)))expect(text,label).toContain(`${label}: `);
    expect(text).toContain('الحالة: متاحة');expect(text).toContain('المشروع: مدينتي');expect(text).toContain('المتبقي: 1,500,000 جنيه');
  });

  it('omits hidden keys and keeps header, project and status', ()=>{
    const text=propertyCard(unit,new Set(['view','bedrooms']));
    expect(text).not.toContain('الاطلالة:');expect(text).not.toContain('عدد الغرف:');
    expect(text).toContain('عدد الحمامات:');expect(text).toContain('الحالة: متاحة');expect(text).toContain('الوحدة M-1');
  });

  it('prints owner lines only when the object carries them', ()=>{
    const without=propertyCard(unit);
    expect(without).not.toContain('اسم المالك');expect(without).not.toContain('تواصل المالك');expect(without).not.toContain('ملاحظات الإدارة');
    const withOwner=propertyCard(ownerUnit);
    expect(withOwner).toContain('اسم المالك: Owner Person');expect(withOwner).toContain('تواصل المالك: 01000000000');
    expect(propertyCard(ownerUnit,new Set(['ownerPhone']))).not.toContain('تواصل المالك');
  });

  it('parses only known hidden keys and tolerates bad stored JSON', ()=>{
    expect([...parseHiddenCardFields('["view","nope",3]')]).toEqual(['view']);
    expect([...parseHiddenCardFields('not json')]).toEqual([]);
    expect([...parseHiddenCardFields(undefined)]).toEqual([]);
  });
});

describe('card field settings API',()=>{
  it('round-trips hidden fields through settings and rejects unknown keys',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      const headers={host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf};
      const initial=await app.inject({method:'GET',url:'/admin/api/card-fields',headers});
      expect(initial.statusCode).toBe(200);expect(initial.json().fields).toHaveLength(CARD_FIELDS.length);
      expect(initial.json().fields.every((f:any)=>f.hidden===false)).toBe(true);

      const unknown=await app.inject({method:'POST',url:'/admin/api/card-fields',headers,payload:{hidden:['view','nope']}});
      expect(unknown.statusCode).toBe(400);
      expect(await s.db.query('SELECT value FROM settings WHERE key=?',[CARD_HIDDEN_SETTING])).toHaveLength(0);

      const saved=await app.inject({method:'POST',url:'/admin/api/card-fields',headers,payload:{hidden:['view']}});
      expect(saved.statusCode,saved.body).toBe(200);
      expect(saved.json().fields.find((f:any)=>f.key==='view').hidden).toBe(true);
      const [row]=await s.db.query<{value:string}>('SELECT value FROM settings WHERE key=?',[CARD_HIDDEN_SETTING]);
      expect(JSON.parse(row!.value)).toEqual(['view']);
      expect(parseHiddenCardFields(row!.value).has('view')).toBe(true);

      const unauth=await app.inject({method:'POST',url:'/admin/api/card-fields',headers:{host:'leader.example',origin:'https://leader.example'},payload:{hidden:[]}});
      expect(unauth.statusCode).toBe(401);
    }finally{await app.close();await s.close();}
  });

  it('refuses the save for brokers (directors and deputies may save)',async()=>{
    const {s,app}=await setup();try{
      const service=new AdminService(s.store,s.tools);
      const broker={id:'e1',name:'Broker',role:'broker' as const,active:true,permissions:[]};
      await expect(service.setCardFields(broker,['view'])).rejects.toThrow('غير مسموح');
    }finally{await app.close();await s.close();}
  });
});
