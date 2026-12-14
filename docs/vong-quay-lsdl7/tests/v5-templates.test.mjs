import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as r from '../v3-rules.mjs';
import {defaultTaskTemplates,inspectTaskTemplates,resolveTaskTemplate,templateSourceKey,templateQuestionExposure,WORKSHEET_SOURCE_SET} from '../task-templates.mjs';
import {validateState} from '../validation.mjs';

const reference=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const worksheet=JSON.parse(fs.readFileSync(new URL('../assets/worksheet-calculator-v1.json',import.meta.url),'utf8'));
const students=Array.from({length:24},(_,i)=>({id:'p'+(i+1),name:'Nguyễn Văn Học Sinh '+(i+1)}));
const config={taskMode:'templates',eventShare:.15,eventPreset:'compact'};
function deck(questions){
  const qs=structuredClone(questions||[...reference.questions.map(q=>({...q,sourceSetId:reference.id})),...worksheet.questions]);
  return {id:'combined-test',title:'Đề cương và phiếu',questions:qs,taskTemplates:defaultTaskTemplates(qs).templates};
}
const start=(s=r.createSessionV3(students,config),mode='single')=>r.acknowledgeNames(r.resolvePending(r.beginNameDraw(s,{mode,rng:()=>0})));
const part=s=>r.activeParticipant(s);
const opts=d=>({deckId:d.id,taskTemplates:d.taskTemplates});
function targetValue(entries,id){const i=entries.findIndex(e=>e.id===id||e.templateId===id);assert.ok(i>=0,'eligible '+id);return (entries.slice(0,i).reduce((n,e)=>n+e.weight,0)+entries[i].weight/2)/entries.reduce((n,e)=>n+e.weight,0);}
function pending(s,d,id,{tail=0}={}){
  const entries=r.questionEntriesV3(s,d.questions,opts(d));let call=0;
  return r.beginQuestionDraw(s,{questions:d.questions,...opts(d),rng:()=>call++===0?targetValue(entries,id):tail});
}
const draw=(s,d,id,options)=>r.resolvePending(pending(s,d,id,options));
function restore(s,d){
  return validateState(JSON.parse(JSON.stringify({version:1,classes:[{id:'c',name:'7C',students}],decks:[d],selectedClassId:'c',selectedDeckId:d.id,settings:{...config},sessions:{c:s}}))).sessions.c;
}
function answer(s,count=part(s).pack.length){
  s=r.acknowledgePack(s);
  for(const [i,q] of part(s).pack.entries())s=r.gradeAssignment(s,{questionId:q.id,correct:i<count});
  return r.settleParticipant(s);
}

test('V5 keeps the 24 core definitions plus real coverage of all outline types, with explicit unavailable reasons',()=>{
  const core=defaultTaskTemplates().templates;
  assert.equal(core.length,24);assert.equal(core.reduce((n,t)=>n+t.weight,0),100);
  const d=deck(),report=inspectTaskTemplates(d.questions,d.taskTemplates);
  assert.equal(d.taskTemplates.length,26);assert.equal(report.entries.length,26);assert.equal(report.sourceCount,56);assert.equal(report.questionCount,56);
  assert.equal(d.taskTemplates.reduce((n,t)=>n+t.weight,0),106);
  const seven=reference.questions.filter(q=>q.type==='essay'),partial=inspectTaskTemplates(seven,defaultTaskTemplates(seven).templates);
  assert.equal(partial.entries.length,8);assert.ok(partial.disabledTemplates.some(t=>t.templateId==='v5-tn-6'&&/Cần 6, hiện có 0/.test(t.reason)));
  const short=deck(reference.questions.filter(q=>q.type==='short'));
  assert.equal(inspectTaskTemplates(short.questions,short.taskTemplates).sourceCount,4);
});

