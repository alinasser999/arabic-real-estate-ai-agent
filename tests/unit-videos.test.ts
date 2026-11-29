import {describe,it,expect} from 'vitest';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connect,SCHEMA} from '../src/db.js';
import {Store} from '../src/store.js';
import {RealSheetInventory,type SheetsClient} from '../src/google-real.js';
import {DriveMedia,type GoogleClient} from '../src/google.js';
import {HybridMedia,LocalMedia,xlsx} from '../src/media.js';
import {TelegramAdapter} from '../src/telegram.js';
import {Tools} from '../src/tools.js';
import {Engine} from '../src/engine.js';
import {DemoModel} from '../src/model.js';

const FID='1AbCdEfGhIjKlMnOpQrStUvWxYz012345';
const HEAD=['code','code abk','التاريخ','الحالة','PICS LINK رابط الصور','اخر ابديت','الخدمة','المرحله','العنوان','نوع العقار','المساحة','مساحة الجاردن','عدد الغرف','عدد الحمامات','الاطلالة','تشطيب','الاجمالي','المطلوب','المتبقي','المدفوع','القسط الشهري','القسط السنوي','مدة التقسيط','تاريخ الحجز','الاوفر','وديعه الصيانه','اسم المالك','رقم المالك','المصدر','team','ملاحظات عامه'];
const unitRow=(code:string,pics:string)=>{
  const r=Array(HEAD.length).fill('');
  r[0]=code;r[3]='AVAILABLE';r[4]=pics;r[8]='عنوان سري';r[9]='شقة';r[10]=120;r[16]=3000000;
  r[26]='أحمد المالك السري';r[27]='01099887766';r[30]='ملاحظة داخلية سرية';
  return r;
};

