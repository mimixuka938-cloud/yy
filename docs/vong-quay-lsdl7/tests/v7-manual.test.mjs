import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../v7-rules.mjs';

const make=()=>R.makeClass('7c','7C',[{id:'a',name:'Nguyễn Văn A'},{id:'b',name:'Trần Văn B'},{id:'c',name:'Lê Văn C'}]);
test('42 explicit editable default slots and identical task odds',()=>{
 const g=make();assert.equal(g.slots.length,42);
 assert.ok(g.slots.some(s=>s.label==='1/2/3/4/5/6/7'));
 for(const label of ['Thầy Phú chọn câu','Trắc nghiệm','Trả lời ngắn','Đúng/Sai','Nhân tên ×8','Ra chơi ôn bài','Chép 30 lần trên bảng'])assert.ok(g.slots.some(s=>s.label===label),label);
 assert.ok(!g.slots.some(s=>/TL TỔ HỢP|GÓI TỔ HỢP|1–7/.test(s.label)));
 assert.ok(R.taskPool(g).every(s=>s.weight===1));
 assert.equal(R.normalizeSlot('01,02,03').label,'1/2/3');assert.throws(()=>R.normalizeSlot('1-7'));
});
test('weighted name draws, twins are distinct, capped x8 and undo',()=>{
 const g=make();R.adjust(g,'a','multiply',8);R.adjust(g,'a','multiply',8);assert.equal(g.students[0].weight,8);
 g.mode='twins';const draws=R.drawName(g,()=>0);assert.equal(draws.length,2);assert.notEqual(g.selected[0],g.selected[1]);assert.equal(draws[0].winnerId,'a');assert.ok(!draws[1].pool.some(x=>x.id==='a'));
 R.undo(g);assert.equal(g.phase,'names');assert.equal(g.students[0].weight,8);
});
test('manual outcomes and lucky cadence only count completed turns',()=>{
 const g=make();for(let i=0;i<3;i++){R.drawName(g,()=>0);R.drawTask(g,()=>0);assert.equal(g.normalCompleted,i);assert.throws(()=>R.finishTurn(g));R.setOutcome(g,'a','keep');R.finishTurn(g);}
 assert.equal(g.bonusDue,true);assert.ok(R.taskPool(g).every(x=>x.lucky));
 R.drawName(g,()=>0);R.drawTask(g,()=>0);R.setOutcome(g,'a','safe');R.finishTurn(g);
 assert.equal(g.normalCompleted,0);assert.equal(g.bonusDue,false);assert.equal(g.students[0].safe,true);
 R.adjust(g,'a','restore');assert.equal(g.students[0].safe,false);assert.equal(g.students[0].weight,1);
});
test('teacher-confirmed study tasks are tracked, not applied on draw',()=>{
 const g=make();g.slots=[R.normalizeSlot('Chép 30 lần trên bảng')];R.drawName(g,()=>0);R.drawTask(g,()=>0);
 assert.equal(g.tasks.length,0);R.addTask(g,'a','write','Câu 1');R.addTask(g,'a','review','Câu 2');assert.equal(g.tasks.length,2);
 assert.throws(()=>R.addTask(g,'a','write'));R.markTask(g,g.tasks[0].id);assert.equal(g.tasks[0].done,true);
 R.markTask(g,g.tasks[1].id,true);assert.equal(g.tasks.length,1);
});
test('legacy roster copy is independent and reload preserves the chosen task',()=>{
 const old={classes:[{id:'7c',name:'7C',students:[{id:'a',name:'An'},{id:'b',name:'Bình'}]}],selectedClassId:'7c',sessions:{'7c':{players:[{id:'a',name:'An',weight:8,safe:true,score:9},{id:'b',name:'Bình',weight:3}]}},settings:{sound:false}};
 const next=R.fromLegacy(old);const g=next.classes[0];assert.equal(g.students[0].safe,true);assert.equal(g.students[1].weight,3);
 R.drawName(g,()=>0);R.drawTask(g,()=>0.5);const slot=g.assignments[0].slot.label;
 const restored=R.validate(R.clone(next));assert.equal(restored.classes[0].assignments[0].slot.label,slot);assert.equal(old.sessions['7c'].players[0].weight,8);
});
test('substitution and twin cards require a distinct eligible target',()=>{
 for(const label of ['Sinh đôi','Chọn người thay thế']){
  const g=make();g.slots=[R.normalizeSlot(label)];R.drawName(g,()=>0);R.drawTask(g,()=>0);
  const event=g.assignments[0].slot.event;assert.throws(()=>R.changeParticipant(g,'a','a',event));
  R.changeParticipant(g,'a','b',event);assert.ok(g.selected.includes('b'));assert.equal(g.phase,event==='twins'?'tasks':'review');
 }
});
