import {describe,it,expect} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createDemo} from '../src/testing.js';
import {AdminAuth} from '../src/admin-auth.js';
import {createServer} from '../src/server.js';
import {loadConfig} from '../src/config.js';
import {connect} from '../src/db.js';
import {Store} from '../src/store.js';
import {normalizeTelegram} from '../src/telegram.js';

const password='Temporary-Password-123!';
const newPassword='New-Password-For-Acme-987!';
async function setup(){
  const s=await createDemo();const auth=new AdminAuth(s.store);await auth.createAccount('e0','leader@example.com',password);
  const app=createServer(s.engine,loadConfig({NODE_ENV:'test',CHANNEL:'mock'}));await app.ready();return {s,app};
}
function cookieOf(response:any){const header=response.headers['set-cookie'];const first=Array.isArray(header)?header[0]:header;return String(first).split(';')[0];}
async function login(app:any,email:string){
  const result=await app.inject({method:'POST',url:'/admin/api/auth/login',headers:{host:'leader.example',origin:'https://leader.example'},payload:{email,password}});
  const cookie=cookieOf(result);const csrf=result.json().csrf;
  const changed=await app.inject({method:'POST',url:'/admin/api/auth/password',headers:{host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf},payload:{currentPassword:password,newPassword}});
  expect(changed.statusCode,changed.body).toBe(200);return {cookie,csrf};
}
const write=(auth:{cookie:string;csrf:string})=>({host:'leader.example',origin:'https://leader.example',cookie:auth.cookie,'x-csrf-token':auth.csrf});

