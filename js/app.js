(function () {
  var C = window.SIM_CALC, cfg = window.SIM_CONFIG, R = window.SIM_RATES, Q = window.SIM_QUICK;
  var form = document.getElementById('form');
  var $ = function (id) { return document.getElementById(id); };

  function won(v) { return Math.round(v).toLocaleString('ko-KR') + '원'; }
  function man(v) { return Math.round(v / 10000).toLocaleString('ko-KR') + '만 원'; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function pct(v) { return (v * 100).toFixed(1) + '%'; }
  function todayStr() {
    var d = new Date();
    return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
  }

  /* 탭(모드)별로 이용자가 값을 넣었는지. features.js도 씁니다. */
  var touched = window.SIM_TOUCHED = {};
  function mode() { return form.elements.mode.value === 'full' ? 'full' : 'quick'; }
  function quickValues() {
    var f = form.elements, num = function (n) { return Math.max(0, parseFloat(f[n].value) || 0); };
    return { wage: num('qWage'), house: num('qHouse'), spouse: f.qSpouse.value, pension: num('qPension') };
  }

  function read() {
    var f = form.elements;
    var num = function (n) { return Math.max(0, parseFloat(f[n].value) || 0) * 10000; };
    var spouse = f.spouse.value;
    var self = { pension: num('pensionIncome'), earned: num('earned'), business: num('business'),
      interestDividend: num('interest'), other: num('other') };
    var sp = spouse === 'other' ? { pension: num('spPension'), other: num('spOther') } : null;
    var spTax = spouse === 'other' ? num('spTax') : 0;
    var ownsHome = f.ownsHome.checked;
    return {
      birth: f.birth.value, retire: f.retire.value, firstDue: f.firstDue.value,
      voluntaryEligible: f.volEligible.checked,
      voluntary: { avgWage: num('avgWage'), extra: self },
      regional: { members: sp ? [self, sp] : [self], taxBase: num('taxBase') + spTax, ownsHome: ownsHome,
        deposit: num('deposit'), monthlyRent: num('monthlyRent') },
      dependent: { self: self, spouse: sp, taxBase: num('taxBase'), businessRegistered: f.bizReg.checked,
        hasSupporter: spouse === 'employee' || f.child.checked },
      contributedMonths: Math.floor(parseFloat(f.months.value) || 0),
      pensionHasIncome: f.npIncome.checked, pensionBase: num('npBase'),
      pensionMode: f.npMode.value, pensionBlocked: f.npBlocked.checked
    };
  }

  function validate(input) {
    if (input.quick) {
      if (!(input.voluntary.avgWage > 0)) return '① 퇴직 전 월급을 입력해 주세요.';
      if (form.elements.qHouse.value === '') return '② 집 시세를 입력해 주세요. 집이 없으면 0.';
      return '';
    }
    var b = C.parseDate(input.birth), r = C.parseDate(input.retire);
    if (!b) return '생년월일을 입력해 주세요.';
    if (!r) return '퇴직(예정)일을 입력해 주세요.';
    if (b.getUTCFullYear() < 1940 || b >= r) return '생년월일과 퇴직일을 다시 확인해 주세요.';
    if (r.getUTCFullYear() < 2025 || r.getUTCFullYear() > 2040) return '퇴직일은 2025년에서 2040년 사이로 입력해 주세요.';
    return '';
  }

  function reason(res, input) {
    var best = res.best, out = [];
    var v = C.voluntaryPremium(input.voluntary), g = C.regionalPremium(input.regional);
    if (best.key === 'dependent') {
      out.push('소득·재산 참고 기준을 충족해 건강보험료가 <strong>0원</strong>입니다. 자격은 공단 심사로 확정되며, 소득이나 재산이 늘면(연금 수령 시작 등) 상실될 수 있습니다.');
      if (input.voluntaryEligible) out.push('심사에서 거절될 때를 대비해 임의계속가입 신청 기한도 챙겨 두세요.');
    } else if (best.key === 'voluntary') {
      var diff = g.total - v.total;
      out.push('처음 36개월은 임의계속가입이 지역가입자보다 매달 <strong>' + won(diff) + '</strong> 적습니다. 37개월째부터는 지역보험료로 바뀝니다.');
    } else {
      if (!input.voluntaryEligible) out.push('임의계속가입 요건(직장가입 1년 이상)을 충족하지 않아 지역가입자로 계산했습니다.');
      else out.push('지역보험료가 임의계속가입보다 매달 <strong>' + won(Math.max(0, v.total - g.total)) + '</strong> 적습니다. 임의계속가입을 신청하지 않아도 됩니다.');
    }
    if (!res.dependent.eligible) out.push('피부양자는 어렵습니다: ' + esc(res.dependent.reasons[0]));
    if (input.quick) return out;
    if (res.pensionMode === 'need') out.push('국민연금은 10년에 모자란 <strong>' + res.pension.rows.length + '개월</strong>만 더 내면 평생 받는 노령연금 자격이 생겨 합산에 넣었습니다.');
    else if (res.pensionMode === 'full') out.push('국민연금은 선택하신 대로 65세까지 내는 것으로 합산했습니다.');
    else if (input.pensionBlocked || res.window.months === 0) out.push('국민연금 임의계속가입 대상이 아니어서 합산에 넣지 않았습니다.');
    else if (res.shortMonths > 0) out.push('<strong>국민연금 가입기간이 ' + res.shortMonths + '개월 모자랍니다.</strong> 아래 국민연금 항목을 꼭 확인하세요. 합산에는 넣지 않았습니다.');
    else out.push('국민연금은 이미 10년을 채워 가장 적게 내는 조합에서는 뺐습니다. 연금액을 늘리려면 "65세까지 계속 넣기"를 선택해 비교하세요.');
    return out;
  }

  function comboName(res) {
    var name = { dependent: '피부양자 등록', voluntary: '건강보험 임의계속가입', regional: '건강보험 지역가입자' }[res.best.key];
    var np = { none: '국민연금 추가 납부 없음', need: '국민연금 10년 채우기', full: '국민연금 65세까지' }[res.pensionMode];
    return name + ' + ' + np;
  }

  /* 맨 위 결론 한 줄 */
  function renderVerdict(res, input, err) {
    var box = $('verdict');
    box.hidden = false;
    box.className = 'verdict' + (err ? ' invalid' : '');
    if (err) { box.innerHTML = '<p>' + esc(err) + '</p>'; return; }
    var b = res.best;
    var name = { dependent: '피부양자', voluntary: '임의계속', regional: '지역가입자' }[b.key];
    var note = { dependent: '참고 판정입니다. 공단 심사로 확정됩니다.', voluntary: '37개월째부터는 지역보험료로 바뀝니다.',
      regional: '건강보험 + 장기요양, 퇴직 첫 달 기준.' }[b.key];
    if (b.first.pension) note += ' 국민연금 ' + won(b.first.pension) + '은 따로 냅니다.';
    var tag = input.quick ? (touched.quick ? '대략 계산' : '예시 값 · 아래 4칸을 바꾸세요')
      : (touched.full ? '입력한 값 기준' : '예시 값');
    box.innerHTML = '<p class="v-tag">' + tag + '</p>' +
      '<p class="v-line" data-testid="verdict"><span>가장 적게 내는 방법: </span><strong>' + name + ' · <span class="nw">' +
      Q.monthlyText(b.first.health + b.first.ltc) + '</span></strong></p><p class="v-note">' + note + '</p>';
  }

  function renderSummary(res, input) {
    var b = res.best;
    $('summary').innerHTML =
      '<h2>가장 적게 드는 조합</h2>' +
      '<p class="combo" data-testid="best">' + comboName(res) + '</p>' +
      '<div class="big"><span>퇴직 후 첫 달</span><strong data-testid="first-month">' + won(b.first.total) + '</strong></div>' +
      '<dl class="totals"><div><dt>1년 합계</dt><dd>' + man(b.y1.total) + '</dd></div>' +
      '<div><dt>3년 합계</dt><dd>' + man(b.y3.total) + '</dd></div>' +
      '<div><dt>5년 합계</dt><dd data-testid="best-y5">' + man(b.y5.total) + '</dd></div></dl>' +
      '<ul class="reasons">' + reason(res, input).map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>';
  }

  function renderHealth(res, input) {
    var calc = function (year) {
      return { v: C.voluntaryPremium(Object.assign({ year: year }, input.voluntary)),
        g: C.regionalPremium(Object.assign({ year: year }, input.regional)) };
    };
    var now = calc(2027), old = calc(2026), dep = res.dependent;
    var diff = function (a, b) { var d = a - b; return (d > 0 ? '+' : '') + won(d); };
    var vol = input.voluntaryEligible
      ? '<strong class="num" data-testid="vol-total">' + won(now.v.total) + '</strong><p>건강 ' + won(now.v.health) + ' · 장기요양 ' + won(now.v.ltc) + '</p>' +
        '<p>세전 월급(보수월액) × 7.19% × 50% 경감. 최대 36개월.' + (now.v.extraPremium ? ' 보수 외 소득 보험료 ' + won(now.v.extraPremium) + ' 포함.' : '') + '</p>' +
        '<p class="caution">주의: 장기요양보험료는 경감 <strong>후</strong> 금액 기준으로 계산했습니다. 경감 전 금액 기준이라면 월 <span data-testid="vol-alt">' + won(now.v.totalBeforeReductionBasis) + '</span>이 됩니다. 신청 전에 공단에서 확인하세요.</p>'
      : '<strong class="num">대상 아님</strong><p>직장가입 1년 이상 요건을 충족해야 합니다.</p>';
    $('health').innerHTML =
      '<h2>건강보험 세 가지 방법 비교</h2><p class="sub">2027년 기준 월 보험료(장기요양 포함)</p>' +
      '<div class="cols">' +
      '<article data-testid="dep"><h3>피부양자</h3><strong class="num">' + (dep.eligible ? '0원' : '어려움') + '</strong>' +
      (dep.eligible ? '<p>참고 기준 충족. 최종 판정은 공단이 합니다.</p>' : '<ul>' + dep.reasons.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>') +
      '<p>판정에 쓴 본인 연 소득 ' + man(dep.income) + '. 기준: 소득 2,000만 원 이하, 과세표준 5.4억 원 이하(9억 원 이하는 소득 1,000만 원 이하).</p></article>' +
      '<article><h3>임의계속가입</h3>' + vol + '</article>' +
      '<article><h3>지역가입자</h3><strong class="num" data-testid="reg-total">' + won(now.g.total) + '</strong><p>건강 ' + won(now.g.health) + ' · 장기요양 ' + won(now.g.ltc) + '</p>' +
      '<p>소득분 ' + won(now.g.incomePart) + ' + 재산분 ' + won(now.g.propertyPart) + '</p>' +
      '<p>재산: 1억 원 공제 후 ' + Math.round(now.g.netPropertyManwon).toLocaleString('ko-KR') + '만 원 → ' + now.g.grade + '등급 ' + now.g.points.toLocaleString('ko-KR') + '점 × 211.5원. 자동차는 2024년부터 부과하지 않습니다.</p></article>' +
      '</div>' +
      '<h3>2026년과 비교하면</h3><div class="scroll"><table class="cmp"><thead><tr><th>구분</th><th>2026년</th><th>2027년</th><th>월 증감</th></tr></thead><tbody>' +
      (input.voluntaryEligible ? '<tr><th>임의계속</th><td>' + won(old.v.total) + '</td><td>' + won(now.v.total) + '</td><td>' + diff(now.v.total, old.v.total) + '</td></tr>' : '') +
      '<tr><th>지역</th><td>' + won(old.g.total) + '</td><td>' + won(now.g.total) + '</td><td data-testid="reg-diff">' + diff(now.g.total, old.g.total) + '</td></tr>' +
      '</tbody></table></div><p class="sub">건강보험료율은 같고 장기요양만 0.9448% → 0.9994%(건강보험료의 13.14% → 13.90%)로 올랐습니다.</p>' +
      '<p class="sub">지역보험료는 지난해 소득 자료로 고지됩니다. 첫해에 직장 급여가 반영되어 나오면 퇴직증명서를 내고 소득 조정을 신청하세요.</p>';
  }

  function renderPension(res, input) {
    var head = '<h2>국민연금 60세 이후 임의계속가입</h2>';
    var w = res.window;
    if (input.pensionBlocked) { $('pension').innerHTML = head + '<p class="warn">노령연금을 받고 있거나 60세 도달로 반환일시금을 받은 경우에는 임의계속가입을 할 수 없습니다.</p>'; return; }
    if (w.months === 0) { $('pension').innerHTML = head + '<p class="warn">65세가 지났거나 퇴직 시점에 65세가 되어 임의계속가입 대상 기간이 없습니다.</p>'; return; }
    var s = C.pensionSchedule({ birth: input.birth, retire: input.retire, base: input.pensionBase, hasIncome: input.pensionHasIncome });
    var years = [];
    s.rows.forEach(function (r) {
      var y = years[years.length - 1];
      if (!y || y.year !== r.year) years.push(y = { year: r.year, rate: r.rate, premium: r.premium, n: 0, sum: 0 });
      y.n++; y.sum += r.premium;
    });
    var short = res.shortMonths, purpose;
    if (short > 0 && short <= w.months) {
      var need = C.pensionSchedule({ birth: input.birth, retire: input.retire, base: input.pensionBase, hasIncome: input.pensionHasIncome, months: short });
      purpose = '<h3>목적: 노령연금 받을 자격 만들기</h3><p>10년(120개월)까지 <strong>' + short + '개월</strong> 남았습니다. 채우는 데 드는 보험료는 모두 <strong>' + won(need.total) + '</strong>입니다.</p>';
    } else if (short > 0) {
      purpose = '<h3>목적: 노령연금 받을 자격 만들기</h3><p class="warn">65세까지 ' + w.months + '개월을 모두 내도 10년에 ' + (short - w.months) + '개월이 모자랍니다. 추후납부(추납)나 반환일시금이 가능한지 국민연금공단(1355)에 먼저 문의하세요.</p>';
    } else {
      purpose = '<h3>목적: 받는 연금액 늘리기</h3><p>이미 10년을 채웠습니다. 더 내면 가입기간이 늘어 연금액이 올라갑니다. 늘어나는 연금액과 낼 보험료는 공단 예상연금 조회로 비교한 뒤 결정하세요.</p>';
    }
    $('pension').innerHTML = head +
      '<p class="warn"><strong>보험료 전액을 본인이 냅니다.</strong> 직장에 다닐 때처럼 회사가 절반을 내주지 않습니다.</p>' +
      '<div class="big"><span>' + s.rows.length + '개월 총 보험료</span><strong data-testid="np-total">' + won(s.total) + '</strong></div>' +
      '<p>9.5%가 계속됐다면 ' + won(s.flatTotal) + '. 인상분 때문에 <strong data-testid="np-extra">' + won(s.extra) + '</strong>을 더 냅니다.</p>' +
      '<p class="sub">적용 기준소득월액 ' + won(s.base) + ' · 납부 기간 ' + C.ym(w.start).year + '년 ' + C.ym(w.start).month + '월부터</p>' +
      '<div class="scroll"><table><thead><tr><th>연도</th><th>보험료율</th><th>월 보험료</th><th>개월</th><th>연 합계</th></tr></thead><tbody>' +
      years.map(function (y) { return '<tr><th>' + y.year + '</th><td>' + pct(y.rate) + '</td><td>' + won(y.premium) + '</td><td>' + y.n + '</td><td>' + won(y.sum) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' + purpose;
  }

  function renderFlow(res) {
    var plans = res.plans;
    var row = function (label, pick) {
      return '<tr><th>' + label + '</th>' + plans.map(function (p) {
        return '<td' + (p === res.best ? ' class="best"' : '') + '>' + pick(p) + '</td>'; }).join('') + '</tr>';
    };
    var short = { dependent: '피부양자', voluntary: '임의계속→지역', regional: '지역' };
    var block = function (title, get) {
      return '<tr class="group"><th colspan="' + (plans.length + 1) + '">' + title + '</th></tr>' +
        row('건보+요양', function (p) { return won(get(p).health); }) +
        row('국민연금', function (p) { return won(get(p).pension); }) +
        row('<b>합계</b>', function (p) { return '<b>' + won(get(p).total) + '</b>'; });
    };
    var firstOf = function (p) { return { health: p.first.health + p.first.ltc, pension: p.first.pension, total: p.first.total }; };
    $('flow').innerHTML = '<h2>통합 현금흐름 합산표</h2><p class="sub">퇴직 다음 달부터 계산합니다. 색이 있는 칸이 가장 적게 드는 방법입니다. 60세 전의 국민연금은 넣지 않았습니다(소득이 없으면 납부예외 신청).</p>' +
      '<div class="scroll"><table class="flow"><thead><tr><th>기간</th>' + plans.map(function (p) { return '<th>' + short[p.key] + '</th>'; }).join('') + '</tr></thead><tbody>' +
      block('첫 달', firstOf) + block('1년', function (p) { return p.y1; }) + block('3년', function (p) { return p.y3; }) + block('5년', function (p) { return p.y5; }) +
      '</tbody></table></div>' +
      '<details class="monthly"><summary>가장 적게 드는 조합의 월별 내역 60개월 보기</summary><div class="scroll"><table><thead><tr><th>년.월</th><th>건보+요양</th><th>국민연금</th><th>합계</th></tr></thead><tbody>' +
      res.best.rows.map(function (r) {
        return '<tr><th>' + r.year + '.' + String(r.month).padStart(2, '0') + '</th><td>' + won(r.health + r.ltc) + '</td><td>' + won(r.pension) + '</td><td>' + won(r.total) + '</td></tr>';
      }).join('') + '</tbody></table></div></details>';
  }

  function renderDeadlines(input) {
    var list = C.deadlines(input, todayStr()).filter(function (d) {
      return (d.key !== 'voluntary' || input.voluntaryEligible) && (d.key !== 'pension' || !input.pensionBlocked) &&
        (d.key !== 'dependent' || input.dependent.hasSupporter);
    });
    $('deadline').innerHTML = '<h2>신청 기한 체크리스트</h2><ul class="todo">' + list.map(function (d) {
      var label = d.dday > 0 ? 'D-' + d.dday : d.dday === 0 ? 'D-day' : '기한 지남';
      return '<li data-testid="d-' + d.key + '"><label><input type="checkbox"><span><b>' + d.title + '</b><br>' + d.date + ' 까지<br><small>' + esc(d.note) + '</small></span></label>' +
        '<strong class="' + (d.dday < 0 ? 'over' : d.dday <= 30 ? 'soon' : '') + '">' + label + '</strong></li>';
    }).join('') + '</ul>';
  }

  /* 광고·제휴: 플래그가 켜져 있고 실제 값이 있을 때만 만듭니다. */
  function renderMonetization() {
    var ads = cfg.ads, aff = cfg.affiliate;
    if (ads.enabled && /^ca-pub-\d{16}$/.test(ads.adsenseClient)) {
      var used = false;
      ['middle', 'bottom'].forEach(function (k) {
        if (!/^\d+$/.test(ads.slots[k])) return;
        var box = document.createElement('aside');
        box.className = 'ad';
        box.innerHTML = '<small>광고</small><ins class="adsbygoogle" style="display:block" data-ad-client="' + ads.adsenseClient + '" data-ad-slot="' + ads.slots[k] + '" data-ad-format="auto"></ins>';
        $('slot-' + k).appendChild(box);
        (window.adsbygoogle = window.adsbygoogle || []).push({});
        used = true;
      });
      if (used) {
        var s = document.createElement('script');
        s.async = true; s.crossOrigin = 'anonymous';
        s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + ads.adsenseClient;
        document.head.appendChild(s);
      }
    }
    var links = aff.enabled ? aff.links.filter(function (l) { return l.title && /^https:\/\//.test(l.url); }) : [];
    if (links.length) {
      var box = document.createElement('aside');
      box.className = 'affiliate';
      box.innerHTML = '<p>' + esc(aff.disclosure) + '</p><ul>' + links.map(function (l) {
        return '<li><a target="_blank" rel="sponsored noopener noreferrer" href="' + esc(l.url) + '">' + esc(l.title) + '</a> ' + esc(l.note || '') + '</li>';
      }).join('') + '</ul>';
      $('slot-bottom').appendChild(box);
    }
  }

  var ids = ['summary', 'health', 'pension', 'flow', 'deadline'];
  /* 30초 모드에서는 가정값에 크게 좌우되는 항목(국민연금·현금흐름·마감일)을 보여 주지 않습니다. */
  function applyMode(quick, err) {
    ['quick', 'full'].forEach(function (m) {
      var on = (m === 'quick') === quick, tab = $('tab-' + m);
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      $('panel-' + m).hidden = !on;
    });
    ids.forEach(function (i) { $(i).hidden = !!err; });
    if (quick) {
      $('pension').hidden = $('flow').hidden = $('deadline').hidden = true;
      $('health').hidden = !!err || !!cfg.features.charts; // 비교 막대가 꺼져 있으면 비교 칸을 대신 보여 줍니다
    }
    form.classList.toggle('is-quick', quick); // 30초 모드에서는 저장 안내를 입력칸 아래로 내립니다
    $('quick-more').hidden = !quick;
    $('example-note').hidden = quick || !!touched.full;
    $('q-tax').textContent = '간이 환산값: 과세표준 ' + Q.taxBaseManwon(quickValues().house).toLocaleString('ko-KR') + '만 원';
  }
  /* 선택 기능(features.js)의 오류가 계산 화면을 막지 않게 합니다. */
  function hook(name, a, b) {
    try { window.SIM_FEATURES[name](a, b); } catch (e) { if (window.console) console.warn(e); }
  }
  function update() {
    var f = form.elements;
    form.querySelector('[data-show="rent"]').hidden = f.ownsHome.checked;
    form.querySelector('[data-show="spouse"]').hidden = f.spouse.value !== 'other';
    $('base-hint').textContent = f.npIncome.checked
      ? '41만 원 ~ 659만 원 범위로 적용합니다(2026.7~2027.6).'
      : '소득이 없으면 최소 101.3만 원(2027년 3월까지의 중위수) 이상으로 적용합니다. 상한 659만 원.';
    var quick = mode() === 'quick';
    var input = quick ? Q.buildInput(quickValues()) : read(), err = validate(input);
    $('error').hidden = !err;
    $('error').textContent = err;
    applyMode(quick, err);
    if (err) { renderVerdict(null, input, err); hook('onResult', null); return; }
    var res = C.cashflow(input);
    var open = document.querySelector('.monthly') && document.querySelector('.monthly').open;
    renderVerdict(res, input);
    renderSummary(res, input); renderHealth(res, input); renderPension(res, input); renderFlow(res); renderDeadlines(input);
    if (open) document.querySelector('.monthly').open = true;
    hook('onResult', res, input);
  }

  form.addEventListener('submit', function (e) { e.preventDefault(); });
  form.addEventListener('input', function () { touched[mode()] = true; update(); hook('save'); });
  form.addEventListener('change', function (e) { update(); if (e.isTrusted) hook('save'); });
  function setMode(m) {
    form.elements.mode.value = m;
    update();
    if (touched.quick || touched.full) hook('save');
  }
  Array.prototype.forEach.call(document.querySelectorAll('[role=tab]'), function (tab) {
    tab.addEventListener('click', function () { setMode(tab.getAttribute('data-mode')); });
    tab.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      var other = tab.id === 'tab-quick' ? 'full' : 'quick';
      e.preventDefault(); setMode(other); $('tab-' + other).focus();
    });
  });
  $('to-full').addEventListener('click', function () { setMode('full'); $('tab-full').focus(); window.scrollTo(0, 0); });
  hook('restore');
  update();
  renderMonetization();
})();
