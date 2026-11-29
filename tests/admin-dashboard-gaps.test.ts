import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {AdminAuth} from '../src/admin-auth.js';
import {createServer} from '../src/server.js';
import {loadConfig} from '../src/config.js';
import {runDueReports} from '../src/scheduled-reports.js';

const password='Temporary-Password-123!';
const newPassword='New-Password-For-Acme-987!';
const FIXED_NOW=Date.parse('2026-11-18T12:00:00Z');
const NEXT_DAY=Date.parse('2026-11-19T12:00:00Z');
const host={host:'leader.example'};
const origin={host:'leader.example',origin:'https://leader.example'};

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
function post(app:any,auth:{cookie:string;csrf:string},url:string,payload?:unknown){
  return app.inject({method:'POST',url,headers:{...origin,cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:(payload as any)??{}});
}
function get(app:any,auth:{cookie:string},url:string){return app.inject({method:'GET',url,headers:{...host,cookie:auth.cookie}});}
async function insertSchedule(s:any,id:string,employeeId='e0',userId='100'){
  await s.db.query('INSERT INTO report_schedules(id,employee_id,channel,user_id,chat_id,time_hhmm,instructions,last_run_date,active,created_at) VALUES(?,?,?,?,?,?,?,NULL,1,?)',[id,employeeId,'mock',userId,userId,'00:00','تقرير الصباح للمبيعات',FIXED_NOW]);
}
// Runs the real scheduler at a fixed Cairo clock, then restores the store clock.
async function runSchedulerAt(s:any,at:number){const real=s.store.now;s.store.now=()=>at;try{await runDueReports(s.engine);}finally{s.store.now=real;}}
async function firedFor(s:any,scheduleId:string){return (await s.db.query<{id:string}>("SELECT id FROM inbox WHERE id LIKE ?",[`mock:sched-${scheduleId}-%`])).length;}

describe('dashboard actions reach the bot through the shared store',()=>{
  it('a schedule cancelled from the dashboard is no longer fired by the scheduler',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      await insertSchedule(s,'sch1');await insertSchedule(s,'sch2');
      const listed=await get(app,auth,'/admin/api/schedules');
      expect(listed.statusCode,listed.body).toBe(200);
      expect(listed.json().schedules.map((x:any)=>x.id).sort()).toEqual(['sch1','sch2']);
      expect(listed.json().schedules[0]).toMatchObject({employeeName:'Test 0',time:'00:00'});
      const cancelled=await post(app,auth,'/admin/api/schedules/sch2/cancel');
      expect(cancelled.statusCode,cancelled.body).toBe(200);
      expect((await s.db.query<{active:number}>('SELECT active FROM report_schedules WHERE id=?',['sch2']))[0]!.active).toBe(0);
      await runSchedulerAt(s,FIXED_NOW);
      expect(await firedFor(s,'sch1')).toBe(2); // report + chart
      expect(await firedFor(s,'sch2')).toBe(0);
      await runSchedulerAt(s,NEXT_DAY);
      expect(await firedFor(s,'sch2')).toBe(0);
      expect(await firedFor(s,'sch1')).toBe(4);
      const again=await post(app,auth,'/admin/api/schedules/sch2/cancel');
      expect(again.statusCode).toBe(400);
    }finally{await app.close();await s.close();}
  });

  it('an employee disabled from the dashboard is rejected by the bot and accepted again after re-enable',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      expect((await s.store.employee({channel:'mock',userId:'101'})).id).toBe('e1');
      const preview=await post(app,auth,'/admin/api/employees/e1/disable');
      expect(preview.statusCode,preview.body).toBe(200);
      await post(app,auth,'/admin/api/confirm',{pendingId:preview.json().result.pendingId});
      await expect(s.store.employee({channel:'mock',userId:'101'})).rejects.toThrow();
      const enabled=await post(app,auth,'/admin/api/employees/e1/enable');
      expect(enabled.statusCode,enabled.body).toBe(200);
      expect((await s.store.employee({channel:'mock',userId:'101'})).id).toBe('e1');
      expect((await s.db.query("SELECT id FROM audit WHERE kind='dashboard-employee-enable' AND employee_id='e0'"))).toHaveLength(1);
      const already=await post(app,auth,'/admin/api/employees/e1/enable');
      expect(already.statusCode).toBe(400);
    }finally{await app.close();await s.close();}
  });

  it('a memory rule saved from the dashboard is the latest memory the engine reads',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      const value='تقارير مختصرة بالأرقام فقط';
      const preview=await post(app,auth,'/admin/api/memory',{scope:'personal',value});
      expect(preview.statusCode,preview.body).toBe(200);
      await post(app,auth,'/admin/api/confirm',{pendingId:preview.json().result.pendingId});
      // Same query the engine uses to build the personal memory prompt (engine.ts).
      const [latest]=await s.db.query<{value:string}>('SELECT value FROM memory_versions WHERE employee_id=? ORDER BY created_at DESC LIMIT 1',['e0']);
      expect(latest?.value).toContain(value);
    }finally{await app.close();await s.close();}
  });

  it('client requests list rows when the table exists and return an empty list when it is missing',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      await s.db.query('INSERT INTO client_requests(id,employee_id,channel,user_id,chat_id,criteria,label,active,created_at,expires_at) VALUES(?,?,?,?,?,?,?,1,?,?)',['cr1','e0','mock','100','100','{"area":"Madinaty"}','شقق مدينتي',Date.now(),Date.now()+86400000]);
      await s.db.query('INSERT INTO request_matches(request_id,code,notified_at) VALUES(?,?,?)',['cr1','MAD-1',Date.now()]);
      const listed=await get(app,auth,'/admin/api/client-requests');
      expect(listed.statusCode,listed.body).toBe(200);
      expect(listed.json().requests).toHaveLength(1);
      expect(listed.json().requests[0]).toMatchObject({id:'cr1',label:'شقق مدينتي',criteria:{area:'Madinaty'},matchCount:1});

      await s.db.exec('DROP TABLE request_matches; DROP TABLE client_requests;');
      const missing=await get(app,auth,'/admin/api/client-requests');
      expect(missing.statusCode,missing.body).toBe(200);
      expect(missing.json()).toEqual({requests:[]});

      await s.db.exec('CREATE TABLE client_requests(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),channel TEXT NOT NULL,user_id TEXT NOT NULL,chat_id TEXT NOT NULL,criteria TEXT NOT NULL,label TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL);CREATE TABLE request_matches(request_id TEXT NOT NULL REFERENCES client_requests(id) ON DELETE CASCADE,code TEXT NOT NULL,notified_at INTEGER NOT NULL,PRIMARY KEY(request_id,code));');
      await s.db.query('INSERT INTO client_requests(id,employee_id,channel,user_id,chat_id,criteria,label,active,created_at,expires_at) VALUES(?,?,?,?,?,?,?,1,?,?)',['cr2','e0','mock','100','100','{}','طلب جديد',Date.now(),Date.now()+86400000]);
      const recreated=await get(app,auth,'/admin/api/client-requests');
      expect(recreated.json().requests.map((r:any)=>r.id)).toEqual(['cr2']);

      const cancelled=await post(app,auth,'/admin/api/client-requests/cr2/cancel');
      expect(cancelled.statusCode,cancelled.body).toBe(200);
      expect((await get(app,auth,'/admin/api/client-requests')).json().requests).toEqual([]);
      expect((await post(app,auth,'/admin/api/client-requests/cr2/cancel')).statusCode).toBe(400);
    }finally{await app.close();await s.close();}
  });

  it('pages transcripts with a before cursor inside the 30-day window and audits each page',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      const base=Date.now();
      for(let i=0;i<102;i++)await s.db.query('INSERT INTO transcripts(id,employee_id,channel,role,content,created_at) VALUES(?,?,?,?,?,?)',[`t${i}`,'e1','mock','user',`رسالة ${i}`,base-(102-i)*1000]);
      await s.db.query('INSERT INTO transcripts(id,employee_id,channel,role,content,created_at) VALUES(?,?,?,?,?,?)',['old','e1','mock','user','قديمة جدًا',Date.now()-31*86400000]);
      const first=await get(app,auth,'/admin/api/transcripts?employeeId=e1&channel=mock');
      expect(first.statusCode,first.body).toBe(200);
      expect(first.json().entries).toHaveLength(100);expect(first.json().hasMore).toBe(true);
      const second=await get(app,auth,`/admin/api/transcripts?employeeId=e1&channel=mock&before=${first.json().nextBefore}`);
      expect(second.statusCode,second.body).toBe(200);
      expect(second.json().entries.map((e:any)=>e.content)).toEqual(['رسالة 0','رسالة 1']);expect(second.json().hasMore).toBe(false);
      expect(first.body).not.toContain('قديمة جدًا');
      expect((await s.db.query("SELECT id FROM audit WHERE kind='read-transcript'"))).toHaveLength(2);
    }finally{await app.close();await s.close();}
  });
});

