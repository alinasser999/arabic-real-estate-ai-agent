import {describe,it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {createDemo} from '../src/testing.js';
import {AdminAuth} from '../src/admin-auth.js';
import {createServer} from '../src/server.js';
import {loadConfig} from '../src/config.js';

const password='Temporary-Password-123!';
const newPassword='New-Password-For-Acme-987!';
const host={host:'leader.example'};
const origin={host:'leader.example',origin:'https://leader.example'};
const NOW=Date.now();

async function setup(){
  const s=await createDemo();const auth=new AdminAuth(s.store);await auth.createAccount('e0','leader@example.com',password);
  const app=createServer(s.engine,loadConfig({NODE_ENV:'test',CHANNEL:'mock'}));await app.ready();return {s,app};
}
function cookieOf(response:any){const header=response.headers['set-cookie'];const first=Array.isArray(header)?header[0]:header;return String(first).split(';')[0];}
async function loginAs(app:any){
  const login=await app.inject({method:'POST',url:'/admin/api/auth/login',headers:origin,payload:{email:'leader@example.com',password}});
  const cookie=cookieOf(login);const csrf=login.json().csrf;
  const changed=await app.inject({method:'POST',url:'/admin/api/auth/password',headers:{...origin,cookie,'x-csrf-token':csrf},payload:{currentPassword:password,newPassword}});
  expect(changed.statusCode,changed.body).toBe(200);
  return {cookie,csrf};
}
function get(app:any,auth:{cookie:string},url:string){return app.inject({method:'GET',url,headers:{...host,cookie:auth.cookie}});}
async function record(s:any,{op=randomUUID(),kind,code=null,employee='e0',outcome='committed',at=NOW-1000,source='dashboard',details={}}:{op?:string;kind:string;code?:string|null;employee?:string|null;outcome?:string;at?:number;source?:string;details?:unknown}){
  const id=randomUUID();
  await s.db.query('INSERT INTO audit(id,operation_id,employee_id,source,kind,code,details,outcome,created_at) VALUES(?,?,?,?,?,?,?,?,?)',[id,op,employee,source,kind,code,JSON.stringify(details),outcome,at]);
  return {id,op};
}
async function observe(s:any,{id=randomUUID(),source='bot',actor=null,code,before,after,at=NOW-1000}:{id?:string;source?:string;actor?:string|null;code:string;before:unknown;after:unknown;at?:number}){
  await s.db.query('INSERT INTO changes(id,source,actor,code,before_value,after_value,observed_at,event_time) VALUES(?,?,?,?,?,?,?,?)',[id,source,actor,code,JSON.stringify(before),JSON.stringify(after),at,at]);
}
async function list(app:any,auth:{cookie:string},query=''){
  const response=await get(app,auth,'/admin/api/audit'+(query?'?'+query:''));
  expect(response.statusCode,response.body).toBe(200);
  return response.json();
}
const itemsOf=(body:any):any[]=>body.days.flatMap((day:any)=>day.items);

describe('manager activity log',()=>{
  it('a preview and its commit with the same operation id are one item marked done',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      await record(s,{op:'op-a',kind:'update',code:'M-01',outcome:'intent',at:NOW-5000});
      await record(s,{op:'op-a',kind:'update',code:'M-01',outcome:'committed',at:NOW-4000});
      const body=await list(app,auth);
      const matches=itemsOf(body).filter((item:any)=>item.operationId==='op-a');
      expect(matches).toHaveLength(1);
      expect(matches[0]).toMatchObject({status:'done',statusLabel:'تم',code:'M-01',category:'units',employeeName:'Test 0'});
    }finally{await app.close();await s.close();}
  });

  it('intent-only previews show as awaiting confirmation until they expire',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      await s.db.query("INSERT INTO pending(id,employee_id,channel,kind,payload,expected,status,expires_at) VALUES(?,?,?,?,?,?,?,?)",['pend-live','e0','dashboard','create','{}','x','pending',NOW+600000]);
      await s.db.query("INSERT INTO pending(id,employee_id,channel,kind,payload,expected,status,expires_at) VALUES(?,?,?,?,?,?,?,?)",['pend-old','e0','dashboard','create','{}','x','pending',NOW-1000]);
      await record(s,{op:'pend-live',kind:'create',code:'N-201',outcome:'intent',at:NOW-3000});
      await record(s,{op:'pend-old',kind:'create',code:'N-202',outcome:'intent',at:NOW-2000});
      const byOp=(body:any,op:string)=>itemsOf(body).find((item:any)=>item.operationId===op);
      const body=await list(app,auth);
      expect(byOp(body,'pend-live')).toMatchObject({status:'pending',statusLabel:'بانتظار التأكيد'});
      expect(byOp(body,'pend-old')).toMatchObject({status:'expired',statusLabel:'انتهت'});
    }finally{await app.close();await s.close();}
  });

  it('technical rows are hidden by default and shown with technical=1',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      await record(s,{kind:'dashboard-login',at:NOW-2000});
      const hidden=await list(app,auth);
      expect(itemsOf(hidden).some((item:any)=>item.kind==='dashboard-login')).toBe(false);
      const shown=await list(app,auth,'technical=1');
      expect(itemsOf(shown).some((item:any)=>item.kind==='dashboard-login'&&item.category==='technical')).toBe(true);
    }finally{await app.close();await s.close();}
  });

  it('a manual sheet edit appears with its diff and the manual actor',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      await observe(s,{source:'manual-observed',code:'M-07',before:{status:'available'},after:{status:'sold'},at:NOW-3000});
      const body=await list(app,auth);
      const manual=itemsOf(body).find((item:any)=>item.employeeName==='تعديل يدوي في الشيت');
      expect(manual).toMatchObject({code:'M-07',status:'done'});
      expect(manual.sentence).toContain('حالة M-07 من متاح إلى مباع');
      expect(manual.diff).toEqual([{field:'الحالة',before:'متاح',after:'مباع'}]);
    }finally{await app.close();await s.close();}
  });

  it('a price change is categorised as price, counted in the summary and returned with old and new values',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      const {id,op}=await record(s,{op:'op-price',kind:'update',code:'M-12',at:NOW-2500});
      await observe(s,{id:op,code:'M-12',before:{price:3500000,status:'available'},after:{price:3200000,status:'available'},at:NOW-2500});
      const body=await list(app,auth);
      const priced=itemsOf(body).find((item:any)=>item.operationId==='op-price');
      expect(priced).toMatchObject({category:'price',priceChanged:true,status:'done'});
      expect(priced.sentence).toContain('سعر M-12 من 3,500,000 إلى 3,200,000');
      expect(body.summary.priceChanges).toBe(1);
      expect(body.summary.unitChanges).toBeGreaterThanOrEqual(1);
      const details=await get(app,auth,'/admin/api/audit/'+id);
      expect(details.statusCode,details.body).toBe(200);
      expect(details.json().diff).toEqual([{field:'السعر',before:'3,500,000',after:'3,200,000'}]);
    }finally{await app.close();await s.close();}
  });

  it('filters by employee, unit code and category',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      await record(s,{op:'op-e1',kind:'update',code:'M-20',employee:'e1',at:NOW-2000});
      await record(s,{kind:'read-transcript',details:{employeeId:'e1'},at:NOW-1500});
      await observe(s,{id:'op-e1',code:'M-20',actor:'e1',before:{status:'available'},after:{status:'reserved'},at:NOW-2000});
      const byEmployee=itemsOf(await list(app,auth,'employeeId=e1'));
      expect(byEmployee.length).toBeGreaterThan(0);
      expect(byEmployee.every((item:any)=>item.employeeId==='e1')).toBe(true);
      const byCode=itemsOf(await list(app,auth,'code=m-20'));
      expect(byCode.map((item:any)=>item.operationId)).toEqual(['op-e1']);
      const privacy=itemsOf(await list(app,auth,'kind=privacy'));
      expect(privacy.length).toBeGreaterThan(0);
      expect(privacy.every((item:any)=>item.category==='privacy')).toBe(true);
      expect(privacy[0].sentence).toContain('فتح محادثات Test 1');
    }finally{await app.close();await s.close();}
  });

  it('maps sheet actions, filters them and keeps period counts across filters',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      for(const [kind,code] of [['create','A-1'],['batch-update','E-1'],['price','E-2'],['archive','D-1'],['delete','D-2'],['clear-rows','D-3'],['report','R-1']])await record(s,{kind,code});
      await observe(s,{source:'manual-observed',code:'E-3',before:{status:'available'},after:{status:'sold'}});
      await record(s,{kind:'update',code:'E-4',outcome:'failed'});
      const batch=await record(s,{kind:'batch-update',code:'D-4'});
      await observe(s,{id:batch.op+':D-4',code:'D-4',before:{status:'available'},after:{status:'archived'}});
      const results=await list(app,auth,'action=delete');
      expect(itemsOf(results).map(item=>[item.action,item.code]).sort()).toEqual([['delete','D-1'],['delete','D-2'],['delete','D-3'],['delete','D-4']]);
      expect(results.summary).toMatchObject({add:1,edit:3,delete:4,failedOrUncertain:1});
      expect(itemsOf(await list(app,auth,'action=add')).map(item=>item.code)).toEqual(['A-1']);
      expect(itemsOf(await list(app,auth,'action=edit&status=done')).map(item=>item.code).sort()).toEqual(['E-1','E-2','E-3']);
      expect(itemsOf(await list(app,auth)).find(item=>item.code==='R-1').action).toBeNull();
      expect((await get(app,auth,'/admin/api/audit?action=invalid')).statusCode).toBe(400);
    }finally{await app.close();await s.close();}
  });

  it('reads and audits the snippet only for managers and only in the same employee channel',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      const at=NOW-10000;
      const {id}=await record(s,{kind:'update',code:'M-12',employee:'e1',source:'telegram',at});
      for(const [employee,channel,role,content,offset] of [
        ['e1','telegram','user','old',-181000],['e1','telegram','user','trigger',-10],
        ['e1','whatsapp','user','other channel',-8],['e0','telegram','user','other employee',-6],
        ['e1','telegram','assistant','reply',10],['e1','telegram','user','next request',20]
      ] as const)await s.db.query('INSERT INTO transcripts(id,employee_id,channel,role,content,created_at) VALUES(?,?,?,?,?,?)',[randomUUID(),employee,channel,role,content,at+offset]);
      const url='/admin/api/audit/'+id;
      const details=await get(app,auth,url);
      expect(details.statusCode,details.body).toBe(200);
      expect(details.json().conversation.map((entry:any)=>entry.content)).toEqual(['trigger','reply']);
      await s.db.query("UPDATE employees SET role='deputy' WHERE id='e0'");
      expect((await get(app,auth,url)).json().conversation.map((entry:any)=>entry.content)).toEqual(['trigger','reply']);
      const dashboard=await record(s,{kind:'update',employee:'e1',source:'dashboard',at});
      expect((await get(app,auth,'/admin/api/audit/'+dashboard.id)).json().conversation).toEqual([]);
      await s.db.query("UPDATE employees SET role='broker' WHERE id='e0'");
      expect((await get(app,auth,url)).statusCode).toBe(401);
      const reads=await s.db.query("SELECT details FROM audit WHERE kind='read-transcript'");
      expect(reads).toHaveLength(2);
      expect(JSON.parse(reads[0].details)).toMatchObject({employeeId:'e1',channel:'telegram',around:at});
    }finally{await app.close();await s.close();}
  });

  it('owner values never appear in list items',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      await record(s,{op:'op-owner',kind:'update',code:'M-30',at:NOW-1800});
      await observe(s,{id:'op-owner',code:'M-30',before:{ownerName:'Owner Secret Name',ownerPhone:'0100-SECRET-1',address:'عنوان قديم'},after:{ownerName:'Owner New Name',ownerPhone:'0100-SECRET-2',address:'عنوان جديد'},at:NOW-1800});
      const response=await get(app,auth,'/admin/api/audit');
      const raw=response.body;
      expect(raw).not.toContain('Owner Secret Name');
      expect(raw).not.toContain('Owner New Name');
      expect(raw).not.toContain('SECRET');
      const owner=itemsOf(response.json()).find((item:any)=>item.operationId==='op-owner');
      expect(owner.diff).toContainEqual({field:'بيانات المالك',before:null,after:null,masked:true});
      expect(owner.sentence).toContain('العنوان');
    }finally{await app.close();await s.close();}
  });

  it('paginates 50 items per page with nextCursor',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      for(let i=0;i<55;i++)await record(s,{kind:'update',code:`P-${i}`,at:NOW-10000-i});
      const first=await list(app,auth);
      expect(itemsOf(first)).toHaveLength(50);
      expect(first.nextCursor).toBe('50');
      const second=await list(app,auth,`cursor=${first.nextCursor}`);
      expect(second.nextCursor).toBeNull();
      expect(itemsOf(second).length).toBe(first.total-50);
    }finally{await app.close();await s.close();}
  });

  it('requires an authenticated admin session; a demoted session is rejected',async()=>{
    const {s,app}=await setup();try{
      const anonymous=await app.inject({method:'GET',url:'/admin/api/audit',headers:host});
      expect(anonymous.statusCode).toBe(401);
      const auth=await loginAs(app);
      await s.db.query("UPDATE employees SET role='broker' WHERE id='e0'");
      const broker=await get(app,auth,'/admin/api/audit');
      expect(broker.statusCode).toBe(401);
    }finally{await app.close();await s.close();}
  });
});
