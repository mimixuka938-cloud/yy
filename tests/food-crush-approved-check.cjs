const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
const browser=await chromium.launch({headless:true});const errors=[];fs.mkdirSync('artifacts',{recursive:true});
try{
for(const [width,height] of [[1673,940],[1920,1080],[1366,768],[1280,720]]){
const page=await browser.newPage({viewport:{width,height}});page.on('pageerror',e=>errors.push(e.message));
await page.goto('http://127.0.0.1:4173/docs/word-crush-v4/index.html');
 await page.waitForFunction(()=>{const home=document.querySelector('.hero-art .nova'),game=document.querySelector('#game .tools .toolart');return !!home&&!!game&&home.complete&&home.naturalWidth>0&&game.complete&&game.naturalWidth>0&&home.src===game.src;});
 await page.screenshot({path:'artifacts/food-home-nova-'+width+'x'+height+'.png'});
await page.locator('[data-mode="0"]').click();await page.selectOption('#setType','word');await page.selectOption('#setCount','10');await page.selectOption('#setNoise','1');await page.click('#playConfig');
await page.waitForFunction(()=>document.querySelectorAll('#board .tile img').length===50);
await page.waitForFunction(()=>[...document.querySelectorAll('#board .tile img')].every(x=>x.complete&&x.naturalWidth>0));
await page.evaluate(()=>document.fonts.ready);const r=await page.evaluate(()=>{const g=document.querySelector('#game'),ts=[...document.querySelectorAll('#board .tile')],first=ts[0]?.querySelector('.tile-letter'),cs=first?getComputedStyle(first):null;return {count:ts.length,unique:new Set(ts.map(t=>t.dataset.foodSkin)).size,letters:ts.every(t=>t.querySelector('.tile-letter')?.textContent.length>0),nfc:ts.every(t=>{const x=t.querySelector('.tile-letter')?.textContent||'';return x===x.normalize('NFC')&&Array.from(x).length===1}),transparent:ts.every(t=>getComputedStyle(t.querySelector('.tile-letter')).backgroundColor==='rgba(0, 0, 0, 0)'),fontLoaded:document.fonts.check('900 40px FoodLetterNoto'),fontFamily:cs?.fontFamily,color:cs?.color,stroke:cs?.webkitTextStrokeColor,logo:document.querySelector('.food-logo').naturalWidth>0,nova:document.querySelector('.toolart').naturalWidth>0,homeNova:document.querySelector('.hero-art .nova')?.naturalWidth>0,novaShared:document.querySelector('.hero-art .nova')?.src===document.querySelector('#game .tools .toolart')?.src,wordScreen:g.classList.contains('food-crush-word'),bottom:document.querySelector('#answerbar').getBoundingClientRect().bottom,scrollWidth:document.documentElement.scrollWidth,foodCount:window.foodCrushSkinInfo.foodCount,version:document.querySelector('.footer')?.innerText.includes('V4.7 – Food Crush'),duplicateIds:(()=>{const ids=[...document.querySelectorAll('[id]')].map(x=>x.id);return ids.length-new Set(ids).size})()}});
assert.equal(r.count,50);assert.equal(r.unique,25);assert.equal(r.foodCount,25);assert(r.version,'visible footer should identify the approved V4.7 Food Crush build');assert.equal(r.duplicateIds,0,'the live DOM must not contain duplicate element IDs');assert(r.letters&&r.nfc&&r.transparent&&r.logo&&r.nova&&r.homeNova&&r.novaShared&&r.wordScreen,JSON.stringify(r));assert(r.fontLoaded&&r.fontFamily.includes('FoodLetterNoto'),JSON.stringify(r));assert.equal(r.color,'rgb(91, 46, 29)');assert.equal(r.stroke,'rgb(255, 248, 234)');assert(r.bottom<=height+2,JSON.stringify(r));assert(r.scrollWidth<=width+2,JSON.stringify(r));await page.screenshot({path:'artifacts/food-approved-'+width+'x'+height+'.png'});console.log('PASS '+width+'x'+height+' '+JSON.stringify(r));await page.close();
}assert.deepEqual(errors,[]);console.log('PASS approved food assets and visual structure');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
