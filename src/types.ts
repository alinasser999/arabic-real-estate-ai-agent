export type Channel = 'telegram' | 'mock' | 'whatsapp' | 'dashboard';
export type Role = 'director' | 'deputy' | 'hr' | 'broker';
export interface Employee { id: string; name: string; role: Role; active: boolean; permissions: string[] }
export interface Identity { channel: Channel; userId: string; chatId: string; displayName?: string; username?: string }
export interface Inbound extends Identity { id: string; chatType: string; text: string; callback?: string; replyToText?:string; photoId?: string; voice?:{fileId:string;duration:number;size:number} }
export interface Outbound { text: string; photoAlbum?:string[]; knowledgeRefs?:{chunkId:string}[];buttons?: {label: string; data: string}[];keyboard?:string[][]; media?: {id: string; kind: 'photo'|'video'|'document'|'voice'; filename?: string} }
export interface UnitMedia { id: string; kind: 'photo'|'video'; size?: number; mimeType?: string; name?: string }
export interface MessagingProvider { channel: Channel; send(to: string, message: Outbound): Promise<void>; sendTyping?(to: string): Promise<void>; download?(fileId: string): Promise<{bytes: Buffer; mime: string}> }
export interface Property {
  code: string; codeAbk?:string; project: string; transaction: 'sale'|'rent'; type: string; address: string;
  area?: number; price?: number; status: 'available'|'reserved'|'sold'|'rented'|'unavailable'|'archived';
  bedrooms?: number; bathrooms?: number; finishing?: string; view?: string; phase?: string; paymentTerms?: string; rentPeriod?: 'month'|'year';
  garden?: number; installmentDuration?: string; reservedOn?: string;
  paid?:number; monthlyInstallment?:number; yearlyInstallment?:number; overage?:number; lastUpdate?:string; date?:string;
  source?:string; team?:string; notes?:string;
  service?:string;
  ownerName: string; ownerPhone: string; privateNotes?: string; images: string[]; aiTouched: boolean;
  /** Broker-visible replica columns (label → value). Never holds owner or internal fields. */
  sheet?: Record<string,string>;
}
export interface Inventory {
  list(): Promise<Property[]>;
  dataQuality?():Promise<import('./data-quality.js').QualityReport>;
  /** Optional lazy photo lookup (opaque media ids) for one unit; list() images stay empty. */
  imagesFor?(code:string):Promise<string[]>;
  /** Optional lazy photo+video lookup for one unit (photos first, then videos). */
  mediaFor?(code:string):Promise<UnitMedia[]>;
  /** Google-only post-create attachment; failures are reported without undoing the saved unit. */
  attachPhotos?(code:string,images:string[],expected:string,operationId:string,authorize?:()=>Promise<void>):Promise<{failures:{stage:'folder'|'move'|'pics-link';reason:string;count:number}[]}>;
  mutateMany?(changes:{code:string;expected:string;next:Property}[],operationId:string,authorize?:()=>Promise<void>,edit?:{actor:string;at:number}):Promise<void>;
  /** One-based data row after the configured header; blank rows count. */
  rowAt?(position:number,project:string):Promise<Property|null>;
  mutate(code: string, expected: string, next: Property|null, operationId: string, authorize?:()=>Promise<void>, edit?:{actor:string;at:number}): Promise<void>;
  allocate(project: string): Promise<string>;
}
export interface MediaStore {
  put(bytes: Buffer, mime: string): Promise<string>;
  get(id: string): Promise<{bytes: Buffer; mime: string}>;
  remove(id: string): Promise<void>;
}
export interface ModelMessage { role: 'system'|'user'|'assistant'|'tool'; content: string|null; reasoning_content?:string|null; tool_call_id?: string; tool_calls?: ToolCall[] }
export interface ToolCall { id: string; type: 'function'; function: {name: string; arguments: string} }
export interface ModelCallOptions { requiredTool?: string; requireToolCall?:boolean; effort?:'none'|'low'|'medium'|'high'; jsonSchema?:{name:string;schema:Record<string,unknown>} }
export interface ModelProviderHealth {name:string;configured:boolean;state:'healthy'|'cooldown'|'unknown';lastHttpStatus?:number;cooldownSeconds?:number}
export interface ModelHealthSnapshot {providers:ModelProviderHealth[]}
export interface Model { complete(messages: ModelMessage[], tools: unknown[], options?:ModelCallOptions): Promise<ModelMessage>; health?():ModelHealthSnapshot }
export class UserError extends Error { override name='UserError'; }
export const isAdmin = (e: Employee) => e.role === 'director' || e.role === 'deputy';
export const ROLE_LABELS: Record<Role, string> = { director: 'المدير', deputy: 'نائب المدير', hr: 'موارد بشرية', broker: 'بروكر' };
export const linkedAccountMessage = (e: {name: string; role: Role}) => `الحساب ده متسجل بالفعل باسم ${e.name} (${ROLE_LABELS[e.role]}).`;
export const canReadPrivate = (e: Employee) => e.role!=='broker'&&(isAdmin(e) || e.permissions.includes('contacts.read'));
