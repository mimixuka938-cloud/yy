const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:4173/docs/word-crush-v4/index.html';
const OUT = path.join(process.cwd(), 'artifacts');
fs.mkdirSync(OUT, { recursive: true });

const errors = [];
function listen(page, label) {
  page.on('pageerror', e => { const message=label + ' pageerror: ' + e.message; errors.push(message); console.error(message); });
  page.on('console', msg => {
    if (msg.type() === 'error') { const message=label + ' console: ' + msg.text(); errors.push(message); console.error(message); }
  });
}

async function startGame(browser, viewport, mode, options = {}) {
  const page = await browser.newPage({ viewport });
  const label = viewport.width + 'x' + viewport.height + ' mode ' + mode + ' ' + (options.type || 'word');
  listen(page, label);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-mode="' + mode + '"]').click();
  await page.waitForSelector('#playConfig');
  if (mode !== 4) {
    await page.selectOption('#setType', options.type || 'word');
    await page.selectOption('#setCount', '10');
    if (mode === 1 || mode === 2) {
      await page.selectOption('#setTeams', String(options.teams || 1));
    }
    if (mode === 0 && options.type === 'word') {
      await page.selectOption('#setNoise', '1');
    }
  } else {
    if (options.boss !== undefined) await page.selectOption('#setBoss', String(options.boss));
    if (options.coverage) await page.selectOption('#setCoverage', String(options.coverage));
  }
  if (mode === 3) await page.selectOption('#setTime', '90');
  await page.click('#playConfig');
  await page.waitForFunction(() => {
    const g = document.querySelector('#game');
    return g && !g.classList.contains('hidden');
  });
  await page.waitForTimeout(180);
  return { page, label };
}

async function inspectLayout(page, label, mode, viewport, expectedTeams) {
  const result = await page.evaluate(() => {
    const rect = el => {
      if (!el || getComputedStyle(el).display === 'none') return null;
      const r = el.getBoundingClientRect();
      return { top:r.top, bottom:r.bottom, left:r.left, right:r.right, width:r.width, height:r.height };
    };
    const visible = el => el && getComputedStyle(el).display !== 'none';
    const tools = document.querySelector('.tools');
    const toolChildren = tools ? [...tools.children].filter(el =>
      visible(el) && !el.classList.contains('nova-popup')
    ).map(el => ({ tag:el.tagName, id:el.id, cls:el.className, ...rect(el) })) : [];
    const tile = document.querySelector('.tile');
    const question = document.querySelector('#question');
    const choice = document.querySelector('.choice');
    const board = document.querySelector('#board');
    const boardwrap = document.querySelector('#boardwrap');
    const teams = [...document.querySelectorAll('.team')].map(rect);
    return {
      viewport:{width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight},
      game:rect(document.querySelector('#game')),
      hud:rect(document.querySelector('.hud')),
      teamstrip:rect(document.querySelector('#teamstrip')),
      progress:rect(document.querySelector('.progress')),
      questionbox:rect(document.querySelector('.questionbox')),
      wordArea:rect(document.querySelector('#wordArea')),
      specialArea:rect(document.querySelector('#specialArea')),
      answerbar:rect(document.querySelector('#answerbar')),
      tools:rect(tools),
      toolChildren,
      board:rect(board),
      boardwrap:rect(boardwrap),
      tileCount:document.querySelectorAll('#board .tile').length,
      tileFont:tile ? parseFloat(getComputedStyle(tile).fontSize) : null,
      questionFont:question ? parseFloat(getComputedStyle(question).fontSize) : null,
      questionHeight:question ? {client:question.clientHeight,scroll:question.scrollHeight} : null,
      choiceFont:choice ? parseFloat(getComputedStyle(choice).fontSize) : null,
      choiceHeight:choice ? {client:choice.clientHeight,scroll:choice.scrollHeight} : null,
      teams,
      wordVisible:visible(document.querySelector('#wordArea')),
      answerVisible:visible(document.querySelector('#answerbar')),
      specialVisible:visible(document.querySelector('#specialArea'))
    };
  });

  const fail = message => { throw new Error(label + ': ' + message + '\n' + JSON.stringify(result,null,2)); };
  const near = (a,b) => a <= b + 2;

  if (!result.game) fail('game container is not visible');
  if (result.game.bottom > viewport.height + 2) fail('game extends below viewport');
  if (result.viewport.scrollWidth > viewport.width + 2) fail('horizontal page overflow');
  if (result.viewport.scrollHeight > viewport.height + 2) fail('vertical page overflow');

  if (result.teamstrip) {
    if (result.teamstrip.height > 46) fail('team strip too tall');
    if (result.progress && !near(result.teamstrip.bottom,result.progress.top)) fail('team strip overlaps progress');
  }
  if (expectedTeams !== undefined && result.teams.length !== expectedTeams) {
    fail('expected ' + expectedTeams + ' visible team cards, got ' + result.teams.length);
  }

  if (result.questionbox && result.wordVisible) {
    if (result.questionbox.bottom > result.wordArea.top + 2) fail('question card overlaps board area');
  }
  if (result.progress && result.questionbox && result.progress.bottom > result.questionbox.top + 2) {
    fail('progress overlaps question card');
  }

  if (result.wordVisible) {
    if (!result.answerbar || !result.answerVisible) fail('word mode answer bar is missing');
    if (result.wordArea.bottom > result.answerbar.top + 2) fail('board area overlaps answer bar');
    if (result.tileCount !== 50) fail('expected 50 tiles, got ' + result.tileCount);
    if (result.tileFont < 32) fail('tile font too small: ' + result.tileFont + 'px');
    if (result.questionFont < 27) fail('question font too small: ' + result.questionFont + 'px');
    if (result.choiceFont !== null && result.choiceFont < 17) fail('choice font too small: ' + result.choiceFont + 'px');
    if (result.board.left < result.boardwrap.left - 1 || result.board.right > result.boardwrap.right + 1) {
      fail('letter board is wider than its frame');
    }
    if (result.board.top < result.boardwrap.top - 1 || result.board.bottom > result.boardwrap.bottom + 1) {
      fail('letter board is taller than its frame');
    }
    if (result.tools) {
      for (const child of result.toolChildren) {
        if (child.top < result.tools.top - 2 || child.bottom > result.tools.bottom + 2) {
          fail('tool child overflows tool rail: ' + (child.id || child.cls));
        }
      }
    }
    if (result.answerbar.bottom > result.game.bottom + 2) fail('answer bar extends outside game');
  } else {
    if (!result.specialVisible) fail('special activity panel is not visible');
    if (result.specialArea.bottom > result.game.bottom + 2) fail('special activity panel extends outside game');
  }

  return result;
}


