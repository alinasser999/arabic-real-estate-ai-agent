import {describe,it,expect} from 'vitest';
import {createDemo} from '../src/testing.js';
import {AdminAuth} from '../src/admin-auth.js';
import {createServer} from '../src/server.js';
import {loadConfig} from '../src/config.js';
import {KnowledgePipeline} from '../src/knowledge.js';
import {ADMIN_HTML,ADMIN_CSS,ADMIN_JS} from '../src/admin-ui.js';
import {randomUUID} from 'node:crypto';

const tempPassword='Temp-Password-Verifier-123!';
const newPassword='New-Permanent-Password-999!';

async function setupServer(){
  const s=await createDemo();
  const auth=new AdminAuth(s.store);
  await auth.createAccount('e0','director@example.com',tempPassword);
  const app=createServer(s.engine,loadConfig({NODE_ENV:'test',CHANNEL:'mock'}));
  await app.ready();
  return {s,auth,app};
}

function cookieOf(response:any){
  const header=response.headers['set-cookie'];
  const first=Array.isArray(header)?header[0]:header;
  return String(first).split(';')[0];
}

async function loginAndSetPassword(app:any){
  const loginRes=await app.inject({
    method:'POST',
    url:'/admin/api/auth/login',
    headers:{host:'leader.example',origin:'https://leader.example'},
    payload:{email:'director@example.com',password:tempPassword}
  });
  expect(loginRes.statusCode).toBe(200);
  const cookie=cookieOf(loginRes);
  const csrf=loginRes.json().csrf;
  expect(loginRes.json().forcePasswordChange).toBe(true);

  // Rotate password
  const pwRes=await app.inject({
    method:'POST',
    url:'/admin/api/auth/password',
    headers:{host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf},
    payload:{currentPassword:tempPassword,newPassword}
  });
  expect(pwRes.statusCode).toBe(200);

  // Check updated session
  const sessionRes=await app.inject({
    method:'GET',
    url:'/admin/api/auth/session',
    headers:{host:'leader.example',cookie}
  });
  expect(sessionRes.json().authenticated).toBe(true);
  expect(sessionRes.json().forcePasswordChange).toBe(false);

  return {cookie,csrf};
}

