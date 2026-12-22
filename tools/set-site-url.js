#!/usr/bin/env node
/* 배포 주소를 정한 뒤 한 번 실행: node tools/set-site-url.js https://아이디.github.io/저장소/ */
const fs = require('fs'), path = require('path');
const url = (process.argv[2] || '').replace(/\/?$/, '/');
if (!/^https:\/\/[^\s"'<>]+\/$/.test(url)) { console.error('사용법: node tools/set-site-url.js https://주소/'); process.exit(1); }
const root = path.join(__dirname, '..'), file = path.join(root, 'index.html');
const block = `<!-- site-url -->
<link rel="canonical" href="${url}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${url}assets/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<!-- /site-url -->`;
const html = fs.readFileSync(file, 'utf8').replace(/<!-- site-url -->([\s\S]*?<!-- \/site-url -->)?/, () => block);
fs.writeFileSync(file, html);
fs.writeFileSync(path.join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url}</loc></url></urlset>\n`);
fs.writeFileSync(path.join(root, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${url}sitemap.xml\n`);
console.log('적용했습니다:', url);