async function inspectHomeCards(browser, viewport, expectedColumns) {
  const page = await browser.newPage({ viewport });
  const label = 'HOME ' + viewport.width + 'x' + viewport.height;
  listen(page, label);
  try {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#modes .mode');
    const metrics = await page.evaluate(() => {
      const box = el => {
        const r = el.getBoundingClientRect();
        return { top:r.top, bottom:r.bottom, left:r.left, right:r.right, width:r.width, height:r.height };
      };
      const modes = document.querySelector('#modes');
      const cards = [...modes.querySelectorAll('.mode')];
      const worlds = [...document.querySelectorAll('#worlds .world')];
      return {
        gridWidth:modes.clientWidth,
        gridScrollWidth:modes.scrollWidth,
        columns:getComputedStyle(modes).gridTemplateColumns.trim().split(/\s+/).length,
        cards:cards.map(card => ({
          card:box(card),
          art:box(card.querySelector('.art')),
          title:box(card.querySelector('strong')),
          description:box(card.querySelector('small')),
          cta:box(card.querySelector('.go')),
          descriptionDisplay:getComputedStyle(card.querySelector('small')).display,
          overflow:card.scrollWidth-card.clientWidth
        })),
        worlds:worlds.map(box),
        worldGrid:box(document.querySelector('#worlds')),
        pageWidth:document.documentElement.clientWidth,
        pageScrollWidth:document.documentElement.scrollWidth
      };
    });

    const fail = message => {
      throw new Error(label + ': ' + message + '\n' + JSON.stringify(metrics,null,2));
    };
    if (metrics.cards.length !== 6) fail('expected six mode cards');
    if (metrics.columns !== expectedColumns) fail('expected ' + expectedColumns + ' columns, got ' + metrics.columns);
    if (metrics.gridScrollWidth > metrics.gridWidth + 2) fail('mode grid has horizontal overflow');

    const heights = metrics.cards.map(x=>x.card.height);
    if (Math.max(...heights)-Math.min(...heights) > 1.5) fail('mode cards do not have equal heights');

    const ctaBottomGaps = metrics.cards.map(x=>x.card.bottom-x.cta.bottom);
    if (Math.max(...ctaBottomGaps)-Math.min(...ctaBottomGaps) > 2.5) fail('VÀO CHƠI links are not aligned to the card bottoms');

    const artHeights = metrics.cards.map(x=>x.art.height);
    if (Math.max(...artHeights)-Math.min(...artHeights) > 1.5) fail('illustration areas do not have equal heights');

    for (const card of metrics.cards) {
      if (card.descriptionDisplay === 'none') fail('mode description is hidden');
      if (card.overflow > 2) fail('mode card has horizontal content overflow');
      if (card.cta.bottom > card.card.bottom + 1) fail('CTA spills outside its card');
    }

    if (metrics.worlds.length !== 5) fail('expected five knowledge topic tiles');
    if (metrics.worlds.length) {
      const worldHeights = metrics.worlds.map(x=>x.height);
      if (Math.max(...worldHeights)-Math.min(...worldHeights) > 1.5) fail('knowledge topic tiles do not have equal heights');
    }
    if (metrics.pageScrollWidth > metrics.pageWidth + 2) fail('homepage has horizontal overflow');

    const shot = 'home-' + viewport.width + 'x' + viewport.height + '.png';
    await page.screenshot({path:path.join(OUT,shot),fullPage:false});
    console.log('PASS ' + label + ': ' + metrics.columns + ' columns; equal cards; aligned CTAs; topic tiles balanced');
    return metrics;
  } finally {
    await page.close();
  }
}


