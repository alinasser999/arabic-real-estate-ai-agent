export const ADMIN_HTML=`<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Acme Realty · لوحة الإدارة</title><link rel="stylesheet" href="/admin/style.css"><script src="/admin/app.js" defer></script></head>
<body>
<div class="app-shell">
<header class="navbar">
  <div class="nav-container">
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v17"/><path d="M12 11h7a1 1 0 0 1 1 1v9"/><path d="M4 21h17"/></svg>
      </div>
      <div class="brand-text">
        <span class="brand-title">THE LEADER</span>
        <span class="brand-sep" aria-hidden="true">·</span>
        <span class="brand-sub">إدارة المساعد</span>
      </div>
    </div>
    <div class="nav-meta">
      <div id="system-status" class="status-pill">
        <span class="status-dot"></span>
        <span class="status-label">النظام نشط</span>
      </div>
      <div id="user-nav" class="user-meta" hidden>
        <span class="user-greeting"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg><span id="welcome"></span></span>
        <button id="logout" class="btn-logout" type="button" title="تسجيل الخروج">تسجيل الخروج</button>
      </div>
    </div>
  </div>
</header>
<main class="page">
<div id="notice" class="notice" role="status" aria-live="polite" hidden></div>
<section id="login-panel" class="auth-card" aria-labelledby="login-title">
  <div class="auth-icon-wrap" aria-hidden="true">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
  </div>
  <h1 id="login-title">تسجيل الدخول</h1>
  <p class="auth-desc">أدخل بيانات الاعتماد للمتابعة إلى لوحة التحكم.</p>
  <form id="login-form">
    <label>البريد الإلكتروني<input name="email" type="email" autocomplete="username" required maxlength="254" placeholder="theleader@gmail.com" dir="ltr"></label>
    <label>كلمة المرور<span class="password-control"><input id="login-password" name="password" type="password" autocomplete="current-password" required maxlength="256" placeholder="••••••••••••" dir="ltr"><button class="password-toggle" type="button" data-password-toggle="login-password" aria-label="إظهار كلمة المرور" aria-pressed="false">إظهار</button></span></label>
    <button class="primary" type="submit">دخول</button>
  </form>
  <p class="auth-hint">ملاحظة: إذا كنت تسجل الدخول للمرة الأولى بكلمة مرور مؤقتة، فسيُطلب منك تعيين كلمة مرور جديدة لا تقل عن 12 حرفًا فور الدخول.</p>
</section>
<section id="password-panel" class="auth-card" aria-labelledby="password-title" hidden>
  <div class="auth-icon-wrap" aria-hidden="true">
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
  </div>
  <h1 id="password-title">تعيين كلمة مرور جديدة</h1>
  <p class="auth-desc">هذا دخولك الأول بكلمة مرور مؤقتة؛ يُرجى تعيين كلمة مرور قوية لا تقل عن 12 حرفًا للمتابعة.</p>
  <form id="password-form">
    <label>كلمة المرور الحالية (المؤقتة)<span class="password-control"><input id="current-password" name="currentPassword" type="password" autocomplete="current-password" required maxlength="256" placeholder="••••••••••••" dir="ltr"><button class="password-toggle" type="button" data-password-toggle="current-password" aria-label="إظهار كلمة المرور الحالية" aria-pressed="false">إظهار</button></span></label>
    <label>كلمة المرور الجديدة (12 حرفًا على الأقل)<span class="password-control"><input id="new-password" name="newPassword" type="password" autocomplete="new-password" required minlength="12" maxlength="256" placeholder="12 حرفًا على الأقل" dir="ltr"><button class="password-toggle" type="button" data-password-toggle="new-password" aria-label="إظهار كلمة المرور الجديدة" aria-pressed="false">إظهار</button></span></label>
    <label>تأكيد كلمة المرور الجديدة<span class="password-control"><input id="confirm-password" name="confirmPassword" type="password" autocomplete="new-password" required minlength="12" maxlength="256" placeholder="أعد إدخال كلمة المرور" dir="ltr"><button class="password-toggle" type="button" data-password-toggle="confirm-password" aria-label="إظهار تأكيد كلمة المرور" aria-pressed="false">إظهار</button></span></label>
    <button class="primary" type="submit">حفظ كلمة المرور والدخول</button>
  </form>
</section>
<section id="dashboard-panel" class="dashboard" aria-labelledby="dashboard-title" hidden>
  <div class="tabs-wrap">
    <nav class="tabs" aria-label="أقسام الإدارة">
      <button class="tab active" type="button" data-tab="employees" aria-pressed="true">الفريق والصلاحيات</button>
      <button class="tab" type="button" data-tab="behavior" aria-pressed="false">تعليم المساعد</button>
      <button class="tab" type="button" data-tab="workflows" aria-pressed="false">أوامر المساعد</button>
      <button class="tab" type="button" data-tab="schedules" aria-pressed="false">التقارير المجدولة</button>
      <button class="tab" type="button" data-tab="data-quality" aria-pressed="false">جودة بيانات الشيت</button>
      <button class="tab" type="button" data-tab="client-requests" aria-pressed="false">طلبات العملاء</button>
      <button class="tab" type="button" data-tab="reply-quality" aria-pressed="false">جودة الردود</button>
      <button class="tab" type="button" data-tab="conversations" aria-pressed="false">محادثات الموظفين</button>
      <button class="tab" type="button" data-tab="audit" aria-pressed="false">سجل التغييرات</button>
    </nav>
  </div>
  <div id="proposal" class="proposal" aria-labelledby="proposal-title" hidden>
    <div class="proposal-heading">
      <div class="proposal-badge">مراجعة مطلوبة قبل التأكيد</div>
      <h3 id="proposal-title">تفاصيل التعديل الإداري</h3>
      <p class="small">لن يُطبق أي تغيير في النظام حتى تضغط «تأكيد التنفيذ».</p>
    </div>
    <div id="proposal-content" class="proposal-content"></div>
    <div class="actions">
      <button id="proposal-confirm" class="primary" type="button">تأكيد التنفيذ</button>
      <button id="proposal-cancel" class="secondary" type="button">إلغاء</button>
    </div>
  </div>
  <section id="tab-content" class="tab-content" aria-live="polite"></section>
</section>
<footer>Acme Realty Real Estate · لوحة الإدارة التنفيذية</footer>
</main>
<dialog id="audit-modal" class="modal audit-drawer" aria-labelledby="audit-modal-title">
  <div class="modal-dialog">
    <div class="modal-header">
      <div class="modal-title-wrap">
        <span id="audit-modal-badge" class="audit-status st-done">تم</span>
        <h3 id="audit-modal-title">تفاصيل النشاط</h3>
      </div>
      <button id="audit-modal-close" class="modal-close" type="button" aria-label="إغلاق">✕</button>
    </div>
    <div id="audit-modal-body" class="modal-body"></div>
    <div class="modal-footer">
      <div id="audit-modal-actions" class="audit-opid-wrap"></div>
      <button id="audit-modal-dismiss" class="secondary" type="button">إغلاق</button>
    </div>
  </div>
</dialog></dialog>
</div>
</body></html>`;