test('template/event budgets use 85/15 exactly and normalize the seven compact card weights by eligibility',()=>{
  const d=deck(),session=r.createSessionV3(students,config);session.players.at(-1).safe=true;
  const s=start(session),entries=r.questionEntriesV3(s,d.questions,opts(d));
  const tasks=entries.filter(e=>e.kind==='question'),events=entries.filter(e=>e.kind==='event');
  assert.equal(events.length,7);assert.ok(Math.abs(tasks.reduce((n,e)=>n+e.weight,0)-85)<1e-10);assert.ok(Math.abs(events.reduce((n,e)=>n+e.weight,0)-15)<1e-10);
  assert.equal(events.find(e=>e.eventId==='shield').weight,4);assert.equal(events.find(e=>e.eventId==='oct').weight,1);
  assert.ok(Math.abs(tasks.find(e=>e.templateId==='v5-tn-6').weight-85*6/106)<1e-12);
  const freshEntries=r.questionEntriesV3(start(),d.questions,opts(d));assert.ok(!freshEntries.some(e=>e.eventId==='revive'));
  assert.ok(Math.abs(freshEntries.filter(e=>e.kind==='event').reduce((n,e)=>n+e.weight,0)-15)<1e-10);
  d.taskTemplates.forEach(t=>t.enabled=false);
  assert.deepEqual(r.questionEntriesV3(start(),d.questions,opts(d)),[]);
  assert.throws(()=>r.beginQuestionDraw(start(),{questions:d.questions,...opts(d)}),/Không còn/);
});

test('6 TN is six sampled real sources, TL04 one exact essay, and fixed TL01–07 remains all seven',()=>{
  const d=deck();
  let s=draw(start(),d,'v5-tn-6');
  assert.equal(part(s).pack.length,6);assert.ok(part(s).pack.every(q=>q.type==='mcq'));
  assert.equal(new Set(part(s).pack.map(templateSourceKey)).size,6);
  assert.deepEqual(part(s).pack.map(q=>q.sourceNumber),[1,2,3,4,5,6]);
  s=draw(start(),d,'v5-tl-04');assert.deepEqual(part(s).pack.map(q=>q.sourceNumber),[4]);
  s=draw(start(),d,'v5-tl-123');assert.deepEqual(part(s).pack.map(q=>q.sourceNumber),[1,2,3]);
  s=draw(start(),d,'v5-tl-all7');assert.deepEqual(part(s).pack.map(q=>q.sourceNumber),[1,2,3,4,5,6,7]);
  const limited=deck(d.questions.filter(q=>q.type!=='mcq'||q.sourceNumber<5));
  const report=r.questionPoolStatus(start(),limited.questions,opts(limited));
  assert.ok(report.disabledTemplates.some(t=>t.templateId==='v5-tn-6'&&/Cần 6, hiện có 4/.test(t.reason)));
  assert.ok(!r.questionEntriesV3(start(),limited.questions,opts(limited)).some(e=>e.templateId==='v5-tn-6'));
});

test('mixed and worksheet packages retain the exact section, original numbering and all TF statements',()=>{
  const d=deck();
  let s=draw(start(),d,'v5-mixed-sheet');assert.deepEqual(part(s).pack.map(q=>q.type),['mcq','mcq','short','tf']);
  assert.ok(part(s).pack.slice(2).every(q=>q.sourceSetId===WORKSHEET_SOURCE_SET));
  s=draw(start(),d,'v5-sheet-dual');assert.deepEqual(part(s).pack.map(q=>q.sourceNumber),[9,10]);
  s=draw(start(),d,'v5-sheet-levels');assert.deepEqual(part(s).pack.map(q=>q.sourceNumber),[1,5,9]);
  for(const [id,n] of [['v5-sheet-malacca',12],['v5-sheet-terrain',13],['v5-sheet-gupta',14],['v5-sheet-nature',15]]){
    s=restore(draw(start(),d,id),d);assert.equal(part(s).pack[0].sourceNumber,n);assert.equal(part(s).pack[0].statements.length,4);
  }
  assert.deepEqual(part(s).pack[0].manualReviewStatementIds,['D']);
  assert.ok(!d.questions.some(q=>q.sourceSetId===WORKSHEET_SOURCE_SET&&q.sourceNumber===11));
});