async function inspectBossLayout(browser, viewport) {
  const started = await startGame(browser, viewport, 4, { boss:0, coverage:'all' });
  const { page, label } = started;
  try {
    await page.waitForSelector('#bossRecallInput');
    const m = await page.evaluate(() => {
      const rect = el => {
        if (!el || getComputedStyle(el).display === 'none') return null;
        const r = el.getBoundingClientRect();
        return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height};
      };
      return {
        game:rect(document.querySelector('#game')),
        questionbox:rect(document.querySelector('.questionbox')),
        bossTop:rect(document.querySelector('#bossTop')),
        special:rect(document.querySelector('#specialArea')),
        specialContentHeight:(()=>{const el=document.querySelector('#specialArea');if(!el)return null;const css=getComputedStyle(el);return el.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom)})(),
        layout:rect(document.querySelector('.boss-layout')),
        main:rect(document.querySelector('.boss-main')),
        rail:rect(document.querySelector('.boss-rail')),
        bossCount:BOSS.length,
        counts:BOSS.map(b=>b.items.length),
        questions:BOSS.map(b=>b.q),
        answers:BOSS.map(b=>b.items.map(x=>x.answer)),
        currentCount:current.items.length,
        questionVisible:getComputedStyle(document.querySelector('#question')).display!=='none',
        choicesVisible:getComputedStyle(document.querySelector('#choices')).display!=='none',
        recallVisible:!!document.querySelector('#bossRecallInput'),
        pageWidth:document.documentElement.clientWidth,
        pageScrollWidth:document.documentElement.scrollWidth
      };
    });
    const fail = message => { throw new Error(label + ' Boss: ' + message + '\n' + JSON.stringify(m,null,2)); };
    if (m.bossCount !== 7) fail('expected exactly seven self-response Boss topics');
    if (JSON.stringify(m.counts) !== JSON.stringify([4,5,4,6,5,5,5])) fail('the 34 study-outline keywords do not match the seven source topics');
    if (m.currentCount !== 4) fail('the India dynasties Boss should expose exactly four official study-outline answers');
    const expectedQuestions = [
      'Trình bày những nét chính về các vương triều ở Ấn Độ từ thế kỉ IV đến giữa thế kỉ XIX.',
      'Nêu những nét nổi bật về kinh tế và văn hóa Ấn Độ thời trung đại.',
      'Trình bày sự phát triển của các vương quốc phong kiến Đông Nam Á từ nửa sau thế kỉ X đến nửa đầu thế kỉ XVI.',
      'Trình bày sự ra đời và những nét tiêu biểu của Vương quốc Lào.',
      'Trình bày vị trí địa lí và đặc điểm tự nhiên nổi bật của châu Á.',
      'Trình bày những đặc điểm dân cư, xã hội nổi bật của châu Phi.',
      'Nêu cách tính quy mô dân số, mật độ dân số và tỉ lệ dân số.'
    ];
    if (JSON.stringify(m.questions) !== JSON.stringify(expectedQuestions)) fail('Boss prompts must remain the exact seven questions in the official study outline');
    if (JSON.stringify(m.answers[0]) !== JSON.stringify(['Gúp-ta','Đê-li','Mô-gôn','Taj Mahal'])) fail('India dynasty answers do not match the official answer key');
    if (m.answers[3][2] !== 'XVI') fail('Laos prosperity period must begin in the 16th century');
    if (!['trẻ','không đều','nạn đói','dịch bệnh'].every(x=>m.answers[5].includes(x))) fail('Africa population and society topic is missing an official answer');
    if (m.answers[5].some(x=>['kim tự tháp','Nhân sư'].includes(x))) fail('Africa heritage content is outside the approved population-and-society topic');
    if (m.answers[6][3] !== 'một quốc gia' || m.answers[6][4] !== 'của nhóm') fail('Population-share formula must retain the official numerator and denominator alternatives');
    if (!m.bossTop || !m.special || !m.layout || !m.main || !m.rail) fail('Boss dashboard, arena or route panel is missing');
    if (m.questionVisible || m.choicesVisible) fail('the old oversized prompt / answer-choice area is still visible');
    if (!m.recallVisible) fail('free-recall input is missing');
    if (m.pageScrollWidth > viewport.width + 2) fail('Boss mode has horizontal overflow');
    if (viewport.width > 1000) {
      if (m.game.bottom > viewport.height + 2) fail('Boss game extends below classroom viewport');
      if (m.special.bottom > m.game.bottom + 2) fail('Boss arena extends outside game frame');
      if (m.layout.height < m.specialContentHeight - 2) fail('Boss arena is not filling the usable content height after its own padding');
      if (m.main.left < m.special.left || m.rail.right > m.special.right + 1) fail('Boss main/route columns spill outside arena');
    }
    await page.screenshot({path:path.join(OUT,'boss-'+viewport.width+'x'+viewport.height+'.png'),fullPage:false});
    console.log('PASS ' + label + ' Boss layout: 7 topics, 34 study-outline keywords, dashboard and full-height arena');
    return {page,label};
  } catch (error) {
    await page.close();
    throw error;
  }
}

