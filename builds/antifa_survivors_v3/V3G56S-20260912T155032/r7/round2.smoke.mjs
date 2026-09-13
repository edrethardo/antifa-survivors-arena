import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const server = spawn('python3', ['-m', 'http.server', '8127', '--bind', '127.0.0.1'], {stdio:'ignore'});
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  await sleep(500);
  const browser = await chromium.launch({headless:true});
  const page = await browser.newPage({viewport:{width:390,height:844}, hasTouch:true});
  const errors=[];
  page.on('pageerror', e=>errors.push(String(e)));
  await page.goto('http://127.0.0.1:8127/index.html?autoplay=1');
  await page.waitForFunction(()=>window.__state?.mode==='running', null, {timeout:2500});
  const start=await page.evaluate(()=>window.__state);
  assert.equal(start.autoplay,true);
  assert.deepEqual(start.weapons,['Baseball bat']);
  assert.equal(start.level,1);
  assert.equal(typeof start.audio.playing,'boolean');
  assert.ok(start.enemies>=0);
  await page.evaluate(()=>{ AF_DEBUG.spawnNear(8); });
  await page.waitForFunction(()=>window.__state.kills>0, null, {timeout:5000});
  const after=await page.evaluate(()=>window.__state);
  assert.ok(after.elapsed>0);
  assert.ok(after.kills>0);
  assert.ok(errors.length===0, errors.join('\n'));
  await browser.close();
  console.log('round2 smoke passed', after);
} finally { server.kill(); }
