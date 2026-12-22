const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/calc.js');
const R = require('../js/rates.js');
const M = 10000;

test('장기요양: 2027은 13.90%, 2026은 13.14%', () => {
  assert.equal((C.ltcRateFor(2027) / R.health.rate * 100).toFixed(2), '13.90');
  assert.equal((C.ltcRateFor(2026) / R.health.rate * 100).toFixed(2), '13.14');
  assert.equal(C.ltcRateFor(2030), C.ltcRateFor(2027));
});

test('임의계속: 450만 × 7.19% × 50%', () => {
  const v = C.voluntaryPremium({ avgWage: 450 * M });
  assert.equal(v.full, 323550);
  assert.equal(v.health, 161770);
  assert.equal(v.ltc, 22480);
  assert.equal(v.total, 184250);
  assert.equal(v.ltcBeforeReduction, 44970);
});

test('임의계속: 보수 외 소득 2,000만 원 초과분만 추가', () => {
  assert.equal(C.voluntaryPremium({ avgWage: 450 * M, extra: { business: 2000 * M } }).extraPremium, 0);
  assert.equal(C.voluntaryPremium({ avgWage: 450 * M, extra: { business: 3200 * M } }).extraPremium, 71900);
  // 연금만 있으면 50% 평가
  assert.equal(C.voluntaryPremium({ avgWage: 450 * M, extra: { pension: 3200 * M } }).extraPremium, 35950);
});

test('재산 60등급 표: 경계값과 단조 증가', () => {
  assert.equal(R.propertyTable.length, 60);
  assert.equal(C.propertyPoints(0), 0);
  assert.equal(C.propertyPoints(450), 22);
  assert.equal(C.propertyPoints(451), 44);
  assert.equal(C.propertyPoints(20000), 586);
  assert.equal(C.propertyPoints(778124), 2271);
  assert.equal(C.propertyPoints(778125), 2341);
  for (let i = 1; i < 60; i++) {
    assert.ok(R.propertyTable[i][0] > R.propertyTable[i - 1][0]);
    assert.ok(R.propertyTable[i][1] > R.propertyTable[i - 1][1]);
  }
});

test('지역: 과표 3억, 소득 0', () => {
  const g = C.regionalPremium({ taxBase: 30000 * M, ownsHome: true, members: [{}] });
  assert.deepEqual([g.grade, g.points, g.health, g.ltc, g.total], [24, 586, 144090, 20020, 164110]);
});

test('지역: 1억 공제, 하한, 상한, 전월세 30%', () => {
  const low = C.regionalPremium({ taxBase: 10000 * M, ownsHome: true, members: [{}] });
  assert.deepEqual([low.points, low.health], [0, 20160]);
  const high = C.regionalPremium({ taxBase: 0, ownsHome: true, members: [{ business: 2e9 }] });
  assert.equal(high.health, 4591740);
  const rent = C.regionalPremium({ ownsHome: false, deposit: 50000 * M, monthlyRent: 100 * M, members: [{}] });
  assert.equal(rent.netPropertyManwon, (50000 + 4000) * 0.3 - 10000);
});

test('지역 소득: 연금·근로 50%, 금융소득 1,000만 이하 제외', () => {
  assert.equal(C.assessedIncome({ pension: 2400 * M, business: 100 * M }), 1300 * M);
  assert.equal(C.assessedIncome({ interestDividend: 1000 * M }), 0);
  assert.equal(C.assessedIncome({ interestDividend: 1001 * M }), 1001 * M);
});

test('피부양자: 소득·재산·사업 기준 경계', () => {
  const ok = (o) => C.dependentCheck(Object.assign({ hasSupporter: true, self: {}, taxBase: 0 }, o)).eligible;
  assert.ok(ok({ self: { pension: 2000 * M } }));
  assert.ok(!ok({ self: { pension: 2001 * M } }));
  assert.ok(!ok({ hasSupporter: false }));
  assert.ok(ok({ taxBase: 54000 * M, self: { pension: 1500 * M } }));
  assert.ok(!ok({ taxBase: 54001 * M, self: { pension: 1500 * M } }));
  assert.ok(ok({ taxBase: 90000 * M, self: { pension: 1000 * M } }));
  assert.ok(!ok({ taxBase: 90001 * M }));
  assert.ok(ok({ self: { business: 500 * M } }));
  assert.ok(!ok({ self: { business: 501 * M } }));
  assert.ok(!ok({ self: { business: 1 * M }, businessRegistered: true }));
  assert.ok(!ok({ spouse: { pension: 2001 * M } }));
});

