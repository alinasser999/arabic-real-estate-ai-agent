import {describe,it,expect} from 'vitest';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {RealSheetInventory,createGoogleInventory,folderId,type SheetsClient} from '../src/google-real.js';
import {DriveMedia,type GoogleClient} from '../src/google.js';
import {project} from '../src/security.js';

const FID='1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
const HEAD=['code','code abk','التاريخ','الحالة','PICS LINK رابط الصور','اخر ابديت','الخدمة','المرحله','العنوان','نوع العقار','المساحة','مساحة الجاردن','عدد الغرف','عدد الحمامات','الاطلالة','تشطيب','الاجمالي'];
const row=(code:string,pics:string)=>[code,'',  '','AVAILABLE',pics,'','','','عنوان','شقة',100,'','','','','',1000000];
const files=(n:number)=>Array.from({length:n},(_,i)=>({id:`img${i}_x`,name:`${i}.jpg`,mimeType:'image/jpeg'}));

function fake(listing:(url:URL)=>any,sheetRows:unknown[][]){
  const calls:string[]=[];
  const client:SheetsClient={request:async(url:string)=>{
    const u=new URL(url);calls.push(u.pathname);
    if(u.hostname==='sheets.googleapis.com'){
      if(u.pathname.endsWith('/values:batchGet'))return {valueRanges:[{values:sheetRows}]};
      return {sheets:[{properties:{sheetId:1,title:'Madinaty',gridProperties:{rowCount:50,columnCount:30}}}]};
    }
    if(u.pathname==='/drive/v3/files')return listing(u);
    const id=u.pathname.split('/').pop()!;
    if(id==='img0_x')return {parents:[FID],mimeType:'image/jpeg',size:'10',trashed:false};
    if(id==='stray')return {parents:['other'],mimeType:'image/jpeg',size:'10',trashed:false};
    throw new Error('google-api-404');
  }};
  const inv=new RealSheetInventory(client,{spreadsheetId:'sheet1',cacheMs:0},{} as any,'x@y.z',false);
  return {inv,calls,client};
}
const rows=()=>[HEAD,row('M-01',`https://drive.google.com/drive/folders/${FID}?usp=drive_link`),row('M-02','')];
const broker={id:'e',name:'b',role:'broker' as const,active:true,permissions:[]};

describe('folderId',()=>{
  it('extracts from all supported forms',()=>{
    expect(folderId(`https://drive.google.com/drive/folders/${FID}?usp=drive_link`)).toBe(FID);
    expect(folderId(`https://drive.google.com/open?id=${FID}`)).toBe(FID);
    expect(folderId(FID)).toBe(FID);
    expect(folderId('')).toBeUndefined();expect(folderId('not a link')).toBeUndefined();
  });
});
describe('unit photos',()=>{
  it('maps images only, caps at 50, queries the folder, caches',async()=>{
    const {inv,calls}=fake(u=>{expect(u.searchParams.get('q')).toBe(`'${FID}' in parents and mimeType contains 'image/' and trashed=false`);expect(u.searchParams.get('pageSize')).toBe('50');return {files:[...files(52),{id:'doc1',name:'a.pdf',mimeType:'application/pdf'}]};},rows());
    const a=await inv.imagesFor('M-01');expect(a).toHaveLength(50);expect(a).not.toContain('doc1');
    const n=calls.filter(c=>c==='/drive/v3/files').length;await inv.imagesFor('M-01');
    expect(calls.filter(c=>c==='/drive/v3/files').length).toBe(n);
    expect(await inv.imagesFor('M-02')).toEqual([]);
  });
  it('unshared folder yields no photos without throwing',async()=>{
    const {inv}=fake(()=>{throw new Error('google-api-404');},rows());
    expect(await inv.imagesFor('M-01')).toEqual([]);
  });
  it('an unreadable folder is not re-queried within the failure cache window',async()=>{
    const {inv,calls}=fake(()=>{throw new Error('google-api-404');},rows());
    await inv.imagesFor('M-01');await inv.imagesFor('M-01');
    // One folder read + one by-code fallback search; both are cached for the second call.
    expect(calls.filter(c=>c==='/drive/v3/files')).toHaveLength(2);
  });
  it('folder url and ids never appear in broker-visible output',async()=>{
    const {inv}=fake(()=>({files:files(2)}),rows());
    const p=(await inv.list()).find(x=>x.code==='M-01')!;
    const out=JSON.stringify(project(p,broker));
    expect(out).not.toContain(FID);expect(out).not.toContain('drive.google');expect(p.images).toEqual([]);
  });
  it('DriveMedia reads unit-folder files only',async()=>{
    const {inv,client}=fake(()=>({files:files(1)}),rows());await inv.list();
    const m=new DriveMedia(client as unknown as GoogleClient,'pending-photos-folder',undefined,id=>inv.isUnitFolder(id));
    await expect(m.get('img0_x')).resolves.toMatchObject({mime:'image/jpeg'});
    await expect(m.get('stray')).rejects.toThrow();
    await expect(m.get('unknown_id')).rejects.toThrow();
  });
});