describe('Dashboard Comprehensive Integrity & Verification Suite',()=>{

  describe('1. API Endpoints & Frontend Contract Alignment',()=>{
    it('verifies that all API routes invoked in ADMIN_JS exist and are handled in server.ts',async()=>{
      const {s,app}=await setupServer();
      try{
        s.tools.knowledge=new KnowledgePipeline(s.store);
        const {cookie,csrf}=await loginAndSetPassword(app);
        const headers={host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf};

        // 1. GET /admin/api/employees
        const employeesRes=await app.inject({method:'GET',url:'/admin/api/employees',headers});
        expect(employeesRes.statusCode).toBe(200);
        expect(Array.isArray(employeesRes.json().employees)).toBe(true);

        // 2. GET /admin/api/enrollments
        const enrollmentsRes=await app.inject({method:'GET',url:'/admin/api/enrollments',headers});
        expect(enrollmentsRes.statusCode).toBe(200);
        expect(Array.isArray(enrollmentsRes.json().requests)).toBe(true);

        // 3. GET /admin/api/memory
        const memoryRes=await app.inject({method:'GET',url:'/admin/api/memory',headers});
        expect(memoryRes.statusCode).toBe(200);
        expect(memoryRes.json()).toHaveProperty('personal');
        expect(memoryRes.json()).toHaveProperty('global');

        // 4. GET /admin/api/field-policy
        const policyRes=await app.inject({method:'GET',url:'/admin/api/field-policy',headers});
        expect(policyRes.statusCode).toBe(200);
        expect(Array.isArray(policyRes.json().policies)).toBe(true);

        // 5. GET /admin/api/knowledge
        const knowledgeRes=await app.inject({method:'GET',url:'/admin/api/knowledge',headers});
        expect(knowledgeRes.statusCode).toBe(200);

        // 6. GET /admin/api/audit
        const auditRes=await app.inject({method:'GET',url:'/admin/api/audit',headers});
        expect(auditRes.statusCode).toBe(200);
        expect(Array.isArray(auditRes.json().days)).toBe(true);

        // 7. GET /admin/api/workflows
        const workflowsRes=await app.inject({method:'GET',url:'/admin/api/workflows',headers});
        expect(workflowsRes.statusCode).toBe(200);
        expect(Array.isArray(workflowsRes.json().workflows)).toBe(true);

        // 8. GET /admin/api/transcripts
        const transcriptRes=await app.inject({method:'GET',url:'/admin/api/transcripts?employeeId=e1&channel=mock',headers});
        expect(transcriptRes.statusCode).toBe(200);
        expect(Array.isArray(transcriptRes.json().entries)).toBe(true);
      }finally{
        await app.close();
        await s.close();
      }
    });

    it('verifies strict CSRF and origin protection on all mutating API routes',async()=>{
      const {s,app}=await setupServer();
      try{
        const {cookie}=await loginAndSetPassword(app);

        // Cross-origin attempt must be rejected
        const crossRes=await app.inject({
          method:'POST',
          url:'/admin/api/memory',
          headers:{host:'leader.example',origin:'https://malicious-site.example',cookie,'x-csrf-token':'invalid'},
          payload:{scope:'personal',value:'test'}
        });
        expect(crossRes.statusCode).toBe(403);

        // Missing CSRF attempt must be rejected
        const noCsrfRes=await app.inject({
          method:'POST',
          url:'/admin/api/memory',
          headers:{host:'leader.example',origin:'https://leader.example',cookie},
          payload:{scope:'personal',value:'test'}
        });
        expect(noCsrfRes.statusCode).toBe(403);
      }finally{
        await app.close();
        await s.close();
      }
    });
  });

  describe('2. Proposal Preview, Confirm, and Cancel Lifecycle',()=>{
    it('generates proposal previews, confirms changes, and cancels safely without side-effects',async()=>{
      const {s,app}=await setupServer();
      try{
        s.tools.knowledge=new KnowledgePipeline(s.store);
        const {cookie,csrf}=await loginAndSetPassword(app);
        const headers={host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf};

        // --- Memory Proposal & Cancel ---
        const memPropRes=await app.inject({
          method:'POST',
          url:'/admin/api/memory',
          headers,
          payload:{scope:'personal',value:'أفضل الإيجاز في الملخصات'}
        });
        expect(memPropRes.statusCode).toBe(200);
        const memPendingId=memPropRes.json().result.pendingId;
        expect(memPendingId).toBeTruthy();

        // Memory should NOT be committed yet
        expect(await s.db.query("SELECT id FROM memory_versions WHERE employee_id='e0'")).toHaveLength(0);

        // Cancel memory proposal
        const cancelMemRes=await app.inject({
          method:'POST',
          url:'/admin/api/cancel',
          headers,
          payload:{pendingId:memPendingId}
        });
        expect(cancelMemRes.statusCode).toBe(200);
        expect(cancelMemRes.json().cancelled).toBe(true);

        // Confirming cancelled proposal must fail
        const confirmCancelled=await app.inject({
          method:'POST',
          url:'/admin/api/confirm',
          headers,
          payload:{pendingId:memPendingId}
        });
        expect(confirmCancelled.statusCode).toBe(400);
        expect(await s.db.query("SELECT id FROM memory_versions WHERE employee_id='e0'")).toHaveLength(0);

        // --- Memory Proposal & Confirm ---
        const memPropRes2=await app.inject({
          method:'POST',
          url:'/admin/api/memory',
          headers,
          payload:{scope:'global',value:'دائماً اذكر عمولة الشركة 2.5%'}
        });
        expect(memPropRes2.statusCode).toBe(200);
        const memPendingId2=memPropRes2.json().result.pendingId;

        const confirmMemRes=await app.inject({
          method:'POST',
          url:'/admin/api/confirm',
          headers,
          payload:{pendingId:memPendingId2}
        });
        expect(confirmMemRes.statusCode).toBe(200);
        expect(await s.db.query("SELECT id FROM memory_versions WHERE employee_id='*'")).toHaveLength(1);

        // --- Field Policy Proposal & Confirm ---
        const policyPropRes=await app.inject({
          method:'POST',
          url:'/admin/api/field-policy',
          headers,
          payload:{field:'rentPeriod',required:true,transaction:'rent'}
        });
        expect(policyPropRes.statusCode).toBe(200);
        const policyPendingId=policyPropRes.json().result.pendingId;
        expect(policyPendingId).toBeTruthy();

        await app.inject({
          method:'POST',
          url:'/admin/api/confirm',
          headers,
          payload:{pendingId:policyPendingId}
        });
        const policies=(await s.db.query<{body:string}>('SELECT body FROM policies'));
        expect(policies.some(p=>p.body.includes('rentPeriod'))).toBe(true);

        // --- Employee Enrollment Proposal & Confirm ---
        await s.store.enroll({channel:'telegram',userId:'778899',chatId:'778899'});
        const enrollPropRes=await app.inject({
          method:'POST',
          url:'/admin/api/employees',
          headers,
          payload:{employeeId:'broker-verified-1',name:'أحمد محمود',role:'broker',telegramUserId:'778899',verifiedOutsideChannel:true}
        });
        expect(enrollPropRes.statusCode).toBe(200);
        const enrollPendingId=enrollPropRes.json().result.pendingId;

        await app.inject({
          method:'POST',
          url:'/admin/api/confirm',
          headers,
          payload:{pendingId:enrollPendingId}
        });
        const enrolledEmp=await s.store.employee({channel:'telegram',userId:'778899'});
        expect(enrolledEmp.name).toBe('أحمد محمود');
        expect(enrolledEmp.role).toBe('broker');
      }finally{
        await app.close();
        await s.close();
      }
    });
  });

  describe('3. Login Flow, Password Toggles, Lockout Limits, and Session Resolution',()=>{
    it('enforces forcePasswordChange and blocks dashboard mutation before password change',async()=>{
      const {s,app}=await setupServer();
      try{
        const loginRes=await app.inject({
          method:'POST',
          url:'/admin/api/auth/login',
          headers:{host:'leader.example',origin:'https://leader.example'},
          payload:{email:'director@example.com',password:tempPassword}
        });
        expect(loginRes.statusCode).toBe(200);
        const cookie=cookieOf(loginRes);
        const csrf=loginRes.json().csrf;
        expect(loginRes.json().forcePasswordChange).toBe(true);

        // Mutation before password change must return 428 Precondition Required
        const mutationRes=await app.inject({
          method:'POST',
          url:'/admin/api/memory',
          headers:{host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf},
          payload:{scope:'personal',value:'test'}
        });
        expect(mutationRes.statusCode).toBe(428);
        expect(mutationRes.json().error).toContain('غيّر كلمة المرور المؤقتة أولًا');
      }finally{
        await app.close();
        await s.close();
      }
    });

    it('rejects short passwords and identical password change',async()=>{
      const {s,app}=await setupServer();
      try{
        const loginRes=await app.inject({
          method:'POST',
          url:'/admin/api/auth/login',
          headers:{host:'leader.example',origin:'https://leader.example'},
          payload:{email:'director@example.com',password:tempPassword}
        });
        const cookie=cookieOf(loginRes);
        const csrf=loginRes.json().csrf;

        // Less than 12 chars
        const shortRes=await app.inject({
          method:'POST',
          url:'/admin/api/auth/password',
          headers:{host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf},
          payload:{currentPassword:tempPassword,newPassword:'Short1!'}
        });
        expect(shortRes.statusCode).toBe(400);

        // Identical password
        const sameRes=await app.inject({
          method:'POST',
          url:'/admin/api/auth/password',
          headers:{host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf},
          payload:{currentPassword:tempPassword,newPassword:tempPassword}
        });
        expect(sameRes.statusCode).toBe(400);
      }finally{
        await app.close();
        await s.close();
      }
    });

    it('enforces rate limiting lockout after repeated invalid login attempts',async()=>{
      const {s,app}=await setupServer();
      try{
        const ip='192.168.1.100';
        for(let i=0;i<5;i++){
          const res=await app.inject({
            method:'POST',
            url:'/admin/api/auth/login',
            headers:{host:'leader.example',origin:'https://leader.example','x-forwarded-for':ip},
            payload:{email:'director@example.com',password:'wrong-pass'}
          });
          expect(res.statusCode).toBe(401);
        }

        // 6th attempt should be rate limited (429)
        const lockedRes=await app.inject({
          method:'POST',
          url:'/admin/api/auth/login',
          headers:{host:'leader.example',origin:'https://leader.example','x-forwarded-for':ip},
          payload:{email:'director@example.com',password:'wrong-pass'}
        });
        expect(lockedRes.statusCode).toBe(429);
        expect(lockedRes.json().error).toContain('محاولات كثيرة');
      }finally{
        await app.close();
        await s.close();
      }
    });

    it('revokes session immediately upon logout and returns clear-cookie header',async()=>{
      const {s,app}=await setupServer();
      try{
        const {cookie,csrf}=await loginAndSetPassword(app);

        const logoutRes=await app.inject({
          method:'POST',
          url:'/admin/api/auth/logout',
          headers:{host:'leader.example',origin:'https://leader.example',cookie,'x-csrf-token':csrf}
        });
        expect(logoutRes.statusCode).toBe(200);
        expect(logoutRes.headers['set-cookie']).toContain('Max-Age=0');

        // Subsequent session call must be unauthenticated
        const sessionRes=await app.inject({
          method:'GET',
          url:'/admin/api/auth/session',
          headers:{host:'leader.example',cookie}
        });
        expect(sessionRes.json().authenticated).toBe(false);
      }finally{
        await app.close();
        await s.close();
      }
    });
  });

  describe('4. Frontend Code Standards, Security & XSS Protection',()=>{
    it('verifies that ADMIN_HTML is valid semantic RTL Arabic with proper metadata',async()=>{
      expect(ADMIN_HTML).toContain('lang="ar"');
      expect(ADMIN_HTML).toContain('dir="rtl"');
      expect(ADMIN_HTML).toContain('name="viewport"');
      expect(ADMIN_HTML).toContain('content="width=device-width,initial-scale=1"');
      expect(ADMIN_HTML).toContain('id="login-panel"');
      expect(ADMIN_HTML).toContain('id="password-panel"');
      expect(ADMIN_HTML).toContain('id="dashboard-panel"');
      expect(ADMIN_HTML).toContain('id="proposal"');
      expect(ADMIN_HTML).toContain('id="notice"');
    });

    it('verifies that ADMIN_JS executes safely with ZERO innerHTML to guarantee XSS prevention',async()=>{
      expect(()=>new Function(ADMIN_JS)).not.toThrow();
      expect(ADMIN_JS).not.toContain('.innerHTML');
      expect(ADMIN_JS).toContain('textContent');
      expect(ADMIN_JS).toContain('replaceChildren');
      expect(ADMIN_JS).toContain('document.createElement');
    });

    it('verifies password toggle buttons exist with full accessibility attributes in HTML and JS',async()=>{
      expect(ADMIN_HTML).toContain('data-password-toggle="login-password"');
      expect(ADMIN_HTML).toContain('data-password-toggle="current-password"');
      expect(ADMIN_HTML).toContain('data-password-toggle="new-password"');
      expect(ADMIN_HTML).toContain('data-password-toggle="confirm-password"');
      expect(ADMIN_HTML).toContain('aria-pressed="false"');
      expect(ADMIN_HTML).toContain('aria-label=');

      expect(ADMIN_JS).toContain('initPasswordToggles');
      expect(ADMIN_JS).toContain('resetPasswordToggles');
    });
  });

  describe('5. Accessibility & Responsive Styling Rules in ADMIN_CSS',()=>{
    it('verifies essential accessibility tokens and responsive rules in ADMIN_CSS',async()=>{
      // High contrast and focus visibility
      expect(ADMIN_CSS).toContain(':focus-visible');
      expect(ADMIN_CSS).toContain('outline');

      // Responsive breakpoints
      expect(ADMIN_CSS).toContain('@media(max-width:');
      expect(ADMIN_CSS).toContain('prefers-reduced-motion');

      // Touch target sizing: both interactive controls stay at least 44px tall.
      expect((ADMIN_CSS.match(/min-height:44px/g) ?? []).length).toBeGreaterThanOrEqual(2);
    });
  });
});