async function setup(driveFiles:any[],options:{failDownload?:Set<string>}={}){
  const root=await mkdtemp(join(tmpdir(),'leader-vid-'));
  const db=await connect('sqlite::memory:');await db.exec(SCHEMA);
  const store=new Store(db);
  await store.addEmployee({id:'e0',name:'Director',role:'director',active:true,permissions:[]},'telegram','100');
  await store.addEmployee({id:'e1',name:'Broker',role:'broker',active:true,permissions:[]},'telegram','101');

  const client:SheetsClient={request:async(url:string)=>{
    const u=new URL(url);
    if(u.hostname==='sheets.googleapis.com'){
      if(u.pathname.endsWith('/values:batchGet'))return {valueRanges:[{values:[HEAD,unitRow('M-01',`https://drive.google.com/drive/folders/${FID}`)]}]};
      return {sheets:[{properties:{sheetId:1,title:'Madinaty',gridProperties:{rowCount:50,columnCount:35}}}]};
    }
    if(u.pathname==='/drive/v3/files'){
      const q=u.searchParams.get('q')??'';
      if(q.includes("mimeType contains 'image/'")&&!q.includes("mimeType contains 'video/'")){
        return {files:driveFiles.filter(f=>/^image\//.test(f.mimeType))};
      }
      return {files:driveFiles};
    }
    const id=u.pathname.split('/').pop()!;
    const hit=driveFiles.find(f=>f.id===id);
    if(!hit)throw new Error('google-api-404');
    if(u.searchParams.get('alt')==='media'){
      if(options.failDownload?.has(id))throw new Error('google-transport-failure');
      return Buffer.from(`bytes-${id}`);
    }
    return {parents:[FID],mimeType:hit.mimeType,...(hit.size!==undefined?{size:String(hit.size)}:{}),trashed:false};
  }};

  const inv=new RealSheetInventory(client,{spreadsheetId:'sheet1',cacheMs:0},store,'x@y.z',false);
  const drive=new DriveMedia(client as unknown as GoogleClient,'pending-folder',store,id=>inv.isUnitFolder(id));
  const media=new HybridMedia(new LocalMedia(db,root),drive);

  const tgCalls:{method:string;form?:FormData;json?:any}[]=[];
  const telegram=new TelegramAdapter('tok',media,async(url,req)=>{
    const method=String(url).split('/').at(-1)!;
    if(req?.body instanceof FormData)tgCalls.push({method,form:req.body});
    else tgCalls.push({method,json:req?.body?JSON.parse(String(req.body)):undefined});
    return Response.json({ok:true,result:{message_id:tgCalls.length}});
  });
  // Speed up per-chat throttle in unit tests.
  (telegram as any).lastSend=new Map<string,number>();
  const origSend=telegram.send.bind(telegram);
  telegram.send=async(to,m)=>{(telegram as any).lastSend.set(to,0);return origSend(to,m);};

  const tools=new Tools(store,inv,media,rows=>media.put(xlsx(rows),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'));
  const engine=new Engine(store,tools,new DemoModel(),new Map([['telegram',telegram]]));

  return {db,store,inv,drive,media,telegram,tgCalls,tools,engine,
    close:async()=>{await db.close();await rm(root,{recursive:true,force:true});}
  };
}

describe('unit videos (T5)',()=>{
  it('sends video <= 50MB as Telegram sendVideo and keeps 10MB cap for non-video in DriveMedia',async()=>{
    const s=await setup([
      {id:'vid_ok',name:'tour.mp4',mimeType:'video/mp4',size:40*1024*1024},
      {id:'img_big',name:'huge.jpg',mimeType:'image/jpeg',size:15*1024*1024},
    ]);
    try{
      await s.inv.list();
      await expect(s.drive.get('vid_ok')).resolves.toMatchObject({mime:'video/mp4'});
      await expect(s.drive.get('img_big')).rejects.toThrow();

      const broker=await s.store.employee({channel:'telegram',userId:'101'});
      const ctx=s.engine.context({id:'1',channel:'telegram',userId:'101',chatId:'101',chatType:'private',text:'فيديو M-01'},broker);
      const res=await s.tools.call(ctx,'get_property_images',{code:'M-01'});
      expect(res.queued).toBe(1);
      await s.engine.drainOutbox();

      const vidCall=s.tgCalls.find(c=>c.method==='sendVideo');
      expect(vidCall).toBeDefined();
      expect(vidCall!.form?.get('chat_id')).toBe('101');
      expect(vidCall!.form?.get('caption')).toBe('فيديو M-01');
      expect(vidCall!.form?.get('video')).toBeInstanceOf(Blob);
    }finally{await s.close();}
  });

  it('groups videos > 50MB into one Drive link message with note',async()=>{
    const s=await setup([
      {id:'vid_big1',name:'v1.mp4',mimeType:'video/mp4',size:55*1024*1024},
      {id:'vid_big2',name:'v2.mp4',mimeType:'video/mp4',size:80*1024*1024},
    ]);
    try{
      const broker=await s.store.employee({channel:'telegram',userId:'101'});
      const ctx=s.engine.context({id:'2',channel:'telegram',userId:'101',chatId:'101',chatType:'private',text:'صور M-01'},broker);
      const res=await s.tools.call(ctx,'get_property_images',{code:'M-01'});
      expect(res.queued).toBe(2);
      await s.engine.drainOutbox();

      expect(s.tgCalls.some(c=>c.method==='sendVideo')).toBe(false);
      const msgs=s.tgCalls.filter(c=>c.method==='sendMessage');
      expect(msgs).toHaveLength(1);
      expect(msgs[0]!.json.text).toBe('الفيديو كبير، ده اللينك\nhttps://drive.google.com/file/d/vid_big1/view\nhttps://drive.google.com/file/d/vid_big2/view');
    }finally{await s.close();}
  });

  it('falls back to Drive link when size is unknown and download fails',async()=>{
    const s=await setup([{id:'vid_unknown',name:'v.mp4',mimeType:'video/mp4'}],{failDownload:new Set(['vid_unknown'])});
    try{
      const broker=await s.store.employee({channel:'telegram',userId:'101'});
      const ctx=s.engine.context({id:'3',channel:'telegram',userId:'101',chatId:'101',chatType:'private',text:'صور M-01'},broker);
      await s.tools.call(ctx,'get_property_images',{code:'M-01'});
      await s.engine.drainOutbox();
      await s.engine.drainOutbox();

      expect(s.tgCalls.some(c=>c.method==='sendVideo')).toBe(false);
      const msg=s.tgCalls.find(c=>c.method==='sendMessage');
      expect(msg?.json.text).toBe('الفيديو كبير، ده اللينك\nhttps://drive.google.com/file/d/vid_unknown/view');
    }finally{await s.close();}
  });

  it('sends photos first with paging count including videos, then videos on final page',async()=>{
    const photos=Array.from({length:12},(_,i)=>({id:`img_${i}`,name:`${i}.jpg`,mimeType:'image/jpeg',size:100}));
    const s=await setup([...photos,{id:'vid_1',name:'tour.mp4',mimeType:'video/mp4',size:1024}]);
    try{
      const broker=await s.store.employee({channel:'telegram',userId:'101'});
      const ctx=s.engine.context({id:'4',channel:'telegram',userId:'101',chatId:'101',chatType:'private',text:'صور M-01'},broker);
      await s.tools.call(ctx,'get_property_images',{code:'M-01'});
      await s.engine.drainOutbox();

      expect(s.tgCalls.map(c=>c.method)).toEqual(['sendMediaGroup','sendMessage']);
      expect(s.tgCalls[1]!.json.text).toContain('فيه 12 صورة وفيديو واحد');
      expect(s.tgCalls[1]!.json.reply_markup.inline_keyboard[0][0].callback_data).toBe('photos:M-01:10');

      s.tgCalls.length=0;
      await s.engine.handle({id:'4b',channel:'telegram',userId:'101',chatId:'101',chatType:'private',text:'',callback:'photos:M-01:10'});
      await s.engine.drainOutbox();
      expect(s.tgCalls.map(c=>c.method)).toEqual(['sendMediaGroup','sendVideo']);
    }finally{await s.close();}
  });

  it('video-only unit sends videos and never says مفيش صور',async()=>{
    const s=await setup([{id:'vid_only',name:'only.mp4',mimeType:'video/mp4',size:2048}]);
    try{
      await s.engine.handle({id:'5',channel:'telegram',userId:'101',chatId:'101',chatType:'private',text:'صور M-01'});
      await s.engine.drainOutbox();

      expect(s.tgCalls.some(c=>c.method==='sendVideo')).toBe(true);
      const allTexts=s.tgCalls.map(c=>c.json?.text??String(c.form?.get('caption')??'')).join('\n');
      expect(allTexts).not.toContain('مفيش صور');
    }finally{await s.close();}
  });

  it('never leaks owner data in broker captions',async()=>{
    const s=await setup([
      {id:'img_1',name:'1.jpg',mimeType:'image/jpeg',size:100},
      {id:'vid_1',name:'1.mp4',mimeType:'video/mp4',size:1024},
    ]);
    try{
      const broker=await s.store.employee({channel:'telegram',userId:'101'});
      const ctx=s.engine.context({id:'6',channel:'telegram',userId:'101',chatId:'101',chatType:'private',text:'صور M-01'},broker);
      await s.tools.call(ctx,'get_property_images',{code:'M-01'});
      await s.engine.drainOutbox();

      const serialized=s.tgCalls.map(c=>c.json?.text??String(c.form?.get('caption')??'')).join('\n');
      expect(serialized).not.toContain('أحمد المالك السري');
      expect(serialized).not.toContain('01099887766');
      expect(serialized).not.toContain('ملاحظة داخلية سرية');
      expect(serialized).not.toContain('عنوان سري');
    }finally{await s.close();}
  });

  it('excludes videos from generate_listing_post and caps photos at 10',async()=>{
    const photos=Array.from({length:12},(_,i)=>({id:`img_${i}`,name:`${i}.jpg`,mimeType:'image/jpeg',size:100}));
    const s=await setup([...photos,{id:'vid_1',name:'tour.mp4',mimeType:'video/mp4',size:1024}]);
    try{
      const broker=await s.store.employee({channel:'telegram',userId:'101'});
      const ctx=s.engine.context({id:'7',channel:'telegram',userId:'101',chatId:'101',chatType:'private',text:'بوست M-01'},broker);
      const res=await s.tools.call(ctx,'generate_listing_post',{code:'M-01'});
      expect(res.photosQueued).toBe(10);
      await s.engine.drainOutbox();

      expect(s.tgCalls.some(c=>c.method==='sendVideo')).toBe(false);
      const album=s.tgCalls.find(c=>c.method==='sendMediaGroup');
      expect(album).toBeDefined();
      expect(JSON.parse(String(album!.form?.get('media')))).toHaveLength(10);
    }finally{await s.close();}
  });
});
