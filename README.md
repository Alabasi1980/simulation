# مشغّل سيناريوهات سفير (نموذج أولي)

مشغّل تفاعلي لسيناريوهات تدريب سفير ERP: **مكتبة** السيناريوهات، ثم **عرض تلقائي** يشرح الخطوات، ثم **تدريب** على شاشات سفير الحقيقية. مبني بـ Vanilla JS فقط ويعمل **بلا إنترنت وبلا خادم**.

## كيف تفتحه

افتح `index.html` مباشرة في المتصفح (نقر مزدوج أو `Ctrl+O`) — لا حاجة إلى خادم أو اتصال بالشبكة. الخطوط واللقطات والبيانات كلها أصول محلية.

## البنية

```text
90-simulation/
  index.html            ← المكتبة + المشغّل + شاشة الإكمال في صفحة واحدة
  assets/
    app.css             ← كل التنسيقات (هوية سفير · RTL · خطوط محلية)
    app.js              ← المحرّك (المكتبة · العرض التلقائي · التدريب)
    fonts/*.woff2       ← IBM Plex Sans Arabic (400/500/600/700)
  data/
    scenarios.js        ← بيانات السيناريوهات (كائن ثابت يعمل من file://)
  screens/SC-HR-01/     ← لقطات الشاشة (PNG) لكل خطوة
```

## إضافة سيناريو جديد

1. جهّز ملف manifest للسيناريو (نفس بنية `build/manifest/SC-HR-01.json`): بيانات عامة (`id`, `title`, `subsystem`, `roles`, `prerequisites`, `status`, `durationMin`, `baseUrl`, `capture`, `notes`) و`steps` مرتبة، ولكل خطوة:
   `stage · screen · title · instruction · why · impact · action (click|type) · value · url · selector · hotspot {x,y,w,h} · image · flag (none|pending-dev)`.
2. ضع لقطات الخطوات في `screens/<ID>/` (مثلًا `step-01.png …`) — مسار `image` يُكتب نسبةً إلى مجلد `90-simulation` (مثل `screens/SC-HR-02/step-01.png`).
3. أضف كائن السيناريو إلى المصفوفة في `data/scenarios.js`:

```js
window.SAFEER_SCENARIOS.push({ /* نفس حقول الـmanifest */ });
```

أو أنشئ ملفًا جديدًا يحمّل بعد `scenarios.js` ويضيف إلى `window.SAFEER_SCENARIOS`، ثم أضف `<script src="...">` في `index.html` قبل `app.js`.

> المكتبة والتبويبات والعدّادات تُبنى تلقائيًا من المصفوفة، فلا حاجة لتعديل HTML أو CSS عند إضافة سيناريو.

## ملاحظات

- إحداثيات `hotspot` نسب مئوية من **أعلى-يسار الصورة**؛ يُحتوى الإطار داخل حوض المسرح بنسبة الصورة الأصلية، فتبقى النقطة مطابقة للعنصر عند أي حجم نافذة.
- الخطوات ذات `flag: "pending-dev"` تُعرض بوسم «قيد التطوير» ولا تدخل في احتساب دقة التدريب.
- «افتح في سفير» يفتح `baseUrl + url` في تبويب جديد؛ لا تُجرى أي طلبات شبكة داخل المشغّل نفسه.
- لا يوجد وضع محرر ولا تصدير/استيراد (قرار المالك: محاكاة فقط).
- التحقق من الصياغة: `node --check assets/app.js` و`node --check data/scenarios.js`.
