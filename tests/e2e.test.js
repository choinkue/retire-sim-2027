const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
let server, browser, base;

test.before(async () => {
  server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html');
    const file = path.join(ROOT, path.normalize(rel));
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'text/plain' });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});
test.after(async () => { await browser.close(); server.close(); });

for (const [name, width, height] of [['mobile-390', 390, 844], ['desktop-1440', 1440, 900]]) {
  test(`${name}: 계산·반응형·전송 0건`, async () => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    const errors = [], requests = [];
    page.on('console', (m) => m.type() === 'error' && !/favicon/.test(m.location().url) && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => requests.push(r));
    await page.clock.setFixedTime(new Date('2026-12-22T09:00:00'));
    await page.goto(base);
    await page.click('#tab-full');
    const text = (id) => page.getByTestId(id).innerText();
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

    assert.equal(await text('vol-total'), '184,250원');
    assert.equal(await text('reg-total'), '164,110원');
    assert.match(await text('best'), /지역가입자/);
    assert.equal(await text('first-month'), '164,110원');
    assert.match(await text('d-voluntary'), /2027-07-10/);
    assert.match(await text('d-pension'), /2032-03-14/);
    assert.equal(await overflow(), 0);
    await page.screenshot({ path: `screenshots/${name}-full.png`, fullPage: true });
    await page.screenshot({ path: `screenshots/${name}-first.png` });
    const loaded = requests.length;

    // 임의계속이 유리한 경우
    await page.fill('[name=avgWage]', '250');
    assert.match(await text('best'), /임의계속/);
    // 피부양자
    await page.check('[name=child]');
    await page.fill('[name=taxBase]', '20000');
    assert.match(await text('best'), /피부양자/);
    assert.equal(await text('first-month'), '0원');
    // 10년 미달
    await page.fill('[name=months]', '100');
    assert.match(await text('best'), /10년 채우기/);
    assert.match(await page.locator('#pension').innerText(), /20개월/);
    // 무주택·배우자 입력 노출
    await page.uncheck('[name=ownsHome]');
    await page.selectOption('[name=spouse]', 'other');
    assert.ok(await page.isVisible('[name=deposit]'));
    assert.ok(await page.isVisible('[name=spPension]'));
    await page.locator('.monthly summary').click();
    assert.equal(await page.locator('.monthly tbody tr').count(), 60);
    assert.equal(await overflow(), 0);
    // 잘못된 입력
    await page.fill('[name=retire]', '');
    assert.ok(await page.isVisible('#error'));
    assert.ok(!(await page.isVisible('#summary')));

    assert.equal(requests.length, loaded, '입력 후 네트워크 요청이 없어야 함');
    assert.ok(requests.every((r) => r.url().startsWith(base) && r.method() === 'GET'));
    assert.equal(await page.locator('.ad, .affiliate, ins, iframe').count(), 0);
    // 기능 6종이 켜져 있어도 저장은 이 기기의 입력값·비교 스냅샷뿐이고 쿠키·세션 저장은 없습니다
    const stored = await page.evaluate(() => Object.keys(localStorage).sort());
    assert.ok(stored.every((k) => ['retire-sim:v1:inputs', 'retire-sim:v1:snapshot'].includes(k)), stored.join(', '));
    assert.equal(await page.evaluate(() => sessionStorage.length + document.cookie.length), 0);
    assert.deepEqual(errors, []);
    await page.close();
  });
}

test('SEO: 메타와 FAQ JSON-LD가 화면 FAQ와 일치', async () => {
  const page = await browser.newPage();
  await page.goto(base);
  assert.match(await page.title(), /2027 퇴직/);
  for (const sel of ['meta[name=description]', 'meta[property="og:title"]', 'meta[property="og:description"]']) {
    assert.ok(await page.getAttribute(sel, 'content'));
  }
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  assert.equal(ld['@type'], 'FAQPage');
  const visible = await page.$$eval('.faq details', (ds) => ds.map((d) => [d.querySelector('summary').textContent, d.querySelector('p').textContent]));
  assert.deepEqual(ld.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), visible);
  await page.close();
});

test('파일을 직접 열어도 계산된다', async () => {
  const page = await browser.newPage();
  await page.goto('file://' + path.join(ROOT, 'index.html'));
  assert.match(await page.getByTestId('first-month').innerText(), /원$/);
  await page.close();
});

