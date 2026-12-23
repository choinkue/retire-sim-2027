#!/usr/bin/env node
/* 분석 켜기/끄기: js/config.js의 값과 index.html의 CSP를 함께 바꿉니다.
 *   node tools/enable-analytics.js ga4 G-XXXXXXXXXX
 *   node tools/enable-analytics.js cloudflare 32자리토큰
 *   node tools/enable-analytics.js off */
const fs = require('fs'), path = require('path');

const BASE = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'";
const DOMAINS = {
  cloudflare: { script: ['https://static.cloudflareinsights.com'], connect: ['https://cloudflareinsights.com'], img: [] },
  ga4: {
    script: ['https://www.googletagmanager.com'],
    connect: ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com'],
    img: ['https://*.google-analytics.com', 'https://*.googletagmanager.com']
  }
};
const FIELD = { cloudflare: ['cloudflareToken', /^[0-9a-f]{32}$/i], ga4: ['ga4MeasurementId', /^G-[A-Z0-9]{4,20}$/] };

function csp(kinds) {
  const pick = (k) => kinds.flatMap((n) => DOMAINS[n][k]);
  const connect = pick('connect');
  return BASE
    .replace("script-src 'self'", ["script-src 'self'", ...pick('script')].join(' '))
    .replace("img-src 'self' data:", ["img-src 'self' data:", ...pick('img')].join(' '))
    .replace("connect-src 'none'", connect.length ? "connect-src " + connect.join(' ') : "connect-src 'none'");
}

function apply(config, html, kind, value) {
  if (kind !== 'off' && (!FIELD[kind] || !FIELD[kind][1].test(value || ''))) throw new Error('값 형식이 올바르지 않습니다.');
  const set = (src, name, v) => src.replace(new RegExp(`(${name}: )'[^']*'`), (m, head) => `${head}'${v}'`);
  if (kind === 'off') config = set(set(config, 'cloudflareToken', ''), 'ga4MeasurementId', '');
  else config = set(config, FIELD[kind][0], value);
  const on = Object.keys(FIELD).filter((n) => new RegExp(`${FIELD[n][0]}: '[^']+'`).test(config));
  html = html.replace(/(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)/, (m, a, b) => a + csp(on) + b);
  return { config, html };
}

module.exports = { apply, csp, BASE };

if (require.main === module) {
  const root = path.join(__dirname, '..');
  const cf = path.join(root, 'js/config.js'), hf = path.join(root, 'index.html');
  try {
    const out = apply(fs.readFileSync(cf, 'utf8'), fs.readFileSync(hf, 'utf8'), process.argv[2], process.argv[3]);
    fs.writeFileSync(cf, out.config);
    fs.writeFileSync(hf, out.html);
    console.log('적용했습니다. git diff로 확인한 뒤 올리세요.');
  } catch (e) {
    console.error(e.message + '\n사용법: node tools/enable-analytics.js ga4 G-XXXX | cloudflare 토큰 | off');
    process.exit(1);
  }
}