test('국민연금 요율 계단', () => {
  const got = [2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2040].map(C.pensionRate);
  assert.deepEqual(got, [0.095, 0.10, 0.105, 0.11, 0.115, 0.12, 0.125, 0.13, 0.13]);
});

test('국민연금 기준소득월액 상하한', () => {
  assert.equal(C.pensionBase(10 * M, true), 410000);
  assert.equal(C.pensionBase(10 * M, false), 1013000);
  assert.equal(C.pensionBase(900 * M, true), 6590000);
});

test('국민연금: 1967-03-15생 5년(60개월)', () => {
  const s = C.pensionSchedule({ birth: '1967-03-15', retire: '2027-03-31', base: 1013000, hasIncome: false });
  assert.equal(s.rows.length, 60);
  assert.deepEqual([s.rows[0].year, s.rows[0].month, s.rows[0].premium], [2027, 4, 101300]);
  assert.equal(s.window.deadline, '2032-03-14');
  const expected = 9 * 101300 + 12 * (106360 + 111430 + 116490 + 121560) + 3 * 126620;
  assert.equal(s.total, expected);
  assert.equal(s.flatTotal, 60 * 96230);
  assert.equal(s.extra, expected - 60 * 96230);
});

test('국민연금: 65세 지난 경우 0개월', () => {
  assert.equal(C.pensionWindow('1960-01-01', '2027-03-31').months, 0);
});

function input(extra) {
  return Object.assign({
    birth: '1967-03-15', retire: '2027-03-31', voluntaryEligible: true,
    voluntary: { avgWage: 450 * M }, regional: { taxBase: 30000 * M, ownsHome: true, members: [{}] },
    dependent: { self: {}, taxBase: 30000 * M, hasSupporter: false },
    contributedMonths: 300, pensionBase: 1013000, pensionHasIncome: false, pensionMode: 'auto', pensionBlocked: false
  }, extra);
}

test('통합: 임의계속은 36개월 뒤 지역, 가장 싼 조합 선택', () => {
  const res = C.cashflow(input());
  const vol = res.plans.find((p) => p.key === 'voluntary');
  assert.equal(vol.rows[35].kind, 'voluntary');
  assert.equal(vol.rows[36].kind, 'regional');
  assert.equal(vol.y5.total, 36 * 184250 + 24 * 164110);
  assert.equal(res.best.key, 'regional');
  assert.equal(res.best.y5.total, 60 * 164110);
  assert.equal(res.pensionMode, 'none');
});

test('통합: 임의계속이 싸면 추천, 피부양자 가능하면 0원', () => {
  const cheap = C.cashflow(input({ voluntary: { avgWage: 250 * M } }));
  assert.equal(cheap.best.key, 'voluntary');
  const dep = C.cashflow(input({ dependent: { self: {}, taxBase: 0, hasSupporter: true } }));
  assert.equal(dep.best.key, 'dependent');
  assert.equal(dep.best.y5.total, 0);
});

test('통합: 10년 미달이면 부족분만, 채울 수 없으면 제외', () => {
  const need = C.cashflow(input({ contributedMonths: 100 }));
  assert.equal(need.pensionMode, 'need');
  assert.equal(need.pension.rows.length, 20);
  assert.equal(need.best.y5.pension, need.pension.total);
  assert.equal(C.cashflow(input({ contributedMonths: 10 })).pensionMode, 'none');
  assert.equal(C.cashflow(input({ contributedMonths: 300, pensionMode: 'need' })).pensionMode, 'none');
  assert.equal(C.cashflow(input({ pensionMode: 'full', pensionBlocked: true })).pensionMode, 'none');
});

test('기한: 임의계속은 납부기한+2개월(월말 보정), 연금은 65세 생일 전날', () => {
  assert.equal(C.estimateFirstDue('2027-03-31'), '2027-05-10');
  const d = C.deadlines(input({ firstDue: '2027-12-31' }), '2027-12-01');
  assert.equal(d.find((x) => x.key === 'voluntary').date, '2028-02-29');
  const p = d.find((x) => x.key === 'pension');
  assert.equal(p.date, '2032-03-14');
  assert.ok(p.dday > 0);
});
