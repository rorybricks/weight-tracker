// Optional integration test: npm install --no-save playwright; start Flask on localhost.
if(process.env.TRACKER_DISPOSABLE_TEST!=='1')throw Error('Use a disposable test instance; this test writes sample measurements.');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const URL_BASE=process.env.TRACKER_TEST_URL||'http://127.0.0.1:8080';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(URL_BASE);await page.locator('#syncPassword').fill(process.env.TRACKER_PASSWORD);await page.locator('#syncLogin button').click();
 await page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.startsWith('Synced'));
 const seed=await page.evaluate(async()=>{
  const base=(await (await fetch('/api/sync')).json());
  const date=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
  const goals={weight:76,fat:18,waist:null,targetDate:date(90)},id='1'.repeat(32);
  const record={id,startDate:date(-22),goals,baseline:{weight:82,fat:24,waist:null}};
  const entries=[-22,-17,-12,-7,-2].map((n,i)=>({date:date(n),weight:82-i*.5,fat:24-i*.5,waist:null}));
  const state={...base.state,goals,goalPlanId:id,goalHistory:[record],entries};
  return (await fetch('/api/sync',{method:'PUT',headers:{'X-Tracker-Request':'1','Content-Type':'application/json'},body:JSON.stringify({...base,request_id:'2'.repeat(32),state})})).status;
 });assert.equal(seed,200);
 await page.reload();await page.waitForFunction(()=>document.querySelectorAll('.goal-chart').length===2);
 assert.match(await page.locator('#goalProgress').innerText(),/Estimated target date/);
 assert.equal(await page.locator('.goal-milestones .met').count(),2);
 await page.locator('summary').filter({hasText:'Goal history'}).click();assert.match(await page.locator('#goalHistory').innerText(),/Current plan/);
 assert.match(await page.locator('#compositionResult').innerText(),/Paired readings: 5/);
 await page.locator('#reportDate').fill(await page.evaluate(()=>new Date(Date.now()-2*86400000).toISOString().slice(0,10)));
 assert.match(await page.locator('#reportResult').innerText(),/Recorded days: [1-7]\/7/);
 await page.locator('#energyAge').fill('42');await page.locator('#energySex').selectOption('male');await page.locator('#energyActivity').selectOption('1.4');
 await page.locator('#energyHeight').fill('180');await page.locator('#energyWeight').fill('80');
 await page.locator('#energyForm button[type=submit]').click();
 assert.match(await page.locator('#energyResult').innerText(),/2,410 kcal\/day/);
 // Ensure the service worker is active before going offline.
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
 await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 await context.setOffline(true);
 await page.locator('#languageSelect').selectOption('nl');await page.waitForFunction(()=>document.documentElement.lang==='nl');
 await page.waitForFunction(()=>document.querySelectorAll('.goal-chart').length===2);
 assert.match(await page.locator('#goalProgress').innerText(),/Geschatte datum/);
 assert.equal(await page.locator('#goalWeight').inputValue(),'76');
 assert.match(await page.locator('#compositionResult').innerText(),/Gecombineerde metingen: 5/);
 await page.locator('#entryWeight').fill('79.7');await page.locator('#entryFat').fill('23.1');
 await page.locator('#entryNote').fill('Wandeling <test> 🌷');
 await page.locator('#saveButton').click();
 assert.match(await page.locator('#history').innerText(),/Wandeling <test> 🌷/);
 assert.match(await page.locator('#reportResult').innerText(),/Wandeling <test> 🌷/);
 const saved=page.waitForEvent('download');await page.locator('#reportDownload').click();const report=await saved;
 assert.match(report.suggestedFilename(),/weight-tracker-report-.*\.txt$/);
 const buf=await require('node:fs/promises').readFile(await report.path(),'utf8');assert.match(buf,/Weekrapport/);assert.match(buf,/Wandeling <test> 🌷/);
 await page.locator('#goalWeight').fill('77');await page.locator('#goalsForm button').click();
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('weightBodyTracker.v1')).goalHistory.length===2);
 await page.reload();assert.equal(await page.locator('#goalWeight').inputValue(),'77');
 await context.setOffline(false);await page.locator('#syncNow').click();
 await page.waitForFunction(async()=>{const r=await fetch('/api/sync');if(!r.ok)return false;const state=(await r.json()).state;return state.goalHistory.length===2&&state.entries.some(e=>e.note==='Wandeling <test> 🌷');});
 assert.deepEqual(errors,[]);
 console.log('PASS: real mobile Chromium, English and Dutch charts, goal history, composition, calorie calculator, localized weekly report, offline notes, save/reload and resync.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
