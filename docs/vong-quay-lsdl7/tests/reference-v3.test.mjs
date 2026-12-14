import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {previewReferenceMerge,mergeReferenceContent} from '../bank-v3.mjs';
const reference=JSON.parse(fs.readFileSync(new URL('../assets/reference-deck.json',import.meta.url),'utf8'));
test('number-only preset retains all source ranges and contains no invented content',()=>{
  assert.equal(reference.questions.length,42);
  assert.equal(new Set(reference.questions.map(q=>q.id)).size,42);
  assert.deepEqual(Object.fromEntries(['mcq','short','tf','essay'].map(t=>[t,reference.questions.filter(q=>q.type===t).length])),{mcq:30,short:4,tf:1,essay:7});
  assert.deepEqual(reference.questions.filter(q=>q.type==='mcq').map(q=>q.sourceNumber),Array.from({length:30},(_,i)=>i+1));
  assert.deepEqual(reference.questions.filter(q=>q.type==='essay'&&q.subject==='geography').map(q=>q.sourceNumber),[5,6,7]);
  assert.equal(reference.questions.filter(q=>q.subject==='history').length,20);
  assert.ok(reference.questions.every(q=>q.referenceOnly&&q.prompt===''&&q.answerText===''));
});
test('enrichment requires teacher confirmation and preserves IDs used by scores',()=>{
  const imported={id:'upload',pages:6,questions:reference.questions.map((q,i)=>({...q,id:'uploaded-'+i,referenceOnly:false,prompt:'Nội dung đã được giáo viên kiểm tra',answerText:'Đáp án thử'}))};
  assert.equal(previewReferenceMerge(reference,imported).matchedCount,42);
  assert.throws(()=>mergeReferenceContent(reference,imported),/xác nhận/);
  const merged=mergeReferenceContent(reference,imported,{confirmed:true});
  assert.deepEqual(merged.questions.map(q=>q.id),reference.questions.map(q=>q.id));
  assert.equal(merged.mode,'full-content');
  assert.ok(merged.questions.every(q=>q.referenceOnly===false));
  assert.equal(reference.questions[0].prompt,'');
});
test('same counts with mismatched source sections cannot overwrite a reference deck',()=>{
  const incoming={questions:structuredClone(reference.questions)};
  incoming.questions[0].sectionToken='IV';
  assert.equal(previewReferenceMerge(reference,incoming).canMerge,false);
  assert.throws(()=>mergeReferenceContent(reference,incoming,{confirmed:true}),/chưa khớp/);
});
