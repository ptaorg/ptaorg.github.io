import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const root=new URL('../',import.meta.url);
const read=p=>fs.readFileSync(new URL(p,root),'utf8');
const origin='https://ptaorg.com/';
const local=u=>decodeURIComponent(u.pathname.slice(1))+(u.pathname.endsWith('/')?'index.html':'');
test('every sitemap destination is reachable through static links from the homepage',()=>{
  const pages=[...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>local(new URL(m[1])));
  const seen=new Set(['index.html']);
  for(const current of seen){
    const html=read(current).replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
    for(const [,href] of html.matchAll(/<a\b[^>]*?\shref=["']([^"']+)["']/gi)){
      const u=new URL(href,new URL(current,origin));
      if(u.origin!==new URL(origin).origin)continue;
      const next=local(u);
      if(next.endsWith('.html')&&fs.existsSync(new URL(next,root)))seen.add(next);
    }
  }
  assert.deepEqual(pages.filter(p=>!seen.has(p)),[]);
});
test('public measurement and compact index are current',()=>{
  for(const file of ['build-home-index','ensure-public-metrics']){
    execFileSync(process.execPath,['scripts/'+file+'.mjs','--check'],{cwd:root});
  }
});
test('every response in the map index has a working local destination',()=>{
  for(const row of JSON.parse(read('data/home-index.json')).responses.responses){
    const u=new URL(row.url,origin);
    assert.equal(u.origin,new URL(origin).origin);
    const html=read(local(u));
    if(u.hash)assert.ok(html.includes('id="'+decodeURIComponent(u.hash.slice(1))+'"'),row.url);
  }
});
