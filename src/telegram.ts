import {timingSafeEqual} from 'node:crypto';
import type {Inbound,MediaStore,MessagingProvider,Outbound} from './types.js';
import {UserError} from './types.js';
/** Owner name/phone/private-note labels or an Egyptian mobile number (Latin or Arabic-Indic digits). */
export const containsPrivateData=(text:string)=>/المالك|ملاحظات الإدارة/u.test(text)||/(?:\+?20|0)1[0125]\d{8}/.test(text.replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x660)).replace(/[\s\-.]/g,''));
export class TelegramDeliveryError extends Error {constructor(public kind:'uncertain'|'retry'|'failed'){super(`telegram-delivery-${kind}`);}}

export function normalizeTelegram(update:any):Inbound|null{
  if(!Number.isSafeInteger(update?.update_id))return null;
  const cb=update.callback_query;const m=cb?.message??update.message;const from=cb?.from??m?.from;
  if(!m||!from||from.is_bot||m.chat?.type!=='private'||String(m.chat.id)!==String(from.id))return null;
  if(!Number.isSafeInteger(from.id)||!Number.isSafeInteger(m.chat.id))return null;
  const photo=m.photo?.at(-1)?.file_id;
  const voice=m.voice;
  const quoted=cb?undefined:typeof m.reply_to_message?.text==='string'?m.reply_to_message.text:typeof m.reply_to_message?.caption==='string'?m.reply_to_message.caption:undefined;
  const displayName=[from.first_name,from.last_name].map(part=>typeof part==='string'?part.trim():'').filter(Boolean).join(' ').slice(0,100);
  const username=typeof from.username==='string'&&from.username?from.username.slice(0,64):undefined;
  return {id:String(update.update_id),channel:'telegram',userId:String(from.id),chatId:String(m.chat.id),chatType:'private',text:typeof m.text==='string'?m.text:typeof m.caption==='string'?m.caption:'',...(displayName?{displayName}:{}),...(username?{username}:{}),...(cb?{callback:String(cb.data??'')}:{}),...(quoted?{replyToText:quoted.slice(0,500)}:{}),...(photo&&!cb?{photoId:String(photo)}:{}),...(voice&&!cb?{voice:{fileId:String(voice.file_id),duration:Number(voice.duration),size:Number(voice.file_size??0)}}:{})};
}
export function validSecret(actual:unknown,expected:string):boolean{
  if(typeof actual!=='string'||!expected)return false;const a=Buffer.from(actual),b=Buffer.from(expected);return a.length===b.length&&timingSafeEqual(a,b);
}
export class TelegramAdapter implements MessagingProvider{
  channel='telegram' as const;private lastSend=new Map<string,number>();
  constructor(private token:string,private media:MediaStore,private transport:typeof fetch=fetch){}
  async api(method:string,body:unknown):Promise<any>{
    let res:Response;
    try{res=await this.transport(`https://api.telegram.org/bot${this.token}/${method}`,{method:'POST',headers:body instanceof FormData?undefined:{'Content-Type':'application/json'},body:body instanceof FormData?body:JSON.stringify(body),signal:AbortSignal.timeout(method==='getUpdates'?40000:30000)});}catch{if(method.startsWith('send'))throw new TelegramDeliveryError('uncertain');throw new Error('telegram-transport-failure');}
    const sending=method.startsWith('send');
    if(sending&&!res.ok)throw new TelegramDeliveryError(res.status>=500?'uncertain':res.status===429?'retry':'failed');
    let data:any;try{data=await res.json();}catch{if(sending)throw new TelegramDeliveryError('uncertain');throw new Error('telegram-invalid-response');}
    if(!res.ok||!data?.ok){
      const status=Number(data?.error_code)||res.status;
      if(sending)throw new TelegramDeliveryError(status>=500||status<400?'uncertain':status===429?'retry':'failed');
      throw new Error(`telegram-api-${status}`);
    }
    return data.result;
  }
  private async loadPhoto(id:string){
    try{return await this.media.get(id);}catch{throw new TelegramDeliveryError('failed');}
  }
  async send(to:string,m:Outbound){
    // Telegram allows about one message per second per chat; throttling per chat keeps employees from waiting on each other.
    const wait=1100-(Date.now()-(this.lastSend.get(to)??0));if(wait>0)await new Promise(r=>setTimeout(r,wait));this.lastSend.set(to,Date.now());
    // Only owner data and exports stay forward/copy-protected; everything else can be copied and shared with clients.
    const protect=containsPrivateData(m.text)||m.media?.kind==='document'||m.media?.kind==='voice';
    if(m.photoAlbum){
      if(m.photoAlbum.length<2||m.photoAlbum.length>10)throw new TelegramDeliveryError('failed');
      const files=await Promise.all(m.photoAlbum.map(id=>this.loadPhoto(id)));
      const form=new FormData();form.set('chat_id',to);if(protect)form.set('protect_content','true');
      const media=files.map((file,index)=>{
        const key='photo'+index;
        form.set(key,new Blob([new Uint8Array(file.bytes)],{type:file.mime}),file.mime==='image/png'?'property.png':'property.jpg');
        return {type:'photo',media:'attach://'+key,...(index===0?{caption:m.text.slice(0,900)}:{})};
      });
      form.set('media',JSON.stringify(media));
      await this.api('sendMediaGroup',form);return;
    }
    if(m.media){
      const file=(m.media.kind==='photo'||m.media.kind==='video')?await this.loadPhoto(m.media.id):await this.media.get(m.media.id);const form=new FormData();form.set('chat_id',to);form.set('caption',m.text.slice(0,900));if(protect)form.set('protect_content','true');
      const field=m.media.kind==='photo'?'photo':m.media.kind==='video'?'video':m.media.kind==='voice'?'voice':'document';
      const defaultName=field==='voice'?'reply.ogg':field==='video'?'property.mp4':'property.png';
      form.set(field,new Blob([new Uint8Array(file.bytes)],{type:file.mime}),m.media.filename??defaultName);
      await this.api(field==='photo'?'sendPhoto':field==='video'?'sendVideo':field==='voice'?'sendVoice':'sendDocument',form);return;
    }
    const chunks=Array.from(m.text.matchAll(/[\s\S]{1,3500}/gu),x=>x[0]);
    const keyboard=m.keyboard?{keyboard:m.keyboard.map(row=>row.map(text=>({text}))),resize_keyboard:true,is_persistent:true,input_field_placeholder:'اكتب طلبك أو اختار من الزراير'}:undefined;
    for(const [i,text] of chunks.entries()){
      const reply_markup=i===chunks.length-1?(m.buttons?{inline_keyboard:[m.buttons.map(b=>({text:b.label,callback_data:b.data}))]}:keyboard):undefined;
      await this.api('sendMessage',{chat_id:to,text,...(protect?{protect_content:true}:{}),link_preview_options:{is_disabled:true},...(reply_markup?{reply_markup}:{})});
    }
  }
  async sendTyping(to:string){try{await this.api('sendChatAction',{chat_id:to,action:'typing'});}catch{/* Typing indicators must never block the reply. */}}
  async download(fileId:string){
    const f=await this.api('getFile',{file_id:fileId});if(f.file_size>5*1024*1024||typeof f.file_path!=='string'||f.file_path.includes('..')||!/^[-\w/\.]+$/.test(f.file_path))throw new UserError('ملف الصورة غير صالح أو كبير.');
    let r:Response;try{r=await this.transport(`https://api.telegram.org/file/bot${this.token}/${f.file_path}`,{signal:AbortSignal.timeout(20000)});}catch{throw new Error('telegram-download-failure');}
    if(!r.ok||Number(r.headers.get('content-length'))>5*1024*1024)throw new UserError('تعذر تنزيل الصورة.');
    const reader=r.body!.getReader();const parts:Uint8Array[]=[];let size=0;
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>5*1024*1024){await reader.cancel();throw new UserError('الصورة أكبر من الحد المسموح.');}parts.push(value);}
    return {bytes:Buffer.concat(parts),mime:r.headers.get('content-type')??'application/octet-stream'};
  }
}
