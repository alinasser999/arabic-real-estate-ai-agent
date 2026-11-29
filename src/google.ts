import {GoogleAuth} from 'google-auth-library';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Inventory,MediaStore,Property} from './types.js';
import {UserError} from './types.js';
import {fingerprint} from './security.js';
import type {Store} from './store.js';

const allowedFields=new Set(['code','phase','project','transaction','type','address','area','price','status','ownerName','ownerPhone','images','aiTouched','paymentTerms','rentPeriod','bedrooms','bathrooms','finishing','view','privateNotes','paid','monthlyInstallment','yearlyInstallment','overage','lastUpdate']);
const sameHeader=(a:unknown,b:string)=>String(a??'').normalize('NFKC').replace(/[ً-ٰٟـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/\s+/g,' ').trim()===b.normalize('NFKC').replace(/[ً-ٰٟـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/\s+/g,' ').trim();
const mappingSchema=z.object({spreadsheetId:z.string().regex(/^[\w-]+$/),tabs:z.array(z.object({title:z.string().min(1),sheetId:z.number().int(),project:z.string(),headerRow:z.number().int().min(1),columns:z.record(z.string(),z.object({index:z.number().int().min(0),header:z.string()})).refine(columns=>Object.keys(columns).every(k=>allowedFields.has(k)),'Unsupported column mapping'),values:z.object({transaction:z.record(z.string(),z.enum(['sale','rent'])),status:z.record(z.string(),z.enum(['available','reserved','sold','rented','archived'])),rentPeriod:z.record(z.string(),z.enum(['month','year'])).default({})})})).min(1)});
type Mapping=z.infer<typeof mappingSchema>;
type Tab=Mapping['tabs'][number];
// Bot-edit marking: purple background + note on every cell the bot writes, a note on the row's code cell.
export type AiEdit={actor:string;at:number};
// Strong enough to spot at a glance: edited cells purple + bold, rows the bot created green.
export const AI_BG={red:0.702,green:0.616,blue:0.859};
export const AI_NEW_BG={red:0.647,green:0.839,blue:0.655};
export const aiRowFill=(sheetId:number,row:number,lastCol:number)=>({repeatCell:{range:{sheetId,startRowIndex:row,endRowIndex:row+1,startColumnIndex:0,endColumnIndex:lastCol+1},cell:{userEnteredFormat:{backgroundColor:AI_NEW_BG}},fields:'userEnteredFormat.backgroundColor'}});
const cairoStamp=(ms:number)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(ms)).replace(', ',' ');
export const aiOld=(p:Property|null,field:string)=>p?String((p as any)[field]??'')||'فارغة':undefined;
export const aiCellNote=(edit:AiEdit,old?:string)=>`🤖 عدّلها مساعد Acme Realty (AI)\nبواسطة: ${edit.actor}${old===undefined?'':`\nالقيمة القديمة: ${old}`}\n${cairoStamp(edit.at)}`;
export const aiRowNote=(edit:AiEdit,created:boolean)=>created?`🆕 🤖 الوحدة دي اتضافت بالـ AI — ${cairoStamp(edit.at)} بواسطة ${edit.actor}`:`🤖 الصف ده اتعدّل بالـ AI — آخر تعديل ${cairoStamp(edit.at)} بواسطة ${edit.actor}`;
// keepValue: note/background only, the cell's value is left as it is (fields mask omits userEnteredValue).
export const aiCellUpdate=(sheetId:number,row:number,col:number,entered:{userEnteredValue:unknown}|undefined,note?:string,keepValue=false,bg=AI_BG)=>({updateCells:{range:{sheetId,startRowIndex:row,endRowIndex:row+1,startColumnIndex:col,endColumnIndex:col+1},rows:[{values:[{...(keepValue?{}:entered??{}),userEnteredFormat:{backgroundColor:bg,textFormat:{bold:true}},...(note===undefined?{}:{note})}]}],fields:[...(keepValue?[]:['userEnteredValue']),'userEnteredFormat.backgroundColor','userEnteredFormat.textFormat.bold',...(note===undefined?[]:['note'])].join(',')}});
const MAX_PHOTO_BYTES=10*1024*1024;
const MAX_VIDEO_BYTES=50*1024*1024;
export class GoogleClient {
  private auth=new GoogleAuth({scopes:['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/drive']});
  async request(url:string,method='GET',body?:unknown,headers:Record<string,string>={}) :Promise<any>{
    const token=await this.auth.getAccessToken();if(!token)throw new Error('google-auth-unavailable');
    let r:Response;try{r=await fetch(url,{method,headers:{Authorization:`Bearer ${token}`,...(body&&typeof body==='object'&&!Buffer.isBuffer(body)?{'Content-Type':'application/json'}:{}),...headers},body:body===undefined?undefined:Buffer.isBuffer(body)?new Uint8Array(body):JSON.stringify(body),signal:AbortSignal.timeout(25000)});}catch{throw new Error('google-transport-failure');}
    if(!r.ok)throw new Error(`google-api-${r.status}`);if(r.status===204)return null;
    if(r.headers.get('content-type')?.includes('json'))return r.json();
    const len=Number(r.headers.get('content-length'));if(Number.isFinite(len)&&len>MAX_VIDEO_BYTES)throw new UserError('الملف أكبر من الحد المسموح.');
    if(!r.body){const buf=Buffer.from(await r.arrayBuffer());if(buf.length>MAX_VIDEO_BYTES)throw new UserError('الملف أكبر من الحد المسموح.');return buf;}
    const reader=r.body.getReader();const parts:Uint8Array[]=[];let size=0;
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_VIDEO_BYTES){await reader.cancel();throw new UserError('الملف أكبر من الحد المسموح.');}parts.push(value);}
    return Buffer.concat(parts);
  }
}
export class SheetsInventory implements Inventory {
  constructor(private client:GoogleClient,private map:Mapping,private store:Store,private email:string,private writes:boolean){}
  static async create(client:GoogleClient,path:string,store:Store,email:string,writes:boolean){
    const map=mappingSchema.parse(JSON.parse(await readFile(path,'utf8')));
    const required=['code','transaction','type','address','area','price','status','ownerName','ownerPhone','images','aiTouched','paymentTerms','rentPeriod'];
    for(const tab of map.tabs){
      if(required.some(k=>!tab.columns[k]))throw new Error('sheet-map-required-columns-missing');
      const indexes=Object.values(tab.columns).map(c=>c.index);if(new Set(indexes).size!==indexes.length)throw new Error('sheet-map-duplicate-column');
    }
    return new SheetsInventory(client,map,store,email,writes);
  }
  private url(suffix=''){return `https://sheets.googleapis.com/v4/spreadsheets/${this.map.spreadsheetId}${suffix}`;}
  private async rows(t:Tab):Promise<unknown[][]>{
    const range=`'${t.title.replace(/'/g,"''")}'!A${t.headerRow}:ZZ`;
    const r=await this.client.request(this.url(`/values/${encodeURIComponent(range)}?valueRenderOption=UNFORMATTED_VALUE`));
    const rows=r.values??[];for(const c of Object.values(t.columns))if(!sameHeader(rows[0]?.[c.index],c.header))throw new UserError('بنية أعمدة الشيت تغيرت؛ أوقفت العملية للمراجعة.');return rows;
  }
  private decode(t:Tab,row:unknown[]):Property|null{
    const get=(k:string)=>row[t.columns[k]?.index??-1];
    if(!get('address')&&!get('price')&&!get('type'))return null;
    const status=t.values.status[String(get('status'))];const transaction=t.values.transaction[String(get('transaction'))];
    const positive=(value:unknown)=>value!==undefined&&value!==null&&String(value).trim()!==''&&Number.isFinite(Number(value))&&Number(value)>0;
    if(!status||!transaction||!String(get('code')??'')||!positive(get('price'))||!positive(get('area')))throw new UserError('يوجد صف غير صالح في الشيت؛ راجع القيم مع الإدارة.');
    let images:string[]=[];try{images=get('images')?JSON.parse(String(get('images'))):[];}catch{throw new UserError('مرجع الصور غير معتمد؛ يلزم قائمة معرفات ملفات.');}
    if(!Array.isArray(images)||images.some(x=>typeof x!=='string'||!/^[\w-]+$/.test(x)))throw new UserError('مراجع الصور غير صالحة.');
    const amount=(key:string)=>get(key)!==undefined&&get(key)!==null&&String(get(key)).trim()!==''&&Number.isFinite(Number(get(key)))&&Number(get(key))>=0?Number(get(key)):undefined;
    return {code:String(get('code')),project:t.project,transaction,type:String(get('type')??''),address:String(get('address')??''),area:Number(get('area')),price:Number(get('price')),status,ownerName:String(get('ownerName')??''),ownerPhone:String(get('ownerPhone')??''),images,aiTouched:get('aiTouched')==='AI',...(get('phase')?{phase:String(get('phase'))}:{}),...(get('paymentTerms')?{paymentTerms:String(get('paymentTerms'))}:{}),...(t.values.rentPeriod[String(get('rentPeriod'))]?{rentPeriod:t.values.rentPeriod[String(get('rentPeriod'))]}:{}),...(get('bedrooms')!==undefined?{bedrooms:Number(get('bedrooms'))}:{}),...(get('bathrooms')!==undefined?{bathrooms:Number(get('bathrooms'))}:{}),...(get('finishing')?{finishing:String(get('finishing'))}:{}),...(get('view')?{view:String(get('view'))}:{}),...(amount('paid')!==undefined?{paid:amount('paid')}:{}),...(amount('monthlyInstallment')!==undefined?{monthlyInstallment:amount('monthlyInstallment')}:{}),...(amount('yearlyInstallment')!==undefined?{yearlyInstallment:amount('yearlyInstallment')}:{}),...(amount('overage')!==undefined?{overage:amount('overage')}:{}),...(get('lastUpdate')?{lastUpdate:String(get('lastUpdate'))}:{}),...(get('privateNotes')?{privateNotes:String(get('privateNotes'))}:{})};
  }
  async list(){const all:Property[]=[];for(const t of this.map.tabs){const rows=await this.rows(t);for(const row of rows.slice(1)){const p=this.decode(t,row);if(p)all.push(p);}}if(new Set(all.map(p=>p.code)).size!==all.length)throw new UserError('أكواد مكررة بين التبويبات؛ يلزم تصحيحها قبل التشغيل.');return all;}
  async rowAt(position:number,project:string){
    const tabs=this.map.tabs.filter(t=>t.project===project);
    if(tabs.length!==1)throw new UserError('المشروع له أكثر من تبويب؛ يلزم تحديد تبويب واحد قبل استخدام أرقام الصفوف.');
    const t=tabs[0]!;const rows=await this.rows(t);return rows[position]?this.decode(t,rows[position]!):null;
  }
  async allocate(project:string){
    const tabs=this.map.tabs.filter(t=>t.project===project);if(tabs.length!==1)throw new UserError('المشروع غير معتمد أو ملتبس.');const t=tabs[0]!;const rows=await this.rows(t);
    for(const row of rows.slice(1)){const c=String(row[t.columns.code!.index]??'');if(c&&!this.decode(t,row)&&!(await this.store.db.query('SELECT code FROM tombstones WHERE code=?',[c])).length)return c;}
    throw new UserError('لا توجد أكواد جاهزة غير مستخدمة.');
  }
  async mutateMany(changes:{code:string;expected:string;next:Property}[],op:string,authorize?:()=>Promise<void>,edit:AiEdit={actor:'غير محدد',at:Date.now()}){
    if(!this.writes)throw new UserError('الكتابة على Google Sheets مقفلة لحين اعتماد اختبار الحماية.');
    if(!changes.length||changes.length>20||new Set(changes.map(c=>c.code)).size!==changes.length)throw new UserError('مجموعة الصفوف غير صحيحة.');
    const projects=new Set(changes.map(c=>c.next.project));const tabs=this.map.tabs.filter(t=>projects.has(t.project));
    if(projects.size!==1||tabs.length!==1)throw new UserError('التعديل الجماعي يحتاج تبويب مشروع واحد.');
    const t=tabs[0]!;
    const protection=await this.client.request(this.url(':batchUpdate'),'POST',{requests:[{addProtectedRange:{protectedRange:{range:{sheetId:t.sheetId},description:`leader-operation:${op}`,warningOnly:false,editors:{users:[this.email],domainUsersCanEdit:false}}}}]});
    const protectionId=protection.replies?.[0]?.addProtectedRange?.protectedRange?.protectedRangeId;
    if(!Number.isInteger(protectionId))throw new Error('protection-not-established');
    await this.store.db.query('INSERT INTO settings(key,value) VALUES(?,?)',[`lock:${op}`,JSON.stringify({spreadsheetId:this.map.spreadsheetId,protectionId})]);
    try{
      const rows=await this.rows(t);const requests=[];
      for(const change of changes){
        const matches=rows.map((row,index)=>({row,index})).filter(r=>r.index>0&&String(r.row[t.columns.code!.index]??'')===change.code);
        if(matches.length!==1)throw new UserError('موضع الوحدة تغير أو الكود مكرر.');
        const r=matches[0]!;const old=this.decode(t,r.row);
        if(fingerprint(old)!==change.expected)throw new UserError('بيانات إحدى الوحدات تغيرت؛ اطلب معاينة جديدة.');
        const idx=t.headerRow+r.index-1;const edited=requests.length;
        for(const [field,c] of Object.entries(t.columns)){
          if(field==='project'||(old&&JSON.stringify((old as any)[field])===JSON.stringify((change.next as any)[field])))continue;
          let value=(change.next as any)[field];
          if(['transaction','status','rentPeriod'].includes(field)&&value!==undefined){const pair=Object.entries((t.values as any)[field]).find(([,v])=>v===value);if(!pair)throw new UserError('القيمة لا تطابق قاموس الشيت.');value=pair[0];}
          if(field==='images')value=JSON.stringify(change.next.images);if(field==='aiTouched')value=change.next.aiTouched?'AI':'';
          const userEnteredValue=value===undefined||value===null?undefined:typeof value==='number'?{numberValue:value}:{stringValue:String(value)};
          requests.push(aiCellUpdate(t.sheetId,idx,c.index,userEnteredValue?{userEnteredValue}:undefined,aiCellNote(edit,aiOld(old,field))));
        }
        if(requests.length>edited)requests.push(aiCellUpdate(t.sheetId,idx,t.columns.code!.index,undefined,aiRowNote(edit,false),true));
      }
      await authorize?.();
      if(requests.length)await this.client.request(this.url(':batchUpdate'),'POST',{requests});
      const saved=await this.list();for(const change of changes)if(fingerprint(saved.find(p=>p.code===change.code)??null)!==fingerprint(change.next))throw new Error('google-batch-write-verification-failed');
    }finally{
      await this.client.request(this.url(':batchUpdate'),'POST',{requests:[{deleteProtectedRange:{protectedRangeId:protectionId}}]});
      await this.store.db.query('DELETE FROM settings WHERE key=?',[`lock:${op}`]);
    }
  }
  async mutate(code:string,expected:string,next:Property|null,op:string,authorize?:()=>Promise<void>,edit:AiEdit={actor:'غير محدد',at:Date.now()}){
    if(!this.writes)throw new UserError('الكتابة على Google Sheets مقفلة لحين اعتماد اختبار الحماية.');
    let target:Tab|undefined;
    for(const t of this.map.tabs){const rows=await this.rows(t);if(rows.slice(1).some(r=>String(r[t.columns.code!.index]??'')===code)){if(target)throw new UserError('كود مكرر.');target=t;}}
    if(!target)throw new UserError('الكود غير موجود.');const t=target;
    if(next&&next.project!==t.project)throw new UserError('نقل الوحدة بين المشروعات يحتاج إجراء إداري منفصل.');
    const protectedResult=await this.client.request(this.url(':batchUpdate'),'POST',{requests:[{addProtectedRange:{protectedRange:{range:{sheetId:t.sheetId},description:`leader-operation:${op}`,warningOnly:false,editors:{users:[this.email],domainUsersCanEdit:false}}}}]});
    const protectionId=protectedResult.replies?.[0]?.addProtectedRange?.protectedRange?.protectedRangeId;if(!Number.isInteger(protectionId))throw new Error('protection-not-established');
    await this.store.db.query('INSERT INTO settings(key,value) VALUES(?,?)',[`lock:${op}`,JSON.stringify({spreadsheetId:this.map.spreadsheetId,protectionId})]);
    try{
      const rows=await this.rows(t);const matches=rows.map((row,index)=>({row,index})).filter(r=>r.index>0&&String(r.row[t.columns.code!.index]??'')===code);
      if(matches.length!==1)throw new UserError('موضع الوحدة تغير أو الكود مكرر.');const r=matches[0]!;const old=this.decode(t,r.row);
      if(fingerprint(old)!==expected)throw new UserError('بيانات الوحدة تغيرت؛ اطلب معاينة جديدة.');
      await authorize?.();
      const idx=t.headerRow+r.index-1;
      if(!next){await this.store.db.query('INSERT INTO tombstones(code,operation_id) VALUES(?,?) ON CONFLICT(code) DO NOTHING',[code,op]);await this.client.request(this.url(':batchUpdate'),'POST',{requests:[{deleteDimension:{range:{sheetId:t.sheetId,dimension:'ROWS',startIndex:idx,endIndex:idx+1}}}]});}
      else{
        const requests=[];
        for(const [field,c] of Object.entries(t.columns)){
          if(field==='project')continue;
          let value=(next as any)[field];
          if(['transaction','status','rentPeriod'].includes(field)){if(value!==undefined){const values=(t.values as any)[field];const entry=Object.entries(values).find(([,v])=>v===value);if(!entry)throw new UserError('القيمة لا تطابق قاموس الشيت.');value=entry[0];}}
          if(field==='images')value=JSON.stringify(next.images);if(field==='aiTouched')value=next.aiTouched?'AI':'';
          // Unchanged cells (especially formulas) are never rewritten.
          if(old&&JSON.stringify((old as any)[field])===JSON.stringify((next as any)[field]))continue;
          const userEnteredValue=value===undefined||value===null?undefined:typeof value==='number'?{numberValue:value}:{stringValue:String(value)};
          requests.push(aiCellUpdate(t.sheetId,idx,c.index,userEnteredValue?{userEnteredValue}:undefined,aiCellNote(edit,aiOld(old,field))));
        }
        if(requests.length)requests.push(aiCellUpdate(t.sheetId,idx,t.columns.code!.index,undefined,aiRowNote(edit,false),true));
        await authorize?.();await this.client.request(this.url(':batchUpdate'),'POST',{requests});
      }
      const saved=(await this.list()).find(p=>p.code===code)??null;if(fingerprint(saved)!==fingerprint(next))throw new Error('google-write-verification-failed');
    }finally{
      await this.client.request(this.url(':batchUpdate'),'POST',{requests:[{deleteProtectedRange:{protectedRangeId:protectionId}}]});
      await this.store.db.query('DELETE FROM settings WHERE key=?',[`lock:${op}`]);
    }
  }
}
export class DriveMedia implements MediaStore{
  constructor(private client:GoogleClient,private folder:string,private store?:Store,private extraParent:(id:string)=>boolean=()=>false){}
  private validate(id:string){if(!/^[\w-]+$/.test(id))throw new UserError('مرجع ملف غير صالح.');}
  async put(bytes:Buffer,mime:string){
    if(!['image/png','image/jpeg','audio/ogg','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(mime)||bytes.length>10*1024*1024)throw new UserError('ملف غير مسموح.');
    const boundary=`leader_${randomUUID()}`;const metadata={name:`leader-${randomUUID()}`,parents:[this.folder],appProperties:{leaderManaged:'true'}};
    const body=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),bytes,Buffer.from(`\r\n--${boundary}--`)]);
    const r=await this.client.request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id','POST',body,{'Content-Type':`multipart/related; boundary=${boundary}`});
    if(this.store)await this.store.db.query('INSERT INTO media(id,mime,created_at) VALUES(?,?,?)',[r.id,mime,this.store.now()]);return r.id as string;
  }
  private async meta(id:string){
    this.validate(id);const m=await this.client.request(`https://www.googleapis.com/drive/v3/files/${id}?supportsAllDrives=true&fields=parents,mimeType,size,trashed,appProperties`);
    const limit=typeof m?.mimeType==='string'&&/^video\//i.test(m.mimeType)?MAX_VIDEO_BYTES:MAX_PHOTO_BYTES;
    if(m.trashed||!m.parents?.some((x:string)=>x===this.folder||this.extraParent(x))||(m.size!==undefined&&Number(m.size)>limit))throw new UserError('الملف خارج مجلد الشركة المعتمد أو غير متاح.');
    return m;
  }
  async get(id:string){
    const m=await this.meta(id);
    const limit=typeof m?.mimeType==='string'&&/^video\//i.test(m.mimeType)?MAX_VIDEO_BYTES:MAX_PHOTO_BYTES;
    const bytes=await this.client.request(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`) as Buffer;
    if((bytes instanceof Uint8Array||Buffer.isBuffer(bytes))&&bytes.byteLength>limit)throw new UserError('الملف أكبر من الحد المسموح.');
    return {bytes,mime:m.mimeType as string};
  }
  async remove(id:string){const m=await this.meta(id);if(m.appProperties?.leaderManaged!=='true')throw new UserError('حذف ملف سابق يحتاج مراجعة ملكيته قبل التنفيذ.');await this.client.request(`https://www.googleapis.com/drive/v3/files/${id}?supportsAllDrives=true`,'DELETE');if(this.store)await this.store.db.query('DELETE FROM media WHERE id=?',[id]);}
}