async function exerciseBossRecall(browser) {
  const started = await inspectBossLayout(browser,{width:1920,height:954});
  const {page,label}=started;
  try {
    await page.locator('#bossRecallInput').fill('Gúp-ta; Đê-li; Mô-gôn; Taj Mahal.');
    await page.click('#bossRecallSubmit');
    assert.equal(await page.locator('[data-recall]').count(),4,label+': recall rubric should match the four official India-dynasty answers');
    const recallItems = page.locator('[data-recall]');
    for (let i = 0; i < await recallItems.count(); i++) await recallItems.nth(i).check();
    await page.click('#bossRecallGrade');

    let info = await page.evaluate(() => ({
      stage:bossState.stage,
      items:current.items.slice(0,5).map(x=>({prompt:x.prompt,answer:x.answer}))
    }));
    assert.equal(info.stage,1,label+': expected typed keyword recall stage');
    assert.equal(await page.locator('[data-ans]').count(),0,label+': no multiple-choice answers are allowed');

    // First batch: three recalled immediately, one deliberately missed.
    for(let i=0;i<info.items.length;i++){
      await page.locator('[data-boss-input="'+i+'"]').fill(i===info.items.length-1?'quên':' '+info.items[i].answer+' ');
    }
    await page.click('#bossCheckBatch');
    assert.equal(await page.locator('.boss-input-card.correct').count(),info.items.length-1,label+': first-attempt correct answers should be marked');
    assert.equal(await page.locator('.boss-input-card.wrong').count(),1,label+': missed answer should be recorded for delayed retry');
    await page.click('#bossNextBatch');

    // Complete the remaining keyword batches from memory, using the source answer key in the test.
    while(await page.locator('#bossCheckBatch').count()){
      const batch=await page.evaluate(()=>({
        start:bossState.batch*5,
        items:current.items.slice(bossState.batch*5,bossState.batch*5+5).map(x=>x.answer)
      }));
      for(let i=0;i<batch.items.length;i++){
        await page.locator('[data-boss-input="'+(batch.start+i)+'"]').fill(batch.items[i]);
      }
      await page.click('#bossCheckBatch');
      await page.click('#bossNextBatch');
    }
    assert.equal(await page.locator('#bossTalkGrade').count(),1,label+': oral explanation stage should follow the keyword test');

    await page.locator('[data-talk="0"]').check();
    await page.locator('[data-talk="1"]').check();
    await page.click('#bossTalkGrade');
    assert.equal(await page.locator('#bossCheckRetry').count(),1,label+': missed keywords should return in a delayed retry stage');

    const retryIndex=await page.evaluate(()=>bossState.wrongItems[0]);
    const retryAnswer=await page.evaluate(i=>current.items[i].answer,retryIndex);
    await page.locator('[data-retry-input="'+retryIndex+'"]').fill(retryAnswer);
    await page.click('#bossCheckRetry');
    assert.equal(await page.locator('.boss-result-correct').count(),1,label+': the missed keyword should be retrievable on the second attempt');
    await page.click('#bossNextRetry');
    assert.equal(await page.locator('#bossReference').count(),1,label+': answer reference should appear only after all tests');

    await page.click('#bossReference');
    assert.ok((await page.locator('#dialog').innerText()).includes('Đáp án tham khảo'),label+': answer reference modal should open after completion');
    await page.click('#bossRefClose');
    await page.click('#bossNextTopic');
    assert.ok((await page.locator('#dialog').innerText()).includes('Từ khóa nhớ đúng ngay: 3/4'),label+': final report should distinguish first recall from delayed retry');
    assert.ok((await page.locator('#dialog').innerText()).includes('Gọi lại thành công sau khi sai: 1'),label+': final report should record delayed recall');
    console.log('PASS ' + label + ' Boss interactions: free recall, 4 official typed keywords, oral rubric, delayed retry and final score');
  } finally {
    await page.close();
  }
}