export const ADMIN_CSS=`@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700&display=swap');

:root{
  color-scheme:light;
  font-family:'Cairo',system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
  color:#1e293b;
  background:#f8fafc;
  font-synthesis:none;
  text-rendering:optimizeLegibility;
  -webkit-font-smoothing:antialiased;
  -moz-osx-font-smoothing:grayscale;

  --canvas:#f8fafc;
  --surface:#ffffff;
  --surface-muted:#f1f5f9;

  --primary:#0f766e;
  --primary-hover:#115e59;
  --primary-soft:#f0fdfa;
  --primary-border:#ccfbf1;

  --ink-heading:#0f172a;
  --ink-body:#334155;
  --ink-muted:#64748b;
  --ink-subtle:#94a3b8;

  --border:#e2e8f0;
  --border-focus:#0f766e;
  --ring-focus:rgba(15,118,110,0.18);

  --danger:#e11d48;
  --danger-soft:#fff1f2;
  --danger-border:#fecdd3;

  --success:#059669;
  --success-soft:#ecfdf5;
  --success-border:#a7f3d0;

  --shadow-xs:0 1px 2px 0 rgba(0,0,0,0.04);
  --shadow-sm:0 1px 3px 0 rgba(0,0,0,0.06),0 1px 2px -1px rgba(0,0,0,0.04);
  --shadow-card:0 4px 6px -1px rgba(0,0,0,0.04),0 2px 4px -2px rgba(0,0,0,0.03);
  --shadow-auth:0 20px 25px -5px rgba(15,23,42,0.06),0 8px 10px -6px rgba(15,23,42,0.03);

  --radius-sm:6px;
  --radius-md:10px;
  --radius-lg:14px;
  --radius-full:9999px;
}

*{box-sizing:border-box}
[hidden]{display:none!important}
body{
  margin:0;
  min-height:100vh;
  background:var(--canvas);
  color:var(--ink-body);
  line-height:1.55;
}

.app-shell{
  min-height:100vh;
  display:flex;
  flex-direction:column;
}

.navbar{
  background:#fff;
  border-bottom:1px solid var(--border);
  position:sticky;
  top:0;
  z-index:30;
}

.nav-container{
  width:min(100% - 48px,1200px);
  margin:0 auto;
  height:64px;
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:16px;
}

.brand{
  display:flex;
  align-items:center;
  gap:12px;
}

.brand-mark{
  width:36px;
  height:36px;
  border-radius:10px;
  background:linear-gradient(135deg,#0f766e 0%,#042f2e 100%);
  color:#fff;
  display:grid;
  place-items:center;
  box-shadow:0 2px 4px rgba(15,118,110,0.25);
  flex-shrink:0;
}

.brand-mark svg{stroke:#fff}

.brand-text{
  display:flex;
  align-items:center;
  gap:8px;
  font-size:14px;
}

.brand-title{
  font-family:'Plus Jakarta Sans','Cairo',sans-serif;
  font-weight:800;
  letter-spacing:.02em;
  color:var(--ink-heading);
}

.brand-sep{color:var(--ink-subtle)}

.brand-sub{
  font-weight:600;
  color:var(--ink-muted);
}

.nav-meta{
  display:flex;
  align-items:center;
  gap:12px;
}

.status-pill{
  display:inline-flex;
  align-items:center;
  gap:6px;
  padding:4px 10px;
  border-radius:var(--radius-full);
  background:var(--success-soft);
  border:1px solid var(--success-border);
  font-size:12px;
  font-weight:600;
  color:var(--success);
}

.status-dot{
  width:6px;
  height:6px;
  border-radius:50%;
  background:var(--success);
}

.user-meta{
  display:flex;
  align-items:center;
  gap:10px;
}

.user-greeting{
  display:inline-flex;
  align-items:center;
  gap:6px;
  font-size:13px;
  font-weight:600;
  color:var(--ink-heading);
  background:var(--surface-muted);
  padding:5px 12px;
  border-radius:var(--radius-full);
}

.btn-logout{
  background:#fff;
  border:1px solid var(--border);
  color:var(--ink-muted);
  border-radius:var(--radius-md);
  padding:6px 14px;
  font-size:13px;
  font-weight:600;
  cursor:pointer;
  transition:all .15s ease;
}

.btn-logout:hover{
  background:#fee2e2;
  border-color:#fca5a5;
  color:var(--danger);
}

.page{
  width:min(100% - 48px,1200px);
  margin:0 auto;
  padding:32px 0 40px;
  flex:1;
}

.auth-card{
  width:min(100%,440px);
  margin:48px auto 0;
  background:#fff;
  border:1px solid var(--border);
  border-radius:18px;
  padding:36px 32px;
  box-shadow:var(--shadow-auth);
}

.auth-icon-wrap{
  width:48px;
  height:48px;
  border-radius:12px;
  background:var(--primary-soft);
  color:var(--primary);
  display:grid;
  place-items:center;
  margin:0 auto 16px;
  border:1px solid var(--primary-border);
}

.auth-card h1{
  margin:0 0 6px;
  font-size:22px;
  font-weight:800;
  color:var(--ink-heading);
  text-align:center;
}

.auth-desc{
  margin:0 0 24px;
  color:var(--ink-muted);
  font-size:13.5px;
  line-height:1.6;
  text-align:center;
}

form{display:grid;gap:16px}

label{
  display:grid;
  gap:6px;
  color:var(--ink-heading);
  font-size:13.5px;
  font-weight:600;
}

input,select,textarea{
  width:100%;
  min-width:0;
  min-height:44px;
  border:1px solid #cbd5e1;
  border-radius:var(--radius-md);
  padding:9px 13px;
  font:inherit;
  font-size:14.5px;
  color:var(--ink-heading);
  background:#fff;
  transition:border-color .15s ease,box-shadow .15s ease;
}

textarea{
  min-height:110px;
  resize:vertical;
  line-height:1.6;
}

input:hover,select:hover,textarea:hover{border-color:#94a3b8}

input:focus-visible,select:focus-visible,textarea:focus-visible,button:focus-visible{
  outline:none;
  border-color:var(--border-focus);
  box-shadow:0 0 0 3px var(--ring-focus);
}

.password-control{
  position:relative;
  display:flex;
  align-items:center;
}

.password-control input{
  flex:1;
  padding-left:68px;
}

.password-toggle{
  position:absolute;
  left:8px;
  top:50%;
  transform:translateY(-50%);
  min-height:28px;
  padding:0 10px;
  border:1px solid #e2e8f0;
  border-radius:6px;
  background:#f8fafc;
  color:var(--ink-muted);
  font-size:12px;
  font-weight:600;
  cursor:pointer;
  transition:all .15s ease;
  user-select:none;
}

.password-toggle:hover{
  background:#f1f5f9;
  color:var(--ink-heading);
}

.primary,.secondary,.danger,.tab{
  min-height:44px;
  border:0;
  border-radius:var(--radius-md);
  padding:0 18px;
  font:inherit;
  font-weight:700;
  font-size:14px;
  cursor:pointer;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:8px;
  transition:background-color .15s ease,color .15s ease,border-color .15s ease,box-shadow .15s ease,transform .1s ease;
}

.primary{
  background:var(--primary);
  color:#fff;
  box-shadow:0 1px 2px rgba(15,118,110,0.2);
}

.primary:hover{
  background:var(--primary-hover);
}

.secondary{
  background:#fff;
  color:var(--ink-body);
  border:1px solid var(--border);
}

.secondary:hover{
  background:var(--surface-muted);
  border-color:#cbd5e1;
}

.danger{
  background:var(--danger-soft);
  color:var(--danger);
  border:1px solid var(--danger-border);
}

.danger:hover{
  background:#fee2e2;
}

button:active{transform:translateY(1px)}

.auth-hint{
  margin:18px 0 0;
  padding-top:16px;
  border-top:1px solid var(--border);
  color:var(--ink-muted);
  font-size:12px;
  line-height:1.6;
  text-align:center;
}

.notice{
  border:1px solid #fde68a;
  border-radius:var(--radius-md);
  padding:13px 18px;
  margin:0 0 20px;
  background:#fffbeb;
  color:#92400e;
  line-height:1.6;
  font-size:13.5px;
  font-weight:600;
  box-shadow:var(--shadow-xs);
  animation:slideNotice .2s cubic-bezier(.16,1,.3,1);
}

.notice.success{
  border-color:var(--success-border);
  background:var(--success-soft);
  color:var(--success);
}

@keyframes slideNotice{
  from{opacity:0;transform:translateY(-6px)}
  to{opacity:1;transform:translateY(0)}
}

.dashboard{
  display:grid;
  gap:20px;
}

.tabs-wrap{
  background:#eef2f6;
  border-radius:14px;
  padding:4px;
  display:inline-flex;
  overflow-x:auto;
  max-width:100%;
}

.tabs{
  display:flex;
  gap:4px;
}

.tab{
  min-height:38px;
  padding:0 16px;
  border-radius:10px;
  background:transparent;
  color:var(--ink-muted);
  font-weight:600;
  font-size:13.5px;
  white-space:nowrap;
  border:none;
}

.tab:hover{
  color:var(--ink-heading);
}

.tab.active,.tab[aria-pressed="true"]{
  background:#fff;
  color:var(--ink-heading);
  box-shadow:var(--shadow-sm);
  font-weight:700;
}

.tab-content{
  display:grid;
  gap:20px;
}

.section-intro{
  margin:0 0 4px;
  padding-bottom:14px;
  border-bottom:1px solid var(--border);
}

.section-intro h2{
  margin:0 0 4px;
  font-size:20px;
  font-weight:800;
  color:var(--ink-heading);
}

.section-intro p{
  margin:0;
  color:var(--ink-muted);
  font-size:13.5px;
}

.grid{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:20px;
}

.panel{
  min-width:0;
  background:#fff;
  border:1px solid var(--border);
  border-radius:var(--radius-lg);
  padding:24px;
  box-shadow:var(--shadow-card);
}

.panel h3{
  margin:0 0 14px;
  font-size:16px;
  font-weight:750;
  color:var(--ink-heading);
}

.panel>p.small{
  margin-top:-6px;
  margin-bottom:16px;
}

.stack{display:grid;gap:12px}

.row{
  min-width:0;
  border:1px solid var(--border);
  border-radius:var(--radius-md);
  padding:14px 16px;
  display:grid;
  gap:10px;
  background:#fff;
  transition:border-color .15s ease;
}

.row:hover{
  border-color:#cbd5e1;
}

.row-head{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:12px;
}

.row-controls{
  display:flex;
  align-items:center;
  gap:10px;
  flex-wrap:wrap;
}

.row-controls select{
  width:auto;
  min-width:150px;
}

.small{
  font-size:13px;
  color:var(--ink-muted);
  line-height:1.6;
}

.empty{
  padding:28px;
  border:1px dashed var(--border);
  border-radius:var(--radius-md);
  color:var(--ink-muted);
  text-align:center;
  font-size:13.5px;
  background:#fafafa;
}

.check{
  display:flex;
  align-items:flex-start;
  gap:10px;
  line-height:1.55;
  font-weight:600;
  cursor:pointer;
}

.check input{
  width:18px;
  min-width:18px;
  min-height:18px;
  margin:2px 0 0;
  accent-color:var(--primary);
  cursor:pointer;
}

.proposal{
  background:#fff;
  border:1px solid var(--border);
  border-top:3px solid var(--primary);
  border-radius:var(--radius-lg);
  padding:24px;
  box-shadow:var(--shadow-card);
}

.proposal-heading{margin-bottom:16px}

.proposal-badge{
  display:inline-block;
  padding:3px 10px;
  border-radius:var(--radius-full);
  background:var(--primary-soft);
  color:var(--primary);
  font-size:12px;
  font-weight:700;
  margin-bottom:6px;
}

.proposal-heading h3{
  margin:0 0 4px;
  font-size:17px;
  font-weight:800;
  color:var(--ink-heading);
}

.proposal-heading .small{margin:0}

.proposal-content{
  display:grid;
  gap:14px;
  margin-bottom:18px;
}

.preview-summary{
  margin:0;
  color:var(--ink-heading);
  font-weight:750;
  font-size:15px;
}

.preview-list{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:10px;
  margin:0;
}

.preview-item{
  padding:12px 14px;
  border:1px solid var(--border);
  border-radius:var(--radius-md);
  background:#fafafa;
}

.preview-item dt{
  margin:0 0 4px;
  color:var(--ink-muted);
  font-size:12px;
  font-weight:600;
}

.preview-item dd{
  margin:0;
  color:var(--ink-heading);
  font-size:14px;
  font-weight:700;
  line-height:1.5;
  overflow-wrap:anywhere;
  white-space:pre-wrap;
}

.change-list{display:grid;gap:10px}

.change-item{
  display:grid;
  grid-template-columns:minmax(0,1fr) minmax(0,1.5fr);
  gap:14px;
  align-items:start;
  padding:14px 16px;
  border:1px solid var(--border);
  border-radius:var(--radius-md);
  background:#fafafa;
}

.change-label{
  font-weight:700;
  font-size:14px;
  color:var(--ink-heading);
}

.change-values{
  display:grid;
  grid-template-columns:1fr 1fr;
  gap:10px;
}

.change-value{
  padding:10px 12px;
  border-radius:8px;
  font-size:13.5px;
  line-height:1.5;
  overflow-wrap:anywhere;
  white-space:pre-wrap;
}

.change-values .change-value:nth-child(1){
  background:var(--danger-soft);
  border:1px solid var(--danger-border);
  color:#9f1239;
}

.change-values .change-value:nth-child(2){
  background:var(--success-soft);
  border:1px solid var(--success-border);
  color:#166534;
}

.change-value strong{
  display:block;
  margin-bottom:4px;
  font-size:11px;
  font-weight:750;
  text-transform:uppercase;
  letter-spacing:.04em;
}

.preview-note{
  margin:0;
  padding:10px 14px;
  border-radius:8px;
  background:var(--primary-soft);
  border:1px solid var(--primary-border);
  color:var(--primary);
  font-size:13px;
  font-weight:600;
}

.actions{
  display:flex;
  gap:10px;
  flex-wrap:wrap;
}

.actions .primary,.actions .secondary{min-width:130px}

.proposal-content pre,.proposal-content .json-preview{
  max-width:100%;
  max-height:360px;
  overflow:auto;
  white-space:pre-wrap;
  overflow-wrap:anywhere;
  direction:ltr;
  text-align:left;
  background:#f8fafc;
  border:1px solid var(--border);
  border-radius:var(--radius-md);
  padding:14px;
  font:13px/1.6 ui-monospace,Consolas,monospace;
  color:#1e293b;
}

.table-search-bar{
  display:flex;
  align-items:center;
  gap:10px;
  margin-bottom:14px;
  padding:8px 14px;
  border:1px solid var(--border);
  border-radius:var(--radius-md);
  background:#fff;
  transition:border-color .15s ease,box-shadow .15s ease;
}

.table-search-bar:focus-within{
  border-color:var(--border-focus);
  box-shadow:0 0 0 3px var(--ring-focus);
}

.table-search-input{
  border:none!important;
  box-shadow:none!important;
  padding:0!important;
  min-height:30px!important;
  background:transparent!important;
  font-size:13.5px;
  color:var(--ink-heading);
  flex:1;
  outline:none!important;
}

.data-table{
  overflow:auto;
  border-radius:var(--radius-lg);
  border:1px solid var(--border);
  background:#fff;
  box-shadow:var(--shadow-card);
  max-height:650px;
}

table{
  width:100%;
  border-collapse:collapse;
  font-size:13.5px;
}

th,td{
  text-align:right;
  vertical-align:top;
  padding:13px 16px;
  border-bottom:1px solid #f1f5f9;
}

th{
  color:var(--ink-muted);
  background:#f8fafc;
  font-weight:700;
  white-space:nowrap;
  position:sticky;
  top:0;
  z-index:2;
  border-bottom:1px solid var(--border);
}

td{
  overflow-wrap:anywhere;
  color:var(--ink-body);
}

tr:hover td{background:#f8fafc}

.conversation{
  white-space:pre-wrap;
  padding:14px 16px;
  border-radius:var(--radius-md);
  background:#f8fafc;
  border:1px solid var(--border);
  margin:8px 0;
  line-height:1.7;
  font-size:13.5px;
}

.badge{
  display:inline-flex;
  align-items:center;
  min-height:24px;
  border-radius:var(--radius-full);
  background:var(--success-soft);
  border:1px solid var(--success-border);
  padding:2px 10px;
  font-size:11.5px;
  font-weight:700;
  color:var(--success);
  white-space:nowrap;
}

footer{
  padding:32px 0 16px;
  color:var(--ink-subtle);
  text-align:center;
  font-size:12.5px;
}

@media(max-width:820px){
  .nav-container,.page{width:min(100% - 32px,1200px)}
  .grid{grid-template-columns:1fr}
}

@media(max-width:560px){
  .nav-container,.page{width:min(100% - 20px,1200px)}
  .nav-container{height:auto;padding:12px 0;flex-direction:column;align-items:flex-start}
  .nav-meta{width:100%;justify-content:space-between}
  .auth-card{padding:26px 20px;margin-top:24px}
  .tabs-wrap{width:100%}
  .tabs{width:100%;overflow-x:auto}
  .panel{padding:18px 16px}
  .row-controls{flex-direction:column;align-items:stretch}
  .row-controls>*{width:100%}
  .preview-list{grid-template-columns:1fr}
  .change-item{grid-template-columns:1fr;gap:8px}
  .change-values{grid-template-columns:1fr 1fr}
  .actions>*{flex:1}
  th,td{padding:10px 12px}
}

.tab-loading{
  text-align:center;
  padding:48px 24px;
  color:var(--text-muted);
  font-size:14px;
}
.tab-error-box{
  text-align:center;
  padding:40px 24px;
  background:var(--surface);
  border:1px solid var(--border);
  border-radius:var(--radius-lg);
  display:flex;
  flex-direction:column;
  align-items:center;
  gap:12px;
  max-width:440px;
  margin:40px auto;
  box-shadow:var(--shadow-sm);
}
.tab-error-box h3{
  margin:0;
  font-size:16px;
  font-weight:700;
  color:var(--text);
}
.tab-error-box p{
  margin:0;
  font-size:13px;
  color:var(--text-muted);
}
.tab-error-box .icon{
  color:var(--danger);
}

.modal{
  border:none;
  border-radius:var(--radius-lg);
  padding:0;
  background:transparent;
  max-width:700px;
  width:calc(100% - 32px);
  box-shadow:var(--shadow-lg);
  margin:auto;
}
.modal::backdrop{
  background:rgba(15,23,42,0.5);
  backdrop-filter:blur(3px);
}
.modal-dialog{
  background:var(--surface);
  border:1px solid var(--border);
  border-radius:var(--radius-lg);
  overflow:hidden;
  display:flex;
  flex-direction:column;
  max-height:85vh;
}
.modal-header{
  padding:16px 20px;
  border-bottom:1px solid var(--border);
  display:flex;
  align-items:center;
  justify-content:space-between;
  background:var(--surface-sunken);
}
.modal-title-wrap{
  display:flex;
  align-items:center;
  gap:10px;
}
.modal-header h3{
  margin:0;
  font-size:16px;
  font-weight:700;
  color:var(--text);
}
.modal-close{
  background:none;
  border:none;
  font-size:18px;
  color:var(--text-muted);
  cursor:pointer;
  padding:4px 8px;
  border-radius:var(--radius-sm);
  line-height:1;
}
.modal-close:hover{
  background:var(--border);
  color:var(--text);
}
.modal-body{
  padding:20px;
  overflow-y:auto;
  display:flex;
  flex-direction:column;
  gap:16px;
  font-size:14px;
}
.modal-footer{
  padding:12px 20px;
  border-top:1px solid var(--border);
  display:flex;
  justify-content:space-between;
  align-items:center;
  background:var(--surface-sunken);
}
.transcript-card{
  background:var(--surface);
  border:1px solid var(--border);
  border-radius:var(--radius-md);
  padding:14px;
  display:flex;
  flex-direction:column;
  gap:10px;
}
.transcript-card h4{
  margin:0;
  font-size:14px;
  font-weight:700;
  color:var(--text);
  display:flex;
  align-items:center;
  justify-content:space-between;
}
.transcript-flow{
  max-height:300px;
  overflow-y:auto;
  display:flex;
  flex-direction:column;
  gap:8px;
  padding:4px;
  border-radius:var(--radius-sm);
  background:var(--surface-sunken);
}
.transcript-flow .conversation{
  margin:0;
  padding:10px 12px;
  border-radius:var(--radius-md);
  font-size:13px;
  background:#fff;
  border:1px solid var(--border);
}
.transcript-flow .conversation strong{
  font-size:11px;
  color:var(--text-muted);
  display:block;
  margin-bottom:4px;
}
.table-action-btn{
  background:var(--surface-sunken);
  border:1px solid var(--border);
  padding:4px 10px;
  font-size:12px;
  border-radius:var(--radius-sm);
  color:var(--accent);
  cursor:pointer;
  display:inline-flex;
  align-items:center;
  gap:4px;
  font-family:inherit;
  font-weight:600;
  white-space:nowrap;
  transition:all 0.15s ease;
}
.table-action-btn:hover{
  background:var(--accent);
  color:#fff;
  border-color:var(--accent);
}
.details-pill{
  display:inline-block;
  background:var(--surface-sunken);
  border:1px solid var(--border);
  padding:3px 8px;
  border-radius:var(--radius-sm);
  font-size:12px;
  color:var(--text);
  font-weight:500;
}
.badge-success{
  background:rgba(16,185,129,0.12);
  color:var(--success);
}
.badge-danger{
  background:rgba(239,68,68,0.12);
  color:var(--danger);
}

/* Policy & Required Fields Board */
.policy-core-box{
  background:var(--surface-muted);
  border:1px solid var(--border);
  border-radius:var(--radius-md);
  padding:12px 14px;
  margin-bottom:16px;
}
.policy-core-header{
  font-weight:700;
  font-size:13px;
  color:var(--primary);
  display:flex;
  align-items:center;
  gap:6px;
}
.policy-core-desc{
  font-size:11.5px;
  color:var(--text-muted);
  margin-top:4px;
  margin-bottom:8px;
}
.policy-core-pills{
  display:flex;
  flex-wrap:wrap;
  gap:6px;
}
.policy-core-pill{
  background:var(--surface);
  border:1px solid var(--border);
  color:var(--primary-hover);
  padding:3px 8px;
  border-radius:var(--radius-full);
  font-size:11.5px;
  font-weight:600;
  display:inline-flex;
  align-items:center;
  gap:4px;
}
.policy-fields-list{
  display:flex;
  flex-direction:column;
  gap:10px;
  margin-bottom:16px;
}
.policy-field-card{
  background:var(--surface);
  border:1px solid var(--border);
  border-radius:var(--radius-md);
  padding:12px 14px;
  transition:border-color 0.15s,box-shadow 0.15s;
  display:flex;
  flex-direction:column;
  gap:8px;
}
.policy-field-card:hover{
  border-color:var(--border-hover);
  box-shadow:var(--shadow-sm);
}
.policy-field-top{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
}
.policy-field-title{
  font-weight:700;
  font-size:13.5px;
  color:var(--text);
  display:flex;
  align-items:center;
  gap:6px;
}
.policy-field-desc{
  font-size:12px;
  color:var(--text-muted);
  line-height:1.5;
}
.policy-field-bottom{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:10px;
  border-top:1px dashed var(--border);
  padding-top:8px;
  margin-top:2px;
}
.policy-badge-req{
  background:rgba(239,68,68,0.1);
  color:#b91c1c;
  border:1px solid rgba(239,68,68,0.25);
  font-size:11.5px;
  font-weight:700;
  padding:3px 8px;
  border-radius:var(--radius-full);
  display:inline-flex;
  align-items:center;
  gap:4px;
}
.policy-badge-opt{
  background:var(--surface-muted);
  color:var(--text-muted);
  border:1px solid var(--border);
  font-size:11.5px;
  font-weight:600;
  padding:3px 8px;
  border-radius:var(--radius-full);
  display:inline-flex;
  align-items:center;
  gap:4px;
}
.policy-btn-toggle{
  font-size:12px;
  padding:5px 12px;
  border-radius:var(--radius-sm);
  font-weight:600;
  cursor:pointer;
  white-space:nowrap;
}
.policy-advanced-details{
  border:1px solid var(--border);
  border-radius:var(--radius-md);
  padding:10px 14px;
  background:var(--surface-sunken);
  margin-top:12px;
}
.policy-advanced-summary{
  cursor:pointer;
  font-weight:600;
  font-size:12.5px;
  color:var(--text);
  outline:none;
}
.policy-advanced-details[open] .policy-advanced-summary{
  margin-bottom:10px;
  color:var(--primary);
}
.policy-advanced-form{
  display:flex;
  flex-direction:column;
  gap:10px;
  margin-top:8px;
}
.policy-custom-box{
  margin-top:14px;
  padding-top:10px;
  border-top:1px solid var(--border);
}

@media(prefers-reduced-motion:reduce){
  *,*::before,*::after{
    animation-duration:0.01ms!important;
    transition-duration:0.01ms!important;
    scroll-behavior:auto!important;
  }
}

/* Activity log (سجل التغييرات) */
.audit-panel{padding:20px}
.audit-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:16px 0 14px}
.audit-stat{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-md);padding:12px 14px;display:flex;flex-direction:column;gap:4px;box-shadow:var(--shadow-xs);min-width:0}
.audit-stat-label{font-size:12.5px;color:var(--ink-muted);font-weight:600}
.audit-stat-value{font-size:22px;color:var(--ink-heading);font-weight:700;font-variant-numeric:tabular-nums}
.audit-stat{font:inherit;text-align:start;cursor:pointer}
.audit-stat:hover{border-color:var(--primary)}
.audit-action-chips .audit-chip{min-height:40px;padding-inline:20px;font-size:14px}
.audit-actor{font-size:12px;color:var(--ink-heading)}
.action-add{color:#166534;background:#f0fdf4;border-color:#86efac}
.action-edit{color:#92400e;background:#fffbeb;border-color:#fcd34d}
.action-delete{color:#991b1b;background:#fef2f2;border-color:#fca5a5}
.audit-stat.alert{border-color:var(--danger-border);background:var(--danger-soft)}
.audit-stat.alert .audit-stat-value{color:var(--danger)}
.audit-toolbar{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--surface-muted)}
.audit-chips{display:flex;flex-wrap:wrap;gap:6px}
.audit-chip{min-height:32px;padding:4px 12px;border:1px solid var(--border);border-radius:var(--radius-full);background:var(--surface);color:var(--ink-body);font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.audit-chip:hover{border-color:var(--primary);color:var(--primary)}
.audit-chip.active{background:var(--primary);border-color:var(--primary);color:#fff}
.audit-chip:focus-visible{outline:2px solid var(--primary);outline-offset:2px}
.audit-custom{display:flex;flex-wrap:wrap;gap:10px}
.audit-field{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--ink-muted);font-weight:600}
.audit-controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.audit-select{min-height:36px;padding:6px 10px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface);color:var(--ink-body);font:inherit;font-size:13px;min-width:0;max-width:100%}
.audit-select:focus{outline:none;border-color:var(--border-focus);box-shadow:0 0 0 3px var(--ring-focus)}
.audit-code{flex:1 1 170px}
.audit-check{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--ink-body);cursor:pointer;min-height:36px}
.audit-export{margin-inline-start:auto}
.audit-list{display:flex;flex-direction:column;gap:12px;margin-top:14px}
.audit-day{display:flex;flex-direction:column;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--surface);overflow:hidden}
.audit-day-head{display:flex;align-items:baseline;gap:10px;padding:8px 14px;background:var(--surface-muted);border-bottom:1px solid var(--border)}
.audit-day-head strong{color:var(--ink-heading);font-size:13.5px}
.audit-day-head span{color:var(--ink-subtle);font-size:12px;direction:ltr}
.audit-row{display:flex;align-items:center;gap:10px;width:100%;padding:9px 14px;background:none;border:0;border-bottom:1px solid var(--border);font:inherit;color:var(--ink-body);text-align:start;cursor:pointer;min-width:0}
.audit-row:last-child{border-bottom:0}
.audit-row:hover{background:var(--primary-soft)}
.audit-row:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
.audit-time{flex:0 0 auto;font-size:12px;color:var(--ink-muted);font-variant-numeric:tabular-nums;min-width:46px}
.audit-cat{flex:0 0 auto;font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:var(--radius-full);border:1px solid;white-space:nowrap}
.audit-sentence{flex:1 1 auto;min-width:0;font-size:13.5px;color:var(--ink-heading);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.audit-price{flex:0 0 auto;font-size:12px;color:var(--ink-body);background:var(--surface-muted);border:1px solid var(--border);border-radius:var(--radius-sm);padding:1px 7px;font-variant-numeric:tabular-nums;white-space:nowrap}
.audit-status{flex:0 0 auto;font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:var(--radius-full);border:1px solid;white-space:nowrap}
.cat-units{color:#0f766e;background:#f0fdfa;border-color:#99f6e4}
.cat-price{color:#b45309;background:#fffbeb;border-color:#fde68a}
.cat-permissions{color:#4338ca;background:#eef2ff;border-color:#c7d2fe}
.cat-privacy{color:#be185d;background:#fdf2f8;border-color:#fbcfe8}
.cat-reports{color:#0369a1;background:#f0f9ff;border-color:#bae6fd}
.cat-knowledge{color:#6d28d9;background:#f5f3ff;border-color:#ddd6fe}
.cat-other,.cat-technical{color:#475569;background:#f1f5f9;border-color:#e2e8f0}
.st-done{color:var(--success);background:var(--success-soft);border-color:var(--success-border)}
.st-failed{color:var(--danger);background:var(--danger-soft);border-color:var(--danger-border)}
.st-uncertain{color:#b45309;background:#fffbeb;border-color:#fde68a}
.st-pending{color:#0369a1;background:#f0f9ff;border-color:#bae6fd}
.st-cancelled{color:var(--ink-muted);background:var(--surface-muted);border-color:var(--border)}
.audit-empty,.audit-loading{padding:36px 16px;text-align:center;color:var(--ink-muted);font-size:14px}
.audit-footer{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;flex-wrap:wrap}
.audit-count{color:var(--ink-muted)}
.audit-more[hidden]{display:none}
.audit-drawer{position:fixed;inset-block:0;inset-inline-start:0;inset-inline-end:auto;margin:0;width:min(480px,100vw);max-width:100vw;height:100%;max-height:100%;border-radius:0;box-shadow:var(--shadow-lg)}
.audit-drawer .modal-dialog{height:100%;max-height:100%;border-radius:0;border:0}
.audit-drawer .modal-body{flex:1 1 auto;min-height:0}
.audit-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.audit-meta div{background:var(--surface-muted);border:1px solid var(--border);border-radius:var(--radius-sm);padding:8px 10px;display:flex;flex-direction:column;gap:2px;min-width:0}
.audit-meta small{font-size:11.5px;color:var(--ink-muted);font-weight:600}
.audit-meta strong{font-size:13px;color:var(--ink-heading);overflow-wrap:anywhere}
.audit-section-title{font-size:13.5px;color:var(--ink-heading);margin:4px 0 0}
.audit-diff{width:100%;border-collapse:collapse;font-size:13px}
.audit-diff th,.audit-diff td{padding:8px;border-bottom:1px solid var(--border);text-align:start;vertical-align:top;overflow-wrap:anywhere}
.audit-diff th{color:var(--ink-muted);font-weight:600;font-size:12px}
.audit-old{color:var(--danger);text-decoration:line-through;text-decoration-color:rgba(225,29,72,0.5)}
.audit-new{color:var(--success);font-weight:700}
.audit-chat{display:flex;flex-direction:column;gap:8px}
.audit-msg{border-radius:var(--radius-sm);padding:8px 10px;font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}
.audit-msg.user{background:var(--surface-muted)}
.audit-msg.bot{background:var(--primary-soft)}
.audit-msg-role{display:block;font-size:11.5px;color:var(--ink-muted);font-weight:700;margin-bottom:2px}
.audit-opid{font-size:11.5px;color:var(--ink-subtle);direction:ltr;overflow-wrap:anywhere}
@media(max-width:820px){
  .audit-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:560px){
  .audit-panel{padding:14px}
  .audit-row{flex-wrap:wrap;gap:6px 8px;padding:10px 12px}
  .audit-sentence{flex:1 1 100%;white-space:normal;order:10}
  .audit-time{min-width:0}
  .audit-export{margin-inline-start:0;width:100%}
  .audit-meta{grid-template-columns:1fr}
  .audit-drawer{width:100vw}
}

.enroll-steps{display:grid;gap:8px;margin-top:6px}.enroll-step{display:flex;gap:10px;align-items:flex-start}.enroll-num{font-weight:800;min-width:22px;color:#2563eb}.enroll-name{font-size:1.15rem}.enroll-id{display:block;margin-top:4px}.enroll-username{color:#2563eb;direction:ltr}
`;

