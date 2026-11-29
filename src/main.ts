import {loadConfig} from './config.js';
import {createRuntime} from './runtime.js';
import {createServer} from './server.js';
import {normalizeTelegram,TelegramAdapter} from './telegram.js';
import {observeSheet,retention} from './maintenance.js';
import {runDueDailyReview,runDueReports} from './scheduled-reports.js';
import {runRequestMatches} from './client-requests.js';
import {pollHealth} from './health.js';

async function main(){
  const c=loadConfig();const rt=await createRuntime(c);const server=createServer(rt.engine,c);
  const tg=c.CHANNEL==='telegram'?rt.providers.get('telegram') as TelegramAdapter:undefined;
  try{
    if(tg){
      if(c.TELEGRAM_MODE==='webhook')await tg.api('setWebhook',{url:`${c.PUBLIC_BASE_URL!.replace(/\/$/,'')}/webhooks/telegram`,secret_token:c.TELEGRAM_WEBHOOK_SECRET,allowed_updates:['message','callback_query'],drop_pending_updates:false});
      // A Telegram outage must not take the dashboard down; polling below keeps retrying.
      else await tg.api('deleteWebhook',{drop_pending_updates:false}).catch(()=>console.error('telegram-delete-webhook-failed; polling will retry'));
    }
    await server.listen({host:c.HOST,port:c.PORT});
  }catch(error){await server.close().catch(()=>{});await rt.close();throw error;}
  // Keep the sheet value index and static example embeddings warm so a restart or a sheet edit never puts the rebuild on an employee's message.
  const warm=()=>void rt.engine.tools.warm().catch(()=>{});warm();
  const warmer=setInterval(warm,120000);warmer.unref();
  let stopping=false;let inputBusy=false;let outputBusy=false;let maintenanceBusy=false;let reviewBusy=false;
  const worker=setInterval(()=>{if(inputBusy||stopping||maintenanceBusy)return;inputBusy=true;void rt.engine.drainInbox().catch(()=>console.error('inbox-failed; inspect persisted status')).finally(()=>{inputBusy=false;});},250);
  const sender=setInterval(()=>{if(outputBusy||stopping)return;outputBusy=true;void rt.engine.drainOutbox(5).catch(()=>console.error('outbox-failed; inspect persisted status')).finally(()=>{outputBusy=false;});},250);
  const maintenance=setInterval(()=>{if(inputBusy||maintenanceBusy||stopping)return;maintenanceBusy=true;void (async()=>{try{await retention(rt.engine);await runDueReports(rt.engine);await runRequestMatches(rt.engine);if(c.INVENTORY_PROVIDER==='google')await observeSheet(rt.engine);}catch{console.error('maintenance-failed; change-report coverage may be incomplete');}finally{maintenanceBusy=false;}})();},60000);
  const dailyReview=setInterval(()=>{if(stopping||reviewBusy)return;reviewBusy=true;void runDueDailyReview(rt.engine).catch(()=>console.error('daily-review-failed')).finally(()=>{reviewBusy=false;});},60000);
  console.log(`Acme agent ready: ${c.CHANNEL}/${c.INVENTORY_PROVIDER}/${c.MODEL_PROVIDER}; no WhatsApp delivery enabled`);
  const shutdown=async()=>{if(stopping)return;stopping=true;clearInterval(worker);clearInterval(sender);clearInterval(maintenance);clearInterval(dailyReview);await server.close();while(inputBusy||outputBusy||maintenanceBusy||reviewBusy)await new Promise(r=>setTimeout(r,50));await rt.close();};
  process.once('SIGINT',()=>void shutdown());process.once('SIGTERM',()=>void shutdown());
  if(c.CHANNEL==='telegram'){
    if(c.TELEGRAM_MODE==='polling'){
      let offset=Number((await rt.db.query<{value:string}>('SELECT value FROM settings WHERE key=?',['telegram-offset']))[0]?.value??0);
      pollHealth.startedAt=Date.now();
      while(!stopping){try{
        const updates=await tg!.api('getUpdates',{offset,timeout:25,allowed_updates:['message','callback_query']});
        for(const update of updates){const inbound=normalizeTelegram(update);if(inbound)await rt.store.accept(inbound);if(update.callback_query?.id)await tg!.api('answerCallbackQuery',{callback_query_id:update.callback_query.id}).catch(()=>{});offset=Math.max(offset,update.update_id+1);await rt.db.query('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['telegram-offset',String(offset)]);}
        pollHealth.lastOkAt=Date.now();
      }catch(error){if(!stopping){const category=error instanceof Error&&/^telegram-(?:api-\d{3}|transport-failure|invalid-response)$/.test(error.message)?error.message:'telegram-poll-error';pollHealth.lastErrorAt=Date.now();pollHealth.lastErrorCategory=category;console.error(`telegram-poll-failed: ${category}`);await new Promise(r=>setTimeout(r,3000));}}}
    }
  }
}
main().catch((error)=>{
  const message=error instanceof Error?error.message:'';
  if(message.startsWith('Worker lock exists.')||message==='another-worker-active')console.error('Startup failed: another worker holds the database lock. Stop the other worker or use a separate database. Secrets are not logged.');
  else console.error('Startup failed. Check configuration and operator runbook; secrets are not logged.');
  process.exitCode=1;
});
