const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../js/analytics.js');
const T = require('../js/retention.js');
const G = require('../js/charts.js');
const C = require('../js/calc.js');
const config = require('../js/config.js');
const tool = require('../tools/enable-analytics.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), size: () => m.size };
}
const DAY = 86400000, T0 = Date.UTC(2026, 11, 23);

test('설정 기본값: UX·차트 기능 6종만 켜짐, 분석은 꺼짐', () => {
  assert.deepEqual(config.analytics, { enabled: false, provider: '', cloudflareToken: '', ga4MeasurementId: '' });
  assert.deepEqual(config.features, { charts: true, autosave: true, compare: true, ics: true, copySummary: true, readMode: true });
});

test('UTM 파싱: 소스 필수, 소문자화, 위험한 글자 제거', () => {
  assert.deepEqual(A.parseUtm('?utm_source=YouTube&utm_medium=shorts&utm_campaign=퇴직_1'),
    { source: 'youtube', medium: 'shorts', campaign: '퇴직_1' });
  assert.equal(A.parseUtm('?utm_medium=x'), null);
  assert.equal(A.parseUtm(''), null);
  assert.equal(A.parseUtm('?utm_source=' + encodeURIComponent('<a@b>')).source, 'ab');
});

test('귀속: 첫 유입 고정, UTM 없는 재방문도 셈, 마지막 유입 유지', () => {
  let s = A.updateAttribution(null, A.parseUtm('?utm_source=youtube'), T0);
  assert.deepEqual([s.visit_count, s.first_touch.source, s.last_touch.source], [1, 'youtube', 'youtube']);
  s = A.updateAttribution(s, null, T0 + 60000); // 30분 안 새로고침은 같은 방문
  assert.equal(s.visit_count, 1);
  s = A.updateAttribution(s, null, T0 + DAY);
  assert.deepEqual([s.visit_count, s.first_touch.source, s.last_touch.source], [2, 'youtube', 'youtube']);
  s = A.updateAttribution(s, A.parseUtm('?utm_source=threads'), T0 + 2 * DAY);
  assert.deepEqual([s.visit_count, s.first_touch.source, s.last_touch.source], [3, 'youtube', 'threads']);
  assert.equal(s.first_seen, new Date(T0).toISOString());
  assert.equal(s.last_seen, new Date(T0 + 2 * DAY).toISOString());
  assert.equal(A.updateAttribution(null, null, T0).first_touch.source, '(direct)');
});

test('분석: 꺼져 있으면 저장·전송·이벤트 모두 없음', () => {
  const store = memory(), seen = [];
  const a = A.create({ config: config.analytics, storage: store, search: '?utm_source=youtube' });
  a.on((e) => seen.push(e));
  a.track('calculate_complete');
  assert.equal(a.active, false);
  assert.equal(store.size(), 0);
  assert.equal(a.attribution(), null);
});

test('분석: 값 하나로 켜지고, GA4에만 이벤트를 보내며 실패해도 예외 없음', () => {
  const added = [];
  const doc = { createElement: () => ({ setAttribute(k, v) { this[k] = v; } }), head: { appendChild: (s) => added.push(s) } };
  const win = {};
  const a = A.create({ config: { enabled: false, ga4MeasurementId: 'G-TEST1234' }, storage: memory(), win, doc, search: '?utm_source=community' });
  assert.deepEqual(a.providers, ['ga4']);
  assert.match(added[0].src, /googletagmanager\.com\/gtag\/js\?id=G-TEST1234$/);
  a.on(() => { throw new Error('구독자 오류'); });
  a.track('copy_summary');
  const last = Array.from(win.dataLayer[win.dataLayer.length - 1]);
  assert.deepEqual([last[0], last[1], last[2].last_source, last[2].visit_count], ['event', 'copy_summary', 'community', 1]);
  const broken = A.create({ config: { enabled: true, cloudflareToken: 'a'.repeat(32) },
    storage: { getItem() { throw new Error(); }, setItem() { throw new Error(); } },
    win: {}, doc: { createElement() { throw new Error(); } } });
  assert.doesNotThrow(() => broken.track('ics_download'));
  assert.deepEqual(A.providers({ cloudflareToken: 'x', ga4MeasurementId: 'UA-1' }), []);
});

test('분석 켜기 도구: 설정과 CSP를 함께 바꾸고 off로 원복', () => {
  const cfg = read('js/config.js'), html = read('index.html');
  assert.ok(html.includes(tool.BASE), '기본 CSP가 그대로여야 함');
  const on = tool.apply(cfg, html, 'ga4', 'G-TEST1234');
  assert.match(on.config, /ga4MeasurementId: 'G-TEST1234'/);
  assert.match(on.html, /script-src 'self' https:\/\/www\.googletagmanager\.com;/);
  assert.match(on.html, /connect-src https:\/\/\*\.google-analytics\.com/);
  const off = tool.apply(on.config, on.html, 'off');
  assert.equal(off.config, cfg);
  assert.equal(off.html, html);
  assert.throws(() => tool.apply(cfg, html, 'ga4', "G-1'; alert(1)"));
});

test('입력값 저장/복원: 아는 이름·같은 형식만, 손상값 무시, 지우기', () => {
  const store = memory();
  const defaults = { avgWage: '450', ownsHome: true, spouse: 'none' };
  assert.equal(T.loadInputs(store, defaults), null);
  assert.ok(T.saveInputs(store, { avgWage: '300', ownsHome: false, spouse: 7, evil: 'x' }, T0));
  assert.deepEqual(T.loadInputs(store, defaults), { savedAt: T0, values: { avgWage: '300', ownsHome: false } });
  store.setItem(T.INPUT_KEY, '{broken');
  assert.equal(T.loadInputs(store, defaults), null);
  T.saveInputs(store, { avgWage: '1' }, T0);
  T.saveSnapshot(store, { combo: 'a', first: 1 });
  T.clearAll(store);
  assert.equal(store.size(), 0);
  assert.equal(T.saveInputs({ setItem() { throw new Error('quota'); } }, {}, T0), false);
});

