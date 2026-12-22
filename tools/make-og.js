/* 공유 미리보기 이미지(assets/og.png) 생성 */
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.setContent(`<body style="margin:0;width:1200px;height:630px;background:#0d5c63;color:#fff;font-family:'Noto Sans CJK KR','Malgun Gothic',sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 90px;box-sizing:border-box;word-break:keep-all">
  <div style="font-size:72px;font-weight:700;line-height:1.35">2027 퇴직 후<br>건강보험·국민연금<br>통합 시뮬레이터</div>
  <div style="font-size:34px;margin-top:36px">피부양자 · 임의계속 · 지역 비교 / 5년 현금흐름</div></body>`);
  await p.screenshot({ path: path.join(__dirname, '..', 'assets', 'og.png') });
  await b.close();
})();
