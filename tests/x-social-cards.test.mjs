import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkCard, publicFiles, replaceCard } from '../scripts/unify-x-cards.cjs';

test('Every public HTML source declares the common X and Open Graph image', () => {
  const files = publicFiles();
  assert.ok(files.length >= 808, 'public HTML inventory is incomplete');
  const set = new Set(files);
  for (const match of fs.readFileSync('sitemap.xml', 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)) {
    const pathname = decodeURIComponent(new URL(match[1]).pathname);
    const file = pathname.endsWith('/') ? pathname.slice(1) + 'index.html' : pathname.slice(1);
    if (file.endsWith('.html')) assert.ok(set.has(file), `${file} is missing from the HTML audit`);
  }
  const errors = files.flatMap(file => checkCard(fs.readFileSync(file, 'utf8')).map(error => `${file}: ${error}`));
  assert.deepEqual(errors, []);
});

test('Card repair keeps the title, canonical URL and body and removes duplicate image declarations', () => {
  const original = `<head><title>資料</title><link rel="canonical" href="https://ptaorg.com/">
<meta content="/white.png" property="og:image"><meta name='twitter:image' content='/old.png'>
<meta name="twitter:image" content="/old2.jpg"><meta name="twitter:card" content="summary"></head>
<body>本文</body>`;
  const fixed = replaceCard(original);
  assert.deepEqual(checkCard(fixed), []);
  assert.equal(replaceCard(fixed), fixed);
  assert.match(fixed, /<title>資料<\/title><link rel="canonical" href="https:\/\/ptaorg\.com\/">/);
  assert.match(fixed, /<body>本文<\/body>/);
});

test('The existing navy JPEG is 1200 × 630 and the public URL has a fixed cache version', () => {
  const card = JSON.parse(fs.readFileSync('_data/social_card.json', 'utf8'));
  const image = new URL(card.image);
  assert.equal(image.origin + image.pathname, 'https://ptaorg.com/assets/ptaorg-x-card-20261129.jpg');
  assert.match(image.search, /^\?v=\d{8}$/);
  assert.ok(fs.readFileSync('_config.yml', 'utf8').includes(`path: ${card.image}`));
  const bytes = fs.readFileSync(image.pathname.slice(1));
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  assert.ok(bytes.length < 5_000_000);
  for (let offset = 2; offset + 9 < bytes.length;) {
    assert.equal(bytes[offset], 0xff);
    if ([0xc0, 0xc1, 0xc2].includes(bytes[offset + 1])) {
      assert.equal(bytes.readUInt16BE(offset + 7), 1200);
      assert.equal(bytes.readUInt16BE(offset + 5), 630);
      return;
    }
    offset += 2 + bytes.readUInt16BE(offset + 2);
  }
  assert.fail('JPEG does not contain a supported frame header');
});


test('The pinned-post landing page keeps its dedicated X card', () => {
  const html = fs.readFileSync('links/index.html', 'utf8');
  assert.deepEqual(checkCard(html), []);
  assert.equal(replaceCard(html), html);
  assert.match(html, /https:\/\/ptaorg\.com\/links\/assets\/x-card\.jpg/);
  const bytes = fs.readFileSync('links/assets/x-card.jpg');
  assert.equal(bytes.readUInt16BE(0), 0xffd8);
  assert.ok(bytes.length < 5_000_000);
});
