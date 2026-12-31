# دليل الرفع على VPS — Ubuntu + Docker (0.6.0)

هذه حزمة نشر مصدرية كاملة، وليست ملفات HTML تُرفع إلى public_html. القرار المعتمد في محادثة التسليم: **نوع الاستضافة VPS + Docker**. لم يُعتمد مزود أو موقع تخزين البيانات أو نطاق فعلي أو تشغيل إنتاجي. الإعدادات تنشأ على **الخادم نفسه** ولا تحتوي الحزمة على كلمات مرور أو بيانات أعضاء. لا تفعّل `PRODUCTION_APPROVED`، ولا تستخدم بيانات المؤسسة في الاختبار قبل التصريح.

## 1. تجهيز الخادم
- Ubuntu LTS محدث، Docker Engine + Compose v2 حديث (تم التحقق من صياغة compose باستخدام v2.39.4؛ يلزم دعم `--wait` و`--env-from-file`). الوصول عبر SSH بمفتاح، حساب إدارة محدود، جدار حماية. تقدير بداية قابل للتعديل: 4 vCPU و8 GB RAM ومساحة SSD تكفي قاعدة البيانات والملفات ونسخها، خصوصاً ClamAV. اختبر الحجم الفعلي.
- نطاق فرعي مستقل للاختبار مثل `staging.example.com` موجه إلى IP الخادم. المنافذ العامة 80 و443 فقط للتطبيق؛ SSH يقتصر على نطاق الإدارة. لا تفتح 5432 أو 3310 أو 3000. لا تستخدم شبكة Cloudflare/CDN أو وكيل آخر دون مراجعة سلسلة العناوين وحدود المعدل.
- راجع المنطقة، المزود، سياسات الخصوصية والنسخ الاحتياطي قبل إدخال أي بيانات حقيقية. سجل إصدارات وصور Docker الفعلية وdigest بعد الاختبار؛ الوسوم الرئيسية ليست تثبيتاً دائماً للإصدارات.
- فك حزمة المصدر خارج أي webroot (أو استيراد الفرع من Git). جميع الأوامر من جذر المشروع. تأكد أن ملف `deploy/compose.yaml` مستقل عن `compose.yaml` المخصص للتطوير.

## 2. الإعداد الأولي (بيئة staging فقط)

```bash
chmod +x deploy/vps.sh
./deploy/vps.sh init staging.example.com
./deploy/vps.sh prepare
```

استبدل النطاق بالمخصص لك. ينشئ `init` ملفات محمية في `deploy/config/`، مفاتيح مستقلة عشوائية ومرجع TLS خاص لقاعدة البيانات. يرفض الكتابة فوق الإعدادات الموجودة. لا يشتري خدمة ولا يتصل بمزود OTP. إذا لم يكن Node 24 متوفراً على الخادم، يستخدم Docker لتشغيل مولد الإعدادات. يقوم `prepare` ببناء الصور وتشغيل قاعدة البيانات وفحص الملفات محلياً، إنشاء الأدوار على وحدة تخزين **جديدة**، تطبيق migrations والتحقق من هوية المالك. لا يفتح الموقع للجمهور. عند إعادة التشغيل لا تشغّل prepare مرة ثانية؛ استخدم الاستعادة/الترقية الموثقة.

| الملف | محتواه |
|---|---|
| `config/web.env` | رابط abyar_app فقط، مفتاحا التشفير، Twilio Verify، عنوان التطبيق، تخزين الملفات والفحص |
| `config/worker.env` | رابط abyar_worker فقط وإعداد SMTP اختياري؛ لا أسرار أعضاء أو مفاتيح ملفات |
| `config/owner.env` | رابط abyar_owner وبيانات النسخ الاحتياطي ومفاتيح التشفير؛ تشغيل مؤقت فقط |
| `config/db.env` | أسرار PostgreSQL الأولية، منفصلة وبصلاحيات مضبوطة |
| `config/edge.env` | اسم المضيف العام فقط |
| `config/tls/` | CA خاص، شهادة server وprivate key (لا يركب المفتاح الخاص على web/worker) |
| `config/backup-key` | مفتاح النسخ منفصل عن النسخ؛ قابل للقراءة في حاوية owner فقط، والدليل الأب 0700 |

