import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const origin = 'https://ptaorg.com';
const commonEvidence = '/assets/research/evidence/';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function sitePath(value) {
  const url = new URL(value, origin);
  if (url.origin !== origin) throw new Error('Unexpected inventory origin: ' + url.origin);
  return decodeURIComponent(url.pathname).replace(/\/index\.html$/, '/');
}

function inspect(url, kind) {
  const file = url.endsWith('/') ? url + 'index.html' : url;
  const html = read(file.slice(1));
  const images = new Set([...html.matchAll(/\b(?:src|href)="(\/assets\/research\/evidence\/[^"]+\.png)"/g)]
    .map(match => match[1]));
  for (const image of images) {
    if (!fs.statSync(path.join(root, image.slice(1))).isFile()) {
      throw new Error(`Missing evidence image at ${url}: ${image}`);
    }
  }
  return { kind, url, publicEvidenceImages: images.size };
}

export function auditCoverage() {
  const map = JSON.parse(read('data/research-map-index.json'));
  const municipalities = new Set(map.municipalities.flatMap(city => city.url ? [sitePath(city.url)] : []));
  const schools = new Set(map.municipalities.flatMap(city => (city.schools ?? []).map(school => sitePath(school.url))));
  const sitemap = new Set();
  for (const directory of fs.readdirSync(path.join(root, 'data/schools'), { withFileTypes: true })) {
    if (!directory.isDirectory()) continue;
    const folder = 'data/schools/' + directory.name;
    for (const file of fs.readdirSync(path.join(root, folder))) {
      if (!file.endsWith('.json')) continue;
      schools.add(sitePath(JSON.parse(read(folder + '/' + file)).basePath));
    }
  }
  for (const [, location] of read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const url = sitePath(location);
    sitemap.add(url);
    if (/^\/archive\/[^/]+\/[^/]+\/$/.test(url)) schools.add(url);
    if (/^\/research\/[^/]+\.html$/.test(url)) municipalities.add(url);
  }
  const routes = [...new Set([...sitemap, ...municipalities, ...schools])].sort()
    .map(url => inspect(url, schools.has(url) ? 'school' : municipalities.has(url) ? 'municipality' : 'site'));
  return {
    sitemapPages: sitemap.size,
    checkedPages: routes.length,
    municipalityGroups: map.municipalities.length,
    municipalityPages: municipalities.size,
    schoolPages: schools.size,
    pagesUsingPublicationImages: routes.filter(route => route.publicEvidenceImages > 0).length,
    routes,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const report = auditCoverage();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Evidence coverage: ${report.checkedPages} pages checked (${report.sitemapPages} in the sitemap), including ${report.municipalityPages} research pages and ${report.schoolPages} school pages; ${report.municipalityGroups} municipality groups indexed; ${report.pagesUsingPublicationImages} pages using ${commonEvidence}`);
  }
}
