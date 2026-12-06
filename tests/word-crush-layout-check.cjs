const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:4173/docs/word-crush-v4/index.html';
const OUT = path.join(process.cwd(), 'artifacts');
fs.mkdirSync(OUT, { recursive: true });

const errors = [];
function listen(page, label) {
  page.on('pageerror', e => errors.push(label + ' pageerror: ' + e.message));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(label + ' console: ' + msg.text());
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
    if (metrics.cards.length !== 5) fail('expected five mode cards');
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
    await inspectHomeCards(browser,{width:1918,height:954},5);
    await inspectHomeCards(browser,{width:1366,height:768},5);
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
