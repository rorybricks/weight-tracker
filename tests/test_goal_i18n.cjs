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
  for(const key of ['Server diagnostics','Refresh status','Server version','Database readiness','Ready','Unavailable','Maintenance mode','Enabled','Disabled','Daily backup','Snapshot found','No snapshot found','Latest daily backup date','Sign in to view server diagnostics.','Could not retrieve server diagnostics.','Checking server status…','Offline · server diagnostics unavailable.'])assert(vm.runInContext('Object.hasOwn(translations.nl,'+JSON.stringify(key)+')',ctx),key);
  const newPanels=html.slice(html.indexOf('id="panel-advanced"'),html.indexOf('id="panel-weekly"'))+html.slice(html.indexOf('id="dataManagement"'),html.indexOf('id="personalization"'));
  for(const [,key] of newPanels.matchAll(/data-i18n="([^"]+)"/g))assert(vm.runInContext('Object.hasOwn(translations.nl,'+JSON.stringify(key)+')',ctx),key);
  const advanced=fs.readFileSync(require('node:path').join(__dirname,'../static/advanced-ui.js'),'utf8');
  for(const [,key] of advanced.matchAll(/\bt\('([^']+)'\)/g))assert(vm.runInContext('Object.hasOwn(translations.nl,'+JSON.stringify(key)+')',ctx),key);
  const preferences=html.slice(html.indexOf('id="personalization"'),html.indexOf('<section class="card settings">'));
  for(const [,key] of preferences.matchAll(/data-i18n="([^"]+)"/g))assert(vm.runInContext('Object.hasOwn(translations.nl,'+JSON.stringify(key)+')',ctx),key);
  for(const key of ['Weight (lb)','Height (in)','Waist (in)','Fat mass (lb)','Fat-free mass (lb)','Avg weight (lb)','Avg waist (in)','Avg fat mass (lb)','Avg fat-free mass (lb)','Server maintenance · changes saved locally; synchronization will resume when available.'])assert(vm.runInContext('Object.hasOwn(translations.nl,'+JSON.stringify(key)+')',ctx),key);
  const js=fs.readFileSync(require('node:path').join(__dirname,'../static/tracker-views.js'),'utf8');
  const block=js.slice(js.indexOf('function goalProgress('),js.length);
  for(const [,key] of block.matchAll(/\bt\('([^']+)'\)/g))assert(vm.runInContext('Object.hasOwn(translations.nl,'+JSON.stringify(key)+')',ctx),key);
}
console.log('PASS: centralized English/Dutch goals dictionary and dashboard labels.');
