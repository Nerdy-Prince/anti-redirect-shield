# 👑 Nerdy Prince · Comic Guard

<p align="center">
  <a href="https://github.com/Nerdy-Prince/anti-redirect-shield/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/Nerdy-Prince/anti-redirect-shield?style=flat-square&color=a67bff"></a>
  <a href="https://github.com/Nerdy-Prince/anti-redirect-shield/network/members"><img alt="Forks" src="https://img.shields.io/github/forks/Nerdy-Prince/anti-redirect-shield?style=flat-square&color=5b8cff"></a>
  <a href="https://github.com/Nerdy-Prince/anti-redirect-shield/blob/main/LICENSE"><img alt="License" src="https://img.shields.io/github/license/Nerdy-Prince/anti-redirect-shield?style=flat-square&color=ffd98a"></a>
  <img alt="Manifest" src="https://img.shields.io/badge/Manifest-V3-9b6bff?style=flat-square">
  <img alt="Version" src="https://img.shields.io/badge/version-2.1.0-57d999?style=flat-square">
  <a href="https://github.com/Nerdy-Prince"><img alt="Author" src="https://img.shields.io/badge/by-Nerdy%20Prince-ffcf6b?style=flat-square"></a>
  <a href="https://x.com/Nerdy_Prince1"><img alt="X" src="https://img.shields.io/badge/X-%40Nerdy_Prince1-000000?style=flat-square&logo=x&logoColor=white"></a>
</p>

## English

**Comic Guard** is a professional **anti-redirect, anti-popup and anti-ad** extension for Chrome / Chromium (Manifest V3). It stops click-hijacking, forced redirects, `meta refresh`, forms, advertising pop-ups, server-side redirects and script auto-redirects — and always asks you before a page leaves the site.

- **Approval panel** for every cross-site navigation: *open once · always allow · block*.
- **Warning interstitial** for redirects that cannot be caught inside the page — it is an extension page, so a site can never win a redirect loop.
- **Pop-up blocking** with a notice and an “open later” list.
- **147 static rules** block known ad / tracker / redirector hosts at the network layer.
- Strict navigation guard by default; allowlist any domain you trust.
- Lightweight and self-contained: no `eval`, no remote code.

**Install (unpacked):** download the latest **Release**, unzip, open `chrome://extensions`, enable *Developer mode*, click **Load unpacked** and pick the folder.

**Tests:** `node tests/guard.test.js` · `node tests/core-parity.test.js` · `node tests/e2e/run.mjs` (real Chromium).

