const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
const browser=await chromium.launch({headless:true});const errors=[];fs.mkdirSync('artifacts',{recursive:true});
try{
for(const [width,height] of [[1673,940],[1920,1080],[1366,768],[1280,720]]){
const page=await browser.newPage({viewport:{width,height}});page.on('pageerror',e=>errors.push(e.message));
await page.goto('http://127.0.0.1:4173/docs/word-crush-v4/index.html');
await page.locator('[data-mode="0"]').click();await page.selectOption('#setType','word');await page.selectOption('#setCount','10');await page.selectOption('#setNoise','1');await page.click('#playConfig');
await page.waitForFunction(()=>document.querySelectorAll('#board .tile img').length===50);
await page.waitForFunction(()=>[...document.querySelectorAll('#board .tile img')].every(x=>x.complete&&x.naturalWidth>0));
const r=await page.evaluate(()=>{const g=document.querySelector('#game'),ts=[...document.querySelectorAll('#board .tile')];return {count:ts.length,unique:new Set(ts.map(t=>t.dataset.foodSkin)).size,letters:ts.every(t=>t.querySelector('.tile-letter')?.textContent.length>0),transparent:ts.every(t=>getComputedStyle(t.querySelector('.tile-letter')).backgroundColor==='rgba(0, 0, 0, 0)'),logo:document.querySelector('.food-logo').naturalWidth>0,nova:document.querySelector('.toolart').naturalWidth>0,wordScreen:g.classList.contains('food-crush-word'),bottom:document.querySelector('#answerbar').getBoundingClientRect().bottom,scrollWidth:document.documentElement.scrollWidth,foodCount:window.foodCrushSkinInfo.foodCount}});
assert.equal(r.count,50);assert.equal(r.unique,25);assert.equal(r.foodCount,25);assert(r.letters&&r.transparent&&r.logo&&r.nova&&r.wordScreen,JSON.stringify(r));assert(r.bottom<=height+2,JSON.stringify(r));assert(r.scrollWidth<=width+2,JSON.stringify(r));await page.screenshot({path:'artifacts/food-approved-'+width+'x'+height+'.png'});console.log('PASS '+width+'x'+height+' '+JSON.stringify(r));await page.close();
}assert.deepEqual(errors,[]);console.log('PASS approved food assets and visual structure');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
