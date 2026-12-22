/* 수익화 설정. 기본값은 전부 꺼짐입니다. 실제 ID·링크를 넣기 전에는 화면에 아무것도 생기지 않습니다. */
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
    }
  };
  root.SIM_CONFIG = config;
  if (typeof module !== 'undefined') module.exports = config;
})(typeof window !== 'undefined' ? window : globalThis);
