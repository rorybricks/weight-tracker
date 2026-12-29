// Exercise a real WebAuthn ceremony using a disposable Chromium authenticator.
'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url=process.env.TRACKER_TEST_URL;
if(process.env.TRACKER_DISPOSABLE_TEST!=='1'||new URL(url).hostname!=='localhost'){
  throw Error('Run with scripts/browser-test.sh on a disposable localhost container.');
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(12000);
    page.on('pageerror',error=>console.error(error.message));
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{
      protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,
      isUserVerified:true,automaticPresenceSimulation:true
    }});
    const password=process.env.TRACKER_PASSWORD;
    await page.goto(url);
    await page.fill('#syncPassword',password);
    await page.click('#syncLogin button');
    await page.click('#passkeyManager summary');
    await page.getByText('No passkeys registered.').waitFor();
    await page.fill('#keyName','Test device');
    await page.fill('#keyPassword',password);
    await page.click('#keyAdd');
    await page.waitForFunction(()=>document.querySelector('#passkeyMessage').textContent!=='');
    assert.equal(await page.innerText('#passkeyMessage'),'Passkey added.');
    await page.locator('.key-row').waitFor();
    await page.click('#syncLogout');
    await page.click('#passkeyLogin');
    await page.waitForFunction(()=>!document.querySelector('#syncLogout').hidden ||
      document.querySelector('#passkeyMessage').textContent!=='');
    assert.equal(await page.textContent('#passkeyMessage'),'');
    assert.equal((await page.request.get(url+'/api/status')).status(),200);
    const other=await browser.newContext({storageState:{cookies:await page.context().cookies(),origins:[]}});
    assert.equal((await other.request.get(url+'/api/status')).status(),200);
    await page.click('#passkeyManager summary');
    await page.fill('#keyPassword',password);
    page.once('dialog',dialog=>dialog.accept());
    await page.click('.key-row button');
    await page.getByText('Passkey removed.').waitFor();
    assert.equal((await other.request.get(url+'/api/status')).status(),401);
    await other.close();
    await page.click('#syncLogout');
    await page.click('#passkeyLogin');
    await page.getByText('Passkey sign-in failed').waitFor();
    assert.equal((await page.request.get(url+'/api/status')).status(),401);
    await page.fill('#syncPassword',password);
    await page.click('#syncLogin button');
    await page.locator('#syncLogout').waitFor();
    console.log('PASS: passkey enrollment, login, revocation, session invalidation and password fallback.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
