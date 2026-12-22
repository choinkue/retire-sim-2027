# 2027 퇴직 후 건강보험·국민연금 통합 시뮬레이터

빌드 과정과 외부 라이브러리가 없는 정적 웹앱입니다. 계산은 브라우저 안에서만 하며 입력값을 보내거나 저장하지 않습니다.

## 파일

| 파일 | 역할 |
|---|---|
| `index.html` | 화면, SEO 메타, FAQ와 FAQPage JSON-LD |
| `assets/styles.css` | 디자인 |
| `assets/og.png` | 공유 미리보기 이미지(1200×630) |
| `js/rates.js` | 요율·기준값·재산 60등급 점수표. **해가 바뀌면 여기를 수정** |
| `js/calc.js` | 계산식 |
| `js/app.js` | 입력·결과 화면 |
| `js/config.js` | 광고·제휴 플래그(기본 꺼짐) |
| `tools/set-site-url.js` | 배포 주소 반영(canonical, og:url, og:image, sitemap, robots) |
| `tools/make-og.js` | `og.png` 다시 만들기 |
| `tests/calc.test.js`, `tests/e2e.test.js` | 단위·E2E 테스트 |
| `screenshots/` | 390px·1440px 확인 화면(배포에 필요 없음) |

## 테스트

```bash
npm test
```

```bash
npm run test:e2e
```

E2E에는 Playwright와 Chromium이 필요합니다.

## 출처와 확인 수준 (2026-12-22 기준)

"원문"은 법령 파일을 직접 읽은 것, "공식"은 공식 사이트의 검색 결과 요약으로 확인한 것(원문 전체를 읽지는 않음), "2차"는 언론·블로그, "미확인"은 근거를 찾아 확인하지 않은 것입니다.

| 항목 | 적용값 | 수준 | 출처 |
|---|---|---|---|
| 재산 60등급 점수표, 1억 공제 | 별표 4 (2024.5.7 개정) | 원문 | [시행령 별표 4](https://www.law.go.kr/LSW/flDownload.do?flSeq=156177245&bylClsCd=110201) |
| 건강보험료율 2027 | 7.19% | 공식 | [정책브리핑](https://www.korea.kr/news/policyNewsView.do?newsId=156780681) |
| 장기요양 2027 | 0.9994% (건보료의 13.90%) | 공식 | [정책브리핑](https://www.korea.kr/briefing/pressReleaseView.do?newsId=156787374) |
| 피부양자 소득·재산 기준 | 2,000만 / 5.4억 / 9억 | 공식 | [시행규칙 별표 1의2](https://www.law.go.kr/LSW/flDownload.do?flSeq=169566181&bylClsCd=110201) |
| 임의계속 요건·50%·36개월·2개월 | 본문 적용 | 공식 | [생활법령](https://easylaw.go.kr/CSP/CnpClsMain.laf?popMenu=ov&csmSeq=1063&ccfNo=2&cciNo=1&cnpClsNo=3) |
| 연금 보험료율 | 9.5% → 매년 +0.5%p → 13% | 공식 | [보건복지부](https://www.mohw.go.kr/board.es?mid=a10503000000&bid=0027&list_no=1488390&act=view) |
| 기준소득월액 상·하한 | 41만~659만 (2026.7~2027.6) | 공식 | [고시 제2026-31호](https://www.law.go.kr/admRulLsInfoP.do?admRulSeq=2100000274228) |
| 소득 없는 임의계속 최저 | 101.3만 (2026.4~2027.3) | 공식 | [국민연금공단](https://www.nps.or.kr/pnsinfo/ntpsklg/getOHAF0097M0.do) |
| 점수당 금액 2027 | 211.5원 | 2차 | [더퍼블릭](https://www.thepublic.kr/news/articleView.html?idxno=318085) |

## 미확정·재확인 필요

| 항목 | 현재 처리 | 수준 |
|---|---|---|
| 2027 지역보험료 하한·상한 | 2026값 20,160원 / 4,591,740원 | 2026값은 2차, 2027은 미확인 |
| 임의계속 장기요양 산정 기준 | 경감 후 금액. 경감 전 값도 화면에 표시 | 미확인 |
| 2028년 이후 건강보험·장기요양 요율 | 2027값 유지 | 미정 |
| 2027.4 이후 중위수, 2027.7 이후 상·하한 | 현재값 유지 | 미정 |
| 금융소득 1,000만 원 이하 제외 | 적용 | 미확인 |
| 월세 환산(×40) 후 30% 평가 | 적용 | 미확인 |
| 피부양자 90일 이내 신고 소급 | 적용 | 미확인 |
| 국민연금 신청 기한 "65세 생일 전날" | 적용 (공단 안내는 "65세에 달할 때까지") | 공식 표현을 날짜로 해석 |

반영하지 않은 것: 주택담보대출 공제, 각종 감면, 소득·재산 자료 반영 시차, 형제자매 피부양자, 주택임대소득 특례, 늘어나는 연금액 추정.

## GitHub Pages 배포

1. GitHub에서 새 저장소를 만듭니다(예: `retire-sim-2027`, Public).
2. 압축을 푼 폴더에서 배포 주소를 먼저 반영합니다.

```bash
node tools/set-site-url.js https://아이디.github.io/retire-sim-2027/
```

3. 올립니다.

```bash
git init -b main
```

```bash
git add .
```

```bash
git commit -m "2027 퇴직 시뮬레이터"
```

```bash
git remote add origin https://github.com/아이디/retire-sim-2027.git
```

```bash
git push -u origin main
```

4. 저장소 **Settings → Pages → Build and deployment**에서 *Deploy from a branch*, `main`, `/ (root)`를 고르고 저장합니다.
5. 잠시 뒤 주소가 열리면 Google Search Console과 네이버 서치어드바이저에 `sitemap.xml`을 등록합니다.

명령어가 어려우면 저장소 화면의 **Add file → Uploading an existing file**에 폴더 내용을 끌어다 놓아도 됩니다. 이 경우 `index.html`의 `<!-- site-url -->` 처리는 선택 사항입니다.

`robots.txt`는 도메인 최상위에 있어야 효력이 있어, 하위 경로 배포에서는 sitemap을 직접 등록해야 합니다.

## 수익화 켜기

- **제휴:** `js/config.js`에서 `affiliate.enabled`를 `true`로 바꾸고 `links`에 `{title, url, note}`를 넣습니다. 광고성 표시 문구는 유지하세요.
- **애드센스:** `ads.enabled`, `adsenseClient`, `slots`를 채웁니다. 그리고 `index.html`의 Content-Security-Policy가 외부 스크립트를 막고 있으므로 애드센스 도메인을 허용하도록 고쳐야 합니다. 광고를 켜면 "전송·저장되지 않음" 안내와 FAQ 문구도 쿠키 사용에 맞게 바꾸고 개인정보처리방침을 추가하세요. 실제 광고 노출은 테스트하지 못했습니다.
