// Synthetic records only. No user profile or production workspace.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from '/Users/peter/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({acceptDownloads:true});
page.setDefaultTimeout(8000);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
const original=Buffer.from('Hz,SPL\n123,45\n');
const raw={name:'fixture.csv',mimeType:'text/csv',buffer:original};
const image={name:'test.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')};
try{
  await page.goto(new URL('../dist/CRY7574 Hearing Aid Box Measurement Manage Software.html',import.meta.url).href);
  await page.waitForFunction(()=>window.WorkspaceApp?.getState());
  const movie=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');const stream=canvas.captureStream(10);
    const rec=new MediaRecorder(stream,{mimeType:'video/webm'});const chunks=[];
    rec.ondataavailable=e=>chunks.push(e.data);
    const done=new Promise(resolve=>rec.onstop=resolve);
    rec.start();canvas.getContext('2d').fillRect(0,0,3,3);
    await new Promise(resolve=>setTimeout(resolve,300));rec.stop();await done;
    stream.getTracks().forEach(t=>t.stop());return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  async function start(name){
    await page.fill('#dailyForm [name=date]','2026-10-10');
    await page.fill('#dailyForm [name=tester]',name);
    await page.fill('#dailyForm [name=title]','Synthetic <test>');
    await page.setInputFiles('#dailyInput',raw);
  }
  await page.click('#openDaily');await start('甲');
  await page.setInputFiles('#dailyInput',[image,{name:'video.webm',mimeType:'video/webm',buffer:Buffer.from(movie)}]);
  await page.click('#dailySave');
  await page.waitForSelector('#dailyRows .daily-card h3');
  assert.equal(await page.locator('.daily-card .daily-file').count(),3);
  for(const tag of ['img','video']){
    await page.locator('.daily-card button',{hasText:'Preview'}).nth(tag==='img'?0:1).click();
    await page.waitForSelector('#dailyPreview '+tag);
    await page.keyboard.press('Escape');
  }
  await page.click('#dailyNew');await start('乙');await page.click('#dailySave');
  await page.waitForFunction(()=>document.querySelectorAll('.daily-card h3').length===2);
  await page.reload();await page.click('#tabDaily');await page.fill('#dailySearch','甲');
  assert.equal(await page.locator('.daily-card h3').count(),1);
  const download=page.waitForEvent('download');await page.locator('.daily-card button',{hasText:'Download'}).first().click();
  assert.deepEqual(await readFile(await (await download).path()),original);
  await page.click('#dailyNew');await start('invalid');await page.setInputFiles('#dailyInput',{...image,buffer:original});
  await page.click('#dailySave');await page.waitForFunction(()=>document.querySelector('#dailyStatus').textContent.includes('not confirmed'));
  assert.equal(await page.evaluate(async()=>(await PortableAPI.request('/api/state')).dailyTests.length),2);
  await page.click('#dailyCancel');
  const backup=page.waitForEvent('download');await page.evaluate(()=>document.querySelector('#exportBackup').click());
  const file=await (await backup).path();
  const saved=JSON.parse(await readFile(file,'utf8'));
  assert.equal(saved.data.dailyTests[0].files[0].contentBase64,original.toString('base64'));
  page.on('dialog',d=>d.accept());
  await Promise.all([page.waitForEvent('load'),page.setInputFiles('#restoreBackupFile',file)]);
  await page.waitForFunction(()=>window.WorkspaceApp?.getState()?.dailyTests.length===2);
  await page.selectOption('#uiLanguage','zh');
  await page.waitForFunction(()=>document.querySelector('#tabDaily').textContent==='每日测试');
  await page.click('#tabDaily');await page.fill('#dailyDate','2026-10-11');
  assert.equal(await page.locator('.daily-card h3').count(),0);
  await page.click('#dailyReset');assert.equal(await page.locator('.daily-card h3').count(),2);
  assert.deepEqual(errors,[]);console.log('PASS daily tests: raw / photo / video, reload, same day, search, exact bytes, atomic rejection, backup restore, Chinese');
}finally{await browser.close();}