describe('dashboard new routes are protected by session and CSRF',()=>{
  it('rejects unauthenticated and non-management callers on every new route',async()=>{
    const {s,app}=await setup();try{
      await insertSchedule(s,'sch1');
      const reads=['/admin/api/schedules','/admin/api/client-requests'];
      for(const url of reads){const r=await app.inject({method:'GET',url,headers:host});expect(r.statusCode).toBe(401);}
      for(const url of ['/admin/api/schedules/sch1/cancel','/admin/api/client-requests/x/cancel','/admin/api/employees/e1/enable']){
        const r=await app.inject({method:'POST',url,headers:{...origin},payload:{}});expect([401,403]).toContain(r.statusCode);
      }
      const auth=await loginAs(app);
      await s.db.query("UPDATE employees SET role='broker' WHERE id='e0'");
      for(const url of reads){const r=await get(app,auth,url);expect(r.statusCode).toBe(401);}
      expect((await post(app,auth,'/admin/api/schedules/sch1/cancel')).statusCode).toBe(401);
      expect((await s.db.query<{active:number}>('SELECT active FROM report_schedules WHERE id=?',['sch1']))[0]!.active).toBe(1);
    }finally{await app.close();await s.close();}
  });

  it('rejects mutations without the CSRF token or from another origin',async()=>{
    const {s,app}=await setup();try{
      await insertSchedule(s,'sch1');
      const auth=await loginAs(app);
      const noCsrf=await app.inject({method:'POST',url:'/admin/api/schedules/sch1/cancel',headers:{...origin,cookie:auth.cookie},payload:{}});
      expect(noCsrf.statusCode).toBe(403);
      const wrongCsrf=await app.inject({method:'POST',url:'/admin/api/schedules/sch1/cancel',headers:{...origin,cookie:auth.cookie,'x-csrf-token':'bad'},payload:{}});
      expect(wrongCsrf.statusCode).toBe(403);
      const cross=await app.inject({method:'POST',url:'/admin/api/schedules/sch1/cancel',headers:{host:'leader.example',origin:'https://attacker.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{}});
      expect(cross.statusCode).toBe(403);
      const enableNoCsrf=await app.inject({method:'POST',url:'/admin/api/employees/e1/enable',headers:{...origin,cookie:auth.cookie},payload:{}});
      expect(enableNoCsrf.statusCode).toBe(403);
      expect((await s.db.query<{active:number}>('SELECT active FROM report_schedules WHERE id=?',['sch1']))[0]!.active).toBe(1);
    }finally{await app.close();await s.close();}
  });
});