describe('photosRootId fallback matching',()=>{
  const ROOT='picDataRoot123';
  const MAD='madinatyFolder1';
  const TEST_DIR='testBotFolder99';
  const FOLDER_MIME='application/vnd.google-apps.folder';
  const SHORTCUT_MIME='application/vnd.google-apps.shortcut';

  function rootFake(pages:any[][],folderContents:Record<string,any[]>,sheetRows:unknown[][],now=()=>1_000_000){
    const calls:{q:string;pageToken:string|null}[]=[];
    const client:SheetsClient={request:async(url:string)=>{
      const u=new URL(url);
      if(u.hostname==='sheets.googleapis.com'){
        if(u.pathname.endsWith('/values:batchGet'))return {valueRanges:[{values:sheetRows}]};
        return {sheets:[{properties:{sheetId:1,title:'Madinaty ',gridProperties:{rowCount:50,columnCount:30}}}]};
      }
      if(u.pathname==='/drive/v3/files'){
        const q=u.searchParams.get('q')??'';
        const pt=u.searchParams.get('pageToken');
        calls.push({q,pageToken:pt});
        if(q.includes('mimeType =')){
          const idx=pt?Number(pt.replace('p','')):0;
          const next=idx+1<pages.length?`p${idx+1}`:undefined;
          return {files:pages[idx]??[],...(next?{nextPageToken:next}:{})};
        }
        const m=/^'([^']+)' in parents/.exec(q);
        if(m){
          const list=folderContents[m[1]!];
          if(!list)throw new Error('google-api-404');
          return {files:list};
        }
      }
      throw new Error('google-api-404');
    }};
    const inv=new RealSheetInventory(client,{spreadsheetId:'sheet1',photosRootId:ROOT,cacheMs:0,now},{} as any,'x@y.z',false);
    return {inv,calls,client};
  }

  it('ignores folders outside photosRootId (like test bot folder) and resolves nested/paginated/normalized/shortcut/multi-unit folders inside it',async()=>{
    const sheetRows=[
      HEAD,
      row('M-01','https://drive.google.com/drive/folders/staleFolderM01'),
      row('M-02',''),
      row('M-03',''),
      row('M-04',''),
      row('M-05',''),
      row('M-06',''),
      row('M-07',''),
      row('M-30',''),
      row('M-951',''),
    ];
    const pages=[
      [
        {id:TEST_DIR,name:'صور تجربة البوت',mimeType:FOLDER_MIME,parents:['otherRoot']},
        {id:'strayM01',name:'M-01',mimeType:FOLDER_MIME,parents:[TEST_DIR]},
        {id:'strayM02',name:'M-02',mimeType:FOLDER_MIME,parents:[TEST_DIR]},
        {id:MAD,name:'Madinaty ',mimeType:FOLDER_MIME,parents:[ROOT]},
        {id:'range01',name:'M-01..M-100',mimeType:FOLDER_MIME,parents:[MAD]},
        {id:'range02',name:'M-01 - M-10',mimeType:FOLDER_MIME,parents:[MAD]},
      ],
      [
        {id:'fM03',name:'M-3',mimeType:FOLDER_MIME,parents:['range01']},
        {id:'fM04',name:'m 04 ',mimeType:FOLDER_MIME,parents:[MAD]},
        {id:'fM05',name:'M-٠٥',mimeType:FOLDER_MIME,parents:[MAD]},
        {id:'fM06',name:'M-06 (garden)',mimeType:FOLDER_MIME,parents:[MAD]},
        {id:'scM07',name:'M-07',mimeType:SHORTCUT_MIME,parents:[MAD],shortcutDetails:{targetId:'targetM07',targetMimeType:FOLDER_MIME}},
        {id:'fMulti',name:'M-950 - 951&952',mimeType:FOLDER_MIME,parents:[MAD]},
      ],
    ];
    const folderContents:Record<string,any[]>={
      strayM01:[{id:'bad1',name:'1.jpg',mimeType:'image/jpeg'}],
      strayM02:[{id:'bad2',name:'2.jpg',mimeType:'image/jpeg'}],
      fM03:[{id:'imgM03',name:'a.jpg',mimeType:'image/jpeg'}],
      fM04:[{id:'imgM04',name:'a.jpg',mimeType:'image/jpeg'}],
      fM05:[{id:'imgM05',name:'a.jpg',mimeType:'image/jpeg'}],
      fM06:[{id:'imgM06',name:'a.jpg',mimeType:'image/jpeg'}],
      targetM07:[{id:'imgM07',name:'a.jpg',mimeType:'image/jpeg'}],
      fMulti:[{id:'imgM951',name:'a.jpg',mimeType:'image/jpeg'}],
    };
    const {inv,calls}=rootFake(pages,folderContents,sheetRows);

    // M-01 and M-02 must NOT match stray test folders outside photosRootId, nor range folders.
    expect(await inv.imagesFor('M-01')).toEqual([]);
    expect(await inv.imagesFor('M-02')).toEqual([]);
    expect(inv.isUnitFolder('strayM01')).toBe(false);

    // M-03..M-07, M-951 resolve through nested range folder, zero-stripped, space/case, Arabic digits, suffix, shortcut, and multi-unit folder.
    expect(await inv.imagesFor('M-03')).toEqual(['imgM03']);
    expect(await inv.imagesFor('M-04')).toEqual(['imgM04']);
    expect(await inv.imagesFor('M-05')).toEqual(['imgM05']);
    expect(await inv.imagesFor('M-06')).toEqual(['imgM06']);
    expect(await inv.imagesFor('M-07')).toEqual(['imgM07']);
    expect(await inv.imagesFor('M-951')).toEqual(['imgM951']);
    // M-30 must NOT match M-3.
    expect(await inv.imagesFor('M-30')).toEqual([]);

    // The paginated root tree query (2 pages) was executed only once and cached across all 9 units.
    const treeQueries=calls.filter(c=>c.q.includes('mimeType ='));
    expect(treeQueries).toHaveLength(2);
  });

  it('wires photosRootId from sheet-map.json through createGoogleInventory',async()=>{
    const dir=await mkdtemp(join(tmpdir(),'leader-rootid-'));
    try{
      const mapPath=join(dir,'sheet-map.json');
      await writeFile(mapPath,JSON.stringify({spreadsheetId:'sheet1',layout:'real',photosRootId:ROOT}));
      const {client}=rootFake([[{id:MAD,name:'Madinaty ',mimeType:FOLDER_MIME,parents:[ROOT]},{id:'fM03',name:'M-3',mimeType:FOLDER_MIME,parents:[MAD]}]],{fM03:[{id:'imgM03',name:'a.jpg',mimeType:'image/jpeg'}]},[HEAD,row('M-03','')]);
      const inv=await createGoogleInventory(client as unknown as GoogleClient,mapPath,{} as any,'x@y.z',false);
      expect(await inv.imagesFor!('M-03')).toEqual(['imgM03']);
    }finally{await rm(dir,{recursive:true,force:true});}
  });
});
