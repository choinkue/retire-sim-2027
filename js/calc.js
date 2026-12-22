/* 순수 계산 함수. DOM·네트워크를 쓰지 않습니다. 금액 단위는 원, 날짜는 'YYYY-MM-DD'. */
(function (root) {
  var R = typeof module !== 'undefined' ? require('./rates.js') : root.SIM_RATES;
  var H = R.health, D = R.dependent, P = R.pension;

  function floor10(v) { return Math.floor((v + 1e-6) / 10) * 10; }
  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

  /* ---------- 날짜 ---------- */
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCMonth() === +m[2] - 1 ? d : null;
  }
  function fmtDate(d) { return d.toISOString().slice(0, 10); }
  function addDays(d, n) { return new Date(d.getTime() + n * 86400000); }
  function addMonths(d, n) {
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + n;
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last)));
  }
  function daysBetween(from, to) { return Math.round((to - from) / 86400000); }
  /* 월 번호 = 연*12 + (월-1) */
  function monthIndex(d) { return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
  function ym(i) { return { year: Math.floor(i / 12), month: (i % 12) + 1 }; }

  /* ---------- 장기요양 ---------- */
  function ltcRateFor(year) { return year <= 2026 ? H.ltcRate[2026] : H.ltcRate[2027]; }
  function ltcPremium(healthPremium, year) { return floor10(healthPremium * ltcRateFor(year) / H.rate); }

  /* ---------- 소득 ---------- */
  function person(p) {
    p = p || {};
    return {
      pension: p.pension || 0, earned: p.earned || 0, business: p.business || 0,
      interestDividend: p.interestDividend || 0, other: p.other || 0
    };
  }
  function financialCounted(p) { return p.interestDividend > H.financialIncomeFloor ? p.interestDividend : 0; }
  /* 피부양자 판정용: 공적연금 포함 전액 */
  function dependentIncome(p) {
    p = person(p);
    return p.pension + p.earned + p.business + p.other + financialCounted(p);
  }
  /* 지역보험료용: 근로·연금 50% */
  function assessedIncome(p) {
    p = person(p);
    return (p.pension + p.earned) * 0.5 + p.business + p.other + financialCounted(p);
  }

  /* ---------- 재산 ---------- */
  function propertyPoints(netManwon) {
    if (netManwon <= 0) return 0;
    for (var i = 0; i < R.propertyTable.length; i++) {
      if (netManwon <= R.propertyTable[i][0]) return R.propertyTable[i][1];
    }
  }
  function propertyGrade(netManwon) {
    if (netManwon <= 0) return 0;
    for (var i = 0; i < R.propertyTable.length; i++) if (netManwon <= R.propertyTable[i][0]) return i + 1;
  }

  /* 지역가입자. members: 세대원 소득 배열, taxBase: 세대 재산세 과표(원) */
  function regionalPremium(o) {
    var year = o.year || 2027;
    var annual = (o.members || []).reduce(function (s, m) { return s + assessedIncome(m); }, 0);
    var rent = 0;
    if (!o.ownsHome) rent = ((o.deposit || 0) + (o.monthlyRent || 0) * H.rentMonthlyMultiplier) * H.rentDepositFactor;
    var netManwon = Math.max(0, ((o.taxBase || 0) + rent) / 10000 - H.propertyDeductionManwon);
    var points = propertyPoints(netManwon);
    var incomePart = Math.max(annual / 12 * H.rate, H.minMonthly);
    var propertyPart = points * H.pointValue;
    var health = clamp(floor10(incomePart + propertyPart), H.minMonthly, H.maxMonthly);
    var ltc = ltcPremium(health, year);
    return {
      annualAssessed: annual, netPropertyManwon: netManwon, grade: propertyGrade(netManwon), points: points,
      incomePart: floor10(incomePart), propertyPart: floor10(propertyPart),
      health: health, ltc: ltc, total: health + ltc
    };
  }

  /* 임의계속가입. avgWage: 최근 12개월 평균 보수월액, extra: 보수 외 소득(본인) */
  function voluntaryPremium(o) {
    var year = o.year || 2027;
    var full = floor10(Math.max((o.avgWage || 0) * H.rate, H.minMonthly));
    var reduced = floor10(Math.min(full * (1 - H.voluntaryReduction), H.maxMonthly));
    var e = person(o.extra);
    var gross = e.pension + e.earned + e.business + e.other + financialCounted(e);
    var extraPremium = 0;
    if (gross > D.incomeLimit) {
      var ratio = assessedIncome(e) / gross; // 소득 종류 비중대로 평가율 적용
      extraPremium = floor10((gross - D.incomeLimit) / 12 * ratio * H.rate);
    }
    var health = reduced + extraPremium;
    var ltc = ltcPremium(health, year);
    var ltcBeforeReduction = ltcPremium(full + extraPremium, year);
    return {
      full: full, reduced: reduced, extraPremium: extraPremium, health: health,
      ltc: ltc, total: health + ltc,
      ltcBeforeReduction: ltcBeforeReduction, totalBeforeReductionBasis: health + ltcBeforeReduction
    };
  }

  /* 피부양자 참고 판정 */
  function dependentCheck(o) {
    var reasons = [];
    var income = dependentIncome(o.self);
    var tax = o.taxBase || 0;
    if (!o.hasSupporter) reasons.push('직장가입자인 배우자·자녀 등 부양자가 없습니다.');
    var checkIncome = function (p, who) {
      var x = person(p), sum = dependentIncome(x);
      if (sum > D.incomeLimit) reasons.push(who + ' 연 소득이 2,000만 원을 넘습니다.');
      if (x.business > 0) {
        if (o.businessRegistered) reasons.push(who + ' 사업자등록이 있고 사업소득이 있습니다.');
        else if (x.business > D.unregisteredBusinessLimit) reasons.push(who + ' 사업소득이 연 500만 원을 넘습니다.');
      }
    };
    checkIncome(o.self, '본인');
    if (o.spouse) checkIncome(o.spouse, '배우자');
    if (tax > D.propertyHigh) reasons.push('재산세 과세표준이 9억 원을 넘습니다.');
    else if (tax > D.propertyLow && income > D.incomeLimitHighProperty)
      reasons.push('과세표준이 5.4억 원을 넘고 연 소득이 1,000만 원을 넘습니다.');
    return { eligible: reasons.length === 0, reasons: reasons, income: income };
  }

  /* ---------- 국민연금 ---------- */
  function pensionRate(year) {
    if (year >= 2033) return P.rateByYear[2033];
    return P.rateByYear[year] || P.rateByYear[2026];
  }
  function pensionBase(income, hasIncome) {
    return clamp(income || 0, hasIncome ? P.minBase : P.minBaseNoIncome, P.maxBase);
  }
  /* 임의계속 가능 구간: 60세 생일 다음 달(퇴직이 늦으면 퇴직 다음 달) ~ 65세 생일 전날이 속한 달 */
  function pensionWindow(birth, retire) {
    var b = parseDate(birth), r = parseDate(retire);
    var age60 = addMonths(b, 720), eve65 = addDays(addMonths(b, 780), -1);
    var start = monthIndex(age60) + 1;
    if (r) start = Math.max(start, monthIndex(r) + 1);
    var end = Math.min(monthIndex(addMonths(b, 780)), start + 59);
    return { start: start, end: end, months: Math.max(0, end - start + 1), age60: fmtDate(age60), deadline: fmtDate(eve65) };
  }
  function pensionSchedule(o) {
    var w = pensionWindow(o.birth, o.retire);
    var base = pensionBase(o.base, o.hasIncome);
    var count = o.months === undefined ? w.months : Math.min(o.months, w.months);
    var rows = [], total = 0, flat = 0;
    for (var i = 0; i < count; i++) {
      var idx = w.start + i, c = ym(idx), premium = floor10(base * pensionRate(c.year));
      rows.push({ index: idx, year: c.year, month: c.month, rate: pensionRate(c.year), premium: premium });
      total += premium;
      flat += floor10(base * P.rateByYear[2026]);
    }
    return { window: w, base: base, rows: rows, total: total, flatTotal: flat, extra: total - flat };
  }

  /* ---------- 통합 현금흐름 ---------- */
  var HEALTH_LABEL = { dependent: '피부양자 등록', voluntary: '임의계속가입 (36개월 뒤 지역)', regional: '지역가입자' };

  function cashflow(input) {
    var retire = parseDate(input.retire);
    var first = monthIndex(retire) + 1;
    var dep = dependentCheck(input.dependent);
    var options = ['regional'];
    if (input.voluntaryEligible) options.unshift('voluntary');
    if (dep.eligible) options.unshift('dependent');

    var pension = null, pensionByMonth = {};
    var w = pensionWindow(input.birth, input.retire);
    var short = Math.max(0, P.requiredMonths - input.contributedMonths);
    var canJoin = !input.pensionBlocked && w.months > 0;
    /* 반영 방식: none | need(10년 채울 만큼) | full(65세까지) */
    var mode = input.pensionMode;
    if (mode === 'auto') mode = short > 0 && short <= w.months ? 'need' : 'none';
    if (mode === 'need' && !(short > 0 && short <= w.months)) mode = 'none';
    if (!canJoin) mode = 'none';
    if (mode !== 'none') {
      pension = pensionSchedule({ birth: input.birth, retire: input.retire, base: input.pensionBase,
        hasIncome: input.pensionHasIncome, months: mode === 'need' ? Math.min(short, w.months) : w.months });
      pension.rows.forEach(function (r) { pensionByMonth[r.index] = r.premium; });
    }

    var plans = options.map(function (key) {
      var rows = [];
      for (var i = 0; i < 60; i++) {
        var idx = first + i, c = ym(idx), kind = key;
        if (key === 'voluntary' && i >= H.voluntaryMonths) kind = 'regional';
        var h = { health: 0, ltc: 0, total: 0 };
        if (kind === 'regional') h = regionalPremium(Object.assign({ year: c.year }, input.regional));
        if (kind === 'voluntary') h = voluntaryPremium(Object.assign({ year: c.year }, input.voluntary));
        var np = pensionByMonth[idx] || 0;
        rows.push({ year: c.year, month: c.month, kind: kind, health: h.health, ltc: h.ltc, pension: np, total: h.total + np });
      }
      var sum = function (n) {
        return rows.slice(0, n).reduce(function (a, r) {
          a.health += r.health + r.ltc; a.pension += r.pension; a.total += r.total; return a;
        }, { health: 0, pension: 0, total: 0 });
      };
      return { key: key, label: HEALTH_LABEL[key], rows: rows, first: rows[0], y1: sum(12), y3: sum(36), y5: sum(60) };
    });
    var rank = plans.slice().sort(function (a, b) { return a.y5.total - b.y5.total || a.y3.total - b.y3.total; });
    return { plans: plans, best: rank[0], second: rank[1] || null, dependent: dep,
      pensionMode: mode, pension: pension, shortMonths: short, window: w };
  }

  /* ---------- 신청 기한 ---------- */
  /* 납부기한을 모르면: 지역 첫 부과월의 다음 달 10일로 추정 */
  function estimateFirstDue(retire) {
    var lost = addDays(parseDate(retire), 1);
    var chargeMonth = monthIndex(lost) + (lost.getUTCDate() === 1 ? 0 : 1);
    var c = ym(chargeMonth + 1);
    return fmtDate(new Date(Date.UTC(c.year, c.month - 1, 10)));
  }
  function deadlines(input, today) {
    var t = parseDate(today), list = [];
    var due = parseDate(input.firstDue) ? input.firstDue : estimateFirstDue(input.retire);
    function push(key, title, date, note) {
      list.push({ key: key, title: title, date: date, dday: daysBetween(t, parseDate(date)), note: note });
    }
    push('dependent', '건강보험 피부양자 취득 신고', fmtDate(addDays(parseDate(input.retire), 90)),
      '자격 상실일부터 90일 안에 신고하면 상실일로 소급됩니다.');
    push('voluntary', '건강보험 임의계속가입 신청', fmtDate(addMonths(parseDate(due), 2)),
      (parseDate(input.firstDue) ? '입력한' : '추정한') + ' 최초 지역보험료 납부기한(' + due + ')에서 2개월. 지나면 신청할 수 없습니다.');
    push('pension', '국민연금 임의계속가입 신청', pensionWindow(input.birth, input.retire).deadline,
      '65세 생일 전날까지. 늦게 신청할수록 납부할 수 있는 개월 수가 줄어듭니다.');
    return list.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
  }

  var api = {
    floor10: floor10, parseDate: parseDate, fmtDate: fmtDate, addMonths: addMonths, ym: ym,
    ltcRateFor: ltcRateFor, ltcPremium: ltcPremium, propertyPoints: propertyPoints, propertyGrade: propertyGrade,
    assessedIncome: assessedIncome, dependentIncome: dependentIncome,
    regionalPremium: regionalPremium, voluntaryPremium: voluntaryPremium, dependentCheck: dependentCheck,
    pensionRate: pensionRate, pensionBase: pensionBase, pensionWindow: pensionWindow, pensionSchedule: pensionSchedule,
    cashflow: cashflow, estimateFirstDue: estimateFirstDue, deadlines: deadlines
  };
  root.SIM_CALC = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
