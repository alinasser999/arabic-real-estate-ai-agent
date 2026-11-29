import {describe,it,expect} from 'vitest';
import {parse} from 'dotenv';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {loadConfig} from '../src/config.js';
import {safeError} from '../src/security.js';
import {UserError} from '../src/types.js';
describe('first-run configuration',()=>{
 it('loads the exact supplied environment template without external secrets and keeps source search disabled by default',()=>{const c=loadConfig(parse(readFileSync('.env.example')));expect(c.CHANNEL).toBe('mock');expect(c.EXTERNAL_SEARCH_SOURCES_APPROVED).toBe('false');});
 it('returns safe actionable business errors without leaking internal errors',()=>{
   expect(safeError(new UserError('استكمل السعر'))).toBe('استكمل السعر');
   expect(safeError(new Error('secret token'))).not.toContain('secret');
 });
 it('requires Nanobot to use a loopback Telegram bot, free model chain, and isolated fictional files',()=>{
   const pilot={NODE_ENV:'development',HOST:'127.0.0.1',CHANNEL:'telegram',TELEGRAM_MODE:'polling',TELEGRAM_BOT_TOKEN:'second-test-bot',
     MODEL_PROVIDER:'nvidia_groq',NVIDIA_NIM_API_KEY:'fresh-nvidia-key',GROQ_API_KEY:'fresh-groq-key',OPENROUTER_API_KEY:'fresh-openrouter-key',MODEL_FREE_TIER_CONFIRMED:'true',
     INVENTORY_PROVIDER:'fictional',DATABASE_URL:'sqlite:work/nanobot-pilot/var/leader.db',MEDIA_DIR:'work/nanobot-pilot/var/media',
     NANOBOT_AGENT_ENABLED:'true',NANOBOT_RUNTIME_URL:'http://127.0.0.1:8765',NANOBOT_BRIDGE_SECRET:'bridge-secret-'.repeat(4)};
   expect(loadConfig(pilot).NANOBOT_AGENT_ENABLED).toBe('true');
   expect(()=>loadConfig({...pilot,CHANNEL:'mock'})).toThrow();
   expect(()=>loadConfig({...pilot,HOST:'0.0.0.0'})).toThrow();
   expect(()=>loadConfig({...pilot,MODEL_PROVIDER:'openrouter'})).toThrow();
   expect(()=>loadConfig({...pilot,INVENTORY_PROVIDER:'google'})).toThrow();
   expect(()=>loadConfig({...pilot,DATABASE_URL:`sqlite:${resolve('var/leader.db')}`})).toThrow();
   const withoutOpenRouter={...pilot};delete (withoutOpenRouter as Record<string,unknown>).OPENROUTER_API_KEY;
   expect(()=>loadConfig(withoutOpenRouter)).toThrow('OPENROUTER_API_KEY is required');
 });
 it('accepts real Google data through groq_openai only with MODEL_REAL_DATA_APPROVED and keeps the openrouter rules',()=>{
   const groqReal={NODE_ENV:'development',INVENTORY_PROVIDER:'google',GOOGLE_DRIVE_FOLDER_ID:'test-drive-folder',GOOGLE_INTEGRATION_EMAIL:'bot@example.com',AUDIT_INGEST_SECRET:'audit-secret-test',
     MODEL_PROVIDER:'groq_openai',GROQ_API_KEY:'fresh-groq-key',MODEL_REAL_DATA_APPROVED:'true'};
   expect(loadConfig(groqReal).MODEL_PROVIDER).toBe('groq_openai');
   expect(()=>loadConfig({...groqReal,MODEL_REAL_DATA_APPROVED:'false'})).toThrow('Real data requires');
   expect(()=>loadConfig({...groqReal,MODEL_PROVIDER:'demo'})).toThrow('Real data requires');
   expect(loadConfig({...groqReal,RAG_REAL_DATA_APPROVED:'true'}).RAG_REAL_DATA_APPROVED).toBe('true');
   expect(()=>loadConfig({...groqReal,INVENTORY_PROVIDER:'fictional',MODEL_REAL_DATA_APPROVED:'false',RAG_REAL_DATA_APPROVED:'true'})).toThrow('Real knowledge requires');
   const paidOpenRouter={...groqReal,MODEL_PROVIDER:'openrouter',OPENROUTER_API_KEY:'fresh-openrouter-key',OPENROUTER_MODEL:'vendor/paid-model'};
   expect(loadConfig(paidOpenRouter).MODEL_PROVIDER).toBe('openrouter');
   expect(()=>loadConfig({...paidOpenRouter,OPENROUTER_MODEL:'vendor/model:free'})).toThrow('Real data requires');
   expect(()=>loadConfig({...paidOpenRouter,MODEL_REAL_DATA_APPROVED:'false'})).toThrow('Real data requires');
 });
});
