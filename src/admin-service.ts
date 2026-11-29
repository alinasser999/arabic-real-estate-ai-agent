import type {Employee,Outbound,Role} from './types.js';
import {canReadPrivate,isAdmin,linkedAccountMessage,UserError} from './types.js';
import {randomUUID} from 'node:crypto';
import type {Store} from './store.js';
import {schemas} from './tools.js';
import {redactConversationAddresses,redactOwnerData} from './security.js';
import {replaceExampleCodes} from './example-bank.js';
import type {Tools,Context} from './tools.js';
import {CARD_FIELDS,CARD_HIDDEN_SETTING,CORE_REQUIRED_FIELDS,DEFAULT_REQUIRED_FIELDS,parseHiddenCardFields,REQUIRABLE_FIELDS} from './property-presentation.js';

export interface AdminCallResult{result:unknown;messages:Outbound[]}

const TRANSCRIPT_PAGE=100;
function parseJson(raw:string){try{return JSON.parse(raw) as unknown}catch{return raw}}
// Tables created by other features may not exist yet on older databases; treat that as "nothing to show".
function isMissingTable(error:unknown){const code=(error as {code?:string})?.code;const message=error instanceof Error?error.message:'';return code==='42P01'||/no such table|does not exist/i.test(message)}

// ---- Manager activity log (سجل التغييرات) ----
export type ActivityCategory='units'|'price'|'permissions'|'privacy'|'reports'|'knowledge'|'other'|'technical';
export type ActivityStatus='done'|'failed'|'uncertain'|'pending'|'cancelled'|'expired';
export interface ActivityDiff{field:string;before:string|null;after:string|null;masked?:true}
export type ActivityAction='add'|'edit'|'delete';
export interface ActivityItem{id:string;operationId:string|null;time:number;date:string;employeeId:string|null;employeeName:string;action:ActivityAction|null;category:ActivityCategory;icon:ActivityCategory;kind:string;source:string;sentence:string;code:string|null;codes:string[];status:ActivityStatus;statusLabel:string;technical:boolean;priceChanged:boolean;diff:ActivityDiff[]}
export interface AuditQuery{from?:number;to?:number;fromDay?:string;toDay?:string;period?:'today'|'yesterday'|'7d'|'30d';employeeId?:string;action?:ActivityAction;category?:Exclude<ActivityCategory,'technical'>;code?:string;status?:ActivityStatus|'problem';technical?:boolean;cursor?:number}

const DAY_MS=24*60*60*1000;
const MAX_RANGE_MS=366*DAY_MS;
const PAGE_SIZE=50;
const MANUAL_ACTOR='تعديل يدوي في الشيت';
const cairoDayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'});
const cairoClockFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function cairoDay(at:number){return cairoDayFormat.format(new Date(at));}
function addDays(day:string,n:number){return new Date(Date.parse(day+'T00:00:00Z')+n*DAY_MS).toISOString().slice(0,10);}
// Midnight at the start of a Cairo calendar day, as epoch ms.
function cairoMidnight(day:string){
  const guess=Date.parse(day+'T00:00:00Z');
  const parts=Object.fromEntries(cairoClockFormat.formatToParts(new Date(guess)).map(p=>[p.type,p.value]));
  const wall=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second));
  return guess-(wall-guess);
}
function resolvePeriod(q:AuditQuery,now:number){
  const today=cairoDay(now);
  let from:number,to:number;
  if(q.fromDay||q.toDay){
    const first=q.fromDay??q.toDay!,last=q.toDay??q.fromDay!;
    from=cairoMidnight(first);to=cairoMidnight(addDays(last,1))-1;
  }else if(q.from!==undefined||q.to!==undefined){
    to=q.to??now;from=q.from??to-30*DAY_MS;
  }else{
    switch(q.period){
      case 'today':from=cairoMidnight(today);to=now;break;
      case 'yesterday':from=cairoMidnight(addDays(today,-1));to=cairoMidnight(today)-1;break;
      case '30d':from=cairoMidnight(addDays(today,-29));to=now;break;
      default:from=cairoMidnight(addDays(today,-6));to=now;
    }
  }
  if(from>to)throw new UserError('الفترة الزمنية غير صحيحة.');
  if(to-from>MAX_RANGE_MS)from=to-MAX_RANGE_MS;
  return {from,to};
}