test('제휴 플래그: 켜고 실제 링크가 있을 때만 표시', async () => {
  const page = await browser.newPage();
  const orig = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');
  const serve = (patch) => page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: orig + patch }));
  await serve('SIM_CONFIG.affiliate.enabled=true;SIM_CONFIG.ads.enabled=true;'); // 켰지만 값이 없음
  await page.goto(base);
  assert.equal(await page.locator('.ad, .affiliate').count(), 0);
  await page.unroute('**/js/config.js');
  await serve('SIM_CONFIG.affiliate.enabled=true;SIM_CONFIG.affiliate.links=[{title:"테스트",url:"https://example.com/"}];');
  await page.reload();
  assert.equal(await page.locator('.affiliate a').count(), 1);
  await page.close();
});

/* ---------- 선택 기능 ---------- */
const ALL_ON = 'Object.keys(SIM_CONFIG.features).forEach(function(k){SIM_CONFIG.features[k]=true});';
const ALL_OFF = 'Object.keys(SIM_CONFIG.features).forEach(function(k){SIM_CONFIG.features[k]=false});';
const CONFIG = fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8');

async function featurePage(width, height, patch = ALL_ON, url = '', quick = false) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, acceptDownloads: true,
    permissions: ['clipboard-read', 'clipboard-write'] });
  await context.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: CONFIG + patch }));
  const page = await context.newPage();
  const errors = [], external = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/favicon/.test(m.location().url) && errors.push(m.text()));
  page.on('request', (r) => { if (!r.url().startsWith(base) && !r.url().startsWith('blob:')) external.push(r.url()); });
  await page.clock.install({ time: new Date('2026-12-23T09:00:00') });
  await page.goto(base + url);
  if (!quick) await page.click('#tab-full');
  return { context, page, errors, external };
}

test('기능 6종을 끄면: 새 기능 화면·저장·외부 요청 없음', async () => {
  const { context, page, external, errors } = await featurePage(390, 844, ALL_OFF, '?utm_source=youtube');
  await page.fill('[name=avgWage]', '300');
  for (const sel of ['#chart-health', '#chart-pension', '#tools', '#compare', '#save-bar', '#readmode']) {
    assert.ok(!(await page.isVisible(sel)), sel);
  }
  await page.clock.runFor(3000);
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  await context.close();
});

