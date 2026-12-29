const vm=require('node:vm'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
const events={},store=new Map(),scope='https://weight.example.nl/',other='other-app',old='weight-tracker-pwa:'+scope+':v0';
let offline=false,html='first app',claimed=false,skipped=false;
const cacheNames=new Map([[other,new Map()],[old,new Map()]]);
const key=x=>typeof x==='string'?x:x.url;
const caches={open:async n=>{if(!cacheNames.has(n))cacheNames.set(n,new Map());const s=cacheNames.get(n);return{addAll:async reqs=>{for(const r of reqs)s.set(key(r),new Response('precache '+key(r)));},put:async(k,v)=>s.set(key(k),v),match:async k=>s.get(key(k))?.clone()};},keys:async()=>[...cacheNames.keys()],delete:async n=>cacheNames.delete(n)};
const self={registration:{scope},clients:{claim:async()=>claimed=true},skipWaiting:async()=>skipped=true,addEventListener:(name,fn)=>events[name]=fn};
const ctx=vm.createContext({self,caches,URL,Request,Response,fetch:async()=>{if(offline)throw Error('offline');return new Response(html,{headers:{'content-type':'text/html'}})},console});
vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'../static/sw.js'),'utf8'),ctx);
async function lifecycle(name){let wait;events[name]({waitUntil:p=>wait=p});await wait;}
async function request(path,method='GET'){let promise;events.fetch({request:new Request(new URL(path,scope),{method}),respondWith:p=>promise=p});return promise?await promise:null;}
await lifecycle('install');assert.equal(skipped,true);assert.equal(cacheNames.get('weight-tracker-pwa:'+scope+':v__TRACKER_VERSION__').size,25);
await lifecycle('activate');assert.equal(claimed,true);assert.equal(cacheNames.has(old),false);assert.equal(cacheNames.has(other),true);
assert.equal(await (await request('/')).text(),'first app');
html='updated HTML';assert.equal(await (await request('/')).text(),'updated HTML');
offline=true;assert.equal(await (await request('/')).text(),'updated HTML');assert.equal(await (await request('/index.html')).text(),'updated HTML');
assert.match(await (await request('/manifest.webmanifest')).text(),/precache/);
assert.match(await (await request('/sync.js')).text(),/precache/);
assert.match(await (await request('/nl.html')).text(),/updated HTML/);
assert.match(await (await request('/i18n.js')).text(),/precache/);
assert.match(await (await request('/goals.js')).text(),/precache/);
assert.match(await (await request('/insights.js')).text(),/precache/);
assert.match(await (await request('/preferences.js')).text(),/precache/);
for(const asset of ['indicators.js','tracker-state.js','tracker-views.js','tracker-chart.js','tracker.js','pwa.js','styles.css','diagnostics.js','advanced.js','advanced-ui.js','pdf-chinese.js','report-pdf.js'])assert.match(await (await request('/'+asset)).text(),/precache/);
assert.equal(await request('/api/sync'),null);assert.equal(await request('/api/sync','PUT'),null);assert.equal(await request('/api/login','POST'),null);
assert.equal(await request('/different-app'),null);assert.equal(await request('https://elsewhere.test/'),null);assert.equal(await request('/','POST'),null);
console.log('PASS: service worker install/activate, isolated cache, online refresh, offline navigation and asset fallback, unrelated requests ignored.');
})().catch(err=>{console.error(err);process.exit(1)});