const ACTION_OF:ReadonlyMap<string,ActivityAction>=new Map([
  ['create','add'],['create-photos','add'],['update','edit'],['batch-update','edit'],['price','edit'],['approve_images','edit'],['approve-images','edit'],
  ['archive','delete'],['delete','delete'],['clear-rows','delete']
]);
const CATEGORY_OF:Record<string,ActivityCategory>={
  create:'units',update:'units','batch-update':'units',archive:'units',delete:'units','create-photos':'units','approve_images':'units','approve-images':'units',
  enroll:'permissions',disable:'permissions',enable:'permissions',role:'permissions',permissions:'permissions','dashboard-employee-enable':'permissions','dashboard-account-created':'permissions','map-google':'permissions','dashboard-enroll-accept':'permissions','dashboard-enroll-reject':'permissions',
  'read-transcript':'privacy',export:'privacy',
  report:'reports','schedule-cancel':'reports','dashboard-schedule-cancel':'reports',
  'client-request-cancel':'other','dashboard-client-request-cancel':'other',
  memory:'knowledge',policy:'knowledge','knowledge-publish':'knowledge','knowledge-revoke':'knowledge',publish:'knowledge',revoke:'knowledge',
  'workflow-draft':'knowledge','workflow-test':'knowledge','workflow-publish':'knowledge','workflow-revoke':'knowledge','workflow-rollback':'knowledge','workflow-run':'knowledge',
};
const TECHNICAL_TEXT:Record<string,string>={'dashboard-login':'سجّل دخول للوحة','dashboard-password-change':'غيّر كلمة مرور اللوحة','dashboard-login-unlock':'فكّ قفل دخول اللوحة','dashboard-cancel-preview':'ألغى معاينة','knowledge-search':'بحث في المعرفة','assistance':'طلب مساعدة إدارية','voice-transcribed':'حوّل رسالة صوتية لنص','inventory-chart':'طلب رسم بياني للمخزون','external':'بحث خارجي'};
const WORKFLOW_TEXT:Record<string,string>={'workflow-draft':'أنشأ مسودة أمر مركب','workflow-test':'اختبر أمر مركب','workflow-publish':'نشر أمر مركب','workflow-revoke':'أوقف أمر مركب','workflow-rollback':'استرجع نسخة أمر مركب','workflow-run':'شغّل أمر مركب'};
const FIELD_LABELS:Record<string,string>={code:'الكود',project:'المشروع',transaction:'نوع الصفقة',type:'نوع الوحدة',address:'العنوان',area:'المساحة',price:'السعر',status:'الحالة',bedrooms:'غرف النوم',bathrooms:'الحمامات',finishing:'التشطيب',view:'الإطلالة',images:'الصور',paymentTerms:'شروط الدفع',rentPeriod:'مدة الإيجار'};
const OWNER_LABELS:Record<string,string>={ownerName:'اسم المالك',ownerPhone:'هاتف المالك',privateNotes:'ملاحظات خاصة'};
const STATUS_LABELS:Record<string,string>={available:'متاح',reserved:'محجوز',sold:'مباع',rented:'مؤجر',unavailable:'غير متاح',archived:'مؤرشف'};
const TRANSACTION_LABELS:Record<string,string>={sale:'بيع',rent:'إيجار'};
const STATUS_TEXT:Record<ActivityStatus,string>={done:'تم',failed:'فشل',uncertain:'غير مؤكد',pending:'بانتظار التأكيد',cancelled:'ملغي',expired:'انتهت'};
const DONE_OUTCOMES=new Set(['committed','passed','created','requested']);
const FINAL_OUTCOMES=new Set([...DONE_OUTCOMES,'uncertain','failed','preview','cancelled']);
const PRIMARY_ORDER=['committed','passed','created','requested','uncertain','failed','preview','cancelled','intent'];

type AuditRow={id:string;operation_id:string|null;employee_id:string|null;source:string;kind:string;code:string|null;details:string;outcome:string;created_at:number};
type ChangeRow={id:string;source:string;actor:string|null;code:string;before_value:string|null;after_value:string|null;observed_at:number};
type Snapshot=Record<string,unknown>|null;
type ChangeSet={code:string;before:Snapshot;after:Snapshot};

