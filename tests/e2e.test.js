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
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length), 0);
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
