import {describe,it,expect} from 'vitest';
import {Tools} from '../src/tools.js';
import {RealSheetInventory,type SheetsClient} from '../src/google-real.js';
import {DriveMedia,type GoogleClient} from '../src/google.js';
import {createDemo} from '../src/testing.js';
import {fingerprint} from '../src/security.js';
import {retention} from '../src/maintenance.js';
import type {Outbound} from '../src/types.js';

const PARENT='sharedDriveFolder123';
const FOLDER='unitFolder123';
const IMAGE='photoFile123',IMAGE2='photoFile456';
const SIB='siblingUnitFolder',SIB_PARENT='projectPicsFolder';
const headers=()=>{const v=Array(29).fill('');v[0]='code';v[4]='pics link';v[28]='tail';return v;};

function fakeGoogle(options:{failCreate?:boolean;failMove?:boolean;existingFolder?:boolean;sibling?:boolean}={},store:any={db:{query:async()=>[]},now:()=>Date.now()}){
  const rows:unknown[][]=[headers(),['M-21']];
  if(options.sibling){const sib=headers();sib[0]='M-20';sib[3]='AVAILABLE';sib[4]=`https://drive.google.com/drive/folders/${SIB}`;sib[10]=150;sib[16]=5000000;rows.push(sib);}
  const calls:{url:string;method:string;body?:any}[]=[];
  const parents=new Map<string,string[]>([[IMAGE,[PARENT]],[IMAGE2,[PARENT]],[SIB,[SIB_PARENT]]]);
  let folderCreated=options.existingFolder?1:0;
  const request=async(url:string,method='GET',body?:any)=>{
    calls.push({url,method,body});const u=new URL(url);
    if(u.hostname==='sheets.googleapis.com'){
      if(u.pathname.endsWith('/values:batchGet'))return {valueRanges:[{values:rows.map(r=>[...r])}]};
      if(u.pathname.endsWith(':batchUpdate')){
        if(body?.requests?.[0]?.addProtectedRange)return {replies:[{addProtectedRange:{protectedRange:{protectedRangeId:72}}}]};
        for(const item of body?.requests??[]){const cell=item.updateCells;if(cell){const r=cell.range.startRowIndex,c=cell.range.startColumnIndex;const value=cell.rows[0].values[0].userEnteredValue;while(rows.length<=r)rows.push([]);if(cell.fields.includes('userEnteredValue'))rows[r]![c]=value?.stringValue??value?.numberValue??'';}}
        return {};
      }
      if(u.searchParams.has('fields'))return {sheets:[{properties:{sheetId:1,title:'Madinaty',gridProperties:{rowCount:50,columnCount:29}}}]};
    }
    if(u.hostname==='www.googleapis.com'&&u.pathname==='/drive/v3/files'&&method==='GET'){
      if((u.searchParams.get('q')??'').includes('mimeType contains'))return {files:parents.get(IMAGE)?.includes(FOLDER)?[{id:IMAGE,name:'photo.jpg',mimeType:'image/jpeg'}]:[]};
      return {files:folderCreated?[{id:FOLDER,name:'M-21',mimeType:'application/vnd.google-apps.folder',parents:[PARENT]}]:[]};
    }
    if(u.hostname==='www.googleapis.com'&&u.pathname==='/drive/v3/files'&&method==='POST'){
      if(options.failCreate)throw new Error('google-api-403');folderCreated++;return {id:FOLDER};
    }
    if(u.hostname==='www.googleapis.com'&&u.pathname.startsWith('/drive/v3/files/')){
      const id=u.pathname.split('/').pop()!;
      if(method==='PATCH'){
        if(options.failMove)throw new Error('google-api-403');parents.set(id,[FOLDER]);return {id,parents:[FOLDER]};
      }
      if(u.searchParams.has('alt'))return Buffer.from('photo');
      return {parents:parents.get(id)??[FOLDER],mimeType:id===FOLDER?'application/vnd.google-apps.folder':'image/jpeg',size:'5',trashed:false,appProperties:{leaderManaged:'true'}};
    }
    throw new Error(`unexpected-fake-request:${method}:${url}`);
  };
  const client={request};
  const inventory=new RealSheetInventory(client as SheetsClient,{spreadsheetId:'sheet123',cacheMs:0,driveParentId:PARENT},store,'service@example.test',true);
  const media=new DriveMedia(client as unknown as GoogleClient,PARENT,undefined,id=>inventory.isUnitFolder(id));
  return {client,calls,rows,inventory,media};
}

