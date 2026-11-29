import {randomUUID} from 'node:crypto';
import type {Engine} from './engine.js';
import {safeAudit,fingerprint} from './security.js';

export async function observeSheet(engine:Engine){
  const {store,tools}=engine;const rows=await tools.inventory.list();
  const prior=await store.db.query<{code:string;body:string}>('SELECT code,body FROM baselines');const old=new Map(prior.map(x=>[x.code,JSON.parse(x.body)]));
  const [initialized]=await store.db.query('SELECT value FROM settings WHERE key=?',['baseline-ready']);
  const current=new Map(rows.map(p=>[p.code,safeAudit(p)]));
  if(initialized)for(const code of new Set([...old.keys(),...current.keys()])){
    const before=old.get(code)??null,after=current.get(code)??null;
    if(fingerprint(before)!==fingerprint(after))await store.db.query('INSERT INTO changes(id,source,actor,code,before_value,after_value,observed_at,event_time) VALUES(?,?,?,?,?,?,?,?)',[randomUUID(),'manual-observed',null,code,JSON.stringify(before),JSON.stringify(after),store.now(),null]);
  }
  for(const [code,body] of current)await store.db.query('INSERT INTO baselines(code,body) VALUES(?,?) ON CONFLICT(code) DO UPDATE SET body=excluded.body',[code,JSON.stringify(body)]);
  for(const code of old.keys())if(!current.has(code))await store.db.query('DELETE FROM baselines WHERE code=?',[code]);
  await store.db.query('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['baseline-ready',String(store.now())]);
}
export async function retention(engine:Engine){
  const {store}=engine;const now=store.now();
  await store.db.query("UPDATE pending SET status='expired',payload='{}' WHERE status='pending' AND expires_at<=?",[now]);
  await store.db.query("UPDATE pending SET payload='{}' WHERE expires_at<?",[now-30*86400000]);
  await store.db.query('DELETE FROM captures WHERE expires_at<=?',[now]);
  await store.db.query('DELETE FROM sessions WHERE updated_at<?',[now-30*86400000]);
  await store.db.query('DELETE FROM dashboard_sessions WHERE expires_at<=? OR last_seen_at<=?',[now,now-30*60*1000]);
  await store.db.query('DELETE FROM dashboard_login_attempts WHERE window_started_at<? AND (blocked_until IS NULL OR blocked_until<=?)',[now-24*60*60*1000,now]);
  for(const table of ['feedback','review_findings','answer_exchanges','conversation_questions'])await store.db.query(`DELETE FROM ${table} WHERE created_at<?`,[now-30*86400000]);
  await store.db.query('DELETE FROM transcripts WHERE created_at<?',[now-30*86400000]);
  await store.db.query('DELETE FROM inbox WHERE created_at<?',[now-30*86400000]);
  await store.db.query('DELETE FROM outbox WHERE created_at<? AND status NOT IN (?,?,?)',[now-30*86400000,'queued','sending','uncertain']);
  await store.db.query('DELETE FROM audit WHERE created_at<?',[now-365*86400000]);
  await store.db.query('DELETE FROM changes WHERE observed_at<?',[now-365*86400000]);
  await store.db.query("UPDATE outbox SET status='expired' WHERE status='queued' AND created_at<?",[now-86400000]);
  // Export expiry must run even while Sheets is unavailable.
  const expiredMessages=await store.db.query<{id:string;body:string}>("SELECT id,body FROM outbox WHERE status IN ('expired','failed','cancelled','uncertain') AND created_at<?",[now-86400000]);
  for(const r of expiredMessages){const a=JSON.parse(r.body);if(['document','voice'].includes(a.media?.kind)){await engine.tools.media.remove(a.media.id);await store.db.query("UPDATE outbox SET body='{}' WHERE id=?",[r.id]);}}
  const staleExports=await store.db.query<{id:string}>('SELECT id FROM media WHERE mime IN (?,?) AND created_at<?',['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','audio/ogg',now-86400000]);
  for(const m of staleExports)await engine.tools.media.remove(m.id);
  // Image cleanup needs a current inventory so attached property photos are never mistaken for orphans.
  const referenced=new Set<string>();
  for(const r of await store.db.query<{images:string}>('SELECT images FROM captures WHERE expires_at>?',[now]))for(const id of JSON.parse(r.images))referenced.add(id);
  for(const r of await store.db.query<{payload:string}>("SELECT payload FROM pending WHERE status IN ('pending','executing','uncertain')")){const a=JSON.parse(r.payload);for(const id of a.next?.images??[])referenced.add(id);}
  for(const r of await store.db.query<{body:string}>("SELECT body FROM outbox WHERE status IN ('queued','sending','uncertain')")){const media=JSON.parse(r.body).media;if(typeof media?.id==='string')referenced.add(media.id);}
  const candidates=(await store.db.query<{id:string}>('SELECT id FROM media WHERE created_at<?',[now-86400000])).filter(m=>!referenced.has(m.id));
  // The inventory/Drive photo sweep is only needed when something could be deleted; running it every minute
  // flooded Drive with requests for unshared folders and slowed replies.
  if(!candidates.length)return;
  for(const property of await engine.tools.inventory.list()){
    for(const id of property.images)referenced.add(id);
    if(engine.tools.inventory.imagesFor)for(const id of await engine.tools.inventory.imagesFor(property.code))referenced.add(id);
  }
  for(const m of candidates)if(!referenced.has(m.id))await engine.tools.media.remove(m.id);
}
