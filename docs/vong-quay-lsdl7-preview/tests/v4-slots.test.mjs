import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as r from '../v3-rules.mjs';
import {parseWheelSlots,defaultWheelSlots,inspectWheelSlots,slotQuestionExposure} from '../wheel-slots.mjs';
import {validateState} from '../validation.mjs';

const reference=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const students=Array.from({length:24},(_,i)=>({id:'p'+(i+1),name:'Nguyễn Văn Học Sinh '+(i+1)}));
const deck=()=>({...structuredClone(reference),wheelSlots:defaultWheelSlots(reference.questions).slots});
const config={taskMode:'slots',eventShare:.18};
const start=(s=r.createSessionV3(students,config),mode='single')=>r.acknowledgeNames(r.resolvePending(r.beginNameDraw(s,{mode,rng:()=>0})));
const part=s=>r.activeParticipant(s);
const options=d=>({deckId:d.id,wheelSlots:d.wheelSlots});
function at(entries,id){const index=entries.findIndex(e=>e.id===id);assert.ok(index>=0,`Eligible entry ${id}`);return (entries.slice(0,index).reduce((sum,e)=>sum+e.weight,0)+entries[index].weight/2)/entries.reduce((sum,e)=>sum+e.weight,0);}
function pending(s,d,id,tail=[]){
  const entries=r.questionEntriesV3(s,d.questions,options(d));let index=0;
  const random=[at(entries,id),...tail];
  return r.beginQuestionDraw(s,{questions:d.questions,...options(d),rng:()=>random[index++]??0});
}
const draw=(s,d,id)=>r.resolvePending(pending(s,d,id));
function restore(s,d=deck()){
  const state={version:1,classes:[{id:'class',name:'7C',students}],decks:[d],selectedClassId:'class',selectedDeckId:d.id,
    settings:{taskMode:'slots'},sessions:{class:s}};
  return validateState(JSON.parse(JSON.stringify(state))).sessions.class;
}
function answer(s,correctCount=part(s).pack.length){
  s=r.acknowledgePack(s);
  for(const [index,q] of part(s).pack.entries())s=r.gradeAssignment(s,{questionId:q.id,correct:index<correctCount});
  return r.settleParticipant(s);
}
const findBundle=(s,d,label)=>r.questionEntriesV3(s,d.questions,options(d)).find(e=>e.slotKind==='bundle'&&e.label===label);

test('reference helpers create exactly the 18 valid examples; seven essays do not invent TN or TL08',()=>{
  const examples=defaultWheelSlots(reference.questions);assert.equal(examples.slots.length,18);assert.deepEqual(examples.skipped,[]);
  const seven=reference.questions.filter(q=>q.type==='essay'),limited=defaultWheelSlots(seven);
  assert.equal(limited.slots.length,4);assert.equal(limited.skipped.length,14);
  assert.ok(limited.slots.every(slot=>slot.questionIds.every(id=>seven.some(q=>q.id===id))));
  const invalid=parseWheelSlots('1,3\n8,10',seven,{type:'essay'});
  assert.equal(invalid.slots.length,1);assert.equal(invalid.errors.length,1);assert.match(invalid.errors[0].message,/Không có TL 8/);
});

test('paste parser preserves exact IDs, mixed types, scopes, duplicates and announced task count',()=>{
  const parsed=parseWheelSlots('2,4,8\nTN 18 + TÍNH 01 + ĐS 01',reference.questions,{type:'mcq'});
  assert.deepEqual(parsed.errors,[]);assert.equal(parsed.slots.length,2);
  const inspected=inspectWheelSlots(reference.questions,parsed.slots);
  const bundle=inspected.entries.find(e=>e.label==='TN 02 + 04 + 08');
  assert.deepEqual(bundle.questions.map(q=>q.sourceNumber),[2,4,8]);
  assert.deepEqual(inspected.entries.find(e=>e.label==='TN 18 + TÍNH 01 + ĐS 01').questions.map(q=>q.type),['mcq','short','tf']);
  assert.ok(parseWheelSlots('1,1',reference.questions,{type:'mcq'}).errors.length);
  assert.ok(parseWheelSlots('1,3\n3,1',reference.questions,{type:'mcq'}).errors.length);
  const duplicate=[...reference.questions,{...reference.questions[0],id:'another-section',subject:'geography',sectionLabel:'Phần khác'}];
  assert.match(parseWheelSlots('1,3',duplicate,{type:'mcq'}).errors[0].message,/nhiều môn\/phần/);
  assert.equal(parseWheelSlots('1,3',duplicate,{type:'mcq',subject:'history'}).slots.length,1);
  assert.ok(parseWheelSlots('1,2,3,4,5,6,7,8,9,10,11',reference.questions).errors.length);
});

