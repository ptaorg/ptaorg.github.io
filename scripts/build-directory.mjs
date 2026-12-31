import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const data=p=>JSON.parse(read('data/'+p+'.json'));
const prefs=JSON.parse(read('assets/app.js').match(/const PREFS = (\[.*?\]);/)[1].replaceAll("'",'"'));
const schools=new Map(), groups=new Map(), boards=new Map();
function add(map,key,v){
 if(!map.has(key))map.set(key,[]);
 map.get(key).push(v);
}
for(const m of data('research-map-index').municipalities){
 for(const s of m.schools)schools.set([m.prefecture,m.name,s.name].join('|'),s.url);
}
const records=JSON.parse(read('data/school-record-links.js').split(' = ')[1].trim().replace(/;$/,''));
for(const [pref,city,name,url] of records){
 const key=[pref,city,name].join('|');
 if(!schools.has(key))schools.set(key,url);
}
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
function link(url,label){
 const u=new URL(url,'https://ptaorg.com/');
 if(u.origin!=='https://ptaorg.com')throw Error(url);
 const p=u.pathname.slice(1)+(u.pathname.endsWith('/')?'index.html':'');
 if(!fs.existsSync(new URL('../'+p,import.meta.url)))throw Error(p);
 return '<a href="'+escape(u.pathname+u.search+u.hash)+'">'+escape(label)+'</a>';
}
for(const [key,url] of schools){
 const [pref,city,name]=key.split('|');
 add(groups,pref+' '+city,link(url,name));
}
for(const row of [...data('board-responses').responses,...data('board-responses-additions').responses]){
 const name=row.municipality===row.prefecture?row.municipality:row.municipality.replace(new RegExp('^'+row.prefecture+'(?=.{2,})'),'');
 add(boards,row.prefecture,link(row.url,name+(row.date?' '+row.date.replaceAll('/','-'):'')));
}
function group(map,unit){
 return [...map].sort(([a],[b])=>prefs.indexOf(a.split(' ')[0])-prefs.indexOf(b.split(' ')[0])).map(([label,links])=>
 '<details><summary>'+escape(label)+'（'+links.length+unit+'）</summary><div>'+links.join('')+'</div></details>').join('\n');
}
const block='<!-- directory:start -->\n<section id="directory" class="source-directory"><h2>地域別の資料索引</h2>\n'+
 '<details><summary>学校別資料　'+schools.size+'校</summary>'+group(groups,'校')+'</details>\n'+
 '<details><summary>教育委員会の回答　'+[...boards.values()].flat().length+'件</summary>'+group(boards,'件')+'</details></section>\n<!-- directory:end -->';
const s=read('explore.html');
const out=s.replace(/<!-- directory:start -->[\s\S]*?<!-- directory:end -->/,()=>block);
if(!out.includes(block))throw Error('directory slot missing');
if(process.argv.includes('--check')){if(s!==out)throw Error('Run node scripts/build-directory.mjs');}
else fs.writeFileSync(new URL('../explore.html',import.meta.url),out);
