const { renderResearchNoteLink } = require("./research-note-link");
const fs = require("fs");
const path = require("path");
const socialCard = require("../_data/social_card.json");
const {
  ROOT,
  absoluteUrl,
  escapeHtml,
  gaTag
} = require("./archive-utils");

function commonChrome() {
  const source = fs.readFileSync(path.join(ROOT, "national-archive.html"), "utf8");
  const header = source.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0];
  const mobileStart = source.indexOf('<div class="mobile-overlay" id="mobileOverlay">');
  const mainStart = source.indexOf("<main", mobileStart);
  const mobile = mobileStart >= 0 && mainStart > mobileStart ? source.slice(mobileStart, mainStart).trim() : "";
  const footer = source.match(/<footer class="footer">[\s\S]*?<\/footer>/)?.[0];
  if (!header || !mobile || !footer) throw new Error("Common site chrome could not be read");
  return { header, mobile, footer };
}

function renderAssessment(record) {
  const a=record.assessment;
  if (!Array.isArray(a?.sections) || !a.sections.length) return "";
  const sections = a.sections.map(({ heading, paragraphs, evidence }) => {
    const body = paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("");
    const figure = evidence ? `<figure class="document"><a href="${escapeHtml(evidence.src)}"><img src="${escapeHtml(evidence.src)}" alt="${escapeHtml(evidence.alt)}" width="${escapeHtml(evidence.width)}" height="${escapeHtml(evidence.height)}" style="display:block;max-width:100%;height:auto" loading="lazy"></a><figcaption>${escapeHtml(evidence.caption)}</figcaption></figure>` : "";
    return `<h3>${escapeHtml(heading)}</h3>${body}${figure}`;
  }).join("");
  const sources = (a.legalSources || []).map(({ url, label }) => `<li><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></li>`).join("");
  return `<section class="archive-section"><h2>学校別評価</h2>${sections}<h3>関係法令・行政資料</h3><ul>${sources}</ul></section>`;
}
function renderDocuments(record) {
  const docs = Array.isArray(record.documents) ? record.documents : [];
  if (!docs.length) return '<p class="archive-muted">この学校の資料一覧は掲載していません。</p>';
  return `<div class="archive-material-list">
${docs.map((doc) => {
    const meta = [doc.date || doc.year, doc.category, doc.pages ? `${doc.pages}頁` : ""].filter(Boolean).map(escapeHtml).join(" ／ ");
    const status = "資料へのリンクは掲載していません。";
    const link = doc.href
      ? `<a class="archive-download" href="${escapeHtml(doc.href)}">${escapeHtml(doc.linkLabel || "資料を開く")}</a>`
      : `<span class="archive-muted">${escapeHtml(status)}</span>`;
    return `<article class="archive-material-item">
      <p class="archive-label">${meta}</p>
      <h3>${escapeHtml(doc.title)}</h3>
      ${doc.source ? `<p>出典：${escapeHtml(doc.source)}</p>` : ""}
      ${doc.detail ? `<p>${escapeHtml(doc.detail)}</p>` : ""}
      <p>${link}</p>
    </article>`;
  }).join("\n")}
</div>`;
}function renderMaterialSchoolPage(record) {
  const required = ["municipality", "prefecture", "schoolName", "schoolType", "slug", "canonical", "documents"];
  const missing = required.filter((key) => record[key] === undefined || record[key] === null);
  if (missing.length) throw new Error(`${record.slug || "material school record"} is missing: ${missing.join(", ")}`);

  const chrome = commonChrome();
  const title = `${record.schoolName} PTA関連資料 | PTA適正化推進委員会`;
  const description = record.description || `${record.schoolName}のPTA関連一次資料を年度・資料種別ごとに整理した学校別アーカイブです。`;
  const ogImage = socialCard.image;
  const docs = Array.isArray(record.documents) ? record.documents : [];

  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="PTA適正化推進委員会">
  <meta property="og:title" content="${escapeHtml(`${record.schoolName} PTA関連資料`)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(record.canonical)}">
  <meta property="og:image" content="${escapeHtml(absoluteUrl(ogImage))}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${escapeHtml(absoluteUrl(ogImage))}">
  <link rel="canonical" href="${escapeHtml(record.canonical)}">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
  <link rel="stylesheet" href="/css/site.css?v=20260814-3">
  <link rel="stylesheet" href="/css/global-nav.css?v=20260906-2">
  <link rel="stylesheet" href="/css/global-footer.css?v=20260906-2">
  <link rel="stylesheet" href="/css/archive.css?v=20260814-1">
  <link rel="stylesheet" href="/css/interactions.css?v=20260719">
${gaTag()}
</head>
<body class="archive-school-document">
<a class="skip-link" href="#main-content">本文へ移動</a>
${chrome.header}
${chrome.mobile}<nav class="breadcrumb" aria-label="現在地"><div class="wrap"><a href="/">トップ</a><span>›</span><a href="/national-archive.html">全国資料館</a><span>›</span><span aria-current="page">${escapeHtml(record.schoolName)}</span></div></nav>
<main class="archive-school-page" id="main-content">
  <header class="archive-hero">
    <div class="archive-kicker">${escapeHtml(record.municipality)}・${escapeHtml(record.schoolType)}｜学校別一次資料</div>
    <h1>${escapeHtml(record.schoolName)} PTA関連資料</h1>
    <p>${escapeHtml(record.summary || "学校別に確認できるPTA関連資料を、そのまま探せる形で整理しています。")}</p>
  </header>
${renderResearchNoteLink(record) ? `    ${renderResearchNoteLink(record)}\n` : ""}
  ${renderAssessment(record)}
  <section class="archive-section">
    <h2>資料一覧</h2>
    ${renderDocuments(record)}
  </section>

  <section class="archive-section">
    <h2>出典・整理元</h2>
    <p>${escapeHtml(record.sourceSummary || "公開情報・開示資料・保存資料を学校別に整理しています。")}</p>

  </section>
</main>
${chrome.footer}
<script src="/data/site-search-index.js?v=20260809-2"></script>
<script src="/js/site.js?v=97"></script>
</body>
</html>`;
}

module.exports = { renderAssessment, renderMaterialSchoolPage };
