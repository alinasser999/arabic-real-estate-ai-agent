# ربط Google Sheets بالبوت (خطوات الإعداد)

ده دليل قصير بالترتيب. ما تحطش أي مفتاح أو كلمة سر في الشات أو في الريبو.

1. **رفع الشيت على Google Drive**
   - ارفع ملف الـ .xlsx النسخة الاختبارية على Google Drive.
   - افتح الملف واختار **Open with Google Sheets**، وبعدين **File → Save as Google Sheet**.
   - من لينك الشيت الجديد انسخ الـ Spreadsheet ID (الجزء اللي بين `/d/` و `/edit`).

2. **إعداد Google Cloud Console**
   - افتح console.cloud.google.com واعمل Project جديد.
   - فعّل **Google Sheets API** و **Google Drive API** من APIs & Services.
   - اعمل **Service Account** من IAM & Admin → Service Accounts.
   - من الـ Service Account اعمل **Key** بصيغة JSON وحمّله.

3. **مشاركة الشيت والمجلد مع الـ Service Account**
   - افتح الشيت → Share، وضيف إيميل الـ Service Account (شكله `...@...iam.gserviceaccount.com`) بصلاحية **Editor**.
   - افتح مجلد الصور على Drive وشاركه مع نفس الإيميل بصلاحية **Viewer**.

4. **ضبط الإعدادات على الجهاز (المالك بيعملها بنفسه)**
   - حط ملف الـ JSON على الجهاز **برا مجلد المشروع** (مثلا `C:\secrets\leader-google.json`).
   - في ملف `.env` ضيف/عدّل:
     - `INVENTORY_PROVIDER=google`
     - `GOOGLE_APPLICATION_CREDENTIALS=<المسار الكامل لملف الـ JSON>`
     - `GOOGLE_INTEGRATION_EMAIL=<إيميل الـ Service Account>`
     - `GOOGLE_DRIVE_FOLDER_ID=<ID مجلد الصور>`
     - `GOOGLE_SHEET_MAP=config/sheet-map.json`
     - `AUDIT_INGEST_SECRET=<قيمة عشوائية طويلة>`
     - `MODEL_PROVIDER=groq_openai` و `GROQ_API_KEY=<مفتاح Groq>`
     - `MODEL_REAL_DATA_APPROVED=true`
     - `GOOGLE_WRITES_ENABLED=true` **للنسخة الاختبارية بس**
     - `GOOGLE_LOCK_PREFLIGHT_APPROVED=<حسب ما يطلب الكود>`
   - في `config/sheet-map.json` استبدل `REPLACE_WITH_REPLICA_SPREADSHEET_ID` بالـ Spreadsheet ID من خطوة 1.

5. **الأمان**
   - ملف الـ JSON ما يتعملوش commit أبدا، وتأكد إنه مش جوه الريبو.
   - لو المفتاح اتسرب في أي مكان، ارجع لـ Google Cloud Console وامسح الـ Key فورا واعمل واحد جديد.

### صور الوحدات على Shared Drive

- أنشئ Shared Drive باسم **Acme Units**.
- أضف إيميل الـ Service Account كـ **Content manager** على الـ Shared Drive.
- أنشئ مجلدًا داخله لاستخدامه كمجلد رئيسي لصور الوحدات.
- ضع **ID المجلد الرئيسي** في `GOOGLE_DRIVE_FOLDER_ID`؛ البوت سينشئ داخله مجلدًا باسم كود كل وحدة وينقل الصور إليه.
- صلاحية **Viewer** في إعداد My Drive أعلاه لا تنطبق على Shared Drive؛ مجلد الصور المشترك يحتاج **Content manager** كما في هذا القسم.
