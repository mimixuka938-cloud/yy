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
 g.mode='twins';const draws=R.drawName(g,()=>0);assert.equal(draws.length,2);assert.notEqual(g.selected[0],g.selected[1]);assert.equal(draws[0].studentId,'a');assert.equal(draws[0].pool.find(x=>x.id===draws[0].winnerId).playerId,'a');assert.ok(!draws[1].pool.some(x=>x.playerId==='a'));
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

test('equal unit tickets represent true probability and interleave repeats around the circle',()=>{
 for(const n of [1,2,10,26,40,56,100]){
  for(let mode=0;mode<12;mode++){
   const g=R.makeClass('class','Test',Array.from({length:n},(_,i)=>({id:String(i),name:i<2?'Trần Văn An':'HS '+i,weight:mode===0?1:mode===1?(i===0?8:1):1+(i*7+mode*3)%8})));
   const pool=R.nameTicketPool(g),total=g.students.reduce((sum,p)=>sum+p.weight,0);
   assert.equal(pool.length,total);assert.equal(new Set(pool.map(x=>x.id)).size,total);
   assert.ok(pool.every(t=>t.weight===1));
   const counts=new Map();
   let adjacent=0;
   pool.forEach((t,i)=>{counts.set(t.playerId,(counts.get(t.playerId)||0)+1);if(t.playerId===pool[(i+1)%total].playerId)adjacent++;assert.equal(R.choose(pool,()=>(i+.5)/total).id,t.id);});
   for(const p of g.students)assert.equal(counts.get(p.id),p.weight);
   assert.equal(adjacent,Math.max(0,2*Math.max(...g.students.map(x=>x.weight))-total));
   if(n>=2){g.mode='twins';const draws=R.drawName(g,()=>0);assert.notEqual(g.selected[0],g.selected[1]);assert.ok(draws[1].pool.every(e=>e.playerId!==g.selected[0]));}
  }
 }
});
test('quick name lookup, duplicate identities, add, hide and restore all tickets',()=>{
 const g=R.makeClass('7c','7C',Array.from({length:10},(_,i)=>({id:String(i),name:i<2?'Đặng Văn Ánh':'HS '+i})));
 assert.equal(R.searchStudents(g,'dang anh').length,2);
 R.adjust(g,'0','multiply',8);
 assert.equal(R.nameTicketPool(g).length,17);assert.equal(R.nameTicketPool(g).filter(x=>x.playerId==='0').length,8);
 R.adjust(g,'0','hide',true);assert.equal(R.nameTicketPool(g).length,9);
 R.undo(g);assert.equal(R.nameTicketPool(g).length,17);
 R.adjust(g,'0','hide',true);R.adjust(g,'0','restore');assert.equal(R.nameTicketPool(g).length,10);
 R.addStudent(g,'Học sinh mới','new');assert.equal(R.nameTicketPool(g).length,11);
 R.undo(g);assert.equal(R.nameTicketPool(g).length,10);
});

test('compact roster manager removes every ticket, distinguishes absence, and restores in one undo',()=>{
 const g=make();
 R.adjust(g,'a','multiply',8);
 R.moveRoster(g,['a'],'exit');
 assert.equal(R.nameTicketPool(g).length,2);
 R.moveRoster(g,['b'],'hide');
 assert.equal(R.rosterGroups(g).out.length,2);
 assert.equal(R.nameTicketPool(g).length,1);
 R.adjust(g,'c','attendance',true);
 assert.equal(R.rosterGroups(g).absent.length,1);
 assert.throws(()=>R.moveRoster(g,['a','c'],'restore'));
 assert.equal(R.rosterGroups(g).out.length,2);
 R.moveRoster(g,['a','b'],'restore');
 assert.equal(R.nameTicketPool(g).length,2);
 assert.ok(g.students.slice(0,2).every(p=>p.weight===1));
 R.undo(g);
 assert.equal(R.rosterGroups(g).out.length,2);
 assert.equal(R.rosterGroups(g).absent.length,1);
});
test('roster manager protects a current assignment and allows a teacher-confirmed revival at review',()=>{
 const g=make();
 R.moveRoster(g,['c'],'exit');R.drawName(g,()=>0);
 assert.equal(R.canMoveRoster(g,'c','restore'),false);
 assert.throws(()=>R.moveRoster(g,['b'],'exit'));
 R.drawTask(g,()=>0);
 assert.equal(R.canMoveRoster(g,'c','restore'),true);
 const before=JSON.stringify(g.assignments);
 R.moveRoster(g,['c'],'restore');
 assert.equal(JSON.stringify(g.assignments),before);
 assert.equal(g.phase,'review');
});

