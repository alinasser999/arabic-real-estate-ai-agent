import Fastify from 'fastify';
import {pollHealth,pollAgeMs,pollStalled} from './health.js';
import {z} from 'zod';
import type {Engine} from './engine.js';
import type {Config} from './config.js';
import {normalizeTelegram,validSecret} from './telegram.js';
import {randomUUID} from 'node:crypto';
import {safeError,sanitize} from './security.js';
import {AdminAuth} from './admin-auth.js';
import {ADMIN_CSS,ADMIN_HTML,ADMIN_JS} from './admin-ui.js';
import {UserError} from './types.js';
import {AdminService} from './admin-service.js';
import {AdminWorkflows} from './admin-workflows.js';
import {BridgeReplayGuard,bridgeHeaders} from './nanobot-bridge.js';
import {CARD_FIELD_KEYS,REQUIRABLE_FIELD_KEYS} from './property-presentation.js';

const adminCookie='leader_admin';
function cookieValue(request:any,name:string){
  const header=String(request.headers.cookie??'');
  for(const item of header.split(';')){const [key,...value]=item.trim().split('=');if(key===name)return value.join('=');}
  return undefined;
}
function headerString(value:string|string[]|undefined){return Array.isArray(value)?value[0]:value;}
function sameOrigin(request:any,production:boolean){
  const origin=request.headers.origin;const host=request.headers.host;
  if(typeof origin!=='string'||typeof host!=='string')return false;
  try{const parsed=new URL(origin);return parsed.host.toLowerCase()===host.toLowerCase()&&(!production||parsed.protocol==='https:');}catch{return false;}
}
function adminError(reply:any,error:unknown,status=400){
  if(error instanceof UserError)return reply.code(status).send({error:error.message});
  return reply.code(500).send({error:'تعذر تنفيذ الطلب.'});
}
function isLoopbackAddress(value:string){const ip=value.toLowerCase().replace(/^::ffff:/,'');return ip==='127.0.0.1'||ip==='::1';}

