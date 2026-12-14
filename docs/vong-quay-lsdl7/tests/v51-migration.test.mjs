import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareV5Deck,mergeWorksheet,appendExpandedTemplates,installV51Templates,installV51State,applyV5Defaults,syncIdleV5Settings,applyPendingV5,ALL_FILTERS} from '../admin-v5.mjs';
import {expandedTaskTemplates,inspectTaskTemplates,MAX_TASK_TEMPLATES} from '../task-templates.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../assets/'+name,import.meta.url),'utf8'));
const combined=()=>mergeWorksheet(prepareV5Deck(read('reference-deck.json')),read('worksheet-calculator-v1.json')).deck;
const activeGame=()=>({rulesVersion:3,phase:'question',turn:{id:'existing-turn',settings:{taskMode:'templates',eventPreset:'compact'},participants:[{id:'a',pack:[{id:'frozen-source'}]}]},pendingDraw:null,settings:{taskMode:'templates',eventPreset:'compact',eventShare:.15},players:[{id:'a',score:17,shield:true}],tasks:[{id:'remember'}]});

test('expansion appends by stable ID and preserves edited, disabled and custom templates',()=>{
 const deck=combined(),existing=structuredClone(deck.taskTemplates);
 existing[0]={...existing[0],weight:9,enabled:false,label:'Tên do giáo viên sửa'};
 existing.push({id:'teacher-own-package',label:'Gói riêng',weight:4,enabled:true,components:[{kind:'fixed',questionIds:[deck.questions[0].id]}]});
 const before=structuredClone(existing),result=appendExpandedTemplates(deck.questions,existing);
 assert.deepEqual(existing,before);assert.deepEqual(result.templates.slice(0,existing.length),existing);
 assert.equal(result.total,expandedTaskTemplates(deck.questions,{report:false}).templates.length+1);
 assert.ok(result.added>100);assert.equal(new Set(result.templates.map(t=>t.id)).size,result.total);
 assert.equal(appendExpandedTemplates(deck.questions,result.templates).added,0);
});

test('V5.1 queues expanded bank and all-type filters without changing any active turn',()=>{
 const deck=combined(),game=activeGame(),beforeGame=structuredClone(game),beforeTemplates=structuredClone(deck.taskTemplates);
 deck.questions[0].enabled=false;
 const state={selectedDeckId:deck.id,decks:[deck],settings:{v5DefaultsVersion:1,subject:'history',type:'essay',section:'PHẦN TỰ LUẬN',eventPreset:'compact',eventShare:.15,taskMode:'templates'}};
 applyV5Defaults(state.settings);const upgraded=installV51State(state,{locked:true});
 assert.ok(upgraded.added>100);assert.equal(upgraded.openedAll,true);
 assert.equal(state.settings.type,'essay');assert.deepEqual(state.settings.pendingFilters,ALL_FILTERS);
 assert.deepEqual(deck.taskTemplates,beforeTemplates);assert.ok(deck.pendingTaskTemplates.length>100);assert.equal(deck.v51TemplatesPending,true);
 assert.equal(syncIdleV5Settings(game,state.settings),false);assert.equal(applyPendingV5(state,game,read('worksheet-calculator-v1.json')).changed,false);
 assert.deepEqual(game,beforeGame);assert.equal(deck.questions[0].enabled,false);
 assert.equal(installV51State(state,{locked:true}).added,0);
 game.turn=null;game.phase='idle';assert.equal(applyPendingV5(state,game).changed,true);syncIdleV5Settings(game,state.settings);
 assert.ok(deck.taskTemplates.length>100);assert.equal(deck.v51TemplatesVersion,1);assert.equal(deck.v51TemplatesPending,undefined);assert.equal(deck.pendingTaskTemplates,undefined);
 assert.equal(state.settings.type,'all');assert.equal(state.settings.subject,'all');assert.equal(state.settings.section,'all');
 assert.equal(game.settings.eventPreset,'all');assert.equal(game.settings.eventShare,.15);assert.equal(game.players[0].score,17);assert.equal(game.tasks[0].id,'remember');assert.equal(deck.questions[0].enabled,false);
});

