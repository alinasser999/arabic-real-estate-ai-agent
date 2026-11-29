import {createHash,createHmac,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import type {Employee} from './types.js';
import {isAdmin,UserError} from './types.js';
import {Store} from './store.js';

const SESSION_TTL=8*60*60*1000;
const IDLE_TTL=30*60*1000;
const LOGIN_WINDOW=15*60*1000;
const LOGIN_BLOCK=15*60*1000;
const LOGIN_LIMIT=5;
const KEY_LENGTH=64;
const SCRYPT_OPTIONS={N:32768,r:8,p:1,maxmem:64*1024*1024};
const emailPattern=/^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const validPassword=(value:string)=>value.length>=12&&value.length<=256;

function derive(password:string,salt:Buffer){
  return new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,KEY_LENGTH,SCRYPT_OPTIONS,(error,key)=>error?reject(error):resolve(key as Buffer)));
}
async function hashPassword(password:string){
  const salt=randomBytes(16);const key=await derive(password,salt);
  return `scrypt$32768$8$1$${salt.toString('base64url')}$${key.toString('base64url')}`;
}
async function verifyPassword(password:string,encoded:string){
  const parts=encoded.split('$');if(parts.length!==6||parts[0]!=='scrypt'||parts[1]!=='32768'||parts[2]!=='8'||parts[3]!=='1')return false;
  try{
    const salt=Buffer.from(parts[4]!, 'base64url');const expected=Buffer.from(parts[5]!, 'base64url');
    if(salt.length!==16||expected.length!==KEY_LENGTH)return false;
    const actual=await derive(password,salt);return timingSafeEqual(actual,expected);
  }catch{return false;}
}

export interface AdminLogin {
  token:string;
  csrf:string;
  employee:Pick<Employee,'id'|'name'|'role'>;
  forcePasswordChange:boolean;
  expiresAt:number;
}
export interface AdminSession {
  employee:Employee;
  csrf:string;
  forcePasswordChange:boolean;
  expiresAt:number;
}

export class AdminAuth {
  private dummyHash?:Promise<string>;
  constructor(private store:Store,private loginRateLimitEnabled=true){}

  static loginBucket(email:string,ip:string):string{
    const normalized=email.trim().toLowerCase();
    const cleanIp=String(ip??'').trim().slice(0,100);
    return digest(`${normalized}\0${cleanIp}`);
  }

  async createAccount(employeeId:string,email:string,password:string){
    const normalized=email.trim().toLowerCase();
    if(!emailPattern.test(normalized)||normalized.length>254)throw new UserError('البريد الإلكتروني غير صالح.');
    if(!validPassword(password))throw new UserError('كلمة المرور المؤقتة يجب أن تكون من 12 إلى 256 حرفًا.');
    const passwordHash=await hashPassword(password);const now=this.store.now();
    await this.store.db.transaction(async tx=>{
      const [employee]=await tx.query<{id:string;role:string;active:number}>('SELECT id,role,active FROM employees WHERE id=?',[employeeId]);
      if(!employee?.active||!isAdmin({id:employee.id,name:'',role:employee.role as Employee['role'],active:true,permissions:[]}))throw new UserError('حساب لوحة الإدارة متاح للإدارة (القائد والنائب) فقط.');
      const [existingIdentity]=await tx.query<{employee_id:string}>('SELECT employee_id FROM identities WHERE channel=? AND user_id=?',['dashboard',employeeId]);
      if(existingIdentity&&existingIdentity.employee_id!==employeeId)throw new UserError('هوية لوحة الإدارة مرتبطة بحساب آخر.');
      await tx.query('INSERT INTO dashboard_accounts(employee_id,email,password_hash,force_password_change,active,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?)',[employeeId,normalized,passwordHash,1,1,now,null]);
      await tx.query('INSERT INTO identities(channel,user_id,employee_id) VALUES(?,?,?) ON CONFLICT(channel,user_id) DO NOTHING',['dashboard',employeeId,employeeId]);
      await this.store.audit(null,'operator','dashboard-account-created',null,{employeeId,email:normalized},'committed');
    });
  }

