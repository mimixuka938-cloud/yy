import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createSessionV3} from '../v3-rules.mjs';

test('real app handlers clear filters, preserve disabled sources and save explicit slot edits',async t=>{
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
  globalThis.fetch=async path=>({ok:true,json:async()=>JSON.parse(readFileSync(new URL(String(path).split('?')[0],base),'utf8'))});
  globalThis.confirm=()=>true;
  await import('../app.mjs?admin-flow');
  await new Promise(resolve=>setTimeout(resolve,25));
  const saved=()=>JSON.parse(values.get('vong-quay-lop-hoc.v2.qa'));
  const savedDeck=()=>saved().decks.find(d=>d.id===saved().selectedDeckId);
  async function click(action,extra={}){const target={dataset:{action,...extra},disabled:false,closest(){return this;}};for(const fn of listeners.get('click')||[])await fn({target,preventDefault(){}});}
  function input(id,value){const el=elements.get('#'+id)||element(id);el.value=value;elements.set('#'+id,el);for(const fn of listeners.get('input')||[])fn({target:el});return el;}
  function change(el){for(const fn of listeners.get('change')||[])fn({target:el});}

  assert.match(elements.get('#app').innerHTML,/7 \/ 42 câu/);
  assert.equal(saved().sessions['class-demo'].settings.taskMode,'slots');
  assert.equal(saved().sessions['class-demo'].players[0].score,17);
  await click('filters');assert.match(elements.get('#overlay-root').innerHTML,/42 câu gốc/);
  await click('all-questions');assert.equal(saved().settings.type,'all');assert.match(elements.get('#app').innerHTML,/42 \/ 42 câu/);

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
  await click('save-bank');assert.match(elements.get('#app').innerHTML,/41 \/ 42 câu/);
  await click('filters');const type=element('modal-type');type.value='essay';change(type);await click('save-filters');assert.match(elements.get('#app').innerHTML,/7 \/ 42 câu/);
  await click('all-questions');assert.match(elements.get('#app').innerHTML,/41 \/ 42 câu/);
  assert.equal(savedDeck().questions[0].enabled,false);assert.equal(savedDeck().questions.length,42);
});