function parseSnapshot(raw:string|null):Snapshot{if(!raw)return null;try{const value=JSON.parse(raw) as unknown;return value&&typeof value==='object'?value as Record<string,unknown>:null}catch{return null}}
function parseDetails(raw:string):Record<string,unknown>{try{const value=JSON.parse(raw) as unknown;return value&&typeof value==='object'?value as Record<string,unknown>:{}}catch{return {}}}
function displayValue(key:string,value:unknown):string|null{
  if(value===null||value===undefined||value==='')return null;
  if(key==='images'&&Array.isArray(value))return `${value.length} صورة`;
  if(key==='status')return STATUS_LABELS[String(value)]??String(value);
  if(key==='transaction')return TRANSACTION_LABELS[String(value)]??String(value);
  if(typeof value==='number')return value.toLocaleString('en-US');
  if(Array.isArray(value))return String(value.length);
  return String(value);
}
// Owner values never leave the list endpoint: maskOwner reduces them to one masked entry.
function diffOf(before:Snapshot,after:Snapshot,maskOwner:boolean,prefix=''):ActivityDiff[]{
  const order=Object.keys(FIELD_LABELS);
  const keys=[...new Set([...Object.keys(before??{}),...Object.keys(after??{})])].filter(k=>k!=='aiTouched'&&k!=='_authorization'&&k!=='code');
  keys.sort((x,y)=>(order.indexOf(x)+1||99)-(order.indexOf(y)+1||99));
  const out:ActivityDiff[]=[];
  let ownerChanged=false;
  for(const key of keys){
    const b=before?.[key]??null,a=after?.[key]??null;
    if(JSON.stringify(b)===JSON.stringify(a))continue;
    if(OWNER_LABELS[key]){if(maskOwner){ownerChanged=true;continue;}}
    out.push({field:prefix+(FIELD_LABELS[key]??OWNER_LABELS[key]??key),before:displayValue(key,b),after:displayValue(key,a)});
  }
  if(ownerChanged)out.push({field:prefix+'بيانات المالك',before:null,after:null,masked:true});
  return out;
}
function changesDiff(changes:ChangeSet[],maskOwner:boolean):ActivityDiff[]{
  return changes.flatMap(c=>diffOf(c.before,c.after,maskOwner,changes.length>1?`${c.code} · `:''));
}
function isPriceChange(changes:ChangeSet[]){return changes.some(c=>c.before&&c.after&&c.before.price!==undefined&&JSON.stringify(c.before.price)!==JSON.stringify(c.after.price));}
function shortLabel(field:string){return field.replace(/^ال/,'');}
function singleChange(diff:ActivityDiff[]){return diff.length===1&&!diff[0]!.masked&&diff[0]!.before!==null&&diff[0]!.after!==null?diff[0]!:null;}
function pickPrimary(rows:AuditRow[]):AuditRow|undefined{
  for(const outcome of PRIMARY_ORDER){const row=rows.find(r=>r.outcome===outcome&&r.kind!=='create-photos');if(row)return row;}
  return rows[0];
}
function statusOf(outcomes:Set<string>,pending:{status:string;expires_at:number}|undefined,now:number):ActivityStatus{
  if(!outcomes.size)return 'done';
  if([...DONE_OUTCOMES].some(o=>outcomes.has(o)))return 'done';
  if(outcomes.has('uncertain'))return 'uncertain';
  if(outcomes.has('failed')||outcomes.has('preview'))return 'failed';
  if(outcomes.has('cancelled'))return 'cancelled';
  if(!pending)return 'uncertain';
  if(pending.status==='pending')return pending.expires_at>now?'pending':'expired';
  if(pending.status==='committed')return 'done';
  if(pending.status==='cancelled')return 'cancelled';
  if(pending.status==='failed')return 'failed';
  return 'uncertain';
}
function categoryOf(kind:string,priceChanged:boolean):ActivityCategory{
  const base=CATEGORY_OF[kind]??(ACTION_OF.has(kind)?'units':'technical');
  return base==='units'&&priceChanged?'price':base;
}
function sentenceFor(p:{kind:string;who:string;codes:string[];diff:ActivityDiff[];priceChanged:boolean;photoFailed:boolean;target:string}):string{
  const {kind,who,codes,diff,priceChanged,photoFailed,target}=p;
  const code=codes.length===1?codes[0]!:'';
  const at=code?` ${code}`:'';
  const fields=diff.map(d=>d.field).join('، ');
  switch(kind){
    case 'manual':{
      const prefix='تعديل يدوي في الشيت';
      const single=singleChange(diff);
      if(single)return `${prefix}: ${shortLabel(single.field)}${at} من ${single.before} إلى ${single.after}`;
      if(!diff.length)return code?`${prefix} على ${code}`:prefix;
      return `${prefix}: ${code||'وحدة'}${fields?` (${fields})`:''}`;
    }
    case 'create':return `${who} أضاف وحدة جديدة${at}${photoFailed?' — الصور ما اترفعتش كاملة':''}`;
    case 'create-photos':return `الصور ما اترفعتش للوحدة${at}`;
    case 'archive':return `${who} أخفى${at||' '+codes.length+' وحدات'} من المتاح`;
    case 'clear-rows':
    case 'delete':return `${who} حذف${at||(codes.length?' '+codes.length+' وحدات':' وحدات')} نهائياً`;
    case 'approve_images':case 'approve-images':return `${who} اعتمد صور${at}`;
    case 'update':case 'batch-update':{
      if(codes.length>1)return priceChanged?`${who} غيّر أسعار ${codes.length} وحدات`:`${who} عدّل ${codes.length} وحدات`;
      const single=singleChange(diff);
      if(single)return `${who} غيّر ${shortLabel(single.field)}${at} من ${single.before} إلى ${single.after}`;
      if(!diff.length)return `${who} عدّل${at||' وحدة'}`;
      return `${who} عدّل${at}: ${fields}`;
    }
    case 'enroll':case 'dashboard-enroll-accept':return `${who} اعتمد ${target}`;
    case 'dashboard-enroll-reject':return `${who} رفض طلب ربط Telegram`;
    case 'disable':return `${who} أوقف حساب ${target}`;
    case 'enable':case 'dashboard-employee-enable':return `${who} أعاد تفعيل ${target}`;
    case 'role':return `${who} غيّر دور ${target}`;
    case 'permissions':return `${who} عدّل صلاحيات ${target}`;
    case 'map-google':return `${who} ربط حساب جوجل بـ ${target}`;
    case 'dashboard-account-created':return `${who} أنشأ حساب إدارة`;
    case 'read-transcript':return `${who} فتح محادثات ${target}`;
    case 'export':return `${who} صدّر بيانات`;
    case 'report':return `${who} طلب تقرير`;
    case 'schedule-cancel':case 'dashboard-schedule-cancel':return `${who} ألغى تقرير مجدول`;
    case 'client-request-cancel':case 'dashboard-client-request-cancel':return `${who} ألغى طلب عميل`;
    case 'memory':return `${who} حدّث ذاكرة المساعد`;
    case 'policy':return `${who} غيّر الحقول المطلوبة للوحدات الجديدة`;
    case 'knowledge-publish':case 'publish':return `${who} أضاف مصدر معرفة`;
    case 'knowledge-revoke':case 'revoke':return `${who} سحب مصدر معرفة`;
    default:return WORKFLOW_TEXT[kind]?`${who} ${WORKFLOW_TEXT[kind]}`:TECHNICAL_TEXT[kind]?`${who} ${TECHNICAL_TEXT[kind]}`:`${who}: ${kind}`;
  }
}

export class AdminService{
  constructor(private store:Store,private tools:Tools){}

  private async context(actor:Employee,inputText=''):Promise<{context:Context;messages:Outbound[]}>{
    const employee=await this.store.employee({channel:'dashboard',userId:actor.id});
    if(!isAdmin(employee))throw new UserError('لوحة الإدارة للإدارة (القائد والنائب) فقط.');
    const messages:Outbound[]=[];
    return {messages,context:{channel:'dashboard',userId:employee.id,chatId:employee.id,employee,inputText,emit:async message=>{messages.push(message);}}};
  }

  async call(actor:Employee,name:string,args:unknown,inputText=''):Promise<AdminCallResult>{
    const {context,messages}=await this.context(actor,inputText);
    if(context.channel==='dashboard'){
      await this.store.db.query("UPDATE pending SET status='cancelled' WHERE employee_id=? AND channel=? AND status='pending'",[context.employee.id,context.channel]);
    }
    const result=await this.tools.call(context,name,args);
    return {result,messages};
  }

  async confirm(actor:Employee,pendingId:string):Promise<AdminCallResult>{
    const {context,messages}=await this.context(actor);
    const result=await this.tools.confirm(context,pendingId);
    return {result,messages};
  }