export function createServer(engine:Engine,c:Config){
  const server=Fastify({logger:false,bodyLimit:1024*1024,requestTimeout:15000});
  const nanobotReplayGuard=new BridgeReplayGuard();
  const adminAuth=new AdminAuth(engine.store,c.DASHBOARD_LOGIN_RATE_LIMIT_ENABLED==='true');
  const adminService=new AdminService(engine.store,engine.tools);
  const adminWorkflows=new AdminWorkflows(engine.store,engine.model,engine.tools);
  engine.tools.workflowRuntime=adminWorkflows;
  const secureCookie=c.NODE_ENV==='production';
  const getAdminSession=async(request:any,reply:any,mutating=false)=>{
    if(mutating&&!sameOrigin(request,secureCookie)){reply.code(403).send({error:'مصدر الطلب غير مسموح.'});return null;}
    const session=await adminAuth.resolve(cookieValue(request,adminCookie));
    if(!session){reply.code(401).send({error:'سجّل الدخول بحساب الإدارة.'});return null;}
    if(session.forcePasswordChange){reply.code(428).send({error:'غيّر كلمة المرور المؤقتة أولًا.'});return null;}
    if(mutating&&!adminAuth.verifyCsrf(session,headerString(request.headers['x-csrf-token']))){reply.code(403).send({error:'تعذر التحقق من الطلب؛ حدّث الصفحة.'});return null;}
    return session;
  };
  server.addHook('onSend',async(request,reply,payload)=>{
    if(request.url.startsWith('/admin')){
      reply.header('Cache-Control','no-store');reply.header('X-Content-Type-Options','nosniff');reply.header('Referrer-Policy','no-referrer');
      reply.header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'");
    }
    return payload;
  });
  server.get('/admin',async(_request,reply)=>reply.type('text/html; charset=utf-8').send(ADMIN_HTML));
  server.get('/admin/app.js',async(_request,reply)=>reply.type('application/javascript; charset=utf-8').send(ADMIN_JS));
  server.get('/admin/style.css',async(_request,reply)=>reply.type('text/css; charset=utf-8').send(ADMIN_CSS));
  server.post('/admin/api/auth/login',async(request,reply)=>{
    if(!sameOrigin(request,secureCookie))return reply.code(403).send({error:'مصدر الطلب غير مسموح.'});
    const body=z.object({email:z.string().trim().email().max(254),password:z.string().min(1).max(256)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'بيانات الدخول غير صحيحة.'});
    try{
      const result=await adminAuth.login(body.data.email,body.data.password,request.ip);
      reply.header('Set-Cookie',`${adminCookie}=${result.token}; ${adminAuth.cookieOptions(secureCookie)}`);
      return {employee:result.employee,csrf:result.csrf,forcePasswordChange:result.forcePasswordChange,expiresAt:result.expiresAt};
    }catch(error){return adminError(reply,error,error instanceof UserError?(error.message.startsWith('محاولات كثيرة')?429:401):500);}
  });
  server.get('/admin/api/auth/session',async(request,reply)=>{
    const session=await adminAuth.resolve(cookieValue(request,adminCookie));
    if(!session)return {authenticated:false};
    return {authenticated:true,employee:{id:session.employee.id,name:session.employee.name,role:session.employee.role},csrf:session.csrf,forcePasswordChange:session.forcePasswordChange,expiresAt:session.expiresAt};
  });
  server.post('/admin/api/auth/password',async(request,reply)=>{
    if(!sameOrigin(request,secureCookie))return reply.code(403).send({error:'مصدر الطلب غير مسموح.'});
    const token=cookieValue(request,adminCookie);const session=await adminAuth.resolve(token);
    if(!session)return reply.code(401).send({error:'انتهت جلسة الإدارة؛ سجّل الدخول مرة أخرى.'});
    if(!adminAuth.verifyCsrf(session,headerString(request.headers['x-csrf-token'])))return reply.code(403).send({error:'تعذر التحقق من الطلب؛ حدّث الصفحة.'});
    const body=z.object({currentPassword:z.string().min(1).max(256),newPassword:z.string().min(12).max(256)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'كلمة المرور الجديدة يجب أن تكون من 12 إلى 256 حرفًا.'});
    try{await adminAuth.changePassword(token!,body.data.currentPassword,body.data.newPassword);return {ok:true};}catch(error){return adminError(reply,error,error instanceof UserError?400:500);}
  });
  server.post('/admin/api/auth/logout',async(request,reply)=>{
    if(!sameOrigin(request,secureCookie))return reply.code(403).send({error:'مصدر الطلب غير مسموح.'});
    const token=cookieValue(request,adminCookie);const session=await adminAuth.resolve(token);
    if(session&&!adminAuth.verifyCsrf(session,headerString(request.headers['x-csrf-token'])))return reply.code(403).send({error:'تعذر التحقق من الطلب؛ حدّث الصفحة.'});
    await adminAuth.logout(token);reply.header('Set-Cookie',`${adminCookie}=; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=0${secureCookie?'; Secure':''}`);return {ok:true};
  });
  server.get('/admin/api/employees',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminService.employees();}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/enrollments',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminService.enrollments();}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/enrollments/accept',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const body=z.object({telegramUserId:z.string().regex(/^\d{1,20}$/),name:z.string().trim().min(1).max(100),role:z.enum(['director','deputy','hr','broker']),verifiedOutsideChannel:z.literal(true)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'أدخل اسم الموظف واختر دوره، وأكد أنك تعرف الشخص قبل القبول.'});
    try{const {verifiedOutsideChannel:_verified,...accept}=body.data;return await adminService.acceptEnrollment(session.employee,accept);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/enrollments/:telegramUserId/reject',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {telegramUserId:string};
    if(!/^\d{1,20}$/.test(params.telegramUserId))return reply.code(400).send({error:'طلب الرفض غير صالح.'});
    try{return await adminService.rejectEnrollment(session.employee,params.telegramUserId);}catch(error){return adminError(reply,error);}
  });
  // The bot username is fetched once from Telegram and cached; the guide still works without it.
  let botUsernameCache:string|undefined;
  server.get('/admin/api/bot-info',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    if(c.CHANNEL==='telegram'&&c.TELEGRAM_BOT_TOKEN&&!botUsernameCache){
      try{const res=await fetch(`https://api.telegram.org/bot${c.TELEGRAM_BOT_TOKEN}/getMe`,{signal:AbortSignal.timeout(10000)});const data:any=await res.json();const name=String(data?.result?.username??'');if(data?.ok&&/^\w{5,64}$/.test(name))botUsernameCache=name;}catch{/* Optional link; a later request retries. */}
    }
    return {username:botUsernameCache??null};
  });
  server.post('/admin/api/employees',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const body=z.object({employeeId:z.string().min(1).max(80).optional(),name:z.string().min(1).max(100),role:z.enum(['director','deputy','hr','broker']),telegramUserId:z.string().regex(/^\d+$/),verifiedOutsideChannel:z.literal(true)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'أدخل بيانات الموظف ومعرف Telegram، وأكد التحقق من هويته خارج البوت.'});
    const employeeId=body.data.employeeId?.trim()||`emp-${body.data.telegramUserId}`;
    try{const {verifiedOutsideChannel:_verified,...employee}=body.data;return await adminService.call(session.employee,'propose_employee_enrollment',{...employee,employeeId},'تم التحقق من هوية الموظف خارج Telegram.');}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/employees/:employeeId/role',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {employeeId:string};const body=z.object({role:z.enum(['director','deputy','hr','broker'])}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'الدور المطلوب غير صالح.'});
    try{return await adminService.call(session.employee,'propose_employee_role',{employeeId:params.employeeId,...body.data});}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/employees/:employeeId/permissions',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {employeeId:string};const body=z.object({permissions:z.array(z.enum(['contacts.read'])).max(1)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'الصلاحيات المطلوبة غير صالحة.'});
    try{return await adminService.call(session.employee,'propose_employee_permissions',{employeeId:params.employeeId,...body.data});}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/employees/:employeeId/disable',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {employeeId:string};
    try{return await adminService.call(session.employee,'propose_employee_disable',{employeeId:params.employeeId});}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/employees/:employeeId/enable',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {employeeId:string};
    try{return await adminService.enableEmployee(session.employee,params.employeeId);}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/data-quality',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return {report:await adminService.dataQuality(session.employee)};}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/schedules',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminService.schedules(session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/schedules/:id/cancel',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {id:string};const body=z.object({}).strict().safeParse(request.body??{});
    if(!body.success)return reply.code(400).send({error:'طلب الإلغاء غير صالح.'});
    try{return await adminService.cancelSchedule(session.employee,params.id);}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/client-requests',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminService.clientRequests(session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/client-requests/:id/cancel',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {id:string};const body=z.object({}).strict().safeParse(request.body??{});
    if(!body.success)return reply.code(400).send({error:'طلب الإلغاء غير صالح.'});
    try{return await adminService.cancelClientRequest(session.employee,params.id);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/confirm',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const body=z.object({pendingId:z.string().uuid()}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'رقم التأكيد غير صالح.'});
    try{return await adminService.confirm(session.employee,body.data.pendingId);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/cancel',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const body=z.object({pendingId:z.string().uuid()}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'رقم الطلب غير صالح.'});
    try{return await adminService.cancel(session.employee,body.data.pendingId);}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/memory',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminService.memory(session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/memory',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const body=z.object({value:z.string().min(1).max(2000),scope:z.enum(['personal','global']).optional()}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'نص التفضيل أو القاعدة غير صالح.'});
    try{return await adminService.call(session.employee,'update_personal_memory',body.data,body.data.scope==='global'?'عام للشركة':'');}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/memory/undo',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const body=z.object({scope:z.enum(['personal','global']).optional()}).strict().safeParse(request.body??{});
    if(!body.success)return reply.code(400).send({error:'النطاق غير صالح.'});
    try{return await adminService.call(session.employee,'undo_personal_memory',body.data,body.data.scope==='global'?'تراجع عام للشركة':'');}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/field-policy',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminService.fieldPolicies(session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/field-policy',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const body=z.object({field:z.enum(REQUIRABLE_FIELD_KEYS),required:z.boolean(),project:z.string().optional(),type:z.string().optional(),transaction:z.enum(['sale','rent']).optional()}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'قاعدة الحقل غير صالحة.'});
    try{return await adminService.call(session.employee,'update_field_policy',body.data);}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/card-fields',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminService.cardFields(session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/card-fields',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const body=z.object({hidden:z.array(z.string().refine(key=>CARD_FIELD_KEYS.has(key),'مفتاح حقل غير معروف.')).max(50)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'قائمة الحقول غير صالحة.'});
    try{return await adminService.setCardFields(session.employee,body.data.hidden);}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/knowledge',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminService.knowledge(session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/knowledge',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    try{return await adminService.call(session.employee,'propose_knowledge_document',request.body);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/knowledge/:id/revoke',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {id:string};
    try{return await adminService.call(session.employee,'propose_knowledge_revoke',{id:params.id});}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/audit',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    const timestamp=z.string().regex(/^\d{1,16}(\.\d{1,6})?$/);
    const query=z.object({
      from:timestamp.optional(),
      to:timestamp.optional(),
      fromDay:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      toDay:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      period:z.enum(['today','yesterday','7d','30d']).optional(),
      employeeId:z.string().max(80).optional(),
      action:z.enum(['add','edit','delete']).optional(),
      kind:z.enum(['units','price','permissions','privacy','reports','knowledge','other']).optional(),
      code:z.string().max(40).optional(),
      status:z.enum(['done','failed','uncertain','pending','cancelled','expired','problem']).optional(),
      technical:z.enum(['0','1']).optional(),
      cursor:z.string().regex(/^\d{1,6}$/).optional()
    }).strict().safeParse(request.query);
    if(!query.success)return reply.code(400).send({error:'فلتر السجل غير صالح.'});
    const q=query.data;
    try{return await adminService.audit(session.employee,{
      from:q.from===undefined?undefined:Number(q.from),
      to:q.to===undefined?undefined:Number(q.to),
      fromDay:q.fromDay,toDay:q.toDay,period:q.period,
      employeeId:q.employeeId||undefined,
      action:q.action,category:q.kind,
      code:q.code||undefined,
      status:q.status,
      technical:q.technical==='1',
      cursor:q.cursor===undefined?0:Number(q.cursor)
    });}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/audit/:id',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    const params=request.params as {id:string};
    try{return await adminService.auditItemDetails(session.employee,params.id);}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/reply-quality',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminService.replyQuality(session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/reply-quality/:kind/:id',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=z.object({kind:z.enum(['feedback','judge']),id:z.string().min(1).max(180)}).safeParse(request.params);
    const body=z.object({action:z.enum(['reviewed','example']),tool:z.string().max(100).optional(),args:z.unknown().optional()}).strict().safeParse(request.body);
    if(!params.success||!body.success)return reply.code(400).send({error:'طلب المراجعة غير صالح.'});
    try{return await adminService.reviewReply(session.employee,params.data.kind,params.data.id,body.data.action,body.data.tool,body.data.args);}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/transcripts',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    const query=z.object({employeeId:z.string().min(1).max(80),channel:z.enum(['telegram','mock','whatsapp']),before:z.string().regex(/^\d{1,16}(\.\d{1,20})?$/).optional()}).strict().safeParse(request.query);
    if(!query.success)return reply.code(400).send({error:'حدد الموظف والقناة.'});
    try{return await adminService.transcript(session.employee,query.data.employeeId,query.data.channel,query.data.before===undefined?undefined:Number(query.data.before));}catch(error){return adminError(reply,error);}
  });
  server.get('/admin/api/workflows',async(request,reply)=>{
    const session=await getAdminSession(request,reply);if(!session)return;
    try{return await adminWorkflows.list(session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/workflows/draft',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const body=z.object({description:z.string().min(8).max(1200)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'اكتب وصفًا واضحًا للأمر المركب.'});
    try{return await adminWorkflows.draft(body.data.description,session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/workflows/:id/test',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {id:string};const body=z.object({}).strict().safeParse(request.body??{});
    if(!body.success)return reply.code(400).send({error:'طلب الاختبار غير صالح.'});
    try{return await adminWorkflows.test(params.id,session.employee);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/workflows/:id/publish',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {id:string};const body=z.object({confirm:z.literal(true)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'تأكيد النشر مطلوب.'});
    try{return await adminWorkflows.publish(params.id,session.employee,body.data.confirm);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/workflows/:id/revoke',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {id:string};const body=z.object({confirm:z.literal(true)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'تأكيد الإيقاف مطلوب.'});
    try{return await adminWorkflows.revoke(params.id,session.employee,body.data.confirm);}catch(error){return adminError(reply,error);}
  });
  server.post('/admin/api/workflows/:id/rollback',async(request,reply)=>{
    const session=await getAdminSession(request,reply,true);if(!session)return;
    const params=request.params as {id:string};const body=z.object({version:z.number().int().positive(),confirm:z.literal(true)}).strict().safeParse(request.body);
    if(!body.success)return reply.code(400).send({error:'رقم النسخة وتأكيد الاسترجاع مطلوبان.'});
    try{return await adminWorkflows.rollback(params.id,body.data.version,session.employee,body.data.confirm);}catch(error){return adminError(reply,error);}
  });
  server.get('/health',async(_request,reply)=>{
    const polling=c.CHANNEL==='telegram'&&c.TELEGRAM_MODE==='polling';
    const stalled=polling&&pollStalled();
    const age=pollAgeMs();
    const body={status:stalled?'degraded':'ok',inventory:c.INVENTORY_PROVIDER,channel:c.CHANNEL,whatsapp:'pending',
      ...(polling?{telegramPoll:{lastOkAgeSeconds:age===undefined?null:Math.round(age/1000),lastErrorCategory:pollHealth.lastErrorCategory??null}}:{})};
    return reply.code(stalled?503:200).send(body);
  });
  const bridgePath=(request:any,reply:any,path:string)=>{
    if(c.NANOBOT_AGENT_ENABLED!=='true')return reply.code(404).send({error:'not-found'});
    if(!isLoopbackAddress(String(request.ip??'')))return reply.code(403).send({error:'forbidden'});
    if(!nanobotReplayGuard.verify(c.NANOBOT_BRIDGE_SECRET??'','POST',path,request.headers,request.body))return reply.code(401).send({error:'unauthorized'});
    return null;
  };
  const signedBridgeResponse=(reply:any,path:string,body:unknown)=>{
    for(const [name,value] of Object.entries(bridgeHeaders(c.NANOBOT_BRIDGE_SECRET??'','RESPONSE',path,body)))reply.header(name,value);
    return reply.code(200).send(body);
  };
  server.post('/internal/nanobot/complete',async(request,reply)=>{
    const path='/internal/nanobot/complete';const rejected=bridgePath(request,reply,path);if(rejected)return rejected;
    const parsed=z.object({turnId:z.string().uuid(),messages:z.array(z.unknown()).min(1).max(80),requiredTool:z.string().regex(/^[a-z][a-z0-9_]{0,100}$/).optional()}).strict().safeParse(request.body);
    if(!parsed.success)return signedBridgeResponse(reply,path,{error:'invalid-completion'});
    try{return signedBridgeResponse(reply,path,await engine.completeNanobotTurn(parsed.data));}
    catch(error){return signedBridgeResponse(reply,path,{error:safeError(error)});}
  });
  server.post('/internal/nanobot/tools',async(request,reply)=>{
    const path='/internal/nanobot/tools';const rejected=bridgePath(request,reply,path);if(rejected)return rejected;
    const parsed=z.object({turnId:z.string().uuid(),action:z.string().regex(/^[a-z][a-z0-9_]{0,100}$/),arguments:z.record(z.string(),z.unknown())}).strict().safeParse(request.body);
    if(!parsed.success)return signedBridgeResponse(reply,path,{error:'invalid-tool-request'});
    try{return signedBridgeResponse(reply,path,await engine.executeNanobotTool(parsed.data));}
    catch(error){return signedBridgeResponse(reply,path,{error:safeError(error)});}
  });
  server.post('/webhooks/telegram',async(req,reply)=>{
    if(c.CHANNEL!=='telegram'||c.TELEGRAM_MODE!=='webhook')return reply.code(404).send();
    if(!validSecret(req.headers['x-telegram-bot-api-secret-token'],c.TELEGRAM_WEBHOOK_SECRET??''))return reply.code(401).send({error:'unauthorized'});
    const input=normalizeTelegram(req.body);if(input)await engine.store.accept(input);
    const callback=(req.body as {callback_query?:{id?:unknown}})?.callback_query;
    if(input?.callback!==undefined&&typeof callback?.id==='string')return {method:'answerCallbackQuery',callback_query_id:callback.id};
    return {ok:true};
  });
  const auditInput=z.object({eventId:z.string().min(10).max(150),code:z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),actorEmail:z.string().email().optional(),occurredAt:z.number().positive(),fields:z.array(z.string().max(100)).max(100),singleCell:z.boolean()}).strict();
  server.post('/webhooks/sheet-edits',async(req,reply)=>{
    if(!validSecret(req.headers['x-leader-audit-secret'],c.AUDIT_INGEST_SECRET??''))return reply.code(401).send({error:'unauthorized'});
    const parsed=auditInput.safeParse(req.body);if(!parsed.success)return reply.code(400).send({error:'invalid-event'});
    const a=parsed.data;
    const actor=a.actorEmail?(await engine.store.db.query<{value:string}>('SELECT value FROM settings WHERE key=?',[`google-identity:${a.actorEmail.toLowerCase()}`]))[0]?.value:null;
    await engine.store.db.query('INSERT INTO changes(id,source,actor,code,before_value,after_value,observed_at,event_time) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',[`manual:${a.eventId}`,'manual',actor??null,a.code,'{}',JSON.stringify({fields:a.fields.map(sanitize),singleCell:a.singleCell}),Date.now(),a.occurredAt]);
    await engine.store.db.query('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['manual-last-event',String(Date.now())]);
    return {ok:true};
  });
  server.setErrorHandler((_error,_request,reply)=>{reply.code(500).send({error:'تعذر تنفيذ الطلب.'});});
  return server;
}
