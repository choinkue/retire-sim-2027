/* '30초 대충 계산'의 순수 로직: 4칸 입력 → SIM_CALC.cashflow 입력. DOM을 쓰지 않고, 계산식·요율은 바꾸지 않습니다. */
(function (root) {
  /* 집 시세 → 재산세 과세표준 간이 환산 계수.
   * PRICE_RATIO: 공시가격 ÷ 시세. 공동주택(아파트) 공시가격 현실화율 69%(국토교통부). 단독주택 등은 다릅니다.
   * MARKET_RATIO: 과세표준 ÷ 공시가격. 주택 공정시장가액비율 일반 60%(지방세법 시행령 제109조).
   *   1세대 1주택 특례(더 낮음)는 반영하지 않아, 1주택자는 실제 과세표준보다 크게 나올 수 있습니다. */
  var PRICE_RATIO = 0.69, MARKET_RATIO = 0.60;

  /* 화면에 그대로 밝히는 가정값 */
  var ASSUME = { birth: '1967-03-15', retire: '2027-03-31', months: 300, npBase: 1013000 };

  /* 만원 → 만원 */
  function taxBaseManwon(houseManwon) { return Math.round(Math.max(0, houseManwon || 0) * PRICE_RATIO * MARKET_RATIO); }

  /* v: {wage: 만원/월, house: 만원, spouse: 'none'|'employee'|'other', pension: 만원/월} */
  function buildInput(v) {
    var wage = Math.max(0, v.wage || 0) * 10000;
    var tax = taxBaseManwon(v.house) * 10000;
    var self = { pension: Math.max(0, v.pension || 0) * 12 * 10000, earned: 0, business: 0, interestDividend: 0, other: 0 };
    var sp = v.spouse === 'other' ? { pension: 0, other: 0 } : null;
    return {
      quick: true,
      birth: ASSUME.birth, retire: ASSUME.retire, firstDue: '',
      voluntaryEligible: true,
      voluntary: { avgWage: wage, extra: self },
      regional: { members: sp ? [self, sp] : [self], taxBase: tax, ownsHome: true, deposit: 0, monthlyRent: 0 },
      dependent: { self: self, spouse: sp, taxBase: tax, businessRegistered: false, hasSupporter: v.spouse === 'employee' },
      contributedMonths: ASSUME.months,
      pensionHasIncome: false, pensionBase: ASSUME.npBase, pensionMode: 'auto', pensionBlocked: false
    };
  }

  /* 결론 한 줄에 쓰는 '월 ○○만 원'(천 원 단위 반올림) */
  function monthlyText(won) {
    if (!won) return '월 0원';
    return '월 ' + (Math.round(won / 1000) / 10).toLocaleString('ko-KR') + '만 원';
  }

  var api = { PRICE_RATIO: PRICE_RATIO, MARKET_RATIO: MARKET_RATIO, ASSUME: ASSUME,
    taxBaseManwon: taxBaseManwon, buildInput: buildInput, monthlyText: monthlyText };
  root.SIM_QUICK = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
