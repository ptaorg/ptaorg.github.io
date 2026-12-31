/* One search across preserved response texts and static, reviewed supplements. */
(function () {
  'use strict';
  function init() {
    const form = document.getElementById('board-response-search');
    if (!form) return;
    const query = document.getElementById('board-query'), topic = document.getElementById('board-topic'), status = document.getElementById('board-status');
    const norm = s => String(s || '').normalize('NFKC').replace(/\s+/g, '').toLowerCase();
    const old = (window.PTA_BOARD_RESPONSE_INDEX || {}).details || [];
    const municipalities = (window.PTA_BOARD_RESPONSE_INDEX || {}).municipalities || [];
    const supplement = [...document.querySelectorAll('[data-board-update]')];
    for(const article of supplement){
      const title=article.querySelector(':scope > h3');
      if(!title)continue;
      const fold=document.createElement('details'), summary=document.createElement('summary');
      const body=document.createElement('div');
      fold.className='record-fold';
      body.className='record-copy';
      summary.append(title);
      const statusText=document.createElement('small');
      statusText.textContent=article.dataset.status || '回答記録';
      summary.insertAdjacentElement('beforeend',statusText);
      body.append(...article.childNodes);
      fold.append(summary,body);
      article.append(fold);
    }
    function reveal(link){
      const target=document.getElementById(link.slice(1));
      if(!target || target.hidden)return;
      const fold=target.querySelector(':scope > .record-fold');
      if(fold){
        fold.open=true;
        requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));
      }
    }
    window.addEventListener('hashchange',()=>reveal(location.hash));
    document.addEventListener('click',e=>{
      const link=e.target.closest('a[href^="#"]');
      if(link)reveal(link.hash);
    });
    let beforePrint=[];
    window.addEventListener('beforeprint',()=>{
      beforePrint=[...document.querySelectorAll('#main details:not([open])')];
      beforePrint.forEach(d=>d.open=true);
    });
    window.addEventListener('afterprint',()=>beforePrint.forEach(d=>d.open=false));
    const full = [...document.querySelectorAll('[data-full-response]')];
    const oldItems = [...document.querySelectorAll('#responseBodiesContent .response-item')];
    const oldSearch = document.getElementById('muniSearch');
    function update() {
      const q = norm(query.value), t = topic.value, s = status.value;
      const active = !!(q || t || s);
      const terms=query.value.trim().split(/\s+/).map(norm);
      const matches=text=>{const value=norm(text);return terms.every(term=>value.includes(term));};
      let newer = 0, legacy = 0, fullCount = 0;
      const fullMatches = [];
      for (const article of full) {
        const tags = JSON.parse(article.dataset.topics || '[]');
        article.hidden = !!((q && !matches(article.textContent)) || (t && !tags.includes(t)) || (s && s !== '追加公開本文'));
        if (!article.hidden) { fullCount++; fullMatches.push(article); }
        if (article.dataset.resultUrl) article.hidden = true;
      }
      const resultLinks = document.getElementById('board-full-response-results');
      if (resultLinks) {
        resultLinks.replaceChildren();
        resultLinks.hidden = !active;
        for (const article of fullMatches) {
          const link = document.createElement('a');
          link.href = article.dataset.resultUrl || ('#' + article.id);
          link.textContent = article.querySelector('h3').textContent + '：回答全文';
          resultLinks.appendChild(link); resultLinks.appendChild(document.createElement('br'));
        }
      }
      for (const article of supplement) {
        const topics = JSON.parse(article.dataset.topics);
        article.hidden = !!((q && !matches(article.textContent)) || (t && !topics.includes(t)) || (s && article.dataset.status !== s));
        if (!article.hidden) {
          newer++;
          if (active && resultLinks) {
            const link = document.createElement('a'); link.href = '#' + article.id;
            link.textContent = article.querySelector('h3').textContent + '：追加記録';
            resultLinks.appendChild(link); resultLinks.appendChild(document.createElement('br'));
          }
        }
      }
      const shownNames = new Set();
      oldItems.forEach((article, i) => {
        const d = old.find(d => String(d.no) === article.id.replace('ans-', '')) || old[i] || {}, m = municipalities.find(m => m.municipality === d.municipality) || {};
        const tags = (m.usefulTags || []).map(t => t.label);
        article.hidden = !!((q && !matches([d.municipality,d.prefecture,d.body,...tags].join(' '))) || (t && !tags.includes(t)) || (s && s !== '従来公開本文'));
        if (!article.hidden) {
          legacy++; shownNames.add(d.municipality);
          if (active && resultLinks) {
            const link = document.createElement('a'); link.href = '#' + article.id;
            link.textContent = d.municipality + '：回答全文';
            resultLinks.appendChild(link); resultLinks.appendChild(document.createElement('br'));
          }
        }
      });
      for (const a of document.querySelectorAll('.muni-link')) a.parentElement.hidden = !shownNames.has(a.textContent.replace(/\d+件$/, ''));
      for (const section of document.querySelectorAll('.prefecture-group,.region-block')) section.hidden = ![...section.querySelectorAll('.muni-link')].some(a => !a.parentElement.hidden);
      for (const section of document.querySelectorAll('.type-section')) section.hidden = ![...section.querySelectorAll('.response-item')].some(a => !a.hidden);
      for (const section of document.querySelectorAll('.response-trends-section,.dataset-scope-section,.map-section')) section.hidden = active;
      document.getElementById('board-query-status').textContent = '追補 ' + newer + '件 ／ 従来公開本文 ' + legacy + '件 ／ 追加公開本文 ' + fullCount + '件（資料区分別の表示件数）';
      document.getElementById('board-query-empty').hidden = newer + legacy + fullCount > 0;
      if (resultLinks) resultLinks.hidden = !active || newer + legacy + fullCount === 0;
      const latest = document.querySelector('.response-latest'); if (latest) latest.hidden = active;
      const params = new URLSearchParams(location.search);
      for (const [key,value] of [['boardQuery',query.value],['boardTopic',t],['boardStatus',s]]) value ? params.set(key,value) : params.delete(key);
      history.replaceState(null,'',location.pathname + (params.size ? '?' + params : '') + location.hash);
    }
    const params = new URLSearchParams(location.search);
    query.value = params.get('boardQuery') || ''; topic.value = params.get('boardTopic') || ''; status.value = params.get('boardStatus') || '';
    form.addEventListener('submit', e => { e.preventDefault(); update(); document.getElementById('board-query-status').scrollIntoView({block:'start'}); });
    form.addEventListener('input', update);
    form.addEventListener('reset', event => {
      event.preventDefault();
      query.value = ''; topic.value = ''; status.value = '';
      if (oldSearch) oldSearch.value = '';
      update();
    });
    // The older municipality field delegates to the shared query rather than filtering a second, inconsistent result set.
    if (oldSearch) oldSearch.addEventListener('input', () => { query.value = oldSearch.value; update(); });
    document.getElementById('board-retry')?.addEventListener('click',()=>{form.reset();query.focus();});
    update();
    reveal(location.hash);
  }
  document.addEventListener('DOMContentLoaded', init);
})();