لا تشارك هذا المجلد أو ترفعه إلى Git أو webroot. احفظ مفاتيح التشفير ومفتاح النسخ وCA وبيانات الاعتماد في مكان محمي مستقل عن الخادم، تحت إدارة المالك. لا تستخدم `docker compose config` دون `--quiet` في سجلات مشتركة؛ يعرض المتغيرات المفسرة. لا تشغّل `docker compose down -v` أبداً على بيانات تريد الاحتفاظ بها.

### إعداد التحقق
**القرار المؤقت D39:** الإعداد الجديد يولد `AUTH_MODE=password` في web.env وowner.env. لا تحتاج إلى مفاتيح Twilio أو OurSMS أو البريد للتحقق في الوضع الحالي. راجع [دليل الحسابات المؤقتة](PASSWORD_AUTH.md). للإعداد القديم عند إعادة تفعيل OTP بموافقة مستقلة فقط، حرر `deploy/config/web.env` على الخادم باستخدام محرر آمن، بعد الحصول على حساب وخدمتي Verify **معتمدتين للاختبار**:
- TWILIO_API_KEY
- TWILIO_API_SECRET
- TWILIO_PHONE_VERIFY_SERVICE_SID
- TWILIO_EMAIL_VERIFY_SERVICE_SID (مختلف عن الهاتف)

SMS هو الافتراضي. لا يوجد رمز ثابت أو حساب تجريبي في نسخة النشر. البريد الإلكتروني للتحقق مختلف عن SMTP للإشعارات؛ SMTP/WhatsApp مغلقان افتراضياً. لا تُفعّل أي منهما دون موافقة مستقلة. لا ترسل المفاتيح في الرسائل.

### إنشاء أول مدير (مرة واحدة، offline)
في وضع كلمة المرور المؤقتة، أنشئ الملف المؤقت (في وضع OTP انتظر اعتماد وسيلتي الاختبار):

```bash
cp deploy/config/bootstrap.env.example deploy/config/bootstrap.env
chmod 600 deploy/config/bootstrap.env
```

املأ الاسم والرقم والهاتف والبريد الاختباري المصرح به. في وضع password أضف اسم المستخدم وكلمة المرور المؤقتة في BOOTSTRAP_ADMIN_USERNAME وBOOTSTRAP_ADMIN_TEMP_PASSWORD، ثم:

```bash
./deploy/vps.sh bootstrap
```

يحفظ المدير كعضو مجلس وإدارة بنفس الحساب. يرفض وجود مدير سابق. احذف الملف المؤقت بطريقة المالك الآمنة بعد نجاح الإنشاء؛ تسجيل الدخول يظل بنفس عوامل التحقق المعتادة.

### تشغيل الموقع
```bash
./deploy/vps.sh start
./deploy/vps.sh status
```

يفحص start إعدادات web وworker في حاوياتهما الفعلية، اتصال TLS بقاعدة البيانات، أقل الصلاحيات، migration الأخيرة وفحص ملف harmless. ثم يتأكد من readiness قبل البدء في Caddy/TLS. فشل أي خطوة يمنع بدء الوكيل العام لأول مرة؛ في أثناء ترقية اتبع إجراء الإيقاف أولاً. Caddy يستخرج شهادة HTTPS عند وجود DNS صحيح وإمكانية الاتصال بخدمة الإصدار، ويضبط رأس X-Forwarded-For من الاتصال الحقيقي. لا تشغّل وسيطاً آخر فوقه دون مراجعة.

بعد الإعداد، افحص من جهاز خارجي:
```bash
curl --fail --silent --show-error https://staging.example.com/api/health?ready=1
```

الاستجابة المتوقعة `{"ok":true}`. إن فشل HTTPS أو الاختبار فلا تعرض قاعدة البيانات أو تطفئ التحقق. افحص `docker compose -f deploy/compose.yaml ps` والسجلات المقيسة. لا تظهر readiness أسراراً ولا ترسل OTP، ولا تثبت عمل التسليم الخارجي. افحص تسجيل الدخول الفعلي والوصول حسب الدور في بيئة staging.

