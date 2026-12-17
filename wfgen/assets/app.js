/* واجهة «قول المشكلة… تطلع ورك فلو» */
(function () {
  'use strict';
  var app = document.getElementById('app');
  var state = { text: '', facts: null, rank: [], questions: [], answers: {}, result: null, step: 1 };

  var INTENT_LABEL = {
    reminder: 'تذكير', appointments: 'مواعيد', no_show: 'منع الغياب', collection: 'تحصيل',
    report: 'تقرير', owner_report: 'تقرير للمالك', stock: 'مخزون', expiry: 'صلاحية',
    reviews: 'تقييمات', complaint: 'شكاوى', winback: 'استرجاع عملاء', leads: 'متابعة عملاء',
    delivery: 'توصيل', late_orders: 'طلبات متأخرة', intake: 'استقبال طلبات', booking: 'حجز',
    reservations: 'حجوزات', campaign: 'حملة', renewal: 'تجديد عقود', documents: 'مستندات',
    attendance: 'حضور وغياب', certificates: 'شهادات', installments: 'أقساط', payments: 'دفعات',
    cod: 'دفع عند الاستلام', delivery_failed: 'محاولات تسليم فاشلة', waste: 'هالك',
    parts: 'قطع غيار', refill: 'روشتة متكررة', medication: 'دوا', missing: 'مستندات ناقصة',
    followup: 'متابعة', recall: 'تذكير بعد فترة', marketing: 'تسويق', dead_stock: 'مخزون راكد',
    unpaid: 'غير مدفوع', reschedule: 'إعادة جدولة', triage: 'فرز شكاوى', escalate: 'تصعيد',
    calls: 'قايمة مكالمات', capacity: 'سعة', kitchen: 'تذكرة مطبخ', units: 'وحدات',
    viewing: 'معاينات', reservation_expiry: 'انتهاء حجز', after_hours: 'خارج الدوام',
    inquiries: 'استفسارات', replies: 'ردود', orders: 'طلبات', payments_reminder: 'تذكير دفع',
    attendance_tracking: 'حضور', leads_followup: 'متابعة عملاء', 'data': 'بيانات'
  };
  var CHANNEL_LABEL = { whatsapp: 'واتساب', telegram: 'تيليجرام', email: 'إيميل', form: 'فورم' };
  var SOURCE_LABEL = { google_sheets: 'شيت جوجل', system: 'نظام', paper: 'ورق', whatsapp_only: 'واتساب بس' };
  var STOP_LABEL = { paid: 'لما يدفع', confirmed: 'لما يأكد', cancelled: 'لما يلغي', already: 'اتبعتله قبل كده', attended: 'لما يحضر' };

  var EXAMPLES = [
    { label: 'عيادة: المرضى بينسوا المواعيد', text: 'عندي عيادة أسنان في سموحة، والمرضى بينسوا المواعيد ومش بيجو خالص. عايزة تذكير يتبعتلهم قبل الموعد بيوم على الواتساب.' },
    { label: 'صيدلية: أصناف قربت تنتهي', text: 'صيدلية عندي أصناف كتير قربت تنتهي صلاحيتها، ونواقص في الرفوف ومش عارفة أتابعها قبل ما تخلص' },
    { label: 'متجر: طلبات مش مدفوعة', text: 'محل ملابس، في طلبات كتير مش مدفوعة وعايزة أتابع الدفع على مراحل، وأوافق على الرسالة قبل ما تتبعت' }
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d; }

  function renderStep1() {
    app.innerHTML = '';
    var card = el(
      '<section class="card">' +
        '<div class="step-head"><span class="step-num">١</span><h2>احكي المشكلة بكلامك</h2></div>' +
        '<p class="muted" style="margin:0 0 12px">مش لازم تفاصيل تقنية. اكتب اللي بيحصل فعلًا، والأداة هتستخرج اللي معروف وتسألك بس عن الناقص.</p>' +
        '<textarea id="problem" placeholder="مثال: عندي صيدلية، المرضى بيفضلوا ينسوا ميعاد الدوا، وبنسى أتابعهم...">' + esc(state.text) + '</textarea>' +
        '<div class="examples">' + EXAMPLES.map(function (e, i) { return '<button class="ex" data-ex="' + i + '">' + esc(e.label) + '</button>'; }).join('') + '</div>' +
        '<div class="row" style="margin-top:16px"><button class="btn" id="go">افهم المشكلة</button>' +
        '<button class="btn ghost small" id="try">جرّب من غير أي حساب</button>' +
        '<span class="muted" style="font-size:13px">وضع التجربة بيستخدم بيانات وهمية جوه المتصفح</span></div>' +
      '</section>'
    );
    app.appendChild(card);
    var ta = card.querySelector('#problem');
    ta.addEventListener('input', function () { state.text = ta.value; });
    card.querySelectorAll('[data-ex]').forEach(function (b) {
      b.addEventListener('click', function () { state.text = EXAMPLES[+b.dataset.ex].text; ta.value = state.text; });
    });
    card.querySelector('#go').addEventListener('click', function () {
      if (!state.text.trim()) { ta.focus(); return; }
      state.demo = false;
      analyze();
    });
    card.querySelector('#try').addEventListener('click', function () {
      state.demo = true;
      state.text = EXAMPLES[0].text;
      analyze();
      build();
    });
  }

  function analyze() {
    state.facts = WF.extractFacts(state.text);
    state.rank = WF.rankTemplates(state.facts);
    state.questions = WF.buildQuestions(state.facts, state.rank[0] && state.rank[0].template);
    state.answers = WF.defaultAnswers(state.questions);
    state.step = 2;
    renderStep2();
  }

  function knownChips() {
    var f = state.facts, chips = [];
    f.sectors.forEach(function (s) { chips.push('<span class="chip">قطاع: ' + esc(WF.SECTOR_LABEL[s]) + '</span>'); });
    f.intents.slice(0, 5).forEach(function (i) { chips.push('<span class="chip">هدف: ' + esc(INTENT_LABEL[i] || i) + '</span>'); });
    if (f.hours_before != null) chips.push('<span class="chip">قبل المعاد بـ ' + f.hours_before + ' ساعة</span>');
    if (f.channel) chips.push('<span class="chip">قناة: ' + esc(CHANNEL_LABEL[f.channel] || f.channel) + '</span>');
    if (f.data_source) chips.push('<span class="chip">بيانات: ' + esc(SOURCE_LABEL[f.data_source] || f.data_source) + '</span>');
    if (f.business_name) chips.push('<span class="chip">المكان: ' + esc(f.business_name) + '</span>');
    if (f.approval) chips.push('<span class="chip">موافقة بشرية</span>');
    if (!chips.length) chips.push('<span class="chip grey">لسه محتاجين نعرف الأساسيات</span>');
    return chips.join('');
  }

  function renderStep2() {
    app.innerHTML = '';
    var top = state.rank.slice(0, 3);
    var card1 = el(
      '<section class="card">' +
        '<div class="step-head"><span class="step-num">٢</span><h2>اللي فهمته من كلامك</h2></div>' +
        '<div class="chips">' + knownChips() + '</div>' +
        '<p class="muted" style="margin:14px 0 6px">أقرب قوالب:</p>' +
        '<div class="chips">' + top.map(function (r) {
          return '<span class="chip ' + (r === top[0] ? '' : 'grey') + '">' + esc(r.template.solution_ar) + ' · ' + esc(WF.SECTOR_LABEL[r.template.sector] || '') + '</span>';
        }).join('') + '</div>' +
      '</section>'
    );
    app.appendChild(card1);

    var qHtml = state.questions.length
      ? state.questions.map(function (q) {
          return '<div class="q" data-q="' + esc(q.id) + '"><h3>' + esc(q.text) + '</h3><div class="opts">' +
            q.options.map(function (o) {
              var sel = state.answers[q.id] === o.value ? ' sel' : '';
              return '<button class="opt' + sel + '" data-qid="' + esc(q.id) + '" data-val="' + esc(o.value) + '">' +
                esc(o.label) + (o.def ? '<span class="def">مقترح</span>' : '') + '</button>';
            }).join('') + '</div></div>';
        }).join('')
      : '<p class="okbox">كل حاجة مهمة كانت واضحة من كلامك · مفيش أسئلة.</p>';

    var card2 = el(
      '<section class="card">' +
        '<div class="step-head"><span class="step-num">٣</span><h2>' +
          (state.questions.length ? 'أسئلة ناقصة (' + state.questions.length + ')' : 'مفيش أسئلة') + '</h2></div>' +
        '<p class="muted" style="margin:0 0 6px">كل سؤال إجابته بتغيّر شكل الورك فلو فعلًا. اختار من الجاهز، وفيه اختيار مقترح.</p>' +
        qHtml +
        '<div class="row" style="margin-top:18px"><button class="btn" id="build">ركّب الورك فلو</button>' +
        '<button class="btn ghost small" id="back">رجوع</button></div>' +
      '</section>'
    );
    app.appendChild(card2);

    card2.querySelectorAll('.opt').forEach(function (b) {
      b.addEventListener('click', function () {
        state.answers[b.dataset.qid] = b.dataset.val;
        var box = b.closest('.q');
        box.querySelectorAll('.opt').forEach(function (x) { x.classList.remove('sel'); });
        b.classList.add('sel');
      });
    });
    card2.querySelector('#back').addEventListener('click', function () { state.step = 1; renderStep1(); });
    card2.querySelector('#build').addEventListener('click', build);
  }

  function build() {
    state.result = WF.generate({ text: state.text, answers: state.answers });
    state.step = 3;
    renderResult();
  }

  function statusCell(c) {
    if (c.status === 'pass') return '<span class="ok">✓ عدّى</span>' + (c.skipped ? ' <span class="pill">مش لازم هنا</span>' : '');
    return '<span class="bad">✗ فشل</span>';
  }

  function renderResult() {
    var r = state.result, s = r.summary, spec = r.spec;
    app.innerHTML = '';
    var head = el(
      '<section class="card" id="result-head">' +
        '<div class="row" style="justify-content:space-between;align-items:flex-start">' +
          '<div><h2 class="result-name">' + esc(s.name) + '</h2>' +
          '<div class="chips"><span class="chip">قالب: ' + esc(r.template.id) + '</span>' +
          '<span class="chip grey">' + esc(WF.SECTOR_LABEL[r.template.sector] || '') + '</span>' +
          '<span class="chip grey">ثقة ' + Math.round(spec.confidence * 100) + '٪</span>' +
          (r.fallbackUsed ? '<span class="chip grey">قالب آمن عام</span>' : '') +
          (state.demo ? '<span class="chip demo">وضع تجربة · بيانات وهمية</span>' : '') + '</div></div>' +
          '<div class="row"><button class="btn" id="dl">نزّل ملف n8n</button>' +
          '<button class="btn ghost small" id="copy">انسخ JSON</button></div>' +
        '</div>' +
        '<ul class="lines">' + s.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
      '</section>'
    );
    app.appendChild(head);

    var stepsCard = el(
      '<section class="card" id="steps"><h2>إيه اللي هيحصل بالظبط</h2><ol class="steps-list">' +
        s.steps.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') +
      '</ol></section>'
    );
    app.appendChild(stepsCard);

    var setupList = s.setup || [];
    if (setupList.length) {
      var setupCard = el(
        '<section class="card" id="setup"><h2>قايمة الإعداد (' + WF.arSteps(setupList.length) + ')</h2>' +
          '<ol class="steps-list">' + setupList.map(function (x) {
            return '<li><b>' + esc(x.title) + '</b><br><span class="muted">' + esc(x.where) + '</span><br>' + esc(x.what) + '</li>';
          }).join('') + '</ol>' +
          '<div class="okbox">نفس القايمة مكتوبة جوه الورك فلو في ستيكي نوت «⚙️ الإعداد». ولو أي حساب مش مربوط، الورك فلو بيكمل ببيانات تجربة والنتيجة بتظهر في نود «📤 النتيجة».</div>' +
        '</section>'
      );
      app.appendChild(setupCard);
    }

    var moneyCard = el(
      '<section class="card" id="money"><h2>تقدير التوفير الشهري</h2>' +
        '<p class="muted">حساب تقديري بس — بيتغير على حسب شغلك.</p>' +
        '<div class="row"><label>عدد الحالات في الشهر<br><input id="m-count" type="number" min="0" step="1" value="100"></label>' +
        '<label>قيمة الحالة الواحدة (ج.م)<br><input id="m-value" type="number" min="0" step="10" value="150"></label>' +
        '<label>نسبة الحالات اللي بتتدارك (٪)<br><input id="m-rate" type="number" min="0" max="100" step="5" value="30"></label></div>' +
        '<div class="money-out" id="m-out"></div>' +
        '<div class="muted" style="font-size:12px">الرقم تقديري: عدد الحالات × قيمة الحالة × نسبة التدارك. مش وعد بنتيجة.</div>' +
      '</section>'
    );
    app.appendChild(moneyCard);
    (function () {
      var ci = moneyCard.querySelector('#m-count'), vi = moneyCard.querySelector('#m-value'), ri = moneyCard.querySelector('#m-rate'), out = moneyCard.querySelector('#m-out');
      function calc() {
        var c = Math.max(0, Number(ci.value) || 0), v = Math.max(0, Number(vi.value) || 0), r = Math.min(100, Math.max(0, Number(ri.value) || 0));
        var save = Math.round(c * v * r / 100);
        var hrs = Math.round(c * 4 / 60);
        out.innerHTML = '<b>' + save.toLocaleString('en-US') + ' ج.م</b> توفير شهري تقديري · وحوالي <b>' + hrs + ' ساعة</b> متابعة يدوية أقل';
      }
      [ci, vi, ri].forEach(function (x) { x.addEventListener('input', calc); });
      calc();
    })();

    var checksCard = el(
      '<section class="card" id="checks"><h2>الفحوص قبل التسليم (' + s.checks_total + ')</h2>' +
        '<table><thead><tr><th>الفحص</th><th style="width:110px">النتيجة</th><th>التفاصيل</th></tr></thead><tbody>' +
        r.checks.map(function (c) {
          return '<tr><td>' + esc(c.name) + '</td><td>' + statusCell(c) + '</td><td class="muted">' + esc(c.detail) + '</td></tr>';
        }).join('') +
        '<tr><td>تجربة على صفوف وهمية</td><td>' + (r.dryRun.status === 'ok' ? '<span class="ok">✓ اشتغل</span>' : (r.dryRun.status === 'skipped' ? '<span class="pill">متخطي</span>' : '<span class="bad">✗ فشل</span>')) +
        '</td><td class="muted">' + esc((r.dryRun.notes || []).join(' · ') || ('طلع ' + r.dryRun.produced + ' رسالة من صفوف وهمية')) + '</td></tr>' +
        '</tbody></table>' +
        (r.fixes.length ? '<div class="okbox">إصلاح تلقائي: ' + esc(r.fixes.map(function (f) { return f.action; }).join(' / ')) + '</div>' : '') +
        ((r.notes || []).length ? '<div class="okbox">' + esc(r.notes.join(' · ')) + '</div>' : '') +
        ((r.warnings || []).length ? '<div class="warnbox">' + esc(r.warnings.join(' · ')) + '</div>' : '') +
      '</section>'
    );
    app.appendChild(checksCard);

    var specCard = el(
      '<section class="card" id="spec"><h2>المواصفات اللي اتكتبت (بدل ما النموذج يكتب JSON)</h2>' +
        '<div class="kv">' +
          '<div>القالب</div><div>' + esc(r.template.id) + ' · ' + esc(r.template.solution_ar) + '</div>' +
          '<div>التشغيل</div><div>' + esc(spec.trigger.type === 'event' ? 'عند حدث' : (spec.trigger.every === 'hour' ? 'كل ساعة' : spec.trigger.every === 'week' ? 'أسبوعي' : 'يومي ' + spec.trigger.at)) + '</div>' +
          '<div>مصدر البيانات</div><div>' + esc(SOURCE_LABEL[spec.data_source] || spec.data_source) + '</div>' +
          '<div>القناة</div><div>' + esc(spec.channel === 'owner_only' ? 'المالك بس (تيليجرام)' : 'واتساب للعميل + ملخص للمالك') + '</div>' +
          '<div>قبل المعاد</div><div>' + spec.timing.hours_before + ' ساعة</div>' +
          '<div>شروط التوقف</div><div>' + esc(spec.stop_conditions.map(function (x) { return STOP_LABEL[x] || x; }).join('، ')) + '</div>' +
          '<div>موافقة بشرية</div><div>' + (spec.needs_human_approval ? 'آه' : 'لأ') + '</div>' +
          '<div>المنطقة الزمنية</div><div>' + esc(spec.settings.timezone) + '</div>' +
        '</div>' +
        '<details><summary>كل المواصفات JSON</summary><pre>' + esc(JSON.stringify(spec, null, 2)) + '</pre></details>' +
        '<details><summary>اللي الكود غيّره في القالب (' + r.patches.length + ' تعديل)</summary>' +
          '<table><thead><tr><th>مكان</th><th>المفتاح</th><th>قبل</th><th>بعد</th></tr></thead><tbody>' +
          r.patches.map(function (p) {
            return '<tr><td>' + esc(p.where) + '</td><td class="mono">' + esc(p.key) + '</td><td class="mono">' + esc(p.from) + '</td><td class="mono">' + esc(p.to) + '</td></tr>';
          }).join('') + '</tbody></table></details>' +
        '<details><summary>ملف n8n الناتج</summary><pre>' + esc(JSON.stringify(r.workflow, null, 2).slice(0, 6000)) + '</pre></details>' +
      '</section>'
    );
    app.appendChild(specCard);

    var again = el('<div class="row" style="margin:6px 0 30px"><button class="btn ghost" id="again">مشكلة تانية</button></div>');
    app.appendChild(again);
    again.querySelector('#again').addEventListener('click', function () { state.step = 1; state.result = null; renderStep1(); });

    head.querySelector('#dl').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(r.workflow, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = s.download_name || 'workflow.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
    head.querySelector('#copy').addEventListener('click', function () {
      var txt = JSON.stringify(r.workflow, null, 2);
      if (navigator.clipboard) navigator.clipboard.writeText(txt);
      head.querySelector('#copy').textContent = 'اتنسخ ✓';
    });
  }

  function demo() {
    var p = new URLSearchParams(location.search);
    var d = p.get('demo');
    if (!d) return false;
    var map = {
      clinic: EXAMPLES[0].text,
      pharmacy: EXAMPLES[1].text,
      retail: EXAMPLES[2].text,
      realestate: 'مكتب عقارات، عندي عملاء محتملين كتير مش بعرف أتابعهم، ومحتاجة قايمة مكالمات كل يوم بالمهتم الجاد',
      shipping: 'شركة شحن، الأوردرات المتأخرة بتتحول لشكاوى قبل ما حد يلحقها، عايزة تنبيه وتصعيد عاجل'
    };
    state.text = map[d] || EXAMPLES[0].text;
    var step = p.get('step') || 'input';
    if (step === 'input') { renderStep1(); return true; }
    analyze();
    if (step === 'questions') return true;
    build();
    var target = p.get('scroll');
    if (target) {
      var node = document.getElementById(target);
      if (node) node.scrollIntoView({ block: 'start' });
    }
    return true;
  }

  function renderAiSettings() {
    var box = document.getElementById('ai-setup');
    if (!box) return;
    var input = box.querySelector('#ai-key');
    var status = box.querySelector('#ai-status');
    var btn = box.querySelector('#ai-save');
    function paint() {
      var k = '';
      try { k = localStorage.getItem('wfgen_gemini_key') || ''; } catch (e) { k = ''; }
      status.textContent = k
        ? '✓ مفتاح محفوظ في المتصفح (' + k.slice(0, 4) + '…' + k.slice(-4) + ') · مسار الـAI جاهز للتجربة'
        : 'مفيش مفتاح · المحرّك شغال بالقواعد وده كافي لاختيار القالب';
    }
    btn.addEventListener('click', function () {
      var v = (input.value || '').trim();
      try { if (v) localStorage.setItem('wfgen_gemini_key', v); else localStorage.removeItem('wfgen_gemini_key'); } catch (e) {}
      input.value = '';
      paint();
    });
    var testBtn = box.querySelector('#ai-test');
    if (testBtn) testBtn.addEventListener('click', async function () {
      var k = '';
      try { k = localStorage.getItem('wfgen_gemini_key') || ''; } catch (e) { k = ''; }
      if (!k) { status.textContent = 'حطي المفتاح الأول وبعدين اختبريه.'; return; }
      status.textContent = 'بجرّب المفتاح…';
      var r = await WF.aiCall(k, 'اكتب كلمة واحدة: جاهز');
      status.textContent = r.ok
        ? ('✓ المفتاح شغال · الموديل: ' + r.model + ' · رد: ' + String(r.text || '').slice(0, 40))
        : ('✗ المفتاح ما اشتغلش · ' + r.error);
    });
    paint();
  }

  var cnt = document.getElementById('tpl-count');
  if (cnt && window.WF && WF.TEMPLATES) cnt.textContent = String(WF.TEMPLATES.length);

  renderAiSettings();
  if (!demo()) renderStep1();
  window.__state = state;
})();