test('whole TF and its child cannot appear together; custom title cannot lie about the actual question IDs',()=>{
  const whole={...reference.questions.find(q=>q.type==='tf'),id:'whole',sourceQuestionId:'tf-parent'};
  const child={...whole,id:'child-a',parentQuestionId:'tf-parent',statementLabel:'a'};
  const rejected=inspectWheelSlots([whole,child],[{id:'bad',questionIds:['whole','child-a'],label:'ĐS 01 + 01a'}]);
  assert.ok(rejected.disabledSlots[0].reason.includes('câu nguồn'));assert.equal(rejected.bundles,0);
  const sample=defaultWheelSlots(reference.questions).slots.find(slot=>slot.label==='TN 02 + 04 + 08');
  const entry=inspectWheelSlots(reference.questions,[{...sample,label:'TL 99'}]).entries.find(e=>e.slotKind==='bundle');
  assert.equal(entry.label,'TN 02 + 04 + 08');assert.equal(entry.title,'TL 99');
});

test('question budget stays 82 percent with 42 questions or only seven; every source remains a real single wedge',()=>{
  const d=deck(),s=start();
  for(const qs of [d.questions,d.questions.filter(q=>q.type==='essay')]){
    const entries=r.questionEntriesV3(s,qs,options(d)),total=entries.reduce((sum,e)=>sum+e.weight,0);
    const questionWeight=entries.filter(e=>e.kind==='question').reduce((sum,e)=>sum+e.weight,0);
    assert.ok(Math.abs(questionWeight/total-.82)<1e-12);
    assert.equal(entries.filter(e=>e.slotKind==='single').length,qs.length);
    assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
  }
  const off=start(r.createSessionV3(students,{...config,events:false}));
  const entries=r.questionEntriesV3(off,d.questions,options(d));
  assert.ok(entries.every(e=>e.kind==='question'));assert.ok(Math.abs(entries.reduce((sum,e)=>sum+e.weight,0)-100)<1e-9);
});

test('landing single 01 never pads another task; bundles hand out exactly their ordered question IDs',()=>{
  const d=deck();let s=start(r.createSessionV3(students,{...config,packSize:3,events:false}));
  s=draw(s,d,d.questions[0].id);assert.deepEqual(part(s).pack.map(q=>q.id),[d.questions[0].id]);
  for(const label of ['TN 02 + 04 + 08','TN 18 + TÍNH 01 + ĐS 01','TL 01 + 02 + 03']){
    s=start();const entry=findBundle(s,d,label);s=draw(s,d,entry.id);
    assert.deepEqual(part(s).pack.map(q=>q.id),entry.questionIds);assert.equal(part(s).assignedSlot.label,label);
  }
});

test('ten-task packages survive draw reload, full grading, result reload and strict >50 percent',()=>{
  const d=deck(),slot=parseWheelSlots('1,2,3,4,5,6,7,8,9,10',d.questions,{type:'mcq'}).slots[0];d.wheelSlots=[slot];
  let s=start(r.createSessionV3(students,{...config,events:false}));
  s=restore(pending(s,d,'slot:'+slot.id),d);const frozen=s.pendingDraw.pack.map(q=>q.id);
  assert.equal(frozen.length,10);s=restore(r.resolvePending(s),d);assert.deepEqual(part(s).pack.map(q=>q.id),frozen);
  s=restore(answer(s,10),d);assert.equal(part(s).result.reward,20);assert.equal(part(s).result.scoreAfter,30);assert.equal(part(s).result.passed,true);
  s=start(r.createSessionV3(students,{...config,events:false}));s=answer(draw(s,d,'slot:'+slot.id),5);assert.equal(part(s).result.passed,false);
  s=start(r.createSessionV3(students,{...config,events:false}));s=answer(draw(s,d,'slot:'+slot.id),6);assert.equal(part(s).result.passed,true);
});

