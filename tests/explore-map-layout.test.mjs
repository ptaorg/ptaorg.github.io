import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = name => fs.readFileSync(path.join(root,name),"utf8");

test("explore page presents its map immediately after the heading, before search and results",()=>{
  const html=read("explore.html");
  const form=html.indexOf('id="explore-form"');
  const results=html.indexOf('id="results"');
  const map=html.indexOf('id="results-map"');
  const related=html.indexOf('class="explore-related"');
  const headerEnd=html.indexOf('</header>',html.indexOf('class="page-head"'));
  assert.ok(headerEnd>=0 && headerEnd<map && map<form && form<results && results<related);
  assert.match(html.slice(headerEnd,map),/^<\/header>\s*<section class="list-map-block map-index-map explore-results-map" /);
  assert.equal((html.match(/data-explore-map/g)||[]).length,1);
  assert.equal((html.match(/data-map-count/g)||[]).length,1);
  assert.match(html,/css\/components\/editorial-map\.css\?v=20261215-explore/);
  assert.doesNotMatch(html,/<aside class="explore-map"/);
});

test("explore map uses the same editorial stylesheet as other evidence maps",()=>{
  const html=read("explore.html");
  const css=read("css/components/editorial-map.css");
  assert.match(html,/class="list-map-block map-index-map explore-results-map"/);
  assert.match(html,/data-explore-map role="group"/);
  assert.match(css,/body\[data-page="explore"\] \.explore-results-map \.list-map/);
});

test("shared map counters resolve their closest map section",()=>{
  const app=read("assets/app.js");
  assert.match(app,/el\.closest\('\.map-index-map, \.list-map-block, \.map-card'\)\?\.querySelector\('\[data-map-count\]'\)/);
  assert.doesNotMatch(app,/const note=el\.parentElement&&el\.parentElement\.querySelector\('\[data-map-count\]'\)/);
});
