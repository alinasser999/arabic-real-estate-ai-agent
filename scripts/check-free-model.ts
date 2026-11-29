import {loadConfig} from '../src/config.js';
import {FREE_MODELS} from '../src/free-model.js';

// No inventory, Telegram messages or live requests. Never print environment values.
try{
 const c=loadConfig();
 if(c.MODEL_PROVIDER!=='nvidia_groq')throw new Error();
 console.log(`Configuration ready: ${FREE_MODELS.nvidia.model} -> ${FREE_MODELS.groq.model}${c.OPENROUTER_API_KEY?` -> ${FREE_MODELS.openrouter.model}`:" (OpenRouter key absent)"}.`);
 console.log('Provider keys present. Free endpoint/account status is operator-confirmed, not independently verified. No live request made.');
}catch{
 console.error('Not ready. Set MODEL_PROVIDER=nvidia_groq, NVIDIA_NIM_API_KEY, GROQ_API_KEY and MODEL_FREE_TIER_CONFIRMED=true after confirming the NVIDIA Free Endpoint and Groq free-tier setup. Keep fictional inventory.');
 process.exitCode=1;
}
