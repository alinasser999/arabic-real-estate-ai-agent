import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {AdminAuth} from '../src/admin-auth.js';
import {createServer} from '../src/server.js';
import {loadConfig} from '../src/config.js';
import {KnowledgePipeline} from '../src/knowledge.js';
import {randomUUID} from 'node:crypto';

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

describe('management dashboard HTTP boundary',()=>{
  it('serves an Arabic right-to-left shell with no-cache and security headers',async()=>{
    const {s,app}=await setup();try{
      const response=await app.inject({method:'GET',url:'/admin'});
      expect(response.statusCode).toBe(200);expect(response.body).toContain('dir="rtl"');expect(response.headers['cache-control']).toContain('no-store');expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(response.body).toContain('الفريق والصلاحيات');expect(response.body).toContain('أوامر المساعد');
      const script=await app.inject({method:'GET',url:'/admin/app.js'});expect(script.statusCode).toBe(200);expect(()=>new Function(script.body)).not.toThrow();expect(script.body).toContain('textContent');expect(script.body).not.toContain('.innerHTML');expect(script.body).toContain('const formElement=event.currentTarget');expect(script.body).not.toContain('event.currentTarget.reset()');expect(script.body).toContain('w.testResult=result');expect(script.body).toContain('await renderWorkflows();await renderWorkflowHistory();renderWorkflowDraft(result)');
    }finally{await app.close();await s.close();}
  });

  it('requires same-origin login, hides session tokens, and rotates the temporary password',async()=>{
    const {s,app}=await setup();try{
      const cross=await app.inject({method:'POST',url:'/admin/api/auth/login',headers:{host:'leader.example',origin:'https://attacker.example'},payload:{email:'leader@example.com',password}});
      expect(cross.statusCode).toBe(403);
      const login=await app.inject({method:'POST',url:'/admin/api/auth/login',headers:{host:'leader.example',origin:'https://leader.example'},payload:{email:'leader@example.com',password}});
      expect(login.statusCode).toBe(200);expect(login.json().forcePasswordChange).toBe(true);expect(login.body).not.toContain('token');
      const cookie=cookieOf(login);const session=await app.inject({method:'GET',url:'/admin/api/auth/session',headers:{host:'leader.example',cookie}});
      expect(session.json().authenticated).toBe(true);expect(session.json().csrf).toBeTruthy();
      const csrf=session.json().csrf;
      const denied=await app.inject({method:'POST',url:'/admin/api/auth/password',headers:{host:'leader.example',origin:'https://leader.example',cookie},payload:{currentPassword:password,newPassword:'New-Password-For-Acme-987!'}});
      expect(denied.statusCode).toBe(403);
      const changed=await app.inject({method:'POST',url:'/admin/api/auth/password',headers:{host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf},payload:{currentPassword:password,newPassword:'New-Password-For-Acme-987!'}});
      expect(changed.statusCode).toBe(200);
      const sessionAfter=await app.inject({method:'GET',url:'/admin/api/auth/session',headers:{host:'leader.example',cookie}});
      expect(sessionAfter.json().forcePasswordChange).toBe(false);
    }finally{await app.close();await s.close();}
  });

  it('clears the cookie on logout and gives unknown emails the same login response',async()=>{
    const {s,app}=await setup();try{
      const unknown=await app.inject({method:'POST',url:'/admin/api/auth/login',headers:{host:'leader.example',origin:'https://leader.example'},payload:{email:'unknown@example.com',password}});
      const bad=await app.inject({method:'POST',url:'/admin/api/auth/login',headers:{host:'leader.example',origin:'https://leader.example'},payload:{email:'leader@example.com',password:'wrong'}});
      expect(unknown.statusCode).toBe(bad.statusCode);expect(unknown.body).toBe(bad.body);
      const login=await app.inject({method:'POST',url:'/admin/api/auth/login',headers:{host:'leader.example',origin:'https://leader.example'},payload:{email:'leader@example.com',password}});
      const logout=await app.inject({method:'POST',url:'/admin/api/auth/logout',headers:{host:'leader.example',origin:'https://leader.example',cookie:cookieOf(login),'x-csrf-token':login.json().csrf}});
      expect(logout.statusCode).toBe(200);expect(logout.headers['set-cookie']).toContain('Max-Age=0');
    }finally{await app.close();await s.close();}
  });

  it('manages Telegram enrollment, roles, and explicit HR permissions through previews',async()=>{
    const {s,app}=await setup();try{
      const unauth=await app.inject({method:'GET',url:'/admin/api/employees'});expect(unauth.statusCode).toBe(401);
      const auth=await loginAs(app);
      const list=await app.inject({method:'GET',url:'/admin/api/employees',headers:{host:'leader.example',cookie:auth.cookie}});
      expect(list.statusCode).toBe(200);expect(list.json().employees.some((e:any)=>e.id==='e1')).toBe(true);expect(list.body).not.toContain('password_hash');
      await s.store.enroll({channel:'telegram',userId:'909',chatId:'909'});
      const create=await app.inject({method:'POST',url:'/admin/api/employees',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{employeeId:'new-broker',name:'Broker new',role:'broker',telegramUserId:'909',verifiedOutsideChannel:true}});
      expect(create.statusCode,create.body).toBe(200);const created=create.json().result;expect(created.pendingId).toBeTruthy();expect(await s.db.query('SELECT id FROM employees WHERE id=?',['new-broker'])).toHaveLength(0);
      const confirm=await app.inject({method:'POST',url:'/admin/api/confirm',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{pendingId:created.pendingId}});
      expect(confirm.statusCode).toBe(200);expect((await s.store.employee({channel:'telegram',userId:'909'})).role).toBe('broker');
      const promote=await app.inject({method:'POST',url:'/admin/api/employees/e1/role',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{role:'hr'}});
      expect(promote.statusCode).toBe(200);const rolePreview=promote.json().result;
      await app.inject({method:'POST',url:'/admin/api/confirm',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{pendingId:rolePreview.pendingId}});
      const grant=await app.inject({method:'POST',url:'/admin/api/employees/e1/permissions',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{permissions:['contacts.read']}});
      expect(grant.statusCode).toBe(200);const permissionPreview=grant.json().result;
      await app.inject({method:'POST',url:'/admin/api/confirm',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{pendingId:permissionPreview.pendingId}});
      expect((await s.store.employee({channel:'mock',userId:'101'})).permissions).toContain('contacts.read');
      const self=await app.inject({method:'POST',url:'/admin/api/employees/e0/role',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{role:'broker'}});
      expect(self.statusCode).toBe(400);
    }finally{await app.close();await s.close();}
  });

  it('reviews personal/global behavior, field rules, approved knowledge, and audit history',async()=>{
    const {s,app}=await setup();try{
      s.tools.knowledge=new KnowledgePipeline(s.store);const auth=await loginAs(app);
      const [personal]=await s.db.query('SELECT * FROM memory_versions');expect(personal).toBeUndefined();
      await s.db.query('INSERT INTO memory_versions(id,employee_id,value,created_at) VALUES(?,?,?,?)',['m1','e0','أسلوب مختصر',Date.now()]);
      await s.db.query('INSERT INTO memory_versions(id,employee_id,value,created_at) VALUES(?,?,?,?)',['m2','e6','ذاكرة مدير آخر',Date.now()+1]);
      const memory=await app.inject({method:'GET',url:'/admin/api/memory',headers:{host:'leader.example',cookie:auth.cookie}});
      expect(memory.statusCode).toBe(200);expect(memory.body).toContain('أسلوب مختصر');expect(memory.body).not.toContain('ذاكرة مدير آخر');
      const secret=await app.inject({method:'POST',url:'/admin/api/memory',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{scope:'personal',value:'api_key=DEMO_NOT_A_REAL_SECRET_12345'}});
      expect(secret.statusCode).toBe(400);expect(await s.db.query("SELECT id FROM pending WHERE employee_id='e0' AND status='pending'")).toHaveLength(0);
      const global=await app.inject({method:'POST',url:'/admin/api/memory',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{scope:'global',value:'خلي التقارير مختصرة'}});
      expect(global.statusCode,global.body).toBe(200);const proposal=global.json().result;expect(proposal.pendingId).toBeTruthy();expect(await s.db.query("SELECT id FROM memory_versions WHERE employee_id='*'")).toHaveLength(0);
      await app.inject({method:'POST',url:'/admin/api/confirm',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{pendingId:proposal.pendingId}});
      expect(await s.db.query("SELECT id FROM memory_versions WHERE employee_id='*'")).toHaveLength(1);
      const policy=await app.inject({method:'POST',url:'/admin/api/field-policy',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{field:'images',required:false}});
      expect(policy.statusCode).toBe(200);expect(policy.json().result.pendingId).toBeTruthy();
      await app.inject({method:'POST',url:'/admin/api/confirm',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{pendingId:policy.json().result.pendingId}});
      const doc={id:'dashboard-guide',title:'دليل تجريبي',kind:'domain',audience:'all',source:'manual:dashboard-guide',demo:true,text:'المقدم جزء من قيمة الوحدة ويُراجع دائمًا من العرض المعتمد.'};
      const knowledge=await app.inject({method:'POST',url:'/admin/api/knowledge',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:doc});
      expect(knowledge.statusCode,knowledge.body).toBe(200);expect(knowledge.json().result.pendingId).toBeTruthy();
      await app.inject({method:'POST',url:'/admin/api/confirm',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{pendingId:knowledge.json().result.pendingId}});
      const audit=await app.inject({method:'GET',url:'/admin/api/audit?technical=1',headers:{host:'leader.example',cookie:auth.cookie}});
      expect(audit.statusCode).toBe(200);expect(audit.json().days.flatMap((day:any)=>day.items).some((item:any)=>item.kind==='dashboard-login')).toBe(true);
    }finally{await app.close();await s.close();}
  });

  it('cancels a dashboard preview without committing it and keeps actor ownership',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      const preview=await app.inject({method:'POST',url:'/admin/api/memory',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{scope:'personal',value:'تقارير مختصرة'}});
      const id=preview.json().result.pendingId;
      const cancelled=await app.inject({method:'POST',url:'/admin/api/cancel',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{pendingId:id}});
      expect(cancelled.statusCode,cancelled.body).toBe(200);
      expect(await s.db.query("SELECT id FROM memory_versions WHERE employee_id='e0'")).toHaveLength(0);
      const confirm=await app.inject({method:'POST',url:'/admin/api/confirm',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{pendingId:id}});
      expect(confirm.statusCode).toBe(400);
    }finally{await app.close();await s.close();}
  });

  it('records an audit entry before returning requested conversation text',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);
      await s.db.query('INSERT INTO transcripts(id,employee_id,channel,role,content,created_at) VALUES(?,?,?,?,?,?)',['t1','e1','mock','user','ابحث عن شقق في مدينتي',Date.now()]);
      const read=await app.inject({method:'GET',url:'/admin/api/transcripts?employeeId=e1&channel=mock',headers:{host:'leader.example',cookie:auth.cookie}});
      expect(read.statusCode,read.body).toBe(200);expect(read.body).toContain('ابحث عن شقق');
      const audits=await s.db.query<{kind:string;details:string}>('SELECT kind,details FROM audit WHERE kind=?',['read-transcript']);
      expect(audits).toHaveLength(1);expect(JSON.parse(audits[0]!.details)).toMatchObject({employeeId:'e1',channel:'mock'});
    }finally{await app.close();await s.close();}
  });

  it('rejects transcript access to non-management employees and transcript fields from the browser',async()=>{
    const {s,app}=await setup();try{
      const {cookie,csrf}=await loginAs(app);
      await s.db.query("UPDATE employees SET role='broker' WHERE id='e0'");
      const denied=await app.inject({method:'GET',url:'/admin/api/transcripts?employeeId=e1&channel=mock',headers:{host:'leader.example',cookie}});
      expect(denied.statusCode).toBe(401);
    }finally{await app.close();await s.close();}
  });

  it('suspension revokes sessions and clears pending operation and outbound payloads',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);const pendingId=randomUUID();
      await s.db.query("INSERT INTO pending(id,employee_id,channel,kind,payload,expected,status,expires_at) VALUES(?,?,?,?,?,?,'pending',?)",[pendingId,'e1','mock','update',JSON.stringify({ownerPhone:'01011112222'}),'',Date.now()+60000]);
      await s.db.query("INSERT INTO outbox(id,channel,user_id,chat_id,employee_id,body,status,next_at,created_at) VALUES(?,?,?,?,?,?,'queued',?,?)",['out1','mock','101','101','e1',JSON.stringify({text:'internal queued text'}),Date.now(),Date.now()]);
      await s.db.query('INSERT INTO sessions(employee_id,channel,body,updated_at) VALUES(?,?,?,?)',['e1','mock','[]',Date.now()]);
      const preview=await app.inject({method:'POST',url:'/admin/api/employees/e1/disable',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf}});
      const id=preview.json().result.pendingId;
      await app.inject({method:'POST',url:'/admin/api/confirm',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{pendingId:id}});
      const [pending]=await s.db.query<{status:string;payload:string}>('SELECT status,payload FROM pending WHERE id=?',[pendingId]);expect(pending).toMatchObject({status:'cancelled',payload:'{}'});
      const [outbox]=await s.db.query<{status:string;body:string}>('SELECT status,body FROM outbox WHERE id=?',['out1']);expect(outbox).toMatchObject({status:'cancelled',body:'{}'});
      expect(await s.db.query('SELECT employee_id FROM sessions WHERE employee_id=?',['e1'])).toHaveLength(0);
      await expect(s.store.employee({channel:'mock',userId:'101'})).rejects.toThrow();
    }finally{await app.close();await s.close();}
  });

  it('does not let employee enrollment overwrite an existing employee or relink an active Telegram identity',async()=>{
    const {s,app}=await setup();try{
      const auth=await loginAs(app);await s.store.enroll({channel:'telegram',userId:'909',chatId:'909'});
      const payload={employeeId:'e1',name:'Escalation attempt',role:'director',telegramUserId:'909',verifiedOutsideChannel:true};
      const duplicate=await app.inject({method:'POST',url:'/admin/api/employees',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload});
      expect(duplicate.statusCode).toBe(400);expect((await s.store.employee({channel:'mock',userId:'101'})).name).toBe('Test 1');
      await s.db.query('INSERT INTO identities(channel,user_id,employee_id) VALUES(?,?,?)',['telegram','101','e1']);await s.store.enroll({channel:'telegram',userId:'101',chatId:'101'});
      const linked=await app.inject({method:'POST',url:'/admin/api/employees',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{...payload,employeeId:'fresh-id',telegramUserId:'101'}});
      expect(linked.statusCode).toBe(400);expect(await s.db.query('SELECT id FROM employees WHERE id=?',['fresh-id'])).toHaveLength(0);
    }finally{await app.close();await s.close();}
  });

  it('protects workflow management routes behind the same session and CSRF boundary',async()=>{
    const {s,app}=await setup();try{
      const unauth=await app.inject({method:'GET',url:'/admin/api/workflows'});expect(unauth.statusCode).toBe(401);
      const auth=await loginAs(app);
      const list=await app.inject({method:'GET',url:'/admin/api/workflows',headers:{host:'leader.example',cookie:auth.cookie}});expect(list.statusCode).toBe(200);expect(list.json().workflows).toEqual([]);
      const cross=await app.inject({method:'POST',url:'/admin/api/workflows/draft',headers:{host:'leader.example',origin:'https://attacker.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{description:'أمر مركب للاختبار الوهمي'}});expect(cross.statusCode).toBe(403);
    }finally{await app.close();await s.close();}
  });
});
