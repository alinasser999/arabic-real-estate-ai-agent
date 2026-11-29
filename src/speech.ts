import {UserError} from './types.js';
import {spawn,type ChildProcess} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
import {resolve} from 'node:path';
export interface Speech {transcribe(bytes:Buffer):Promise<string>;synthesize(text:string):Promise<Buffer>}
export const validVoice=(bytes:Buffer)=>bytes.length>32&&bytes.length<=5*1024*1024&&bytes.subarray(0,4).toString()==='OggS'&&bytes.subarray(0,512).includes(Buffer.from('OpusHead'));
/** Reject empty, oversized or encoding-damaged transcripts before they reach the model or tools. */
export function cleanTranscript(value:string):string{
 const text=value.trim();
 if(!text)throw new UserError('لم أسمع كلامًا واضحًا؛ أعد التسجيل أو اكتب الطلب.');
 if(text.length>12000||text.includes('\uFFFD'))throw new UserError('تعذر فهم التسجيل بوضوح؛ أعد إرساله بصوت أوضح أو اكتب الطلب.');
 return text;
}

type LocalWorkerMessage={type:'ready';ok:boolean}|{type:'result';id:string;text?:string;error?:'no_speech'|'invalid_audio'|'transcription_failed'};
type PendingTranscription={resolve:(text:string)=>void;reject:(error:Error)=>void;timer:NodeJS.Timeout};

/** Runs CPU-only faster-whisper in a private, persistent Python subprocess. Audio crosses stdio only. */
export class LocalWhisperSpeech implements Speech {
 private child?:ChildProcess;
 private starting?:Promise<void>;
 private ready=false;
 private pending=new Map<string,PendingTranscription>();
 constructor(private options:{python:string;model:'base'|'small'|'medium';modelDir:string;language:string;threads:number;cwd?:string;startupTimeoutMs?:number;requestTimeoutMs?:number}){}
 async transcribe(bytes:Buffer):Promise<string>{
  if(!validVoice(bytes))throw new UserError('الفويس غير صالح؛ أرسل تسجيل Telegram بصيغة OGG/Opus لا يتجاوز 5 ميجابايت.');
  await this.ensureReady();
  const child=this.child;if(!child?.stdin?.writable)throw new UserError('خدمة تفريغ الفويس المحلية غير متاحة الآن؛ أعد إرسال التسجيل بعد قليل.');
  const id=randomUUID();
  return new Promise((resolveText,rejectText)=>{
   const timer=setTimeout(()=>{this.pending.delete(id);rejectText(new UserError('أخذ تفريغ الفويس وقتًا أطول من المتوقع؛ أعد الإرسال أو اكتب الطلب.'));},this.options.requestTimeoutMs??180000);timer.unref();
   this.pending.set(id,{resolve:resolveText,reject:rejectText,timer});
   child.stdin!.write(JSON.stringify({id,audio:bytes.toString('base64')})+'\n',error=>{
    if(!error)return;const pending=this.pending.get(id);if(pending){clearTimeout(pending.timer);this.pending.delete(id);pending.reject(new UserError('تعذر تمرير التسجيل لمحرك الصوت المحلي.'));}
   });
  });
 }
 async synthesize(_text:string):Promise<Buffer>{throw new UserError('البوت مضبوط على فهم الفويس والرد كتابةً؛ توليد الردود الصوتية غير مفعّل.');}
 private ensureReady():Promise<void>{
  if(this.ready&&this.child)return Promise.resolve();if(this.starting)return this.starting;
  let timer:NodeJS.Timeout|undefined;let settled=false;let resolveStart!:()=>void;let rejectStart!:(error:Error)=>void;
  const start=new Promise<void>((resolvePromise,rejectPromise)=>{resolveStart=resolvePromise;rejectStart=rejectPromise;});this.starting=start;
  const cleanupStart=()=>{if(this.starting===start)this.starting=undefined;};
  void start.then(cleanupStart,cleanupStart);
  const fail=(message:string,child?:ChildProcess)=>{
   if(child&&this.child!==child)return;
   this.ready=false;if(this.child===child||!child)this.child=undefined;
   const error=new UserError(message);
   if(!settled){settled=true;if(timer)clearTimeout(timer);rejectStart(error);}
   for(const pending of this.pending.values()){clearTimeout(pending.timer);pending.reject(error);}this.pending.clear();
  };
  let child:ChildProcess;
  try{
   const workerScript=resolve(this.options.cwd??process.cwd(),'integrations/speech/faster_whisper_worker.py');
   child=spawn(resolve(this.options.cwd??process.cwd(),this.options.python),[workerScript,'--model',this.options.model,'--model-dir',resolve(this.options.cwd??process.cwd(),this.options.modelDir),'--language',this.options.language,'--threads',String(this.options.threads)],{cwd:this.options.cwd??process.cwd(),windowsHide:true,stdio:['pipe','pipe','ignore'],env:{...process.env,HF_HUB_DISABLE_TELEMETRY:'1',TOKENIZERS_PARALLELISM:'false',OMP_NUM_THREADS:String(this.options.threads),PYTHONIOENCODING:'utf-8',PYTHONUTF8:'1'}});
  }catch{fail('تعذر تشغيل محرك التفريغ المحلي؛ أعد التثبيت من دليل إعداد الصوت.');return start;}
  this.child=child;
  const lines=createInterface({input:child.stdout!});
  lines.on('line',(line:string)=>{
   let message:LocalWorkerMessage;try{message=JSON.parse(line) as LocalWorkerMessage;}catch{fail('وصل رد غير صالح من محرك الصوت المحلي.',child);child.kill();return;}
   if(message.type==='ready'){
    if(!message.ok){fail('لم يكتمل تجهيز موديل الصوت المحلي؛ راجع اتصال تنزيل الموديل وإعداد Python.',child);child.kill();return;}
    if(!settled){settled=true;if(timer)clearTimeout(timer);this.ready=true;resolveStart();}return;
   }
   const pending=this.pending.get(message.id);if(!pending)return;clearTimeout(pending.timer);this.pending.delete(message.id);
   if(message.text)pending.resolve(cleanTranscript(message.text));
   else pending.reject(new UserError(message.error==='no_speech'?'ملقتش كلام واضح في التسجيل؛ جرّب فويس أوضح أو اكتب طلبك.':'تعذر فهم التسجيل؛ أعد إرساله بصوت أوضح أو اكتب الطلب.'));
  });
  child.once('error',()=>{fail('تعذر تشغيل Python الخاص بالتفريغ المحلي؛ راجع SPEECH_PYTHON.',child);});
  child.once('close',()=>{lines.close();if(this.child===child){fail('توقف محرك التفريغ المحلي؛ أعد إرسال الفويس بعد قليل.',child);this.child=undefined;}});
  timer=setTimeout(()=>{fail('تأخر تحميل موديل الفويس المحلي؛ تحقق من الاتصال ثم أعد المحاولة.',child);child.kill();},this.options.startupTimeoutMs??600000);timer.unref();
  return start;
 }
 async close():Promise<void>{
  const child=this.child;this.child=undefined;this.ready=false;
  const error=new UserError('تم إيقاف محرك الصوت المحلي.');for(const pending of this.pending.values()){clearTimeout(pending.timer);pending.reject(error);}this.pending.clear();
  if(!child||child.exitCode!==null)return;child.stdin?.end();
  await new Promise<void>(resolveClose=>{const timeout=setTimeout(()=>{child.kill();resolveClose();},2000);timeout.unref();child.once('close',()=>{clearTimeout(timeout);resolveClose();});});
 }
}

