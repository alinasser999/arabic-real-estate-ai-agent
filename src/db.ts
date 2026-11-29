import { DatabaseSync } from 'node:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export interface Database {
  query<T = Record<string, unknown>>(sql: string, args?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  transaction<T>(work: (database: Database) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

class AsyncMutex {
  private tail=Promise.resolve();
  async run<T>(work:()=>Promise<T>):Promise<T>{
    const previous=this.tail;let release!:()=>void;this.tail=new Promise<void>(resolve=>{release=resolve;});await previous;
    try{return await work();}finally{release();}
  }
}

class SerializedDatabase implements Database {
  private readonly mutex=new AsyncMutex();
  private readonly transactionScope=new AsyncLocalStorage<SerializedDatabase>();
  constructor(
    private readonly runQuery:<T>(sql:string,args:unknown[])=>Promise<T[]>,
    private readonly runExec:(sql:string)=>Promise<void>,
    private readonly closeConnection:()=>Promise<void>,
    private readonly beginSql:string,
  ){}
  query<T=Record<string,unknown>>(sql:string,args:unknown[]=[]):Promise<T[]>{
    const run=()=>this.runQuery<T>(sql,args);
    return this.transactionScope.getStore()===this?run():this.mutex.run(run);
  }
  exec(sql:string):Promise<void>{
    const run=()=>this.runExec(sql);
    return this.transactionScope.getStore()===this?run():this.mutex.run(run);
  }
  transaction<T>(work:(database:Database)=>Promise<T>):Promise<T>{
    if(this.transactionScope.getStore()===this)return work(this);
    return this.mutex.run(async()=>{
      await this.runExec(this.beginSql);
      return this.transactionScope.run(this,async()=>{
        try{const result=await work(this);await this.runExec('COMMIT');return result;}
        catch(error){await this.runExec('ROLLBACK').catch(()=>{});throw error;}
      });
    });
  }
  close():Promise<void>{return this.mutex.run(()=>this.closeConnection());}
}

// CREATE TABLE IF NOT EXISTS does not add columns to tables created by older releases, so add them here.
async function upgradeEnrollments(db:Database,postgres:boolean){
  const columns=await db.query<{name:string}>(postgres?"SELECT column_name AS name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name='enrollments'":"SELECT name FROM pragma_table_info('enrollments')");
  if(!columns.length)return;
  for(const name of ['display_name','username'])if(!columns.some(column=>column.name===name))await db.exec(`ALTER TABLE enrollments ADD COLUMN ${name} TEXT`);
}

export async function connect(url: string,options:{readOnly?:boolean}={}): Promise<Database> {
  if (url.startsWith('postgres')) {
    const client = new pg.Client({connectionString:url});await client.connect();
    await client.query('SET search_path TO leader, pg_catalog');
    if(options.readOnly)await client.query('SET default_transaction_read_only TO on');
    const database=new SerializedDatabase(async <T>(sql:string,args:unknown[])=>{let i=0;return (await client.query(sql.replace(/\?/g,()=>`$${++i}`),args)).rows as T[];},async sql=>{await client.query(sql);},()=>client.end(),'BEGIN');
    if(!options.readOnly)await upgradeEnrollments(database,true);
    return database;
  }
  const file = url.replace(/^sqlite:/,'');
  if(file!==':memory:'&&!options.readOnly) await mkdir(dirname(file),{recursive:true});
  const db=new DatabaseSync(file,{readOnly:options.readOnly??false});
  if(!options.readOnly)db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
  const database=new SerializedDatabase(async <T>(sql:string,args:unknown[])=>db.prepare(sql).all(...args as (string|number|null)[]) as T[],async sql=>{db.exec(sql);},async()=>db.close(),'BEGIN IMMEDIATE');
  if(!options.readOnly)await upgradeEnrollments(database,false);
  return database;
}
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS employees(id TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT NOT NULL,active INTEGER NOT NULL,permissions TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS identities(channel TEXT NOT NULL,user_id TEXT NOT NULL,employee_id TEXT NOT NULL REFERENCES employees(id),PRIMARY KEY(channel,user_id));
CREATE TABLE IF NOT EXISTS dashboard_accounts(employee_id TEXT PRIMARY KEY REFERENCES employees(id),email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,force_password_change INTEGER NOT NULL DEFAULT 1,active INTEGER NOT NULL DEFAULT 1,created_at DOUBLE PRECISION NOT NULL,password_changed_at DOUBLE PRECISION);
CREATE TABLE IF NOT EXISTS dashboard_sessions(token_hash TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),created_at DOUBLE PRECISION NOT NULL,last_seen_at DOUBLE PRECISION NOT NULL,expires_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS dashboard_login_attempts(id TEXT PRIMARY KEY,window_started_at DOUBLE PRECISION NOT NULL,attempts INTEGER NOT NULL,blocked_until DOUBLE PRECISION);
CREATE TABLE IF NOT EXISTS enrollments(channel TEXT NOT NULL,user_id TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL,display_name TEXT,username TEXT,PRIMARY KEY(channel,user_id));
CREATE TABLE IF NOT EXISTS inbox(id TEXT PRIMARY KEY,channel TEXT NOT NULL,user_id TEXT NOT NULL,payload TEXT NOT NULL,status TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS outbox(id TEXT PRIMARY KEY,channel TEXT NOT NULL,user_id TEXT NOT NULL,chat_id TEXT NOT NULL,employee_id TEXT,body TEXT NOT NULL,status TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,next_at DOUBLE PRECISION NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS pending(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL,channel TEXT NOT NULL,kind TEXT NOT NULL,payload TEXT NOT NULL,expected TEXT NOT NULL,status TEXT NOT NULL,expires_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id TEXT PRIMARY KEY,operation_id TEXT NOT NULL,employee_id TEXT,source TEXT NOT NULL,kind TEXT NOT NULL,code TEXT,details TEXT NOT NULL,outcome TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(employee_id TEXT NOT NULL,channel TEXT NOT NULL,body TEXT NOT NULL,updated_at DOUBLE PRECISION NOT NULL,PRIMARY KEY(employee_id,channel));
CREATE TABLE IF NOT EXISTS conversation_questions(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL,channel TEXT NOT NULL,chat_id TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE INDEX IF NOT EXISTS conversation_questions_scope ON conversation_questions(employee_id,channel,chat_id,created_at);
CREATE TABLE IF NOT EXISTS answer_exchanges(id TEXT PRIMARY KEY,question_id TEXT NOT NULL,employee_id TEXT NOT NULL,channel TEXT NOT NULL,chat_id TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL,rateable INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS answer_exchanges_scope ON answer_exchanges(employee_id,channel,chat_id,created_at);
CREATE INDEX IF NOT EXISTS answer_exchanges_time ON answer_exchanges(created_at);
CREATE TABLE IF NOT EXISTS feedback(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL,channel TEXT NOT NULL,chat_id TEXT NOT NULL,transcript_id TEXT NOT NULL,rating TEXT NOT NULL,reason TEXT,created_at DOUBLE PRECISION NOT NULL,reason_pending INTEGER NOT NULL DEFAULT 0,review_status TEXT NOT NULL DEFAULT 'open');
CREATE INDEX IF NOT EXISTS feedback_scope ON feedback(employee_id,channel,chat_id,reason_pending);
CREATE TABLE IF NOT EXISTS learned_examples(id TEXT PRIMARY KEY,q TEXT NOT NULL,tool TEXT NOT NULL,args TEXT NOT NULL,note TEXT NOT NULL,approved_by TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS review_findings(id TEXT PRIMARY KEY,transcript_id TEXT NOT NULL,ok INTEGER NOT NULL,issue TEXT,note TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL,review_status TEXT NOT NULL DEFAULT 'open');
CREATE TABLE IF NOT EXISTS transcripts(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL,channel TEXT NOT NULL,role TEXT NOT NULL,content TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS captures(employee_id TEXT PRIMARY KEY,stage TEXT NOT NULL,name TEXT,phone TEXT,images TEXT NOT NULL,expires_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY,mime TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS media_approvals(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS memory_versions(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL,value TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS report_schedules(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL,channel TEXT NOT NULL,user_id TEXT NOT NULL,chat_id TEXT NOT NULL,time_hhmm TEXT NOT NULL,instructions TEXT NOT NULL,last_run_date TEXT,active INTEGER NOT NULL DEFAULT 1,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS client_requests(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),channel TEXT NOT NULL,user_id TEXT NOT NULL,chat_id TEXT NOT NULL,criteria TEXT NOT NULL,label TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS client_requests_active_expiry ON client_requests(active,expires_at,employee_id);
CREATE TABLE IF NOT EXISTS request_matches(request_id TEXT NOT NULL REFERENCES client_requests(id) ON DELETE CASCADE,code TEXT NOT NULL,notified_at INTEGER NOT NULL,PRIMARY KEY(request_id,code));
CREATE TABLE IF NOT EXISTS policies(id TEXT PRIMARY KEY,body TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS demo_inventory(code TEXT PRIMARY KEY,body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tombstones(code TEXT PRIMARY KEY,operation_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS changes(id TEXT PRIMARY KEY,source TEXT NOT NULL,actor TEXT,code TEXT NOT NULL,before_value TEXT NOT NULL,after_value TEXT NOT NULL,observed_at DOUBLE PRECISION NOT NULL,event_time DOUBLE PRECISION);
CREATE TABLE IF NOT EXISTS baselines(code TEXT PRIMARY KEY,body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kb_documents(id TEXT PRIMARY KEY,active_version TEXT,revoked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS kb_revisions(id TEXT PRIMARY KEY,document_id TEXT NOT NULL,title TEXT NOT NULL,kind TEXT NOT NULL,audience TEXT NOT NULL,source TEXT NOT NULL,expires_at DOUBLE PRECISION,demo INTEGER NOT NULL,approved_by TEXT NOT NULL,approved_at DOUBLE PRECISION NOT NULL,embedding_model TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS embedding_cache(hash TEXT PRIMARY KEY,model TEXT,vector TEXT);
CREATE TABLE IF NOT EXISTS kb_chunks(id TEXT PRIMARY KEY,revision_id TEXT NOT NULL,ordinal INTEGER NOT NULL,content TEXT NOT NULL,vector TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS kb_chunks_revision ON kb_chunks(revision_id);
CREATE TABLE IF NOT EXISTS admin_workflows(id TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL,plan TEXT NOT NULL,test_result TEXT,status TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 0,created_by TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL,updated_at DOUBLE PRECISION NOT NULL);
CREATE TABLE IF NOT EXISTS admin_workflow_versions(workflow_id TEXT NOT NULL,version INTEGER NOT NULL,plan TEXT NOT NULL,test_result TEXT NOT NULL,created_by TEXT NOT NULL,created_at DOUBLE PRECISION NOT NULL,PRIMARY KEY(workflow_id,version));
`;
