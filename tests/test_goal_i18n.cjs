const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../static/i18n.js'),'utf8');
for(const lang of ['en','nl']){
  const select={value:'',addEventListener(){}};
  const item={dataset:{i18n:'Goal history'},textContent:''};
  const doc={documentElement:{},querySelectorAll:s=>s==='[data-i18n]'?[item]:[],getElementById:()=>select};
  const ctx=vm.createContext({document:doc,location:{pathname:'/'},localStorage:{getItem:()=>lang}});
  vm.runInContext(source,ctx);
  assert.equal(doc.documentElement.lang,lang);
  assert.equal(select.value,lang);
  assert.equal(item.textContent,lang==='nl'?'Doelgeschiedenis':'Goal history');
  assert.equal(vm.runInContext("t('Estimated target date: ')",ctx),lang==='nl'?'Geschatte datum waarop het doel wordt bereikt: ':'Estimated target date: ');
  const html=fs.readFileSync(require('node:path').join(__dirname,'../static/index.html'),'utf8');
  for(const key of ['Body composition analysis','Measurement note (optional)','Weekly report','Calorie calculator','Analysis period','Maintenance energy estimate'])assert(vm.runInContext('Object.hasOwn(translations.nl,'+JSON.stringify(key)+')',ctx),key);
  const block=html.slice(html.indexOf('function goalProgress('),html.indexOf('function render(){'));
  for(const [,key] of block.matchAll(/\bt\('([^']+)'\)/g))assert(vm.runInContext('Object.hasOwn(translations.nl,'+JSON.stringify(key)+')',ctx),key);
}
console.log('PASS: centralized English/Dutch goals dictionary and dashboard labels.');
