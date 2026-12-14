/** Attach reviewed document content to an existing numbered reference deck.
 * This deliberately never asserts that matching numbering proves document identity.
 * The UI must show the preview and obtain the teacher's document confirmation.
 */
function sourceKey(q) {
  const token=String(q.sectionToken||q.sectionOrdinal||q.sectionLabel||'').normalize('NFC').trim().toUpperCase();
  return [q.subject,q.type,token,q.sourceNumber??q.number].join('|');
}
export function previewReferenceMerge(reference,incoming) {
  const existing=reference?.questions||[], received=incoming?.questions||[];
  const byKey=new Map(),duplicates=[];
  for(const q of received){const key=sourceKey(q);if(byKey.has(key))duplicates.push(key);else byKey.set(key,q);}
  const seen=new Set(),matches=[],missing=[];
  for(const q of existing){
    const key=sourceKey(q),candidate=byKey.get(key);
    if(seen.has(key))duplicates.push(key);
    seen.add(key);
    if(candidate)matches.push({key,referenceId:q.id,incomingId:candidate.id,number:q.sourceNumber??q.number,type:q.type,subject:q.subject});
    else missing.push({key,id:q.id,number:q.sourceNumber??q.number,type:q.type,subject:q.subject});
  }
  const unexpected=received.filter(q=>!seen.has(sourceKey(q))).map(q=>({id:q.id,key:sourceKey(q)}));
  const canMerge=existing.length>0&&matches.length===existing.length&&received.length===existing.length&&!duplicates.length&&!unexpected.length;
  return {canMerge,complete:canMerge,matches,missing,unexpected,duplicates:[...new Set(duplicates)],matchedCount:matches.length,total:existing.length,
    reason:canMerge?'Số câu, môn, phần và dạng đều khớp. Giáo viên cần xác nhận đây là đúng đề cương.':'Cấu trúc chưa khớp hoàn toàn; hãy kiểm tra hoặc lưu thành bộ đề riêng.'};
}
export function mergeReferenceContent(reference,incoming,{confirmed=false}={}) {
  if(!confirmed)throw new Error('Cần xác nhận đúng tài liệu trước khi ghép nội dung.');
  const preview=previewReferenceMerge(reference,incoming);
  if(!preview.canMerge)throw new Error(preview.reason);
  const byKey=new Map(incoming.questions.map(q=>[sourceKey(q),q]));
  const result=structuredClone(reference);
  result.questions=reference.questions.map(old=>{
    const next=structuredClone(byKey.get(sourceKey(old)));
    const aliasIds=[...new Set([...(old.aliasIds||[]),...(next.aliasIds||[]),next.id].filter(value=>value&&value!==old.id))];
    return {...next,id:old.id,deckId:reference.id,aliasIds,referenceOnly:false,enabled:old.enabled!==false};
  });
  result.mode='full-content';
  result.isReference=false;
  result.filename=incoming.filename||reference.filename;
  result.pages=incoming.pages||reference.pages;
  result.warnings=[...(incoming.warnings||[])];
  return result;
}