async function exerciseTower(browser){
 const page=await browser.newPage({viewport:{width:1280,height:720}});listen(page,'Memory Tower');
 try{
  await page.goto(BASE);
  await page.locator('[data-mode="5"]').click();
  await page.selectOption('#towerTopic','3');
  await page.selectOption('#towerCoverage','5');
  await page.click('#towerPlay');
  await page.waitForSelector('.tower-main');
  await page.screenshot({path:path.join(OUT,'1280x720-mode-5-memory-tower.png'),fullPage:false});
  assert.equal(await page.locator('header').isVisible(),false,'focus mode hides top header');
  for(let n=0;n<80;n++){
   const state=await page.evaluate(()=>({stage:tower.stage,phase:tower.phase,page:tower.page,review:tower.review.length,items:current.items.length,done:!!document.querySelector('#towerReview'),height:document.querySelector('#game').getBoundingClientRect().height}));
   assert.ok(state.height<=721);
   if(state.done){
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('word-crush-tower-v1')));
    assert.equal(saved.total,5);assert.equal(saved.first,4);assert.equal(saved.retry,5);assert.equal(saved.reviewTotal,5);assert.ok(saved.ideas>0);
    console.log('PASS Memory Tower: all five stages, incorrect first answer, delayed retry, rubric and saved results');return;
   }
   if(state.stage===0){await page.click('#towerNext')}
   else if(state.stage===1){if(state.phase==='ask')await page.click('#towerNext');else await page.click('#towerYes')}
   else if(state.stage===2||state.stage===4){if(state.phase==='ask'){
    assert.equal(await page.locator('.tower-card').count(),1,'answer must not appear before submission');
    if(state.stage===2&&state.page===0){await page.click('#towerSkip')}
    else{const answer=await page.evaluate(()=>tower.stage===4?tower.review[tower.page].item.answer:current.items[tower.page].answer);await page.fill('#towerInput',answer);await page.click('#towerNext')}
   }else await page.click('#towerNext')}
   else if(state.stage===3){if(state.phase==='ask'){assert.equal(await page.locator('#towerGot').count(),0);await page.fill('#towerWriting','Bài tự luận của lớp');await page.click('#towerNext')}else await page.click('#towerGot')}
  }
  throw Error('Memory Tower did not reach summary');
 }finally{await page.close()}
}