export class OpenAISpeech implements Speech {
 constructor(private key:string,private stt:string,private tts:string,private voice:string,private transport:typeof fetch=fetch){}
 private async request(endpoint:string,body:FormData|string){
  let response:Response;try{response=await this.transport(`https://api.openai.com/v1/audio/${endpoint}`,{method:'POST',headers:{Authorization:`Bearer ${this.key}`,...(typeof body==='string'?{'Content-Type':'application/json'}:{})},body,signal:AbortSignal.timeout(60000)});}catch{throw new UserError('خدمة الصوت غير متاحة الآن؛ أرسل طلبك مكتوبًا.');}
  if(!response.ok)throw new UserError('تعذر تشغيل خدمة الصوت؛ راجع إعدادات الخدمة أو الرصيد.');return response;
 }
 async transcribe(bytes:Buffer){
  if(!validVoice(bytes))throw new UserError('الفويس غير صالح؛ أرسل تسجيل Telegram بصيغة OGG/Opus لا يتجاوز 5 ميجابايت.');
  const form=new FormData();form.set('model',this.stt);form.set('file',new Blob([new Uint8Array(bytes)],{type:'audio/ogg'}),'voice.ogg');
  const response=await this.request('transcriptions',form);const data=await response.json() as any;
  if(typeof data.text!=='string')throw new UserError('لم أسمع كلامًا واضحًا؛ أعد التسجيل أو اكتب الطلب.');return cleanTranscript(data.text);
 }
 async synthesize(text:string){
  if(!text.trim()||text.length>2000)throw new UserError('الرد طويل للفويس؛ استخدم الرد المكتوب.');
  const response=await this.request('speech',JSON.stringify({model:this.tts,voice:this.voice,input:text,response_format:'opus'}));
  const bytes=Buffer.from(await response.arrayBuffer());if(!validVoice(bytes))throw new UserError('لم تتوفر نسخة صوتية صالحة؛ الرد المكتوب موجود.');return bytes;
 }
}