## 3. البنية
- edge: Caddy HTTPS، حد 18 MB للطلب (الملفات لها حد أصغر في التطبيق)، لا يركب أسرار التحقق أو قاعدة البيانات.
- web: Next.js standalone مبني داخل Docker (لا يحتاج Node على المضيف بعد التجهيز). لا منفذ منشور. أدوار DB محدودة؛ لا owner credentials. volume خاص للملفات المشفرة.
- worker: حاوية مستقلة، heartbeat بعد دورة ناجحة، سجل أخطاء محدود، لا قراءة مباشرة للجداول؛ لا SMTP حتى الموافقة. Docker health لا يعيد تشغيل unhealthy تلقائياً؛ راقب الإنذارات وإجراءات الاستجابة.
- db: PostgreSQL 16، TLS بشهادة خاصة SAN=db وSCRAM، لا port منشور. owner غير superuser؛ init لأدوار ثلاثة فقط. حساب postgres محلي بالحاوية لأعمال الاسترداد؛ لا ارتباط TCP خارجي للحساب superuser.
- clamav: شبكة اتصال خاصة مع web فقط + شبكة خروج منفصلة لتحديث التواقيع، لا port منشور. بوابة الرفع لا تتجاوز quarantine.
- owner: profile maintenance وعمليات مؤقتة بصلاحيات المالك. image يحتوي pg_dump/pg_restore/psql من PostgreSQL 16. لا خادم owner دائم.

النسخة الافتراضية تستخدم تخزيناً محلياً مشفراً داخل volume، دون مزود سحابي. تكامل S3 موجود، لكن اعتماده وشبكة خروج الأداة المؤقتة وبيانات الاعتماد والإقامة والنسخ تحتاج مراجعة منفصلة حسب STORAGE.md.

## 4. النسخ الاحتياطي والترقية
```bash
./deploy/vps.sh backup
./deploy/vps.sh export-backups /protected/abyar-backups-new.tar
./deploy/vps.sh start
```

backup يوقف edge/web/worker ويؤكد الصيانة offline، يتحقق من الملفات ويرفع نسخ DB+الملفات مشفرة وموقعة داخل volume مستقل. export ينقل الأرشيفات المشفرة فقط؛ احفظها خارج الخادم مع مفتاح منفصل وراجع سجل سلامة النسخ. لا تعيد تشغيل الخدمة بعد خطأ النسخ قبل التحقيق. جدولة الصيانة والنسخ/المراقبة وإشعارات المسؤول تعتمد على المالك وسياسة RPO/RTO؛ أُضيف health وbackup-cycle وأمثلة systemd الاختيارية في RELEASE.md، ولا تُفعّل تلقائياً. لا توجد مهمة متصلة بحساب خارجي.

الترقية: احتفظ بنسخة Git/الصور السابقة وبنسخة احتياطية موثقة؛ بعد مراجعة التعديلات والاختبار:
```bash
./deploy/vps.sh upgrade --approved
./deploy/vps.sh start
```
يتوقف العرض العام والمعالجة قبل النسخ والترحيل. لا تدمج كوداً غير معتمد، ولا ترجع لصورة قديمة مع بيانات جديدة دون استعادة صحيحة. إذا فشل prepare بعد إنشاء volume، لا تحذفه عشوائياً: تحقق من السجلات والبيانات؛ أكمل migrations idempotent فقط بعد مراجعة المالك واختبار الاسترجاع.

