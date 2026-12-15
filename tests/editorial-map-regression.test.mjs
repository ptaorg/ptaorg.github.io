import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const pages = {
  board: "board-responses.html",
  archive: "national-archive.html",
  research: "research-index.html",
};

test("each evidence page has exactly one shared map and its styling", () => {
  for (const [label, filename] of Object.entries(pages)) {
    const html = read(filename);
    assert.equal((html.match(/data-list-map="/g) || []).length, 1, label);
    assert.equal((html.match(/class="list-map-block map-index-map"/g) || []).length, 1, label);
    assert.match(html, /css\/components\/editorial-map\.css\?v=20261215/, label);
    assert.match(html, /class="map-index-links"/, label);
    assert.match(html, /class="map-index-fallback"/, label);
  }
});

test("board responses map is near the search, not buried in the full replies", () => {
  const html = read(pages.board);
  const search = html.indexOf('id="board-response-search"');
  const map = html.indexOf('id="response-map-section"');
  const detailedResponse = html.indexOf('id="nishinomiya-full-record"');
  assert.ok(search >= 0 && search < map && map < detailedResponse);
  assert.equal((html.match(/id="response-map-section"/g) || []).length, 1);
  assert.doesNotMatch(html, /id="responseMap"/);
});

test("archive map uses visible shared SVG pins, not the unstyled Leaflet divIcon", () => {
  const html = read(pages.archive);
  assert.match(html, /id="archive-map"/);
  assert.match(html, /data-list-map="schools"/);
  assert.doesNotMatch(html, /data-research-map=/);
  assert.doesNotMatch(html, /js\/research-map\.js/);
  assert.doesNotMatch(html, /#archiveJapanMap/);
  assert.match(read("assets/app.js"), /async function renderListMaps\(\)/);
});

test("map coordinates cover every indexed municipality and public response", () => {
  const pins = JSON.parse(read("data/map-pins.json"));
  const mapIndex = JSON.parse(read("data/research-map-index.json"));
  const answers = JSON.parse(read("data/board-responses.json")).responses;
  const additions = JSON.parse(read("data/board-responses-additions.json")).responses;
  for (const m of mapIndex.municipalities) {
    const xy = pins.regions[m.id] || pins.prefs[m.prefecture];
    assert.ok(Array.isArray(xy) && xy.length === 2, m.name);
  }
  for (const r of [...answers, ...additions]) {
    const xy = pins.responses[String(r.no)] || pins.prefs[r.prefecture];
    assert.ok(Array.isArray(xy) && xy.length === 2, r.municipality);
  }
});