  async login(email:string,password:string,ip:string):Promise<AdminLogin>{
    const normalized=email.trim().toLowerCase();const bucket=AdminAuth.loginBucket(normalized,ip);const now=this.store.now();
    if(this.loginRateLimitEnabled){
      const resetBefore=now-LOGIN_WINDOW;
      const [attempt]=await this.store.db.query<{attempts:number;blocked_until:number|null}>(
        `INSERT INTO dashboard_login_attempts(id,window_started_at,attempts,blocked_until) VALUES(?,?,1,NULL)
         ON CONFLICT(id) DO UPDATE SET
           window_started_at=CASE WHEN dashboard_login_attempts.blocked_until>? THEN dashboard_login_attempts.window_started_at WHEN dashboard_login_attempts.window_started_at<=? THEN excluded.window_started_at ELSE dashboard_login_attempts.window_started_at END,
           attempts=CASE WHEN dashboard_login_attempts.blocked_until>? THEN dashboard_login_attempts.attempts WHEN dashboard_login_attempts.window_started_at<=? THEN 1 ELSE dashboard_login_attempts.attempts+1 END,
           blocked_until=CASE WHEN dashboard_login_attempts.blocked_until>? THEN dashboard_login_attempts.blocked_until WHEN dashboard_login_attempts.window_started_at<=? THEN NULL WHEN dashboard_login_attempts.attempts>=? THEN ? ELSE NULL END
         RETURNING attempts,blocked_until`,
        [bucket,now,now,resetBefore,now,resetBefore,now,resetBefore,LOGIN_LIMIT,now+LOGIN_BLOCK],
      );
      if(attempt?.blocked_until&&attempt.blocked_until>now){
        const minutes=Math.max(1,Math.ceil((attempt.blocked_until-now)/60000));
        const minText=minutes===1?'دقيقة واحدة':minutes===2?'دقيقتين':minutes<=10?`${minutes} دقائق`:`${minutes} دقيقة`;
        throw new UserError(`محاولات كثيرة غير ناجحة. يرجى الانتظار ${minText} ثم المحاولة مجددًا.`);
      }
    }
    const [account]=emailPattern.test(normalized)?await this.store.db.query<{employee_id:string;email:string;password_hash:string;force_password_change:number;active:number}>('SELECT * FROM dashboard_accounts WHERE email=?',[normalized]):[];
    const hash=account?.password_hash??await (this.dummyHash??=hashPassword('not-a-real-dashboard-password'));
    const passwordMatches=await verifyPassword(password,hash);
    let employee:Employee|undefined;
    if(account&&account.active&&passwordMatches){
      try{employee=await this.store.employee({channel:'dashboard',userId:account.employee_id});}catch{employee=undefined;}
    }
    if(!employee||!isAdmin(employee)){
      throw new UserError('بيانات الدخول غير صحيحة.');
    }
    const token=randomBytes(32).toString('base64url');const tokenHash=digest(token);const expiresAt=now+SESSION_TTL;
    const authenticated=await this.store.db.transaction(async tx=>{
      const [currentAccount]=await tx.query<{password_hash:string;force_password_change:number;active:number}>('SELECT password_hash,force_password_change,active FROM dashboard_accounts WHERE employee_id=?',[employee!.id]);
      if(!currentAccount?.active||currentAccount.password_hash!==account!.password_hash)throw new UserError('بيانات الدخول غير صحيحة.');
      const currentEmployee=await this.store.employee({channel:'dashboard',userId:employee!.id});
      if(!isAdmin(currentEmployee))throw new UserError('بيانات الدخول غير صحيحة.');
      await tx.query('DELETE FROM dashboard_login_attempts WHERE id=?',[bucket]);
      await tx.query('INSERT INTO dashboard_sessions(token_hash,employee_id,created_at,last_seen_at,expires_at) VALUES(?,?,?,?,?)',[tokenHash,currentEmployee.id,now,now,expiresAt]);
      await this.store.audit(currentEmployee.id,'dashboard','dashboard-login',null,{},'committed');
      return {employee:currentEmployee,forcePasswordChange:!!currentAccount.force_password_change};
    });
    return {token,csrf:this.csrf(token),employee:{id:authenticated.employee.id,name:authenticated.employee.name,role:authenticated.employee.role},forcePasswordChange:authenticated.forcePasswordChange,expiresAt};
  }

