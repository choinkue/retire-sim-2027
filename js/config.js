/* 운영 설정. 값 하나를 바꾸면 해당 기능만 켜지거나 꺼집니다. 분석·광고·제휴는 기본 꺼짐입니다. */
(function (root) {
  var config = {
    ads: {
      enabled: false,
      adsenseClient: '',          // 승인받은 'ca-pub-…' 값
      slots: { middle: '', bottom: '' }
    },
    affiliate: {
      enabled: false,
      disclosure: '아래 링크는 제휴 링크이며, 이용 시 운영자가 수수료를 받을 수 있습니다.',
      links: []                   // { title: '', url: 'https://…', note: '' }
    },
    /* 유입 분석. 외부 전송은 index.html의 CSP도 함께 바꿔야 합니다(README '분석 켜기'). */
    analytics: {
      enabled: false,             // true: 전송 없이 이 기기에 유입 경로·방문 횟수만 기록
      provider: '',               // '' 자동(값이 있는 쪽) | 'cloudflare' | 'ga4'
      cloudflareToken: '',        // Cloudflare Web Analytics 토큰(32자리). 방문 수만 집계
      ga4MeasurementId: ''        // 'G-…' 값. 방문 + 계산·다운로드·복사 이벤트
    },
    features: {
      charts: true,               // 건보료 비교 막대, 국민연금 손익분기 차트
      autosave: true,             // 입력값 자동 저장·복원
      compare: true,              // 이전 계산과 비교 배너
      ics: true,                  // 신청 마감일 캘린더(.ics) 다운로드
      copySummary: true,          // 결과 요약 복사
      readMode: true              // [기본]/[크게 보기]/[아주 크게·고대비]
    }
  };
  root.SIM_CONFIG = config;
  if (typeof module !== 'undefined') module.exports = config;
})(typeof window !== 'undefined' ? window : globalThis);