for (const [name, width, height] of [['mobile-390', 390, 844], ['desktop-1440', 1440, 900]]) {
  test(`${name}: 차트·저장·비교·캘린더·복사·보기 모드`, async () => {
    const { context, page, errors, external } = await featurePage(width, height);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(await page.locator('#health-bars li').count(), 3);
    assert.match(await page.locator('#health-bars li.best').innerText(), /지역가입자[\s\S]*가장 유리[\s\S]*164,110원/);
    assert.match(await page.locator('#health-bars ul').getAttribute('aria-label'), /임의계속가입 184,250원/);
    assert.equal(await page.locator('#health-bars table tbody tr').count(), 3);
    assert.match(await page.locator('#np-line svg').getAttribute('aria-label'), /예상 연금액을 입력/);
    assert.equal(await page.locator('#np-line path.received').count(), 0);
    assert.ok(!(await page.isVisible('#compare')));

    await page.fill('#np-expected', '30');
    assert.match(await page.locator('#np-result').innerText(), /돌려받습니다/);
    assert.equal(await page.locator('#np-line .even-dot').count(), 1);
    await page.locator('#np-line svg').hover();
    assert.match(await page.locator('#np-line .readout').innerText(), /낸 돈/);
    await page.fill('[name=avgWage]', '300');
    assert.match(await page.locator('#save-text').innerText(), /자동 저장됨/);

    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#ics-btn')]);
    assert.equal(download.suggestedFilename(), 'retire-deadlines.ics');
    const ics = fs.readFileSync(await download.path(), 'utf8');
    assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
    assert.equal(ics.split('BEGIN:VEVENT').length - 1, 2); // 부양자가 없으면 임의계속·국민연금
    await page.click('#copy-btn');
    await page.waitForFunction(() => /복사했습니다/.test(document.getElementById('tool-msg').textContent));
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /가장 적게 드는 조합/);

    // 재방문: 값 복원 후 바꾸면 직전 계산과 비교
    await page.reload();
    assert.equal(await page.inputValue('[name=avgWage]'), '300');
    assert.equal(await page.inputValue('#np-expected'), '30');
    assert.match(await page.locator('#save-text').innerText(), /저장된 값 불러옴 · 저장 시각 2026-12-23/);
    assert.match(await page.locator('#compare').innerText(), /결과가 같습니다/);
    await page.locator('#save-bar').evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'start' }));
    await page.screenshot({ path: `screenshots/${name}-restored.png` });
    await page.fill('[name=avgWage]', '450');
    assert.match(await page.locator('#compare').innerText(), /조합이 바뀌었습니다[\s\S]*늘어남/);
    assert.equal(await overflow(), 0);
    await page.screenshot({ path: `screenshots/${name}-features.png`, fullPage: true });
    await page.screenshot({ path: `screenshots/${name}-saved-banner.png` });
    await page.locator('#chart-health').screenshot({ path: `screenshots/${name}-chart-health.png` });
    await page.locator('#chart-pension').screenshot({ path: `screenshots/${name}-chart-pension.png` });

    for (const [label, mode] of [['크게 보기', 'large'], ['아주 크게·고대비', 'xl']]) {
      await page.getByRole('button', { name: label }).click();
      assert.equal(await page.getAttribute('html', 'data-read'), mode);
      await page.clock.runFor(200);
      assert.equal(await overflow(), 0, label + ' 가로 넘침');
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: `screenshots/${name}-read-${mode}.png` });
    }
    await page.reload();
    assert.equal(await page.getAttribute('html', 'data-read'), 'xl');
    assert.equal(await page.getByRole('button', { name: '아주 크게·고대비' }).getAttribute('aria-pressed'), 'true');

    await page.click('#clear-btn');
    assert.equal(await page.inputValue('[name=avgWage]'), '450');
    assert.equal(await page.evaluate(() => localStorage.getItem('retire-sim:v1:inputs') || localStorage.getItem('retire-sim:v1:snapshot')), null);
    await page.fill('[name=retire]', '');
    for (const sel of ['#chart-health', '#chart-pension', '#tools', '#compare']) assert.ok(!(await page.isVisible(sel)), sel);
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('복사: 클립보드가 실패하면 글상자로 대체', async () => {
  const { context, page, errors } = await featurePage(390, 844);
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('denied'));
    document.execCommand = () => false;
  });
  await page.click('#copy-btn');
  assert.ok(await page.isVisible('#copy-fallback'));
  assert.match(await page.inputValue('#copy-fallback'), /계산 결과/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('분석을 켜면 UTM 저장·이벤트 발행, 외부가 막혀도 계산된다', async () => {
  const { context, page, errors } = await featurePage(390, 844,
    ALL_ON + "SIM_CONFIG.analytics.ga4MeasurementId='G-TEST1234';", '?utm_source=youtube&utm_medium=shorts');
  await page.evaluate(() => { window.seen = []; SIM_ANALYTICS.instance.on((e) => window.seen.push(e.name)); });
  await page.fill('[name=avgWage]', '300');
  await page.clock.runFor(2000);
  await Promise.all([page.waitForEvent('download'), page.click('#ics-btn')]);
  await page.click('#copy-btn');
  await page.waitForFunction(() => window.seen.length >= 3);
  assert.deepEqual(await page.evaluate(() => window.seen), ['calculate_complete', 'ics_download', 'copy_summary']);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('retire-sim:v1:attribution')));
  assert.deepEqual([saved.first_touch.source, saved.visit_count], ['youtube', 1]);
  assert.match(await page.getByTestId('first-month').innerText(), /원$/);
  assert.ok(errors.every((e) => /Content Security Policy/.test(e)), errors.join('\n')); // CSP를 안 바꾸면 전송이 차단됨
  await context.close();
});

/* ---------- 가족·지인에게 보내기 + 상호 이동 ---------- */
const SHARE_URL = 'https://choinkue.github.io/retire-sim-2027/';

