import fs from 'node:fs';
const read = name => JSON.parse(fs.readFileSync(new URL('../data/'+name+'.json',import.meta.url),'utf8'));
const extra=read('board-responses-additions');
const municipalities=read('research-map-index').municipalities.map(({id,name,prefecture,status,url,catalogUrl,schools})=>
  ({id,name,prefecture,status,url,catalogUrl,schoolCount:schools?.length||0}));
const responses=[...read('board-responses').responses,...extra.responses].map(({no,municipality,prefecture,url,date})=>({no,municipality,prefecture,url,date}));
const pages=[...new Set([...extra.pages,...read('journal-index').articles].map(x=>x.prefecture).filter(Boolean))].map(prefecture=>({prefecture}));
const output=JSON.stringify({map:{municipalities},responses:{responses},journal:{articles:[]},additions:{pages}})+'\n';
const target=new URL('../data/home-index.json',import.meta.url);
if(process.argv.includes('--check')){
  if(fs.readFileSync(target,'utf8')!==output)throw Error('Run node scripts/build-home-index.mjs');
}else fs.writeFileSync(target,output);
