import test from 'node:test';
import assert from 'node:assert/strict';
import {projectTaskWheel} from '../task-wheel-view.mjs';
const templates=Array.from({length:156},(_,i)=>({
 id:'template-'+i,kind:'question',
 label:i%8===0?'TN '+String(i+1).padStart(2,'0'):i%8===1?'1 TN':i%8===2?'3 TN':i%8===3?'TL '+String(i%7+1):i%8===4?'2 TL':i%8===5?'3 TN + 1 TL':i%8===6?'ĐS A-D':'MẬT ĐỘ',
 taskCount:i%5+1,weight:(i%7+1)/7
}));
const events=Array.from({length:13},(_,i)=>({
 id:'event-'+i,kind:'event',eventId:['shield','double','choose','revive','hint','oct'][i%6],
 weight:(i%3+1)/3
}));
const source=[...templates,...events];
const total=entries=>entries.reduce((sum,e)=>sum+e.weight,0);
test('dense wheel preserves all 156 templates and every eligible event with their weights',()=>{
 const view=projectTaskWheel(source);
 assert.equal(view.grouped,true);
 assert.ok(view.groupCount>=6&&view.groupCount<=24);
 assert.ok(Math.abs(total(view.entries)-total(source))<1e-8);
 const ids=view.entries.flatMap(e=>e.memberIds);
 assert.equal(ids.length,source.length);
 assert.equal(new Set(ids).size,source.length);
 for(const item of source)assert.ok(ids.includes(item.id),item.id);
 assert.ok(view.entries.every(e=>e.label.length>0));
});
test('preselected real winner maps to exactly one visual sector; probability is additive',()=>{
 for(const sourceWinner of source){
  const view=projectTaskWheel(source,sourceWinner.id);
  assert.equal(view.entries[view.winningIndex].id,view.winningId);
  assert.ok(view.entries[view.winningIndex].memberIds.includes(sourceWinner.id));
  assert.equal(view.entries.filter(e=>e.memberIds.includes(sourceWinner.id)).length,1);
 }
 const view=projectTaskWheel(source);
 for(const group of view.entries){
  const expected=source.filter(e=>group.memberIds.includes(e.id));
  assert.ok(Math.abs(group.weight-total(expected))<1e-8);
 }
});
test('small question wheels keep all individual labels, not category projection',()=>{
 const subset=source.slice(0,24),view=projectTaskWheel(subset,subset[7].id);
 assert.equal(view.grouped,false);
 assert.equal(view.groupCount,24);
 assert.equal(view.winningIndex,7);
 assert.deepEqual(view.entries.map(e=>e.label),subset.map(e=>e.label));
});
