const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Q = require('../js/quick.js');
const C = require('../js/calc.js');
const T = require('../js/retention.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const base = { wage: 450, house: 50000, spouse: 'none', pension: 0 };
const run = (patch) => C.cashflow(Q.buildInput(Object.assign({}, base, patch)));

test('간이 환산: 시세 × 69% × 60%', () => {
  assert.equal(Q.taxBaseManwon(50000), 20700);
  assert.equal(Q.taxBaseManwon(0), 0);
  assert.equal(Q.taxBaseManwon(-1), 0);
});

test('4칸 → cashflow 입력: 원 단위·가정값', () => {
  const i = Q.buildInput(Object.assign({}, base, { pension: 100 }));
  assert.deepEqual([i.birth, i.retire, i.contributedMonths, i.quick], ['1967-03-15', '2027-03-31', 300, true]);
  assert.equal(i.voluntary.avgWage, 4500000);
  assert.equal(i.regional.taxBase, 207000000);
  assert.equal(i.dependent.self.pension, 12000000);
  assert.equal(i.voluntary.extra.pension, 12000000);
});

test('기본 예시: 지역가입자가 가장 적고 국민연금은 더하지 않음', () => {
  const r = run();
  assert.equal(r.best.key, 'regional');
  assert.equal(r.pensionMode, 'none');
  assert.equal(r.best.first.total, C.regionalPremium(Q.buildInput(base).regional).total);
});

test('배우자 직장가입자면 피부양자 0원, 직장가입자 아니면 피부양자 불가', () => {
  assert.equal(run({ spouse: 'employee' }).best.key, 'dependent');
  assert.equal(run({ spouse: 'employee' }).best.first.total, 0);
  assert.equal(run({ spouse: 'other' }).dependent.eligible, false);
});

test('연금 월 200만 원(연 2,400만)·고가 주택은 피부양자에서 제외', () => {
  assert.equal(run({ spouse: 'employee', pension: 150 }).dependent.eligible, true);
  assert.equal(run({ spouse: 'employee', pension: 200 }).dependent.eligible, false);
  assert.equal(run({ spouse: 'employee', house: 250000 }).dependent.eligible, false);
});

test('결론 금액 표기', () => {
  assert.equal(Q.monthlyText(0), '월 0원');
  assert.equal(Q.monthlyText(128710), '월 12.9만 원');
  assert.equal(Q.monthlyText(200000), '월 20만 원');
});

test('공유 요약: 30초 계산이면 가정 안내를 함께 담음', () => {
  const o = { combo: 'a', first: 1, y1: 1, y3: 1, y5: 1, vol: 1, reg: 1, dependent: false, deadlines: [], url: '', note: '30초 대충 계산: 가정' };
  assert.match(T.summaryText(o), /30초 대충 계산: 가정/);
});

test('저장 안내 문구: 머리말·features.js·FAQ·JSON-LD가 같은 문장', () => {
  const s = '서버로 전송되지 않습니다. 자동 저장이 켜진 경우에만 이 기기의 브라우저 안에만 저장됩니다.';
  assert.equal(read('index.html').split(s).length - 1, 3);
  assert.ok(read('js/features.js').includes(s));
});

test('첫 화면: CSP·referrer 유지, 인라인 style 없음, 탭 2개와 4칸', () => {
  const html = read('index.html');
  assert.ok(html.includes("script-src 'self'; style-src 'self'"));
  assert.ok(html.includes('<meta name="referrer" content="no-referrer">'));
  assert.doesNotMatch(html, /\sstyle=|<style/);
  assert.equal((html.match(/role="tab"/g) || []).length, 2);
  assert.deepEqual(html.match(/name="q\w+"/g), ['name="qWage"', 'name="qHouse"', 'name="qSpouse"', 'name="qPension"']);
});