test('all source IDs and settings freeze before animation and survive reload; modified counts are rejected',()=>{
  const d=deck();let s=restore(pending(start(),d,'v5-tn-6',{tail:.99999}),d);
  const ids=s.pendingDraw.pack.map(q=>q.id);assert.equal(ids.length,6);
  const altered=structuredClone(s);altered.pendingDraw.pack.pop();assert.throws(()=>restore(altered,d),/khớp/);
  const changed=structuredClone(s);changed.pendingDraw.entry.questionIds[0]=d.questions.find(q=>q.type==='essay').id;assert.throws(()=>restore(changed,d),/khớp|đúng thành phần|đổi câu/);
  const geometry=structuredClone(s);geometry.pendingDraw.wheels[0].entries[0].weight*=2;assert.throws(()=>restore(geometry,d),/Diện tích/);
  s=restore(r.resolvePending(s),d);assert.deepEqual(part(s).pack.map(q=>q.id),ids);
  s=restore(r.resolvePending(s),d);assert.deepEqual(part(s).pack.map(q=>q.id),ids);
});

test('independent twins keep complete disjoint tasks, even with one dynamic template and a hostile constant RNG',()=>{
  const d=deck(reference.questions.filter(q=>q.type==='mcq'&&q.sourceNumber<=12));d.taskTemplates=d.taskTemplates.filter(t=>t.id==='v5-tn-6');
  let s=start(r.createSessionV3(students,{...config,events:false}),'twins');
  s=restore(answer(draw(s,d,'v5-tn-6')),d);const first=part(s).pack.map(templateSourceKey);
  s=restore(r.advanceParticipant(s),d);
  // Even a concurrent external edit cannot change the second half's saved bank.
  const frozen=r.questionEntriesV3(s,[],{deckId:d.id,taskTemplates:[]});assert.equal(frozen.length,1);
  s=restore(answer(r.resolvePending(r.beginQuestionDraw(s,{questions:[],deckId:d.id,taskTemplates:[],rng:()=>0}))),d);
  assert.equal(part(s).pack.length,6);assert.ok(part(s).pack.every(q=>!first.includes(templateSourceKey(q))));
  const restored=restore(r.undo(s),d);assert.equal(restored.turn,null);assert.equal(restored.round,1);assert.ok(restored.players.every(p=>p.score===10));
});

test('all-seven TL is disabled for only-seven independent twins and becomes legal only under explicit sharing',()=>{
  const d=deck(reference.questions.filter(q=>q.type==='essay'));
  let s=start(r.createSessionV3(students,{...config,events:false}),'twins');
  const report=r.questionPoolStatus(s,d.questions,opts(d));
  assert.ok(report.disabledTemplates.some(t=>t.templateId==='v5-tl-all7'&&/sinh đôi/.test(t.reason)));
  d.taskTemplates=d.taskTemplates.filter(t=>t.id==='v5-tl-all7');
  assert.equal(r.questionPoolStatus(s,d.questions,opts(d)).sharedRequired,true);
  assert.throws(()=>r.beginQuestionDraw(s,{questions:d.questions,...opts(d),rng:()=>0}),/dùng chung/);
  s=r.resolvePending(r.beginQuestionDraw(s,{questions:d.questions,...opts(d),rng:()=>0,allowSharedQuestion:true}));
  assert.equal(part(s).pack.length,7);s=answer(s);s=r.advanceParticipant(s);s=restore(answer(draw(s,d,'v5-tl-all7')),d);assert.equal(part(s).pack.length,7);
});

test('lucky freezes both complete random packages, resolves without redrawing, and consumes the turn event budget',()=>{
  const d=deck();let s=restore(r.resolvePending(pending(start(),d,'event:lucky')),d);
  const choices=part(s).event.choices;assert.equal(choices.length,2);assert.notEqual(choices[0].id,choices[1].id);
  assert.ok(choices.every(e=>e.questionIds.length===e.taskCount));
  const ids=choices[1].questionIds.slice();s=r.applyEvent(s,{choiceId:choices[1].id,questions:[],rng:()=>{throw new Error('must not redraw');}});
  assert.deepEqual(part(s).pack.map(q=>q.id),ids);s=restore(s,d);
  assert.ok(r.questionEntriesV3(s,d.questions,opts(d)).every(e=>e.kind!=='event'));
});

