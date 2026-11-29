import {randomUUID} from 'node:crypto';
import type {Database} from './db.js';
import type {Channel, Employee, Identity, Inbound, ModelMessage, Role} from './types.js';
import {UserError} from './types.js';

export class Store {
  private lastStamp=0;
  constructor(public db:Database,public now=()=>Date.now()){}
  stamp(){this.lastStamp=Math.max(this.now(),this.lastStamp+0.01);return this.lastStamp;}
  async employee(i:Pick<Identity,'channel'|'userId'>):Promise<Employee>{
    const [r]=await this.db.query<{id:string;name:string;role:Employee['role'];active:number;permissions:string}>('SELECT e.* FROM employees e JOIN identities i ON e.id=i.employee_id WHERE i.channel=? AND i.user_id=?',[i.channel,i.userId]);
    if(!r||!r.active)throw new UserError('حسابك غير مفعل. اطلب من الإدارة تفعيل هويتك بعد التحقق منها.');
    return {...r,active:!!r.active,permissions:JSON.parse(r.permissions)};
  }
  async enable(id:string){await this.db.query('UPDATE employees SET active=1 WHERE id=?',[id]);}
  async enroll(i:Identity){await this.db.query('INSERT INTO enrollments(channel,user_id,created_at,display_name,username) VALUES(?,?,?,?,?) ON CONFLICT(channel,user_id) DO UPDATE SET display_name=COALESCE(excluded.display_name,enrollments.display_name),username=excluded.username',[i.channel,i.userId,this.now(),i.displayName??null,i.username??null]);}
  async linkedEmployee(channel:Channel,userId:string){const [r]=await this.db.query<{name:string;role:Role}>('SELECT e.name,e.role FROM identities i JOIN employees e ON e.id=i.employee_id WHERE i.channel=? AND i.user_id=?',[channel,userId]);return r;}
  async addEmployee(e:Employee,channel:Channel,userId:string){
    const existing=await this.db.query<{employee_id:string}>('SELECT employee_id FROM identities WHERE channel=? AND user_id=?',[channel,userId]);
    if(existing.length&&existing[0]!.employee_id!==e.id)throw new UserError('الهوية مرتبطة بموظف آخر.');
    await this.db.query('INSERT INTO employees(id,name,role,active,permissions) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,role=excluded.role,active=excluded.active,permissions=excluded.permissions',[e.id,e.name,e.role,e.active?1:0,JSON.stringify(e.permissions)]);
    await this.db.query('INSERT INTO identities(channel,user_id,employee_id) VALUES(?,?,?) ON CONFLICT(channel,user_id) DO NOTHING',[channel,userId,e.id]);
  }
  async createEmployee(e:Employee,channel:Channel,userId:string){
    try{
      await this.db.transaction(async tx=>{
        const [existingEmployee]=await tx.query('SELECT id FROM employees WHERE id=?',[e.id]);
        if(existingEmployee)throw new UserError('معرّف الموظف مستخدم بالفعل.');
        const [existingIdentity]=await tx.query('SELECT employee_id FROM identities WHERE channel=? AND user_id=?',[channel,userId]);
        if(existingIdentity)throw new UserError('هوية Telegram مرتبطة بموظف بالفعل.');
        await tx.query('INSERT INTO employees(id,name,role,active,permissions) VALUES(?,?,?,?,?)',[e.id,e.name,e.role,e.active?1:0,JSON.stringify(e.permissions)]);
        await tx.query('INSERT INTO identities(channel,user_id,employee_id) VALUES(?,?,?)',[channel,userId,e.id]);
      });
    }catch(error){const code=(error as {code?:string})?.code;const message=error instanceof Error?error.message:'';if(code==='23505'||/UNIQUE constraint failed/i.test(message))throw new UserError('معرّف الموظف أو هوية Telegram مرتبطة بحساب آخر.');throw error;}
  }
  async disable(id:string){
    await this.db.query('UPDATE employees SET active=0 WHERE id=?',[id]);
    await this.db.query("UPDATE pending SET status='cancelled',payload='{}' WHERE employee_id=? AND status='pending'",[id]);
    await this.db.query("UPDATE outbox SET status='cancelled',body='{}' WHERE employee_id=? AND status IN ('queued','uncertain')",[id]);
    await this.db.query('DELETE FROM captures WHERE employee_id=?',[id]);
    await this.db.query('DELETE FROM sessions WHERE employee_id=?',[id]);
    await this.db.query('DELETE FROM dashboard_sessions WHERE employee_id=?',[id]);
  }
  async audit(e:string|null,source:string,kind:string,code:string|null,details:unknown,outcome='committed',op:string=randomUUID()){
    await this.db.query('INSERT INTO audit(id,operation_id,employee_id,source,kind,code,details,outcome,created_at) VALUES(?,?,?,?,?,?,?,?,?)',[randomUUID(),op,e,source,kind,code,JSON.stringify(details),outcome,this.now()]);
  }
  async accept(message:Inbound){
    const rows=await this.db.query('INSERT INTO inbox(id,channel,user_id,payload,status,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING id',[`${message.channel}:${message.id}`,message.channel,message.userId,JSON.stringify(message),'queued',this.stamp()]);return rows.length>0;
  }
  async history(e:string,c:Channel):Promise<ModelMessage[]>{const [r]=await this.db.query<{body:string;updated_at:number}>('SELECT * FROM sessions WHERE employee_id=? AND channel=?',[e,c]);return r&&r.updated_at>this.now()-86400000?JSON.parse(r.body):[];}
  async historySave(e:string,c:Channel,body:ModelMessage[]){await this.db.query('INSERT INTO sessions(employee_id,channel,body,updated_at) VALUES(?,?,?,?) ON CONFLICT(employee_id,channel) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at',[e,c,JSON.stringify(body.slice(-40)),this.now()]);}
  async pending(e:string){const [r]=await this.db.query<Pending>("SELECT * FROM pending WHERE employee_id=? AND status='pending' AND expires_at>?",[e,this.now()]);return r;}
}
export interface Pending {id:string;employee_id:string;channel:Channel;kind:string;payload:string;expected:string;status:string;expires_at:number}
