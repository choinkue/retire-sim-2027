# 2027 퇴직 후 건강보험·국민연금 통합 시뮬레이터

빌드 과정과 외부 라이브러리가 없는 정적 웹앱입니다. 계산은 브라우저 안에서만 하며 입력값을 서버로 보내지 않습니다. 자동 저장(기본 켜짐)이 켜진 경우에만 이용자 기기의 localStorage에 저장합니다.

첫 화면은 **30초 대충 계산**(4칸)이고, **고지서로 정확히 계산** 탭에 6단계 전체 입력이 있습니다. 30초 계산의 집 시세 환산은 `시세 × 69% × 60%`(간이 추정, `js/quick.js`)입니다.

## 파일

| 파일 | 역할 |
|---|---|
| `index.html` | 화면, SEO 메타, FAQ와 FAQPage JSON-LD |
| `assets/styles.css` | 디자인 |
| `assets/og.png` | 공유 미리보기 이미지(1200×630) |
| `js/rates.js` | 요율·기준값·재산 60등급 점수표. **해가 바뀌면 여기를 수정** |
| `js/calc.js` | 계산식 |
| `js/app.js` | 입력·결과 화면 |
| `js/quick.js` | 30초 대충 계산: 4칸 → 계산 입력, 과세표준 간이 환산 |
| `js/config.js` | 광고·제휴·분석(기본 꺼짐), 편의 기능(기본 켜짐) 플래그 |
| `js/analytics.js` | UTM 귀속, 방문 횟수, 이벤트 전송 |
| `js/charts.js` | 자체 SVG 차트(외부 코드 없음, `js/CHARTS-NOTICE.md`) |
| `js/retention.js`, `js/features.js` | 저장·비교·.ics·요약·가족·지인에게 보내기(Web Share API, 미지원 시 클립보드 복사)의 로직과 화면 연결 |
| `js/readmode.js` | 글자 크기 3단계 |
| `tools/enable-analytics.js` | 분석 켜기/끄기(설정과 CSP 함께 변경) |
| `tools/set-site-url.js` | 배포 주소 반영(canonical, og:url, og:image, sitemap, robots) |
| `tools/make-og.js` | `og.png` 다시 만들기 |
| `tests/calc.test.js`, `tests/features.test.js`, `tests/quick.test.js`, `tests/e2e.test.js` | 단위·E2E 테스트 |
| `screenshots/` | 390px·1440px 확인 화면(배포에 필요 없음) |

## 테스트

```bash
npm test
```

```bash
npm run test:e2e
```

E2E에는 Playwright와 Chromium이 필요합니다.

## 편의 기능 켜기

`js/config.js`의 `features`에서 원하는 항목을 `false` → `true`로 바꿉니다. 한 줄이 기능 하나입니다.

| 키 | 켜지는 것 |
|---|---|
| `charts` | 건보료 3종 비교 막대, 국민연금 월 보험료 계단·손익분기 곡선 |
| `autosave` | 입력값 자동 저장·복원, 저장 시각, 지우기 버튼 |
| `compare` | 같은 기기의 직전 계산과 비교 |
| `ics` | 남은 신청 기한을 `.ics` 캘린더 파일로 내려받기 |
| `copySummary` | 결과 요약 복사, 가족·지인에게 보내기(모바일은 시스템 공유창, 미지원 브라우저는 요약+주소 복사) |
| `readMode` | [기본] / [크게 보기] / [아주 크게·고대비] |

손익분기 곡선의 연금 수령액은 **이용자가 입력한 값**을 씁니다. 지급 개시 연령은 출생연도 기준(1953~56년 61세, 57~60년 62세, 61~64년 63세, 65~68년 64세, 69년 이후 65세)이며, 물가·이자·세금·반환일시금은 반영하지 않습니다.

## 분석 켜기

기본 상태에서는 외부 요청이 0건입니다. 외부 전송에는 설정값 **과** CSP 변경이 모두 필요하며, 아래 명령이 둘을 함께 바꿉니다.

```bash
node tools/enable-analytics.js ga4 G-XXXXXXXXXX
```

```bash
node tools/enable-analytics.js cloudflare 32자리토큰
```

```bash
node tools/enable-analytics.js off
```

직접 고친다면 `js/config.js`의 `analytics`에 값을 넣고, `index.html`의 CSP에 아래를 추가합니다.

| 도구 | script-src | connect-src | img-src |
|---|---|---|---|
| Cloudflare | `https://static.cloudflareinsights.com` | `https://cloudflareinsights.com` | 없음 |
| GA4 | `https://www.googletagmanager.com` | `https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com` | `https://*.google-analytics.com https://*.googletagmanager.com` |

`connect-src`는 `'none'`을 지우고 도메인만 적습니다. 설정값만 넣고 CSP를 그대로 두면 브라우저가 전송을 차단합니다(계산은 정상).

- **이벤트:** `calculate_complete`, `ics_download`, `copy_summary`는 **GA4로만** 보냅니다. Cloudflare Web Analytics는 커스텀 이벤트를 지원하지 않아 방문 통계만 남습니다.
- **UTM:** `?utm_source=youtube&utm_medium=shorts&utm_campaign=retire1` 형식입니다. `threads`, `community` 등 원하는 값을 씁니다. 첫 유입·마지막 유입·방문 횟수를 `localStorage`(`retire-sim:v1:attribution`)에 기록하고 GA4 이벤트에 함께 싣습니다. 30분 안의 새로고침은 같은 방문으로 셉니다.
- **보내지 않는 것:** 생년월일, 소득, 재산, 계산 금액.
- **전송 없이 기록만:** `analytics.enabled: true`.
- **켜기 전에:** GA4는 쿠키를 씁니다. 개인정보처리방침과 안내 문구를 추가하세요.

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