  async resolve(token:string|undefined):Promise<AdminSession|null>{
    if(!token||!/^[A-Za-z0-9_-]{40,60}$/.test(token))return null;
    const now=this.store.now();const tokenHash=digest(token);
    const [session]=await this.store.db.query<{employee_id:string;created_at:number;last_seen_at:number;expires_at:number}>('SELECT * FROM dashboard_sessions WHERE token_hash=?',[tokenHash]);
    if(!session)return null;
    if(session.expires_at<=now||session.last_seen_at<=now-IDLE_TTL){await this.store.db.query('DELETE FROM dashboard_sessions WHERE token_hash=?',[tokenHash]);return null;}
    let employee:Employee;
    try{employee=await this.store.employee({channel:'dashboard',userId:session.employee_id});}
    catch{await this.store.db.query('DELETE FROM dashboard_sessions WHERE token_hash=?',[tokenHash]);return null;}
    if(!isAdmin(employee)){await this.store.db.query('DELETE FROM dashboard_sessions WHERE token_hash=?',[tokenHash]);return null;}
    await this.store.db.query('UPDATE dashboard_sessions SET last_seen_at=? WHERE token_hash=?',[now,tokenHash]);
    const [account]=await this.store.db.query<{force_password_change:number}>('SELECT force_password_change FROM dashboard_accounts WHERE employee_id=? AND active=1',[employee.id]);
    if(!account)return null;
    return {employee,csrf:this.csrf(token),forcePasswordChange:!!account.force_password_change,expiresAt:session.expires_at};
  }

  verifyCsrf(session:AdminSession,value:string|undefined){
    if(!value)return false;const expected=Buffer.from(session.csrf);const received=Buffer.from(value);
    return expected.length===received.length&&timingSafeEqual(expected,received);
  }

  async changePassword(token:string,currentPassword:string,newPassword:string){
    if(!validPassword(newPassword))throw new UserError('كلمة المرور الجديدة يجب أن تكون من 12 إلى 256 حرفًا.');
    if(currentPassword===newPassword)throw new UserError('اختر كلمة مرور جديدة مختلفة عن الحالية.');
    const session=await this.resolve(token);if(!session)throw new UserError('انتهت جلسة الإدارة؛ سجّل الدخول مرة أخرى.');
    const [account]=await this.store.db.query<{password_hash:string}>('SELECT password_hash FROM dashboard_accounts WHERE employee_id=?',[session.employee.id]);
    if(!account||!(await verifyPassword(currentPassword,account.password_hash)))throw new UserError('كلمة المرور الحالية غير صحيحة.');
    const passwordHash=await hashPassword(newPassword);const now=this.store.now();
    await this.store.db.transaction(async tx=>{
      const currentEmployee=await this.store.employee({channel:'dashboard',userId:session.employee.id});if(!isAdmin(currentEmployee))throw new UserError('انتهت صلاحية حساب الإدارة.');
      const changed=await tx.query('UPDATE dashboard_accounts SET password_hash=?,force_password_change=0,password_changed_at=? WHERE employee_id=? AND password_hash=? RETURNING employee_id',[passwordHash,now,session.employee.id,account.password_hash]);
      if(!changed.length)throw new UserError('تغيرت كلمة المرور؛ سجّل الدخول مرة أخرى.');
      await tx.query('DELETE FROM dashboard_sessions WHERE employee_id=? AND token_hash<>?',[session.employee.id,digest(token)]);
      await this.store.audit(session.employee.id,'dashboard','dashboard-password-change',null,{},'committed');
    });
  }

  async logout(token:string|undefined){if(token)await this.store.db.query('DELETE FROM dashboard_sessions WHERE token_hash=?',[digest(token)]);}
  cookieOptions(secure:boolean){return `Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(SESSION_TTL/1000)}${secure?'; Secure':''}`;}
  private csrf(token:string){return createHmac('sha256',token).update('leader-dashboard-csrf').digest('base64url');}
}
