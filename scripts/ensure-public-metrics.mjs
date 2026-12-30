import fs from 'node:fs';
const root=new URL('../',import.meta.url);
const read=path=>fs.readFileSync(new URL(path,root),'utf8');
const missing=[];
for(const [,value] of read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)){
  const url=new URL(value);
  if(url.hostname!=='ptaorg.com')continue;
  const file=decodeURIComponent(url.pathname.slice(1))+(url.pathname.endsWith('/')?'index.html':'');
  if(!file.endsWith('.html'))continue;
  const html=read(file);
  if(/G-0D18ZSSLMH|public-metrics\.js|http-equiv=["']refresh|noindex/i.test(html))continue;
  if(!html.includes('</head>'))throw Error(file);
  missing.push(file);
  if(!process.argv.includes('--check'))fs.writeFileSync(new URL(file,root),html.replace('</head>','<script defer src="/assets/public-metrics.js"></script></head>'));
}
console.log('Measurement templates:',missing.length);
if(process.argv.includes('--check')&&missing.length)throw Error(missing.join(', '));
