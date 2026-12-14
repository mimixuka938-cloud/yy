import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareV4Deck,applyV4Defaults,syncIdleV4Settings,deckInventory,questionsForFilters,filterDescription,mergeSlotDraft,slotEditorBody} from '../admin-v4.mjs';
import {defaultWheelSlots,parseWheelSlots} from '../wheel-slots.mjs';

const original=()=>JSON.parse(readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));

test('reference migration adds the eighteen concrete slots once and preserves teacher deletion',()=>{
  const deck=original(),ids=deck.questions.map(q=>q.id);
  prepareV4Deck(deck);
  assert.equal(deck.wheelSlots.length,18);
  assert.deepEqual(deck.questions.map(q=>q.id),ids);
  assert.equal(deck.questions.length,42);
  deck.wheelSlots=[];prepareV4Deck(deck);
  assert.equal(deck.wheelSlots.length,0);
});

test('a genuinely seven-essay deck remains seven questions without fabricated MCQ or slots',()=>{
  const reference=original(),deck={id:'teacher-seven',title:'Tự luận',questions:reference.questions.filter(q=>q.type==='essay')};
  const ids=deck.questions.map(q=>q.id);prepareV4Deck(deck);
  assert.equal(deck.questions.length,7);assert.deepEqual(deck.questions.map(q=>q.id),ids);
  assert.equal(deck.wheelSlots.length,0);
  assert.equal(deckInventory(deck).types.find(x=>x.type==='mcq').total,0);
  const examples=defaultWheelSlots(deck.questions);assert.equal(examples.slots.length,4);assert.equal(examples.skipped.length,14);
});

test('inventory distinguishes full bank, essay filter and deliberately disabled questions',()=>{
  const deck=prepareV4Deck(original());
  const essay=deckInventory(deck,{subject:'all',type:'essay',section:'all'});
  assert.equal(essay.total,42);assert.equal(essay.active,7);assert.equal(essay.singles,7);assert.equal(essay.bundles,4);
  assert.equal(essay.types.find(x=>x.type==='mcq').total,30);
  deck.questions.find(q=>q.type==='mcq').enabled=false;
  assert.equal(questionsForFilters(deck,{subject:'all',type:'all',section:'all'}).length,41);
  assert.equal(deckInventory(deck).disabled,1);
  assert.match(filterDescription({type:'essay'},deck),/Tự luận/);
  assert.equal(filterDescription({type:'all',subject:'all',section:'all'},deck),'Toàn đề');
});

test('idle migration preserves scores and explicit legacy preference while frozen turns remain unchanged',()=>{
  const global=applyV4Defaults({});
  const idle={rulesVersion:3,phase:'idle',turn:null,pendingDraw:null,settings:{packSize:2},players:[{id:'a',score:17}],tasks:[{id:'repair'}],history:[{id:'previous'}]};
  const retained=structuredClone({players:idle.players,tasks:idle.tasks,history:idle.history});
  assert.equal(syncIdleV4Settings(idle,global),true);
  assert.equal(idle.settings.taskMode,'slots');assert.equal(idle.settings.eventShare,.18);
  assert.deepEqual({players:idle.players,tasks:idle.tasks,history:idle.history},retained);
  for(const game of [
    {...idle,phase:'namesDone',turn:{settings:{packSize:2}}},
    {...idle,phase:'idle',pendingDraw:{kind:'names'}},
    {...idle,rulesVersion:2}
  ]){const before=structuredClone(game);assert.equal(syncIdleV4Settings(game,global),false);assert.deepEqual(game,before);}
  const legacy=applyV4Defaults({taskMode:'legacy',eventShare:.25});syncIdleV4Settings(idle,legacy);
  assert.equal(idle.settings.taskMode,'legacy');assert.equal(idle.settings.eventShare,.25);
});

test('adding the same pasted slot preserves configured weight, status and stable IDs',()=>{
  const deck=prepareV4Deck(original()),parsed=parseWheelSlots('TN 02 + 04 + 08',deck.questions);
  assert.equal(parsed.errors.length,0);
  const existing=[{...parsed.slots[0],id:'stable-teacher-id',enabled:false,weight:3}];
  const before=structuredClone(existing),merged=mergeSlotDraft(existing,parsed.slots);
  assert.equal(merged.added,0);assert.equal(merged.duplicates,1);assert.deepEqual(merged.slots,before);assert.deepEqual(existing,before);
});

test('slot editor exposes invalid lines and scope exclusions rather than hiding them',()=>{
  const deck=prepareV4Deck(original());
  const preview=parseWheelSlots('TL 08\nTN 02 + 04 + 08',deck.questions,{type:'all'});
  const html=slotEditorBody({draft:deck,slotPreview:preview,slotText:'TL 08\nTN 02 + 04 + 08'});
  assert.match(html,/TL 08/);assert.match(html,/Dòng 1/);assert.match(html,/3 nhiệm vụ/);
  assert.match(html,/data-action="add-preview-slots" disabled/);
  assert.match(html,/42 câu gốc/);
});
