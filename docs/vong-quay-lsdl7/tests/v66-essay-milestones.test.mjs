import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {projectTaskWheel,equalTaskWheel} from '../task-wheel-view.mjs';
import {expandedTaskTemplates,inspectTaskTemplates,resolveTaskTemplate} from '../task-templates.mjs';

const reference=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const worksheet=JSON.parse(fs.readFileSync(new URL('../assets/worksheet-calculator-v1.json',import.meta.url),'utf8'));
const questions=[...reference.questions.map(q=>({...q,sourceSetId:reference.id})),...worksheet.questions];
const originals=inspectTaskTemplates(questions,expandedTaskTemplates(questions,{report:false}).templates).entries;
const events=['lucky','shield','double'].map((eventId,i)=>({id:'event:'+eventId,eventId,kind:'event',label:'THẺ '+eventId,weight:1+i}));
const entries=[...originals,...events];
const total=items=>items.reduce((sum,item)=>sum+item.weight,0);
const expected=['TL 01–07','TL 01','TL 02','TL 03','TL 04','TL 05','TL 06','TL 07','TL 01+02','TL 06+07','TL 01+02+03','TL 05+06+07'];

test('expanded question bank displays real numbered TL singles, 01+02, 06+07, 01+02+03 and 01–07',()=>{
 const view=projectTaskWheel(entries);
 assert.equal(view.grouped,true);
 assert.ok(view.groupCount<=45);
 for(const label of expected){
  const pinned=view.entries.find(e=>e.label===label&&e.exactNumbers);
  assert.ok(pinned,'Missing fixed essay milestone '+label);
  assert.equal(pinned.memberIds.length,1,'An exact TL label may never contain a different combination');
  const original=entries.find(e=>e.id===pinned.memberIds[0]);
  assert.ok(original?.taskTemplate?.components.every(c=>c.kind==='fixed'));
  const resolved=resolveTaskTemplate(original,questions,()=>{throw new Error('Fixed TL groups must not draw randomly');});
  const actual=resolved.questions.map(q=>Number(q.sourceNumber)).sort((a,b)=>a-b);
  const display=actual.length===7&&actual.every((n,i)=>n===i+1)
   ?'TL 01–07':'TL '+actual.map(n=>String(n).padStart(2,'0')).join('+');
  assert.equal(pinned.label,display);
 }
 const all=view.entries.find(e=>e.label==='TL 01–07');
 assert.equal(all.fullLabel,'TL 01/02/03/04/05/06/07');
});
test('visual chance and exact saved winner remain identical after essay numbering',()=>{
 const view=projectTaskWheel(entries);
 assert.ok(Math.abs(total(view.entries)-total(entries))<1e-8);
 const ids=view.entries.flatMap(e=>e.memberIds);
 assert.equal(ids.length,entries.length);
 assert.equal(new Set(ids).size,entries.length);
 for(const entry of entries){
  const projected=projectTaskWheel(entries,entry.id);
  const chosen=projected.entries[projected.winningIndex];
  assert.ok(chosen.memberIds.includes(entry.id),'Winner moved or disappeared: '+entry.id);
  assert.equal(projected.entries.filter(e=>e.memberIds.includes(entry.id)).length,1);
 }
});
test('a missing essay source never invents TL 06+07 or TL 01–07 on the task wheel',()=>{
 const missing=questions.filter(q=>q.type!=='essay'||q.sourceNumber!==7);
 const templates=expandedTaskTemplates(missing,{report:false}).templates;
 const active=inspectTaskTemplates(missing,templates).entries;
 const view=projectTaskWheel([...active,...events]);
 assert.ok(!view.entries.some(e=>e.exactNumbers&&['TL 06+07','TL 01–07'].includes(e.label)));
 assert.ok(view.entries.some(e=>e.exactNumbers&&e.label==='TL 01+02'));
});
test('unverified random or fake numbered TL labels never become false fixed milestones',()=>{
 const fake={id:'fake',kind:'question',slotKind:'template',label:'TL 06+07',weight:2,taskCount:2,
  taskTemplate:{components:[{kind:'random',count:2,filter:{type:'essay'}}]}};
 const view=projectTaskWheel([...entries,fake]);
 assert.equal(view.entries.filter(e=>e.exactNumbers&&e.memberIds.includes(fake.id)).length,0);
 assert.equal(view.entries.filter(e=>e.memberIds.includes(fake.id)).length,1);
});
test('small screen limits total sectors without merging an exact TL label with other combinations',()=>{
 const view=projectTaskWheel(entries,null,{maxGroups:16});
 assert.ok(view.entries.length<=16);
 assert.ok(view.entries.every(e=>!e.exactNumbers||e.memberIds.length===1));
 assert.ok(view.entries.some(e=>e.label==='TL 01–07'&&e.exactNumbers));
 assert.ok(Math.abs(total(view.entries)-total(entries))<1e-8);
});

test('equal TV sectors keep actual weights, all 12 fixed TL milestones and every possible winner',()=>{
 const view=equalTaskWheel(entries);
 assert.ok(view.entries.length<=24);
 assert.ok(view.entries.every(e=>e.weight===1));
 for(const label of expected)assert.ok(view.entries.some(e=>e.exactNumbers&&e.label===label),label);
 const ids=view.entries.flatMap(e=>e.memberIds);
 assert.equal(ids.length,entries.length);
 assert.equal(new Set(ids).size,entries.length);
 assert.ok(Math.abs(view.entries.reduce((sum,e)=>sum+e.probabilityWeight,0)-total(entries))<1e-8);
 for(const entry of entries){
  const chosen=equalTaskWheel(entries,entry.id);
  assert.ok(chosen.entries[chosen.winningIndex].memberIds.includes(entry.id));
 }
});
