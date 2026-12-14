import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as rules from '../v3-rules.mjs';
import {defaultTaskTemplates,expandedTaskTemplates,inspectTaskTemplates,resolveTaskTemplate,templateSourceKey,taskTemplateProblem,MAX_TASK_TEMPLATES,WORKSHEET_SOURCE_SET} from '../task-templates.mjs';

const reference=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const worksheet=JSON.parse(fs.readFileSync(new URL('../assets/worksheet-calculator-v1.json',import.meta.url),'utf8'));
const bank=()=>structuredClone([...reference.questions.map(q=>({...q,sourceSetId:reference.id})),...worksheet.questions]);
const inspect=questions=>inspectTaskTemplates(questions,expandedTaskTemplates(questions,{report:false}).templates);
const fixedSignature=entry=>entry.eligibleComponents.every(part=>part.kind==='fixed')?entry.eligibleComponents.flatMap(part=>part.questionIds).sort().join('|'):null;

test('expanded library retains V5 definitions and adds 130 deterministic, valid branches',()=>{
  const questions=bank(),before=structuredClone(questions),original=defaultTaskTemplates(questions).templates;
  const expanded=expandedTaskTemplates(questions),report=inspectTaskTemplates(questions,expanded.templates);
  assert.equal(original.length,26);assert.equal(expanded.templates.length,156);assert.equal(report.entries.length,156);
  assert.deepEqual(expanded.templates.slice(0,original.length),original);assert.deepEqual(expanded.skipped,[]);
  assert.ok(expanded.templates.slice(original.length).every(t=>t.weight===2));
  assert.equal(expanded.templates.reduce((sum,t)=>sum+t.weight,0),366);
  assert.equal(new Set(expanded.templates.map(t=>t.id)).size,156);
  assert.ok(expanded.templates.every(t=>!taskTemplateProblem(t)));
  assert.deepEqual(expandedTaskTemplates(questions.slice().reverse()),expanded);
  assert.deepEqual(questions,before);
});

test('all seven TL singles, all 21 TL pairs, all 35 TL triples and all 30 TN singles have exact unique sources',()=>{
  const questions=bank(),report=inspect(questions),byId=new Map(questions.map(q=>[q.id,q]));
  const fixed=report.entries.filter(fixedSignature),keys=fixed.map(fixedSignature);
  assert.equal(new Set(keys).size,keys.length);
  const sources=entry=>entry.eligibleComponents.flatMap(part=>part.questionIds.map(id=>byId.get(id)));
  for(const [count,expected] of [[1,7],[2,21],[3,35]])assert.equal(fixed.filter(entry=>entry.taskCount===count&&sources(entry).every(q=>q.type==='essay')).length,expected);
  const singleTN=fixed.filter(entry=>entry.taskCount===1&&sources(entry)[0].type==='mcq');
  assert.deepEqual(singleTN.map(entry=>sources(entry)[0].sourceNumber).sort((a,b)=>a-b),Array.from({length:30},(_,i)=>i+1));
});

test('PickerWheel numbered combinations resolve exactly, with no extra source draw',()=>{
  const questions=bank(),report=inspect(questions);
  for(const numbers of [[1,2],[2,4,8],[1,2,4],[2,4,8,10],[3,6],[6,9],[1,2,3,4],[1,6],[2,10],[26,30]]){
    const id='v51-tn-'+numbers.map(n=>String(n).padStart(2,'0')).join('-');
    const entry=report.entries.find(e=>e.templateId===id);assert.ok(entry,id);
    const result=resolveTaskTemplate(entry,questions,()=>{throw new Error('A fixed task must not sample other sources');});
    assert.deepEqual(result.questions.map(q=>q.sourceNumber),numbers);
    assert.ok(result.questions.every(q=>q.type==='mcq'));
  }
});

test('6 TN plus exact TL 01+02+03 is nine frozen sources, independent of later edits',()=>{
  const questions=bank(),templates=expandedTaskTemplates(questions).templates;
  let session=rules.createSessionV3([{id:'student',name:'Học sinh thử nghiệm'}],{taskMode:'templates',events:false});
  session=rules.acknowledgeNames(rules.resolvePending(rules.beginNameDraw(session,{rng:()=>0})));
  const entries=rules.questionEntriesV3(session,questions,{deckId:'test',taskTemplates:templates});
  const i=entries.findIndex(entry=>entry.templateId==='v51-tn6-tl123');assert.ok(i>=0);
  const value=(entries.slice(0,i).reduce((sum,e)=>sum+e.weight,0)+entries[i].weight/2)/entries.reduce((sum,e)=>sum+e.weight,0);
  let calls=0;session=rules.beginQuestionDraw(session,{questions,deckId:'test',taskTemplates:templates,rng:()=>calls++===0?value:0});
  const frozen=session.pendingDraw.pack.map(q=>q.id);
  assert.equal(frozen.length,9);assert.equal(new Set(session.pendingDraw.pack.map(templateSourceKey)).size,9);
  questions.length=0;templates.length=0;
  session=rules.resolvePending(session);
  const pack=rules.activeParticipant(session).pack;
  assert.deepEqual(pack.map(q=>q.id),frozen);assert.equal(pack.filter(q=>q.type==='mcq').length,6);
  assert.deepEqual(pack.filter(q=>q.type==='essay').map(q=>q.sourceNumber),[1,2,3]);
});