  async cancel(actor:Employee,pendingId:string){
    const {context}=await this.context(actor);
    const [pending]=await this.store.db.query<{kind:string;payload:string}>('SELECT kind,payload FROM pending WHERE id=? AND employee_id=? AND channel=? AND status=? AND expires_at>?',[pendingId,context.employee.id,context.channel,'pending',this.store.now()]);
    if(!pending)throw new UserError('الطلب غير متاح أو انتهت صلاحيته.');
    const cancelled=await this.store.db.query('UPDATE pending SET status=?,payload=? WHERE id=? AND employee_id=? AND channel=? AND status=? RETURNING id',[ 'cancelled','{}',pendingId,context.employee.id,context.channel,'pending']);
    if(!cancelled.length)throw new UserError('الطلب سبق تنفيذه أو إلغاؤه.');
    const payload=JSON.parse(pending.payload) as {code?:string};
    await this.store.audit(context.employee.id,context.channel,'dashboard-cancel-preview',payload.code??null,{pendingId,kind:pending.kind},'cancelled',pendingId);
    return {cancelled:true};
  }

  async employees(){
    const rows=await this.store.db.query<{id:string;name:string;role:Role;active:number;permissions:string}>('SELECT id,name,role,active,permissions FROM employees ORDER BY name');
    const identities=await this.store.db.query<{employee_id:string;channel:string;user_id:string}>('SELECT employee_id,channel,user_id FROM identities ORDER BY channel,user_id');
    return {employees:rows.map(row=>({id:row.id,name:row.name,role:row.role,active:!!row.active,permissions:JSON.parse(row.permissions) as string[],identities:identities.filter(identity=>identity.employee_id===row.id).map(identity=>({channel:identity.channel,userId:identity.user_id}))}))};
  }

  // Requests whose Telegram account is already linked are finished and never shown.
  async enrollments(){return {requests:await this.store.db.query("SELECT e.channel,e.user_id,e.created_at,e.display_name,e.username FROM enrollments e WHERE e.channel='telegram' AND NOT EXISTS(SELECT 1 FROM identities i WHERE i.channel=e.channel AND i.user_id=e.user_id) ORDER BY e.created_at")};}

  async acceptEnrollment(actor:Employee,input:{telegramUserId:string;name:string;role:Role}){
    if(!isAdmin(actor))throw new UserError('غير مسموح.');
    if(['director','deputy'].includes(input.role)&&actor.role!=='director')throw new UserError('اعتماد حسابات الإدارة من صلاحية القائد فقط.');
    const linked=await this.store.linkedEmployee('telegram',input.telegramUserId);if(linked)throw new UserError(linkedAccountMessage(linked));
    const [request]=await this.store.db.query('SELECT user_id FROM enrollments WHERE channel=? AND user_id=?',['telegram',input.telegramUserId]);
    if(!request)throw new UserError('الطلب غير موجود أو تمت معالجته قبل كده.');
    const employeeId=`emp-${input.telegramUserId}`;
    await this.store.createEmployee({id:employeeId,name:input.name,role:input.role,active:true,permissions:[]},'telegram',input.telegramUserId);
    await this.store.db.query('DELETE FROM enrollments WHERE channel=? AND user_id=?',['telegram',input.telegramUserId]);
    // Welcome goes out through the outbox without an employee stamp, so the delivery check does not cancel it.
    await this.store.db.query("INSERT INTO outbox(id,channel,user_id,chat_id,employee_id,body,status,next_at,created_at) VALUES(?,?,?,?,NULL,?,'queued',?,?)",[randomUUID(),'telegram',input.telegramUserId,input.telegramUserId,JSON.stringify({text:`أهلاً ${input.name}! تم تفعيل حسابك 🎉 ابعتلي اللي محتاجه.`}),this.store.now(),this.store.stamp()]);
    await this.store.audit(actor.id,'dashboard','dashboard-enroll-accept',null,{target:employeeId,role:input.role,verifiedOutsideChannel:true});
    return {accepted:true,employeeId,name:input.name,role:input.role};
  }

  async rejectEnrollment(actor:Employee,telegramUserId:string){
    if(!isAdmin(actor))throw new UserError('غير مسموح.');
    const removed=await this.store.db.query('DELETE FROM enrollments WHERE channel=? AND user_id=? RETURNING user_id',['telegram',telegramUserId]);
    if(!removed.length)throw new UserError('الطلب غير موجود أو تمت معالجته قبل كده.');
    await this.store.audit(actor.id,'dashboard','dashboard-enroll-reject',null,{telegramUserId});
    return {rejected:true};
  }

  async memory(actor:Employee){
    await this.context(actor);
    const rows=await this.store.db.query<{employee_id:string;value:string;created_at:number}>('SELECT employee_id,value,created_at FROM memory_versions WHERE employee_id IN (?,?) ORDER BY created_at DESC LIMIT 100',[actor.id,'*']);
    return {personal:rows.filter(row=>row.employee_id===actor.id),global:rows.filter(row=>row.employee_id==='*')};
  }

  async fieldPolicies(actor:Employee){
    await this.context(actor);
    const policies=(await this.store.db.query<{id:string;body:string;created_at:number}>('SELECT id,body,created_at FROM policies ORDER BY created_at DESC')).map(row=>({id:row.id,policy:JSON.parse(row.body),createdAt:row.created_at}));
    // Global state per field (no project/type/transaction scope): core fields are fixed, the rest follow the latest global policy or the default.
    const global=policies.filter(p=>!p.policy.project&&!p.policy.type&&!p.policy.transaction);
    const fields=REQUIRABLE_FIELDS.map(f=>{const found=global.find(p=>p.policy.field===f.key);const core=CORE_REQUIRED_FIELDS.includes(f.key);return {key:f.key,label:f.label,core,required:core||(found?Boolean(found.policy.required):DEFAULT_REQUIRED_FIELDS.has(f.key))};});
    return {policies,fields};
  }

