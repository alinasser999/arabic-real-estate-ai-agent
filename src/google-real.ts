import {readFile} from 'node:fs/promises';
import {z} from 'zod';
import type {Inventory,Property,UnitMedia} from './types.js';
import {UserError} from './types.js';
import {transactionOf} from './sheet-text.js';
import {fingerprint} from './security.js';
import type {Store} from './store.js';
import {parseMoney,PUBLIC_COLUMNS} from './sheet-import.js';
import {dataQuality} from './data-quality.js';
import {AI_BG,AI_NEW_BG,GoogleClient,SheetsInventory,aiCellNote,aiCellUpdate,aiOld,aiRowFill,aiRowNote,type AiEdit} from './google.js';

// Live, header-driven Sheets inventory for the company's real layout (see sheet-import.ts for the
// same mapping on the xlsx replica). Tabs are discovered from spreadsheet metadata on every refresh.
export interface SheetsClient{request(url:string,method?:string,body?:unknown,headers?:Record<string,string>):Promise<any>}
export interface RealOptions{spreadsheetId:string;driveParentId?:string;photosRootId?:string;cacheMs?:number;now?:()=>number}

const norm=(s:unknown)=>String(s??'').normalize('NFKC').toLowerCase().replace(/[ً-ٰٟـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/c0de/g,'code').replace(/\s+/g,' ').trim();
const letterIndex=(L:string)=>[...L].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
// [field key, fallback letter, header text]. Keys that are Property fields are readable and writable.
const COLS:[string,string,string][]=[
  ['code','A','code'],['codeAbk','B','code abk'],['date','C','التاريخ'],['status','D','الحالة'],['pics','E','pics link'],['lastUpdate','F','اخر ابديت'],
  ['service','G','الخدمة'],['phase','H','المرحله'],['address','I','العنوان'],['type','J','نوع العقار'],['area','K','المساحة'],['garden','L','مساحة الجاردن'],
  ['bedrooms','M','عدد الغرف'],['bathrooms','N','عدد الحمامات'],['view','O','الاطلالة'],['finishing','P','تشطيب'],['price','Q','الاجمالي'],
  ['required','R','المطلوب'],['remaining','S','المتبقي'],['paid','T','المدفوع'],['monthlyInstallment','U','القسط الشهري'],['yearlyInstallment','V','القسط السنوي'],
  ['installmentDuration','W','مدة التقسيط'],['reservedOn','X','تاريخ الحجز'],['overage','Y','الاوفر'],['deposit','Z','وديعه الصيانه'],
  ['ownerName','AA','اسم المالك'],['ownerPhone','AB','رقم المالك'],['source','AC','المصدر'],['team','AD','team'],['notes','AE','ملاحظات عامه'],
];
const REQUIRED:[string,string][]=[['code','code'],['status','الحالة'],['price','الاجمالي'],['area','المساحة']];
const WRITE=['code','status','type','address','area','price','garden','bedrooms','bathrooms','finishing','view','phase','paid','monthlyInstallment','yearlyInstallment','installmentDuration','reservedOn','overage','lastUpdate','ownerName','ownerPhone','service','source','team','notes'] as const;
const STATUS_OUT:Record<string,string>={available:'AVAILABLE',reserved:'RESERVED',sold:'SOLD',unavailable:'NOT AVAILABLE'};
// Sheet status words after uppercasing and dropping spaces, underscores and hyphens.
const SHEET_STATUS:Record<string,Property['status']>={AVAILABLE:'available',NOTAVAILABLE:'unavailable',UNAVAILABLE:'unavailable',SOLD:'sold',RESERVED:'reserved',HOLD:'reserved',RENTED:'rented'};
const AI_MARK='✓';
/** Google Sheets date serial (days since 1899-12-30) for the Cairo calendar day of `ms`. */
export const cairoDateSerial=(ms:number)=>{const [y,m,d]=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(new Date(ms)).split('-').map(Number);return Math.round((Date.UTC(y!,m!-1,d!)-Date.UTC(1899,11,30))/86400000);};
const txt=(v:unknown)=>v===undefined||v===null?'':String(v).trim();
const same=(a:unknown,b:unknown)=>String(a??'')===String(b??'');

type SkipReason='missing-code'|'missing-status'|'unknown-status'|'duplicate-code';
interface TabSnap{title:string;project:string;sheetId:number;gridRows:number;gridCols:number;rows:unknown[][];cols:Record<string,number>;aiIdx:number;hasAi:boolean;props:Map<number,Property>;folders:Map<string,string>;templates:string[];skipped:Record<string,number>;skippedRows:Map<number,SkipReason>}
interface Snap{at:number;tabs:TabSnap[];skippedTabs:{tab:string;reason:string}[]}
type Change={code:string;expected:string;next:Property|null};

function resolveColumns(title:string,header:unknown[]){
  const names=header.map(norm);const used=names.reduce((m,n,i)=>n?i:m,-1);const cols:Record<string,number>={};
  for(const [key,,alias] of COLS){const i=names.indexOf(norm(alias));if(i>=0)cols[key]=i;}
  if(cols.pics===undefined){const i=names.findIndex(n=>n.startsWith('pics link'));if(i>=0)cols.pics=i;}
  const taken=new Set(Object.values(cols));
  // Letter fallback only for a genuine blank gap inside the header row.
  for(const [key,L] of COLS)if(cols[key]===undefined){const i=letterIndex(L);if(i<used&&!names[i]&&!taken.has(i)){cols[key]=i;taken.add(i);}}
  for(const [key,label] of REQUIRED)if(cols[key]===undefined)throw new UserError(`تبويب "${title.trim()}": عمود "${label}" غير موجود في صف العناوين؛ أوقفت القراءة للمراجعة.`);
  const ai=header.findIndex(h=>txt(h)==='AI');
  return {cols,hasAi:ai>=0,aiIdx:ai>=0?ai:used+1};
}

function decode(t:TabSnap,row:unknown[]):{p:Property}|{skip:SkipReason|'blank'}{
  const raw=(k:string)=>t.cols[k]===undefined?undefined:row[t.cols[k]!];const g=(k:string)=>txt(raw(k));
  const code=g('code');if(!code)return {skip:row.some(v=>txt(v))?'missing-code':'blank'};
  const status=SHEET_STATUS[g('status').toUpperCase().replace(/[\s_-]/g,'')];if(!status)return {skip:g('status')?'unknown-status':'missing-status'};
  const num=(k:string)=>{const v=raw(k);return typeof v==='number'?(v>0?v:undefined):parseMoney(txt(v)||undefined);};
  const amount=(k:string)=>{const v=raw(k);if(v===undefined||v===null||txt(v)==='')return undefined;if(typeof v==='number')return v>=0?v:undefined;const parsed=parseMoney(txt(v));if(parsed!==undefined)return parsed;const zero=Number(txt(v).replace(/[\s,]/g,''));return zero===0?0:undefined;};
  // A blank price or area is kept as undefined; the unit stays in the inventory.
  const price=num('price'),area=num('area');
  const paid=amount('paid'),monthlyInstallment=amount('monthlyInstallment'),yearlyInstallment=amount('yearlyInstallment'),overage=amount('overage'),garden=amount('garden');
  const notes=[g('source')&&`المصدر: ${g('source')}`,g('team')&&`الفريق: ${g('team')}`,g('notes')&&`ملاحظات: ${g('notes')}`].filter(Boolean).join('؛');
  const sheet:Record<string,string>={};
  for(const [label,L] of Object.entries(PUBLIC_COLUMNS)){const key=COLS.find(c=>c[1]===L)?.[0];const v=key?g(key):'';if(v)sheet[label]=v;}
  const whole=(k:string)=>{const n=parseInt(g(k),10);return Number.isFinite(n)&&n>=0?n:undefined;};
  const bedrooms=whole('bedrooms'),bathrooms=whole('bathrooms');
  const p:Property={
    code,...(g('codeAbk')?{codeAbk:g('codeAbk')}:{}),project:t.project,transaction:'sale',type:g('type')||'غير محدد',address:g('address'),area,price,status,
    ...(bedrooms!==undefined?{bedrooms}:{}),...(bathrooms!==undefined?{bathrooms}:{}),
    ...(g('finishing')?{finishing:g('finishing')}:{}),...(g('view')?{view:g('view')}:{}),...(g('phase')?{phase:g('phase')}:{}),
    ...(g('service')||g('installmentDuration')?{paymentTerms:[g('service'),g('installmentDuration')].filter(Boolean).join(' - ')}:{}),...(g('service')?{service:g('service')}:{}),
    ...(garden!==undefined?{garden}:{}),...(g('installmentDuration')?{installmentDuration:g('installmentDuration')}:{}),...(g('reservedOn')?{reservedOn:g('reservedOn')}:{}),
    ...(g('lastUpdate')?{lastUpdate:g('lastUpdate')}:{}),...(paid!==undefined?{paid}:{}),...(monthlyInstallment!==undefined?{monthlyInstallment}:{}),...(yearlyInstallment!==undefined?{yearlyInstallment}:{}),...(overage!==undefined?{overage}:{}),...(g('source')?{source:g('source')}:{}),...(g('team')?{team:g('team')}:{}),...(g('notes')?{notes:g('notes')}:{}),
    ownerName:g('ownerName'),ownerPhone:g('ownerPhone'),...(notes?{privateNotes:notes}:{}),
    // The PICS LINK column is a Drive folder URL, never exposed; images resolve lazily via imagesFor().
    images:[],aiTouched:t.hasAi&&txt(row[t.aiIdx])!=='',...(Object.keys(sheet).length?{sheet}:{}),
  };
  return {p:{...p,transaction:transactionOf(p)}};
}

/** Drive folder id from /drive/folders/<id>, ?id=<id> or a bare id; undefined otherwise. */
export const folderId=(v:string)=>{const s=v.trim();return (/\/folders\/([\w-]+)/.exec(s)??/[?&]id=([\w-]+)/.exec(s))?.[1]??(/^[\w-]{10,}$/.test(s)?s:undefined);};
// ponytail: 50 is a safety cap (Telegram sends ~1 photo/sec); raise if units ever hold more.
const MAX_PHOTOS=50,PHOTO_TTL=600000,PHOTO_FAIL_TTL=1800000;
const FOLDER_MIME='application/vnd.google-apps.folder';
const SHORTCUT_MIME='application/vnd.google-apps.shortcut';
const toAsciiDigits=(s:string)=>s.replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x0660)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-0x06f0));
const cleanCode=(s:string)=>toAsciiDigits(s.normalize('NFKC')).trim().toLowerCase();
const parseCode=(s:string)=>{const m=/^([a-z]+)[\s_-]*0*(\d+)$/.exec(cleanCode(s));return m?{prefix:m[1]!,num:Number(m[2]!)}:undefined;};
const isRangeName=(s:string)=>/\.\.|\bto\b|الى|إلى/.test(s);
const matchTier=(folderName:string,code:string,hasChildFolders:boolean):number=>{
  const f=cleanCode(folderName),c=cleanCode(code);if(!f||!c)return 0;
  if(f===c||f.replace(/[\s_-]+/g,'-')===c.replace(/[\s_-]+/g,'-')||f.replace(/[\s_-]+/g,'')===c.replace(/[\s_-]+/g,''))return 1;
  const fc=parseCode(folderName),tc=parseCode(code);
  if(fc&&tc)return fc.prefix===tc.prefix&&fc.num===tc.num?2:0;
  if(!tc||isRangeName(f))return 0;
  const head=/^([a-z]+)[\s_-]*0*(\d+)(?=$|[\s_(-])/.exec(f);
  if(head&&head[1]===tc.prefix&&Number(head[2])===tc.num&&!hasChildFolders&&!/^[\s_]*[-–][\s_]*([a-z]+[\s_-]*)?\d+$/.test(f.slice(head[0]!.length)))return 3;
  if(!hasChildFolders&&/[&,+\u0648]/.test(f)){
    const multi=/^([a-z]+)[\s_-]*(\d+(?:[\s,&+\-\u0648]+(?:[a-z]+[\s_-]*)?\d+)+)$/.exec(f);
    if(multi&&multi[1]===tc.prefix){
      const tokens=multi[2]!.split(/[\s,&+\-\u0648]+/).filter(Boolean);
      let ok=true;const nums:number[]=[];
      for(const tok of tokens){
        if(/^\d+$/.test(tok)){nums.push(Number(tok));continue;}
        const p=/^([a-z]+)[\s_-]*0*(\d+)$/.exec(tok);
        if(p&&p[1]===tc.prefix){nums.push(Number(p[2]));continue;}
        ok=false;break;
      }
      if(ok&&nums.includes(tc.num))return 4;
    }
  }
  return 0;
};
interface RootEntry{id:string;name:string;topProject?:string;hasChildFolders:boolean;isShortcut:boolean}
type PhotoFailure={stage:'folder'|'move'|'pics-link';reason:string;count:number};
const driveFailure=(error:unknown)=>{
  const message=error instanceof Error?error.message:'';const status=/^google-api-(\d{3})$/.exec(message)?.[1];
  return status?`HTTP ${status}`:message==='photo-parent-mismatch'?'parent mismatch':'Drive error';
};

export class RealSheetInventory implements Inventory{
  private snap?:Snap;private unitFolders=new Set<string>();private photos=new Map<string,{at:number;ids:string[]}>();private mediaCache=new Map<string,{at:number;items:UnitMedia[]}>();private ttl:number;private now:()=>number;
  constructor(private client:SheetsClient,private opts:RealOptions,private store:Store,private email:string,private writes:boolean){this.ttl=Math.min(opts.cacheMs??20000,30000);this.now=opts.now??Date.now;}
  private url(s=''){return `https://sheets.googleapis.com/v4/spreadsheets/${this.opts.spreadsheetId}${s}`;}
  private batch(requests:unknown[]){return this.client.request(this.url(':batchUpdate'),'POST',{requests});}

  private async load(force=false):Promise<Snap>{
    if(!force&&this.snap&&this.now()-this.snap.at<this.ttl)return this.snap;
    const meta=await this.client.request(this.url(`?fields=${encodeURIComponent('sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))')}`));
    const sheets:any[]=(meta.sheets??[]).map((s:any)=>s.properties);
    const q=sheets.map(s=>'ranges='+encodeURIComponent(`'${String(s.title).replace(/'/g,"''")}'!A1:ZZ`)).join('&');
    const data=sheets.length?await this.client.request(this.url(`/values:batchGet?${q}&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`)):{valueRanges:[]};
    const tabs:TabSnap[]=[];const skippedTabs:Snap['skippedTabs']=[];
    sheets.forEach((s,i)=>{
      const rows:unknown[][]=data.valueRanges?.[i]?.values??[];const title=String(s.title);
      // Madinaty's A1 header is blank; the 'code abk' header identifies the layout and A is the code column.
      if(!(rows[0]??[]).some(h=>['code','code abk'].includes(norm(h)))){skippedTabs.push({tab:title.trim(),reason:'no-code-header'});return;}
      const t:TabSnap={title,project:title.trim(),sheetId:s.sheetId,gridRows:s.gridProperties?.rowCount??0,gridCols:s.gridProperties?.columnCount??0,rows,...resolveColumns(title,rows[0]!),props:new Map(),folders:new Map(),templates:[],skipped:{},skippedRows:new Map()};
      rows.forEach((row,ri)=>{if(ri===0)return;const r=decode(t,row);
        if('p' in r){t.props.set(ri,r.p);const f=t.cols.pics===undefined?undefined:folderId(txt(row[t.cols.pics]));if(f){t.folders.set(r.p.code,f);this.unitFolders.add(f);}}
        else if(r.skip!=='blank'){t.skippedRows.set(ri,r.skip);t.skipped[r.skip]=(t.skipped[r.skip]??0)+1;if(r.skip==='missing-status')t.templates.push(txt(row[t.cols.code!]));}});
      tabs.push(t);
    });
    const codes=new Set<string>(),dup=new Set<string>();
    for(const t of tabs)for(const p of t.props.values()){
      const key=p.code.toUpperCase();
      if(codes.has(key))dup.add(key);
      codes.add(key);
    }
    // A duplicated code is ambiguous for edits, so its rows are left out (and reported) instead of taking the whole inventory down.
    if(dup.size)for(const t of tabs)for(const [row,p] of t.props)if(dup.has(p.code.toUpperCase())){t.props.delete(row);t.skippedRows.set(row,'duplicate-code');t.skipped['duplicate-code']=(t.skipped['duplicate-code']??0)+1;}
    return this.snap={at:this.now(),tabs,skippedTabs};
  }
  /** Per-tab import report (same shape as sheet-import.ts) for diagnostics. */
  async inspect(){const s=await this.load();return {tabs:s.tabs.map(t=>({tab:t.project,project:t.project,imported:t.props.size,skipped:t.skipped})),skippedTabs:s.skippedTabs};}
  async dataQuality(){return dataQuality(await this.load());}
  /** True when `id` is a Drive folder taken from the sheet's PICS column (the only folders media reads may come from). */
  isUnitFolder(id:string){return this.unitFolders.has(id);}
  private async resolveMedia<T>(code:string,load:(folder:string)=>Promise<T[]>):Promise<T[]>{
    const snap=await this.load();
    const tab=snap.tabs.find(t=>t.folders.has(code)||[...t.props.values()].some(p=>p.code===code));
    const folder=tab?.folders.get(code);
    const items=folder?await load(folder):[];if(items.length)return items;
    // Stale/missing PICS links: fall back to a matching folder under photosRootId (when configured) or Drive search.
    const named=await this.findFolderByCode(code,tab?.project);if(!named||named===folder)return items;
    this.unitFolders.add(named);return load(named);
  }
  /** Image file ids (<=50) of the unit's Drive folder; [] when there is no folder or it is unreadable. Cached per folder. */
  async imagesFor(code:string):Promise<string[]>{return this.resolveMedia(code,f=>this.folderImages(f));}
  /** Photo and video items of the unit's Drive folder (photos first, then videos); [] when unavailable. Cached per folder. */
  async mediaFor(code:string):Promise<UnitMedia[]>{return this.resolveMedia(code,f=>this.folderMedia(f));}
  private codeFolders=new Map<string,{at:number;id:string|undefined}>();
  private rootTree?:{at:number;ok:boolean;entries:RootEntry[]};
  private rootTreePending?:Promise<{ok:boolean;entries:RootEntry[]}>;
  private async loadRootTree(rootId:string):Promise<{ok:boolean;entries:RootEntry[]}>{
    if(this.rootTree&&this.now()-this.rootTree.at<(this.rootTree.ok?PHOTO_TTL:PHOTO_FAIL_TTL))return this.rootTree;
    if(this.rootTreePending)return this.rootTreePending;
    this.rootTreePending=(async()=>{
      const raw:any[]=[];let pageToken='';
      try{
        const q=`(mimeType = '${FOLDER_MIME}' or mimeType = '${SHORTCUT_MIME}') and trashed = false`;
        const fields='nextPageToken,files(id,name,mimeType,parents,shortcutDetails)';
        do{
          const params=`q=${encodeURIComponent(q)}&fields=${encodeURIComponent(fields)}&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives${pageToken?`&pageToken=${encodeURIComponent(pageToken)}`:''}`;
          const r=await this.client.request(`https://www.googleapis.com/drive/v3/files?${params}`);
          raw.push(...(r?.files??[]));
          pageToken=typeof r?.nextPageToken==='string'?r.nextPageToken:'';
        }while(pageToken);
      }catch(e){
        console.warn('photos-root-tree-failed',e instanceof Error?e.message:'error');
        return this.rootTree={at:this.now(),ok:false,entries:[]};
      }
      const byId=new Map<string,any>();const hasChildren=new Set<string>();
      for(const f of raw){
        if(typeof f?.id!=='string'||!/^[\w-]+$/.test(f.id))continue;
        byId.set(f.id,f);
        if(f.mimeType===FOLDER_MIME)for(const p of f.parents??[])if(typeof p==='string')hasChildren.add(p);
      }
      const ancestry=new Map<string,{under:boolean;top?:string}|null>();
      const resolveRoot=(id:string):{under:boolean;top?:string}=>{
        const memo=ancestry.get(id);if(memo!==undefined)return memo??{under:false};
        ancestry.set(id,null);
        const node=byId.get(id);
        for(const p of node?.parents??[]){
          if(p===rootId){const res={under:true,top:typeof node.name==='string'?node.name:undefined};ancestry.set(id,res);return res;}
          if(byId.has(p)){const up=resolveRoot(p);if(up.under){ancestry.set(id,up);return up;}}
        }
        const res={under:false};ancestry.set(id,res);return res;
      };
      const entries:RootEntry[]=[];
      for(const f of raw){
        if(typeof f?.id!=='string'||!/^[\w-]+$/.test(f.id)||typeof f?.name!=='string')continue;
        const anc=resolveRoot(f.id);if(!anc.under)continue;
        const isShortcut=f.mimeType===SHORTCUT_MIME;
        const targetId=isShortcut?f.shortcutDetails?.targetId:f.id;
        if(isShortcut&&(f.shortcutDetails?.targetMimeType!==FOLDER_MIME||typeof targetId!=='string'||!/^[\w-]+$/.test(targetId)))continue;
        entries.push({id:targetId,name:f.name,topProject:anc.top,hasChildFolders:hasChildren.has(f.id),isShortcut});
      }
      return this.rootTree={at:this.now(),ok:true,entries};
    })();
    try{return await this.rootTreePending;}finally{this.rootTreePending=undefined;}
  }
  private async findFolderByCode(code:string,project?:string):Promise<string|undefined>{
    if(this.opts.photosRootId){
      if(!cleanCode(code)||code.length>60)return;
      const tree=await this.loadRootTree(this.opts.photosRootId);
      if(!tree.ok)return;
      const projKey=project?cleanCode(project).replace(/[\s_-]+/g,''):'';
      let best:{id:string;tier:number;projMatch:boolean;hasChildren:boolean;isShortcut:boolean}|undefined;
      for(const e of tree.entries){
        const tier=matchTier(e.name,code,e.hasChildFolders);if(!tier)continue;
        const projMatch=!!(projKey&&e.topProject&&cleanCode(e.topProject).replace(/[\s_-]+/g,'')===projKey);
        if(!best||tier<best.tier||(tier===best.tier&&(
          (projMatch&&!best.projMatch)||
          (projMatch===best.projMatch&&!e.hasChildFolders&&best.hasChildren)||
          (projMatch===best.projMatch&&e.hasChildFolders===best.hasChildren&&!e.isShortcut&&best.isShortcut)
        ))){best={id:e.id,tier,projMatch,hasChildren:e.hasChildFolders,isShortcut:e.isShortcut};}
      }
      return best?.id;
    }
    if(!/^[\w-]{1,40}$/.test(code))return;
    const hit=this.codeFolders.get(code);if(hit&&this.now()-hit.at<PHOTO_FAIL_TTL)return hit.id;
    let id:string|undefined;
    try{
      const q=`name = '${code}' and mimeType = '${FOLDER_MIME}' and trashed = false`;
      const r=await this.client.request(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name)')}&pageSize=5&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives`);
      id=(r?.files??[]).find((f:any)=>f?.name===code&&/^[\w-]+$/.test(f?.id))?.id;
    }catch(e){console.warn('photos-folder-search-failed',e instanceof Error?e.message:'error');}
    this.codeFolders.set(code,{at:this.now(),id});return id;
  }
  private async folderImages(folder:string):Promise<string[]>{
    const hit=this.photos.get(folder);if(hit&&this.now()-hit.at<(hit.ids.length?PHOTO_TTL:PHOTO_FAIL_TTL))return hit.ids;
    let ids:string[]=[];
    try{
      const q=`'${folder}' in parents and mimeType contains 'image/' and trashed=false`;
      const r=await this.client.request(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name,mimeType)')}&orderBy=name&pageSize=${MAX_PHOTOS}&supportsAllDrives=true&includeItemsFromAllDrives=true`);
      ids=(r?.files??[]).filter((f:any)=>/^image\//.test(f?.mimeType)&&/^[\w-]+$/.test(f?.id)).slice(0,MAX_PHOTOS).map((f:any)=>f.id);
    }catch(e){console.warn('photos-folder-unavailable',e instanceof Error?e.message:'error');}
    this.photos.set(folder,{at:this.now(),ids});return ids;
  }
  private async folderMedia(folder:string):Promise<UnitMedia[]>{
    const hit=this.mediaCache.get(folder);if(hit&&this.now()-hit.at<(hit.items.length?PHOTO_TTL:PHOTO_FAIL_TTL))return hit.items;
    let items:UnitMedia[]=[];
    try{
      const q=`'${folder}' in parents and (mimeType contains 'image/' or mimeType contains 'video/') and trashed=false`;
      const r=await this.client.request(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name,mimeType,size)')}&orderBy=name&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true`);
      const photos:UnitMedia[]=[];const videos:UnitMedia[]=[];
      for(const f of r?.files??[]){
        if(!/^[\w-]+$/.test(f?.id)||typeof f?.mimeType!=='string')continue;
        const size=f.size!==undefined&&f.size!==null&&f.size!==''&&Number.isFinite(Number(f.size))&&Number(f.size)>=0?Number(f.size):undefined;
        const name=typeof f.name==='string'&&f.name?f.name:undefined;
        if(/^image\//.test(f.mimeType))photos.push({id:f.id,kind:'photo',mimeType:f.mimeType,...(size!==undefined?{size}:{}),...(name?{name}:{})});
        else if(/^video\//.test(f.mimeType))videos.push({id:f.id,kind:'video',mimeType:f.mimeType,...(size!==undefined?{size}:{}),...(name?{name}:{})});
      }
      items=[...photos.slice(0,MAX_PHOTOS),...videos.slice(0,MAX_PHOTOS)];
    }catch(e){console.warn('media-folder-unavailable',e instanceof Error?e.message:'error');}
    this.mediaCache.set(folder,{at:this.now(),items});return items;
  }
  private registerUnitFolder(code:string,id:string){
    this.unitFolders.add(id);this.photos.delete(id);this.mediaCache.delete(id);this.codeFolders.delete(code);
    for(const tab of this.snap?.tabs??[])if([...tab.props.values()].some(p=>p.code===code)||tab.templates.includes(code)){tab.folders.set(code,id);break;}
  }
  private photoParents=new Map<string,string>();
  /** True when `id` is a live (not trashed) Drive folder. */
  private async reachableFolder(id:string){
    try{const meta=await this.client.request(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,mimeType,trashed&supportsAllDrives=true`);return meta?.mimeType===FOLDER_MIME&&meta?.trashed!==true;}catch{return false;}
  }
  /** Parent folder of the other units' PICS folders in this tab (cached per tab for the process); undefined if none. */
  private async siblingPhotoParent(tab:TabSnap,code:string):Promise<string|undefined>{
    const cached=this.photoParents.get(tab.title);if(cached)return cached;
    for(const id of [...tab.folders].filter(([c])=>c!==code).slice(0,3).map(([,f])=>f))try{
      const meta=await this.client.request(`https://www.googleapis.com/drive/v3/files/${id}?fields=parents&supportsAllDrives=true`);
      const parent=(meta?.parents??[])[0];if(/^[\w-]+$/.test(parent??'')){this.photoParents.set(tab.title,parent);return parent;}
    }catch{}
    return undefined;
  }
  /** The unit's photo folder: its PICS folder when reachable, else a folder named exactly `code` next to its siblings' folders. */
  private async ensureUnitFolder(code:string):Promise<{id:string;existing:boolean}>{
    const snap=await this.load();const known=snap.tabs.map(t=>t.folders.get(code)).find(Boolean);
    if(known&&await this.reachableFolder(known)){this.registerUnitFolder(code,known);return {id:known,existing:true};}
    const tab=snap.tabs.find(t=>t.templates.includes(code)||[...t.props.values()].some(p=>p.code===code));
    const parent=(tab&&await this.siblingPhotoParent(tab,code))||this.opts.driveParentId;
    if(!parent||!/^[\w-]+$/.test(parent))throw new Error('drive-parent-not-configured');
    const escaped=code.replace(/\\/g,'\\\\').replace(/'/g,"\\'");
    const q=`'${parent}' in parents and name = '${escaped}' and mimeType = '${FOLDER_MIME}' and trashed = false`;
    const search=`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent('files(id,name,mimeType,parents)')}&pageSize=20&supportsAllDrives=true&includeItemsFromAllDrives=true`;
    const found=await this.client.request(search);
    const match=(found?.files??[]).find((f:any)=>f?.name===code&&f?.mimeType===FOLDER_MIME&&f?.parents?.includes(parent)&&/^[\w-]+$/.test(f?.id));
    if(match){this.registerUnitFolder(code,match.id);return {id:match.id as string,existing:false};}
    const created=await this.client.request('https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id','POST',{name:code,mimeType:FOLDER_MIME,parents:[parent]});
    if(!/^[\w-]+$/.test(created?.id??''))throw new Error('invalid-drive-folder-response');
    this.registerUnitFolder(code,created.id);return {id:created.id as string,existing:false};
  }
  private async movePhoto(id:string,folder:string){
    if(!/^[\w-]+$/.test(id))throw new Error('invalid-photo-id');
    const parent=this.opts.driveParentId!;
    const meta=await this.client.request(`https://www.googleapis.com/drive/v3/files/${id}?fields=parents&supportsAllDrives=true`);
    const parents:string[]=meta?.parents??[];if(parents.includes(folder))return;if(!parents.includes(parent))throw new Error('photo-parent-mismatch');
    const moved=await this.client.request(`https://www.googleapis.com/drive/v3/files/${id}?addParents=${encodeURIComponent(folder)}&removeParents=${encodeURIComponent(parent)}&supportsAllDrives=true&fields=id,parents`,'PATCH');
    if(!moved?.parents?.includes(folder))throw new Error('photo-parent-mismatch');
  }
  private async setPicsLink(code:string,url:string,expected:string,operationId:string,authorize?:()=>Promise<void>){
    if(!this.writes)throw new UserError('كتابة Google Sheets مقفلة لحين اعتماد اختبار الحماية.');
    const snapshot=await this.load(true);const current=snapshot.tabs.flatMap(t=>[...t.props.values()]).find(p=>p.code===code);
    if(!current)throw new UserError('كود الوحدة غير موجود.');
    const changes:Change[]=[{code,expected,next:current}];const pre=this.resolve(snapshot,changes);const picsCol=pre.tab.cols.pics;
    if(picsCol===undefined)throw new UserError('عمود PICS LINK غير موجود.');
    const currentRow=pre.items[0]!.row!;const currentUrl=txt(pre.tab.rows[currentRow]?.[picsCol]);
    if(currentUrl&&currentUrl!==url)throw new UserError('رابط صور الوحدة اتغير؛ راجع الصف قبل تحديثه.');
    const protectedResult=await this.batch([{addProtectedRange:{protectedRange:{range:{sheetId:pre.tab.sheetId},description:`leader-operation:${operationId}`,warningOnly:false,editors:{users:[this.email],domainUsersCanEdit:false}}}}]);
    const protectionId=protectedResult.replies?.[0]?.addProtectedRange?.protectedRange?.protectedRangeId;
    if(!Number.isInteger(protectionId))throw new Error('protection-not-established');
    let locked=false;
    try{
      await this.store.db.query('INSERT INTO settings(key,value) VALUES(?,?)',[`lock:${operationId}`,JSON.stringify({spreadsheetId:this.opts.spreadsheetId,protectionId})]);locked=true;
      const fresh=this.resolve(await this.load(true),changes);const row=fresh.items[0]!.row;
      if(row===null)throw new UserError('كود الوحدة غير موجود.');
      const existingUrl=txt(fresh.tab.rows[row]?.[picsCol]);if(existingUrl&&existingUrl!==url)throw new UserError('رابط صور الوحدة اتغير؛ راجع الصف قبل تحديثه.');
      await authorize?.();await this.batch([this.cell(fresh.tab,row,picsCol,url)]);
      this.snap=undefined;const saved=await this.load(true);const found=saved.tabs.flatMap(t=>t.rows.map((r,i)=>({t,r,i}))).find(x=>x.i>0&&txt(x.r[x.t.cols.code!])===code);
      if(!found||txt(found.r[found.t.cols.pics??-1])!==url)throw new Error('google-pics-link-write-verification-failed');
      const id=folderId(url);if(!id)throw new Error('invalid-drive-folder-link');this.registerUnitFolder(code,id);
    }finally{
      this.snap=undefined;
      try{await this.batch([{deleteProtectedRange:{protectedRangeId:protectionId}}]);}
      finally{if(locked)await this.store.db.query('DELETE FROM settings WHERE key=?',[`lock:${operationId}`]);}
    }
  }
  async attachPhotos(code:string,images:string[],expected:string,operationId:string,authorize?:()=>Promise<void>):Promise<{failures:PhotoFailure[]}>{
    const failures:PhotoFailure[]=[];let unit:{id:string;existing:boolean};
    try{unit=await this.ensureUnitFolder(code);}
    catch(error){return {failures:[{stage:'folder',reason:driveFailure(error),count:1}]};}
    const folder=unit.id;
    const moveReasons=new Map<string,number>();
    for(const id of [...new Set(images)])try{await this.movePhoto(id,folder);}catch(error){const reason=driveFailure(error);moveReasons.set(reason,(moveReasons.get(reason)??0)+1);}
    for(const [reason,count] of moveReasons)failures.push({stage:'move',reason,count});
    // An existing PICS folder already has its link in the sheet, so the cell is left alone.
    if(!unit.existing){try{await this.setPicsLink(code,`https://drive.google.com/drive/folders/${folder}`,expected,`${operationId}:pics`,authorize);}
    catch(error){failures.push({stage:'pics-link',reason:driveFailure(error),count:1});}}
    this.registerUnitFolder(code,folder);
    return {failures};
  }
  async list(){return (await this.load()).tabs.flatMap(t=>[...t.props.values()]);}
  private tabOf(s:Snap,project:string){const tabs=s.tabs.filter(t=>t.project===project);if(tabs.length!==1)throw new UserError('المشروع غير معتمد أو ملتبس.');return tabs[0]!;}
  async rowAt(position:number,project:string){return this.tabOf(await this.load(),project).props.get(position)??null;}
  async allocate(project:string){
    const t=this.tabOf(await this.load(true),project);
    for(const c of t.templates)if(!(await this.store.db.query('SELECT code FROM tombstones WHERE code=?',[c])).length)return c;
    throw new UserError('لا توجد أكواد جاهزة غير مستخدمة.');
  }

  private resolve(s:Snap,changes:Change[]){
    let tab:TabSnap|undefined;const items:{c:Change;row:number|null;old:Property|null}[]=[];
    for(const c of changes){
      const hits=s.tabs.flatMap(t=>t.rows.flatMap((r,i)=>i>0&&txt(r[t.cols.code!])===c.code?[{t,i}]:[]));
      if(hits.length>1)throw new UserError('موضع الوحدة تغير أو الكود مكرر.');
      let t:TabSnap,row:number|null=null,old:Property|null=null;
      if(hits.length===1){t=hits[0]!.t;row=hits[0]!.i;old=t.props.get(row)??null;}
      else if(c.next&&c.expected===fingerprint(null))t=this.tabOf(s,c.next.project);
      else throw new UserError('الكود غير موجود.');
      if(c.next&&c.next.project!==t.project)throw new UserError('نقل الوحدة بين المشروعات يحتاج إجراء إداري منفصل.');
      if(tab&&tab!==t)throw new UserError('التعديل الجماعي يحتاج تبويب مشروع واحد.');tab=t;
      if(fingerprint(old)!==c.expected)throw new UserError(changes.length>1?'بيانات إحدى الوحدات تغيرت؛ اطلب معاينة جديدة.':'بيانات الوحدة تغيرت؛ اطلب معاينة جديدة.');
      items.push({c,row,old});
    }
    return {tab:tab!,items};
  }
  // marked: bot-edited cell (purple background, optional note); unmarked: plain value write.
  private cell(t:TabSnap,row:number,col:number,v:unknown,marked?:{note?:string;bg?:typeof AI_BG}){
    const userEnteredValue=v===undefined||v===null||v===''?undefined:typeof v==='number'?{numberValue:v}:{stringValue:String(v)};
    if(marked)return aiCellUpdate(t.sheetId,row,col,userEnteredValue?{userEnteredValue}:undefined,marked.note,false,marked.bg);
    return {updateCells:{range:{sheetId:t.sheetId,startRowIndex:row,endRowIndex:row+1,startColumnIndex:col,endColumnIndex:col+1},rows:[{values:[userEnteredValue?{userEnteredValue}:{}]}],fields:'userEnteredValue'}};
  }
  private build(t:TabSnap,items:ReturnType<RealSheetInventory['resolve']>['items'],edit:AiEdit){
    const cells:unknown[]=[];let append=t.rows.length;let maxRow=0;
    for(const {c,row,old} of items){
      const next=c.next!;
      if(next.transaction!=='sale'&&old?.transaction!==next.transaction)throw new UserError('إضافة سجل أو تغيير العملية للإيجار غير مدعوم من البوت.');
      if(next.status!==old?.status&&!(next.status in STATUS_OUT))throw new UserError('القيمة لا تطابق قاموس الشيت.');
      const at=row??append++;const before=cells.length;const created=!old;
      for(const f of WRITE){
        if(f==='code'&&row!==null)continue;
        const nv=next[f];
        if(old?same(old[f],nv):(nv===undefined||nv===''))continue;
        if(t.cols[f]===undefined)throw new UserError(`عمود "${f}" غير موجود في تبويب ${t.project}.`);
        cells.push(this.cell(t,at,t.cols[f]!,f==='status'?STATUS_OUT[nv as string]:nv,{note:created?undefined:aiCellNote(edit,aiOld(old,f)),bg:created?AI_NEW_BG:AI_BG}));
      }
      if(cells.length>before&&created&&t.cols.date!==undefined){
        // «التاريخ» of a bot-added unit = today (Cairo), as a real date serial like the rest of the column.
        const col=t.cols.date;
        cells.push(this.cell(t,at,col,cairoDateSerial(edit.at),{bg:AI_NEW_BG}));
        cells.push({repeatCell:{range:{sheetId:t.sheetId,startRowIndex:at,endRowIndex:at+1,startColumnIndex:col,endColumnIndex:col+1},cell:{userEnteredFormat:{numberFormat:{type:'DATE',pattern:'d/m/yyyy'}}},fields:'userEnteredFormat.numberFormat'}});
      }
      if(cells.length>before){
        if(created)cells.splice(before,0,aiRowFill(t.sheetId,at,t.aiIdx));
        cells.push(this.cell(t,at,t.aiIdx,AI_MARK,{note:aiCellNote(edit),bg:created?AI_NEW_BG:AI_BG}));
        cells.push(aiCellUpdate(t.sheetId,at,t.cols.code!,undefined,aiRowNote(edit,created),true,created?AI_NEW_BG:AI_BG));
        maxRow=Math.max(maxRow,at);
      }
    }
    if(!cells.length)return [];
    const pre:unknown[]=[];
    if(!t.hasAi){cells.unshift(this.cell(t,0,t.aiIdx,'AI'));if(t.aiIdx+1>t.gridCols)pre.push({appendDimension:{sheetId:t.sheetId,dimension:'COLUMNS',length:t.aiIdx+1-t.gridCols}});}
    if(maxRow+1>t.gridRows)pre.push({appendDimension:{sheetId:t.sheetId,dimension:'ROWS',length:maxRow+1-t.gridRows}});
    return [...pre,...cells];
  }

  private async write(changes:Change[],op:string,authorize?:()=>Promise<void>,edit:AiEdit={actor:'غير محدد',at:this.now()}){
    if(!this.writes)throw new UserError('الكتابة على Google Sheets مقفلة لحين اعتماد اختبار الحماية.');
    const pre=this.resolve(await this.load(true),changes);
    const protectedResult=await this.batch([{addProtectedRange:{protectedRange:{range:{sheetId:pre.tab.sheetId},description:`leader-operation:${op}`,warningOnly:false,editors:{users:[this.email],domainUsersCanEdit:false}}}}]);
    const protectionId=protectedResult.replies?.[0]?.addProtectedRange?.protectedRange?.protectedRangeId;if(!Number.isInteger(protectionId))throw new Error('protection-not-established');
    await this.store.db.query('INSERT INTO settings(key,value) VALUES(?,?)',[`lock:${op}`,JSON.stringify({spreadsheetId:this.opts.spreadsheetId,protectionId})]);
    try{
      const {tab,items}=this.resolve(await this.load(true),changes);
      if(changes.length===1&&!changes[0]!.next){
        const {c,row}=items[0]!;if(row===null)throw new UserError('الكود غير موجود.');
        await authorize?.();
        await this.store.db.query('INSERT INTO tombstones(code,operation_id) VALUES(?,?) ON CONFLICT(code) DO NOTHING',[c.code,op]);
        await this.batch([{deleteDimension:{range:{sheetId:tab.sheetId,dimension:'ROWS',startIndex:row,endIndex:row+1}}}]);
      }else{
        if(items.some(i=>!i.c.next))throw new UserError('مجموعة الصفوف غير صحيحة.');
        const requests=this.build(tab,items,edit);await authorize?.();
        if(requests.length)await this.batch(requests);
      }
      this.snap=undefined;const saved=await this.load(true);const all=saved.tabs.flatMap(t=>[...t.props.values()]);
      for(const {c} of items){
        const p=all.find(x=>x.code===c.code);
        if(!c.next){if(p)throw new Error('google-write-verification-failed');continue;}
        if(!p||WRITE.some(f=>!same(p[f],c.next![f])))throw new Error('google-write-verification-failed');
      }
    }finally{
      this.snap=undefined;
      try{await this.batch([{deleteProtectedRange:{protectedRangeId:protectionId}}]);}
      finally{await this.store.db.query('DELETE FROM settings WHERE key=?',[`lock:${op}`]);}
    }
  }
  async mutate(code:string,expected:string,next:Property|null,op:string,authorize?:()=>Promise<void>,edit?:AiEdit){await this.write([{code,expected,next}],op,authorize,edit);}
  async mutateMany(changes:{code:string;expected:string;next:Property}[],op:string,authorize?:()=>Promise<void>,edit?:AiEdit){
    if(!changes.length||changes.length>20||new Set(changes.map(c=>c.code)).size!==changes.length)throw new UserError('مجموعة الصفوف غير صحيحة.');
    await this.write(changes,op,authorize,edit);
  }
}

const realMapSchema=z.object({spreadsheetId:z.string().regex(/^[\w-]+$/),layout:z.literal('real').optional(),photosRootId:z.string().regex(/^[\w-]+$/).optional(),cacheMs:z.number().int().min(0).max(30000).optional(),tabs:z.array(z.object({columns:z.record(z.string(),z.unknown())}).passthrough()).optional()}).passthrough();
/** Real layout when the map says layout:"real" or declares tabs without a rentPeriod column (the company sheet has none). */
export async function createGoogleInventory(client:GoogleClient,path:string,store:Store,email:string,writes:boolean,driveParentId?:string):Promise<Inventory>{
  const raw=JSON.parse(await readFile(path,'utf8'));const m=realMapSchema.parse(raw);
  const real=m.layout==='real'||!m.tabs||m.tabs.some(t=>!('rentPeriod' in t.columns));
  if(!real)return SheetsInventory.create(client,path,store,email,writes);
  return new RealSheetInventory(client,{spreadsheetId:m.spreadsheetId,driveParentId,photosRootId:m.photosRootId,cacheMs:m.cacheMs},store,email,writes);
}
