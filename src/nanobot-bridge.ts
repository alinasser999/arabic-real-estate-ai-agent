import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import type {ModelMessage} from './types.js';

export interface NanobotRunRequest {
  turnId:string;
  sessionKey:string;
  channel:'telegram';
  senderId:string;
  chatId:string;
  message:string;
  messages:ModelMessage[];
  tools:unknown[];
  requiredTool?:string;
}
export interface NanobotRunResult {content:string;toolsUsed:string[];error?:string;model?:string}

export function canonicalBridgeJson(value:unknown):string{
  const normalize=(input:any):any=>{
    if(typeof input==='number'){
      if(!Number.isFinite(input))throw new Error('invalid-bridge-number');
      return Object.is(input,-0)?0:Number.isInteger(input)?Math.trunc(input):input;
    }
    if(Array.isArray(input))return input.map(normalize);
    if(input&&typeof input==='object')return Object.fromEntries(Object.keys(input).sort().map(key=>[key,normalize(input[key])]));
    return input;
  };
  return JSON.stringify(normalize(value));
}
function bridgeDigest(secret:string,method:string,path:string,timestamp:string,nonce:string,body:unknown){
  return createHmac('sha256',secret).update(`${method.toUpperCase()}\n${path}\n${timestamp}\n${nonce}\n${canonicalBridgeJson(body)}`).digest('hex');
}
export function bridgeHeaders(secret:string,method:string,path:string,body:unknown,now=Date.now()){
  const timestamp=String(now);const nonce=randomUUID();return {
    'x-leader-timestamp':timestamp,
    'x-leader-nonce':nonce,
    'x-leader-signature':bridgeDigest(secret,method,path,timestamp,nonce,body),
  };
}
export function verifyBridgeRequest(secret:string,method:string,path:string,headers:Record<string,unknown>,body:unknown,now=Date.now()):boolean{
  const timestamp=Array.isArray(headers['x-leader-timestamp'])?headers['x-leader-timestamp'][0]:headers['x-leader-timestamp'];
  const nonce=Array.isArray(headers['x-leader-nonce'])?headers['x-leader-nonce'][0]:headers['x-leader-nonce'];
  const actual=Array.isArray(headers['x-leader-signature'])?headers['x-leader-signature'][0]:headers['x-leader-signature'];
  if(typeof timestamp!=='string'||!/^[0-9]{13}$/.test(timestamp)||typeof nonce!=='string'||!/^[0-9a-f-]{36}$/i.test(nonce)||typeof actual!=='string'||!/^[0-9a-f]{64}$/i.test(actual))return false;
  if(Math.abs(now-Number(timestamp))>30000)return false;
  const expected=bridgeDigest(secret,method,path,timestamp,nonce,body);
  const left=Buffer.from(actual,'hex');const right=Buffer.from(expected,'hex');
  return left.length===right.length&&timingSafeEqual(left,right);
}

export class BridgeReplayGuard {
  private readonly seen=new Map<string,number>();
  constructor(private readonly freshnessMs=30000,private readonly maxEntries=10000){}
  verify(secret:string,method:string,path:string,headers:Record<string,unknown>,body:unknown,now=Date.now()):boolean{
    if(!verifyBridgeRequest(secret,method,path,headers,body,now))return false;
    const nonce=Array.isArray(headers['x-leader-nonce'])?headers['x-leader-nonce'][0]:headers['x-leader-nonce'];
    if(typeof nonce!=='string'||this.seen.has(nonce))return false;
    for(const [key,expires] of this.seen)if(expires<=now)this.seen.delete(key);
    if(this.seen.size>=this.maxEntries)return false;
    this.seen.set(nonce,now+this.freshnessMs);
    return true;
  }
}

export class NanobotBridgeClient {
  private readonly base:URL;
  constructor(baseUrl:string,private readonly secret:string,private readonly transport:typeof fetch=fetch){
    this.base=new URL(baseUrl);
    if(this.base.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(this.base.hostname))throw new Error('Nanobot runtime must bind to loopback HTTP only.');
    if(secret.length<32)throw new Error('Nanobot bridge secret must contain at least 32 characters.');
  }
  private async post<T>(path:string,body:unknown):Promise<T>{
    const url=new URL(path,this.base);const pathname=url.pathname+url.search;
    const response=await this.transport(url,{method:'POST',headers:{'content-type':'application/json',...bridgeHeaders(this.secret,'POST',pathname,body)},body:JSON.stringify(body),signal:AbortSignal.timeout(180000),redirect:'error'});
    if(!response.ok)throw new Error(`nanobot-bridge-http-${response.status}`);
    const result=await response.json() as T;
    const headers=response.headers;
    if(!verifyBridgeRequest(this.secret,'RESPONSE',pathname,{
      'x-leader-timestamp':headers.get('x-leader-timestamp')??'',
      'x-leader-nonce':headers.get('x-leader-nonce')??'',
      'x-leader-signature':headers.get('x-leader-signature')??'',
    },result))throw new Error('nanobot-bridge-response-authentication-failed');
    return result;
  }
  async configure(tools:unknown[]){
    const result=await this.post<{ready?:unknown}>('/configure',{tools});
    if(result.ready!==true)throw new Error('nanobot-bridge-configuration-rejected');
    return {ready:true as const};
  }
  run(request:NanobotRunRequest){return this.post<NanobotRunResult>('/run',request);}
}