for (const [name, width, height] of [['mobile-390', 390, 844], ['desktop-1440', 1440, 900]]) {
  test(`${name}: 공유 버튼·상호 이동 카드가 보이고 가로 넘침 없음`, async () => {
    const { context, page, errors } = await featurePage(width, height);
    assert.equal(await page.isVisible('#share-btn'), true);
    assert.equal(await page.locator('#share-btn').innerText(), '가족·지인에게 보내기');
    await page.locator('#share-btn').scrollIntoViewIfNeeded();
    const card = page.locator('.cross-card');
    await card.scrollIntoViewIfNeeded();
    assert.equal(await card.isVisible(), true);
    assert.equal(await card.getAttribute('href'), 'https://choinkue.github.io/calculator-hub/');
    assert.equal(await card.getAttribute('target'), '_blank');
    assert.match(await card.getAttribute('rel'), /\bnoopener\b/);
    assert.match(await card.getAttribute('rel'), /\bnoreferrer\b/);
    assert.match(await card.innerText(), /연봉·세금·연금·대출 계산기 모음 보기/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    assert.equal(await page.getByTestId('first-month').innerText(), '164,110원'); // 계산 결과는 그대로
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('공유: 미지원 환경(PC 등)에서는 요약+주소를 복사하고 "복사했습니다"를 보여 준다', async () => {
  const { context, page, errors, external } = await featurePage(390, 844);
  assert.equal(await page.evaluate(() => typeof navigator.share), 'undefined', '이 환경은 Web Share API 미지원이라 복사 폴백을 탄다');
  await page.click('#share-btn');
  await page.waitForFunction(() => /복사했습니다/.test(document.getElementById('tool-msg').textContent));
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(clip, /\[2027 퇴직 후 건강보험·국민연금 계산 결과\]/);
  assert.match(clip, /가장 적게 드는 조합: 건강보험 지역가입자/);
  assert.match(clip, /퇴직 후 첫 달: 164,110원/);
  assert.ok(clip.endsWith('\n\n' + SHARE_URL), clip.slice(-80));
  assert.ok(!(await page.isVisible('#copy-fallback')), '복사되면 대체 글상자는 숨김');
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  await context.close();
});

test('공유: navigator.share 가 있으면 요약·주소를 시스템 공유창으로 넘긴다(복사 안 함)', async () => {
  const { context, page, errors, external } = await featurePage(390, 844);
  await page.evaluate(() => {
    window.__shared = null;
    Object.defineProperty(navigator, 'share', { configurable: true, value: (data) => { window.__shared = data; return Promise.resolve(); } });
    return navigator.clipboard.writeText('__sentinel__');
  });
  await page.click('#share-btn');
  await page.waitForFunction(() => window.__shared !== null);
  const shared = await page.evaluate(() => window.__shared);
  assert.equal(shared.title, '2027 퇴직 후 건강보험·국민연금 계산 결과');
  assert.equal(shared.url, SHARE_URL);
  assert.match(shared.text, /가장 적게 드는 조합: 건강보험 지역가입자/);
  assert.match(shared.text, /퇴직 후 첫 달: 164,110원/);
  assert.ok(!shared.text.includes(SHARE_URL), '주소는 url 필드로 따로 전달');
  assert.match(await page.locator('#tool-msg').innerText(), /공유했습니다/);
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '__sentinel__', '공유 성공 시 클립보드를 건드리지 않음');
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  await context.close();
});

test('공유: 사용자가 취소하면 아무것도 하지 않고, 다른 오류면 복사로 대체', async () => {
  const { context, page, errors } = await featurePage(390, 844);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(Object.assign(new Error('cancel'), { name: 'AbortError' })) });
    return navigator.clipboard.writeText('__sentinel__');
  });
  await page.click('#share-btn');
  await page.clock.runFor(50);
  assert.equal(await page.locator('#tool-msg').innerText(), '');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '__sentinel__');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: () => Promise.reject(new Error('not allowed')) });
  });
  await page.click('#share-btn');
  await page.waitForFunction(() => /복사했습니다/.test(document.getElementById('tool-msg').textContent));
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(clip.endsWith(SHARE_URL));
  assert.deepEqual(errors, []);
  await context.close();
});

