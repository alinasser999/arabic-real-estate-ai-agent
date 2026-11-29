import type {Engine} from './engine.js';
import {matchesSearchFilters,SEARCH_PAGE_SIZE,searchPropertiesSchema} from './tools.js';
import {project,redactOwnerData} from './security.js';
import {NOT_IN_SHEET} from './property-presentation.js';
import type {Channel,Employee,Inbound} from './types.js';

export async function runRequestMatches(engine:Engine){
  const {store,tools}=engine;const now=store.now();
  const [inventory,requests]=await Promise.all([
    tools.inventory.list(),
    store.db.query<{request_id:string;employee_id:string;name:string;role:Employee['role'];active:number;permissions:string;channel:Channel;user_id:string;chat_id:string;criteria:string;label:string}>(
      'SELECT r.id AS request_id,e.id AS employee_id,e.name,e.role,e.active,e.permissions,r.channel,r.user_id,r.chat_id,r.criteria,r.label FROM client_requests r JOIN employees e ON e.id=r.employee_id JOIN identities i ON i.employee_id=e.id AND i.channel=r.channel AND i.user_id=r.user_id WHERE r.active=1 AND r.expires_at>? AND e.active=1 ORDER BY r.created_at,r.id',[now])
  ]);
  let alerts=0;
  for(const request of requests){
    const parsed=searchPropertiesSchema.safeParse(JSON.parse(request.criteria));if(!parsed.success)continue;
    const matches=inventory.filter(p=>matchesSearchFilters(p,parsed.data));let sent=0;
    for(const property of matches){
      if(sent>=SEARCH_PAGE_SIZE)break;
      const inserted=await store.db.query('INSERT INTO request_matches(request_id,code,notified_at) VALUES(?,?,?) ON CONFLICT(request_id,code) DO NOTHING RETURNING code',[request.request_id,property.code,now]);
      if(!inserted.length)continue;
      const employee:Employee={id:request.employee_id,name:request.name,role:request.role,active:!!request.active,permissions:JSON.parse(request.permissions)};
      const safe=project(property,{...employee,role:'broker',permissions:[]});
      const text=redactOwnerData('🔔 في وحدة جديدة مناسبة لطلب العميل: '+String(safe.code)+' — '+String(safe.type??'عقار')+' '+(safe.area===undefined?NOT_IN_SHEET:String(safe.area)+'م')+' — '+(safe.price===undefined?NOT_IN_SHEET:String(safe.price)+' ج.م'),[property]);
      const inbound:Inbound={id:'request-'+request.request_id+'-'+property.code,channel:request.channel,userId:request.user_id,chatId:request.chat_id,chatType:'private',text:''};
      await engine.context(inbound,employee).emit({text});sent++;alerts++;
    }
  }
  return {alerts};
}