test('이전 계산 비교: 차이, 조합 변경, 동일', () => {
  const prev = { savedAt: T0, combo: '지역', first: 164110, y1: 1969320, y5: 9846600, vol: 184250, reg: 164110 };
  const cur = Object.assign({}, prev, { combo: '임의계속', first: 102370, vol: null });
  const c = T.compare(prev, cur);
  assert.equal(c.comboChanged, true);
  assert.equal(c.same, false);
  assert.equal(c.rows.find((r) => r.key === 'first').diff, -61740);
  assert.ok(!c.rows.some((r) => r.key === 'vol'));
  assert.equal(T.compare(prev, Object.assign({}, prev)).same, true);
  assert.equal(T.compare(null, cur), null);
});

test('.ics: VCALENDAR 구조, CRLF, 75바이트 접기, 이스케이프, 종일 일정', () => {
  const input = { retire: '2027-03-31', birth: '1967-03-15', firstDue: '' };
  const list = C.deadlines(input, '2026-12-23');
  list[0].note = '쉼표, 세미콜론; 역슬래시\\ 줄\n바꿈';
  const ics = T.buildIcs(list, new Date(T0));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics));
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, line);
  const lines = ics.replace(/\r\n /g, '').trim().split('\r\n');
  const stack = [];
  for (const l of lines) {
    assert.match(l, /^[A-Z-]+[;:]/);
    if (l.startsWith('BEGIN:')) stack.push(l.slice(6));
    if (l.startsWith('END:')) assert.equal(stack.pop(), l.slice(4));
  }
  assert.equal(stack.length, 0);
  assert.equal(lines.filter((l) => l === 'BEGIN:VEVENT').length, 3);
  assert.ok(lines.includes('DTSTART;VALUE=DATE:20270710'));
  assert.ok(lines.includes('DTEND;VALUE=DATE:20270711'));
  assert.ok(lines.includes('DTSTAMP:20261223T000000Z'));
  assert.ok(lines.some((l) => l.includes('쉼표\\, 세미콜론\\; 역슬래시\\\\ 줄\\n바꿈')));
});

test('요약 문장: 핵심 금액과 안내 포함', () => {
  const s = T.summaryText({ combo: '지역 가입', first: 164110, y1: 1, y3: 2, y5: 3, vol: null, reg: 164110, dependent: false,
    deadlines: [{ title: '피부양자 신고', date: '2027-06-29' }], url: 'https://example.test/' });
  assert.match(s, /첫 달: 164,110원/);
  assert.match(s, /임의계속가입: 대상 아님/);
  assert.match(s, /2027-06-29 까지/);
  assert.match(s, /정부·공단 자료가 아닙니다/);
});

test('가족·지인에게 보내기 문구: 제목·요약·주소를 나눠 담고, 공유 본문에는 주소를 중복해서 넣지 않음', () => {
  const o = { combo: '지역가입자 + 국민연금 추가 납부 없음', first: 164110, y1: 1969320, y3: 5907960, y5: 9846600,
    vol: 184250, reg: 164110, dependent: false, deadlines: [], url: 'https://choinkue.github.io/retire-sim-2027/' };
  const d = T.shareData(o);
  assert.equal(d.title, '2027 퇴직 후 건강보험·국민연금 계산 결과');
  assert.equal(d.url, 'https://choinkue.github.io/retire-sim-2027/');
  assert.match(d.text, /가장 적게 드는 조합: 지역가입자/);
  assert.match(d.text, /첫 달: 164,110원/);
  assert.ok(!d.text.includes(d.url), '공유 본문에 주소가 또 들어가면 안 됨');
  const m = T.shareMessage(o);
  assert.equal(m, d.text + '\n\n' + d.url);
  assert.equal(T.shareData(Object.assign({}, o, { url: '' })).url, '');
  assert.ok(!T.shareMessage(Object.assign({}, o, { url: '' })).includes('https://'));
});

test('공유·상호 이동 스타일: 알약형(999px·50%) 없이 기존 모서리 값만 사용', () => {
  const css = read('assets/styles.css');
  assert.doesNotMatch(css, /border-radius:\s*(?:999\d*px|50%)/);
  assert.match(css, /\.btn\{[^}]*border-radius:6px/);
  assert.match(css, /\.cross-card\{[^}]*border-radius:8px/);
});

test('손익분기: 지급 개시 연령, 누적액은 기존 계산과 일치', () => {
  assert.deepEqual([1956, 1960, 1964, 1967, 1969].map(G.startAge), [61, 62, 63, 64, 65]);
  const s = C.pensionSchedule({ birth: '1967-03-15', retire: '2027-03-31', base: 1013000, hasIncome: false });
  const be = G.breakeven('1967-03-15', s.rows, 300000);
  assert.equal(be.total, s.total);
  // 64세 개시지만 65세까지 내므로 마지막 납부 다음 달부터 받습니다
  assert.equal(be.startIndex, s.rows[s.rows.length - 1].index + 1);
  assert.equal(be.monthsToRecover, Math.ceil(s.total / 300000));
  assert.equal(be.even.received, be.monthsToRecover * 300000);
  assert.equal(G.breakeven('1967-03-15', s.rows, 0).even, null);
  assert.equal(G.breakeven('1967-03-15', s.rows, 1000).even, null);
  const short = G.breakeven('1967-03-15', s.rows.slice(0, 20), 300000);
  assert.equal(short.startIndex, 1967 * 12 + 2 + 64 * 12 + 1);
});
