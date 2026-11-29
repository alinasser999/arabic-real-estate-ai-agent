import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {AdminAuth} from '../src/admin-auth.js';
import {retention} from '../src/maintenance.js';

const tempPassword='Temp-Password-Only-Once-123!';

describe('management dashboard authentication',()=>{
  it('creates separate director accounts with hashed temporary passwords and rotates them on first login',async()=>{
    const s=await createDemo();try{
      const auth=new AdminAuth(s.store);
      await auth.createAccount('e0','  LEADER@EXAMPLE.COM ',tempPassword);
      const row=(await s.db.query<any>('SELECT * FROM dashboard_accounts WHERE employee_id=?',['e0']))[0]!;
      expect(row.email).toBe('leader@example.com');expect(row.password_hash).not.toContain(tempPassword);expect(row.force_password_change).toBe(1);
      const login=await auth.login('leader@example.com',tempPassword,'127.0.0.1');
      expect(login.forcePasswordChange).toBe(true);
      expect((await auth.resolve(login.token))?.employee.id).toBe('e0');
      await auth.changePassword(login.token,tempPassword,'New-Long-Password-654!');
      expect((await auth.resolve(login.token))?.forcePasswordChange).toBe(false);
      await expect(auth.login('leader@example.com',tempPassword,'127.0.0.1')).rejects.toThrow('بيانات الدخول غير صحيحة');
      expect((await auth.login('leader@example.com','New-Long-Password-654!','127.0.0.1')).forcePasswordChange).toBe(false);
    }finally{await s.close();}
  });

  it('requires a first-login password to differ from the temporary password',async()=>{
    const s=await createDemo();try{
      const auth=new AdminAuth(s.store);await auth.createAccount('e0','leader@example.com',tempPassword);
      const login=await auth.login('leader@example.com',tempPassword,'127.0.0.1');
      await expect(auth.changePassword(login.token,tempPassword,tempPassword)).rejects.toThrow('مختلفة عن الحالية');
      expect((await auth.resolve(login.token))?.forcePasswordChange).toBe(true);
    }finally{await s.close();}
  });

  it('allows dashboard credentials only for an active director or deputy',async()=>{
    const s=await createDemo();try{
      const auth=new AdminAuth(s.store);
      await expect(auth.createAccount('e1','broker@example.com',tempPassword)).rejects.toThrow(/لوحة الإدارة/);
      await s.store.addEmployee({id:'hr-test',name:'HR',role:'hr',active:true,permissions:[]},'mock','900');
      await expect(auth.createAccount('hr-test','hr@example.com',tempPassword)).rejects.toThrow(/لوحة الإدارة/);
      await s.store.addEmployee({id:'deputy-test',name:'Deputy',role:'deputy',active:true,permissions:[]},'mock','901');
      await auth.createAccount('deputy-test','deputy@example.com',tempPassword);
      expect((await auth.login('deputy@example.com',tempPassword,'127.0.0.1')).employee.role).toBe('deputy');
    }finally{await s.close();}
  });

  it('rejects downgraded, disabled, expired, and logged-out sessions',async()=>{
    const s=await createDemo();try{
      const auth=new AdminAuth(s.store);await auth.createAccount('e0','leader@example.com',tempPassword);
      const login=await auth.login('leader@example.com',tempPassword,'127.0.0.1');
      await s.db.query("UPDATE employees SET role='broker' WHERE id='e0'");
      expect(await auth.resolve(login.token)).toBeNull();
      await s.db.query("UPDATE employees SET role='director' WHERE id='e0'");
      const next=await auth.login('leader@example.com',tempPassword,'127.0.0.1');
      await s.store.disable('e0');expect(await auth.resolve(next.token)).toBeNull();
      await s.db.query('UPDATE employees SET active=1 WHERE id=?',['e0']);
      const final=await auth.login('leader@example.com',tempPassword,'127.0.0.1');
      s.store.now=()=>final.expiresAt;
      expect(await auth.resolve(final.token)).toBeNull();
      s.store.now=()=>Date.now();
      const last=await auth.login('leader@example.com',tempPassword,'127.0.0.1');
      await auth.logout(last.token);expect(await auth.resolve(last.token)).toBeNull();
    }finally{await s.close();}
  });

  it('rate limits repeated invalid passwords without revealing whether an email exists',async()=>{
    const s=await createDemo();try{
      const auth=new AdminAuth(s.store);await auth.createAccount('e0','leader@example.com',tempPassword);
      const attempts=await Promise.allSettled(Array.from({length:8},()=>auth.login('leader@example.com','wrong-password','198.51.100.1')));
      const invalid=attempts.filter(result=>result.status==='rejected'&&result.reason instanceof Error&&result.reason.message.includes('بيانات الدخول غير صحيحة'));
      const blocked=attempts.filter(result=>result.status==='rejected'&&result.reason instanceof Error&&result.reason.message.includes('محاولات كثيرة'));
      expect(invalid).toHaveLength(5);expect(blocked).toHaveLength(3);
      const bucket=(await s.db.query<any>('SELECT attempts,blocked_until FROM dashboard_login_attempts'))[0]!;
      expect(bucket.attempts).toBe(6);expect(bucket.blocked_until).toBeGreaterThan(s.store.now());
      await expect(auth.login('leader@example.com',tempPassword,'198.51.100.1')).rejects.toThrow('محاولات كثيرة');
      await expect(auth.login('missing@example.com','wrong-password','198.51.100.2')).rejects.toThrow('بيانات الدخول غير صحيحة');
    }finally{await s.close();}
  });

  it('cleans expired idle admin sessions and old login-throttle buckets',async()=>{
    const s=await createDemo();try{
      const now=Date.now();s.store.now=()=>now;
      await s.db.query('INSERT INTO dashboard_sessions(token_hash,employee_id,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?)',['expired-hash','e0',now-4000000,now-4000000,now-1000]);
      await s.db.query('INSERT INTO dashboard_sessions(token_hash,employee_id,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?)',['idle-hash','e0',now-4000000,now-31*60*1000,now+1000000]);
      await s.db.query('INSERT INTO dashboard_login_attempts(id,window_started_at,attempts,blocked_until) VALUES(?,?,?,?)',['old-bucket',now-2*86400000,1,null]);
      await retention(s.engine);
      expect(await s.db.query('SELECT token_hash FROM dashboard_sessions')).toHaveLength(0);expect(await s.db.query('SELECT id FROM dashboard_login_attempts')).toHaveLength(0);
    }finally{await s.close();}
  });
});
