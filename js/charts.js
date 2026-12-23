/* 자체 SVG 차트(외부 라이브러리 없음). CSP(style-src 'self') 때문에 style 속성 없이
 * SVG 속성과 CSS 클래스만 씁니다. 위쪽의 계산 함수는 DOM 없이 테스트합니다. */
(function (root) {
  var END_AGE = 90;

  /* 노령연금 지급 개시 연령(국민연금법 부칙, 출생연도 기준) */
  function startAge(birthYear) {
    if (birthYear <= 1952) return 60;
    if (birthYear <= 1956) return 61;
    if (birthYear <= 1960) return 62;
    if (birthYear <= 1964) return 63;
    if (birthYear <= 1968) return 64;
    return 65;
  }

  /* birth: 'YYYY-MM-DD', rows: pensionSchedule().rows, monthly: 이용자가 입력한 월 연금액(원).
   * 물가·이자 반영 없이 단순 누적합니다. */
  function breakeven(birth, rows, monthly) {
    var by = +birth.slice(0, 4), birthIndex = by * 12 + (+birth.slice(5, 7) - 1);
    var age = startAge(by);
    var last = rows.length ? rows[rows.length - 1].index : 0;
    var start = Math.max(birthIndex + age * 12 + 1, last + 1); // 지급은 자격이 생긴 다음 달부터
    var paidBy = {};
    rows.forEach(function (r) { paidBy[r.index] = r.premium; });
    var points = [], paid = 0, received = 0, even = null;
    var from = birthIndex + 60 * 12, to = birthIndex + END_AGE * 12;
    if (rows.length) from = Math.min(from, rows[0].index);
    for (var i = from; i <= to; i++) {
      paid += paidBy[i] || 0;
      if (monthly > 0 && i >= start) received += monthly;
      var p = { index: i, age: (i - birthIndex) / 12, year: Math.floor(i / 12), month: i % 12 + 1, paid: paid, received: received };
      points.push(p);
      if (!even && paid > 0 && received >= paid) even = p;
    }
    return { startAge: age, startIndex: start, points: points, total: paid, even: even, endAge: END_AGE,
      monthsToRecover: even ? even.index - start + 1 : null };
  }

  var NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, text) {
    var el = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function html(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function table(caption, head, rows) {
    var wrap = html('div', 'scroll'), t = html('table');
    t.appendChild(html('caption', 'sr', caption));
    var tr = t.appendChild(html('thead')).appendChild(html('tr'));
    head.forEach(function (h) { tr.appendChild(html('th', '', h)); });
    var body = t.appendChild(html('tbody'));
    rows.forEach(function (r) {
      var line = body.appendChild(html('tr'));
      r.forEach(function (c, i) { line.appendChild(html(i ? 'td' : 'th', '', c)); });
    });
    wrap.appendChild(t);
    return wrap;
  }
  function details(title, child) {
    var d = html('details', 'alt');
    d.appendChild(html('summary', '', title));
    d.appendChild(child);
    return d;
  }
  function won(v) { return Math.round(v).toLocaleString('ko-KR') + '원'; }
  function man(v) { return Math.round(v / 10000).toLocaleString('ko-KR') + '만'; }

  /* items: [{label, value:원|null, note, best}] 가로 막대. 글자는 HTML이라 보기 모드를 따라 커집니다. */
  function bars(el, items) {
    el.textContent = '';
    var max = Math.max.apply(null, items.map(function (i) { return i.value || 0; }).concat(1));
    var list = html('ul', 'bars');
    list.setAttribute('aria-label', '건강보험 월 보험료 비교. ' + items.map(function (i) {
      return i.label + ' ' + (i.value === null ? i.note : won(i.value)) + (i.best ? ', 가장 유리' : '');
    }).join('. '));
    items.forEach(function (i) {
      var li = list.appendChild(html('li', i.best ? 'best' : ''));
      var head = li.appendChild(html('div', 'bar-head'));
      var name = head.appendChild(html('span', 'bar-name', i.label));
      if (i.best) name.appendChild(html('b', 'badge', '가장 유리'));
      head.appendChild(html('strong', '', i.value === null ? i.note : won(i.value)));
      var s = svg('svg', { class: 'bar', width: '100%', height: 18, 'aria-hidden': 'true', focusable: 'false' });
      s.appendChild(svg('rect', { class: 'track', x: 0, y: 0, width: '100%', height: 18, rx: 2 }));
      if (i.value > 0) s.appendChild(svg('rect', { class: 'fill', x: 0, y: 0, width: (i.value / max * 100).toFixed(2) + '%', height: 18, rx: 4 }));
      li.appendChild(s);
    });
    el.appendChild(list);
    el.appendChild(details('표로 보기', table('건강보험 월 보험료 비교', ['방법', '월 보험료'],
      items.map(function (i) { return [i.label, i.value === null ? i.note : won(i.value)]; }))));
  }

  function fontPx() { return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16; }

  /* 연도별 월 보험료 계단. years: [{year, rate, premium}] */
  function stairs(el, years) {
    el.textContent = '';
    var f = fontPx(), w = Math.max(280, el.clientWidth), h = Math.round(f * 10);
    var max = Math.max.apply(null, years.map(function (y) { return y.premium; }));
    var slot = w / years.length, top = f * 1.4, base = h - f * 1.5;
    var s = svg('svg', { class: 'chart stairs', width: w, height: h, role: 'img',
      'aria-label': '연도별 월 보험료 계단. ' + years.map(function (y) { return y.year + '년 ' + won(y.premium); }).join(', ') });
    years.forEach(function (y, i) {
      var bh = (base - top) * y.premium / max, x = i * slot + 2;
      s.appendChild(svg('rect', { class: 'step', x: x, y: base - bh, width: slot - 4, height: bh, rx: 3 }));
      s.appendChild(svg('text', { class: 'val', x: x + slot / 2 - 2, y: base - bh - 5, 'text-anchor': 'middle' },
        (y.premium / 10000).toFixed(1) + (slot > f * 4.5 ? '만' : '')));
      s.appendChild(svg('text', { x: x + slot / 2 - 2, y: h - 4, 'text-anchor': 'middle' }, slot > f * 3.2 ? y.year + '' : "'" + String(y.year).slice(2)));
    });
    el.appendChild(s);
  }

  /* 누적 납부액 vs 누적 수령액. be: breakeven() 결과 */
  function breakevenChart(el, be, hasIncome) {
    el.textContent = '';
    var f = fontPx(), w = Math.max(280, el.clientWidth), h = Math.round(Math.max(240, f * 16));
    var left = f * 3.6, right = f * 0.8, top = f * 2, bottom = f * 1.8;
    var pts = be.points, first = pts[0].index, span = pts[pts.length - 1].index - first;
    var maxV = Math.max(be.total, pts[pts.length - 1].received, 1);
    var unit = Math.pow(10, Math.floor(Math.log(maxV / 3) / Math.LN10));
    var tick = [1, 2, 2.5, 3, 4, 5, 7.5, 10].map(function (m) { return m * unit; }).filter(function (t) { return t * 3 >= maxV; })[0];
    var yMax = tick * 3;
    var X = function (p) { return left + (p.index - first) / span * (w - left - right); };
    var Y = function (v) { return h - bottom - v / yMax * (h - top - bottom); };
    var path = function (key) {
      return pts.map(function (p, i) { return (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p[key]).toFixed(1); }).join('');
    };
    var label = '나이별 누적 납부액과 누적 수령액. 총 납부액 ' + won(be.total) + '. ' + (!hasIncome ? '예상 연금액을 입력하면 손익분기점을 표시합니다.'
      : be.even ? '손익분기점은 만 ' + Math.floor(be.even.age) + '세(' + be.even.year + '년 ' + be.even.month + '월)입니다.'
      : '만 ' + be.endAge + '세까지 납부액을 회수하지 못합니다.');
    var s = svg('svg', { class: 'chart line', width: w, height: h, role: 'img', 'aria-label': label });
    for (var t = 0; t <= 3; t++) {
      s.appendChild(svg('line', { class: 'grid', x1: left, x2: w - right, y1: Y(tick * t), y2: Y(tick * t) }));
      s.appendChild(svg('text', { x: left - 6, y: Y(tick * t) + f * 0.3, 'text-anchor': 'end' }, t ? man(tick * t) : '0'));
    }
    var every = (w - left - right) / 6 > f * 3.4 ? 5 : 10;
    pts.forEach(function (p) {
      if (p.age >= 60 && Math.abs(p.age % every) < 1e-9) s.appendChild(svg('text', { x: X(p), y: h - 4,
        'text-anchor': p.age === be.endAge ? 'end' : 'middle' }, p.age + '세'));
    });
    s.appendChild(svg('path', { class: 'paid', d: path('paid') }));
    if (hasIncome) s.appendChild(svg('path', { class: 'received', d: path('received') }));
    if (be.even) {
      var ex = X(be.even), ey = Y(be.even.received);
      s.appendChild(svg('line', { class: 'even-line', x1: ex, x2: ex, y1: top, y2: h - bottom }));
      s.appendChild(svg('circle', { class: 'even-dot', cx: ex, cy: ey, r: 6 }));
      s.appendChild(svg('text', { class: 'val', x: ex, y: f, 'text-anchor': ex > w * 0.65 ? 'end' : ex < w * 0.35 ? 'start' : 'middle' },
        '손익분기 만 ' + Math.floor(be.even.age) + '세'));
    }
    var cross = svg('line', { class: 'cross', y1: top, y2: h - bottom, x1: left, x2: left, visibility: 'hidden' });
    s.appendChild(cross);
    var readout = html('p', 'readout', '그래프를 누르거나 마우스를 올리면 나이별 금액을 볼 수 있습니다.');
    var move = function (e) {
      var r = s.getBoundingClientRect();
      var i = Math.round((e.clientX - r.left - left) / (w - left - right) * (pts.length - 1));
      var p = pts[Math.max(0, Math.min(pts.length - 1, i))];
      cross.setAttribute('visibility', 'visible');
      cross.setAttribute('x1', X(p)); cross.setAttribute('x2', X(p));
      readout.textContent = '만 ' + Math.floor(p.age) + '세(' + p.year + '.' + p.month + ') · 낸 돈 ' + won(p.paid) +
        (hasIncome ? ' · 받은 돈 ' + won(p.received) : '');
    };
    s.addEventListener('pointermove', move);
    s.addEventListener('pointerdown', move);
    var legend = html('p', 'legend');
    [['paid', '누적 납부액(낸 돈)'], ['received', '누적 수령액(받는 돈)']].slice(0, hasIncome ? 2 : 1).forEach(function (k) {
      var item = legend.appendChild(html('span', 'key ' + k[0]));
      item.appendChild(html('i'));
      item.appendChild(document.createTextNode(k[1]));
    });
    el.appendChild(legend);
    el.appendChild(s);
    el.appendChild(readout);
    var yearly = pts.filter(function (p) { return p.age % 5 === 0 || p === be.even; });
    el.appendChild(details('표로 보기', table('나이별 누적 납부액과 수령액', ['나이', '누적 납부', '누적 수령'],
      yearly.map(function (p) { return ['만 ' + Math.floor(p.age) + '세' + (p === be.even ? ' (손익분기)' : ''), won(p.paid), hasIncome ? won(p.received) : '-']; }))));
  }

  var api = { startAge: startAge, breakeven: breakeven, bars: bars, stairs: stairs, breakevenChart: breakevenChart };
  root.SIM_CHARTS = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
