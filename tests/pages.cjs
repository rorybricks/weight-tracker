'use strict';
// Serve the exact Pages artifact under a project path, isolated from the repo.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]);
const prefix='/weight-tracker/';
const types={'.html':'text/html; charset=utf-8','.webmanifest':'application/manifest+json',
  '.js':'text/javascript; charset=utf-8','.css':'text/css','.png':'image/png'};
const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const name=pathname.slice(prefix.length)||'index.html';
  const type=types[path.extname(name)];
  if(req.method!=='GET'||!pathname.startsWith(prefix)||!type||name.includes('..')||name.startsWith('/')){
    res.writeHead(404).end();return;
  }
  try{
    const body=await fs.readFile(path.join(root,name));
    res.writeHead(200,{'Content-Type':type}).end(body);
  }catch{res.writeHead(404).end();}
});

(async()=>{
  const files=await fs.readdir(root,{recursive:true});
  assert.ok(files.every(f=>f==='icons'||f==='.nojekyll'||types[path.extname(f)]));
  for(const name of ['sync.js','diagnostics.js','passkeys.js'])assert.ok(!files.includes(name));
  const html=await fs.readFile(path.join(root,'index.html'),'utf8');
  assert.doesNotMatch(html,/__TRACKER_VERSION__|__PASSKEYS__|syncPassword|diagnosticsRefresh/);
  const browser=await chromium.launch({args:['--no-sandbox']});
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const url='http://127.0.0.1:'+server.address().port+prefix;
    const context=await browser.newContext({viewport:{width:390,height:844}});
    const page=await context.newPage(),errors=[];
    page.setDefaultTimeout(8000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(/Content Security Policy/i.test(m.text()))errors.push(m.text());});
    context.on('request',req=>{
      if(!req.url().startsWith(url)||req.url().includes('/api/'))errors.push(req.url());
    });
    await page.goto(url);
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
    assert.equal(await page.evaluate(async()=> (await navigator.serviceWorker.ready).scope),url);
    assert.match(await page.innerText('#syncPanel'),/Saved in this browser only/);
    assert.equal(await page.isVisible('#backupReminder'),false);
    await page.fill('#entryWeight','74.5');
    await page.fill('#entryNote','Offline fixture');
    await page.click('#saveButton');
    await page.locator('#backupReminder').waitFor();
    const download=page.waitForEvent('download');
    await page.click('#localBackup');
    const data=await fs.readFile(await (await download).path());
    assert.equal(JSON.parse(data).entries[0].weight,74.5);
    assert.equal(await page.isVisible('#backupReminder'),false);
    await context.setOffline(true);
    await page.reload();
    assert.match(await page.innerText('#history'),/Offline fixture/);
    assert.equal(await page.isVisible('#backupReminder'),false);
    await page.click('#tryExample');
    await page.locator('#exampleBanner').waitFor();
    await page.locator('#weightValue').filter({hasText:'65.0'}).waitFor();
    assert.equal(await page.innerText('#weightValue'),'65.0');
    await page.click('#exitExample');
    await page.locator('#localBackup').waitFor();
    await page.locator('#history .measurement-note').waitFor();
    assert.match(await page.innerText('#history'),/Offline fixture/);
    await page.evaluate(()=>localStorage.setItem(KEY+'.backup',JSON.stringify({last:Date.now()-8*86400000,dirty:false})));
    await page.reload();
    page.once('dialog',d=>d.accept());
    await page.locator('#history').getByRole('button',{name:'Delete'}).click();
    await page.locator('#backupReminder').waitFor();
    assert.doesNotMatch(await page.innerText('#history'),/Offline fixture/);
    let prompt;
    page.once('dialog',d=>{prompt=d.message();return d.accept();});
    await page.setInputFiles('#importFile',{name:'restore.json',mimeType:'application/json',buffer:data});
    await page.getByText('Backup imported successfully.').waitFor();
    assert.doesNotMatch(prompt,/server/i);
    assert.match(await page.innerText('#history'),/Offline fixture/);
    for(const lang of ['nl','de','es','fr','pt-PT','zh-Hans','yue-Hant-HK']){
      await page.selectOption('#languageSelect',lang);
      await page.waitForFunction(l=>document.documentElement.lang===l,lang);
      await page.locator('#localBackup').waitFor();
      await page.locator('#history .measurement-note').waitFor();
      assert.equal(await page.evaluate(()=>[...document.querySelectorAll('#syncPanel [data-i18n]')].every(el=>translations[language][el.dataset.i18n])),true);
      assert.match(await page.innerText('#history'),/Offline fixture/);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: Pages project path, offline storage, backup reminder, export, restore, Sofia, eight languages and zero API requests.');
  }finally{server.close();await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