async function setup(options:{failCreate?:boolean;failMove?:boolean;existingFolder?:boolean}={}){
  const demo=await createDemo();const fake=fakeGoogle(options,demo.store);
  const messages:Outbound[]=[];
  const tools=new Tools(demo.store,fake.inventory,fake.media,async()=>Buffer.from(''));
  const employee=await demo.store.employee({channel:'mock',userId:'100'});
  const ctx={channel:'mock' as const,userId:'100',chatId:'100',employee,inputText:'إضافة وحدة',emit:async(m:Outbound)=>{messages.push(m);}};
  await demo.db.query("INSERT INTO captures(employee_id,stage,name,phone,images,expires_at) VALUES(?,?,?,?,?,?)",[employee.id,'ready','مالك سري','01000000000',JSON.stringify([IMAGE]),Date.now()+86400000]);
  const draft=await tools.call(ctx,'create_property',{project:'Madinaty',transaction:'sale',type:'apartment',address:'عنوان تجريبي',area:150,price:5000000,status:'available',paymentTerms:'نقدي'}) as {pendingId:string};
  return {demo,fake,messages,tools,ctx,draft,close:()=>demo.close()};
}

describe('Google unit photos on confirmed creation',()=>{
  it('creates the unit folder, moves captured photos, writes PICS LINK, and exposes the photo immediately',async()=>{
    const s=await setup();try{
      await s.tools.confirm(s.ctx,s.draft.pendingId);
      const create=s.fake.calls.find(c=>c.method==='POST'&&c.url.includes('/drive/v3/files')&&c.body?.mimeType==='application/vnd.google-apps.folder'&&c.body?.name==='M-21'&&c.body?.parents?.[0]===PARENT);
      expect(create).toBeTruthy();expect(new URL(create!.url).searchParams.get('supportsAllDrives')).toBe('true');
      const move=s.fake.calls.find(c=>c.method==='PATCH'&&c.url.includes(`/files/${IMAGE}`));expect(move).toBeTruthy();
      const moveUrl=new URL(move!.url);expect(moveUrl.searchParams.get('addParents')).toBe(FOLDER);expect(moveUrl.searchParams.get('removeParents')).toBe(PARENT);expect(moveUrl.searchParams.get('supportsAllDrives')).toBe('true');
      expect(s.fake.rows[1]![4]).toBe(`https://drive.google.com/drive/folders/${FOLDER}`);
      expect(await s.fake.inventory.imagesFor('M-21')).toEqual([IMAGE]);
      await expect(s.fake.media.get(IMAGE)).resolves.toMatchObject({mime:'image/jpeg'});
      expect(await s.demo.store.db.query("SELECT id FROM audit WHERE kind='create' AND outcome='committed'")).toHaveLength(1);
    }finally{await s.close();}
  });

  it('keeps the unit committed and reports/audits a Drive failure',async()=>{
    const s=await setup({failMove:true});try{
      const result=await s.tools.confirm(s.ctx,s.draft.pendingId) as {success:boolean;photoWarning?:string};
      expect(result.success).toBe(true);expect((await s.fake.inventory.list()).some(p=>p.code==='M-21')).toBe(true);
      expect(result.photoWarning).toContain('الوحدة اتضافت بس الصور ما اترفعتش');
      expect(s.messages.some(m=>m.text.includes('الوحدة اتضافت بس الصور ما اترفعتش'))).toBe(true);
      expect(JSON.stringify(s.messages)).not.toContain('مالك سري');expect(JSON.stringify(s.messages)).not.toContain('01000000000');
      expect(await s.demo.store.db.query("SELECT id FROM audit WHERE kind='create' AND outcome='committed'")).toHaveLength(1);
      expect(await s.demo.store.db.query("SELECT id FROM audit WHERE kind='create-photos' AND outcome='failed'")).toHaveLength(1);
    }finally{await s.close();}
  });

  it('keeps the unit and reports a folder creation failure',async()=>{
    const s=await setup({failCreate:true});try{
      const result=await s.tools.confirm(s.ctx,s.draft.pendingId) as {photoWarning?:string};
      expect((await s.fake.inventory.list()).some(p=>p.code==='M-21')).toBe(true);
      expect(result.photoWarning).toContain('إنشاء مجلد الصور');
      expect(s.messages.some(m=>m.text.includes('الوحدة اتضافت بس الصور ما اترفعتش'))).toBe(true);
      expect(await s.demo.store.db.query("SELECT id FROM audit WHERE kind='create-photos' AND outcome='failed'")).toHaveLength(1);
    }finally{await s.close();}
  });

  it('reuses an existing same-name folder on retry instead of creating another',async()=>{
    const s=await setup();try{
      await s.tools.confirm(s.ctx,s.draft.pendingId);
      const p=(await s.fake.inventory.list()).find(p=>p.code==='M-21')!;
      await (s.fake.inventory as any).attachPhotos(p.code,[IMAGE],PARENT,fingerprint(p),'retry-photos');
      expect(s.fake.calls.filter(c=>c.method==='POST'&&c.body?.mimeType==='application/vnd.google-apps.folder')).toHaveLength(1);
      expect(s.fake.calls.filter(c=>c.method==='PATCH'&&c.url.includes(`/files/${IMAGE}`))).toHaveLength(1);
    }finally{await s.close();}
  });

  it('puts photos of a unit that already has a PICS folder into that folder without creating or rewriting the link',async()=>{
    const s=await setup();try{
      await s.tools.confirm(s.ctx,s.draft.pendingId);
      const p=(await s.fake.inventory.list()).find(p=>p.code==='M-21')!;
      const before=s.fake.calls.length;
      await (s.fake.inventory as any).attachPhotos(p.code,[IMAGE2],PARENT,fingerprint(p),'add-photos');
      const later=s.fake.calls.slice(before);
      expect(later.filter(c=>c.method==='POST')).toHaveLength(0);
      expect(later.filter(c=>c.url.includes(':batchUpdate'))).toHaveLength(0);
      const move=later.find(c=>c.method==='PATCH'&&c.url.includes(`/files/${IMAGE2}`));expect(move).toBeTruthy();
      expect(new URL(move!.url).searchParams.get('addParents')).toBe(FOLDER);
    }finally{await s.close();}
  });

  it('creates a new unit folder next to the sibling unit folders and writes its PICS link',async()=>{
    const s=await setup({sibling:true});try{
      await s.tools.confirm(s.ctx,s.draft.pendingId);
      const create=s.fake.calls.find(c=>c.method==='POST'&&c.body?.name==='M-21');
      expect(create?.body?.parents).toEqual([SIB_PARENT]);
      expect(s.fake.rows[1]![4]).toBe(`https://drive.google.com/drive/folders/${FOLDER}`);
      const move=s.fake.calls.find(c=>c.method==='PATCH'&&c.url.includes(`/files/${IMAGE}`));expect(new URL(move!.url).searchParams.get('addParents')).toBe(FOLDER);
    }finally{await s.close();}
  });

  it('falls back to the configured drive parent when no sibling folder exists',async()=>{
    const s=await setup();try{
      await s.tools.confirm(s.ctx,s.draft.pendingId);
      expect(s.fake.calls.find(c=>c.method==='POST'&&c.body?.name==='M-21')?.body?.parents).toEqual([PARENT]);
    }finally{await s.close();}
  });

  it('keeps attached Drive photos out of orphan cleanup',async()=>{
    const s=await setup();try{
      await s.tools.confirm(s.ctx,s.draft.pendingId);
      await s.demo.db.query('INSERT INTO media(id,mime,created_at) VALUES(?,?,?)',[IMAGE,'image/jpeg',s.demo.store.now()-2*86400000]);
      const removed:string[]=[];
      await retention({store:s.demo.store,tools:{inventory:s.fake.inventory,media:{remove:async(id:string)=>{removed.push(id);}}}} as any);
      expect(removed).not.toContain(IMAGE);
    }finally{await s.close();}
  });
});
