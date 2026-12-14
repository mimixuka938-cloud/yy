import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {wheelReadout} from '../v3-app.mjs';
import {drawWheel,pointerIndex,targetRotation} from '../wheel.mjs';
import {expandedTaskTemplates,inspectTaskTemplates,resolveTaskTemplate} from '../task-templates.mjs';

const reference=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
const worksheet=JSON.parse(fs.readFileSync(new URL('../assets/worksheet-calculator-v1.json',import.meta.url),'utf8'));
const questions=[...reference.questions.map(q=>({...q,sourceSetId:reference.id})),...worksheet.questions];
const entries=inspectTaskTemplates(questions,expandedTaskTemplates(questions,{report:false}).templates).entries;

function canvas(size){
 const calls=[],context=new Proxy({font:'',measureText(text){const px=Number(this.font.match(/ ([\d.]+)px/)?.[1]||28);return {width:text.length*px*.55,actualBoundingBoxAscent:px*.75,actualBoundingBoxDescent:px*.08};},createRadialGradient(){return {addColorStop(){}};},fillText(text){calls.push(text);}}, {get(target,key){return key in target?target[key]:()=>{};}});
 return {clientWidth:size,clientHeight:size,width:0,height:0,dataset:{},style:{},calls,isConnected:false,getContext(){return context;},getBoundingClientRect(){return {width:size,height:size};}};
}

test('156 weighted branches remain individually selectable on the maximum TV disk',()=>{
 for(const size of [672,1008]){
  const target=canvas(size),before=structuredClone(entries),geometry=drawWheel(target,entries);
  assert.equal(geometry.segments.length,156);
  assert.equal(target.dataset.segmentCount,'156');
  assert.equal(target.dataset.denseDisk,'true');
  assert.deepEqual(entries,before,'presentation must not merge or rewrite tasks');
  assert.equal(geometry.total,entries.reduce((sum,e)=>sum+e.weight,0));
  for(let index=0;index<entries.length;index++)assert.equal(pointerIndex(entries,targetRotation(entries,index)),index);
 }
});

test('large reader differentiates six random TN from fixed TN 06 and keeps every numbered member',()=>{
 const random=entries.find(e=>e.templateId==='v5-tn-6'),fixed=entries.find(e=>e.templateId==='v51-tn-single-06')||entries.find(e=>e.label==='TN 06');
 assert.ok(random);assert.ok(fixed);
 assert.equal(wheelReadout(random).label,'6 TN');
 assert.match(wheelReadout(random).meta,/ngẫu nhiên/u);
 assert.equal(wheelReadout(fixed).label,'TN 06');
 assert.match(wheelReadout(fixed).meta,/Làm đúng các số ghi trên ô/u);
 const combination=entries.find(e=>e.templateId==='v51-tn-02-04-08-10');
 assert.equal(wheelReadout(combination).label,'TN 02 + 04 + 08 + 10');
 const frozen=resolveTaskTemplate(combination,questions,()=>0);
 const stopped=wheelReadout(frozen,{settled:true});
 for(const code of ['TN 02','TN 04','TN 08','TN 10'])assert.ok(stopped.meta.includes(code));
 assert.ok(!stopped.meta.includes('Số câu cụ thể hiện khi dừng'));
});

test('large reader preserves complete student names and explains special cards',()=>{
 const name='Nguyễn Trần Hồ Mộc Miên';
 assert.equal(wheelReadout({kind:'name',label:name,fullName:name,code:'24',weight:8}).label,name);
 assert.equal(wheelReadout({kind:'name',label:name,fullName:name,code:'24',weight:8}).meta,'HS 24 · 8 vé');
 const shield=wheelReadout({id:'event:shield',kind:'event',label:'KHIÊN',fullLabel:'Thẻ bảo vệ'});
 assert.equal(shield.label,'Thẻ bảo vệ');
 assert.match(shield.meta,/Vẫn phải trả lời/u);
});
