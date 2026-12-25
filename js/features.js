/* 선택 기능의 화면 연결. 모두 config.features가 true일 때만 동작하고,
 * 여기서 오류가 나도 app.js의 계산 결과는 그대로 남습니다. */
(function () {
  var cfg = (window.SIM_CONFIG || {}).features || {};
  var C = window.SIM_CALC, T = window.SIM_RETENTION, G = window.SIM_CHARTS;
  var form = document.getElementById('form');
  var $ = function (id) { return document.getElementById(id); };
  var store = null;
  try { store = window.localStorage; } catch (e) { /* 저장 불가 환경 */ }

  var last = null;          // 마지막 계산 {res, input}
  var baseline = null;      // 지난 방문의 마지막 계산
  var timer = null, lastSig = '';

  function track(name) { try { window.SIM_ANALYTICS.instance.track(name); } catch (e) { /* 무시 */ } }
  function won(v) { return Math.round(v).toLocaleString('ko-KR') + '원'; }
  function when(ms) {
    var d = new Date(ms), p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function today() {
    var d = new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
  }

  /* ---------- 저장·복원 ---------- */
  var expected = $('np-expected');
  function formValues() {
    var out = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (el.name) out[el.name] = el.type === 'checkbox' ? el.checked : el.value;
    });
    out.npExpected = expected.value;
    return out;
  }
  var defaults = formValues();

  /* 지금 탭의 값이 예시값이 아닌 이용자 값인지 */
  function personal() { return !!(window.SIM_TOUCHED && last && window.SIM_TOUCHED[modeOf(last.input)]); }
  function modeOf(input) { return input.quick ? 'quick' : 'full'; }

  function status(text) {
    $('save-text').textContent = text;
    $('save-bar').hidden = false;
  }
  function restore() {
    if (!cfg.autosave || !store) return;
    var saved = T.loadInputs(store, defaults);
    if (!saved) return;
    Object.keys(saved.values).forEach(function (k) {
      var el = k === 'npExpected' ? expected : form.elements[k];
      if (el.type === 'checkbox') el.checked = saved.values[k]; else el.value = saved.values[k];
    });
    // 모드가 없던 예전 저장값은 전체 입력 화면의 값입니다
    if (saved.values.mode === undefined) form.elements.mode.value = 'full';
    // 예시값과 다른 값이 있는 탭만 '내 값'으로 표시합니다
    Object.keys(saved.values).forEach(function (k) {
      if (k !== 'mode' && saved.values[k] !== defaults[k]) window.SIM_TOUCHED[/^q[A-Z]/.test(k) ? 'quick' : 'full'] = true;
    });
    status('저장된 값 불러옴 · 저장 시각 ' + when(saved.savedAt));
  }
  function save() {
    if (!cfg.autosave || !store) return;
    var now = Date.now();
    if (T.saveInputs(store, formValues(), now)) status('이 기기에 자동 저장됨 · 저장 시각 ' + when(now));
  }

  /* ---------- 결과 ---------- */
  function visibleDeadlines(input) {
    return C.deadlines(input, today()).filter(function (d) {
      return (d.key !== 'voluntary' || input.voluntaryEligible) && (d.key !== 'pension' || !input.pensionBlocked) &&
        (d.key !== 'dependent' || input.dependent.hasSupporter);
    });
  }
  function premiums(input) {
    return {
      vol: input.voluntaryEligible ? C.voluntaryPremium(input.voluntary).total : null,
      reg: C.regionalPremium(input.regional).total
    };
  }
  function comboText() { return document.querySelector('#summary .combo').textContent; }
  function snapshot() {
    var res = last.res, p = premiums(last.input);
    return { savedAt: Date.now(), mode: modeOf(last.input), combo: comboText(), first: res.best.first.total, y1: res.best.y1.total,
      y5: res.best.y5.total, vol: p.vol, reg: p.reg };
  }

  function renderCompare() {
    var box = $('compare');
    // 30초 계산과 고지서 계산은 가정이 달라 서로 비교하지 않습니다
    var c = cfg.compare && personal() && baseline && (baseline.mode || 'full') === modeOf(last.input) ? T.compare(baseline, snapshot()) : null;
    box.hidden = !c;
    if (!c) return;
    var head = '<h2>이전 계산과 비교</h2><p class="sub">이 기기의 직전 계산(' + when(c.savedAt) + ')과 비교합니다.</p>';
    if (c.same) { box.innerHTML = head + '<p>이전 계산과 결과가 같습니다.</p>'; return; }
    var changed = c.rows.filter(function (r) { return r.diff !== 0; });
    box.innerHTML = head + (c.comboChanged ? '<p class="changed">가장 적게 드는 조합이 바뀌었습니다.<br><span></span> → <b></b></p>' : '') +
      (changed.length ? '<ul class="diffs">' + changed.map(function (r) {
        return '<li><span>' + r.label + '</span><small>' + won(r.before) + ' → ' + won(r.after) + '</small><strong class="' +
          (r.diff > 0 ? 'up' : 'down') + '">' + won(Math.abs(r.diff)) + (r.diff > 0 ? ' 늘어남 ▲' : ' 줄어듦 ▼') + '</strong></li>';
      }).join('') + '</ul>' : '');
    if (c.comboChanged) { // 저장소에서 읽은 문자열은 textContent로만 넣습니다
      box.querySelector('.changed span').textContent = c.before;
      box.querySelector('.changed b').textContent = c.after;
    }
  }

  function renderHealthChart() {
    var sec = $('chart-health');
    sec.hidden = !(cfg.charts && last);
    if (sec.hidden) return;
    var res = last.res, p = premiums(last.input);
    G.bars($('health-bars'), [
      { label: '임의계속가입', value: p.vol, note: '대상 아님', best: res.best.key === 'voluntary' },
      { label: '지역가입자', value: p.reg, note: '', best: res.best.key === 'regional' },
      { label: '피부양자', value: res.dependent.eligible ? 0 : null, note: '어려움', best: res.best.key === 'dependent' }
    ]);
  }

  function renderPensionChart() {
    var sec = $('chart-pension');
    var res = last && last.res, input = last && last.input;
    sec.hidden = !(cfg.charts && last && !input.quick && !input.pensionBlocked && res.window.months > 0);
    if (sec.hidden) return;
    var need = res.shortMonths > 0 && res.shortMonths <= res.window.months;
    var unreachable = res.shortMonths > res.window.months;
    var full = res.pensionMode === 'full' || !need;
    var s = C.pensionSchedule({ birth: input.birth, retire: input.retire, base: input.pensionBase,
      hasIncome: input.pensionHasIncome, months: full ? res.window.months : res.shortMonths });
    var years = [];
    s.rows.forEach(function (r) {
      if (!years.length || years[years.length - 1].year !== r.year) years.push({ year: r.year, premium: r.premium });
    });
    G.stairs($('np-stairs'), years);
    var monthly = unreachable ? 0 : Math.max(0, parseFloat(expected.value) || 0) * 10000;
    var be = G.breakeven(input.birth, s.rows, monthly);
    $('np-basis').textContent = (full ? '65세까지 ' : '10년을 채우는 ') + s.rows.length + '개월 납부(' + won(s.total) + ') 기준, ' +
      '만 ' + be.startAge + '세부터 받는다고 가정합니다.';
    expected.disabled = unreachable;
    var result = $('np-result');
    if (unreachable) result.textContent = '65세까지 내도 10년이 안 되어 손익분기점을 계산하지 않습니다.';
    else if (!monthly) result.textContent = '예상 월 연금액을 넣으면 손익분기점이 표시됩니다.';
    else if (be.even) result.textContent = '만 ' + Math.floor(be.even.age) + '세(' + be.even.year + '년 ' + be.even.month + '월), 받기 시작한 지 ' +
      be.monthsToRecover + '개월 만에 낸 돈을 돌려받습니다.';
    else result.textContent = '만 ' + be.endAge + '세까지 받아도 낸 돈에 못 미칩니다.';
    G.breakevenChart($('np-line'), be, monthly > 0);
  }

  function onResult(res, input) {
    last = res ? { res: res, input: input } : null;
    $('tools').hidden = !(last && (cfg.ics || cfg.copySummary));
    // 마감일은 실제 퇴직일이 있어야 하므로 30초 계산에서는 캘린더를 내지 않습니다
    $('ics-btn').hidden = !cfg.ics || !!(last && last.input.quick);
    renderHealthChart();
    renderPensionChart();
    renderCompare();
    clearTimeout(timer);
    if (!last || !personal()) return;
    if (cfg.compare && store) T.saveSnapshot(store, snapshot());
    // 입력하는 동안의 중간 결과는 세지 않고, 멈춘 뒤의 새 결과만 한 번 셉니다.
    var sig = JSON.stringify(input);
    timer = setTimeout(function () { if (sig !== lastSig) { lastSig = sig; track('calculate_complete'); } }, 1500);
  }

  /* ---------- 캘린더·복사 ---------- */
  function say(text) { $('tool-msg').textContent = text; }
  function downloadIcs() {
    var list = visibleDeadlines(last.input).filter(function (d) { return d.dday >= 0; });
    if (!list.length) { say('남아 있는 신청 기한이 없습니다.'); return; }
    var url = URL.createObjectURL(new Blob([T.buildIcs(list, new Date())], { type: 'text/calendar;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = 'retire-deadlines.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    say('캘린더 파일을 내려받았습니다(' + list.length + '건, 7일 전 알림). 파일을 열어 일정에 추가하세요.');
    track('ics_download');
  }
  function summaryInput() {
    var res = last.res, p = premiums(last.input), link = document.querySelector('link[rel=canonical]');
    return { combo: comboText(), first: res.best.first.total, y1: res.best.y1.total, y3: res.best.y3.total,
      y5: res.best.y5.total, vol: p.vol, reg: p.reg, dependent: res.dependent.eligible,
      deadlines: last.input.quick ? [] : visibleDeadlines(last.input).filter(function (d) { return d.dday >= 0; }),
      note: last.input.quick ? '30초 대충 계산: 1967년생·2027년 3월 말 퇴직 등 가정, 집 시세는 간이 환산한 값입니다.' : '',
      url: (link && link.href) || 'https://choinkue.github.io/retire-sim-2027/' };
  }
  /* 클립보드가 안 되면 글상자(#copy-fallback)를 선택해 예전 방식으로 복사합니다. */
  function copyText(text, onDone, onFail) {
    var box = $('copy-fallback');
    var fallback = function () {
      box.value = text; box.hidden = false; box.focus(); box.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { /* 지원 안 함 */ }
      if (ok) onDone(); else onFail();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(onDone, fallback);
    else fallback();
  }
  function copySummary() {
    var text = T.summaryText(summaryInput());
    var done = function () { $('copy-fallback').hidden = true; say('결과 요약을 복사했습니다. 메신저에 붙여넣으세요.'); track('copy_summary'); };
    copyText(text, done, function () { say('자동 복사가 안 됩니다. 아래 글을 길게 눌러(또는 Ctrl+C) 복사하세요.'); });
  }
  /* 가족·지인에게 보내기: 모바일은 시스템 공유창(Web Share API)을 열고,
   * 지원하지 않는 브라우저(PC 등)에서는 요약+주소를 클립보드로 복사합니다. */
  function shareSummary() {
    var o = summaryInput(), data = T.shareData(o);
    var doneCopy = function () { $('copy-fallback').hidden = true; say('요약과 주소를 복사했습니다. 메신저에 붙여넣으세요.'); };
    var failCopy = function () { say('자동 복사가 안 됩니다. 아래 글을 길게 눌러(또는 Ctrl+C) 복사하세요.'); };
    var copyFallback = function () { copyText(T.shareMessage(o), doneCopy, failCopy); };
    if (typeof navigator.share !== 'function') { copyFallback(); return; }
    var pending;
    try { pending = navigator.share({ title: data.title, text: data.text, url: data.url }); }
    catch (e) { copyFallback(); return; }
    if (!pending || typeof pending.then !== 'function') { copyFallback(); return; }
    pending.then(
      function () { $('copy-fallback').hidden = true; say('가족·지인에게 보낼 내용을 공유했습니다.'); },
      function (err) {
        if (err && err.name === 'AbortError') return; // 사용자가 공유창을 닫음
        copyFallback();
      }
    );
  }

  /* ---------- 초기화 ---------- */
  if (cfg.compare && store) baseline = T.loadSnapshot(store);
  $('ics-btn').hidden = !cfg.ics;
  $('copy-btn').hidden = !cfg.copySummary;
  $('share-btn').hidden = !cfg.copySummary;
  $('ics-btn').addEventListener('click', downloadIcs);
  $('copy-btn').addEventListener('click', copySummary);
  $('share-btn').addEventListener('click', shareSummary);
  $('clear-btn').addEventListener('click', function () {
    if (store) T.clearAll(store);
    form.reset(); expected.value = '';
    window.SIM_TOUCHED.quick = window.SIM_TOUCHED.full = false; baseline = null;
    form.dispatchEvent(new Event('change'));
    status('저장된 값을 지웠습니다.');
  });
  if (cfg.autosave || cfg.compare) {
    $('privacy').textContent = '입력한 내용은 서버로 전송되지 않습니다. 자동 저장이 켜진 경우에만 이 기기의 브라우저 안에만 저장됩니다.';
    $('save-bar').hidden = false;
    $('save-text').textContent = '입력하면 이 기기에만 저장합니다. 함께 쓰는 기기라면 사용 후 지워 주세요.';
  }
  expected.addEventListener('input', function () { window.SIM_TOUCHED.full = true; renderPensionChart(); save(); });
  var resizing;
  window.addEventListener('resize', function () {
    clearTimeout(resizing);
    resizing = setTimeout(function () { renderPensionChart(); }, 80);
  });

  window.SIM_FEATURES = {
    restore: restore,
    onResult: onResult,
    save: save
  };
})();