  async cardFields(actor:Employee){
    await this.context(actor);
    const [row]=await this.store.db.query<{value:string}>('SELECT value FROM settings WHERE key=?',[CARD_HIDDEN_SETTING]);
    const hidden=parseHiddenCardFields(row?.value);
    return {fields:CARD_FIELDS.map(f=>({key:f.key,label:f.label,hidden:hidden.has(f.key)}))};
  }

  async setCardFields(actor:Employee,hidden:string[]){
    if(!isAdmin(actor))throw new UserError('غير مسموح.');
    await this.context(actor);
    const keys=[...parseHiddenCardFields(JSON.stringify(hidden))];
    await this.store.db.query('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[CARD_HIDDEN_SETTING,JSON.stringify(keys)]);
    await this.store.audit(actor.id,'dashboard','dashboard-card-fields',null,{hidden:keys});
    return this.cardFields(actor);
  }

  async knowledge(actor:Employee){return this.call(actor,'list_knowledge_sources',{});}

  async audit(actor:Employee,query:AuditQuery={}){
    await this.context(actor);
    const now=this.store.now();
    const {from,to}=resolvePeriod(query,now);
    const {items,employees}=await this.activity(from,to,now);

    const business=items.filter(item=>!item.technical);
    const summary={
      add:business.filter(item=>item.action==='add'&&item.status==='done').length,
      edit:business.filter(item=>item.action==='edit'&&item.status==='done').length,
      delete:business.filter(item=>item.action==='delete'&&item.status==='done').length,
      unitChanges:business.filter(item=>(item.category==='units'||item.category==='price')&&item.status==='done').length,
      newUnits:business.filter(item=>item.kind==='create'&&item.status==='done').length,
      priceChanges:business.filter(item=>item.priceChanged&&item.status==='done').length,
      failedOrUncertain:business.filter(item=>item.status==='failed'||item.status==='uncertain').length
    };

    const needle=(query.code??'').trim().toLowerCase();
    const matching=items.filter(item=>
      (query.technical||!item.technical)&&
      (!query.employeeId||item.employeeId===query.employeeId)&&
      (!query.category||item.category===query.category)&&
      (!query.action||item.action===query.action)&&
      (!needle||item.codes.some(code=>code.toLowerCase().includes(needle)))&&
      (!query.status||(query.status==='problem'?item.status==='failed'||item.status==='uncertain':item.status===query.status))
    );

    const cursor=query.cursor??0;
    const page=matching.slice(cursor,cursor+PAGE_SIZE);
    const today=cairoDay(now);
    const yesterday=addDays(today,-1);
    const days:{date:string;label:string;items:ActivityItem[]}[]=[];
    for(const item of page){
      const last=days[days.length-1];
      if(last&&last.date===item.date)last.items.push(item);
      else days.push({date:item.date,label:item.date===today?'النهاردة':item.date===yesterday?'امبارح':item.date,items:[item]});
    }
    return {
      summary,
      total:matching.length,
      days,
      nextCursor:cursor+PAGE_SIZE<matching.length?String(cursor+PAGE_SIZE):null,
      employees:employees.map(e=>({id:e.id,name:e.name})),
      period:{from,to}
    };
  }

  // Merges audit rows sharing an operation_id (preview + commit) and attaches the observed changes to them.
  private async activity(from:number,to:number,now:number){
    const rows=await this.store.db.query<AuditRow>('SELECT id,operation_id,employee_id,source,kind,code,details,outcome,created_at FROM audit WHERE created_at>=? AND created_at<=? ORDER BY created_at DESC',[from,to]);
    const changes=await this.store.db.query<ChangeRow>('SELECT id,source,actor,code,before_value,after_value,observed_at FROM changes WHERE observed_at>=? AND observed_at<=?',[from,to]);
    const employees=await this.store.db.query<{id:string;name:string}>('SELECT id,name FROM employees ORDER BY name');
    const names=new Map(employees.map(e=>[e.id,e.name]));

    const groups=new Map<string,{rows:AuditRow[];changes:ChangeRow[]}>();
    const group=(key:string)=>{const g=groups.get(key)??{rows:[],changes:[]};groups.set(key,g);return g;};
    for(const row of rows)group(row.operation_id??row.id).rows.push(row);
    const manual:ChangeRow[]=[];
    for(const change of changes){
      if(change.source==='manual-observed'||change.source==='manual'){manual.push(change);continue;}
      group(change.id.split(':')[0]!).changes.push(change);
    }

    const awaiting=[...groups.entries()].filter(([,g])=>g.rows.length>0&&!g.rows.some(r=>FINAL_OUTCOMES.has(r.outcome))).map(([key])=>key);
    const pendingById=new Map<string,{status:string;expires_at:number}>();
    if(awaiting.length){
      const pendingRows=await this.store.db.query<{id:string;status:string;expires_at:number}>(`SELECT id,status,expires_at FROM pending WHERE id IN (${awaiting.map(()=>'?').join(',')})`,awaiting);
      for(const row of pendingRows)pendingById.set(row.id,row);
    }

    const items:ActivityItem[]=[];
    for(const [key,g] of groups){
      const outcomes=new Set(g.rows.map(r=>r.outcome));
      const status=statusOf(outcomes,pendingById.get(key),now);
      const primary=pickPrimary(g.rows);
      const kind=primary?.kind??'update';
      const source=primary?.source??g.changes[0]?.source??'bot';
      const actorId=primary?primary.employee_id:(g.changes[0]?.actor??null);
      const details=parseDetails(primary?.details??'{}');
      const changeSets:ChangeSet[]=g.changes.map(c=>({code:c.code,before:parseSnapshot(c.before_value),after:parseSnapshot(c.after_value)}));
      const codes=[...new Set([...changeSets.map(c=>c.code),...g.rows.map(r=>r.code).filter((c):c is string=>!!c)])];
      const diff=changesDiff(changeSets,true);
      const priceChanged=isPriceChange(changeSets);
      const allArchived=changeSets.length>0&&changeSets.every(c=>c.before&&c.before.status!=='archived'&&c.after?.status==='archived');
      const allRemoved=changeSets.length>0&&changeSets.every(c=>c.before&&!c.after);
      const allAdded=changeSets.length>0&&changeSets.every(c=>!c.before&&c.after);
      const sheetKind=allArchived?'archive':allRemoved?'delete':!primary&&allAdded?'create':kind;
      const targetId=String(details.target??details.employeeId??'');
      const sentence=sentenceFor({
        kind:sheetKind,
        who:actorId?(names.get(actorId)??actorId):'مشغل النظام',
        codes,diff,priceChanged,
        photoFailed:g.rows.some(r=>r.kind==='create-photos'&&r.outcome==='failed'),
        target:names.get(targetId)??'موظف'
      });
      const time=Math.max(...g.rows.map(r=>r.created_at),...g.changes.map(c=>c.observed_at));
      const action=ACTION_OF.get(sheetKind)??(g.changes.length?'edit':null);
      const category=categoryOf(ACTION_OF.has(sheetKind)||!action?sheetKind:'update',priceChanged);
      items.push({
        id:primary?.id??`chg:${key}`,operationId:key,time,date:cairoDay(time),
        employeeId:actorId,employeeName:actorId?(names.get(actorId)??actorId):'مشغل النظام',
        action,category,icon:category,kind,source,sentence,
        code:codes.length===1?codes[0]!:(primary?.code??null),codes,
        status,statusLabel:STATUS_TEXT[status],technical:category==='technical',priceChanged,diff
      });
    }

    for(const change of manual){
      const isObserved=change.source==='manual-observed';
      const changeSets:ChangeSet[]=[{code:change.code,before:isObserved?parseSnapshot(change.before_value):null,after:isObserved?parseSnapshot(change.after_value):null}];
      const diff=changesDiff(changeSets,true);
      const priceChanged=isPriceChange(changeSets);
      const category:ActivityCategory=priceChanged?'price':'units';
      items.push({
        id:`chg:${change.id}`,operationId:null,time:change.observed_at,date:cairoDay(change.observed_at),
        employeeId:null,employeeName:MANUAL_ACTOR,action:'edit',category,icon:category,kind:'manual',source:change.source,
        sentence:sentenceFor({kind:'manual',who:MANUAL_ACTOR,codes:[change.code],diff,priceChanged,photoFailed:false,target:''}),
        code:change.code,codes:[change.code],status:'done',statusLabel:STATUS_TEXT.done,technical:false,priceChanged,diff
      });
    }

    items.sort((a,b)=>b.time-a.time||a.id.localeCompare(b.id));
    return {items,employees};
  }

  async auditItemDetails(actor:Employee,id:string){
    await this.context(actor);
    let [row]=await this.store.db.query<AuditRow>('SELECT id,operation_id,employee_id,source,kind,code,details,outcome,created_at FROM audit WHERE id=?',[id]);
    if(!row&&id.startsWith('chg:')){
      const key=id.slice(4);
      const [change]=await this.store.db.query<ChangeRow>("SELECT * FROM changes WHERE source NOT IN ('manual','manual-observed') AND (id=? OR substr(id,1,?)=?) ORDER BY observed_at DESC LIMIT 1",[key,key.length+1,key+':']);
      if(change)row={id,operation_id:key,employee_id:change.actor,source:change.source,kind:'update',code:change.code,details:'{}',outcome:'committed',created_at:change.observed_at};
    }
    if(!row)throw new UserError('سجل العملية غير موجود.');

    let changes:Array<{code:string;before:Record<string,unknown>|null;after:Record<string,unknown>|null;observed_at:number}>=[];
    if(row.operation_id){
      const changeRows=await this.store.db.query<{code:string;before_value:string|null;after_value:string|null;observed_at:number}>('SELECT code,before_value,after_value,observed_at FROM changes WHERE id=? OR substr(id,1,?)=? ORDER BY code',[row.operation_id,row.operation_id.length+1,row.operation_id+':']);
      changes=changeRows.map(c=>({
        code:c.code,
        before:c.before_value?JSON.parse(c.before_value):null,
        after:c.after_value?JSON.parse(c.after_value):null,
        observed_at:c.observed_at
      }));
    }else if(row.code&&row.employee_id){
      const changeRows=await this.store.db.query<{code:string;before_value:string|null;after_value:string|null;observed_at:number}>('SELECT code,before_value,after_value,observed_at FROM changes WHERE code=? AND actor=? AND ABS(observed_at-?)<=10000',[row.code,row.employee_id,row.created_at]);
      changes=changeRows.map(c=>({
        code:c.code,
        before:c.before_value?JSON.parse(c.before_value):null,
        after:c.after_value?JSON.parse(c.after_value):null,
        observed_at:c.observed_at
      }));
    }

    const affectedCodes=Array.from(new Set([
      ...(row.code?[row.code]:[]),
      ...changes.map(c=>c.code)
    ]));

    const channel=row.source;
    const conversation=(ACTION_OF.has(row.kind)||changes.length)&&row.employee_id&&(channel==='telegram'||channel==='whatsapp'||channel==='mock')
      ?(await this.transcript(actor,row.employee_id,channel,undefined,row.created_at)).entries:[];

    const [emp]=row.employee_id?await this.store.db.query<{name:string;role:string}>('SELECT name,role FROM employees WHERE id=?',[row.employee_id]):[];

    return {
      row:{
        ...row,
        employeeName:emp?.name||row.employee_id||'مشغل النظام',
        employeeRole:emp?.role||'broker'
      },
      affectedCodes,
      changes,
      diff:changesDiff(changes.map(c=>({code:c.code,before:c.before,after:c.after})),false),
      conversation
    };
  }

  async dataQuality(actor:Employee){
    await this.context(actor);
    return await this.tools.inventory.dataQuality?.()??null;
  }

  async schedules(actor:Employee){
    await this.context(actor);
    const rows=await this.store.db.query<{id:string;employee_id:string;employee_name:string|null;channel:string;user_id:string;chat_id:string;time_hhmm:string;instructions:string;last_run_date:string|null;active:number;created_at:number}>(
      'SELECT s.id,s.employee_id,e.name AS employee_name,s.channel,s.user_id,s.chat_id,s.time_hhmm,s.instructions,s.last_run_date,s.active,s.created_at FROM report_schedules s LEFT JOIN employees e ON e.id=s.employee_id WHERE s.active=1 ORDER BY s.time_hhmm,s.created_at'
    );
    return {schedules:rows.map(row=>({id:row.id,employeeId:row.employee_id,employeeName:row.employee_name||row.employee_id,channel:row.channel,userId:row.user_id,chatId:row.chat_id,time:row.time_hhmm,instructions:row.instructions,lastRunDate:row.last_run_date,active:!!row.active,createdAt:row.created_at}))};
  }

  async cancelSchedule(actor:Employee,id:string){
    const {context}=await this.context(actor);
    const [row]=await this.store.db.query<{employee_id:string}>('UPDATE report_schedules SET active=0 WHERE id=? AND active=1 RETURNING employee_id',[id]);
    if(!row)throw new UserError('التقرير غير موجود أو ملغي بالفعل.');
    await this.store.audit(context.employee.id,context.channel,'dashboard-schedule-cancel',null,{scheduleId:id,employeeId:row.employee_id});
    return {cancelled:true,id};
  }

  async clientRequests(actor:Employee){
    await this.context(actor);
    try{
      const rows=await this.store.db.query<{id:string;employee_id:string;employee_name:string|null;channel:string;user_id:string;chat_id:string;criteria:string;label:string;active:number;created_at:number;expires_at:number;match_count:number}>(
        'SELECT r.id,r.employee_id,e.name AS employee_name,r.channel,r.user_id,r.chat_id,r.criteria,r.label,r.active,r.created_at,r.expires_at,(SELECT COUNT(*) FROM request_matches m WHERE m.request_id=r.id) AS match_count FROM client_requests r LEFT JOIN employees e ON e.id=r.employee_id WHERE r.active=1 ORDER BY r.created_at DESC LIMIT 200'
      );
      return {requests:rows.map(row=>({id:row.id,employeeId:row.employee_id,employeeName:row.employee_name||row.employee_id,channel:row.channel,userId:row.user_id,chatId:row.chat_id,criteria:parseJson(row.criteria),label:row.label,active:!!row.active,createdAt:row.created_at,expiresAt:row.expires_at,matchCount:Number(row.match_count)}))};
    }catch(error){
      if(isMissingTable(error))return {requests:[]};
      throw error;
    }
  }

  async cancelClientRequest(actor:Employee,id:string){
    const {context}=await this.context(actor);
    let rows:Array<{employee_id:string}>;
    try{rows=await this.store.db.query<{employee_id:string}>('UPDATE client_requests SET active=0 WHERE id=? AND active=1 RETURNING employee_id',[id]);}
    catch(error){if(isMissingTable(error))throw new UserError('طلبات العملاء غير متاحة حاليًا.');throw error;}
    if(!rows[0])throw new UserError('الطلب غير موجود أو ملغي بالفعل.');
    await this.store.audit(context.employee.id,context.channel,'dashboard-client-request-cancel',null,{requestId:id,employeeId:rows[0].employee_id});
    return {cancelled:true,id};
  }

  async enableEmployee(actor:Employee,employeeId:string){
    const {context}=await this.context(actor);
    const [target]=await this.store.db.query<{role:Role;active:number}>('SELECT role,active FROM employees WHERE id=?',[employeeId]);
    if(!target)throw new UserError('الموظف غير موجود.');
    if(target.active)throw new UserError('الحساب مفعل بالفعل.');
    if(['director','deputy'].includes(target.role)&&context.employee.role!=='director')throw new UserError('إعادة تفعيل حسابات الإدارة من صلاحية القائد فقط.');
    await this.store.enable(employeeId);
    await this.store.audit(context.employee.id,context.channel,'dashboard-employee-enable',null,{employeeId,role:target.role});
    return {enabled:true,employeeId};
  }

  async replyQuality(actor:Employee){
    const {context}=await this.context(actor);
    const items=await this.store.db.query<{id:string;kind:string;rating:string;reason:string|null;review_status:string;created_at:number;question_id:string;question:string;reply:string}>(`
      SELECT x.id,x.kind,x.rating,x.reason,x.review_status,x.created_at,a.question_id,q.content AS question,r.content AS reply
      FROM (
        SELECT id,'feedback' AS kind,rating,reason,review_status,created_at,transcript_id FROM feedback WHERE rating IN ('down','implicit')
        UNION ALL
        SELECT id,'judge' AS kind,issue AS rating,note AS reason,review_status,created_at,transcript_id FROM review_findings WHERE ok=0
      ) x JOIN answer_exchanges a ON a.id=x.transcript_id
      JOIN transcripts q ON q.id=a.question_id JOIN transcripts r ON r.id=a.id
      WHERE x.created_at>=? ORDER BY x.created_at DESC LIMIT 100`,[this.store.now()-30*86400000]);
    const judgeQuestions=[...new Set(items.filter(item=>item.kind==='judge').map(item=>item.question_id))];
    if(judgeQuestions.length){
      const replies=await this.store.db.query<{question_id:string;content:string}>(`SELECT a.question_id,r.content FROM answer_exchanges a JOIN transcripts r ON r.id=a.id WHERE a.question_id IN (${judgeQuestions.map(()=>'?').join(',')}) ORDER BY a.created_at,a.id`,judgeQuestions);
      for(const item of items)if(item.kind==='judge')item.reply=replies.filter(reply=>reply.question_id===item.question_id).map(reply=>reply.content).join('\n').slice(0,12000)||item.reply;
    }
    await this.store.audit(context.employee.id,context.channel,'read-reply-quality',null,{count:items.length});
    if(canReadPrivate(context.employee))return {items};
    const catalog=await this.tools.inventory.list();
    return {items:items.map(item=>({...item,question:redactOwnerData(item.question,catalog),reply:redactOwnerData(item.reply,catalog),reason:item.reason&&redactOwnerData(item.reason,catalog)}))};
  }

  async reviewReply(actor:Employee,kind:'feedback'|'judge',id:string,action:'reviewed'|'example',tool?:string,args?:unknown){
    const {context}=await this.context(actor);
    const table=kind==='feedback'?'feedback':'review_findings';
    const predicate=kind==='feedback'?"rating IN ('down','implicit')":'ok=0';
    const [item]=await this.store.db.query<{question:string;reason:string|null}>(`
      SELECT q.content AS question,x.${kind==='feedback'?'reason':'note'} AS reason
      FROM ${table} x JOIN answer_exchanges a ON a.id=x.transcript_id JOIN transcripts q ON q.id=a.question_id
      WHERE x.id=? AND ${predicate}`,[id]);
    if(!item)throw new UserError('الملاحظة غير موجودة.');
    let example:{q:string;tool:string;args:string;note:string}|undefined;
    if(action==='example'){
      if(context.employee.role!=='director')throw new UserError('اعتماد الأمثلة متاح للقائد فقط.');
      const schema=tool&&Object.hasOwn(schemas,tool)?schemas[tool as keyof typeof schemas]:undefined;
      const parsed=schema?.safeParse(args);
      if(!tool||!parsed?.success)throw new UserError('اسم الأداة أو معاملات JSON غير مطابقة لشكل الأداة.');
      const catalog=await this.tools.inventory.list();
      const codes=catalog.flatMap(p=>[p.code,...(p.codeAbk?[p.codeAbk]:[])]);
      const safe=(value:string)=>replaceExampleCodes(redactConversationAddresses(redactOwnerData(value,catalog)),codes);
      const clean=(value:unknown):unknown=>typeof value==='string'?safe(value):Array.isArray(value)?value.map(clean):
        value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,clean(entry)])):value;
      example={q:safe(item.question),tool,args:JSON.stringify(clean(parsed.data)),note:safe(item.reason??'')};
    }
    return this.store.db.transaction(async()=>{
      const updated=await this.store.db.query(`UPDATE ${table} SET review_status=? WHERE id=? AND review_status<>'example' RETURNING id`,[action,id]);
      if(updated.length&&example)await this.store.db.query('INSERT INTO learned_examples(id,q,tool,args,note,approved_by,created_at) VALUES(?,?,?,?,?,?,?)',
        [kind+':'+id,example.q,example.tool,example.args,example.note,context.employee.id,this.store.stamp()]);
      if(updated.length)await this.store.audit(context.employee.id,context.channel,'review-reply',null,{kind,id,action});
      return {ok:true};
    });
  }

  async transcript(actor:Employee,employeeId:string,channel:'telegram'|'mock'|'whatsapp',before?:number,around?:number){
    const {context}=await this.context(actor);
    if(!/^[A-Za-z0-9_-]{1,80}$/.test(employeeId))throw new UserError('معرف الموظف غير صالح.');
    await this.store.audit(context.employee.id,context.channel,'read-transcript',null,{employeeId,channel,before:before??null,...(around===undefined?{}:{around})});
    const now=this.store.now();
    const notice='نصوص آخر 30 يومًا، بعد تسجيل طلب الاطلاع. بيانات إدخال المالك لا تُحفظ في النصوص.';
    const upper=before===undefined?now+1:Math.min(before,now+1);
    if(around!==undefined){
      const lower=Math.max(now-30*86400000,around-180000);
      const [previous,next]=await Promise.all([
        this.store.db.query<{role:string;content:string;created_at:number}>('SELECT role,content,created_at FROM transcripts WHERE employee_id=? AND channel=? AND created_at>=? AND created_at<=? ORDER BY created_at DESC,id DESC LIMIT 4',[employeeId,channel,lower,around]),
        this.store.db.query<{role:string;content:string;created_at:number}>('SELECT role,content,created_at FROM transcripts WHERE employee_id=? AND channel=? AND created_at>? AND created_at<=? ORDER BY created_at,id LIMIT 1',[employeeId,channel,Math.max(around,lower),Math.min(around+60000,upper)])
      ]);
      const entries=previous.some(entry=>entry.role==='user')?previous.reverse():[];
      if(entries.length&&next[0]?.role==='assistant')entries.push(next[0]);
      return {entries,hasMore:false,nextBefore:null,notice};
    }
    const rows=await this.store.db.query<{role:string;content:string;created_at:number}>('SELECT role,content,created_at FROM transcripts WHERE employee_id=? AND channel=? AND created_at>=? AND created_at<? ORDER BY created_at DESC LIMIT ?',[employeeId,channel,now-30*86400000,upper,TRANSCRIPT_PAGE+1]);
    const hasMore=rows.length>TRANSCRIPT_PAGE;
    const entries=rows.slice(0,TRANSCRIPT_PAGE).reverse();
    return {entries,hasMore,nextBefore:hasMore?entries[0]?.created_at??null:null,notice};
  }
}