test('rubric totals govern strict safety, retain all per-question credits, and repeated grade operations are idempotent',()=>{
  const d=deck();let s=draw(start(),d,'v5-tn-6');s=restore(answer(s,3),d);
  assert.equal(part(s).result.earnedPoints,3);assert.equal(part(s).result.maxPoints,6);assert.equal(part(s).result.passed,false);
  s=restore(answer(draw(start(),d,'v5-tn-6'),4),d);assert.equal(part(s).result.earnedPoints,4);assert.equal(part(s).result.passed,true);
  s=r.acknowledgePack(draw(start(),d,'v5-sheet-terrain'));
  const q=part(s).pack[0],criteria=['A','B','C','D'].map((id,i)=>({id,label:'Ý '+id,earned:i<3?.25:0,max:.25}));
  s=r.gradeAssignment(s,{questionId:q.id,criteria,earnedPoints:.75,maxPoints:1,operationId:'tf-grade'});
  assert.deepEqual(r.gradeAssignment(s,{questionId:q.id,criteria,earnedPoints:.75,maxPoints:1,operationId:'tf-grade'}),s);
  assert.throws(()=>r.gradeAssignment(s,{questionId:q.id,earnedPoints:.5,maxPoints:1,operationId:'tf-grade'}),/kết quả khác/);
  s=restore(r.settleParticipant(s),d);assert.equal(part(s).result.correct,0);assert.equal(part(s).result.safetyRatio,.75);assert.equal(part(s).result.passed,true);
  assert.equal(part(s).result.earnedPoints,.75);
});

test('source identities persist across merged containers, and frozen V4 turns do not acquire V5 semantics',()=>{
  const d=deck(),q=worksheet.questions[0];assert.equal(r.sourceQuestionKey(q,'new-container'),WORKSHEET_SOURCE_SET+'::c01');
  const a={...q,deckId:'other-container'};assert.equal(r.sourceQuestionKey(a),r.sourceQuestionKey(q));
  let s=r.createSessionV3(students,{taskMode:'slots',events:false});s=r.beginNameDraw(s,{rng:()=>0});s.settings.taskMode='templates';
  s=r.acknowledgeNames(r.resolvePending(s));assert.equal(s.turn.settings.taskMode,'slots');
  s=r.resolvePending(r.beginQuestionDraw(s,{questions:d.questions,deckId:d.id,wheelSlots:[],taskTemplates:d.taskTemplates,rng:()=>0}));
  assert.equal(part(s).pack.length,1);assert.equal(part(s).assignedSlot.slotKind,'single');restore(s,d);
});

test('uniform single-component source exposure is distinct from template probability and marked conditional in twins',()=>{
  const d=deck(),six=inspectTaskTemplates(d.questions,d.taskTemplates).entries.find(e=>e.templateId==='v5-tn-6');
  six.weight=100;
  const exposure=templateQuestionExposure([six],d.questions);assert.equal(exposure.length,30);assert.ok(exposure.every(item=>item.probability===.2&&!item.conditional));
  assert.ok(templateQuestionExposure([six],d.questions,{conditional:true}).every(item=>item.conditional));
  const concrete=resolveTaskTemplate(six,d.questions,()=>.99999);assert.equal(concrete.questionIds.length,6);assert.equal(new Set(concrete.questionIds).size,6);
});

test('extended-library swap preserves the announced type and calculation level with an explicit one-source trace',()=>{
  const d=deck();let s=start(r.createSessionV3(students,{...config,eventPreset:'all'}));
  s=r.applyEvent(draw(s,d,'event:swap'));
  const afterCard=r.questionEntriesV3(s,d.questions,opts(d));
  assert.ok(!afterCard.some(e=>e.templateId==='v5-sheet-dual'));
  s=draw(s,d,'v5-sheet-levels');const before=part(s).pack.map(q=>q.id),first=part(s).pack[0];
  const essay=d.questions.find(q=>q.type==='essay');assert.throws(()=>r.swapAssignment(s,{questionId:first.id,replacementId:essay.id,questions:d.questions}),/phạm vi/);
  s=restore(r.swapAssignment(s,{questionId:first.id,questions:d.questions,rng:()=>0}),d);
  assert.equal(part(s).pack[0].worksheetKind,'sum');assert.notEqual(part(s).pack[0].id,first.id);
  assert.deepEqual(part(s).assignedSlot.questionIds,before);assert.equal(part(s).changedByCard.previousQuestionId,first.id);
});