**Links:** [Repository](https://github.com/Nerdy-Prince/anti-redirect-shield) · [Issues](https://github.com/Nerdy-Prince/anti-redirect-shield/issues) · [Nerdy Prince on GitHub](https://github.com/Nerdy-Prince) · [@Nerdy_Prince1 on X](https://x.com/Nerdy_Prince1)

---

## فارسی

سپر حرفه‌ای **ضد ریدایکت، ضد پاپ‌آپ و ضد تبلیغات** برای Chrome / Chromium — Manifest V3.
بازنویسی کامل نسخهٔ ۱ با معماری چندلایه، رابط Shadow-DOM، صفحهٔ هشدار اختصاصی، گارد ناوبری سطح‌تب و تست واقعی در Chromium.

> هیچ ریدایرکتی دیگر بدون اجازهٔ تو اتفاق نمی‌افتد. کلیک روی لینک بیرونی، متا‌رفرش، فرم،
> پاپ‌آپ تبلیغاتی و حتی ریدایرکت‌های خودکارِ اسکریپتی یا سرور متوقف می‌شوند و از تو پرسیده می‌شود.

**ساختهٔ [Nerdy Prince](https://github.com/Nerdy-Prince)** · **X: [@Nerdy_Prince1](https://x.com/Nerdy_Prince1)** · **مخزن: [anti-redirect-shield](https://github.com/Nerdy-Prince/anti-redirect-shield)** · **گزارش مشکل: [Issues](https://github.com/Nerdy-Prince/anti-redirect-shield/issues)**

---

## 📸 نمایی از اپ

| پاپ‌آپ کنترل | پنل تأیید ریدایکت | صفحهٔ هشدار |
|:--:|:--:|:--:|
| ![popup](docs/popup.png) | ![card](docs/approval-card.png) | ![blocked](docs/blocked-interstitial.png) |

---


## ✨ چرا نسخهٔ ۲؟

نسخهٔ ۱ می‌کوشید `location.assign` / `location.href` را داخل صفحه پچ کند. این کار در
کروم‌های امروزی **ناممکن** است: `location` و ویژگی‌هایش از نوع *Unforgeable* و
**non-configurable** هستند و هرگز قابل بازنویسی نیستند. نتیجه این بود که دقیقاً همان جایی
که باید کار می‌کرد، بی‌اثر بود.

نسخهٔ ۲ روی همان چیزی تمرکز می‌کند که **واقعاً قابل کنترل است** و برای بقیه، لایهٔ جبران می‌سازد.

---

## 🧱 معماری چندلایه

| لایه | فایل | مسئولیت |
|---|---|---|
| **هستهٔ تصمیم** | `guard-core.js` | منطق خالص و بی‌عارضه (آشکارسازی لینک واسطه، دسته‌بندی مقصد، تصمیم allow/ask/block). در هر دو دنیای صفحه و در تِست‌ها یکسان است. |
| **گارد MAIN-world** | `injected.js` | در `document_start` و قبل از اسکریپت‌های سایت اجرا می‌شود: پچ `window.open`، خنثی‌سازی `meta refresh`، پچ `form.submit()`، و سخت‌سازی لینک‌ها. |
| **مغز isolated** | `content.js` | رهگیری کلیک/فرم/اورلی در فاز capture، پنل تأیید داخل **Shadow DOM**، توست‌ها، پاک‌سازی تبلیغات، و پل ارتباطی امن با nonce. |
| **سرویس‌ورکر** | `service_worker.js` | تنظیمات، آمار، قواعد پویا/ثابت DNR، و **گارد ناوبری سطح‌تب** برای ریدایرکت‌هایی که در صفحه قابل گرفتن نیستند. |
| **صفحهٔ هشدار** | `blocked.html` / `blocked.js` | صفحهٔ اختصاصی اکستنشن که وقتی گارد ناوبری یک ریدایرکت را می‌گیرد نمایش داده می‌شود و از کاربر می‌پرسد «باز کن / همیشه اجازه بده / برگرد». چون یک صفحهٔ اکستنشن است، سایت نمی‌تواند در حلقه بیفتد و دوباره ریدایرکت کند. |

### چرا رهگیری کلیک در فاز capture کار می‌کند؟
شنوندهٔ کلیک روی `window` با `capture: true` و در `document_start` افزوده می‌شود، یعنی
**پیش از هر هندلر سایت** اجرا می‌گردد. با `preventDefault()` + `stopImmediatePropagation()`
هندلر مخرب سایت (که می‌خواهد `location.href` را عوض کند) هرگز اجرا نمی‌شود.

### گارد ناوبری سطح‌تب چیست؟
اگر اسکریپت تبلیغاتی بدون کلیک تو (مثلاً با تایمر، `location.assign`، ریدایرکت ۳۰x سرور، `top.location` از آی‌فریم، یا حتی درج داینامیک لینک) تو را جابه‌جا کند، سرویس‌ورکر با `webNavigation.onCommitted` متوجه می‌شود و تو را به **صفحهٔ هشدار اختصاصی** می‌فرستد.

### صفحهٔ هشدار (Interstitial) — «آلارم» تو
در حالت پیش‌فرض («همهٔ ریدایرکت‌ها»)، هر ناوبری خروجی که خودت صریحاً شروع نکرده باشی (تایپ آدرس، بوکمارک، Reload یا Back/Forward) متوقف می‌شود و صفحهٔ `blocked.html` ظاهر می‌شود:

- مقصد دقیق + صفحهٔ مبدأ را نشان می‌دهد و اگر مقصد در فهرست تبلیغات باشد، برچسب هشدار می‌زند.
- دکمه‌ها: **باز کن (یک‌بار)** · **همیشه اجازه بده** · **بازگشت به صفحهٔ قبل**.
- چون این صفحه جزئی از خود اکستنشن است، سایت نمی‌تواند دوباره ریدایرکت کند؛ پس حلقهٔ ریدایرکت غیرممکن می‌شود.

> نکته: کلیک‌ها و متا‌رفرش‌ها و فرم‌ها **قبل از وقوع** با پنل شیشه‌ای درون‌صفحه گرفته می‌شوند؛ صفحهٔ هشدار برای ریدایرکت‌های اسکریپتی/سرور است که از دسترس صفحه خارج‌اند.

---

## 🔒 پنل تأیید (Core UX)

وقتی کلیک تو یا متا‌رفرش یا فرم بخواهد تو را از سایت خارج کند:

- ناوبری **بلافاصله متوقف** می‌شود.
- کارت شیشه‌ای بالای صفحه با: مقصد دقیق، دلیل (`دامنهٔ خارجی` / `تبلیغ` / `واسطه`) و سه دکمه:
  - **باز کن** (یک‌بار)
  - **همیشه اجازه بده** (دامنه به لیست مجاز می‌رود)
  - **مسدود کن**
- نوار شمارش معکوس؛ در صورت بی‌پاسخ، به‌طور پیش‌فرض مسدود می‌شود.

پنل داخل **Shadow DOM** ساخته می‌شود تا CSS سایت نتواند ظاهرش را خراب کند، و متن
دکمه‌ها با `textContent` نوشته می‌شود (ضد XSS).

---

## 🗂️ «بعداً باز کن»

هر مورد مسدودشده (پاپ‌آپ، ریدایرکت، لینک) در فهرست **آخرین موارد مسدودشده** در پاپ‌آپ
اکستنشن ذخیره می‌شود و هر زمان خواستی می‌توانی با یک کلیک بازش کنی. توست‌های درون‌صفحه
هم دکمهٔ «باز کن» دارند.

---

## ⚙️ تنظیمات

| تنظیم | پیش‌فرض | کار |
|---|---|---|
| محافظ کل سیستم | ✅ | خاموش‌کردن آن همهٔ لایه‌ها را متوقف می‌کند |
| بپرس قبل از ریدایکت | ✅ | پنل تأیید تعاملی |
| محافظ کلیک خارجی | ✅ | کلیک روی لینک بیرونی متوقف و پرسیده می‌شود |
| مسدودسازی پاپ‌آپ | ✅ | `window.open` خنثی می‌شود |
| گارد Meta Refresh | ✅ | جابه‌جایی خودکار صفحه متوقف می‌شود |
| گارد فرم‌ها | ✅ | ارسال فرم به دامنهٔ دیگر سد می‌شود |
| ضد کلیک‌ربایی | ✅ | اورلی‌های تبلیغاتی تمام‌صفحه خنثی می‌شوند |
| بازکردن لینک واسطه | ✅ | لینک‌های `?url=` به مقصد مستقیم تبدیل می‌شوند |
| پاک‌سازی تبلیغات | ✅ | حذف بنر و آی‌فریم تبلیغاتی |
| گارد ناوبری سطح‌تب | ✅ | ریدایرکت خودکار اسکریپتی/سرور برمی‌گردد |
| حالت گارد ناوبری | همهٔ ریدایرکت‌ها | `همهٔ ریدایرکت‌ها` (پیشنهادی) / `فقط تبلیغات شناخته‌شده` / `خاموش` |
| پاپ‌آپ دامنه‌های مجاز | ❌ | پاپ‌آپ فقط برای دامنه‌های لیست مجاز |

**لیست مجاز:** دامنه‌هایی که ریدایکت به آن‌ها بدون پرسش انجام می‌شود.
**لیست مسدود:** دامنه‌هایی که هیچ درخواست یا ریدایرکتی به آن‌ها نمی‌رسد.

---

## 🧠 ساختار فایل‌ها

```
anti-redirect-shield/
├── manifest.json            # MV3 · permissions · دو ورودی content_script (MAIN + isolated)
├── guard-core.js            # هستهٔ تصمیم مشترک (UMD: مرورگر + Node)
├── guard-core.isolated.js   # همان هسته برای دنیای isolated (کروم فایل تکراری بین دو دنیا را dedupe می‌کند)
├── injected.js              # MAIN world — پچ window.open/meta/form/links
├── content.js               # isolated world — کلیک، UI (Shadow DOM)، لاگ
├── service_worker.js        # تنظیمات، آمار، DNR، گارد ناوبری
├── blocked.html / blocked.js # صفحهٔ هشدار ریدایرکت (Interstitial)
├── rules.json               # ۱۴۷ قانون ثابت مسدودسازی تبلیغات/ردیاب/واسطه
├── popup.html/css/js        # رابط کاربری Nerdy Prince
├── icons/                   # لوگوها
├── docs/                    # تصاویر مستندات
├── LICENSE                  # MIT · Nerdy Prince
├── .gitignore
└── tests/
    ├── guard.test.js        # ۱۵ تست واحد منطق تصمیم
    ├── core-parity.test.js  # تضمین همسانی guard-core با نسخهٔ isolated
    ├── sync-core.mjs        # همگام‌سازی دستی: node tests/sync-core.mjs
    └── e2e/                 # تست واقعی در Chromium (Playwright)
        ├── server.mjs       # سرور محلی سناریوها
        └── run.mjs          # ۳۳ بررسی سرتاسری در مرورگر واقعی
```

> نکته: کروم یک فایل content-script را که در دو دنیای MAIN و isolated با **نام یکسان** آمده باشد،
> بار دوم تزریق نمی‌کند. به همین دلیل هستهٔ مشترک دو نسخهٔ هم‌نام‌متفاوت دارد. بعد از هر ویرایش
> `guard-core.js`، دستور `node tests/sync-core.mjs` را اجرا کن تا نسخهٔ isolated به‌روز شود
> (تست `core-parity.test.js` جلوی واگرایی را می‌گیرد).

---

## 🚀 نصب

**گرفتن کد:**

```bash
git clone https://github.com/Nerdy-Prince/anti-redirect-shield.git
```

یا از صفحهٔ [Releases](https://github.com/Nerdy-Prince/anti-redirect-shield/releases) فایل ZIP را بگیر.

**بارگذاری در کروم:**

1. کروم را باز کن و برو به `chrome://extensions`
2. **Developer mode** را روشن کن
3. روی **Load unpacked** بزن و پوشهٔ ریپو (`anti-redirect-shield`) را انتخاب کن
4. آیکون 👑 Nerdy Prince در نوار ابزار ظاهر می‌شود.
5. اگر کمیک را از فایل‌های محلی (`file://`) می‌خوانی، در کارت اکستنشن گزینهٔ
   **Allow access to file URLs** را روشن کن.
6. هر تبِ بازِ قبلی را یک‌بار Reload کن (اسکریپت‌ها فقط روی صفحات تازه تزریق می‌شوند).

> بعد از نصب، یک بار دکمهٔ **🧪 تست سپر** را در پاپ‌آپ بزن.

> ⚠️ نکتهٔ کروم ۱۳۷+ : فلگ‌های `--load-extension` در نسخهٔ رسمی Google Chrome
> غیرفعال شده‌اند. برای نصب باید از رابط `chrome://extensions` استفاده کنی
> (یا از Chromium / Chrome for Testing).

---

## 🧪 تست‌ها

```bash
# تست‌های واحد (بدون مرورگر)
node tests/guard.test.js
node tests/core-parity.test.js

# تست سرتاسری واقعی در Chromium (نیازمند Playwright + Chromium)
node tests/e2e/run.mjs
```

تست سرتاسری این موارد را در مرورگر واقعی بررسی می‌کند: تزریق گارد، ناوبری هم‌مبدأ،
پرسشِ لینک خارجی، بازکردن/مسدودکردن، بازکردن لینک واسطه، مسدودسازی پاپ‌آپ،
صفحهٔ هشدار ریدایرکت، ۸ نوع ریدایرکت برنامهای، متا‌رفرش، فرم، اورلی تمام‌صفحه،
لینک `_blank`، انقضای خودکار پنل، و مسدودسازی شبکهٔ DNR.

---

## ⚠️ محدودیت‌های شفاف

- **ریدایرکت سمت سرور (HTTP 30x)** قبل از بارگذاری سند نیست و در حیطهٔ اسکریپت صفحه نیست؛
  اما گارد ناوبری سطح‌تب آن را در لحظهٔ commit می‌گیرد و به صفحهٔ هشدار می‌فرستد.
- وقتی صفحهٔ مقصد برای لحظه‌ای بارگذاری می‌شود پیش از آنکه گارد آن را بگِرد، اسکریپت‌های
  خودِ آن صفحه ممکن است چند میلی‌ثانیه اجرا شوند؛ با این حال پاپ‌آپ‌ها و درخواست‌های تبلیغاتی
  آن صفحه مسدود می‌شوند.
- حالت پیش‌فرض «همهٔ ریدایرکت‌ها» بسیار سخت‌گیر است: هر خروجِ خارجی که خودت صریحاً شروع
  نکرده باشی می‌پرسد. اگر سایتی به آن نیاز دارد (مثلاً درگاه پرداخت)، دامنه را در لیست مجاز
  بگذار یا حالت را روی «فقط تبلیغات شناخته‌شده» بگذار.
- خودِ `javascript:` / `data:` و ریدایرکت‌های درون‌صفحه‌ای (SPA `pushState`) ناوبری تازه نیستند
  و مسدود نمی‌شوند تا خواندن کمیک خراب نشود.

---

## 🛠️ عیب‌یابی

| مشکل | راه‌حل |
|---|---|
| پنل تأیید ظاهر نمی‌شود | «بپرس قبل از ریدایکت» روشن باشد و صفحه را ریلود کن |
| ریدایرکت باز هم می‌افتد | «گارد ناوبری سطح‌تب» روشن و حالتش «همهٔ ریدایرکت‌ها» باشد؛ صفحه را ریلود کن |
| صفحهٔ هشدار برای سایت دلخواهم می‌آید | دامنه را در «دامنه‌های مجاز» بگذار یا حالت را «فقط تبلیغات شناخته‌شده» کن |
| سایت کمیک خراب شد | دامنه را در «دامنه‌های مجاز» اضافه کن |
| پاپ‌آپ لازم را نمی‌توانم باز کنم | از فهرست «آخرین موارد مسدودشده» بازش کن یا دامنه را مجاز کن |

---

<div align="center">

⭐ اگر به کارت آمد، یک ستاره به <a href="https://github.com/Nerdy-Prince/anti-redirect-shield">مخزن</a> بده.

**Crafted with 👑 by <a href="https://github.com/Nerdy-Prince">Nerdy Prince</a>** · <a href="https://x.com/Nerdy_Prince1">𝕏 @Nerdy_Prince1</a>

</div>
