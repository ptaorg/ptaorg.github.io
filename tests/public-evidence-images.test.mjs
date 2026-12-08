import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const urlPrefix = '/assets/research/evidence/';
const directory = path.join(root, '.' + urlPrefix);
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function readPublicationPng(file) {
  const bytes = readFileSync(path.join(directory, file));
  assert.ok(bytes.length >= 45 && bytes.length <= 10_000_000, file);
  assert.ok(bytes.subarray(0, 8).equals(pngSignature), file);
  assert.equal(bytes.readUInt32BE(8), 13, file);
  assert.equal(bytes.toString('ascii', 12, 16), 'IHDR', file);
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  assert.ok(width >= 600 && height >= 120 && width * height <= 24_000_000, file);
  assert.equal(bytes[24], 8, file + ': 8-bit pixels');
  assert.equal(bytes[25], 2, file + ': opaque RGB');
  const chunks = [];
  let offset = 8;
  while (offset < bytes.length) {
    assert.ok(offset + 12 <= bytes.length, file + ': truncated chunk');
    const length = bytes.readUInt32BE(offset);
    chunks.push(bytes.toString('ascii', offset + 4, offset + 8));
    offset += length + 12;
    assert.ok(offset <= bytes.length, file + ': truncated data');
  }
  assert.match(chunks.join(' '), /^IHDR(?: IDAT)+ IEND$/, file + ': only image data chunks');
  return { width, height };
}

test('public evidence images are opaque, metadata-free and linked by public HTML', () => {
  const files = readdirSync(directory, { withFileTypes: true });
  const images = new Map();
  for (const file of files) {
    assert.ok(file.isFile(), file.name);
    assert.match(file.name, /^[a-z0-9]+(?:-[a-z0-9]+)+\.png$/);
    images.set(urlPrefix + file.name, readPublicationPng(file.name));
  }

  const trackedHtml = execFileSync('git', ['ls-files', '-z', '--', '*.html'], {
    cwd: root, encoding: 'utf8',
  }).split('\0').filter(Boolean);
  const referenced = new Set();
  for (const page of trackedHtml) {
    const html = readFileSync(path.join(root, page), 'utf8');
    if (!html.includes(urlPrefix)) continue;
    for (const tag of html.match(/<(?:a|img)\b[^>]*>/g) ?? []) {
      const url = tag.match(/\b(?:href|src)="(\/assets\/research\/evidence\/[^"]+)"/)?.[1];
      if (!url) continue;
      const size = images.get(url);
      assert.ok(size, page + ': ' + url);
      if (tag.startsWith('<img')) {
        assert.match(tag, /\balt="[^"]+"/, page);
        assert.ok(tag.includes(`width="${size.width}"`) && tag.includes(`height="${size.height}"`), page);
      }
      referenced.add(url);
    }
  }
  assert.deepEqual([...referenced].sort(), [...images.keys()].sort());
});