async function run() {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const viewports = [
    { width: 1920, height: 1080 },
    { width: 1366, height: 768 },
    { width: 1280, height: 720 }
  ];
  const scenarios = [
    { mode:0, type:'word', teams:0, name:'Chung sức phá khối' },
    { mode:1, type:'word', teams:3, name:'Đại chiến tổ đội 3 tổ' },
    { mode:2, type:'word', teams:1, name:'Ma trận đánh lạc hướng' },
    { mode:3, type:'word', teams:2, name:'Đấu trường tốc độ' },
    { mode:4, type:'boss', teams:0, name:'Boss tự luận' }
  ];

  try {
    await inspectBossLayout(browser,{width:1366,height:768});
    await inspectBossLayout(browser,{width:1280,height:720});
    await inspectBossLayout(browser,{width:900,height:800});
    await inspectBossLayout(browser,{width:390,height:844});
    await exerciseBossRecall(browser);
    await exerciseTower(browser);
    await inspectHomeCards(browser,{width:1918,height:954},6);
    await inspectHomeCards(browser,{width:1366,height:768},6);
    await inspectHomeCards(browser,{width:900,height:800},3);
    await inspectHomeCards(browser,{width:390,height:844},2);

    for (const viewport of viewports) {
      for (const scenario of scenarios) {
        const started = await startGame(browser, viewport, scenario.mode, scenario);
        const expected = scenario.teams || undefined;
        const layout = await inspectLayout(started.page,started.label,scenario.mode,viewport,expected);
        const shotName = viewport.width + 'x' + viewport.height + '-mode-' + scenario.mode + '.png';
        await started.page.screenshot({ path:path.join(OUT,shotName), fullPage:false });
        console.log('PASS ' + started.label + ': board=' + layout.tileCount + ', tileFont=' + layout.tileFont + ', questionFont=' + layout.questionFont);
        await started.page.close();
      }
    }

    // Verify Number Lab and source-based True/False panels.
    for (const type of ['calc','tf']) {
      const viewport = {width:1280,height:720};
      const started = await startGame(browser,viewport,0,{type});
      const result = await inspectLayout(started.page,started.label,0,viewport,undefined);
      console.log('PASS ' + started.label + ': special panel visible');
      await started.page.close();
    }

    // Verify Nova, pointer selection, wrong-answer recovery, correct answer and refill.
    const viewport = {width:1920,height:1080};
    const started = await startGame(browser,viewport,1,{type:'word',teams:3});
    const page = started.page;
    const label = started.label;

    await page.click('#hintBtn');
    await page.waitForFunction(() => document.querySelector('#novaPopup')?.classList.contains('show'));
    assert.equal(await page.locator('#board .tile.hint').count(),1,label + ': Nova should mark one first-letter tile');
    await page.click('#novaClose');
    await page.waitForTimeout(220);
    assert.equal(await page.locator('#novaPopup.show').count(),0,label + ': Nova popup should close');

    const dragTiles = async points => {
      await page.mouse.move(points[0].x,points[0].y);
      await page.mouse.down();
      for (const p of points.slice(1)) await page.mouse.move(p.x,p.y,{steps:3});
      await page.mouse.up();
    };

    const wrongPoints = await page.evaluate(() => [0,1].map(c => {
      const t=findAt(4,c),r=t.el.getBoundingClientRect();
      return {x:r.left+r.width/2,y:r.top+r.height/2};
    }));
    await dragTiles(wrongPoints);
    assert.equal((await page.locator('#preview').textContent()).trim(),
      await page.evaluate(() => [findAt(4,0).ch,findAt(4,1).ch].join('')),
      label + ': wrong path should appear in preview');
    await page.click('#confirmBtn');
    await page.waitForTimeout(520);
    assert.equal(await page.locator('#board .tile.wrong').count(),0,label + ': wrong state should reset');

    const answer = await page.evaluate(() => ({
      word:current.keys[current.correct],
      points:choicePaths.find(p=>p.i===current.correct).path.map(({r,c})=>{
        const t=findAt(r,c),b=t.el.getBoundingClientRect();
        return {x:b.left+b.width/2,y:b.top+b.height/2};
      })
    }));
    await dragTiles(answer.points);
    assert.equal((await page.locator('#preview').textContent()).trim(),answer.word,
      label + ': drag path should spell the correct answer');
    const paths = await page.evaluate(() => ({
      glow:document.querySelector('#pathglow').getAttribute('points'),
      line:document.querySelector('#pathline').getAttribute('points')
    }));
    assert.ok(paths.glow && paths.line,label + ': highlight paths should be drawn');
    await page.click('#confirmBtn');
    await page.waitForSelector('#nextQ',{timeout:5000});
    await page.click('#nextQ');
    await page.waitForFunction(() => document.querySelectorAll('#board .tile').length===50,{timeout:7000});
    console.log('PASS ' + label + ': hint, pointer selection, wrong recovery, correct answer and refill');
    await page.screenshot({path:path.join(OUT,'1920x1080-team-mode-after-refill.png'),fullPage:false});
    await page.close();

    assert.deepEqual(errors,[],'Browser console/runtime errors:\n' + errors.join('\n'));
    console.log('ALL WORD CRUSH LAYOUT AND INTERACTION CHECKS PASSED');
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