describe('Telegram enrollment requests',()=>{
  it('captures the Telegram display name and username from inbound messages',()=>{
    const named=normalizeTelegram({update_id:1,message:{message_id:1,from:{id:9,is_bot:false,first_name:'Sara',last_name:'  Ali ',username:'sara_a'},chat:{id:9,type:'private'},text:'hi'}});
    expect(named).toMatchObject({userId:'9',displayName:'Sara Ali',username:'sara_a'});
    const bare=normalizeTelegram({update_id:2,message:{message_id:2,from:{id:10,is_bot:false,first_name:'Omar'},chat:{id:10,type:'private'},text:'hi'}});
    expect(bare).toMatchObject({displayName:'Omar'});expect(bare).not.toHaveProperty('username');
  });

  it('stores the requester name on enrollment and refreshes it on repeat messages',async()=>{
    const s=await createDemo();try{
      await s.store.enroll({channel:'telegram',userId:'555',chatId:'555',displayName:'Old Name',username:'old'});
      const createdAt=(await s.db.query<{created_at:number}>('SELECT created_at FROM enrollments WHERE user_id=?',['555']))[0]!.created_at;
      await s.store.enroll({channel:'telegram',userId:'555',chatId:'555',displayName:'New Name',username:'new'});
      const [row]=await s.db.query<{display_name:string;username:string;created_at:number}>('SELECT display_name,username,created_at FROM enrollments WHERE user_id=?',['555']);
      expect(row).toMatchObject({display_name:'New Name',username:'new'});expect(row!.created_at).toBe(createdAt);
    }finally{await s.close();}
  });

  it('upgrades an enrollments table from an older release without losing rows',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'enroll-upgrade-'));const file=join(dir,'old.db');
    const old=new DatabaseSync(file);old.exec("CREATE TABLE enrollments(channel TEXT NOT NULL,user_id TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL,PRIMARY KEY(channel,user_id));INSERT INTO enrollments VALUES('telegram','42',1700000000000);");old.close();
    const db=await connect('sqlite:'+file);try{
      const columns=(await db.query<{name:string}>("SELECT name FROM pragma_table_info('enrollments')")).map(column=>column.name);
      expect(columns).toEqual(expect.arrayContaining(['display_name','username']));
      expect(await db.query('SELECT user_id FROM enrollments')).toEqual([{user_id:'42'}]);
      await new Store(db).enroll({channel:'telegram',userId:'42',chatId:'42',displayName:'Upgraded'});
      expect(await db.query('SELECT display_name FROM enrollments WHERE user_id=?',['42'])).toEqual([{display_name:'Upgraded'}]);
    }finally{await db.close();}
  });

  it('answers an unknown user once per hour in plain Arabic while keeping the request',async()=>{
    const s=await createDemo();try{
      const reply='أهلاً! 👋 حسابك لسه مش مفعّل. بعتنا طلبك للإدارة، وأول ما يوافقوا هتقدر تستخدمني على طول.';
      await s.store.accept({id:'a1',channel:'mock',userId:'777',chatId:'777',chatType:'private',text:'hi',displayName:'Sara Ali',username:'sara'});await s.engine.drain();
      await s.store.accept({id:'a2',channel:'mock',userId:'777',chatId:'777',chatType:'private',text:'hello?',displayName:'Sara Ali',username:'sara'});await s.engine.drain();
      const replies=s.messages.filter(m=>m.to==='777').map(m=>m.text);
      expect(replies).toEqual([reply]);
      expect(await s.db.query('SELECT display_name,username FROM enrollments WHERE user_id=?',['777'])).toEqual([{display_name:'Sara Ali',username:'sara'}]);
    }finally{await s.close();}
  });

  it('requires a session, same origin and the CSRF header before accepting or rejecting',async()=>{
    const {s,app}=await setup();try{
      await s.store.enroll({channel:'telegram',userId:'4242',chatId:'4242',displayName:'Nour Hany',username:'nour'});
      const body={telegramUserId:'4242',name:'Nour Hany',role:'broker'};
      const anon=await app.inject({method:'POST',url:'/admin/api/enrollments/accept',headers:{host:'leader.example',origin:'https://leader.example'},payload:body});
      expect(anon.statusCode).toBe(401);
      const auth=await login(app,'leader@example.com');
      const noCsrf=await app.inject({method:'POST',url:'/admin/api/enrollments/accept',headers:{host:'leader.example',origin:'https://leader.example',cookie:auth.cookie},payload:body});
      expect(noCsrf.statusCode).toBe(403);
      const cross=await app.inject({method:'POST',url:'/admin/api/enrollments/4242/reject',headers:{host:'leader.example',origin:'https://attacker.example',cookie:auth.cookie,'x-csrf-token':auth.csrf},payload:{}});
      expect(cross.statusCode).toBe(403);
      expect(await s.db.query('SELECT user_id FROM enrollments WHERE user_id=?',['4242'])).toHaveLength(1);
      expect(await s.db.query('SELECT id FROM employees WHERE id=?',['emp-4242'])).toHaveLength(0);
    }finally{await app.close();await s.close();}
  });

  it('rejects an accept that is not marked as verified outside Telegram',async()=>{
    const {s,app}=await setup();try{
      await s.store.enroll({channel:'telegram',userId:'4343',chatId:'4343',displayName:'Spoofed Name'});
      const auth=await login(app,'leader@example.com');
      const unverified=await app.inject({method:'POST',url:'/admin/api/enrollments/accept',headers:write(auth),payload:{telegramUserId:'4343',name:'Spoofed Name',role:'broker'}});
      expect(unverified.statusCode).toBe(400);
      const falsy=await app.inject({method:'POST',url:'/admin/api/enrollments/accept',headers:write(auth),payload:{telegramUserId:'4343',name:'Spoofed Name',role:'broker',verifiedOutsideChannel:false}});
      expect(falsy.statusCode).toBe(400);
      expect(await s.db.query('SELECT user_id FROM enrollments WHERE user_id=?',['4343'])).toHaveLength(1);
      expect(await s.db.query('SELECT id FROM employees WHERE id=?',['emp-4343'])).toHaveLength(0);
    }finally{await app.close();await s.close();}
  });

  it('accepts a request into an employee with identity, welcome message and audit, then hides it',async()=>{
    const {s,app}=await setup();try{
      await s.store.enroll({channel:'telegram',userId:'4242',chatId:'4242',displayName:'Nour Hany',username:'nour'});
      const auth=await login(app,'leader@example.com');
      const accepted=await app.inject({method:'POST',url:'/admin/api/enrollments/accept',headers:write(auth),payload:{telegramUserId:'4242',name:'Nour Hany',role:'broker',verifiedOutsideChannel:true}});
      expect(accepted.statusCode,accepted.body).toBe(200);expect(accepted.json()).toMatchObject({accepted:true,employeeId:'emp-4242',name:'Nour Hany',role:'broker'});
      expect(JSON.parse((await s.db.query<{details:string}>("SELECT details FROM audit WHERE kind='dashboard-enroll-accept'"))[0]!.details)).toMatchObject({verifiedOutsideChannel:true});
      expect(await s.store.employee({channel:'telegram',userId:'4242'})).toMatchObject({id:'emp-4242',name:'Nour Hany',role:'broker',active:true});
      expect(await s.db.query('SELECT user_id FROM enrollments WHERE user_id=?',['4242'])).toHaveLength(0);
      const welcome=await s.db.query<{body:string;employee_id:string|null}>("SELECT body,employee_id FROM outbox WHERE user_id=? AND status='queued'",['4242']);
      expect(welcome).toHaveLength(1);expect(welcome[0]!.employee_id).toBeNull();expect(JSON.parse(welcome[0]!.body).text).toContain('تم تفعيل حسابك');
      expect(await s.db.query("SELECT kind FROM audit WHERE kind='dashboard-enroll-accept'")).toHaveLength(1);
      const list=await app.inject({method:'GET',url:'/admin/api/enrollments',headers:{host:'leader.example',cookie:auth.cookie}});
      expect(list.body).not.toContain('4242');
      const again=await app.inject({method:'POST',url:'/admin/api/enrollments/accept',headers:write(auth),payload:{telegramUserId:'4242',name:'Nour Hany',role:'broker',verifiedOutsideChannel:true}});
      expect(again.statusCode).toBe(400);expect(again.json().error).toBe('الحساب ده متسجل بالفعل باسم Nour Hany (بروكر).');
    }finally{await app.close();await s.close();}
  });

  it('keeps admin roles director-only and hides requests whose account is already linked',async()=>{
    const {s,app}=await setup();try{
      await s.db.query("UPDATE employees SET role='deputy' WHERE id='e1'");await new AdminAuth(s.store).createAccount('e1','deputy@example.com',password);
      await s.store.enroll({channel:'telegram',userId:'6161',chatId:'6161',displayName:'Layla',username:'layla'});
      await s.store.enroll({channel:'telegram',userId:'7171',chatId:'7171',displayName:'Karim'});
      await s.db.query('INSERT INTO identities(channel,user_id,employee_id) VALUES(?,?,?)',['telegram','8181','e2']);
      await s.store.enroll({channel:'telegram',userId:'8181',chatId:'8181',displayName:'Already Linked'});
      const deputy=await login(app,'deputy@example.com');
      const asDirector=await app.inject({method:'POST',url:'/admin/api/enrollments/accept',headers:write(deputy),payload:{telegramUserId:'6161',name:'Layla',role:'director',verifiedOutsideChannel:true}});
      expect(asDirector.statusCode).toBe(400);expect(asDirector.json().error).toBe('اعتماد حسابات الإدارة من صلاحية القائد فقط.');
      expect(await s.db.query('SELECT user_id FROM enrollments WHERE user_id=?',['6161'])).toHaveLength(1);
      const asBroker=await app.inject({method:'POST',url:'/admin/api/enrollments/accept',headers:write(deputy),payload:{telegramUserId:'6161',name:'Layla',role:'broker',verifiedOutsideChannel:true}});
      expect(asBroker.statusCode,asBroker.body).toBe(200);
      const list=await app.inject({method:'GET',url:'/admin/api/enrollments',headers:{host:'leader.example',cookie:deputy.cookie}});
      const requests=list.json().requests as {user_id:string;display_name:string}[];
      expect(requests.map(r=>r.user_id)).toEqual(['7171']);expect(requests[0]!.display_name).toBe('Karim');
    }finally{await app.close();await s.close();}
  });

  it('rejects a request, validates input, and reports the bot username only when configured',async()=>{
    const {s,app}=await setup();try{
      await s.store.enroll({channel:'telegram',userId:'9191',chatId:'9191',displayName:'Spam'});
      const auth=await login(app,'leader@example.com');
      const rejected=await app.inject({method:'POST',url:'/admin/api/enrollments/9191/reject',headers:write(auth),payload:{}});
      expect(rejected.statusCode).toBe(200);expect(await s.db.query('SELECT user_id FROM enrollments WHERE user_id=?',['9191'])).toHaveLength(0);
      const again=await app.inject({method:'POST',url:'/admin/api/enrollments/9191/reject',headers:write(auth),payload:{}});
      expect(again.statusCode).toBe(400);
      const badName=await app.inject({method:'POST',url:'/admin/api/enrollments/accept',headers:write(auth),payload:{telegramUserId:'9191',name:'   ',role:'broker'}});
      expect(badName.statusCode).toBe(400);
      const badId=await app.inject({method:'POST',url:'/admin/api/enrollments/abc/reject',headers:write(auth),payload:{}});
      expect(badId.statusCode).toBe(400);
      const info=await app.inject({method:'GET',url:'/admin/api/bot-info',headers:{host:'leader.example',cookie:auth.cookie}});
      expect(info.json()).toEqual({username:null});
      const anon=await app.inject({method:'GET',url:'/admin/api/bot-info'});expect(anon.statusCode).toBe(401);
    }finally{await app.close();await s.close();}
  });
});