/* ---------- 30초 대충 계산 ---------- */
test('mobile-390: 30초 모드가 기본이고 결론이 첫 화면에 크게 보인다', async () => {
  const { context, page, errors, external } = await featurePage(390, 664, '', '', true);
  const verdict = page.getByTestId('verdict');
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.equal(await page.getAttribute('#tab-quick', 'aria-selected'), 'true');
  assert.equal(await page.isVisible('[name=avgWage]'), false);
  assert.match(await verdict.innerText(), /가장 적게 내는 방법:\s*지역가입자 · 월 12\.9만 원/);
  const box = await verdict.boundingBox();
  assert.ok(box.y + box.height <= 664, '스크롤 없이 보여야 함: ' + (box.y + box.height));
  assert.ok(await verdict.locator('strong').evaluate((el) => parseFloat(getComputedStyle(el).fontSize)) >= 24);
  assert.equal(await page.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize)), 18);
  assert.match(await page.getByTestId('q-tax').innerText(), /과세표준 20,700만 원/);
  for (const sel of ['#pension', '#flow', '#deadline', '#ics-btn', '#chart-pension']) assert.ok(!(await page.isVisible(sel)), sel);
  assert.equal(await page.locator('#health-bars li').count(), 3);
  assert.equal(await overflow(), 0);
  const amount = await verdict.locator('.nw').evaluate((el) => el.getClientRects().length);
  assert.equal(amount, 1, '금액이 줄바꿈되면 안 됨');
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: 'screenshots/mobile-390-quick-first.png' });
  await page.setViewportSize({ width: 390, height: 1750 });
  await page.screenshot({ path: 'screenshots/mobile-390-quick-input.png' });
  await page.evaluate(() => scrollTo(0, 0));
  await page.setViewportSize({ width: 390, height: 664 });

  await page.selectOption('[name=qSpouse]', 'employee');
  assert.match(await verdict.innerText(), /피부양자 · 월 0원/);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: 'screenshots/mobile-390-quick-result.png' });
  await page.locator('#chart-health').evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'start' }));
  await page.screenshot({ path: 'screenshots/mobile-390-quick-compare.png' });
  await page.click('#share-btn');
  await page.waitForFunction(() => /복사했습니다/.test(document.getElementById('tool-msg').textContent));
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(clip, /30초 대충 계산/);
  assert.doesNotMatch(clip, /신청 기한/);

  await page.fill('[name=qWage]', '');
  assert.match(await page.locator('#verdict').innerText(), /월급을 입력/);
  await page.fill('[name=qWage]', '600');

  // 고지서 탭: 전체 입력 노출, 기존 값 유지
  await page.click('#tab-full');
  assert.equal(await page.getAttribute('#tab-full', 'aria-selected'), 'true');
  assert.equal(await page.inputValue('[name=avgWage]'), '450');
  assert.equal(await page.getByTestId('first-month').innerText(), '164,110원');
  assert.ok(await page.isVisible('#ics-btn'));
  assert.ok(!(await page.isVisible('#compare')), '모드가 다르면 비교하지 않음');
  await page.fill('[name=taxBase]', '31000');
  assert.equal(await overflow(), 0);
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: 'screenshots/mobile-390-full-mode.png' });
  await page.press('#tab-full', 'ArrowLeft');
  assert.equal(await page.inputValue('[name=qWage]'), '600');

  // 재방문: 마지막 탭과 값 복원
  await page.reload();
  assert.equal(await page.getAttribute('#tab-quick', 'aria-selected'), 'true');
  assert.equal(await page.inputValue('[name=qWage]'), '600');
  assert.equal(await page.inputValue('[name=qSpouse]'), 'employee');

  // 아주 크게·고대비에서도 넘치지 않음
  await page.getByRole('button', { name: '아주 크게·고대비' }).click();
  await page.clock.runFor(200);
  assert.equal(await overflow(), 0);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  await context.close();
});

test('예전 저장값(모드 없음)은 고지서 탭으로 복원한다', async () => {
  const { context, page, errors } = await featurePage(390, 844, '', '', true);
  await page.evaluate(() => localStorage.setItem('retire-sim:v1:inputs', JSON.stringify({ v: 1, savedAt: 0, values: { avgWage: '250' } })));
  await page.reload();
  assert.equal(await page.getAttribute('#tab-full', 'aria-selected'), 'true');
  assert.equal(await page.inputValue('[name=avgWage]'), '250');
  assert.deepEqual(errors, []);
  await context.close();
});

test('차트를 끄면 30초 모드는 비교 칸을 대신 보여 준다', async () => {
  const { context, page } = await featurePage(390, 844, ALL_OFF, '', true);
  assert.ok(await page.isVisible('#health'));
  assert.ok(await page.isVisible('#tab-quick'));
  await context.close();
});
