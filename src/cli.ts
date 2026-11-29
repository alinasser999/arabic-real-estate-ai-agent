import {config as loadDotenv} from 'dotenv';
import {createHash} from 'node:crypto';
import {isIP} from 'node:net';
import {connect,SCHEMA} from './db.js';
import {Store} from './store.js';
import {z} from 'zod';
import {AdminAuth} from './admin-auth.js';

loadDotenv(process.env.LEADER_ENV_FILE?{path:process.env.LEADER_ENV_FILE}:{});

async function readHidden(label:string){
  const input=process.stdin;
  if(!input.isTTY||!input.setRawMode)throw new Error('interactive-terminal-required');
  process.stdout.write(label);input.setRawMode(true);input.resume();
  return new Promise<string>((resolve,reject)=>{
    let value='';
    const finish=(error?:Error)=>{input.removeListener('data',onData);input.setRawMode(false);input.pause();process.stdout.write('\n');error?reject(error):resolve(value);};
    const onData=(chunk:Buffer|string)=>{
      for(const char of chunk.toString('utf8')){
        if(char==='\u0003'){finish(new Error('cancelled'));return;}
        if(char==='\r'||char==='\n'){finish();return;}
        if(char==='\u007f'||char==='\b'){value=value.slice(0,-1);continue;}
        if(char>=' '&&char<='~'||char>'~')value+=char;
      }
    };
    input.on('data',onData);
  });
}

async function main(){
  const [command,...args]=process.argv.slice(2);const url=process.env.DATABASE_URL??'sqlite:var/leader.db';const db=await connect(url);
  if(command==='migrate'||!url.startsWith('postgres')){
    if(url.startsWith('postgres'))await db.exec('CREATE SCHEMA IF NOT EXISTS leader; REVOKE ALL ON SCHEMA leader FROM PUBLIC;');
    await db.exec(SCHEMA);
  }
  const store=new Store(db);
  try{
    if(command==='migrate'){console.log('Control database schema applied.');}
    else if(command==='enroll'){
      const [channel,userId,id,role,name,verified]=args;
      const a=z.object({channel:z.enum(['telegram','mock','whatsapp']),userId:z.string().regex(/^\d+$/),id:z.string().min(1),role:z.enum(['director','deputy','hr','broker']),name:z.string().min(1),verified:z.literal('--verified-outside-channel')}).parse({channel,userId,id,role,name,verified});
      await store.addEmployee({id:a.id,name:a.name,role:a.role,active:true,permissions:[]},a.channel,a.userId);await store.audit(a.id,'operator','enroll',null,{channel:a.channel,userId:a.userId,verifiedOutsideChannel:true});console.log('Employee identity linked after operator verification.');
    }else if(command==='disable'){
      if(!args[0])throw new Error();await store.disable(args[0]);await store.audit(null,'operator','disable',null,{employeeId:args[0]});console.log('Disabled and pending actions revoked.');
    }else if(command==='requests')console.table(await db.query('SELECT * FROM enrollments ORDER BY created_at'));
    else if(command==='status'){
      console.table(await db.query("SELECT id,kind,status FROM pending WHERE status IN ('uncertain','executing')"));console.table(await db.query("SELECT id,status FROM inbox WHERE status='interrupted'"));console.table(await db.query("SELECT key FROM settings WHERE key LIKE 'lock:%'"));
    }else if(command==='map-google'){
      const email=z.email().parse(args[0]).toLowerCase(),id=z.string().min(1).parse(args[1]);
      if(!(await db.query('SELECT id FROM employees WHERE id=?',[id])).length)throw new Error();
      await db.query('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`google-identity:${email}`,id]);await store.audit(null,'operator','map-google',null,{employeeId:id});console.log('Google identity mapped.');
    }else if(command==='dashboard-login-unlock'){
      const [rawEmail,rawIp,verified]=args;
      if(verified!=='--verified-outside-channel')throw new Error('outside-verification-required');
      const email=z.string().trim().email().max(254).parse(rawEmail).toLowerCase();
      const ip=z.string().trim().max(100).refine(value=>isIP(value)!==0,'invalid-ip').parse(rawIp);
      const bucket=AdminAuth.loginBucket(email,ip);
      const cleared=await db.query('DELETE FROM dashboard_login_attempts WHERE id=? RETURNING id',[bucket]);
      const emailHash=createHash('sha256').update(email).digest('hex');
      await store.audit(null,'operator','dashboard-login-unlock',null,{emailHash,attemptBucketCleared:cleared.length>0},'committed');
      console.log(cleared.length?'Login block cleared. Rate limiting remains enabled.':'No matching login block; rate limiting remains enabled.');
    }else if(command==='dashboard-account-create'){
      const [email,employeeId]=args;if(!email||!employeeId)throw new Error('arguments-required');
      const first=await readHidden('Temporary password (input hidden): ');const second=await readHidden('Repeat temporary password: ');
      if(first!==second)throw new Error('passwords-do-not-match');
      await new AdminAuth(store).createAccount(employeeId,email,first);console.log('Dashboard account created. The manager must change the temporary password at first login.');
    }else throw new Error('usage');
  }finally{await db.close();}
}
main().catch(()=>{console.error('Usage: npm run admin -- enroll telegram USER_ID EMPLOYEE_ID broker "Name" --verified-outside-channel | disable EMPLOYEE_ID | requests | status | map-google EMAIL EMPLOYEE_ID | dashboard-login-unlock EMAIL IP --verified-outside-channel | dashboard-account-create EMAIL EMPLOYEE_ID');process.exitCode=1;});