test('pending package tampering and visual label/partition tampering are rejected before restore',()=>{
  const d=deck(),s=start(),entry=findBundle(s,d,'TN 02 + 04 + 08'),drawn=pending(s,d,entry.id);
  const cut=structuredClone(drawn);cut.pendingDraw.pack.pop();assert.throws(()=>restore(cut,d),/khớp chính xác/);
  const changed=structuredClone(drawn);changed.pendingDraw.entry.questionIds[1]=d.questions[20].id;assert.throws(()=>restore(changed,d),/khớp/);
  const label=structuredClone(drawn);label.pendingDraw.wheels[0].entries[0].label='TL 99';assert.throws(()=>restore(label,d),/Nhãn/);
  const missing=structuredClone(drawn);missing.pendingDraw.wheels[0].entries.pop();assert.throws(()=>restore(missing,d),/thiếu ô/);
});

test('twins exclude an entire overlapping bundle and preserve the separate answer/results through undo',()=>{
  const d=deck(),initial=r.createSessionV3(students,{...config,events:false});let s=start(initial,'twins');
  const entry=findBundle(s,d,'TN 02 + 04 + 08');s=answer(draw(s,d,entry.id));const firstIds=part(s).pack.map(q=>q.id);
  s=restore(r.advanceParticipant(s),d);
  const secondEntries=r.questionEntriesV3(s,d.questions,options(d));
  assert.ok(secondEntries.every(e=>e.kind!=='question'||e.questionIds.every(qid=>!firstIds.includes(qid))));
  const report=r.questionPoolStatus(s,d.questions,options(d));assert.ok(report.disabledSlots.some(slot=>slot.slotId===entry.slotId&&slot.reason.includes('bạn còn lại')));
  s=restore(answer(draw(s,d,secondEntries[0].id)),d);assert.notEqual(s.turn.participants[0].playerId,s.turn.participants[1].playerId);
  const reverted=restore(r.undo(s),d);assert.deepEqual(reverted.players,initial.players);assert.equal(reverted.turn,null);
});

test('a twin package cannot consume all available sources before its partner; explicit sharing is honored',()=>{
  const d=deck();d.questions=d.questions.slice(0,2);d.wheelSlots=[{id:'both',questionIds:d.questions.map(q=>q.id),label:'TN 01 + 02',enabled:true,weight:1}];
  let s=start(r.createSessionV3(students,{...config,events:false}),'twins');
  assert.ok(!r.questionEntriesV3(s,d.questions,options(d)).some(e=>e.id==='slot:both'));
  d.wheelSlots.push(...d.questions.map(q=>({id:'hide-'+q.id,questionIds:[q.id],enabled:false,weight:1})));
  assert.equal(r.questionPoolStatus(s,d.questions,options(d)).sharedRequired,true);
  assert.throws(()=>r.beginQuestionDraw(s,{questions:d.questions,...options(d),rng:()=>0}),/dùng chung/);
  s=r.resolvePending(r.beginQuestionDraw(s,{questions:d.questions,...options(d),allowSharedQuestion:true,rng:()=>0}));
  assert.equal(part(s).pack.length,2);s=answer(s);s=r.advanceParticipant(s);
  s=answer(draw(s,d,'slot:both'));assert.equal(part(s).pack.length,2);restore(s,d);
});

test('disabled, filtered and cooling questions disable their whole bundle instead of dropping a member',()=>{
  const d=deck();let s=start(r.createSessionV3(students,{...config,events:false,questionCooldown:2}));
  const bundle=findBundle(s,d,'TN 02 + 04 + 08'),first=bundle.questions[0];
  s.questionStats[`${d.id}::${first.id}`]={asked:1,completed:1,correct:1,wrong:0,lastRound:s.round};
  assert.ok(!r.questionEntriesV3(s,d.questions,options(d)).some(e=>e.id===bundle.id));
  const filtered=d.questions.filter(q=>q.id!==first.id);
  assert.ok(!r.questionEntriesV3(s,filtered,options(d)).some(e=>e.id===bundle.id));
  d.questions.find(q=>q.id===first.id).enabled=false;
  assert.ok(!r.questionEntriesV3(s,d.questions,options(d)).some(e=>e.id===bundle.id));
  for(const q of d.questions.filter(q=>q.enabled!==false))s.questionStats[`${d.id}::${q.id}`]={asked:1,completed:1,correct:1,wrong:0,lastRound:s.round};
  assert.equal(r.questionPoolStatus(s,d.questions,options(d)).cycleReset,true);
});