### استعادة معزولة
خادم/مشروع Docker منفصل **بلا بيانات**. أنشئ إعدادات جديدة لنطاق staging جديد، استرجع مفاتيح التشفير **الأصلية** وإصداراتها إلى web/owner ومفتاح النسخ الأصلي في config، ولا تستخدم كلمة مرور DB الأصلية إذا كان الهدف الجديد مختلفاً. ثبّت الملفات المصدّقة وشهادة CA. شغّل DB/ClamAV فقط، لا تشغّل prepare (لأن restore يحتاج DB بلا portal):
```bash
docker compose -f deploy/compose.yaml build owner web worker
docker compose -f deploy/compose.yaml up -d --wait db clamav
docker compose -f deploy/compose.yaml run --rm -T -v /protected/one-backup:/restore:ro owner sh -c 'export RESTORE_DATABASE_URL="$MIGRATION_DATABASE_URL" RESTORE_FILES_DIR=/data/files; bash scripts/restore.sh /restore && node scripts/migrate.mjs && node scripts/hosting-check.mjs owner'
```
استبدل المسار بمجلد النسخة الفردية الذي يحتوي MANIFEST وAUTH، واحمه واجعله مقروءاً لحساب الحاوية UID 1000 فقط. يجب أن تكون وحدة الملفات فارغة. تحقق من بيانات وهمية، الملفات والمفاتيح وRLS والوقت المستغرق. لا تقم باستعادة إلى الخدمة العاملة ولا تستخدم نسخة غير موثقة. راجع STORAGE.md لاستعادة النسخ القديمة وrotation. شهادة DB المحلية مدتها 825 يوماً وCA عشر سنوات؛ سجل تاريخ الانتهاء وارسم خطة تجديد CA/الخادم ومفاتيح الثقة واختبرها قبل الاستحقاق. لا تستبدل CA بلا تنسيق.

## 5. قبل production
هذه الحزمة مرشحة للإصدار، ومزود الاستضافة والمنطقة القانونية وحسابات إرسال حقيقية وغير ذلك من O01–O12 لم يعتمدها العميل. يحتاج الإنتاج إلى موافقة مكتوبة، نطاق مستقل، قاعدة بيانات وملفات وبيانات اعتماد مستقلة، مزامنة مفاتيح ونسخة استرجاع، اختبار الفشل والتسليم والاختراق والقبول. لا تحول staging إلى إنتاج بمجرد تعديل flag. راجع DEPLOYMENT.md وDECISIONS.md.

على مضيف **إنتاج منفصل**، بعد اختيار النطاق والموقع والمزود، يمكن إنشاء خطة إعداد فقط:
```bash
./deploy/vps.sh init-production portal.example.com --plan-only
```
يولد مفاتيح جديدة ويضبط APP_STAGE=production، لكنه يترك جميع ملفات PRODUCTION_APPROVED=false ولا يشغّل أي خدمة. بعد اختبارات staging، يجب أن يراجع المالك الأدلة والتوقيع والمراجعة الفعلية، ويحفظ ملف release-evidence.json الخاص داخل deploy/config/ وفق RELEASE.md. لا تضع أدلة أو مفاتيح في Git. فقط بعد موافقة مكتوبة صريحة وموثقة، يضبط المشغّل قيمة PRODUCTION_APPROVED في web.env وworker.env وowner.env جميعاً إلى true. تمنع الأوامر prepare/bootstrap/start/upgrade/backup-cycle إعداداً غير متطابق أو ملف أدلة غير مكتمل؛ لا تُعد هذه الفحوص إثباتاً لصحة الموافقات. اتبع خطوات prepare/bootstrap/start/health للإنتاج الجديد بعد الاعتماد؛ للترقية اتبع إجراءات النسخ والاستعادة. لم يتم اعتماد أو تشغيل هذا المسار على خادم حقيقي.

مراجع إعدادات الأدوات: [Docker Compose up](https://docs.docker.com/reference/cli/docker/compose/up/)، [Docker Compose run](https://docs.docker.com/reference/cli/docker/compose/run/)، [Caddy request body](https://caddyserver.com/docs/caddyfile/directives/request_body)، [Caddy reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

## تحديث 0.6.0
النسخة تشمل migration 006 والواجهة المؤسسية وأصول public/icons. صورة web تنسخ public ضمن standalone؛ لا تحذف المجلد من أرشيف الرفع. راجع INSTITUTIONAL.md وRELEASE.md. ترقية إصدار سابق تتطلب upgrade --approved والنسخ والاسترجاع؛ لا تستعمل prepare على volume موجود.
