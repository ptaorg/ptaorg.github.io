#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const card = require('../_data/social_card.json');

function settings(html) {
const selected = /<link\b[^>]*rel=["']canonical["'][^>]*href=["']https:\/\/ptaorg\.com\/links\/["'][^>]*>/i.test(html) ? { image: 'https://ptaorg.com/links/assets/x-card.jpg', alt: 'PTA適正化推進委員会の刊行書籍2冊と公式サイト、note、YouTubeの案内', width: 1599, height: 900 } : card;
const required = new Map([
  ['og:image', ['property', selected.image]],
  ['twitter:image', ['name', selected.image]],
  ['twitter:card', ['name', 'summary_large_image']],
]);
const optional = new Map([
  ['og:image:secure_url', ['property', selected.image]],
  ['og:image:url', ['property', selected.image]],
  ['og:image:alt', ['property', selected.alt]],
  ['twitter:image:alt', ['name', selected.alt]],
  ['og:image:width', ['property', String(selected.width)]],
  ['og:image:height', ['property', String(selected.height)]],
  ['og:image:type', ['property', 'image/jpeg']],
]);
return { required, optional };
}
const headPattern = /(<head\b[^>]*>)([\s\S]*?)(<\/head\s*>)/i;
const tagPattern = /<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const attributePattern = /([^\s=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(attributePattern)].map(([, key, quoted, single, bare]) =>
    [key.toLowerCase(), quoted ?? single ?? bare]));
}

function publicFiles() {
  const config = fs.readFileSync('_config.yml', 'utf8');
  const exclude = config.match(/^exclude:\s*\r?\n((?:[ \t]+- [^\r\n]*\r?\n)+)/m)?.[1];
  if (!exclude) throw new Error('Cannot find the GitHub Pages exclude list');
  const patterns = [...exclude.matchAll(/^\s*-\s+(.+)$/gm)].map(([, value]) => {
    const literal = value.trim().replace(/\/$/, '');
    const regex = literal.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
    return new RegExp(`^${regex}(?:/|$)`);
  });
  return execFileSync('git', ['ls-files', '-z', '--', '*.html'], { encoding: 'utf8' }).split('\0')
    .filter(file => file && !file.split('/').some(part => /^[._]/.test(part)) &&
      !patterns.some(pattern => pattern.test(file)));
}

function builtFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return builtFiles(file);
    return entry.isFile() && entry.name.endsWith('.html') ? [file] : [];
  });
}

function replaceCard(html) {
  const { required, optional } = settings(html);
  if (!headPattern.test(html)) throw new Error('missing HTML head');
  const newline = html.includes('\r\n') ? '\r\n' : '\n';
  return html.replace(headPattern, (_, open, body, close) => {
    const seen = new Set();
    const render = (key, [attr, value]) => `<meta ${attr}="${key}" content="${value}">`;
    const updated = body.replace(tagPattern, tag => {
      const data = attributes(tag);
      const key = (data.property || data.name || '').toLowerCase();
      const value = required.get(key) || optional.get(key);
      if (!value) return tag;
      if (seen.has(key)) return '';
      seen.add(key);
      return render(key, value);
    });
    const missing = [...required].filter(([key]) => !seen.has(key));
    if (!missing.length) return open + updated + close;
    return open + updated.trimEnd() + newline + missing.map(([key, value]) => `  ${render(key, value)}`).join(newline) + newline + close;
  });
}

function checkCard(html) {
  const { required, optional } = settings(html);
  const body = html.match(headPattern)?.[2];
  if (!body) return ['missing HTML head'];
  const tags = [...body.matchAll(tagPattern)].map(([tag]) => attributes(tag));
  const errors = [];
  for (const [key, [attr, expected]] of [...required, ...optional]) {
    const matches = tags.filter(tag => (tag.property || tag.name || '').toLowerCase() === key);
    if (!matches.length && !required.has(key)) continue;
    const canonical = matches[0]?.[attr]?.toLowerCase() === key;
    const themeImage = key === 'twitter:image' && matches[0]?.property?.toLowerCase() === key;
    if (matches.length !== 1 || (!canonical && !themeImage) || matches[0].content !== expected) errors.push(key);
  }
  return errors;
}

if (require.main === module) {
  const site = process.argv.indexOf('--site');
  const files = site === -1 ? publicFiles() : builtFiles(process.argv[site + 1]);
  const check = site !== -1 || process.argv.includes('--check');
  let updates = 0;
  const errors = [];
  for (const file of files) {
    const original = fs.readFileSync(file, 'utf8');
    const current = check ? original : replaceCard(original);
    if (current !== original) {
      fs.writeFileSync(file, current);
      updates++;
    }
    for (const error of checkCard(current)) errors.push(`${file}: ${error}`);
  }
  console.log(JSON.stringify({ files: files.length, updates, failures: errors.length, errors: errors.slice(0, 30) }, null, 2));
  if (!files.length || errors.length) process.exitCode = 1;
}

module.exports = { attributes, builtFiles, checkCard, publicFiles, replaceCard };
