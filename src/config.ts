import {config as loadDotenv} from 'dotenv';
import {resolve,sep} from 'node:path';
import {z} from 'zod';
export const configSchema=z.object({
  NODE_ENV:z.enum(['development','test','production']).default('development'),
  PORT:z.coerce.number().int().min(1).max(65535).default(3000),HOST:z.string().default('127.0.0.1'),
  DASHBOARD_LOGIN_RATE_LIMIT_ENABLED:z.enum(['true','false']).default('true'),
  DATABASE_URL:z.string().default('sqlite:var/leader.db'),MEDIA_DIR:z.string().default('var/media'),
  CHANNEL:z.enum(['mock','telegram']).default('mock'),TELEGRAM_MODE:z.enum(['polling','webhook']).default('polling'),
  TELEGRAM_BOT_TOKEN:z.string().optional(),TELEGRAM_WEBHOOK_SECRET:z.string().optional(),PUBLIC_BASE_URL:z.string().url().optional(),
  INVENTORY_PROVIDER:z.enum(['fictional','google']).default('fictional'),GOOGLE_SHEET_MAP:z.string().default('config/sheet-map.json'),GOOGLE_DRIVE_FOLDER_ID:z.string().optional(),GOOGLE_INTEGRATION_EMAIL:z.string().email().optional(),
  GOOGLE_WRITES_ENABLED:z.enum(['true','false']).default('false'),GOOGLE_LOCK_PREFLIGHT_APPROVED:z.enum(['true','false']).default('false'),
  UNDERSTAND_LAYER:z.enum(['on','off']).default('on'),
  MODEL_PROVIDER:z.enum(['demo','openrouter','nvidia_groq','groq_openai']).default('demo'),OPENROUTER_API_KEY:z.string().optional(),
  PAID_FALLBACK_APPROVED:z.enum(['true','false']).default('false'),OPENAI_CHAT_MODEL:z.string().default('gpt-6-luna'),OPENAI_REASONING_EFFORT:z.enum(['none','low','medium','high']).default('medium'),NVIDIA_CHAT_MODEL:z.string().default('nvidia/nemotron-3.5-lightning-30b-a3b'),OPENROUTER_MODEL:z.string().default('nvidia/nemotron-3-ultra-550b-a55b:free'),
  NVIDIA_NIM_API_KEY:z.string().trim().min(1).optional(),GROQ_API_KEY:z.string().trim().min(1).optional(),MODEL_FREE_TIER_CONFIRMED:z.enum(['true','false']).default('false'),
  MODEL_REAL_DATA_APPROVED:z.enum(['true','false']).default('false'),AUDIT_INGEST_SECRET:z.string().optional(),TAVILY_API_KEY:z.string().trim().min(1).optional(),EXTERNAL_SEARCH_SOURCES_APPROVED:z.enum(['true','false']).default('false'),
  NANOBOT_AGENT_ENABLED:z.enum(['true','false']).default('false'),NANOBOT_RUNTIME_URL:z.string().url().default('http://127.0.0.1:8765'),NANOBOT_BRIDGE_SECRET:z.string().optional(),
  DAILY_REVIEW_ENABLED:z.enum(['true','false']).default('true'),DAILY_REVIEW_TIME:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).default('23:30'),
  SPEECH_PROVIDER:z.enum(['disabled','local','openai']).default('disabled'),OPENAI_API_KEY:z.string().optional(),SPEECH_STT_MODEL:z.string().default('gpt-transcribe'),SPEECH_TTS_MODEL:z.string().default('gpt-4o-mini-tts'),SPEECH_VOICE:z.string().default('alloy'),SPEECH_REAL_DATA_APPROVED:z.enum(['true','false']).default('false'),
  SPEECH_PYTHON:z.string().default('.venv-speech/Scripts/python.exe'),SPEECH_MODEL:z.enum(['base','small','medium']).default('small'),SPEECH_MODEL_DIR:z.string().default('var/speech-models'),SPEECH_LANGUAGE:z.string().default('ar'),SPEECH_CPU_THREADS:z.coerce.number().int().min(1).max(8).default(4),
  LANGFUSE_ENABLED:z.enum(['true','false']).default('false'),LANGFUSE_PUBLIC_KEY:z.string().trim().min(1).optional(),LANGFUSE_SECRET_KEY:z.string().trim().min(1).optional(),LANGFUSE_BASE_URL:z.string().url().default('http://127.0.0.1:3000'),
  RAG_ENABLED:z.enum(['true','false']).default('true'),RAG_EMBEDDINGS_PROVIDER:z.enum(['none','openrouter','openai']).default('none'),RAG_EMBEDDINGS_MODEL:z.string().optional(),RAG_REAL_DATA_APPROVED:z.enum(['true','false']).default('false')
  ,SPEECH_REPLY_MODE:z.enum(['on_request','voice_input','always']).default('on_request')
});
export type Config=z.infer<typeof configSchema> & {RAG_EMBEDDINGS_MODEL:string};
export function loadEnvironment(){
  loadDotenv(process.env.LEADER_ENV_FILE?{path:process.env.LEADER_ENV_FILE}:{});
  return process.env;
}
export function loadConfig(env:NodeJS.ProcessEnv=loadEnvironment()):Config{
  const c=configSchema.parse(Object.fromEntries(Object.entries(env).filter(([,v])=>v!=='')));
  if(c.CHANNEL==='telegram'&&!c.TELEGRAM_BOT_TOKEN)throw new Error('TELEGRAM_BOT_TOKEN required');
  if(c.CHANNEL==='telegram'&&c.TELEGRAM_MODE==='webhook'&&(!c.TELEGRAM_WEBHOOK_SECRET||c.TELEGRAM_WEBHOOK_SECRET.length<32||!c.PUBLIC_BASE_URL?.startsWith('https://')))throw new Error('HTTPS PUBLIC_BASE_URL and webhook secret (32+ characters) required');
  if(c.MODEL_PROVIDER==='openrouter'&&!c.OPENROUTER_API_KEY)throw new Error('OPENROUTER_API_KEY required');
  if(c.MODEL_PROVIDER==='groq_openai'&&!c.GROQ_API_KEY)throw new Error('GROQ_API_KEY required for groq_openai');
  if(c.MODEL_PROVIDER==='groq_openai'&&c.PAID_FALLBACK_APPROVED==='true'&&!c.OPENAI_API_KEY)throw new Error('OPENAI_API_KEY required when PAID_FALLBACK_APPROVED=true');
  if(c.MODEL_PROVIDER==='nvidia_groq'&&(!c.NVIDIA_NIM_API_KEY||!c.GROQ_API_KEY||c.MODEL_FREE_TIER_CONFIRMED!=='true'))throw new Error('NVIDIA_NIM_API_KEY, GROQ_API_KEY and MODEL_FREE_TIER_CONFIRMED=true required; use NVIDIA NIM free endpoint and keep Groq on its free tier');
  if(c.NANOBOT_AGENT_ENABLED==='true'){
    if(!c.NANOBOT_BRIDGE_SECRET||c.NANOBOT_BRIDGE_SECRET.length<32)throw new Error('NANOBOT_BRIDGE_SECRET must contain at least 32 characters');
    const runtimeHost=new URL(c.NANOBOT_RUNTIME_URL).hostname.toLowerCase();
    if(!['localhost','127.0.0.1','::1','[::1]'].includes(runtimeHost)||!c.NANOBOT_RUNTIME_URL.startsWith('http://'))throw new Error('Nanobot runtime must use loopback HTTP only');
    if(c.INVENTORY_PROVIDER!=='fictional')throw new Error('Nanobot pilot requires fictional inventory');
    if(c.NODE_ENV==='production'||c.CHANNEL!=='telegram'||c.TELEGRAM_MODE!=='polling'||!['127.0.0.1','localhost','::1'].includes(c.HOST))throw new Error('Nanobot pilot requires a development-only private Telegram polling process bound to loopback');
    if(c.MODEL_PROVIDER!=='nvidia_groq'||c.MODEL_FREE_TIER_CONFIRMED!=='true')throw new Error('Nanobot pilot must use the confirmed NVIDIA NIM, Groq, and OpenRouter free-only chain');
    if(!c.OPENROUTER_API_KEY)throw new Error('OPENROUTER_API_KEY is required for the Nanobot pilot three-provider fallback chain');
    const pilotRoot=resolve('work/nanobot-pilot').toLowerCase()+sep;
    if(!resolve(c.DATABASE_URL.slice('sqlite:'.length)).toLowerCase().startsWith(pilotRoot)||!resolve(c.MEDIA_DIR).toLowerCase().startsWith(pilotRoot))throw new Error('Nanobot pilot database and media must stay inside work/nanobot-pilot');
  }
  if(c.INVENTORY_PROVIDER==='google'&&(!['openrouter','groq_openai'].includes(c.MODEL_PROVIDER)||c.MODEL_REAL_DATA_APPROVED!=='true'||(c.MODEL_PROVIDER==='openrouter'&&(c.OPENROUTER_MODEL.endsWith(':free')||c.OPENROUTER_MODEL==='openrouter/free'))))throw new Error('Real data requires an explicitly privacy-approved paid model');
  if(c.INVENTORY_PROVIDER==='google'&&(!c.GOOGLE_DRIVE_FOLDER_ID||!c.GOOGLE_INTEGRATION_EMAIL||!c.AUDIT_INGEST_SECRET))throw new Error('Google integration email, Drive folder and audit ingest secret required');
  if(c.NODE_ENV==='production'&&!c.DATABASE_URL.startsWith('postgres'))throw new Error('Production requires PostgreSQL');
  if(c.NODE_ENV==='production'&&c.DASHBOARD_LOGIN_RATE_LIMIT_ENABLED!=='true')throw new Error('Production requires dashboard login rate limiting');
  if(c.SPEECH_PROVIDER==='openai'&&!c.OPENAI_API_KEY)throw new Error('OPENAI_API_KEY required for speech');
  if(c.SPEECH_PROVIDER==='openai'&&c.INVENTORY_PROVIDER==='google'&&c.SPEECH_REAL_DATA_APPROVED!=='true')throw new Error('Real audio data requires explicit speech-provider privacy approval');
  if(c.LANGFUSE_ENABLED==='true'){
    if(c.NODE_ENV==='production')throw new Error('Langfuse tracing is restricted to local development and QA');
    if(!c.LANGFUSE_PUBLIC_KEY||!c.LANGFUSE_SECRET_KEY)throw new Error('LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are required when tracing is enabled');
    const host=new URL(c.LANGFUSE_BASE_URL).hostname.toLowerCase();
    if(!['localhost','127.0.0.1','::1','[::1]'].includes(host))throw new Error('Langfuse must point to a loopback self-hosted instance');
  }
  if(c.RAG_EMBEDDINGS_PROVIDER==='openrouter'&&!c.OPENROUTER_API_KEY)throw new Error('OPENROUTER_API_KEY required for embeddings');
  if(c.RAG_EMBEDDINGS_PROVIDER==='openai'&&!c.OPENAI_API_KEY)throw new Error('OPENAI_API_KEY required for embeddings');
  if(c.RAG_EMBEDDINGS_PROVIDER!=='none'&&c.INVENTORY_PROVIDER==='google'&&c.RAG_REAL_DATA_APPROVED!=='true')throw new Error('Real knowledge embeddings require privacy approval');
  if(c.RAG_REAL_DATA_APPROVED==='true'&&(!['openrouter','groq_openai'].includes(c.MODEL_PROVIDER)||c.MODEL_REAL_DATA_APPROVED!=='true'||(c.MODEL_PROVIDER==='openrouter'&&(c.OPENROUTER_MODEL.endsWith(':free')||c.OPENROUTER_MODEL==='openrouter/free'))))throw new Error('Real knowledge requires an independently privacy-approved paid conversation model');
  return {...c,RAG_EMBEDDINGS_MODEL:c.RAG_EMBEDDINGS_MODEL??(c.RAG_EMBEDDINGS_PROVIDER==='openai'?'text-embedding-3-small':'qwen/qwen3-embedding-8b')};
}
