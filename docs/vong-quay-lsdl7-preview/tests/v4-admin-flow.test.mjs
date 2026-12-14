import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSessionV3} from '../v3-rules.mjs';

test('real app V5 migration preserves old scores, imports worksheet, edits templates and creates reviewed assessment setup',async t=>{
  const base=new URL('../',import.meta.url),listeners=new Map(),elements=new Map(),values=new Map(),timers=[];
  const originalSetTimeout=globalThis.setTimeout,originalSetInterval=globalThis.setInterval;
  globalThis.setTimeout=(fn,ms,...args)=>{const id=originalSetTimeout(fn,ms,...args);timers.push(id);return id;};
  globalThis.setInterval=(fn,ms,...args)=>{const id=originalSetInterval(fn,ms,...args);id.unref?.();timers.push(id);return id;};
  t.after(()=>{for(const timer of timers){clearTimeout(timer);clearInterval(timer);}globalThis.setTimeout=originalSetTimeout;globalThis.setInterval=originalSetInterval;});
  const style={setProperty(){}};
  function element(id){return {id,innerHTML:'',textContent:'',value:'',dataset:{},style,classList:{add(){},remove(){},toggle(){},contains(){return false;}},querySelector(){return null;},querySelectorAll(){return [];},focus(){},append(){},remove(){},setAttribute(){},getAttribute(){return '';},click(){}};}
  for(const id of ['app','toast','overlay-root'])elements.set('#'+id,element(id));
  const deck=JSON.parse(readFileSync(new URL('assets/reference-deck.json',base),'utf8'));
  const students=[{id:'student-a',name:'Nguyễn Thị Minh Anh'},{id:'student-b',name:'Trần Hoàng Gia Hân'}];
  const game=createSessionV3(students,{taskMode:'legacy'});game.players[0].score=17;
  const initial={version:1,classes:[{id:'class-demo',name:'Lớp kiểm tra',students}],selectedClassId:'class-demo',decks:[deck],selectedDeckId:deck.id,sessions:{'class-demo':game},settings:{subject:'all',type:'essay',section:'all',packSize:2,v3PackSize:2,mixedPack:true,events:true,sound:false,tv:true,textSize:'very-large',motion:'reduced',spinSpeed:'fast',boardMode:true,nameMode:'single',questionPreset:'study',musicVolume:25,sfxVolume:50,masterVolume:60}};
  values.set('vong-quay-lop-hoc.v2.qa',JSON.stringify(initial));
  globalThis.location={search:'?qa=1',reload(){}};
  globalThis.document={querySelector:s=>elements.get(s)||null,querySelectorAll:()=>[],body:{dataset:{},classList:{toggle(){},add(){},remove(){}}},documentElement:{},fullscreenEnabled:false,hidden:false,addEventListener:(name,callback)=>{const list=listeners.get(name)||[];list.push(callback);listeners.set(name,list);},createElement:tag=>element(tag)};
  globalThis.window={devicePixelRatio:1,addEventListener(){}};
  globalThis.Image=class{set src(value){}};
  globalThis.matchMedia=()=>({matches:true});
  globalThis.localStorage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
  globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(Date.now()),0);
  globalThis.cancelAnimationFrame=clearTimeout;
  globalThis.fetch=async path=>({ok:true,json:async()=>{const data=JSON.parse(readFileSync(new URL(String(path).split('?')[0],base),'utf8'));if(String(path).includes('worksheet-calculator-v1.json'))data.questions.find(q=>q.sourceNumber===15).issues.push('Ý A cần đối chiếu nguồn bổ sung.');return data;}});
  globalThis.confirm=()=>true;
  await import('../app.mjs?admin-flow');
  await new Promise(resolve=>setTimeout(resolve,25));
  const saved=()=>JSON.parse(values.get('vong-quay-lop-hoc.v2.qa'));
  const savedDeck=()=>saved().decks.find(d=>d.id===saved().selectedDeckId);
  async function click(action,extra={}){const target={dataset:{action,...extra},disabled:false,closest(){return this;}};for(const fn of listeners.get('click')||[])await fn({target,preventDefault(){}});}
  function input(id,value){const el=elements.get('#'+id)||element(id);el.value=value;elements.set('#'+id,el);for(const fn of listeners.get('input')||[])fn({target:el});return el;}
  function change(el){for(const fn of listeners.get('change')||[])fn({target:el});}

  assert.match(elements.get('#app').innerHTML,/56 \/ 56 nguồn/);
  assert.equal(saved().sessions['class-demo'].settings.taskMode,'templates');
  assert.equal(saved().sessions['class-demo'].players[0].score,17);
  await click('filters');assert.match(elements.get('#overlay-root').innerHTML,/56 câu nguồn/);
  await click('all-questions');assert.equal(saved().settings.type,'all');assert.match(elements.get('#app').innerHTML,/56 \/ 56 nguồn/);

  await click('wheel-slots');assert.match(elements.get('#overlay-root').innerHTML,/18 ô tùy chỉnh/);
  input('slot-text','TL 08');await click('preview-slots');assert.ok(elements.get('#overlay-root').innerHTML.includes('Không có TL 08'),'Missing TL 08 is reported without substitution');
  await click('add-preview-slots');assert.equal(savedDeck().wheelSlots.length,18);
  input('slot-text','TN 11 + 12');await click('preview-slots');assert.match(elements.get('#overlay-root').innerHTML,/2 nhiệm vụ/);
  await click('add-preview-slots');await click('save-slots');
  assert.equal(savedDeck().wheelSlots.length,19);
  const added=savedDeck().wheelSlots.find(slot=>slot.label==='TN 11 + 12');assert.ok(added);
  assert.deepEqual(added.questionIds,deck.questions.filter(q=>q.type==='mcq'&&[11,12].includes(q.sourceNumber)).map(q=>q.id));

  await click('wheel-slots');input('slot-text','');
  const toggle=element('toggle');toggle.dataset.id=added.id;toggle.checked=false;toggle.classList.contains=name=>name==='slot-enabled';change(toggle);
  await click('save-slots');assert.equal(savedDeck().wheelSlots.find(slot=>slot.id===added.id).enabled,false);

  await click('bank');input('deck-name',deck.title);
  const qToggle=element('q-toggle');qToggle.dataset.id=deck.questions[0].id;qToggle.checked=false;qToggle.classList.contains=name=>name==='q-enabled';change(qToggle);
  await click('save-bank');assert.match(elements.get('#app').innerHTML,/55 \/ 56 nguồn/);
  await click('filters');const type=element('modal-type');type.value='essay';change(type);await click('save-filters');assert.match(elements.get('#app').innerHTML,/7 \/ 56 nguồn/);
  await click('all-questions');assert.match(elements.get('#app').innerHTML,/55 \/ 56 nguồn/);
  assert.equal(savedDeck().questions[0].enabled,false);assert.equal(savedDeck().questions.length,56);
  assert.equal(saved().kttx.entries.length,0);assert.equal(saved().kttx.assessments.length,0);
  const defaultTemplateCount=savedDeck().taskTemplates.length;
  await click('v5-templates');assert.match(elements.get('#overlay-root').innerHTML,/6 TN/);
  for(const [type,count] of Object.entries({mcq:2,essay:1,short:0,tf:1}))input('v5-random-'+type,String(count));
  await click('v5-add-random-template');await click('v5-save-templates');
  assert.equal(savedDeck().taskTemplates.length,defaultTemplateCount+1);
  const custom=savedDeck().taskTemplates.at(-1);assert.deepEqual(custom.components.map(p=>[p.filter.type,p.count]),[['mcq',2],['essay',1],['tf',1]]);
  await click('bank');input('deck-name',deck.title);await click('v5-add-worksheet');await click('save-bank');
  assert.equal(savedDeck().questions.length,56,'Adding the same worksheet never duplicates sources or resets teacher edits');
  await click('v5-kttx');assert.match(elements.get('#overlay-root').innerHTML,/Tạo lần đánh giá/);
  input('v5-assessment-title','Dò đề cương thử nghiệm');input('v5-assessment-base','7');
  for(const type of ['mcq','tf','short','essay'])input('v5-point-'+type,'1');
  await click('v5-kttx-create');assert.equal(saved().kttx.assessments.length,1);assert.equal(saved().kttx.assessments[0].baseScore,7);
  assert.equal(saved().kttx.entries.length,0,'No old V4 game points are converted into an assessment');
  await click('v5-kttx-tab',{tab:'summary'});await click('v5-kttx-student',{id:'student-a'});input('v5-student-base','6.5');await click('v5-kttx-save-base',{id:'student-a'});
  assert.equal(saved().kttx.assessments[0].baseScores['student-a'],6.5);
  await click('v5-kttx-practice');assert.equal(saved().kttx.activeByClass['class-demo'],undefined);
  await click('v5-kttx-activate');assert.equal(saved().kttx.activeByClass['class-demo'],saved().kttx.assessments[0].id);
  const originalC15=savedDeck().questions.find(q=>q.sourceSetId==='worksheet-calculator-v1'&&q.sourceNumber===15);
  await click('bank');input('deck-name',deck.title);await click('edit-question',{id:originalC15.id});
  input('edit-subject',originalC15.subject);input('edit-type',originalC15.type);input('edit-prompt',originalC15.prompt);input('edit-source-number','15');input('edit-section',originalC15.sectionLabel);
  for(const [index,statement]of originalC15.statements.entries()){input('statement-'+index,statement.text);input('statement-answer-'+index,statement.answer===null?'':String(statement.answer));}
  await click('v5-clarify-d');input('statement-3',originalC15.suggestedStatementD);input('statement-answer-3','true');await click('save-question');await click('save-bank');
  const clarified=savedDeck().questions.find(q=>q.id===originalC15.id);
  assert.equal(clarified.statements[3].answer,true);assert.match(clarified.answerText,/D\) Đúng/);
  assert.match(clarified.teacherNotes,/Giáo viên đã chủ động chọn bản có điều kiện/);assert.doesNotMatch(clarified.teacherNotes,/Ý D cần giáo viên xem xét/);
  assert.equal(clarified.sourceOriginalStatementD,originalC15.statements[3].text);assert.equal(clarified.sourceOriginalAnswerText,originalC15.answerText);
  assert.equal(clarified.sourceOriginalTeacherNotes,originalC15.teacherNotes);assert.deepEqual(clarified.issues,['Ý A cần đối chiếu nguồn bổ sung.']);assert.equal(clarified.needsReview,true);
  assert.deepEqual(clarified.manualReviewStatements,[]);assert.deepEqual(clarified.manualReviewStatementIds,[]);

});
