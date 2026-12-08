import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";

const base = process.env.PTA_VISUAL_BASE_URL || "http://127.0.0.1:4173";
const out = "visual-map-output";
fs.mkdirSync(out,{recursive:true});
const browser = await chromium.launch({ headless: true });
try {
  for (const viewport of [{name:"desktop",width:1440,height:900},{name:"mobile",width:390,height:844}]) {
    const page = await browser.newPage({viewport:{width:viewport.width,height:viewport.height},deviceScaleFactor:1});
    try {
      await page.goto(base+"/research-map.html",{waitUntil:"domcontentloaded",timeout:30000});
      await page.waitForSelector(".pta-map-marker",{timeout:25000});
      const result = await page.evaluate(() => {
        const map=document.querySelector(".research-map-pane .research-map");
        const card=document.querySelector(".research-map-feature");
        const desc=document.querySelector(".research-feature-desc");
        const title=document.querySelector("#research-feature-title");
        const pins=[...document.querySelectorAll(".pta-map-marker")];
        const tile=document.querySelector(".leaflet-tile-pane img.leaflet-tile");
        const button=document.querySelector(".pta-map-reset button");
        return {map:map.getBoundingClientRect().toJSON(),
          card:card.getBoundingClientRect().toJSON(),
          descColor:getComputedStyle(desc).color,
          titleColor:getComputedStyle(title).color,
          cardBg:getComputedStyle(card).backgroundImage,
          pinCount:pins.length,
          namedPins:pins.filter(p=>p.getAttribute("title")).length,
          tileUrl:tile?.src||"",
          allJapanButton:button?.textContent||"",
          overflow:document.documentElement.scrollWidth-window.innerWidth};
      });
      assert.ok(result.map.height >= (viewport.name==="desktop"?680:460),JSON.stringify(result));
      assert.ok(result.map.width >= (viewport.name==="desktop"?650:300),JSON.stringify(result));
      assert.ok(result.pinCount >= 3,"Visible pins missing: "+JSON.stringify(result));
      assert.equal(result.allJapanButton,"日本全体");
      assert.equal(result.titleColor,"rgb(255, 255, 255)");
      assert.equal(result.descColor,"rgb(242, 248, 250)");
      assert.ok(result.overflow <= 2,"Horizontal overflow: "+result.overflow);
      assert.equal(await page.locator(".research-map-feature").getAttribute("data-feature-mode"),"national");
      if (viewport.name === "desktop") assert.ok(Math.abs(result.map.y - result.card.y) < 3,"Map and right panel must align: "+JSON.stringify(result));
      else assert.ok(result.card.y >= result.map.bottom,"On mobile the summary must follow, not cover, the map: "+JSON.stringify(result));
      assert.match(await page.locator("#research-feature-title").textContent(),/地域を選んで/);
      const expectedLinks = JSON.parse(fs.readFileSync("data/research-map-index.json","utf8")).municipalities.filter(m=>m.url&&m.schoolReportCount).map(m=>({href:m.url,label:m.name+String(m.schoolReportCount)+"校"}));
      const actualLinks = await page.locator("#research-feature-quicklinks a").evaluateAll(links=>links.map(a=>({href:new URL(a.href).pathname,label:a.textContent.trim()})));
      assert.deepEqual(actualLinks,expectedLinks,"Every municipality with school reports must have its own direct link");
      const quickColors = await page.evaluate(() => {
        const root = document.querySelector("#research-feature-quicklinks");
        const a = root.querySelector("a");
        const count = a.querySelector("span");
        const note = root.querySelector("small");
        const details = el => ({color:getComputedStyle(el).color,fill:getComputedStyle(el).webkitTextFillColor});
        return {city:details(a),schoolCount:details(count),note:details(note)};
      });
      assert.deepEqual(quickColors.city,{color:"rgb(255, 255, 255)",fill:"rgb(255, 255, 255)"});
      assert.deepEqual(quickColors.schoolCount,{color:"rgb(255, 232, 184)",fill:"rgb(255, 232, 184)"});
      assert.deepEqual(quickColors.note,{color:"rgb(231, 241, 245)",fill:"rgb(231, 241, 245)"});
      console.log("Quicklink color contrast:",JSON.stringify(quickColors));
      const unwantedClasses=await page.locator(".research-map-feature .fix-contrast, .research-map-feature.is-dark-panel, .research-map-feature .is-dark-panel").count();
      assert.equal(unwantedClasses,0,"Generic contrast script must not recolor the dark map feature");
      assert.ok(!(await page.locator("#research-feature-quicklinks a").first().getAttribute("class"))?.includes("fix-contrast"));

      await page.locator(".pta-map-marker").first().click({force:true});
      await page.waitForFunction(() => document.querySelector(".research-map-feature")?.dataset.featureMode === "selected");
      assert.match(await page.locator("#research-feature-title").textContent(),/県|府|都|道/);
      await page.locator("#research-feature-reset").click();
      assert.equal(await page.locator(".research-map-feature").getAttribute("data-feature-mode"),"national");
      await page.screenshot({path:out+"/"+viewport.name+"-research-map.png",fullPage:false});
      await page.locator(".pta-map-reset button").click();
      await page.waitForTimeout(250);
      assert.ok(await page.locator(".pta-map-marker").count()>=3,"Pins disappeared after all-Japan zoom");
      console.log(viewport.name,JSON.stringify(result));
    }finally{await page.close();}
  }
}finally{await browser.close();}
