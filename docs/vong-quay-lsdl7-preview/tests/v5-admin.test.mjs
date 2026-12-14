import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareV5Deck,mergeWorksheet,sourceIdentity,templateInventory,applyV5Defaults,syncIdleV5Settings,queueFilters,applyPendingV5,ALL_FILTERS} from '../admin-v5.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../assets/'+name,import.meta.url),'utf8'));

test('worksheet merge is idempotent and preserves source provenance plus deliberately disabled questions',()=>{
 const deck=prepareV5Deck(read('reference-deck.json')),sheet=read('worksheet-calculator-v1.json');
 deck.questions[0].enabled=false;deck.taskTemplates[0].weight=9;
 const merged=mergeWorksheet(deck,sheet);assert.equal(merged.added,14);assert.equal(merged.deck.questions.length,56);
 assert.equal(merged.deck.questions[0].enabled,false);assert.equal(merged.deck.taskTemplates[0].weight,9);
 const second=mergeWorksheet(merged.deck,sheet);assert.equal(second.added,0);assert.equal(second.duplicates,14);assert.equal(second.deck.questions.length,56);
 const q=second.deck.questions.find(q=>q.sourceSetId==='worksheet-calculator-v1'&&q.sourceNumber===15);
 assert.equal(q.statements.find(s=>s.label.toUpperCase()==='D').answer,null);
 assert.ok(!second.deck.questions.some(q=>q.sourceSetId==='worksheet-calculator-v1'&&q.sourceNumber===11));
 const stable=sourceIdentity(q);q.prompt='Giáo viên sửa cách trình bày';q.deckId='new-collection';assert.equal(sourceIdentity(q),stable);
 assert.equal(templateInventory(second.deck).active,55);
});

test('custom imported essay banks get usable templates without invented question sources',()=>{
 const ref=read('reference-deck.json'),deck=prepareV5Deck({id:'custom-essay',title:'Đề cô tự nhập',questions:ref.questions.filter(q=>q.type==='essay').map(q=>({...q,id:'custom-'+q.id,deckId:'custom-essay'}))});
 assert.equal(deck.questions.length,7);assert.equal(deck.taskTemplates.length,24);
 const info=templateInventory(deck);assert.equal(info.types.find(t=>t.type==='mcq').total,0);assert.ok(info.templates>=8);
 assert.ok(info.report.disabledTemplates.some(t=>t.label.includes('6 TN')));
});

test('new filters, templates and worksheet wait until idle while active V4 turn remains byte-for-byte unchanged',()=>{
 const deck=prepareV5Deck(read('reference-deck.json')),game={rulesVersion:3,phase:'question',settings:{taskMode:'slots',eventShare:.18},turn:{settings:{taskMode:'slots'},participants:[{pack:[{id:'already-announced'}]}]},pendingDraw:null,players:[{id:'a',score:18}],tasks:[{id:'remember'}]};
 const state={selectedDeckId:deck.id,decks:[deck],settings:{subject:'all',type:'essay',section:'all'}};
 const before=structuredClone(game);applyV5Defaults(state.settings);queueFilters(state.settings,ALL_FILTERS,true);deck.pendingTaskTemplates=deck.taskTemplates.map(t=>({...t,weight:2}));deck.v5WorksheetPending=true;
 assert.equal(syncIdleV5Settings(game,state.settings),false);
 assert.equal(applyPendingV5(state,game,read('worksheet-calculator-v1.json')).changed,false);
 assert.deepEqual(game,before);assert.equal(state.settings.type,'essay');assert.equal(deck.questions.length,42);
 game.turn=null;game.phase='idle';const applied=applyPendingV5(state,game,read('worksheet-calculator-v1.json'));syncIdleV5Settings(game,state.settings);
 assert.equal(applied.worksheetAdded,14);assert.equal(game.settings.taskMode,'templates');assert.equal(state.settings.type,'all');assert.equal(deck.questions.length,56);assert.equal(deck.taskTemplates[0].weight,2);assert.equal(game.players[0].score,18);assert.equal(game.tasks[0].id,'remember');
});
