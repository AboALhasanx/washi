# washi واشي

**Local-first manuscript compositor** — يحوّل فصلًا دراسيًا من PDF إلى Markdown منظّم، ثم إلى AST دلالي و**PDF عربي قابل للطباعة** عبر محرك [takumi-pdf](https://github.com/kane50613/takumi). في التشغيل المحلي، الاستخراج والإخراج يتمّان على الجهاز؛ أما التلخيص الآلي الاختياري فيرسل النص إلى OpenAI.

> **واشي** (和紙): الورق الياباني التقليدي الذي يصنعه الحرفي الماهر — *التاكومي* (匠).
> المحرك اسمه Takumi، وهذا المشروع هو الورقة التي يصنعها. 🎨

---

## لماذا؟

صناعة ملخص أكاديمي جيد تستهلك وقتًا طويلًا يدويًا: استخراج النص، التلخيص، التنظيم، ثم **التنسيق وإخراج PDF جميل**. washi يؤتمت الطريق كله ويحوله إلى خط إنتاج قابل للتكرار:

```
PDF خام (فصل من ملزمة/كتاب)
      │  استخراج نص (pdf-parse + pdfjs-dist fallback، نطاق صفحات)
      ▼
نص خام ──► تلخيص LLM صارم (prompt عربي موحّد) ──► Markdown قابل للتحرير
      │
      ▼  مراجعة بشرية + قائمة تحقق حية (8 فحوصات)
      │
Markdown معتمد (frontmatter + أقسام + callouts + جداول + LaTeX + مصادر)
      │  parser حتمي (remark + zod) → ChapterAST بمفردات محدودة
      ▼
AST دلالي ──► مكونات دلالية ──► takumi-pdf ──► PDF متجهي عربي RTL
```

**المبدأ الأساسي:** المحتوى ≠ البنية الدلالية ≠ التصميم ≠ الصفحات ≠ ملف PDF.
الـ Markdown هو مصدر الحقيقة، وكل ما بعده ناتج قابل لإعادة البناء.

---

## المزايا الحالية

| الطبقة | ما هو منجز |
|---|---|
| **استخراج** | رفع PDF من المتصفح، نطاق صفحات اختياري، تطبيع النص (فك وصل الأسطر، حماية `$$…$$`) |
| **تلخيص** | OpenAI chat مع system prompt صارم (عربي أولًا، أقسام مرتبة، منع الهلوسة، تعليقات مصدر `<!-- source: … p.X -->`) |
| **محرر** | تحرير Markdown مع ترقيم أسطر + قائمة تحقق حية من 8 فحوصات (الأقسام السبعة بالترتيب، frontmatter، callouts، جداول، LaTeX متوازن، عربية عند `language: ar`…) |
| **AST** | `parseMarkdown()` حتمي (~800 سطر) + Zod schemas — مفردات محدودة من 10 أنواع عقد (heading/paragraph/callout/definition/formula/table/figure/code/list/source) |
| **الرندر** | takumi-pdf 0.14.x: PDF متجهي، نص قابل للتحديد، عربي/bidi صحيح، جداول تعيد رأسها عبر الصفحات، bookmarks من العناوين، Tagged PDF افتراضيًا |
| **الرياضيات** | LaTeX → MathJax SVG → مسارات متجهة داخل الـ PDF (`lib/formula-svg.ts`) مع fallback نصي |
| **التصميم** | غلاف كامل متدرج، شارات مرقمة لأرقام الأقسام، كروت تعريف/callout بشارات ملونة، جداول برأس داكن، StatBars للنسب، كروت كود داكنة، عدادات صفحات عربية-هندية (`صفحة ٣ من ٧`) |

### سياسات الصفحات (أهم قرارات المحرك)

- **لا هيدر متكرر** — الغلاف يحمل الهوية، والفوتر يكفي كأثاث. (هيدر فوق غلاف داكن = تكرار قبيح)
- **الفوتر يُقاس قبل الرندر** (`measure()`) ثم يُحجز هامشه بالضبط — نمط مخبر الاختبار.
- **الغلاف يملأ الصفحة الأولى بالضبط** (`coverHeight = 1123 − top − bottom − 3`) — لا فجوات.
- **خلفية ورقية كاملة** عبر `backgroundColor` — الهوامش نفسها كريمية لا بيضاء.
- **سياسة Glue أحادية المستوى:** عنوان قسم + أول كتلة، عنوان فرعي + أول كتلة، وكل كتلة + أسطر مصدرها — كلها داخل `break-inside: avoid` واحد. الـ avoid المتداخل يجعل takumi يقص عند حد الحاوية الخارجية (يعيد مشكلة العناوين اليتيمة)، لذلك نمنعه عبر نافذة glue بعمق عدّاد بدل React Context (ممنوع في Server Components).
- `break-after: avoid` **غير مدعوم** في takumi — فقط `page/always/left/right` — لذلك الـ keep-with-next يُمحّى بالـ glue.
- **خطوط محلية ملتزمة** في `fonts/` (Noto Naskh/Sans Arabic، Noto Sans، JetBrains Mono — كلها OFL) = بناء قابل للتكرار بدون شبكة.

---

## التشغيل

```bash
npm install
cp .env.example .env        # OPENAI_API_KEY اختياري (للتلخيص الآلي فقط)
npm run dev                 # http://localhost:3000
```

**الاستخدام:** ارفع PDF الفصل ← (اختياري) شغّل الملخّص أو الصق Markdown جاهزًا ← حرّر وراقب قائمة التحقق ← **Generate PDF**.

> ملف تجريبي كامل جاهز: `samples/software-engineering/chapter-09.md` (ملخص الفصل 9 من Sommerville) — الصقه في الخطوة 3 مباشرة.

### السكربتات

| السكربت | الوظيفة |
|---|---|
| `npx tsx scripts/smoke-render.tsx` | اختبار محرك مستقل: Markdown → PDF → تحقق pdfjs (عدد صفحات + نص عربي) |
| `node scripts/rasterize.mjs <pdf> [scale]` | تحويل صفحات PDF إلى PNG للمراجعة البصرية — **يتطلب pdfjs 6** (انظر ملاحظة داخل الملف؛ إصدار 4.x المثبت للمستخرج يرمي InvalidArg على مخرجات takumi) |
| `node scripts/extract-local.mjs` | استخراج نص أي PDF محلي عبر pdf-parse |

### بنية المستودع

```
washi/
├── app/                    # Next.js 14 (wizard 4 خطوات + API routes)
│   └── api/
│       ├── extract/        # POST pdf → نص خام
│       ├── summarize/      # POST {fields} → Markdown (يتطلب OPENAI_API_KEY)
│       └── generate-pdf/   # POST {markdown} → application/pdf
├── lib/
│   ├── pdf-extract.ts      # استخراج مزدوج pdf-parse/pdfjs + تطبيع
│   ├── llm-summarize.ts    # الـ prompt الصارم (أصل ثمين — اقرأه)
│   ├── markdown-parser.ts  # remark → ChapterAST حتمي + تتبع مصادر
│   ├── schemas.ts          # Zod: frontmatter + عقد AST + جدول mapping
│   ├── formula-svg.ts      # LaTeX → MathJax SVG (vector math للـ PDF)
│   └── takumi-renderer.tsx # مكونات PDF الدلالية (inline styles — takumi لا يشغل Tailwind)
├── themes/default/         # رموز الثيم (تحريري: ورق/حبر/برتقالي محروق)
├── fonts/                  # خطوط متغيرة OFL ملتزمة (بناء offline-reproducible)
├── samples/                # ملخصات تجريبية جاهزة
├── scripts/                # smoke-render / rasterize / extract
└── VAULT-*.md              # ملاحظات المعمارية الأصلية (Obsidian-style)
```

---

## القيود المعروفة والخارطة

- **المعادلات:** ✅ **مدعومة الآن** — LaTeX → SVG حقيقي عبر `mathjax-full` (`lib/formula-svg.ts`)، تُرسم كمسارات متجهة داخل الـ PDF عبر resvg، مع سقف عرض تلقائي (438px) وfallback إلى كرت نصي LaTeX-lite عند أي فشل تحويل.
- **الصور/الأشكال:** الاستخراج الثنائي للصور مؤجل — كروت الأشكال تعرض caption Placeholder.
- **pdfcn:** لم يُركَّب بعد عبر shadcn registry؛ المكونات محلية مملوكة بنفس المفردات (قرار مؤقت مقصود — امتلاك الكود).
- **ثيم واحد:** `themes/default` — قادم: Subject Themes (شبكات، قواعد بيانات…) كنسخ versioned.
- **provider واحد للتلخيص:** OpenAI فقط رغم أن `.env.example` يعلن غيره.
- **توحيد الأرقام:** أرقام النص العربي تُعرض عربية-هندية تلقائيًا (`arabicize` — يتجاهل الأرقام الملتصقة بالكلمات اللاتينية وجزر LTR).

## الترخيص

الكود مشروع شخصي. الخطوط في `fonts/` تحت [SIL OFL 1.1](https://openfontlicense.org) — انظر `fonts/README.md`.