test('create and save an empty class, paste duplicate names, and reload without disturbing other classes',()=>{
 const data=R.fromLegacy(null),first=data.classes[0],g=R.createClass(data,' 7B ',[],'new-class');
 assert.equal(g.name,'7B');assert.equal(g.students.length,0);assert.equal(data.selectedClassId,g.id);
 R.addStudents(g,['Nguyễn Văn An','Nguyễn Văn An','Trần Thị Bình']);
 assert.equal(new Set(g.students.map(p=>p.id)).size,3);
 assert.equal(R.nameTicketPool(g).length,3);
 const copy=R.validate(R.clone(data));
 assert.equal(copy.selectedClassId,'new-class');assert.equal(copy.classes[1].students.length,3);
 assert.equal(copy.classes[0].id,first.id);
 assert.throws(()=>R.createClass(data,' ',[]));
});
test('bulk student deletion removes all tickets and review tasks, can undo, and permits empty rosters',()=>{
 const g=make();R.adjust(g,'a','multiply',8);R.addTask(g,'a','review','Câu 1');R.moveRoster(g,['b'],'exit');
 R.deleteStudents(g,['a','b']);assert.equal(g.students.length,1);assert.equal(R.nameTicketPool(g).length,1);assert.equal(g.tasks.length,0);
 R.undo(g);assert.equal(g.students.length,3);assert.equal(R.nameTicketPool(g).length,9);assert.equal(g.tasks.length,1);
 assert.throws(()=>R.deleteStudents(g,['a','unknown']));assert.equal(g.students.length,3);
 R.deleteStudents(g,g.students.map(p=>p.id));assert.equal(g.students.length,0);assert.equal(R.nameTicketPool(g).length,0);
 R.undo(g);R.drawName(g,()=>0);assert.throws(()=>R.deleteStudents(g,['a']));
});
test('bulk class deletion is isolated, protects pending turns, and replaces the last class with an empty one',()=>{
 const data=R.fromLegacy(null),first=data.classes[0],a=R.createClass(data,'7A',['An','Bình'],'a'),b=R.createClass(data,'7B',['Chi'],'b');
 R.drawName(a,()=>0);assert.throws(()=>R.deleteClasses(data,['a','b']));assert.equal(data.classes.length,3);
 R.deleteClasses(data,['b',first.id]);assert.equal(data.classes.length,1);assert.equal(data.selectedClassId,'a');
 R.undo(a);R.deleteClasses(data,['a']);assert.equal(data.classes.length,1);assert.equal(data.classes[0].students.length,0);
 assert.equal(R.validate(R.clone(data)).selectedClassId,data.classes[0].id);
});

test('teacher-confirmed deletion of a legacy 7C class with an unfinished turn never restores the old class',()=>{
 const data=R.fromLegacy({classes:[{id:'legacy-7c',name:'7C',students:[{id:'a',name:'An'},{id:'b',name:'Bình'}]}],selectedClassId:'legacy-7c'});
 const original=data.classes[0];R.drawName(original,()=>0);
 assert.throws(()=>R.deleteClasses(data,['legacy-7c']));
 assert.equal(data.classes[0].phase,'tasks');
 R.deleteClasses(data,['legacy-7c'],{discardPending:true});
 const saved=R.validate(R.clone(data));
 assert.equal(saved.classes.length,1);
 assert.ok(saved.classes.every(c=>c.name!=='7C'&&c.id!=='legacy-7c'));
 assert.equal(saved.classes[0].students.length,0);
});
test('confirmed bulk deletion cancels pending turns only in targeted classes',()=>{
 const data=R.fromLegacy(null),a=R.createClass(data,'7C',['An'],'a'),b=R.createClass(data,'7B',['Bình'],'b'),c=R.createClass(data,'7D',['Chi'],'c');
 R.drawName(a,()=>0);R.drawName(c,()=>0);
 const before=JSON.stringify(c);R.deleteClasses(data,['a','b'],{discardPending:true});
 assert.equal(JSON.stringify(data.classes.find(x=>x.id==='c')),before);
 assert.ok(!data.classes.some(x=>x.id==='a'||x.id==='b'));
});

test('remove exactly one additional ticket at a time, keeping all sectors equal and identities separate',()=>{
 const g=R.makeClass('7c','7C',[{id:'a',name:'An'},{id:'b',name:'An'},...Array.from({length:8},(_,i)=>({id:'p'+i,name:'HS '+i}))]);
 R.adjust(g,'a','multiply',8);
 for(let remaining=7;remaining>=1;remaining--){
  R.adjust(g,'a','decrement');
  const pool=R.nameTicketPool(g);
  assert.equal(pool.length,9+remaining);assert.equal(pool.filter(e=>e.playerId==='a').length,remaining);
  assert.equal(pool.filter(e=>e.playerId==='b').length,1);
  assert.ok(pool.every(e=>e.weight===1));
  assert.equal(g.students.find(p=>p.id==='a').weight,remaining);
 }
 const history=g.history.length;
 assert.throws(()=>R.adjust(g,'a','decrement'));assert.equal(g.history.length,history);
 assert.equal(R.nameTicketPool(g).length,10);
 R.undo(g);assert.equal(g.students[0].weight,2);assert.equal(R.nameTicketPool(g).length,11);
 R.moveRoster(g,['a'],'hide');assert.throws(()=>R.adjust(g,'a','decrement'));
});
test('decrement during review does not change the already selected assignment',()=>{
 const g=make();R.adjust(g,'a','multiply',8);R.drawName(g,()=>0);R.drawTask(g,()=>0);
 const before=JSON.stringify(g.assignments);R.adjust(g,'a','decrement');
 assert.equal(g.students[0].weight,7);assert.equal(JSON.stringify(g.assignments),before);
 R.setOutcome(g,'a','keep');R.finishTurn(g);
 assert.equal(R.nameTicketPool(g).filter(e=>e.playerId==='a').length,7);
});
