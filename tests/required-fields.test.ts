import {describe,it,expect,afterEach} from 'vitest';
import {createDemo,type TestSystem} from '../src/testing.js';
import {AdminAuth} from '../src/admin-auth.js';
import {AdminService} from '../src/admin-service.js';
import {createServer} from '../src/server.js';
import {loadConfig} from '../src/config.js';
import {REQUIRABLE_FIELDS,CORE_REQUIRED_FIELDS} from '../src/property-presentation.js';

const password='Temporary-Password-123!';
const unit={project:'Madinaty',transaction:'sale',type:'apartment',address:'عنوان اختبار للحقول',area:150,price:5000000,status:'available',paymentTerms:'نقدي'};
let sys:TestSystem|undefined;
afterEach(async()=>{await sys?.close();sys=undefined;});

// Director is employee e0 (mock user 100); the policy is previewed then confirmed, as the dashboard does.
async function setPolicy(s:TestSystem,args:Record<string,unknown>){
  const draft=await s.tool('100','update_field_policy',args) as {pendingId:string};
  await s.confirm('100',draft.pendingId);
}

describe('required unit fields',()=>{
  it('a required garden field is reported as missing with its Arabic label',async()=>{
    sys=await createDemo();await setPolicy(sys,{field:'garden',required:true});
    const r=await sys.tool('100','create_property',unit) as {missing:string[];missingLabels:string[]};
    expect(r.missing).toContain('garden');
    expect(r.missingLabels).toContain('مساحة الجاردن');
  });

  it('making ownerPhone optional removes it from the missing list',async()=>{
    sys=await createDemo();
    const before=await sys.tool('100','create_property',unit) as {missing:string[]};
    expect(before.missing).toContain('ownerPhone');
    await setPolicy(sys,{field:'ownerPhone',required:false});
    const after=await sys.tool('100','create_property',unit) as {missing:string[]};
    expect(after.missing).not.toContain('ownerPhone');
  });

  it('core fields cannot be made optional',async()=>{
    sys=await createDemo();
    for(const field of CORE_REQUIRED_FIELDS)await expect(sys.tool('100','update_field_policy',{field,required:false})).rejects.toThrow('لا يمكن تعطيل');
  });

  it('a created unit carries garden, installment duration and reserved date when they are given',async()=>{
    sys=await createDemo();
    for(const field of ['ownerName','ownerPhone','images'])await setPolicy(sys,{field,required:false});
    await setPolicy(sys,{field:'garden',required:true});await setPolicy(sys,{field:'installmentDuration',required:true});await setPolicy(sys,{field:'reservedOn',required:true});
    const r=await sys.tool('100','create_property',{...unit,garden:120,installmentDuration:'5 سنين',reservedOn:'2026-09-15'}) as {preview:{next:Record<string,unknown>}};
    expect(r.preview.next).toMatchObject({garden:120,installmentDuration:'5 سنين',reservedOn:'2026-09-15'});
  });

  it('the director list covers every requirable field with core locked and defaults applied',async()=>{
    sys=await createDemo();
    const auth=new AdminAuth(sys.store);await auth.createAccount('e0','leader@example.com',password);
    const service=new AdminService(sys.store,sys.tools);
    const director={id:'e0',name:'Test 0',role:'director' as const,active:true,permissions:[]};
    const data=await service.fieldPolicies(director) as {fields:{key:string;core:boolean;required:boolean}[]};
    expect(data.fields.map(f=>f.key)).toEqual(REQUIRABLE_FIELDS.map(f=>f.key));
    for(const f of data.fields){
      if(CORE_REQUIRED_FIELDS.includes(f.key))expect(f,f.key).toMatchObject({core:true,required:true});
    }
    expect(data.fields.find(f=>f.key==='ownerPhone')).toMatchObject({core:false,required:true});
    expect(data.fields.find(f=>f.key==='garden')).toMatchObject({core:false,required:false});
  });
});

describe('required fields admin access',()=>{
  it('lets a deputy change the policy and the card fields while a broker is refused',async()=>{
    sys=await createDemo();const s=sys;
    await s.store.addEmployee({id:'e8',name:'Deputy',role:'deputy',active:true,permissions:[]},'mock','108');
    const auth=new AdminAuth(s.store);await auth.createAccount('e8','deputy@example.com',password);
    const app=createServer(s.engine,loadConfig({NODE_ENV:'test',CHANNEL:'mock'}));await app.ready();
    try{
      const login=await app.inject({method:'POST',url:'/admin/api/auth/login',headers:{host:'leader.example',origin:'https://leader.example'},payload:{email:'deputy@example.com',password}});
      const cookieHeader=login.headers['set-cookie'];const cookie=String(Array.isArray(cookieHeader)?cookieHeader[0]:cookieHeader).split(';')[0];const csrf=login.json().csrf;
      const changed=await app.inject({method:'POST',url:'/admin/api/auth/password',headers:{host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf},payload:{currentPassword:password,newPassword:'New-Password-For-Deputy-987!'}});
      expect(changed.statusCode,changed.body).toBe(200);
      const headers={host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf};
      const policy=await app.inject({method:'POST',url:'/admin/api/field-policy',headers,payload:{field:'garden',required:true}});
      expect(policy.statusCode,policy.body).toBe(200);
      expect(policy.json().result.pendingId).toBeTruthy();
      const cards=await app.inject({method:'POST',url:'/admin/api/card-fields',headers,payload:{hidden:['view']}});
      expect(cards.statusCode,cards.body).toBe(200);
    }finally{await app.close();}

    const broker={id:'e1',name:'Test 1',role:'broker' as const,active:true,permissions:[]};
    const service=new AdminService(s.store,s.tools);
    await expect(service.call(broker,'update_field_policy',{field:'garden',required:true})).rejects.toThrow();
    await expect(service.setCardFields(broker,['view'])).rejects.toThrow('غير مسموح');
  });
});