test('choose, teacher and lucky freeze complete slots and never call the legacy padding path',()=>{
  const d=deck();
  for(const eventId of ['choose','teacher','lucky']){
    let s=start();const desired=findBundle(s,d,'TN 02 + 04 + 08');
    const taskEntries=r.questionEntriesV3(s,d.questions,options(d)).filter(e=>e.kind==='question');
    s=restore(r.resolvePending(pending(s,d,'event:'+eventId,[at(taskEntries,desired.id),0])),d);
    assert.equal(part(s).event.choiceMode,'slots');assert.ok(part(s).event.choices.some(choice=>choice.id===desired.id));
    if(eventId==='lucky')assert.equal(part(s).event.choices.length,2);
    assert.throws(()=>r.applyEvent(s,{choiceId:'hidden'}),/lựa chọn/);
    s=restore(r.applyEvent(s,{choiceId:desired.id,questions:[],rng:()=>.9}),d);
    assert.deepEqual(part(s).pack.map(q=>q.id),desired.questionIds);assert.equal(part(s).pack.length,3);
    assert.ok(r.questionEntriesV3(s,d.questions,options(d)).every(e=>e.kind!=='event'));
  }
});

test('swap remains an explicit one-question change with frozen original slot trace and validated backup',()=>{
  const d=deck();let s=start();s=r.applyEvent(draw(s,d,'event:swap'));
  const desired=findBundle(s,d,'TN 02 + 04 + 08');s=draw(s,d,desired.id);
  const prior=part(s).pack.map(q=>q.id),replacement=d.questions[20];
  s=restore(r.swapAssignment(s,{questionId:prior[1],replacementId:replacement.id,questions:d.questions}),d);
  assert.deepEqual(part(s).pack.map(q=>q.id),[prior[0],replacement.id,prior[2]]);
  assert.deepEqual(part(s).assignedSlot.questionIds,prior);assert.equal(part(s).changedByCard.previousQuestionId,prior[1]);
  const altered=structuredClone(s);altered.turn.participants[0].pack[0]=structuredClone(d.questions[21]);assert.throws(()=>restore(altered,d),/đúng một câu/);
});

test('exposure includes every bundle containing a question and is a one-spin probability',()=>{
  const d=deck(),s=start(),entries=r.questionEntriesV3(s,d.questions,options(d));
  const target=d.questions.find(q=>q.type==='mcq'&&q.number===2),containing=entries.filter(e=>e.questionIds?.includes(target.id));
  const exposure=slotQuestionExposure(entries).find(item=>item.questionId===target.id);
  assert.equal(exposure.slotCount,containing.length);assert.ok(exposure.slotCount>1);
  assert.ok(Math.abs(exposure.probability-containing.reduce((sum,e)=>sum+e.weight,0)/100)<1e-12);
});

test('active legacy turns keep their old package rule after changing the next-turn setting',()=>{
  const d=deck();let s=r.createSessionV3(students,{events:false});
  s=r.beginNameDraw(s,{rng:()=>0});s.settings.taskMode='slots';
  s=r.acknowledgeNames(r.resolvePending(s));assert.equal(s.turn.settings.taskMode,'legacy');
  s=answer(draw(s,d,d.questions[0].id));assert.equal(part(s).pack.length,2);
  s=start(r.nextTurn(s));assert.equal(s.turn.settings.taskMode,'slots');
  s=draw(s,d,d.questions[1].id);assert.equal(part(s).pack.length,1);restore(s,d);
});

test('stale editable slot references remain recoverable and are reported as disabled',()=>{
  const d=deck();d.wheelSlots.push({id:'stale',label:'TL 08',questionIds:['removed-question'],enabled:true,weight:1});
  let s=restore(start(),d);
  const report=r.questionPoolStatus(s,d.questions,options(d));
  assert.ok(report.disabledSlots.some(item=>item.slotId==='stale'&&item.reason.includes('không tồn tại')));
  assert.ok(!r.questionEntriesV3(s,d.questions,options(d)).some(entry=>entry.id==='slot:stale'));
});