test('seven-TL-only banks still offer 75 complete tasks; unavailable types stay explained',()=>{
  const questions=bank().filter(q=>q.type==='essay'),expanded=expandedTaskTemplates(questions),report=inspectTaskTemplates(questions,expanded.templates);
  assert.equal(report.entries.length,75);assert.equal(report.sourceCount,7);
  assert.ok(report.entries.every(entry=>entry.eligibleComponents.every(part=>part.questionIds.every(id=>questions.some(q=>q.id===id)))));
  assert.ok(expanded.skipped.some(t=>t.id==='v51-tn-02-04-08'&&/Chưa có TN 02/.test(t.reason)));
  assert.ok(report.entries.some(entry=>entry.templateId==='v5-tl-all7'&&entry.taskCount===7));
});

test('missing or disabled exact members disable the entire template and preserve its published numbers',()=>{
  const questions=bank(),templates=expandedTaskTemplates(questions).templates;
  questions.find(q=>q.type==='mcq'&&q.sourceNumber===8).enabled=false;
  questions.splice(questions.findIndex(q=>q.type==='essay'&&q.sourceNumber===6),1);
  const report=inspectTaskTemplates(questions,templates);
  for(const id of ['v51-tn-02-04-08','v51-tn-02-04-08-10','v5-tl-all7']){
    assert.ok(!report.entries.some(entry=>entry.templateId===id));
    assert.ok(report.disabledTemplates.some(entry=>entry.id===id&&/Thiếu/.test(entry.reason)));
  }
  assert.equal(templates.find(t=>t.id==='v51-tn-02-04-08').label,'TN 02+04+08');
  const fresh=expandedTaskTemplates(questions);
  assert.ok(fresh.skipped.some(entry=>entry.id==='v51-tn-02-04-08'&&/TN 08/.test(entry.reason)));
  assert.ok(inspectTaskTemplates(questions,fresh.templates).entries.some(e=>e.templateId==='v51-tn-02-04'));
});

test('all 56 real sources remain reachable, with whole worksheet TF blocks and no invented C11',()=>{
  const questions=bank(),report=inspect(questions);
  assert.equal(report.sourceCount,56);assert.equal(report.questionCount,56);
  const reachable=new Set(report.entries.flatMap(entry=>entry.eligibleComponents.flatMap(part=>part.questionIds)));
  assert.ok(questions.every(q=>reachable.has(q.id)));
  const entry=report.entries.find(e=>e.templateId==='v51-sheet-tf-12-14');
  const resolved=resolveTaskTemplate(entry,questions,()=>0);
  assert.deepEqual(resolved.questions.map(q=>q.sourceNumber),[12,14]);
  assert.ok(resolved.questions.every(q=>q.sourceSetId===WORKSHEET_SOURCE_SET&&q.statements.length===4));
  assert.ok(!questions.some(q=>q.sourceSetId===WORKSHEET_SOURCE_SET&&q.sourceNumber===11));
  assert.equal(questions.find(q=>q.sourceSetId===WORKSHEET_SOURCE_SET&&q.sourceNumber===15).statements.find(s=>s.label==='D').answer,null);
});

test('large banks stop at 250 definitions without enumerating every combination',()=>{
  const questions=Array.from({length:1000},(_,i)=>({id:'large-essay-'+(i+1),sourceSetId:'large',sourceNumber:i+1,type:'essay',enabled:true}));
  const {templates}=expandedTaskTemplates(questions,{report:false});
  assert.equal(templates.length,MAX_TASK_TEMPLATES);assert.equal(new Set(templates.map(t=>t.id)).size,MAX_TASK_TEMPLATES);
  assert.ok(templates.every(t=>!taskTemplateProblem(t)));
  const report=inspectTaskTemplates(questions,templates);
  assert.ok(report.entries.length>200);assert.equal(report.sourceCount,1000);
});

test('ambiguous repeated source numbers cannot quietly bind to a different subject or imported deck',()=>{
  const questions=bank(),first=questions.find(q=>q.type==='mcq'&&q.sourceNumber===2);
  questions.push({...first,id:'another-source',sourceSetId:'another-deck'});
  const expanded=expandedTaskTemplates(questions),report=inspectTaskTemplates(questions,expanded.templates);
  assert.ok(expanded.skipped.some(e=>e.id==='v51-tn-02-04-08'&&/nhiều môn\/phần/.test(e.reason)));
  assert.ok(!report.entries.some(e=>e.templateId==='v51-tn-02-04-08'));
});
