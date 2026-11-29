import {createHmac,randomBytes} from 'node:crypto';
import type {Channel} from './types.js';

export type TraceStage='voice_transcription'|'model_completion'|'tool_execution'|'message_delivery'|'turn_total'|'understanding'|'retrieval';
export type SafeErrorReason='provider_unavailable'|'rate_limited'|'timeout'|'invalid_response'|'authorization'|'other';
export type SafeFallbackReason='quota'|'network'|'provider_error'|'provider_unavailable';
export interface SafeTelemetryEvent {
  employeeAlias:string;
  channel:Channel;
  model:string;
  stage:TraceStage;
  durationMs:number;
  errorReason?:SafeErrorReason;
  fallbackReason?:SafeFallbackReason;
  toolName?:string;
  resultCount?:number;
}
export interface TelemetrySink {
  employeeAlias(employeeId:string):string;
  record(event:unknown):void;
  close?():Promise<void>;
}

const channels=new Set<Channel>(['telegram','mock','whatsapp','dashboard']);
const models=new Set(['DemoModel','OpenRouterModel','FreeFallbackModel','GroqThenOpenAIModel','NVIDIA NIM','Groq','OpenRouter','unknown']);
const stages=new Set<TraceStage>(['voice_transcription','model_completion','tool_execution','message_delivery','turn_total','understanding','retrieval']);
const errors=new Set<SafeErrorReason>(['provider_unavailable','rate_limited','timeout','invalid_response','authorization','other']);
const fallbacks=new Set<SafeFallbackReason>(['quota','network','provider_error','provider_unavailable']);
const toolNames=new Set([
  'search_properties','get_property_details','compare_properties','get_property_images','generate_listing_post','create_property',
  'propose_property_update','confirm_property_update','archive_property','propose_permanent_delete',
  'approve_property_images','generate_inventory_report','inventory_chart','request_management_assistance','request_authorized_export',
  'request_external_search','search_knowledge','read_conversation_transcript','update_personal_memory',
  'undo_personal_memory','update_field_policy','schedule_report','list_report_schedules','cancel_report_schedule',
  'save_client_request','list_client_requests','cancel_client_request','payment_plan','compare_units','query_inventory','inventory_stats'
]);
const isRecord=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);

export class AllowlistedTelemetry implements TelemetrySink {
  private readonly salt:string;
  constructor(private readonly emit:(event:SafeTelemetryEvent)=>void,salt?:string){this.salt=salt??randomBytes(32).toString('hex');}
  employeeAlias(employeeId:string){return createHmac('sha256',this.salt).update(employeeId).digest('hex').slice(0,16);}
  record(value:unknown){
    if(!isRecord(value))return;
    const {employeeAlias,channel,model,stage,durationMs}=value;
    if(typeof employeeAlias!=='string'||!/^[a-f0-9]{16}$/u.test(employeeAlias))return;
    if(typeof channel!=='string'||!channels.has(channel as Channel))return;
    if(typeof model!=='string'||!models.has(model))return;
    if(typeof stage!=='string'||!stages.has(stage as TraceStage))return;
    if(typeof durationMs!=='number'||!Number.isFinite(durationMs)||durationMs<0||durationMs>3600000)return;
    const event:SafeTelemetryEvent={employeeAlias,channel:channel as Channel,model,stage:stage as TraceStage,durationMs:Math.round(durationMs*10)/10};
    if(typeof value.errorReason==='string'&&errors.has(value.errorReason as SafeErrorReason))event.errorReason=value.errorReason as SafeErrorReason;
    if(typeof value.fallbackReason==='string'&&fallbacks.has(value.fallbackReason as SafeFallbackReason))event.fallbackReason=value.fallbackReason as SafeFallbackReason;
    if(typeof value.toolName==='string'&&toolNames.has(value.toolName))event.toolName=value.toolName;
    if(Number.isSafeInteger(value.resultCount)&&Number(value.resultCount)>=0&&Number(value.resultCount)<=10000)event.resultCount=Number(value.resultCount);
    try{this.emit(event);}catch{/* Telemetry failures never interrupt the agent. */}
  }
  async close(){}
}

export async function createLangfuseTelemetry(config:{publicKey:string;secretKey:string;baseUrl:string},salt?:string):Promise<TelemetrySink>{
  const [{NodeSDK},{LangfuseSpanProcessor},{startActiveObservation}]=await Promise.all([
    import('@opentelemetry/sdk-node'),import('@langfuse/otel'),import('@langfuse/tracing')
  ]);
  const sdk=new NodeSDK({spanProcessors:[new LangfuseSpanProcessor({
    publicKey:config.publicKey,secretKey:config.secretKey,baseUrl:config.baseUrl,
    shouldExportSpan:({otelSpan})=>otelSpan.name.startsWith('leader_')
  })]});
  sdk.start();
  const allowlisted=new AllowlistedTelemetry(event=>{
    // Deliberately omit input, output, prompts, tool arguments, and exceptions.
    void startActiveObservation(`leader_${event.stage}`,async span=>{
      span.update({metadata:{...event}});
    }).catch(()=>{});
  },salt);
  return {employeeAlias:(id:string)=>allowlisted.employeeAlias(id),record:(event:unknown)=>allowlisted.record(event),close:async()=>{await sdk.shutdown();}};
}
