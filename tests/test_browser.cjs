// Integration test: npm install --no-save playwright; start Flask on localhost.
if(process.env.TRACKER_DISPOSABLE_TEST!=='1')throw Error('Use a disposable test instance; this test writes sample measurements.');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const URL_BASE=process.env.TRACKER_TEST_URL||'http://127.0.0.1:8080';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(/Content Security Policy|violates the following|Refused to execute/i.test(m.text()))errors.push(m.text());});
 const startup=[];
 page.on('requestfailed',r=>{
   if(r.resourceType()==='script')startup.push([new URL(r.url()).pathname,r.failure()?.errorText]);
 });
 page.on('response',r=>{
   if(r.request().resourceType()==='script'&&r.status()>=400)startup.push([new URL(r.url()).pathname,r.status()]);
 });
 await page.goto(URL_BASE);
 try{
   await page.locator('#syncPassword').waitFor({state:'visible'});
 }catch(error){
   const state=await page.evaluate(()=>({online:navigator.onLine,status:document.querySelector('#syncStatus')?.textContent}));
   console.error('Login form did not appear',{state,startup,errors});
   throw error;
 }
 await page.locator('#syncPassword').fill(process.env.TRACKER_PASSWORD);
 await page.locator('#syncLogin button').click();
 await page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.startsWith('Synced'));
 const diagnostics=await page.evaluate(async()=>{const r=await fetch('/api/status');return {status:r.status,data:await r.json(),requestId:r.headers.get('X-Request-ID')};});
 assert.equal(diagnostics.status,200);assert.match(diagnostics.data.version,/^\d+\.\d+\.\d+$/);assert.equal(diagnostics.data.database,'ready');assert.match(diagnostics.requestId,/^[a-f0-9]{32}$/);
 await page.locator('.diagnostics:has(#diagnosticsRefresh) summary').click();await page.locator('#diagnosticsRefresh').click();
 await page.waitForFunction(()=>document.querySelector('#diagnosticsResult').textContent.includes('Database readiness'));
 assert.ok((await page.locator('#diagnosticsResult').innerText()).includes(diagnostics.data.version));
 assert.ok((await page.locator('.app-credit').innerText()).startsWith('v'+diagnostics.data.version+' ·'));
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
 assert.equal(await page.locator('.goal-ring').count(),2);
 assert.equal(await page.locator('#heatmap .logged').count(),5);
 // Try the example with real fixture data and an authenticated session.
 await page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.startsWith('Synced'));
 const personal=await page.evaluate(()=>({...localStorage}));
 const server=await (await page.request.get(URL_BASE+'/api/sync')).json();
 const demoRequests=[];
 function trackDemo(request){
   if(new URL(request.url()).pathname.startsWith('/api/'))demoRequests.push(request.url());
 }
 page.on('request',trackDemo);
 await page.click('#tryExample');
 await page.locator('#exampleBanner').waitFor();
 assert.equal(await page.isVisible('#syncPanel'),false);
 assert.equal(await page.inputValue('#indicatorSex'),'female');
 assert.equal(await page.inputValue('#energySex'),'female');
 assert.equal(await page.innerText('#weightValue'),'65.0');
 assert.match(await page.innerText('#weightChange'),/-7\.0/);
 assert.equal(await page.inputValue('#goalWeight'),'65');
 assert.ok(await page.locator('#history tr').count()>60);
 await page.fill('#height','170');
 await page.click('#heightForm button');
 assert.equal(await page.evaluate(()=>state.height),170);
 await page.selectOption('#themeSelect','dark');
 await page.uncheck('#indicatorEnabled');
 page.once('dialog',d=>d.accept());
 await page.locator('#history tr').first().getByRole('button',{name:'Delete'}).click();
 assert.equal(await page.locator('#recoveryList .recovery-row').count(),1);
 assert.deepEqual(await page.evaluate(()=>({...localStorage})),personal);
 await context.setOffline(true);
 await page.reload();
 await page.locator('#exampleBanner').waitFor();
 assert.equal(await page.inputValue('#height'),'166');
 assert.equal(await page.locator('#recoveryList .recovery-row').count(),0);
 await page.selectOption('#languageSelect','de');
 await page.waitForFunction(()=>document.documentElement.lang==='de');
 await page.locator('#exampleBanner').waitFor();
 assert.deepEqual(await page.evaluate(()=>({...localStorage})),personal);
 assert.deepEqual(demoRequests,[]);
 page.off('request',trackDemo);
 await page.click('#exitExample');
 await page.locator('#syncPanel').waitFor();
 assert.equal(await page.inputValue('#languageSelect'),'en');
 assert.equal(await page.locator('#history tr').count(),5);
 await context.setOffline(false);
 await page.waitForFunction(()=>document.querySelector('#syncStatus').textContent.startsWith('Synced'));
 assert.deepEqual(await (await page.request.get(URL_BASE+'/api/sync')).json(),server);
 console.log('PASS: example edits, recovery and preferences isolated from personal records and server sync.');
 assert.equal(await page.locator('#indicatorBody').isVisible(),false);
 await page.check('#indicatorEnabled');
 assert.match(await page.innerText('#indicator-fat'),/Choose a body fat reference/);
 assert.match(await page.innerText('#indicator-ratio'),/No readings yet/);
 await page.selectOption('#indicatorSex','male');
 await page.fill('#indicatorAge','68');
 await page.locator('#indicatorAge').blur();
 assert.match(await page.innerText('#indicatorAdvice'),/65 or older/);
 assert.match(await page.innerText('#indicator-fat'),/Average/);
 assert.match(await page.innerText('#indicator-fat'),/-2 pp/);
 const bmiHistory=page.locator('#indicator-bmi details').filter({hasText:'Classification changes'});
 await bmiHistory.locator('summary').click();
 // The toggle event populates the list asynchronously after the click.
 const bmiChange=bmiHistory.getByRole('listitem');
 await bmiChange.waitFor({state:'visible'});
 assert.match(await bmiChange.innerText(),/Overweight → Healthy weight/);
 await page.click('[data-metric="bmi"]');
 assert.match(await page.innerText('#indicatorLegend'),/Overweight/);
 await page.uncheck('#indicatorEnabled');
 assert.equal(await page.isVisible('#indicatorLegend'),false);
 await page.check('#indicatorEnabled');
 await page.click('[data-metric="weight"]');
 for(const [width,height] of [[1440,900],[768,1024],[390,844]]){
   await page.setViewportSize({width,height});
   await page.locator('.layout-editor summary').click();
   await page.locator('#cardOrder button').nth(1).click();
   assert.equal(await page.locator('#dashboardCards > :first-child').getAttribute('id'),'stat-bmi');
   await page.locator('#cardOrder button').nth(1).click();
   await page.locator('.layout-editor summary').click();
   await page.locator('#range').selectOption('30');
   await page.locator('#view-in').click();
   const end=await page.locator('#chartTo').inputValue();
   await page.locator('#view-back').click();
   assert.ok((await page.locator('#chartTo').inputValue())<end);
   await page.locator('#view-forward').click();
   assert.equal(await page.locator('#chartTo').inputValue(),end);
   await page.locator('#view-out').click();
   await page.locator('#view-compare').click();
   assert.equal(await page.locator('#advATo').inputValue(),end);
   await page.locator('#compare-week').click();
   await page.locator('#compare-month').click();
   assert.equal(await page.locator('#advAFrom').inputValue(),end.slice(0,7)+'-01');
   assert.ok(await page.evaluate(()=>['#heatmap','#chartTools','#dashboardCards','#indicatorCards','#indicator-ratio'].every(s=>{
     const r=document.querySelector(s).getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;
   })), 'Dashboard overflow at '+width);
   console.log('PASS: dashboard at '+width+'px');
 }
 await page.locator('.layout-editor summary').click();
 await page.locator('#cardOrder .layout-row').nth(0).dragTo(page.locator('#cardOrder .layout-row').nth(1));
 await page.reload();
 await page.waitForFunction(()=>document.querySelectorAll('.goal-chart').length===2);
 assert.equal(await page.locator('#dashboardCards > :first-child').getAttribute('id'),'stat-bmi');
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
 assert.equal(await page.inputValue('#indicatorAge'),'68');
 assert.match(await page.innerText('#indicator-fat'),/Gemiddelde/);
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
 // New personalization controls remain available offline, including reset.
 await context.setOffline(true);
 await page.locator('#unitsSelect').selectOption('imperial');
 assert.equal(await page.locator('#unit-weight').innerText(),'lb');
 assert.match(await page.locator('#weightValue').innerText(),/175.7/);
 assert.equal(await page.locator('#goalWeight').inputValue(),'169.76');
 await page.locator('#goalsForm button').click();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('weightBodyTracker.v1')).goalHistory.length),2);
 await page.locator('#pref-cards-bmi').uncheck();
 await page.locator('#pref-panels-calendar').uncheck();
 await page.locator('[data-metric="fat"]').click();
 await page.locator('#range').selectOption('90');
 await page.locator('#aggregation').selectOption('weekly');
 await page.locator('#pref-markers').uncheck();
 await page.locator('#pref-goal').uncheck();
 await page.reload();
 assert.equal(await page.locator('#unitsSelect').inputValue(),'imperial');
 assert.equal(await page.locator('#stat-bmi').isVisible(),false);
 assert.equal(await page.locator('#panel-calendar').isVisible(),false);
 assert.equal(await page.locator('[data-metric="fat"]').getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#aggregation').inputValue(),'weekly');
 assert.equal(await page.locator('#range').inputValue(),'90');
 assert.equal(await page.locator('#pref-markers').isChecked(),false);
 assert.equal(await page.locator('#goalLegend').isVisible(),false);
 assert.match(await page.locator('#personalization').innerText(),/Personalisatie/);
 // Changing units and resetting preferences must not change the stored measurement.
 await page.locator('#prefReset').click();
 assert.equal(await page.locator('#dashboardCards > :first-child').getAttribute('id'),'stat-weight');
 assert.equal(await page.locator('#unitsSelect').inputValue(),'metric');
 assert.equal(await page.locator('#stat-bmi').isVisible(),true);
 assert.equal(await page.locator('#panel-calendar').isVisible(),true);
 const entry=await page.evaluate(()=>JSON.parse(localStorage.getItem('weightBodyTracker.v1')).entries.find(e=>e.note==='Wandeling <test> 🌷'));
 assert.equal(entry.weight,79.7);
 await page.locator('.diagnostics:has(#diagnosticsRefresh) summary').click();await page.locator('#diagnosticsRefresh').click();
 await page.waitForFunction(()=>/Offline · serverdiagnostiek niet beschikbaar|Serverdiagnostiek kon niet worden opgehaald/.test(document.querySelector('#diagnosticsResult').textContent));
 // v1.5: localized multi-metric charts, custom dates and all three offline PDF periods.
 const dateOffset=async n=>page.evaluate(n=>{const d=new Date();d.setDate(d.getDate()+n);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');},n);
 const yesterday=await dateOffset(-1),today=await dateOffset(0),start=await dateOffset(-22);
 await page.locator('#advAFrom').fill(start);await page.locator('#advATo').fill(today);
 await page.locator('#advancedWindow').selectOption('90');
 assert.match(await page.locator('#advancedComparison').innerText(),/Meetconsistentie/);
 assert.equal(await page.locator('#advancedTrends svg').count(),2);
 assert.match(await page.locator('#goalEvaluation').innerText(),/Plan vervangen/);
 await page.locator('#range').selectOption('custom');await page.locator('#chartFrom').fill(start);await page.locator('#chartTo').fill(today);
 await page.locator('#aggregation').selectOption('rolling30');
 assert.match(await page.locator('#chartLabel').innerText(),/30 dagen/);
 assert.equal(await page.isChecked('#indicatorEnabled'),false);
 assert.equal(await page.evaluate(()=>indicatorReport({from:'2000-01-01',to:'2100-01-01'})),null);
 await page.check('#indicatorEnabled');
 await page.selectOption('#indicatorSex','female');
 assert.match(await page.innerText('#indicator-fat'),/Fitness/);
 for(const kind of ['week','month','year']){
   await page.locator('#pdfKind').selectOption(kind);
   const promise=page.waitForEvent('download');await page.locator('#pdfDownload').click();const pdf=await promise;
   assert.match(pdf.suggestedFilename(),/weight-tracker-.*\.pdf$/);
   const bytes=await require('node:fs/promises').readFile(await pdf.path());assert.equal(bytes.subarray(0,8).toString(),'%PDF-1.4');assert.match(bytes.toString('latin1'),/%%EOF/);
   assert.ok(bytes.includes(Buffer.from('Indicatoren voor volwassenen').toString('hex')));
   assert.ok(bytes.includes(Buffer.from('Fitness').toString('hex')));
   if(process.env.TRACKER_PDF_TEST_DIR)await require('node:fs/promises').writeFile(require('node:path').join(process.env.TRACKER_PDF_TEST_DIR,kind+'.pdf'),bytes);
 }
 // Preview duplicate and new rows; no server or database mutation until Apply.
 const csv='date,weight_kg,body_fat_pct,waist_cm,note\n'+today+',80,20,90,duplicate\n'+yesterday+',88,24,98,"CSV-notitie, test"\n';
 await page.locator('#csvImportFile').setInputFiles({name:'measurements.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
 await page.waitForFunction(()=>document.querySelector('#csvPreview').textContent.includes('Nieuwe rijen: 1'));
 assert.match(await page.locator('#csvPreview').innerText(),/Bestaande datums gevonden: 1/);
 assert.match(await page.locator('#csvPreview').innerText(),/Mogelijk ongebruikelijke wijzigingen/);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('weightBodyTracker.v1')).entries.some(e=>e.note==='CSV-notitie, test')),false);
 page.once('dialog',d=>d.accept());await page.locator('#csvApply').click();
 assert.match(await page.locator('#history').innerText(),/CSV-notitie, test/);
 assert.match(await page.locator('#qualityResult').innerText(),/Controleer deze metingen/);
 assert.equal(await page.locator('#advancedTrends svg').count(),3);
 assert.match(await page.innerText('#indicator-ratio'),/Verhoogde hoeveelheid buikvet/);
 await page.click('[data-metric="ratio"]');
 assert.match(await page.innerText('#indicatorLegend'),/Verhoogde hoeveelheid buikvet/);
 const indicatorRows=await page.evaluate(([from,to])=>indicatorReport({from,to}).rows,[yesterday,today]);
 assert.equal(indicatorRows.length,3);
 assert.equal(indicatorRows[2][4],'Verhoogde hoeveelheid buikvet');
 console.log('PASS: adult indicator cards, range shading, category history and localized PDF reports.');
 await context.setOffline(false);await page.locator('#syncNow').click();
 await page.waitForFunction(async()=>{const r=await fetch('/api/sync');return r.ok&&(await r.json()).state.entries.some(e=>e.note==='CSV-notitie, test');});
 // Delete synchronizes; recovery persists through an offline reload and re-syncs as a normal new record.
 await page.locator('#history tr').filter({hasText:'CSV-notitie, test'}).getByRole('button',{name:'Verwijderen'}).click({trial:true});
 page.once('dialog',d=>d.accept());await page.locator('#history tr').filter({hasText:'CSV-notitie, test'}).getByRole('button',{name:'Verwijderen'}).click();
 assert.equal(await page.locator('#undoDelete').isVisible(),true);
 await page.locator('#syncNow').click();
 await page.waitForFunction(async()=>{const r=await fetch('/api/sync');return r.ok&&!(await r.json()).state.entries.some(e=>e.note==='CSV-notitie, test');});
 await context.setOffline(true);await page.reload();
 const recovery=page.locator('#recoveryList .recovery-row').filter({hasText:'CSV-notitie, test'});
 await recovery.getByRole('button',{name:'Meting herstellen'}).click();
 assert.match(await page.locator('#history').innerText(),/CSV-notitie, test/);
 await context.setOffline(false);await page.locator('#syncNow').click();
 await page.waitForFunction(async()=>{const r=await fetch('/api/sync');return r.ok&&(await r.json()).state.entries.some(e=>e.note==='CSV-notitie, test');});
 // Switch languages with the network disabled and check exported text and fonts.
 await context.setOffline(true);
 for(const [lang,save,heading,weekly] of [
   ['de','Messung speichern','Körperzusammensetzung und Gesundheitswerte','Wochenbericht'],
   ['es','Guardar medición','Composición corporal e indicadores de salud','Informe semanal'],
   ['fr','Enregistrer la mesure','Composition corporelle et indicateurs de santé','Rapport hebdomadaire'],
   ['pt-PT','Guardar medição','Composição corporal e indicadores de saúde','Relatório semanal'],
   ['zh-Hans','保存记录','身体成分与健康指标','每周报告'],
   ['yue-Hant-HK','儲存紀錄','身體成分與健康指標','每週報告']
 ]){
   await page.selectOption('#languageSelect',lang);
   await page.waitForFunction(l=>document.documentElement.lang===l,lang);
   await page.reload();
   assert.equal(await page.inputValue('#languageSelect'),lang);
   assert.equal(await page.innerText('#saveButton'),save);
   assert.equal(await page.innerText('#indicators h2'),heading);
   assert.match(await page.innerText('#history'),/Wandeling <test>/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),lang+' overflow');
   const textDownload=page.waitForEvent('download');
   await page.click('#reportDownload');
   const fs=require('node:fs/promises');
   const text=await fs.readFile(await (await textDownload).path(),'utf8');
   assert.ok(text.includes(weekly));
   const pdfDownload=page.waitForEvent('download');
   await page.click('#pdfDownload');
   const pdf=await fs.readFile(await (await pdfDownload).path());
   if(lang==='zh-Hans'||lang==='yue-Hant-HK')assert.ok(pdf.includes('/FontFile2')&&pdf.includes('/ToUnicode'));
   else {
     const label=await page.evaluate(()=>t('Measurement'));
     assert.ok(pdf.includes(Buffer.from(label,'latin1').toString('hex')),lang+' PDF label');
   }
   if(process.env.TRACKER_PDF_TEST_DIR)await fs.writeFile(require('node:path').join(process.env.TRACKER_PDF_TEST_DIR,lang+'.pdf'),pdf);
   console.log('PASS: offline language persistence, measurements, text and PDF exports in '+lang);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS: real mobile Chromium, English and Dutch charts, goal history, composition, calorie calculator, localized weekly report, offline notes, save/reload and resync, offline personalization, imperial units, reset, CSP-compatible modules, server diagnostics, custom dates/rolling charts, three offline PDF downloads, CSV preview, data quality, synchronized deletion and offline recovery.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