test('new marker preserves later teacher filters, event preset and existing library after reload',()=>{
 const deck=combined(),state={selectedDeckId:deck.id,decks:[deck],settings:{}};
 applyV5Defaults(state.settings);installV51State(state,{locked:false});
 state.settings.type='essay';state.settings.subject='history';state.settings.section='chosen';state.settings.eventPreset='compact';state.settings.eventShare=.2;
 deck.taskTemplates[0].enabled=false;deck.taskTemplates[0].weight=11;deck.taskTemplates.pop();
 const restored=JSON.parse(JSON.stringify(state)),before=structuredClone(restored);
 applyV5Defaults(restored.settings);const again=installV51State(restored,{locked:true});
 assert.equal(again.changed,false);assert.deepEqual(restored,before);
});

test('expansion never drops teacher templates when the 250-item limit is reached',()=>{
 const deck=combined(),custom=Array.from({length:249},(_,i)=>({id:'custom-'+i,label:'Gói riêng '+i,weight:1,enabled:true,components:[{kind:'fixed',questionIds:[deck.questions[0].id]}]}));
 const result=appendExpandedTemplates(deck.questions,custom);
 assert.equal(result.templates.length,MAX_TASK_TEMPLATES);assert.equal(result.added,1);assert.ok(result.limited>100);assert.deepEqual(result.templates.slice(0,249),custom);
 const second=appendExpandedTemplates(deck.questions,result.templates);assert.equal(second.added,0);assert.equal(second.templates.length,MAX_TASK_TEMPLATES);
});

test('queued teacher edits take precedence over current bank values during one-time install',()=>{
 const deck=combined();deck.pendingTaskTemplates=structuredClone(deck.taskTemplates);deck.pendingTaskTemplates[0].weight=7;deck.pendingTaskTemplates[1].enabled=false;
 installV51Templates(deck,{locked:true});
 assert.equal(deck.pendingTaskTemplates[0].weight,7);assert.equal(deck.pendingTaskTemplates[1].enabled,false);assert.notEqual(deck.taskTemplates[0].weight,7);
 const state={decks:[deck],selectedDeckId:deck.id,settings:{}},game={rulesVersion:3,phase:'idle',turn:null,pendingDraw:null};
 applyPendingV5(state,game);assert.equal(deck.taskTemplates[0].weight,7);assert.equal(deck.taskTemplates[1].enabled,false);
});

test('queued worksheet and expanded templates become usable together, without invented source numbers',()=>{
 const deck=prepareV5Deck(read('reference-deck.json')),state={decks:[deck],selectedDeckId:deck.id,settings:{type:'essay'}};
 deck.v5WorksheetPending=true;installV51State(state,{locked:true});
 const game={rulesVersion:3,phase:'idle',turn:null,pendingDraw:null};const result=applyPendingV5(state,game,read('worksheet-calculator-v1.json'));
 assert.equal(result.worksheetAdded,14);assert.equal(deck.questions.length,56);assert.equal(deck.v51TemplatesVersion,1);
 const report=inspectTaskTemplates(deck.questions,deck.taskTemplates);
 assert.ok(report.entries.length>140);assert.ok(report.entries.some(t=>t.templateId==='v51-tn-02-04-08'));
 assert.ok(report.entries.some(t=>t.templateId==='v51-sheet-01-02'));
 assert.equal(deck.questions.some(q=>q.sourceSetId==='worksheet-calculator-v1'&&q.sourceNumber===11),false);
});

test('installing a fresh deck keeps question content, names and enabled flags unchanged',()=>{
 const deck=combined();deck.questions[0].enabled=false;const questions=structuredClone(deck.questions);
 const result=installV51Templates(deck);assert.ok(result.added>100);assert.equal(result.queued,false);assert.equal(deck.v51TemplatesVersion,1);assert.deepEqual(deck.questions,questions);
 const count=deck.taskTemplates.length;installV51Templates(deck);assert.equal(deck.taskTemplates.length,count);
});
