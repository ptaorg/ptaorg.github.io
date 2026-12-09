import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { auditCoverage } from '../scripts/audit-evidence-coverage.mjs';

test('Published school evidence and structured evaluations have current display labels', () => {
  const routes = auditCoverage().routes.filter(route => route.kind === 'school');
  assert.ok(routes.length >= 615);
  const failures = [];
  for (const route of routes) {
    const [, , municipality, school] = route.url.split('/');
    const file = `data/schools/${municipality}/${school}.json`;
    const record = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    if (!route.publicEvidenceImages && !record?.assessment?.sections?.length) continue;
    const html = fs.readFileSync(`.${route.url}index.html`, 'utf8');
    const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? '';
    if (/>\s*(未評価|確認資料なし|資料画像未掲載|この学校の個別評価は掲載していません。)\s*</.test(main)) failures.push(route.url);
  }
  assert.deepEqual(failures, []);
});