export const ADMIN_JS=`(()=>{
const $=id=>document.getElementById(id);let csrf='',activeTab='employees',pendingId='',employees=[];
const panels=['login-panel','password-panel','dashboard-panel'];
function show(id){for(const panel of panels)$(panel).hidden=panel!==id}
let noticeTimer=null;
function notice(message,success=false){const item=$('notice');if(noticeTimer){clearTimeout(noticeTimer);noticeTimer=null}item.textContent=message;item.className=success?'notice success':'notice';item.hidden=!message;if(message&&success){noticeTimer=setTimeout(()=>{item.hidden=true},6000)}}
function node(tag,cls='',text=''){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined&&text!==null&&text!=='')n.textContent=String(text);return n}
function createSvg(type,attrs={}){const el=document.createElementNS('http://www.w3.org/2000/svg',type);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,v);return el}
function icon(name,size=16){const svg=createSvg('svg',{viewBox:'0 0 24 24',width:String(size),height:String(size),fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round',class:'icon'});if(name==='check'){svg.append(createSvg('polyline',{points:'20 6 9 17 4 12'}))}else if(name==='search'){svg.append(createSvg('circle',{cx:'11',cy:'11',r:'8'}));svg.append(createSvg('line',{x1:'21',y1:'21',x2:'16.65',y2:'16.65'}))}else if(name==='x'){svg.append(createSvg('line',{x1:'18',y1:'6',x2:'6',y2:'18'}));svg.append(createSvg('line',{x1:'6',y1:'6',x2:'18',y2:'18'}))}else if(name==='user'){svg.append(createSvg('path',{d:'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2'}));svg.append(createSvg('circle',{cx:'12',cy:'7',r:'4'}))}else if(name==='shield'){svg.append(createSvg('path',{d:'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'}))}else if(name==='alert'){svg.append(createSvg('circle',{cx:'12',cy:'12',r:'10'}));svg.append(createSvg('line',{x1:'12',y1:'8',x2:'12',y2:'12'}));svg.append(createSvg('line',{x1:'12',y1:'16',x2:'12.01',y2:'16'}))}return svg}
function button(text,cls,fn){const b=node('button',cls,text);b.type='button';b.addEventListener('click',fn);return b}
function add(parent,child){parent.appendChild(child);return child}
function field(labelText,name,type='text',required=true){const label=node('label','',labelText),input=node(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.name=name;if(required)input.required=true;label.append(input);return label}
function selectField(labelText,name,options){const label=node('label','',labelText),select=node('select');select.name=name;for(const [value,text]of options){const option=node('option','',text);option.value=value;select.append(option)}label.append(select);return label}
async function request(path,options={}){const headers={'content-type':'application/json',...(options.headers||{})};if(options.method&&options.method!=='GET'&&csrf)headers['x-csrf-token']=csrf;let response;try{response=await fetch(path,{...options,headers,credentials:'same-origin'});}catch(err){throw new Error('تعذر الاتصال بالخادم. يرجى التأكد من تشغيل السيرفر أو تحديث الصفحة.');}let body={};try{body=await response.json()}catch{}if(!response.ok)throw new Error(body.error||'تعذر تنفيذ الطلب.');return body}
const previewLabels={code:'كود الوحدة',project:'المشروع',developer:'المطور',transaction:'نوع العملية',type:'نوع العقار',location:'المنطقة',address:'العنوان',building:'رقم المبنى',floor:'الدور',unit:'رقم الوحدة',area:'المساحة',bedrooms:'غرف النوم',bathrooms:'الحمامات',finishing:'التشطيب',view:'الإطلالة',price:'السعر',downPayment:'المقدم',paymentTerms:'شروط السداد',rentPeriod:'مدة الإيجار',status:'الحالة',assignedBroker:'المسؤول',lastUpdated:'آخر تحديث',aiTouched:'أضيفت أو عُدّلت بالذكاء الاصطناعي',imageCount:'عدد الصور',ownerDataReceived:'بيانات المالك',employeeId:'معرّف الموظف',telegramUserId:'Telegram User ID',name:'الاسم',role:'الدور',active:'الحساب',permissions:'الصلاحيات',verifiedOutsideChannel:'التحقق خارج Telegram',scope:'نطاق التفضيل',value:'التفضيل',field:'الحقل',required:'الإلزام',audience:'المتاح لهم',kind:'التصنيف',source:'المصدر',title:'العنوان',text:'المحتوى',description:'الوصف',query:'طلب البحث',channel:'القناة',version:'رقم النسخة',pendingId:'رقم الطلب',requiresConfirmation:'يتطلب تأكيدًا'};
const actionLabels={create:'إضافة وحدة جديدة',update:'تعديل بيانات وحدة','batch-update':'تعديل عدة وحدات',archive:'إخفاء وحدة من المتاح',delete:'حذف وحدة نهائيًا',enroll:'اعتماد موظف',disable:'إيقاف حساب موظف',role:'تغيير دور موظف',permissions:'تغيير صلاحيات موظف',memory:'تحديث ذاكرة المساعد',policy:'تغيير الحقول المطلوبة للوحدات الجديدة',external:'بحث خارجي عن عقار',approve_images:'اعتماد صور وحدة','knowledge-publish':'إضافة مصدر معرفة','knowledge-revoke':'سحب مصدر معرفة'};
function previewValue(key,value){if(value===undefined||value===null||value==='')return'غير محدد';if(typeof value==='boolean'){if(key==='required')return value?'إلزامي (يمنع إضافة الوحدة بدونه)':'اختياري (يُسمح بالإضافة بدونه)';if(key==='active')return value?'نشط':'موقوف';return value?'نعم':'لا'}const maps={field:{ownerPhone:'رقم هاتف المالك',ownerName:'اسم المالك بالكامل',images:'صور الوحدة العقارية',paymentTerms:'شروط وسنوات السداد (لوحدات البيع)',rentPeriod:'فترة ودورية الإيجار (لوحدات الإيجار)',view:'إطلالة الوحدة',project:'المشروع',type:'نوع العقار',transaction:'نوع العملية',address:'العنوان',area:'المساحة',price:'السعر',status:'الحالة'},role:{broker:'بروكر',hr:'موارد بشرية',deputy:'نائب المدير',director:'قائد'},transaction:{sale:'بيع',rent:'إيجار'},status:{available:'متاح',reserved:'محجوز',sold:'تم البيع',rented:'مؤجر',archived:'مؤرشف'},scope:{personal:'شخصي',global:'عام للشركة'},audience:{all:'كل الموظفين',management:'الإدارة فقط'},channel:{telegram:'Telegram',mock:'المحاكي',whatsapp:'WhatsApp'},kind:{company:'سياسة الشركة',domain:'معرفة عقارية'},ownerDataReceived:{true:'تم إدخالها',false:'لم تُدخل'}};if(maps[key]&&Object.hasOwn(maps[key],String(value)))return maps[key][String(value)];if(Array.isArray(value))return value.length?value.map(item=>previewValue(key,item)).join('، '):'لا يوجد';if(typeof value==='object')return Object.entries(value).map(([childKey,childValue])=>(previewLabels[childKey]||childKey)+': '+previewValue(childKey,childValue)).join('، ');if(key==='area')return String(value)+' م²';if(key==='imageCount')return String(value)+' صورة';if(key==='price'||key==='downPayment')return new Intl.NumberFormat('ar-EG').format(Number(value))+' جنيه';if(key==='aiTouched')return value?'نعم':'لا';return String(value)}
function previewList(data,excluded=[]){const list=node('dl','preview-list');for(const [key,value]of Object.entries(data||{})){if(excluded.includes(key))continue;const item=node('div','preview-item');add(item,node('dt','',previewLabels[key]||key));add(item,node('dd','',previewValue(key,value)));list.append(item)}return list}
function renderProposalPreview(proposal){const root=$('proposal-content');root.replaceChildren();const kind=proposal.kind||'';const summary=add(root,node('div','preview-summary-wrap'));add(summary,node('p','preview-summary',actionLabels[kind]||'راجع تفاصيل التغيير قبل التنفيذ.'));const preview=proposal.preview||{};if(preview.code)add(root,node('p','preview-note','الوحدة: '+preview.code));if(preview.before||preview.next){const before=preview.before||{};const next=preview.next||{};const changes=Object.entries(next).filter(([key,value])=>key!=='code'&&(!proposal.preview.before||JSON.stringify(value)!==JSON.stringify(before[key])));if(changes.length){const list=add(root,node('div','change-list'));for(const [key,value]of changes){const row=add(list,node('div','change-item'));add(row,node('div','change-label',''+(previewLabels[key]||key)));const values=add(row,node('div','change-values'));for(const [label,itemValue]of [['قبل',before[key]],['بعد',value]]){const cell=add(values,node('div','change-value'));add(cell,node('strong','',label));add(cell,node('span','',previewValue(key,itemValue)))}}}if(preview.ownerDataReceived)add(root,node('p','preview-note','تم استلام بيانات المالك. لن تظهر هذه البيانات في المعاينة.'))}else if(Array.isArray(preview.entries)){for(const entry of preview.entries){const card=add(root,node('article','row'));add(card,node('strong','',entry.code||'وحدة'));add(card,previewList(entry,['code']))}}else{const details=previewList(preview,['pendingId','requiresConfirmation']);if(details.childElementCount)root.append(details)}}
async function propose(path,payload){const result=await request(path,{method:'POST',body:JSON.stringify(payload)});const proposal=result.result||result;if(!proposal.pendingId){notice('الطلب لا يحتاج معاينة إضافية.',true);return}pendingId=proposal.pendingId;renderProposalPreview(proposal);$('proposal').hidden=false;$('proposal').scrollIntoView({behavior:'smooth',block:'center'});notice('راجع التفاصيل؛ لم يُنفذ أي تغيير بعد.',true)}
async function confirmProposal(){if(!pendingId)return;const id=pendingId;const response=await request('/admin/api/confirm',{method:'POST',body:JSON.stringify({pendingId:id})});pendingId='';$('proposal').hidden=true;const warning=response.result?.photoWarning;notice(warning||'تم تنفيذ العملية بعد التأكيد.',!warning);await loadTab(activeTab)}
async function cancelProposal(){if(!pendingId)return;const id=pendingId;await request('/admin/api/cancel',{method:'POST',body:JSON.stringify({pendingId:id})});pendingId='';$('proposal').hidden=true;notice('أُلغيت المعاينة ولم يُنفذ التغيير.',true)}
async function guarded(fn){try{await fn()}catch(error){notice(error.message||'تعذر تنفيذ الطلب.')}}
function formPanel(title){const panel=node('section','panel');add(panel,node('h3','',title));return panel}
function formSubmit(form,label,handler){const submit=node('button','primary',label);submit.type='submit';form.append(submit);form.addEventListener('submit',e=>{e.preventDefault();guarded(()=>handler(new FormData(form),form))})}
function createTableSearch(placeholder,onFilter){const wrap=node('div','table-search-bar');wrap.append(icon('search',15));const input=node('input','table-search-input');input.type='search';input.placeholder=placeholder;input.setAttribute('aria-label',placeholder);wrap.append(input);input.addEventListener('input',()=>onFilter(input.value.toLowerCase().trim()));return wrap}
async function renderEmployees(data,requests,bot){employees=data.employees||[];const root=$('tab-content');root.replaceChildren();const isDirector=window.adminEmployeeRole==='director';
const guide=add(root,formPanel('إزاي تضيف حد للبوت؟'));const steps=add(guide,node('div','enroll-steps'));
const step1=add(steps,node('div','enroll-step'));add(step1,node('span','enroll-num','١'));const step1Text=add(step1,node('div','','خلّي الشخص يفتح البوت على تليجرام ويبعت أي رسالة'));if(bot&&bot.username){step1Text.append(' ');const link=add(step1Text,node('a','','t.me/'+bot.username));link.href='https://t.me/'+bot.username;link.target='_blank';link.rel='noopener noreferrer'}
const step2=add(steps,node('div','enroll-step'));add(step2,node('span','enroll-num','٢'));add(step2,node('div','','هيظهر اسمه هنا تحت «طلبات جديدة»'));
const step3=add(steps,node('div','enroll-step'));add(step3,node('span','enroll-num','٣'));add(step3,node('div','','اختار دوره واضغط «قبول»'));
const waiting=add(root,formPanel('طلبات جديدة'));const reqList=requests?.requests||[];if(!reqList.length)add(waiting,node('p','empty','مفيش طلبات جديدة. أول ما حد يبعت رسالة للبوت هيظهر هنا.'));
for(const req of reqList){const card=add(waiting,node('article','row enroll-card'));
const tgLabel=add(card,node('div','small','الاسم على تليجرام (ممكن أي حد يكتبه)'));const head=add(card,node('div','row-head'));add(head,node('strong','enroll-name',req.display_name||'بدون اسم ظاهر'));add(head,node('strong','enroll-username',req.username?'@'+req.username:'بدون @username'));add(card,node('div','small',new Date(req.created_at).toLocaleString('ar-EG')));
const nameLabel=add(card,node('label','','اسم الموظف في النظام'));const nameInput=add(nameLabel,node('input'));nameInput.type='text';nameInput.maxLength=100;nameInput.value=req.display_name||'';
const roleLabel=add(card,node('label','','الدور'));const roleSelect=add(roleLabel,node('select'));for(const [value,text]of [['broker','بروكر — يبحث في الوحدات ويجهز بوستات، مايشوفش بيانات المالك'],['deputy','نائب المدير — زي المدير'],['director','المدير — يشوف كل حاجة بما فيها بيانات المالك']]){const option=node('option','',text);option.value=value;option.disabled=value!=='broker'&&!isDirector;roleSelect.append(option)}roleSelect.value='broker';
const verify=add(card,node('label','check'));const check=add(verify,node('input'));check.type='checkbox';check.checked=false;add(verify,node('span','','اتأكدت إن ده فعلاً الشخص ده (كلمته أو شفت حسابه بنفسي)'));
const actions=add(card,node('div','row-controls'));const accept=button('قبول','primary',()=>guarded(async()=>{const name=nameInput.value.trim();if(!name){notice('اكتب اسم الموظف قبل القبول.');return}if(roleSelect.value!=='broker'&&!window.confirm('ده هيدي صلاحية يشوف بيانات الملاك. متأكد؟'))return;await request('/admin/api/enrollments/accept',{method:'POST',body:JSON.stringify({telegramUserId:req.user_id,name,role:roleSelect.value,verifiedOutsideChannel:true})});notice('تم ✅ '+name+' يقدر يكلم البوت دلوقتي.',true);await loadTab('employees')}));accept.disabled=true;check.addEventListener('change',()=>{accept.disabled=!check.checked});actions.append(accept);actions.append(button('رفض','danger',()=>guarded(async()=>{if(!window.confirm('نرفض طلب '+(req.display_name||'الحساب ده')+'؟'))return;await request('/admin/api/enrollments/'+encodeURIComponent(req.user_id)+'/reject',{method:'POST',body:'{}'});notice('تم رفض الطلب.',true);await loadTab('employees')})));
add(card,node('small','text-muted enroll-id','Telegram ID: '+req.user_id))}
const manual=add(root,node('details','policy-advanced-details'));add(manual,node('summary','policy-advanced-summary','إضافة يدوية برقم تليجرام (للمتقدمين)'));const addForm=add(manual,node('form'));addForm.append(field('اسم الموظف','name'),selectField('الدور','role',[['broker','بروكر'],['deputy','سارة / نائب'],['director','قائد']]),field('Telegram User ID','telegramUserId'));const manualVerify=node('label','check');const manualCheck=node('input');manualCheck.type='checkbox';manualCheck.required=true;manualVerify.append(manualCheck,node('span','','أؤكد أنني تحققت من هوية الموظف خارج Telegram'));addForm.append(manualVerify);formSubmit(addForm,'مراجعة بيانات الموظف',async(fd,f)=>{const telegramId=String(fd.get('telegramUserId')||'').trim();await propose('/admin/api/employees',{employeeId:'emp-'+telegramId,name:fd.get('name'),role:fd.get('role'),telegramUserId:telegramId,verifiedOutsideChannel:true});f.reset()});
const list=add(root,node('section','panel'));add(list,node('h3','','الموظفون والصلاحيات'));const stack=add(list,node('div','stack'));const employeeSearch=createTableSearch('بحث في قائمة الموظفين بالاسم أو المعرف...',(q)=>{for(const row of stack.children){const t=row.textContent?.toLowerCase()||'';row.hidden=q!==''&&!t.includes(q)}});list.insertBefore(employeeSearch,stack);for(const employee of employees){const row=add(stack,node('article','row'));const head=add(row,node('div','row-head'));add(head,node('strong','',employee.name+' · '+employee.id));add(head,node('span','badge',employee.active?'نشط':'موقوف'));add(row,node('div','small','الهويات: '+(employee.identities||[]).map(i=>({telegram:'Telegram',whatsapp:'WhatsApp',mock:'المحاكي',dashboard:'لوحة الإدارة'}[i.channel]||i.channel)+': '+i.userId).join('، ')));const controls=add(row,node('div','row-controls'));const role=node('select');for(const [value,text]of [['broker','بروكر'],['deputy','نائب'],['director','قائد']]){const option=node('option','',text);option.value=value;option.selected=employee.role===value;role.append(option)}controls.append(role,button('مراجعة تغيير الدور','secondary',()=>guarded(()=>propose('/admin/api/employees/'+encodeURIComponent(employee.id)+'/role',{role:role.value}))));const permission=node('label','check');const access=node('input');access.type='checkbox';access.checked=(employee.permissions||[]).includes('contacts.read');access.disabled=employee.role==='broker'||window.adminEmployeeRole!=='director';permission.append(access,node('span','','السماح ببيانات تواصل خاصة'));controls.append(permission,button('مراجعة الصلاحية','secondary',()=>guarded(()=>propose('/admin/api/employees/'+encodeURIComponent(employee.id)+'/permissions',{permissions:access.checked?['contacts.read']:[]}))));if(employee.active&&employee.id!==window.adminEmployeeId)controls.append(button('إيقاف الحساب','danger',()=>guarded(()=>propose('/admin/api/employees/'+encodeURIComponent(employee.id)+'/disable',{}))));if(!employee.active)controls.append(button('إعادة التفعيل','secondary',()=>guarded(async()=>{if(!window.confirm('إعادة تفعيل حساب هذا الموظف؟'))return;await request('/admin/api/employees/'+encodeURIComponent(employee.id)+'/enable',{method:'POST',body:'{}'});notice('تمت إعادة تفعيل الحساب.',true);await loadTab('employees')})));}}
async function renderBehavior(behavior,policies,docs){const root=$('tab-content');root.replaceChildren();const grid=add(root,node('div','grid'));const memory=add(grid,formPanel('ذاكرة المساعد'));add(memory,node('p','small','الذاكرة الشخصية خاصة بحسابك. اختر «قاعدة عامة» فقط لو المقصود كل الموظفين. لا تحفظ بيانات عملاء أو ملاك.'));const form=add(memory,node('form'));form.append(field('التفضيل أو طريقة العمل','value','textarea'),selectField('النطاق','scope',[['personal','شخصي لي فقط'],['global','قاعدة عامة للشركة']]));formSubmit(form,'مراجعة التفضيل',async(fd,f)=>{await propose('/admin/api/memory',{value:fd.get('value'),scope:fd.get('scope')});f.reset()});const undo=node('div','row-controls');undo.append(selectField('تراجع عن آخر تحديث','scope',[['personal','ذاكرتي الشخصية'],['global','ذاكرة الشركة العامة']]),button('مراجعة التراجع','secondary',()=>guarded(async()=>{const scope=undo.querySelector('select').value;await propose('/admin/api/memory/undo',{scope})})));memory.append(undo);for(const [title,rows]of [['آخر تفضيلاتي',behavior?.personal||[]],['آخر القواعد العامة',behavior?.global||[]]]){const box=add(memory,node('div','stack'));add(box,node('strong','',title));for(const r of rows.slice(0,5))add(box,node('div','row small',r.value+' · '+new Date(r.created_at).toLocaleString('ar-EG')))}const policy=add(grid,formPanel('الحقول الإلزامية لإضافة الوحدات'));add(policy,node('p','small','تحدد هذه الشروط البيانات التي يمنع المساعد إتمام إضافة أي وحدة بدونها. في حال نقص أي حقل إلزامي، يرفض المساعد تسجيل الوحدة ويطلب استكماله فورًا.'));const coreBox=add(policy,node('div','policy-core-box'));const coreHead=add(coreBox,node('div','policy-core-header'));coreHead.append(icon('alert',15),node('strong','','حقول أساسية إجبارية دائمًا (لحماية صحة السجل العقاري)'));add(coreBox,node('p','policy-core-desc','هذه الحقول إجبارية في كل عملية إضافة ولا يمكن تعطيلها لضمان صحة بيانات العقارات:'));const corePills=add(coreBox,node('div','policy-core-pills'));const fieldRules=policies?.fields||[];for(const item of fieldRules.filter(f=>f.core)){const pill=add(corePills,node('span','policy-core-pill'));pill.textContent='✓ '+item.label;pill.title='حقل أساسي إلزامي دائماً ('+item.key+')'}
const allPolicyList=policies?.policies||[];
const customFields=fieldRules.filter(f=>!f.core);
const fieldsList=add(policy,node('div','policy-fields-list'));
for(const item of customFields){const isRequired=Boolean(item.required);
const card=add(fieldsList,node('div','policy-field-card'));
const top=add(card,node('div','policy-field-top'));
add(top,node('div','policy-field-title',item.label));
const badge=add(top,node('span',isRequired?'policy-badge-req':'policy-badge-opt'));
badge.textContent=isRequired?'إلزامي لإضافة الوحدة 🔴':'اختياري (يُسمح بدونها) ⚪';
const bottom=add(card,node('div','policy-field-bottom'));
const statusNote=node('span','small',isRequired?'الوحدة لن تُقبل إلا بوجود هذا الحقل':'يمكن إضافة الوحدة بدون هذا الحقل');
const toggleBtn=button(isRequired?'جعله اختياريًا ⚪':'جعله إلزاميًا 🔴',isRequired?'policy-btn-toggle btn-secondary':'policy-btn-toggle btn-primary',e=>guarded(async()=>{const btn=e.currentTarget;
const originalText=btn.textContent;
btn.disabled=true;
btn.textContent='جاري التحديث...';
try{const propRes=await request('/admin/api/field-policy',{method:'POST',body:JSON.stringify({field:item.key,required:!isRequired})});
const pId=propRes.result?.pendingId||propRes.pendingId;
if(pId){await request('/admin/api/confirm',{method:'POST',body:JSON.stringify({pendingId:pId})});
pendingId='';
const pBox=$('proposal');
if(pBox)pBox.hidden=true}notice('تم '+(!isRequired?'جعل «'+item.label+'» إلزاميًا بنجاح 🔴':'جعل «'+item.label+'» اختياريًا بنجاح ⚪'),true);
await loadTab('behavior');
}catch(err){notice(err.message||'تعذر تحديث قاعدة الحقل.');
btn.disabled=false;
btn.textContent=originalText;
}}));
bottom.append(statusNote,toggleBtn)}const advancedDetails=add(policy,node('details','policy-advanced-details'));
add(advancedDetails,node('summary','policy-advanced-summary','⚙️ تخصيص استثناء لمشروع أو نوع عقار محدد'));
add(advancedDetails,node('p','small','استخدم هذا القسم إذا أردت استثناء مشروع معين أو نوع عقار محدد من قاعدة الحقول.'));
const advForm=add(advancedDetails,node('form','policy-advanced-form'));
advForm.append(selectField('الحقل المطلوب تخصيصه','field',customFields.map(f=>[f.key,f.label])),selectField('الشرط المطلوب لهذا الاستثناء','reqSelect',[['true','إلزامي (يمنع إضافة الوحدة بدونه)'],['false','اختياري (يسمح بإضافة الوحدة بدونه)']]),field('المشروع (اختياري - لتطبيقه على مشروع محدد فقط)','project','text',false),field('نوع العقار (اختياري - مثل: شقة، فيلا)','type','text',false),selectField('نوع العملية (اختياري)','transaction',[['','الكل'],['sale','بيع فقط'],['rent','إيجار فقط']]));
formSubmit(advForm,'حفظ وتطبيق الاستثناء فوراً',async(fd,f)=>{const body={field:fd.get('field'),required:fd.get('reqSelect')==='true'};
if(fd.get('project'))body.project=String(fd.get('project')).trim();
if(fd.get('type'))body.type=String(fd.get('type')).trim();
if(fd.get('transaction'))body.transaction=fd.get('transaction');
const propRes=await request('/admin/api/field-policy',{method:'POST',body:JSON.stringify(body)});const pId=propRes.result?.pendingId||propRes.pendingId;if(pId){await request('/admin/api/confirm',{method:'POST',body:JSON.stringify({pendingId:pId})});pendingId='';const pBox=$('proposal');if(pBox)pBox.hidden=true}f.reset();notice('تم حفظ وتطبيق استثناء الحقل بنجاح ✅',true);await loadTab('behavior');});
const customExceptions=allPolicyList.filter(p=>p.policy.project||p.policy.type||p.policy.transaction);if(customExceptions.length){const excSection=add(policy,node('div','policy-custom-box'));add(excSection,node('strong','small','الاستثناءات الخاصة المسجلة:'));const excList=add(excSection,node('div','stack'));for(const item of customExceptions){const row=add(excList,node('div','row small'));const fieldName=(fieldRules.find(f=>f.key===item.policy.field)?.label)||item.policy.field;const scopeDesc=[item.policy.project?'مشروع: '+item.policy.project:'',item.policy.type?'نوع: '+item.policy.type:'',item.policy.transaction?({sale:'بيع',rent:'إيجار'}[item.policy.transaction]||item.policy.transaction):''].filter(Boolean).join(' · ');add(row,node('strong','',fieldName+' ('+(item.policy.required?'إلزامي':'اختياري')+')'));add(row,node('span','text-muted',(scopeDesc||'استثناء مخصص')+' · '+new Date(item.createdAt).toLocaleDateString('ar-EG')))}}const cardData=await request('/admin/api/card-fields').catch(()=>({fields:[]}));const cardPanel=formPanel('الحقول اللي البوت يبعتها مع الوحدة');grid.append(cardPanel);add(cardPanel,node('p','small','الحقول المفعّلة تظهر في رد البوت مع كل وحدة. ألغِ تفعيل أي حقل لإيقافه (مثل الاطلالة). رقم الوحدة والمشروع والحالة تظهر دائمًا.'));const cardForm=node('form');cardPanel.append(cardForm);for(const item of cardData.fields||[]){const lab=node('label','check');const input=node('input');input.type='checkbox';input.name=item.key;input.checked=!item.hidden;lab.append(input,node('span','',item.label));cardForm.append(lab)}formSubmit(cardForm,'حفظ الحقول',async(fd)=>{const hidden=(cardData.fields||[]).filter(item=>!fd.has(item.key)).map(item=>item.key);await request('/admin/api/card-fields',{method:'POST',body:JSON.stringify({hidden})});notice('تم حفظ الحقول اللي البوت يبعتها ✅',true);await loadTab('behavior');});const knowledge=add(root,node('section','panel'));add(knowledge,node('h3','','مصادر المعرفة المعتمدة'));const ds=add(knowledge,node('div','stack'));const docRows=Array.isArray(docs?.result)?docs.result:(docs?.result?.sources||docs?.sources||[]);for(const doc of docRows){const row=add(ds,node('div','row'));add(row,node('div','row-head')).append(node('strong','',doc.title||doc.id),node('span','badge',doc.revoked?'مسحوب':'نشط'));add(row,node('div','small',(doc.id||'')+' · '+(doc.audience||'')+' · '+(doc.source||'')+' · '+(doc.approved_at?new Date(doc.approved_at).toLocaleDateString('ar-EG'):'')));if(!doc.revoked)row.append(button('مراجعة سحب المصدر','danger',()=>guarded(()=>propose('/admin/api/knowledge/'+encodeURIComponent(doc.id)+'/revoke',{}))))}if(!docRows.length)add(ds,node('p','empty','لا توجد مصادر معتمدة ظاهرة حاليًا.'));const kform=add(knowledge,node('form'));kform.className='grid';kform.append(field('معرّف ثابت بالإنجليزية','id'),field('عنوان المصدر','title'),selectField('التصنيف','kind',[['company','سياسة الشركة'],['domain','معرفة عقارية']]),selectField('الجمهور','audience',[['all','كل الموظفين'],['management','الإدارة فقط']]),field('مرجع المصدر (يدوي أو رابط عام موثوق)','source'),field('نص المصدر','text','textarea'));formSubmit(kform,'مراجعة إضافة المصدر',async(fd,f)=>{await propose('/admin/api/knowledge',{id:fd.get('id'),title:fd.get('title'),kind:fd.get('kind'),audience:fd.get('audience'),source:fd.get('source'),text:fd.get('text'),demo:true});f.reset()})}
const AUDIT_CATEGORIES=[['units','وحدات','cat-units'],['price','أسعار','cat-price'],['permissions','صلاحيات','cat-permissions'],['privacy','خصوصية','cat-privacy'],['reports','تقارير','cat-reports'],['knowledge','المعرفة والقواعد','cat-knowledge'],['other','أخرى','cat-other']];
const AUDIT_STATUS={done:['تم','st-done'],failed:['فشل','st-failed'],uncertain:['غير مؤكد','st-uncertain'],pending:['بانتظار التأكيد','st-pending'],cancelled:['ملغي','st-cancelled'],expired:['انتهت','st-cancelled']};
const AUDIT_ACTIONS=[['','الكل',''],['add','إضافة','action-add'],['edit','تعديل','action-edit'],['delete','مسح','action-delete']];
const AUDIT_STATUSES=[['','كل الحالات'],['done','تم'],['problem','فشل أو غير مؤكد'],['failed','فشل'],['uncertain','غير مؤكد'],['pending','بانتظار التأكيد'],['cancelled','ملغي'],['expired','انتهت']];
const auditState={period:'today',fromDay:'',toDay:'',employeeId:'',action:'',code:'',status:'',technical:false,items:[],total:0,nextCursor:null,dayLabels:{},seq:0};
function auditCategory(key){return AUDIT_CATEGORIES.find(c=>c[0]===key)||[key,'تقني','cat-technical']}
function auditOperation(item){return AUDIT_ACTIONS.find(a=>item.action&&a[0]===item.action)||auditCategory(item.category)}
function auditTime(ms){return new Date(ms).toLocaleTimeString('ar-EG',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit'})}
function auditStamp(ms){return new Date(ms).toLocaleString('en-GB',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}
function auditParams(cursor){
  const p=new URLSearchParams();
  if(auditState.period==='custom'){if(auditState.fromDay)p.set('fromDay',auditState.fromDay);if(auditState.toDay)p.set('toDay',auditState.toDay);}
  else p.set('period',auditState.period);
  if(auditState.employeeId)p.set('employeeId',auditState.employeeId);
  if(auditState.action)p.set('action',auditState.action);
  if(auditState.code)p.set('code',auditState.code);
  if(auditState.status)p.set('status',auditState.status);
  if(auditState.technical)p.set('technical','1');
  if(cursor)p.set('cursor',String(cursor));
  return p.toString();
}
function auditOption(select,value,text){const o=node('option','',text);o.value=value;select.append(o);}
function auditLabelled(text,control){const label=node('label','audit-field');label.append(node('span','',text),control);return label;}
function auditRow(item,onOpen){
  const row=node('button','audit-row');row.type='button';row.setAttribute('aria-label',item.sentence);
  const category=auditOperation(item);
  row.append(node('span','audit-time',auditTime(item.time)));
  row.append(node('span','audit-cat '+category[2],category[1]));
  row.append(node('strong','audit-actor',item.employeeName),node('span','audit-sentence',item.sentence));
  if(item.priceChanged){
    const price=item.diff.find(d=>d.field==='السعر'||d.field.endsWith(' · السعر'));
    if(price&&price.before!==null&&price.after!==null){const chip=node('span','audit-price',price.before+' → '+price.after);chip.dir='ltr';row.append(chip);}
  }
  const status=AUDIT_STATUS[item.status]||['','st-cancelled'];
  row.append(node('span','audit-status '+status[1],item.statusLabel||status[0]));
  row.addEventListener('click',()=>onOpen(item));
  return row;
}
function auditConversationMessage(entry){
  const box=node('div','audit-msg '+(entry.role==='user'?'user':'bot'));
  box.append(node('span','audit-msg-role',entry.role==='user'?'الموظف':'المساعد'));
  box.append(document.createTextNode(entry.content||''));
  return box;
}
async function openAuditDrawer(item){
  const modal=$('audit-modal');if(!modal)return;
  $('audit-modal-title').textContent=item.sentence;
  const badge=$('audit-modal-badge');const status=AUDIT_STATUS[item.status]||['','st-cancelled'];badge.textContent=item.statusLabel||status[0];badge.className='audit-status '+status[1];
  const body=$('audit-modal-body');body.replaceChildren();
  const actions=$('audit-modal-actions');actions.replaceChildren();
  actions.append(node('span','audit-opid','معرف العملية: '+(item.operationId||'—')));
  const meta=add(body,node('div','audit-meta'));
  const addMeta=(label,value)=>{const cell=add(meta,node('div',''));add(cell,node('small','',label));add(cell,node('strong','',value));};
  addMeta('الوقت',auditStamp(item.time));
  addMeta('المنفذ',item.employeeName||'مشغل النظام');
  addMeta('العملية',auditOperation(item)[1]);
  addMeta('الوحدة',item.codes&&item.codes.length>1?item.codes.join('، '):(item.code||'—'));
  add(body,node('h4','audit-section-title','التغييرات'));
  if(!item.diff.length){add(body,node('p','small','مفيش تغييرات مسجلة لهذه العملية.'));}
  else{
    const table=add(body,node('table','audit-diff'));
    const head=add(table,node('thead',''));const headRow=add(head,node('tr',''));
    for(const label of ['الحقل','قبل','بعد'])add(headRow,node('th','',label));
    const tbody=add(table,node('tbody',''));
    for(const entry of item.diff){
      const tr=add(tbody,node('tr',''));
      add(tr,node('td','',entry.field));
      if(entry.masked){add(tr,node('td','','—'));add(tr,node('td','audit-new','اتعدلت'));continue;}
      const before=add(tr,node('td','audit-old',entry.before===null?'—':entry.before));before.dir='ltr';
      const after=add(tr,node('td','audit-new',entry.after===null?'—':entry.after));after.dir='ltr';
    }
  }
  if(item.action){
    add(body,node('h4','audit-section-title','المحادثة'));
    const chat=add(body,node('div','audit-chat'));
    const manual=item.kind==='manual';
    const hasChannel=item.employeeId&&['telegram','whatsapp','mock'].includes(item.source);
    if(manual||!hasChannel){
      add(chat,node('p','small',manual?'تعديل يدوي من الشيت مباشرة — مفيش محادثة':'مفيش محادثة مرتبطة بالعملية دي.'));
    }else{
      add(chat,node('p','small','جاري تحميل المحادثة...'));
      if(!modal.open)modal.showModal();
      try{
        const details=await request('/admin/api/audit/'+encodeURIComponent(item.id));
        chat.replaceChildren();
        const messages=details.conversation||[];
        if(!messages.length)add(chat,node('p','small','مفيش محادثة مرتبطة بالعملية دي.'));
        for(const entry of messages)chat.append(auditConversationMessage(entry));
      }catch(error){chat.replaceChildren(node('p','small',error.message||'تعذر تحميل المحادثة.'));}
      return;
    }
  }
  if(!modal.open)modal.showModal();
}
async function exportAudit(){
  const rows=[['الوقت','العملية','الكود','مين','التفاصيل']];
  const params=new URLSearchParams(auditParams(0));
  const items=[];
  try{
    while(true){
      const data=await request('/admin/api/audit?'+params);
      items.push(...data.days.flatMap(day=>day.items));
      if(!data.nextCursor)break;
      params.set('cursor',data.nextCursor);
    }
  }catch(error){notice(error.message||'تعذر تصدير السجل.');return;}
  if(!items.length){notice('مفيش نشاط يتصدّر في الفترة دي.');return;}
  for(const item of items){
    const changes=item.diff.map(d=>d.masked?d.field+' اتعدلت':d.field+' '+(d.before===null?'—':d.before)+' → '+(d.after===null?'—':d.after)).join(' | ');
    rows.push([auditStamp(item.time),auditOperation(item)[1],item.codes?.join(' ')||item.code||'',item.employeeName,[item.sentence,item.statusLabel,changes].filter(Boolean).join(' · ')]);
  }
  const csvCell=value=>'"'+String(value===null||value===undefined?'':value).split('"').join('""')+'"';
  const text=rows.map(row=>row.map(csvCell).join(',')).join(String.fromCharCode(13,10));
  const blob=new Blob([String.fromCharCode(0xFEFF)+text],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const link=node('a');link.href=url;link.download='سجل-النشاط-'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function renderAudit(){
  const root=$('tab-content');root.replaceChildren();
  Object.assign(auditState,{period:'today',fromDay:'',toDay:'',employeeId:'',action:'',code:'',status:'',technical:false,items:[],total:0,nextCursor:null});
  const panel=add(root,node('div','panel audit-panel'));
  const head=add(panel,node('div','panel-head-group'));
  add(head,node('h3','','سجل النشاط'));
  add(head,node('p','small','اللي اتعمل في الوحدات والأسعار والصلاحيات والخصوصية، مرتب بالوقت. اضغط على أي سطر لعرض التفاصيل.'));
  const stats=add(panel,node('div','audit-stats'));
  const statCards={};const statValues={};
  for(const [key,label] of [['add','إضافات'],['edit','تعديلات'],['delete','مسح'],['failedOrUncertain','مشاكل']]){
    const card=add(stats,button('','audit-stat',()=>{
      const problem=key==='failedOrUncertain';
      auditState.status=statusSelect.value=problem?'problem':'done';
      selectAction(problem?'':key);
    }));
    add(card,node('span','audit-stat-label',label));statValues[key]=add(card,node('strong','audit-stat-value','—'));statCards[key]=card;
  }
  const toolbar=add(panel,node('div','audit-toolbar'));
  const actionChips=add(toolbar,node('div','audit-chips audit-action-chips'));
  actionChips.setAttribute('role','group');actionChips.setAttribute('aria-label','العملية');
  const actionButtons=new Map();
  const syncActions=()=>{for(const [key,chip] of actionButtons){const active=key===auditState.action;chip.classList.toggle('active',active);chip.setAttribute('aria-pressed',String(active));}};
  const selectAction=key=>{auditState.action=key;syncActions();reloadAudit();};
  for(const [key,label] of AUDIT_ACTIONS)actionButtons.set(key,add(actionChips,button(label,'audit-chip',()=>selectAction(key))));
  syncActions();
  const chips=add(toolbar,node('div','audit-chips'));
  const chipEls={};
  const customRow=node('div','audit-custom');customRow.hidden=true;
  const fromInput=node('input','audit-select');fromInput.type='date';fromInput.setAttribute('aria-label','من تاريخ');
  const toInput=node('input','audit-select');toInput.type='date';toInput.setAttribute('aria-label','إلى تاريخ');
  customRow.append(auditLabelled('من',fromInput),auditLabelled('إلى',toInput));
  toolbar.append(customRow);
  const syncChips=()=>{for(const key in chipEls){chipEls[key].classList.toggle('active',key===auditState.period);chipEls[key].setAttribute('aria-pressed',String(key===auditState.period));}};
  for(const [key,label] of [['today','النهاردة'],['yesterday','امبارح'],['7d','٧ أيام'],['30d','٣٠ يوم'],['custom','مخصص']]){
    const chip=button(label,'audit-chip',()=>{auditState.period=key;syncChips();customRow.hidden=key!=='custom';if(key!=='custom')reloadAudit();});
    chipEls[key]=chip;chips.append(chip);
  }
  const controls=add(toolbar,node('div','audit-controls'));
  const employeeSelect=node('select','audit-select');employeeSelect.setAttribute('aria-label','الموظف');auditOption(employeeSelect,'','كل الموظفين');
  const statusSelect=node('select','audit-select');statusSelect.setAttribute('aria-label','الحالة');for(const [value,text] of AUDIT_STATUSES)auditOption(statusSelect,value,text);
  const codeInput=node('input','audit-select audit-code');codeInput.type='search';codeInput.placeholder='بحث بكود الوحدة مثل M-12';codeInput.setAttribute('aria-label','كود الوحدة');
  const techLabel=node('label','audit-check');const techInput=node('input');techInput.type='checkbox';techLabel.append(techInput,node('span','','إظهار السجل التقني'));
  const exportButton=button('تصدير Excel','secondary audit-export',()=>exportAudit());
  controls.append(employeeSelect,statusSelect,codeInput);
  add(toolbar,node('div','audit-controls')).append(techLabel,exportButton);
  employeeSelect.addEventListener('change',()=>{auditState.employeeId=employeeSelect.value;reloadAudit();});
  statusSelect.addEventListener('change',()=>{auditState.status=statusSelect.value;reloadAudit();});
  techInput.addEventListener('change',()=>{auditState.technical=techInput.checked;reloadAudit();});
  let codeTimer=null;
  codeInput.addEventListener('input',()=>{clearTimeout(codeTimer);codeTimer=setTimeout(()=>{auditState.code=codeInput.value.trim();reloadAudit();},350);});
  const onCustomDates=()=>{auditState.fromDay=fromInput.value;auditState.toDay=toInput.value;if(fromInput.value||toInput.value)reloadAudit();};
  fromInput.addEventListener('change',onCustomDates);toInput.addEventListener('change',onCustomDates);

  const listWrap=add(panel,node('div','audit-list'));
  const footer=add(panel,node('div','audit-footer'));
  const countText=add(footer,node('span','small audit-count',''));
  const moreButton=button('تحميل المزيد','secondary audit-more',()=>loadMoreAudit());
  moreButton.hidden=true;footer.append(moreButton);

  function paintStats(summary){
    for(const key in statValues)statValues[key].textContent=Number(summary[key]||0).toLocaleString('en-US');
    statCards.failedOrUncertain.classList.toggle('alert',Number(summary.failedOrUncertain||0)>0);
  }
  function fillEmployees(list){
    const current=employeeSelect.value;employeeSelect.replaceChildren();auditOption(employeeSelect,'','كل الموظفين');
    for(const e of list)auditOption(employeeSelect,e.id,e.name);
    employeeSelect.value=list.some(e=>e.id===current)?current:'';
  }
  function paint(){
    listWrap.replaceChildren();
    const items=auditState.items;
    if(!items.length){listWrap.append(node('div','audit-empty','مفيش نشاط في الفترة دي'));}
    let currentDate=null,group=null;
    for(const item of items){
      if(item.date!==currentDate){
        currentDate=item.date;
        group=add(listWrap,node('section','audit-day'));
        const dayHead=add(group,node('div','audit-day-head'));
        add(dayHead,node('strong','',auditState.dayLabels[item.date]||item.date));
        if(auditState.dayLabels[item.date])add(dayHead,node('span','',item.date));
      }
      group.append(auditRow(item,openAuditDrawer));
    }
    countText.textContent=items.length?('معروض '+items.length.toLocaleString('en-US')+' من '+auditState.total.toLocaleString('en-US')):'';
    moreButton.hidden=!auditState.nextCursor;
  }
  function absorb(data){
    for(const day of data.days)auditState.dayLabels[day.date]=day.label;
    return data.days.reduce((all,day)=>all.concat(day.items),[]);
  }
  async function reloadAudit(){
    const seq=++auditState.seq;
    listWrap.replaceChildren(node('div','audit-loading','جاري تحميل السجل...'));
    try{
      const data=await request('/admin/api/audit?'+auditParams(0));
      if(seq!==auditState.seq)return;
      auditState.items=absorb(data);
      auditState.total=data.total||0;
      auditState.nextCursor=data.nextCursor;
      fillEmployees(data.employees||[]);
      paintStats(data.summary||{});
      paint();
    }catch(error){
      if(seq!==auditState.seq)return;
      listWrap.replaceChildren(node('div','audit-empty',error.message||'تعذر تحميل السجل.'));
      countText.textContent='';moreButton.hidden=true;
    }
  }
  async function loadMoreAudit(){
    if(!auditState.nextCursor)return;
    const seq=auditState.seq;moreButton.disabled=true;
    try{
      const data=await request('/admin/api/audit?'+auditParams(Number(auditState.nextCursor)));
      if(seq!==auditState.seq)return;
      auditState.items=auditState.items.concat(absorb(data));
      auditState.nextCursor=data.nextCursor;
      paint();
    }catch(error){notice(error.message||'تعذر تحميل المزيد.');}
    finally{moreButton.disabled=false;}
  }
  syncChips();
  await reloadAudit();
}
async function renderReplyQuality(){
  const root=$('tab-content'),data=await request('/admin/api/reply-quality');
  root.replaceChildren();
  if(!data.items.length)add(root,node('p','empty','مفيش ملاحظات مسجلة.'));
  for(const item of data.items){
    const panel=add(root,formPanel(item.rating==='down'?'👎':item.rating==='implicit'?'اعتراض أو تكرار':item.rating));
    add(panel,node('p','',item.question));
    add(panel,node('p','',item.reply));
    if(item.reason)add(panel,node('p','small',item.reason));
    const path='/admin/api/reply-quality/'+item.kind+'/'+encodeURIComponent(item.id);
    async function save(payload){await request(path,{method:'POST',body:JSON.stringify(payload)});await renderReplyQuality()}
    if(item.review_status==='example'){add(panel,node('p','small','اتحولت لمثال'));continue}
    if(item.review_status==='reviewed')add(panel,node('p','small','تمت المراجعة'));
    else add(panel,button('تمت المراجعة','secondary',()=>guarded(()=>save({action:'reviewed'}))));
    if(window.adminEmployeeRole!=='director')continue;
    const form=add(panel,node('form'));
    const tool=add(form,node('input'));tool.name='tool';tool.required=true;tool.placeholder='اسم الأداة';tool.setAttribute('aria-label','اسم الأداة');
    const args=add(form,node('textarea'));args.name='args';args.required=true;args.placeholder='معاملات الأداة JSON';args.setAttribute('aria-label','معاملات الأداة JSON');
    formSubmit(form,'اتحولت لمثال',async fd=>{let parsed;try{parsed=JSON.parse(fd.get('args'))}catch{throw new Error('اكتب معاملات الأداة بصيغة JSON صالحة.')}await save({action:'example',tool:fd.get('tool'),args:parsed})});
  }
}
async function renderConversations(targetEmployeeId='',targetChannel=''){const root=$('tab-content');root.replaceChildren();if(!employees.length){try{const empData=await request('/admin/api/employees');employees=empData.employees||[]}catch{}}const panel=add(root,formPanel('قراءة نص محادثة — يُسجل طلب الاطلاع'));const form=add(panel,node('form'));const empField=selectField('الموظف','employeeId',employees.map(e=>[e.id,e.name+' · '+e.id]));if(targetEmployeeId){const sel=empField.querySelector('select');if(sel)sel.value=targetEmployeeId}const channelField=selectField('القناة','channel',[['telegram','Telegram'],['mock','المحاكي'],['whatsapp','WhatsApp']]);if(targetChannel){const sel=channelField.querySelector('select');if(sel)sel.value=targetChannel}form.append(empField,channelField);const results=add(root,node('section','panel'));results.id='conversation-results';results.hidden=true;add(results,node('h3','','المحادثة'));const noticeText=add(results,node('p','small',''));const listArea=add(results,node('div','conversation-list'));const olderButton=button('أقدم','secondary',()=>guarded(()=>loadConversation(olderButton.dataset.emp,olderButton.dataset.chan,Number(olderButton.dataset.before))));olderButton.hidden=true;results.append(olderButton);async function loadConversation(empId,chan,before){results.hidden=false;olderButton.hidden=true;if(!before){listArea.replaceChildren();noticeText.textContent='جاري جلب المحادثة...'}try{const query='/admin/api/transcripts?employeeId='+encodeURIComponent(empId)+'&channel='+encodeURIComponent(chan)+(before?'&before='+encodeURIComponent(String(before)):'');const data=await request(query);noticeText.textContent=data.notice||'';const fragment=document.createDocumentFragment();for(const item of data.entries||[]){const bubble=add(fragment,node('div','conversation'));add(bubble,node('strong','',item.role==='user'?'الموظف ('+empId+')':'المساعد الذكي'));add(bubble,node('div','',item.content));add(bubble,node('span','small',new Date(item.created_at).toLocaleString('ar-EG')))}listArea.prepend(fragment);if(!listArea.children.length)add(listArea,node('p','empty','لا توجد رسائل محفوظة ضمن فترة الاحتفاظ.'));if(data.hasMore&&data.nextBefore){olderButton.dataset.emp=empId;olderButton.dataset.chan=chan;olderButton.dataset.before=String(data.nextBefore);olderButton.hidden=false}}catch(err){noticeText.textContent='تعذر جلب المحادثة: '+(err.message||'خطأ')}}formSubmit(form,'طلب الاطلاع على آخر 30 يومًا',async fd=>{await loadConversation(fd.get('employeeId'),fd.get('channel'))});if(targetEmployeeId&&targetChannel){await loadConversation(targetEmployeeId,targetChannel)}}
async function renderWorkflows(list){const root=$('tab-content');root.replaceChildren();const panel=add(root,formPanel('إنشاء أمر مركب من أدوات المساعد'));add(panel,node('p','small','صف بالعربي النتيجة المطلوبة. سيقترح المساعد خطوات من الأدوات المعتمدة فقط، ثم تختبر على بيانات وهمية قبل النشر. لا يدعم كودًا حرًا أو SQL أو تصديرًا أو صلاحيات إدارية.'));const form=add(panel,node('form'));form.append(field('وصف الأمر الذي تريد إضافته','description','textarea'));formSubmit(form,'اقتراح أمر',async(fd,f)=>{const result=await request('/admin/api/workflows/draft',{method:'POST',body:JSON.stringify({description:fd.get('description')})});f.reset();await renderWorkflows();await renderWorkflowHistory();renderWorkflowDraft(result)});const stack=add(root,node('div','stack'));for(const w of list?.workflows||[]){const row=add(stack,node('article','row'));add(row,node('strong','',w.name+' · '+({draft:'مسودة',published:'منشور',revoked:'موقوف'}[w.status]||'حالة غير معروفة')+' · نسخة '+w.version));add(row,node('div','small',w.description));const actions=add(row,node('div','row-controls'));actions.append(button('عرض الخطوات','secondary',()=>renderWorkflowDraft(w)),button('اختبار وهمي','secondary',()=>guarded(async()=>{const result=await request('/admin/api/workflows/'+encodeURIComponent(w.id)+'/test',{method:'POST',body:'{}'});w.testResult=result;notice(result.passed?'نجح الاختبار الوهمي للأدوار المعروضة.':'فشل الاختبار؛ راجع تفاصيله.',!!result.passed);renderWorkflowDraft(w)})));if(w.status==='draft')actions.append(button('نشر بعد نجاح الاختبار','primary',()=>guarded(async()=>{if(!w.testResult?.passed)throw new Error('شغّل الاختبار الوهمي واجتزّه قبل النشر.');if(!confirm('تأكيد نشر هذا الأمر للموظفين المسموح لهم؟'))return;const result=await request('/admin/api/workflows/'+encodeURIComponent(w.id)+'/publish',{method:'POST',body:JSON.stringify({confirm:true})});notice('تم نشر النسخة '+result.version+'.',true);await loadTab('workflows')})));else actions.append(button('إيقاف الأمر','danger',()=>guarded(async()=>{if(!confirm('تأكيد إيقاف هذا الأمر؟'))return;await request('/admin/api/workflows/'+encodeURIComponent(w.id)+'/revoke',{method:'POST',body:JSON.stringify({confirm:true})});notice('تم إيقاف الأمر.',true);await loadTab('workflows')})))}}
async function renderWorkflowHistory(){const list=await request('/admin/api/workflows');const root=$('tab-content'),panel=add(root,node('section','panel'));add(panel,node('h3','','نسخ الأوامر المنشورة'));for(const w of list.workflows||[]){if(!(w.versions||[]).length)continue;const row=add(panel,node('div','row'));add(row,node('strong','',w.name));const controls=add(row,node('div','row-controls'));const version=selectField('اختر نسخة سابقة','version',w.versions.map(v=>[String(v.version),'نسخة '+v.version+' · '+new Date(v.created_at).toLocaleDateString('ar-EG')]));controls.append(version,button('استرجاع النسخة','secondary',()=>guarded(async()=>{if(!confirm('تأكيد نشر النسخة المختارة من سجل الأوامر؟'))return;await request('/admin/api/workflows/'+encodeURIComponent(w.id)+'/rollback',{method:'POST',body:JSON.stringify({version:Number(version.querySelector('select').value),confirm:true})});notice('تم نشر نسخة مسترجعة من السجل.',true);await renderWorkflows();await renderWorkflowHistory()})))}}
function renderWorkflowDraft(w){const root=$('tab-content'),detail=add(root,node('section','panel'));const plan=w.plan||{};const tools={search_properties:'البحث عن وحدات',get_property_details:'عرض تفاصيل وحدة',compare_properties:'مقارنة وحدات',get_property_images:'إرسال صور وحدة',create_property:'إضافة وحدة',propose_property_update:'تعديل بيانات وحدة',archive_property:'إخفاء وحدة من المتاح',generate_inventory_report:'إنشاء تقرير مخزون'};add(detail,node('h3','','مراجعة الأمر المقترح'));add(detail,node('p','preview-summary',w.name||plan.name||'أمر جديد'));add(detail,node('p','small',w.description||plan.description||''));const audience=plan.audience||[];if(audience.length)add(detail,node('p','preview-note','سيكون متاحًا لـ: '+previewValue('role',audience)));if(plan.inputs?.length){const inputs=add(detail,node('div','stack'));add(inputs,node('strong','','المعلومات التي سيطلبها من الموظف'));for(const input of plan.inputs)add(inputs,node('div','row small',input.label+' · '+(input.required?'مطلوب':'اختياري')))}if(plan.steps?.length){const steps=add(detail,node('div','stack'));add(steps,node('strong','','الخطوات التي سينفذها'));for(const [index,step]of plan.steps.entries()){const row=add(steps,node('article','row'));add(row,node('strong','',(index+1)+'. '+(tools[step.tool]||step.tool)));if(step.args&&Object.keys(step.args).length)add(row,previewList(step.args))}}if(w.testResult){const passed=!!w.testResult.passed;add(detail,node('p',passed?'preview-note':'notice',passed?'نجح الاختبار على بيانات تجريبية.':'لم يجتز الأمر الاختبار التجريبي.'));}detail.scrollIntoView({behavior:'smooth',block:'center'})}
function renderDataQuality({report}){
  const root=$('tab-content');
  root.replaceChildren();
  const panel=add(root,node('section','panel'));
  add(panel,node('h3','','جودة بيانات الشيت'));
  if(!report){
    add(panel,node('p','empty','تقرير الجودة متاح لمخزون Google Sheets.'));
    return;
  }
  add(panel,node('p','','الصفوف المتخطاة: '+report.skippedRows));
  if(!report.issues.length)add(panel,node('p','empty','لا توجد مشاكل مرصودة.'));
  for(const issue of report.issues){
    const row=add(panel,node('div','row'));
    add(row,node('strong','',issue.label+' · '+issue.count));
    if(issue.codes.length)add(row,node('div','small',issue.codes.join('، ')));
  }
}
async function renderSchedules(data){const root=$('tab-content');root.replaceChildren();const panel=add(root,node('section','panel'));add(panel,node('h3','','التقارير المجدولة النشطة'));const list=data.schedules||[];if(!list.length){add(panel,node('p','empty','لا توجد تقارير مجدولة نشطة.'));return}const stack=add(panel,node('div','stack'));for(const item of list){const row=add(stack,node('article','row'));const head=add(row,node('div','row-head'));add(head,node('strong','',item.time+' · '+item.employeeName));add(head,node('span','badge',item.channel));add(row,node('div','small','المالك: '+item.employeeName+' · المعرف: '+item.employeeId));add(row,node('p','',item.instructions));add(row,node('div','small','آخر تشغيل: '+(item.lastRunDate||'لم يُشغّل بعد')+' · أُنشئ: '+new Date(item.createdAt).toLocaleString('ar-EG')));const controls=add(row,node('div','row-controls'));controls.append(button('إلغاء التقرير','danger',()=>guarded(async()=>{await request('/admin/api/schedules/'+encodeURIComponent(item.id)+'/cancel',{method:'POST',body:'{}'});notice('تم إلغاء التقرير المجدول.',true);await loadTab('schedules')})))}}
async function renderClientRequests(data){const root=$('tab-content');root.replaceChildren();const panel=add(root,node('section','panel'));add(panel,node('h3','','طلبات العملاء المحفوظة'));const list=data.requests||[];if(!list.length){add(panel,node('p','empty','لا توجد طلبات عملاء نشطة.'));return}const stack=add(panel,node('div','stack'));for(const item of list){const row=add(stack,node('article','row'));const head=add(row,node('div','row-head'));add(head,node('strong','',item.label||item.id));add(head,node('span','badge',item.expiresAt>Date.now()?'نشط':'منتهٍ'));add(row,node('div','small','الموظف: '+item.employeeName+' · القناة: '+item.channel));add(row,node('p','','المعايير: '+JSON.stringify(item.criteria)));add(row,node('div','small','المطابقات المُبلغ عنها: '+item.matchCount+' · ينتهي: '+new Date(item.expiresAt).toLocaleString('ar-EG')));const controls=add(row,node('div','row-controls'));controls.append(button('إلغاء الطلب','danger',()=>guarded(async()=>{await request('/admin/api/client-requests/'+encodeURIComponent(item.id)+'/cancel',{method:'POST',body:'{}'});notice('تم إلغاء طلب العميل.',true);await loadTab('client-requests')})))}}
const tabDescriptions={'reply-quality':['جودة الردود','راجع اعتراضات الفريق ونتائج المراجعة اليومية.'],schedules:['التقارير المجدولة','تقارير يومية تُرسل للإدارة في المواعيد المحددة. يمكن إلغاء أي تقرير، ويتوقف إرساله فورًا.'],'client-requests':['طلبات العملاء','طلبات بحث محفوظة للعملاء، ينبّه المساعد عند توفر وحدات مطابقة. يمكن إلغاء أي طلب.'],employees:['الفريق والصلاحيات','أضف الموظفين بعد التحقق من هويتهم، وعدّل أدوارهم أو أوقف حساباتهم.'],behavior:['تعليم المساعد','احفظ تفضيلاتك، أضف مصادر موثوقة، واضبط الحقول المطلوبة للوحدات الجديدة.'],workflows:['أوامر المساعد','أنشئ أمرًا من الأدوات المتاحة، ثم راجعه واختبره على بيانات تجريبية قبل نشره.'],conversations:['محادثات الموظفين','اطّلع على محادثة موظف عند الحاجة. كل طلب قراءة يُسجّل، وتُحفظ الرسائل لمدة 30 يومًا.'],audit:['سجل التغييرات','راجع من نفّذ التغيير ومتى، مع تفاصيل العمليات المسجلة خلال آخر 12 شهرًا.']};
async function loadTab(tab,extraArgs={}){activeTab=tab;for(const b of document.querySelectorAll('[data-tab]')){const selected=b.dataset.tab===tab;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected))}const root=$('tab-content');if(!root.hasChildNodes()){root.replaceChildren(node('div','tab-loading','جاري تحميل البيانات...'));}try{if(tab==='employees'){const [empData,reqData,botData]=await Promise.all([request('/admin/api/employees'),request('/admin/api/enrollments'),request('/admin/api/bot-info').catch(()=>({username:null}))]);await renderEmployees(empData,reqData,botData);}else if(tab==='behavior'){const [behavior,policies,docs]=await Promise.all([request('/admin/api/memory'),request('/admin/api/field-policy'),request('/admin/api/knowledge')]);await renderBehavior(behavior,policies,docs);}else if(tab==='audit'){await renderAudit();}else if(tab==='data-quality'){renderDataQuality(await request('/admin/api/data-quality'));}else if(tab==='schedules'){await renderSchedules(await request('/admin/api/schedules'));}else if(tab==='client-requests'){await renderClientRequests(await request('/admin/api/client-requests'));}else if(tab==='reply-quality'){await renderReplyQuality();}else if(tab==='conversations'){await renderConversations(extraArgs?.employeeId||'',extraArgs?.channel||'');}else if(tab==='workflows'){const list=await request('/admin/api/workflows');await renderWorkflows(list);await renderWorkflowHistory();}const details=tabDescriptions[tab];if(details){const intro=node('header','section-intro');const heading=node('div');add(heading,node('h2','',details[0]));add(heading,node('p','',details[1]));intro.append(heading);root.prepend(intro);}}catch(err){root.replaceChildren();const errorBox=node('div','tab-error-box');errorBox.append(icon('alert',24));add(errorBox,node('h3','','تعذر تحميل بيانات القسم'));add(errorBox,node('p','',err.message||'حدث خطأ أثناء جلب البيانات من الخادم.'));const retryBtn=button('إعادة المحاولة','primary',()=>guarded(()=>loadTab(tab)));errorBox.append(retryBtn);root.append(errorBox);notice(err.message||'تعذر تحميل القسم.');}}
function initPasswordToggles(){for(const toggle of document.querySelectorAll('[data-password-toggle]')){const defaultLabel=toggle.getAttribute('aria-label')||'إظهار كلمة المرور';toggle.dataset.labelShow=defaultLabel;toggle.dataset.labelHide=defaultLabel.replace('إظهار','إخفاء');toggle.addEventListener('click',e=>{e.preventDefault();const input=$(toggle.dataset.passwordToggle);if(!input)return;const visible=input.type==='password';input.type=visible?'text':'password';toggle.textContent=visible?'إخفاء':'إظهار';toggle.setAttribute('aria-pressed',String(visible));toggle.setAttribute('aria-label',visible?toggle.dataset.labelHide:toggle.dataset.labelShow);});toggle.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')e.stopPropagation();});}}
function resetPasswordToggles(form){if(!form)return;for(const toggle of form.querySelectorAll('[data-password-toggle]')){const input=$(toggle.dataset.passwordToggle);if(input)input.type='password';toggle.textContent='إظهار';toggle.setAttribute('aria-pressed','false');toggle.setAttribute('aria-label',toggle.dataset.labelShow||'إظهار كلمة المرور');}}
initPasswordToggles();
$('login-form').addEventListener('reset',()=>{setTimeout(()=>resetPasswordToggles($('login-form')),0);});
$('password-form').addEventListener('reset',()=>{setTimeout(()=>resetPasswordToggles($('password-form')),0);});
function openSession(session){csrf=session.csrf||'';window.adminEmployeeId=session.employee?.id;window.adminEmployeeRole=session.employee?.role;const welcome=$('welcome');if(welcome)welcome.textContent=session.employee?.name||'المدير';const userNav=$('user-nav');if(userNav)userNav.hidden=!session.authenticated;if(session.forcePasswordChange){show('password-panel');notice('هذا دخولك الأول بكلمة مرور مؤقتة. يرجى تعيين كلمة مرور جديدة لا تقل عن 12 حرفًا للمتابعة.');}else{notice('',true);show('dashboard-panel');guarded(()=>loadTab(activeTab));}}
$('login-form').addEventListener('submit',async event=>{event.preventDefault();const formElement=event.currentTarget;const submitBtn=formElement.querySelector('button[type="submit"]');const originalText=submitBtn?submitBtn.textContent:'دخول';const form=new FormData(formElement);if(submitBtn){submitBtn.disabled=true;submitBtn.textContent='جاري التحقق...';}try{const result=await request('/admin/api/auth/login',{method:'POST',body:JSON.stringify({email:form.get('email'),password:form.get('password')})});formElement.reset();resetPasswordToggles(formElement);openSession(result);}catch(error){notice(error.message);}finally{if(submitBtn){submitBtn.disabled=false;submitBtn.textContent=originalText;}}});
$('password-form').addEventListener('submit',async event=>{event.preventDefault();const formElement=event.currentTarget;const submitBtn=formElement.querySelector('button[type="submit"]');const originalText=submitBtn?submitBtn.textContent:'حفظ كلمة المرور والدخول';const form=new FormData(formElement);const currentPassword=String(form.get('currentPassword')||'');const newPassword=String(form.get('newPassword')||'');const confirmPassword=String(form.get('confirmPassword')||'');if(newPassword.length<12){notice('كلمة المرور الجديدة يجب ألا تقل عن 12 حرفًا.');return;}if(newPassword!==confirmPassword){notice('كلمتا المرور الجديدتان غير متطابقتين.');return;}if(currentPassword===newPassword){notice('اختر كلمة مرور جديدة مختلفة عن الحالية.');return;}if(submitBtn){submitBtn.disabled=true;submitBtn.textContent='جاري الحفظ...';}try{await request('/admin/api/auth/password',{method:'POST',body:JSON.stringify({currentPassword,newPassword})});formElement.reset();resetPasswordToggles(formElement);const session=await request('/admin/api/auth/session');openSession(session);notice('تم تغيير كلمة المرور بنجاح والدخول للوحة الإدارة.',true);}catch(error){notice(error.message);}finally{if(submitBtn){submitBtn.disabled=false;submitBtn.textContent=originalText;}}});
$('logout').addEventListener('click',async()=>{try{await request('/admin/api/auth/logout',{method:'POST',body:'{}'})}catch{}csrf='';pendingId='';$('login-form').reset();resetPasswordToggles($('login-form'));$('password-form').reset();resetPasswordToggles($('password-form'));const userNav=$('user-nav');if(userNav)userNav.hidden=true;show('login-panel');notice('تم تسجيل الخروج بنجاح.',true);});
$('proposal-confirm').addEventListener('click',()=>guarded(confirmProposal));
$('proposal-cancel').addEventListener('click',()=>guarded(cancelProposal));
for(const tab of document.querySelectorAll('[data-tab]'))tab.addEventListener('click',()=>guarded(()=>loadTab(tab.dataset.tab)));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('proposal').hidden)cancelProposal();else if($('audit-modal')&&$('audit-modal').open)$('audit-modal').close();else if(!$('notice').hidden)notice('');}});
$('audit-modal-close')?.addEventListener('click',()=>$('audit-modal').close());
$('audit-modal-dismiss')?.addEventListener('click',()=>$('audit-modal').close());
$('audit-modal')?.addEventListener('click',e=>{if(e.target===$('audit-modal'))$('audit-modal').close()});
window.addEventListener('DOMContentLoaded',async()=>{try{const session=await request('/admin/api/auth/session');if(session.authenticated)openSession(session);else{const userNav=$('user-nav');if(userNav)userNav.hidden=true;show('login-panel');}}catch{const userNav=$('user-nav');if(userNav)userNav.hidden=true;show('login-panel');}});
})();`;
