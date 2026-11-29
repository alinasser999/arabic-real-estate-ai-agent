# Acme Realty Real Estate — Admin Dashboard Design System Specification

## 1. Executive Vision & Brand Identity
Acme Realty Real Estate Admin Dashboard serves as the central mission control for executive leadership (Al-Qa'id and Sara). It governs employee access, AI behavioral policies, multi-step workflows, conversation oversight, and audit logs.

The visual direction rejects generic "AI slop" (cliché neon purples, glowing futuristic sci-fi lines, unstyled emoji icons, and misaligned borders) in favor of **Executive Architectural Luxury**:
- **Palette**: Deep Forest Emerald & Mineral Teal paired with Warm Architectural Limestone Canvas.
- **Depth**: Frosted glassmorphism (`backdrop-filter: blur(14px)`), subtle translucent borders, and soft multi-layered diffusion shadows.
- **Contract & Review Precision**: Formal amber-champagne accents for two-step proposals ("قبل الحفظ - راجع التغيير") with high-contrast before/after diff cards.
- **Typography**: Crisp, authoritative Arabic RTL typography hierarchy with robust system font fallbacks, calibrated leading, and monospace values for identifiers and timestamps.
- **Spatial Discipline**: Strict 4px / 8px spacing rhythm with accessible 44px+ touch targets and sticky table headers.

---

## 2. Complete CSS Design Tokens (`:root`)

```css
:root {
  color-scheme: light;
  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Cairo", Tahoma, "Geeza Pro", sans-serif;
  color: var(--ink-body);
  background: var(--canvas);
  font-synthesis: none;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;

  /* --- Brand & Emerald Palette --- */
  --emerald-950: #06281e;
  --emerald-900: #0a3d2e;
  --emerald-800: #0f523f;
  --emerald-700: #146c53;
  --emerald-600: #1a8869;
  --emerald-500: #24a883;
  --emerald-200: #b4e6d4;
  --emerald-100: #daf2e8;
  --emerald-50:  #eef8f4;

  /* Semantic Core */
  --primary: var(--emerald-800);
  --primary-hover: var(--emerald-900);
  --primary-active: var(--emerald-950);
  --primary-soft: var(--emerald-50);
  --primary-soft-border: var(--emerald-200);

  /* --- Neutral & Architectural Canvas --- */
  --canvas: #f4f7f5;
  --surface: #ffffff;
  --surface-subtle: #f8faf8;
  --surface-glass: rgba(255, 255, 255, 0.88);
  --surface-glass-card: rgba(255, 255, 255, 0.94);
  --surface-header: rgba(244, 247, 245, 0.86);

  /* --- Typography & Ink --- */
  --ink-heading: #0f241a;
  --ink-body: #23372c;
  --ink-muted: #53695d;
  --ink-tertiary: #7c9285;
  --ink-inverse: #ffffff;

  /* --- Borders & Dividing Lines --- */
  --line-subtle: rgba(18, 48, 36, 0.07);
  --line-default: rgba(18, 48, 36, 0.12);
  --line-strong: rgba(18, 48, 36, 0.22);
  --line-focus: var(--primary);
  --ring-focus: rgba(15, 82, 63, 0.22);

  /* --- Review & Proposal Accents (Warm Gold / Champagne) --- */
  --gold-surface: #fdfaf3;
  --gold-border: #e6d3a3;
  --gold-ink: #6e4b10;
  --gold-badge: #faedd0;

  /* --- Diff Highlighting (Before vs After) --- */
  --diff-before-bg: #fef3f1;
  --diff-before-border: #f8cec5;
  --diff-before-ink: #932a19;
  --diff-before-label: #7c2415;

  --diff-after-bg: #edf8f2;
  --diff-after-border: #bee6cd;
  --diff-after-ink: #0d5c38;
  --diff-after-label: #0a492c;

  /* --- Status Badges & Alerts --- */
  --success-surface: #edf8f2;
  --success-border: #b8e6cc;
  --success-ink: #0d5836;

  --danger-surface: #fdf2f2;
  --danger-border: #fecaca;
  --danger-ink: #991b1b;
  --danger-dark: #7f1d1d;

  /* --- Spatial 4px/8px System --- */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-7: 28px;
  --space-8: 32px;
  --space-10: 40px;
  --space-12: 48px;

  /* --- Border Radius Scale --- */
  --radius-xs: 4px;
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-xl: 20px;
  --radius-full: 9999px;

  /* --- Elevation & Depth Shadows --- */
  --shadow-xs: 0 1px 2px rgba(12, 38, 27, 0.04);
  --shadow-sm: 0 2px 6px -1px rgba(12, 38, 27, 0.06), 0 1px 3px -1px rgba(12, 38, 27, 0.04);
  --shadow-md: 0 8px 20px -3px rgba(12, 38, 27, 0.07), 0 3px 8px -2px rgba(12, 38, 27, 0.04);
  --shadow-lg: 0 16px 36px -4px rgba(12, 38, 27, 0.09), 0 6px 14px -3px rgba(12, 38, 27, 0.04);
  --shadow-proposal: 0 12px 32px -4px rgba(110, 75, 16, 0.12), 0 4px 12px -2px rgba(12, 38, 27, 0.05);

  /* --- Motion & Transitions --- */
  --transition-fast: 150ms cubic-bezier(0.4, 0, 0.2, 1);
  --transition-base: 220ms cubic-bezier(0.4, 0, 0.2, 1);
  --transition-smooth: 300ms cubic-bezier(0.16, 1, 0.3, 1);
}
```

---

## 3. Component Architecture & Detailed Styling

### 3.1 App Header & Brand Mark
- **Brand Layout**: Frosted floating header with `align-items: center` and `gap: 14px`.
- **Mark (`.mark`)**:
  - Size: 46px × 46px, radius 14px.
  - Background: Linear gradient `135deg, var(--emerald-900) 0%, var(--emerald-700) 100%`.
  - Border: Subtle inner inset ring `inset 0 0 0 1px rgba(255, 255, 255, 0.25)`.
  - Shadow: `0 4px 12px rgba(10, 61, 46, 0.25)`.
  - Typography: Pure white, `font-weight: 800`, letter `L`.
- **Eyebrow (`.eyebrow`)**:
  - `font-size: 11px`, `font-weight: 700`, `letter-spacing: 0.06em`, uppercase, `color: var(--primary)`.
- **Title (`h1`)**:
  - `font-size: 19px`, `font-weight: 800`, `color: var(--ink-heading)`.

### 3.2 Cards & Glassmorphism (`.card`, `.dashboard`, `.panel`)
- **Card**:
  - Background: `var(--surface-glass-card)` with `backdrop-filter: blur(12px)`.
  - Border: `1px solid var(--line-default)`.
  - Border radius: `var(--radius-xl)` (20px).
  - Shadow: `var(--shadow-md)`.
- **Dashboard Head**:
  - Border bottom: `1px solid var(--line-subtle)`.
  - Padding: `26px 32px 20px`.
  - Header title: `22px`, `font-weight: 800`.
  - Logout button: Sleek secondary pill/rounded button with subtle hover.

### 3.3 Modern Tab Navigation (`.tabs`, `.tab`)
- **Container (`.tabs`)**:
  - Padding: `0 32px 16px`.
  - Gap: `8px`.
  - Border bottom: `1px solid var(--line-default)`.
  - Hidden horizontal scrollbar for clean appearance.
- **Tab (`.tab`)**:
  - Height: `42px`, padding: `0 18px`.
  - Radius: `10px`.
  - Font weight: `600`, color: `var(--ink-muted)`.
  - Hover: `background: rgba(15, 82, 63, 0.05); color: var(--ink-heading)`.
  - Active (`.tab.active`):
    - `background: var(--emerald-50)`.
    - `color: var(--emerald-900)`.
    - `border: 1px solid var(--emerald-200)`.
    - `font-weight: 700`.
    - `box-shadow: 0 1px 3px rgba(15, 82, 63, 0.08)`.

### 3.4 Proposal Diff Cards (`#proposal`, `.proposal`)
- **Container**:
  - Luxury ivory-champagne surface (`var(--gold-surface)`).
  - Border: `1.5px solid var(--gold-border)`.
  - Radius: `var(--radius-lg)` (16px).
  - Shadow: `var(--shadow-proposal)`.
- **Diff Changes (`.change-list`, `.change-item`)**:
  - Item: Grid layout with clear label and side-by-side values (`.change-values`).
  - Before Cell (`.change-value:nth-child(1)`):
    - Background: `var(--diff-before-bg)`.
    - Border: `1px solid var(--diff-before-border)`.
    - Label strong: `color: var(--diff-before-label)`.
    - Span: `color: var(--diff-before-ink)`.
  - After Cell (`.change-value:nth-child(2)`):
    - Background: `var(--diff-after-bg)`.
    - Border: `1px solid var(--diff-after-border)`.
    - Label strong: `color: var(--diff-after-label)`.
    - Span: `color: var(--diff-after-ink)`.
- **Preview Items (`.preview-item`)**:
  - Crisp white background, `border: 1px solid var(--line-subtle)`, rounded `10px`.
  - Label `dt`: `var(--ink-muted)`, 11.5px.
  - Value `dd`: `var(--ink-heading)`, 13.5px, `font-weight: 600`.
- **Action Buttons**:
  - "تأكيد التنفيذ": Primary Emerald (`var(--primary)`), min-height `44px`.
  - "إلغاء": Neutral secondary with clean border.

### 3.5 Accessible Forms & Clean Controls
- **Inputs, Selects, Textareas**:
  - Min-height: `44px` (touch-target compliance).
  - Border: `1px solid #c9d6ce`.
  - Radius: `10px`.
  - Padding: `10px 14px`.
  - Transition: `border-color var(--transition-fast), box-shadow var(--transition-fast)`.
  - Hover: `border-color: #8da698`.
  - Focus-visible: `outline: none; border-color: var(--primary); box-shadow: 0 0 0 3px var(--ring-focus)`.
- **Custom Dropdown Chevron**:
  - Custom SVG arrow placed on the left side (for RTL layout).
- **Checkboxes (`.check`)**:
  - Custom 20px × 20px box with emerald accent and clear label alignment.
- **Password Toggle (`.password-toggle`)**:
  - Clean button inside input group with min-height `44px` and active press state.

### 3.6 Sticky Modern Data Tables (`.data-table`, `table`)
- **Wrapper**:
  - Radius: `12px`, border: `1px solid var(--line-default)`, overflow-x: `auto`.
- **Header (`th`)**:
  - `position: sticky; top: 0; z-index: 2`.
  - Background: `#f0f5f2`.
  - Border bottom: `1.5px solid var(--line-strong)`.
  - Color: `var(--ink-muted)`, `font-weight: 700`.
  - Padding: `12px 16px`.
- **Cells (`td`)**:
  - Border bottom: `1px solid var(--line-subtle)`.
  - Padding: `13px 16px`.
  - Monospace font for dates and technical identifiers.
  - Alternating subtle row hover: `tr:hover td { background: #f9fbf9; }`.

### 3.7 Subtle Notifications & Toasts (`.notice`)
- Floating card with smooth slide-down entrance (`translateY(0)` from `-8px`).
- Radius: `12px`, padding: `14px 18px`.
- Standard Notice: Amber warning theme (`var(--gold-surface)` / `var(--gold-border)` / `var(--gold-ink)`).
- Success Notice (`.notice.success`): Emerald theme (`var(--success-surface)` / `var(--success-border)` / `var(--success-ink)`).

### 3.8 Responsive Breakpoints & Safe Areas
- **Desktop (1024px – 1440px)**:
  - Max page width: `1240px`, padding: `32px 24px`.
  - Grid: 2 balanced columns (`repeat(2, minmax(0, 1fr))`).
- **Tablet (561px – 820px)**:
  - Grid converts to single column.
  - Padding: `20px 16px`.
  - Proposal card and tables scroll smoothly.
- **Mobile (375px – 560px)**:
  - Container width: `calc(100% - 20px)`.
  - Header stacks or simplifies cleanly.
  - Buttons expand to full width (`width: 100%`) in action groups.
  - Inputs prevent auto-zoom in mobile Safari (`font-size: 16px`).
  - Touch targets strictly ≥ `44px`.

---

## 4. Complete CSS Implementation

The following CSS is ready for direct drop-in replacement into `ADMIN_CSS` in `src/admin-ui.ts`:

```css
:root{
  color-scheme:light;
  font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI","Cairo",Tahoma,"Geeza Pro",sans-serif;
  color:#23372c;
  background:#f4f7f5;
  font-synthesis:none;
  text-rendering:optimizeLegibility;
  -webkit-font-smoothing:antialiased;
  -moz-osx-font-smoothing:grayscale;

  --emerald-950:#06281e;
  --emerald-900:#0a3d2e;
  --emerald-800:#0f523f;
  --emerald-700:#146c53;
  --emerald-600:#1a8869;
  --emerald-500:#24a883;
  --emerald-200:#b4e6d4;
  --emerald-100:#daf2e8;
  --emerald-50:#eef8f4;

  --primary:var(--emerald-800);
  --primary-hover:var(--emerald-900);
  --primary-soft:var(--emerald-50);
  --primary-soft-border:var(--emerald-200);

  --canvas:#f4f7f5;
  --surface:#ffffff;
  --surface-glass:rgba(255,255,255,0.92);
  --surface-header:rgba(244,247,245,0.88);

  --ink-heading:#0f241a;
  --ink-body:#23372c;
  --ink-muted:#53695d;
  --ink-tertiary:#7c9285;

  --line-subtle:rgba(18,48,36,0.08);
  --line-default:rgba(18,48,36,0.13);
  --line-strong:rgba(18,48,36,0.24);
  --line-focus:var(--primary);
  --ring-focus:rgba(15,82,63,0.22);

  --gold-surface:#fdfaf3;
  --gold-border:#e6d3a3;
  --gold-ink:#6e4b10;

  --diff-before-bg:#fef3f1;
  --diff-before-border:#f8cec5;
  --diff-before-ink:#932a19;
  --diff-before-label:#7c2415;

  --diff-after-bg:#edf8f2;
  --diff-after-border:#bee6cd;
  --diff-after-ink:#0d5c38;
  --diff-after-label:#0a492c;

  --success-surface:#edf8f2;
  --success-border:#b8e6cc;
  --success-ink:#0d5836;

  --danger-surface:#fdf2f2;
  --danger-border:#fecaca;
  --danger-ink:#991b1b;
  --danger-dark:#7f1d1d;

  --shadow-xs:0 1px 2px rgba(12,38,27,0.04);
  --shadow-sm:0 2px 6px -1px rgba(12,38,27,0.06),0 1px 3px -1px rgba(12,38,27,0.04);
  --shadow-md:0 8px 24px -3px rgba(12,38,27,0.07),0 3px 8px -2px rgba(12,38,27,0.04);
  --shadow-lg:0 18px 40px -4px rgba(12,38,27,0.09),0 6px 16px -3px rgba(12,38,27,0.04);
  --shadow-proposal:0 12px 32px -4px rgba(110,75,16,0.12),0 4px 12px -2px rgba(12,38,27,0.05);

  --radius-sm:8px;
  --radius-md:12px;
  --radius-lg:16px;
  --radius-xl:20px;
  --radius-full:9999px;

  --transition-fast:150ms cubic-bezier(0.4,0,0.2,1);
  --transition-base:220ms cubic-bezier(0.4,0,0.2,1);
}

*{box-sizing:border-box}
[hidden]{display:none!important}
body{
  margin:0;
  min-height:100vh;
  background:var(--canvas);
  background-image:radial-gradient(ellipse at top,rgba(20,108,83,0.04) 0%,transparent 70%);
  border-top:4px solid var(--primary);
  color:var(--ink-body);
}

.page{
  width:min(100% - 48px,1240px);
  margin:0 auto;
  padding:32px 0 28px;
}

.brand{
  display:flex;
  align-items:center;
  gap:16px;
  margin:0 0 24px;
}

.mark{
  width:46px;
  height:46px;
  border-radius:14px;
  background:linear-gradient(135deg,var(--emerald-900) 0%,var(--emerald-700) 100%);
  color:#fff;
  display:grid;
  place-items:center;
  font-size:22px;
  font-weight:800;
  box-shadow:inset 0 0 0 1px rgba(255,255,255,0.25),0 4px 12px rgba(10,61,46,0.25);
  flex-shrink:0;
  letter-spacing:-0.02em;
}

.eyebrow{
  margin:0 0 4px;
  color:var(--primary);
  font-size:11px;
  font-weight:700;
  letter-spacing:.06em;
  text-transform:uppercase;
}

.brand h1{
  margin:0;
  font-size:19px;
  line-height:1.3;
  font-weight:800;
  color:var(--ink-heading);
}

.card{
  background:var(--surface-glass);
  backdrop-filter:blur(14px);
  -webkit-backdrop-filter:blur(14px);
  border:1px solid var(--line-default);
  border-radius:var(--radius-xl);
  padding:32px;
  box-shadow:var(--shadow-md);
  transition:box-shadow var(--transition-base);
}

.card h2{
  margin:0;
  font-size:22px;
  line-height:1.35;
  font-weight:800;
  color:var(--ink-heading);
}

#login-panel,#password-panel{
  width:min(100%,480px);
  margin:6vh auto 0;
  box-shadow:var(--shadow-lg);
}

#login-panel .primary,#password-panel .primary{
  width:100%;
  margin-top:8px;
}

.muted{
  color:var(--ink-muted);
  line-height:1.75;
  margin:8px 0 24px;
  font-size:14px;
}

form{display:grid;gap:16px}
label{
  display:grid;
  gap:7px;
  color:var(--ink-body);
  font-size:13.5px;
  font-weight:650;
}

input,select,textarea{
  width:100%;
  min-width:0;
  min-height:46px;
  border:1px solid #c8d7ce;
  border-radius:10px;
  padding:10px 14px;
  font:inherit;
  font-size:14.5px;
  color:var(--ink-heading);
  background:#fff;
  transition:border-color var(--transition-fast),box-shadow var(--transition-fast);
}

textarea{
  min-height:116px;
  resize:vertical;
  line-height:1.65;
}

.login-hint{
  margin:0 0 18px;
  padding:14px 16px;
  border-radius:12px;
  background:#edf6f1;
  border:1px solid var(--emerald-200);
  color:var(--emerald-900);
  line-height:1.65;
  font-size:13px;
}

.login-hint p{margin:0}

.password-control{
  display:flex;
  align-items:center;
  gap:8px;
}

.password-control input{flex:1;min-width:0}

.password-toggle{
  min-width:72px;
  min-height:46px;
  padding:0 14px;
  border:1px solid #c8d7ce;
  border-radius:10px;
  background:#f5f8f6;
  color:var(--ink-body);
  font-size:13px;
  font-weight:700;
  cursor:pointer;
  flex-shrink:0;
  white-space:nowrap;
  user-select:none;
  -webkit-user-select:none;
  transition:background var(--transition-fast),border-color var(--transition-fast);
}

.password-toggle:hover{
  background:#eaf2ed;
  border-color:#b4c8bc;
}

input:hover,select:hover,textarea:hover{border-color:#97b3a3}
input:focus-visible,select:focus-visible,textarea:focus-visible,button:focus-visible{
  outline:none;
  border-color:var(--primary);
  box-shadow:0 0 0 3px var(--ring-focus);
}

.check{
  display:flex;
  align-items:flex-start;
  gap:10px;
  line-height:1.6;
  font-weight:550;
  cursor:pointer;
}

.check input{
  width:19px;
  min-width:19px;
  min-height:19px;
  margin:2px 0 0;
  accent-color:var(--primary);
  cursor:pointer;
}

button{font:inherit}

.primary,.secondary,.danger,.tab{
  min-height:44px;
  border:0;
  border-radius:10px;
  padding:0 18px;
  font:inherit;
  font-weight:700;
  cursor:pointer;
  display:inline-flex;
  align-items:center;
  justify-content:center;
  gap:8px;
  transition:background-color var(--transition-fast),color var(--transition-fast),border-color var(--transition-fast),box-shadow var(--transition-fast),transform var(--transition-fast);
}

.primary{
  background:linear-gradient(180deg,var(--emerald-700) 0%,var(--emerald-800) 100%);
  color:#fff;
  box-shadow:0 1px 3px rgba(10,61,46,0.2),inset 0 1px 0 rgba(255,255,255,0.18);
}

.primary:hover{
  background:linear-gradient(180deg,var(--emerald-800) 0%,var(--emerald-900) 100%);
  box-shadow:0 2px 6px rgba(10,61,46,0.3);
}

.secondary{
  background:#edf2ee;
  color:var(--ink-body);
  border:1px solid #d5e0d8;
}

.secondary:hover{
  background:#e2eae4;
  border-color:#c4d3c8;
}

.danger{
  background:var(--danger-surface);
  color:var(--danger-ink);
  border:1px solid var(--danger-border);
}

.danger:hover{
  background:#fee2e2;
  border-color:#fca5a5;
}

button:active{transform:translateY(1px)}

.notice{
  border:1px solid var(--gold-border);
  border-radius:var(--radius-md);
  padding:14px 18px;
  margin:0 0 20px;
  background:var(--gold-surface);
  color:var(--gold-ink);
  line-height:1.65;
  font-size:13.5px;
  font-weight:550;
  box-shadow:var(--shadow-sm);
  animation:noticeSlide 200ms cubic-bezier(0.16,1,0.3,1);
}

.notice.success{
  border-color:var(--success-border);
  background:var(--success-surface);
  color:var(--success-ink);
}

@keyframes noticeSlide{
  from{opacity:0;transform:translateY(-8px)}
  to{opacity:1;transform:translateY(0)}
}

.dashboard{
  padding:0;
  overflow:hidden;
}

.dashboard-head{
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:24px;
  padding:28px 32px 20px;
  background:var(--surface-header);
}

.dashboard-head h2{
  font-size:23px;
  font-weight:800;
  letter-spacing:-0.01em;
}

.dashboard-head .muted{
  margin:6px 0 0;
  font-size:13.5px;
}

.tabs{
  display:flex;
  align-items:center;
  gap:8px;
  overflow-x:auto;
  border-bottom:1px solid var(--line-default);
  padding:0 32px 16px;
  scrollbar-width:none;
}

.tabs::-webkit-scrollbar{display:none}

.tab{
  background:transparent;
  color:var(--ink-muted);
  white-space:nowrap;
  border:1px solid transparent;
  font-size:14px;
  font-weight:600;
}

.tab:hover{
  background:rgba(15,82,63,0.05);
  color:var(--ink-heading);
}

.tab.active,.tab[aria-pressed="true"]{
  background:var(--primary-soft);
  color:var(--emerald-900);
  border-color:var(--primary-soft-border);
  font-weight:700;
  box-shadow:var(--shadow-xs);
}

.tab-content{
  min-height:300px;
  padding:28px 32px 36px;
}

.section-intro{
  display:flex;
  align-items:flex-end;
  justify-content:space-between;
  gap:24px;
  margin:0 0 24px;
  padding-bottom:18px;
  border-bottom:1px solid var(--line-subtle);
}

.section-intro h2{
  margin:0;
  font-size:20px;
  font-weight:800;
  line-height:1.35;
  color:var(--ink-heading);
}

.section-intro p{
  max-width:680px;
  margin:0;
  color:var(--ink-muted);
  font-size:13.5px;
  line-height:1.7;
}

.grid{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:20px;
}

.panel{
  min-width:0;
  border:1px solid var(--line-default);
  border-radius:var(--radius-lg);
  padding:24px;
  background:#fff;
  box-shadow:var(--shadow-xs);
}

.panel h3,.proposal h3{
  font-size:16px;
  font-weight:750;
  line-height:1.45;
  margin:0 0 14px;
  color:var(--ink-heading);
}

.panel>p.small{
  margin-top:-4px;
  margin-bottom:18px;
}

.stack{display:grid;gap:12px}

.row{
  min-width:0;
  border:1px solid var(--line-subtle);
  border-radius:var(--radius-md);
  padding:16px;
  display:grid;
  gap:12px;
  background:#fff;
  transition:border-color var(--transition-fast),box-shadow var(--transition-fast);
}

.row:hover{
  border-color:var(--line-default);
  box-shadow:var(--shadow-xs);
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
  min-width:160px;
}

.small{
  font-size:12.5px;
  color:var(--ink-muted);
  line-height:1.65;
}

.empty{
  padding:24px;
  border:1.5px dashed #c0d3c7;
  border-radius:var(--radius-md);
  color:var(--ink-muted);
  line-height:1.7;
  background:#f9fbf9;
  text-align:center;
  font-size:13.5px;
}

.proposal{
  margin:0 32px 16px;
  padding:24px;
  border:1.5px solid var(--gold-border);
  border-radius:var(--radius-lg);
  background:var(--gold-surface);
  box-shadow:var(--shadow-proposal);
}

.proposal-heading{margin-bottom:16px}
.proposal-heading h3{
  margin:0 0 6px;
  color:var(--gold-ink);
  font-size:18px;
  font-weight:800;
}
.proposal-heading .small{
  margin:0;
  color:#7e591a;
}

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
  line-height:1.65;
}

.preview-list{
  display:grid;
  grid-template-columns:repeat(2,minmax(0,1fr));
  gap:10px;
  margin:0;
}

.preview-item{
  min-width:0;
  padding:12px 14px;
  border:1px solid #e3e9e5;
  border-radius:10px;
  background:#fff;
  box-shadow:0 1px 2px rgba(0,0,0,0.02);
}

.preview-item dt{
  margin:0 0 5px;
  color:var(--ink-muted);
  font-size:11.5px;
  font-weight:600;
}

.preview-item dd{
  margin:0;
  color:var(--ink-heading);
  font-size:13.5px;
  font-weight:700;
  line-height:1.55;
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
  border:1px solid #e3e9e5;
  border-radius:12px;
  background:#fff;
  box-shadow:0 1px 3px rgba(0,0,0,0.03);
}

.change-label{
  font-weight:700;
  font-size:14px;
  line-height:1.55;
  color:var(--ink-heading);
}

.change-values{
  display:grid;
  grid-template-columns:1fr 1fr;
  gap:10px;
}

.change-value{
  min-width:0;
  padding:10px 12px;
  border-radius:10px;
  overflow-wrap:anywhere;
  white-space:pre-wrap;
  font-size:13px;
  line-height:1.55;
}

.change-values .change-value:nth-child(1){
  background:var(--diff-before-bg);
  border:1px solid var(--diff-before-border);
  color:var(--diff-before-ink);
}

.change-values .change-value:nth-child(1) strong{
  color:var(--diff-before-label);
}

.change-values .change-value:nth-child(2){
  background:var(--diff-after-bg);
  border:1px solid var(--diff-after-border);
  color:var(--diff-after-ink);
}

.change-values .change-value:nth-child(2) strong{
  color:var(--diff-after-label);
}

.change-value strong{
  display:block;
  margin-bottom:4px;
  font-size:11px;
  font-weight:750;
  text-transform:uppercase;
  letter-spacing:0.04em;
}

.preview-note{
  margin:0;
  padding:12px 14px;
  border-radius:10px;
  background:#edf6f1;
  border:1px solid var(--emerald-200);
  color:var(--emerald-900);
  line-height:1.6;
  font-size:13px;
  font-weight:600;
}

.actions{
  display:flex;
  gap:10px;
  flex-wrap:wrap;
}

.actions .primary,.actions .secondary{min-width:140px}

.proposal-content pre,.proposal-content .json-preview{
  max-width:100%;
  max-height:360px;
  overflow:auto;
  white-space:pre-wrap;
  overflow-wrap:anywhere;
  direction:ltr;
  text-align:left;
  background:#f6f8f6;
  border:1px solid var(--line-default);
  border-radius:10px;
  padding:14px;
  font:13px/1.65 ui-monospace,Consolas,"JetBrains Mono",monospace;
  color:#1c3327;
}

.data-table{
  overflow:auto;
  border-radius:var(--radius-md);
  border:1px solid var(--line-default);
  background:#fff;
  box-shadow:var(--shadow-xs);
  max-height:650px;
}

table{
  width:100%;
  border-collapse:collapse;
  font-size:13px;
}

th,td{
  text-align:right;
  vertical-align:top;
  padding:14px 16px;
  border-bottom:1px solid var(--line-subtle);
}

th{
  color:var(--ink-muted);
  background:#f1f6f3;
  font-weight:700;
  white-space:nowrap;
  position:sticky;
  top:0;
  z-index:2;
  box-shadow:0 1px 0 var(--line-default);
}

td{
  overflow-wrap:anywhere;
  color:var(--ink-body);
}

tr:hover td{background:#f9fbf9}

.conversation{
  white-space:pre-wrap;
  padding:14px 16px;
  border-radius:12px;
  background:#f3f7f4;
  border:1px solid var(--line-subtle);
  margin:8px 0;
  line-height:1.7;
  font-size:13.5px;
}

.badge{
  display:inline-flex;
  align-items:center;
  min-height:26px;
  border-radius:var(--radius-full);
  background:var(--emerald-50);
  border:1px solid var(--emerald-200);
  padding:2px 10px;
  font-size:11.5px;
  font-weight:700;
  color:var(--emerald-900);
  white-space:nowrap;
}

footer{
  padding:24px 6px 6px;
  color:var(--ink-tertiary);
  text-align:center;
  font-size:12.5px;
  line-height:1.7;
}

@media(max-width:820px){
  .page{width:min(100% - 32px,1240px);padding-top:24px}
  .dashboard-head{padding:22px 24px 18px}
  .tabs{padding:0 24px 14px}
  .tab-content{padding:22px 24px 28px}
  .proposal{margin-inline:24px}
  .grid{grid-template-columns:1fr}
  .section-intro{align-items:flex-start;flex-direction:column;gap:8px}
}

@media(max-width:560px){
  .page{width:min(100% - 20px,1240px);padding-top:16px}
  .brand{margin-bottom:18px}
  .card{padding:22px 16px;border-radius:16px}
  #login-panel,#password-panel{width:100%;margin:16px auto 0}
  input,select,textarea{font-size:16px}
  .password-toggle{min-width:64px;padding:0 10px;font-size:13px}
  .dashboard{padding:0}
  .dashboard-head{align-items:flex-start;flex-direction:column;gap:14px;padding:20px 16px 16px}
  .dashboard-head h2{font-size:21px}
  .dashboard-head .secondary{align-self:stretch}
  .tabs{gap:6px;padding:0 14px 12px}
  .tab{min-height:42px;padding:0 12px;font-size:13px}
  .tab-content{padding:18px 14px 22px}
  .proposal{margin:0 14px 10px;padding:16px}
  .section-intro{margin-bottom:18px}
  .section-intro h2{font-size:18px}
  .panel{padding:18px 14px}
  .row-head{align-items:flex-start;flex-direction:column}
  .row-controls{align-items:stretch}
  .row-controls>*{max-width:100%}
  .row-controls select{width:100%}
  .preview-list{grid-template-columns:1fr}
  .change-item{grid-template-columns:1fr;gap:8px}
  .change-values{grid-template-columns:1fr 1fr}
  .actions>*{flex:1}
  th,td{padding:10px 12px}
}

@media(prefers-reduced-motion:reduce){
  *,*::before,*::after{
    animation-duration:0.01ms!important;
    animation-iteration-count:1!important;
    transition-duration:0.01ms!important;
    scroll-behavior:auto!important;
  }
}
```
