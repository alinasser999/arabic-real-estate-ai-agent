// In-process heartbeat for the Telegram long-poll loop. Read by GET /health.
// getUpdates long-polls for up to 25s, so a healthy loop records a success at least every ~30s.
export const pollHealth:{startedAt?:number;lastOkAt?:number;lastErrorAt?:number;lastErrorCategory?:string}={};

export function pollAgeMs(now:number=Date.now()){
  const last=pollHealth.lastOkAt??pollHealth.startedAt;
  return last===undefined?undefined:now-last;
}

export function pollStalled(now:number=Date.now(),maxAgeMs=120000){
  const age=pollAgeMs(now);
  return age!==undefined&&age>maxAgeMs;
}
