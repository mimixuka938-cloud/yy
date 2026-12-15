/** Teacher-reviewed local assessment ledger. No network, external gradebook or game-score conversion. */
const clone = value => structuredClone(value);
const clean = value => String(value ?? '').normalize('NFC').trim();
const round = n => Math.round((n + Number.EPSILON) * 1e6) / 1e6;
const clamp = (n, max = 10) => Math.max(0, Math.min(max, Number(n) || 0));
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const TYPES = ['mcq', 'tf', 'short', 'essay'];
const LABELS = {mcq:'Trắc nghiệm',tf:'Đúng–Sai',short:'Tính / trả lời ngắn',essay:'Tự luận'};
const empty = () => ({version:1,activeByClass:{},assessments:[],entries:[],bindings:[],opportunities:[],audit:[],nextId:1});
const allocate = (book, prefix) => `${prefix}-${book.nextId++}`;
function audit(book, type, details = {}) { book.audit.push({id:allocate(book,'audit'),type,at:Date.now(),...details}); }
function pointsConfig(value = {}) {
  const points = {mcq:1,tf:1,short:1,essay:1};
  for (const type of TYPES) if (type !== 'mcq' && own(value,type)) {
    const n=Number(value[type]); assert(Number.isFinite(n) && n>0 && n<=10,'Điểm tối đa mỗi nguồn phải lớn hơn 0 và không quá 10.'); points[type]=n;
  }
  return points;
}
export function ensureAssessmentBook(value) {
  if (!value || typeof value!=='object' || Array.isArray(value)) return empty();
  const book=clone(value); assert(book.version===1,'Phiên bản sổ KTTX chưa được hỗ trợ.');
  for(const key of ['assessments','entries','bindings','opportunities','audit']) if(!Array.isArray(book[key]))book[key]=[];
  if(!book.activeByClass || typeof book.activeByClass!=='object' || Array.isArray(book.activeByClass))book.activeByClass={};
  if(!Number.isInteger(book.nextId) || book.nextId<1)book.nextId=1;
  return book;
}
/** Delete only records owned by one classroom; keep other classes and audit intact. */
export function removeAssessmentClass(value, classId) {
  const book = ensureAssessmentBook(value);
  const assessmentIds = new Set(book.assessments.filter(a=>a.classId===classId).map(a=>a.id));
  const bindingIds = new Set(book.bindings.filter(b=>b.classId===classId || assessmentIds.has(b.assessmentId)).map(b=>b.id));
  const entries = book.entries.filter(e=>e.classId===classId || assessmentIds.has(e.assessmentId) || bindingIds.has(e.bindingId));
  const entryIds = new Set(entries.map(e=>e.id));
  const opportunityIds = new Set(book.opportunities.filter(o=>o.classId===classId || assessmentIds.has(o.assessmentId) || bindingIds.has(o.bindingId)).map(o=>o.id));
  const belongsToClass = item=>item.classId===classId || assessmentIds.has(item.assessmentId)
    || bindingIds.has(item.bindingId) || entryIds.has(item.entryId) || opportunityIds.has(item.opportunityId)
    || (Array.isArray(item.entryIds)&&item.entryIds.some(id=>entryIds.has(id)))
    || (Array.isArray(item.bindingIds)&&item.bindingIds.some(id=>bindingIds.has(id)));
  book.assessments=book.assessments.filter(a=>!assessmentIds.has(a.id));
  book.entries=book.entries.filter(e=>!entryIds.has(e.id));
  book.bindings=book.bindings.filter(b=>!bindingIds.has(b.id));
  book.opportunities=book.opportunities.filter(o=>!opportunityIds.has(o.id));
  book.audit=book.audit.filter(a=>!belongsToClass(a));
  delete book.activeByClass[classId];
  return book;
}
export function assessmentActive(book,classId) {
  return book?.assessments?.find(a=>a.id===book.activeByClass?.[classId] && a.classId===classId) || null;
}
export function createAssessment(value,{classId,title,baseScore=0,points={}}={}) {
  const book=ensureAssessmentBook(value); assert(clean(classId),'Chọn lớp trước khi tạo cột KTTX.');
  assert(clean(title),'Nhập tên cột/lần đánh giá.');
  const n=Number(baseScore); assert(Number.isFinite(n)&&n>=0&&n<=10,'Điểm gốc phải từ 0 đến 10.');
  const a={id:allocate(book,'assessment'),classId:clean(classId),title:clean(title).slice(0,300),baseScore:n,baseScores:{},points:pointsConfig(points),createdAt:Date.now(),status:'open'};
  book.assessments.push(a); book.activeByClass[classId]=a.id; audit(book,'create',{assessmentId:a.id}); return book;
}
export function setActiveAssessment(value,classId,assessmentId) {
  const book=ensureAssessmentBook(value);
  if(!assessmentId){delete book.activeByClass[classId];audit(book,'practice',{classId});return book;}
  assert(book.assessments.some(a=>a.id===assessmentId&&a.classId===classId),'Cột điểm không thuộc lớp đang chọn.');
  book.activeByClass[classId]=assessmentId; audit(book,'select',{classId,assessmentId}); return book;
}
export function configureAssessment(value,assessmentId,patch={}) {
  const book=ensureAssessmentBook(value),a=book.assessments.find(a=>a.id===assessmentId); assert(a,'Không tìm thấy cột KTTX.');
  if(own(patch,'title')){assert(clean(patch.title),'Tên cột không được để trống.');a.title=clean(patch.title).slice(0,300);}
  if(own(patch,'baseScore')){const n=Number(patch.baseScore);assert(Number.isFinite(n)&&n>=0&&n<=10,'Điểm gốc phải từ 0 đến 10.');a.baseScore=n;}
  if(patch.studentId && own(patch,'studentBaseScore')){const n=Number(patch.studentBaseScore);assert(Number.isFinite(n)&&n>=0&&n<=10,'Điểm gốc học sinh phải từ 0 đến 10.');a.baseScores[patch.studentId]=n;}
  if(patch.points){
    const pts=pointsConfig(patch.points);
    const changed=TYPES.some(t=>pts[t]!==a.points[t]);
    assert(!changed || !book.entries.some(e=>e.assessmentId===assessmentId&&e.status!=='void'),'Cột này đã có bài chấm. Tạo cột mới nếu cần thay thang điểm để giữ tiêu chí nhất quán.');
    a.points=pts;
  }
  audit(book,'configure',{assessmentId,patch:clone(patch)});return book;
}
export function assessmentSourceKey(q) {
  return `${q.sourceSetId||q.deckId||''}::${q.sourceQuestionId||q.parentQuestionId||q.sourceId||q.id}`;
}
function sourceLabel(q) {
  const n=String(q.sourceNumber??q.number??'').padStart(2,'0');
  const prefix=q.sourceSetId==='worksheet-calculator-v1'?'Phiếu':(q.sourceSetLabel||'Đề cương');
  const type={mcq:'TN',tf:'ĐS',short:q.exerciseType==='calculation'?'TÍNH':'NG',essay:'TL'}[q.type]||'Câu';
  return `${prefix} · ${type} ${n}`;
}
function criterionDefinitions(q,points) {
  const total=points[q.type]||1;
  if(q.type==='tf'){
    const allCount=q.sourceStatementCount||q.originalStatementCount||q.statementCount||(q.parentQuestionId?4:q.statements?.length)||4;
    const labels=q.statementLabel?[q.statementLabel]:q.statementId?[q.statementId]:(q.statements?.length?q.statements.map(s=>s.label):Array.from({length:allCount},(_,i)=>String.fromCharCode(65+i)));
    return labels.map(label=>({id:clean(label).toUpperCase(),label:`Ý ${clean(label).toUpperCase()}`,max:round(total/allCount)}));
  }
  if(q.type==='short'&&q.exerciseType==='calculation')return [ ['formula','Công thức'],['conversion','Đổi đơn vị / thay số'],['calculation','Tính và làm tròn'],['unit','Đơn vị'] ].map(([id,label])=>({id,label,max:round(total/4)}));
  if(q.type==='essay')return [{id:'content',label:'Kiến thức / ý chính',max:round(total/2)},{id:'reasoning',label:'Giải thích / lập luận',max:round(total/2)}];
  return [{id:'answer',label:'Câu trả lời',max:total}];
}
function gradeEvidence(q,g,points) {
  const definitions=criterionDefinitions(q,points),maxPoints=round(definitions.reduce((n,c)=>n+c.max,0));
  const fallback=typeof g.earnedPoints==='number'&&g.maxPoints>0?clamp(g.earnedPoints/g.maxPoints,1):(g.correct?1:0);
  const criteria=definitions.map(d=>{
    const c=(g.criteria||[]).find(c=>clean(c.id).toUpperCase()===d.id.toUpperCase());
    const ratio=c&&Number(c.max)>0?clamp(Number(c.earned)/Number(c.max),1):fallback;
    return {...d,earned:round(d.max*ratio)};
  });
  return {criteria,maxPoints,earnedPoints:round(criteria.reduce((n,c)=>n+c.earned,0)),sourceMax:points[q.type]||1};
}
function context(binding) { return binding.assessmentId?{assessmentId:binding.assessmentId,title:binding.title,points:clone(binding.points)}:null; }
/** Sync only evidence produced after a V5 name draw. Loading old game scores never creates credits. */
export function syncAssessmentSession(value,{classId,previous,next}={}) {
  const book=ensureAssessmentBook(value); if(!next || next.rulesVersion!==3)return book;
  const sessionId=next.id;
  if(next.pendingDraw?.kind==='names' && next.pendingDraw.settings?.taskMode==='templates'){
    const d=next.pendingDraw;
    let binding=book.bindings.find(b=>b.classId===classId&&b.sessionId===sessionId&&b.drawId===d.id&&!b.void);
    if(!binding){const a=assessmentActive(book,classId);binding={id:allocate(book,'binding'),classId,sessionId,drawId:d.id,turnId:null,round:next.round,assessmentId:a?.id||null,title:a?.title||'',points:clone(a?.points||pointsConfig()),createdAt:Date.now(),void:false};book.bindings.push(binding);}
    d.assessmentContext=context(binding);
  }
  const turn=next.turn;
  let binding=turn&&book.bindings.find(b=>b.classId===classId&&b.sessionId===sessionId&&b.turnId===turn.id&&!b.void);
  if(turn&&!binding){
    const drawId=previous?.pendingDraw?.kind==='names'?previous.pendingDraw.id:next.lastDraw?.kind==='names'?next.lastDraw.id:null;
    binding=book.bindings.find(b=>b.classId===classId&&b.sessionId===sessionId&&!b.turnId&&!b.void&&b.drawId===drawId);
    if(binding)binding.turnId=turn.id;
  }
  if(binding&&turn){binding.round??=turn.round??next.round;turn.assessmentContext=context(binding);}
  // A completed turn may be undone from the next idle screen. Compare the
  // round/history as well as the live turn; an idle screen still has evidence.
  const sameSession=previous?.id===next.id;
  const previousHistory=previous?.history||[],nextHistory=next.history||[];
  const historyRemoved=previousHistory.some(item=>!nextHistory.some(after=>after.id===item.id));
  const undone=sameSession&&!next.turn&&!next.pendingDraw&&next.phase==='idle'&&next.round<=previous.round&&
    (!!previous.turn||previous.pendingDraw?.kind==='names'||next.round<previous.round||historyRemoved);
  if(undone){
    const remainingLogs=new Set((next.log||[]).map(item=>item.id));
    const removedTurns=new Set((previous.log||[]).filter(item=>!remainingLogs.has(item.id)&&['names','settlement'].includes(item.type)).map(item=>item.turnId).filter(Boolean));
    if(previous.turn?.id)removedTurns.add(previous.turn.id);
    const ids=book.bindings.filter(b=>b.classId===classId&&b.sessionId===sessionId&&!b.void&&
      (removedTurns.has(b.turnId)||b.drawId===previous.pendingDraw?.id||Number.isInteger(b.round)&&b.round>=next.round&&b.round<=previous.round)).map(b=>b.id);
    for(const b of book.bindings)if(ids.includes(b.id))b.void=true;
    const affected=[];
    for(const e of book.entries)if(ids.includes(e.bindingId)&&e.status!=='void'){e.previousStatus=e.status;e.status='void';e.note='Đã hoàn tác lượt trong sổ nội bộ.';e.updatedAt=Date.now();affected.push(e.id);}
    for(const o of book.opportunities)if(ids.includes(o.bindingId))o.void=true;
    if(ids.length)audit(book,'undo',{classId,entryIds:affected,bindingIds:ids});
  }
  // Starting a new game retires only the unfinished part of its active turn.
  // In twins, a participant already settled keeps their reviewed evidence.
  if(previous?.rulesVersion===3&&previous.id!==next.id){
    const oldTurn=previous.turn,oldDraw=previous.pendingDraw;
    const ids=book.bindings.filter(b=>b.classId===classId&&b.sessionId===previous.id&&!b.void&&
      (oldTurn?.id&&b.turnId===oldTurn.id||oldDraw?.kind==='names'&&b.drawId===oldDraw.id)).map(b=>b.id);
    const unfinishedStudents=new Set((oldTurn?.participants||[]).filter(p=>!p.result).map(p=>p.playerId));
    const affected=[];
    for(const b of book.bindings)if(ids.includes(b.id)){b.void=true;b.closedReason='reset';b.closedAt=Date.now();}
    for(const e of book.entries)if(ids.includes(e.bindingId)&&!e.ready&&e.status!=='void'){
      e.previousStatus=e.status;e.status='void';e.note='Đã bắt đầu ván mới trước khi chốt bài; giữ nguyên các bài đã chốt.';e.updatedAt=Date.now();affected.push(e.id);
    }
    for(const o of book.opportunities)if(ids.includes(o.bindingId)&&unfinishedStudents.has(o.studentId))o.void=true;
    if(ids.length)audit(book,'reset-unfinished',{classId,sessionId:previous.id,entryIds:affected,bindingIds:ids});
  }
  if(!binding?.assessmentId||binding.void||!turn)return book;
  for(const p of turn.participants||[]){
    const student=next.players.find(x=>x.id===p.playerId);
    for(const q of p.pack||[]){
      const evidenceId=[classId,sessionId,turn.id,p.id,q.id].join('::');
      const src=assessmentSourceKey(q),g=(p.grades||[]).find(g=>g.questionId===q.id);
      const defs=criterionDefinitions(q,binding.points),offered=round(defs.reduce((n,c)=>n+c.max,0));
      if(!book.opportunities.some(o=>o.evidenceId===evidenceId))book.opportunities.push({id:allocate(book,'opportunity'),evidenceId,bindingId:binding.id,assessmentId:binding.assessmentId,classId,studentId:p.playerId,sourceKey:src,type:q.type,maxPoints:offered,void:false});
      if(!g)continue;
      const evidence=gradeEvidence(q,g,binding.points);
      let entry=book.entries.find(e=>e.evidenceId===evidenceId&&e.status!=='void');
      if(!entry){
        entry={id:allocate(book,'credit'),evidenceId,bindingId:binding.id,classId,assessmentId:binding.assessmentId,sessionId,turnId:turn.id,participantId:p.id,studentId:p.playerId,studentName:student?.name||'',questionId:q.id,sourceKey:src,sourceSetId:q.sourceSetId||q.deckId||'',sourceId:q.sourceQuestionId||q.parentQuestionId||q.sourceId||q.id,sourceLabel:sourceLabel(q),type:q.type,...evidence,status:'pending',ready:!!p.result,support:{hint:!!p.effects?.hintUsed,hintText:p.effects?.hintText||''},createdAt:Date.now(),updatedAt:Date.now(),note:''};
        book.entries.push(entry);
      } else {
        if(JSON.stringify(entry.criteria)!==JSON.stringify(evidence.criteria)){
          Object.assign(entry,evidence,{status:'pending',updatedAt:Date.now(),note:'Bài được chấm lại; cần duyệt lại.'});
          delete entry.reviewedCriteria;delete entry.reviewedPoints;delete entry.reviewedAt;delete entry.reviewer;delete entry.proposedCriteria;
          audit(book,'regrade',{entryId:entry.id});
        }
        entry.ready=!!p.result;
      }
    }
  }
  return book;
}
function ledgerTotals(entries) {
  const sources=new Map();
  for(const e of entries){
    if(e.status==='void'||e.status==='rejected')continue;
    let src=sources.get(e.sourceKey);if(!src){src={max:e.sourceMax,approved:new Map(),all:new Map()};sources.set(e.sourceKey,src);}
    const criteria=e.status==='approved'?(e.reviewedCriteria||e.criteria):(e.proposedCriteria||e.criteria);
    for(const c of criteria){src.all.set(c.id,Math.max(src.all.get(c.id)||0,Math.min(c.max,c.earned)));if(e.status==='approved')src.approved.set(c.id,Math.max(src.approved.get(c.id)||0,Math.min(c.max,c.earned)));}
  }
  let approved=0,potential=0;
  for(const src of sources.values()){approved+=Math.min(src.max,[...src.approved.values()].reduce((a,b)=>a+b,0));potential+=Math.min(src.max,[...src.all.values()].reduce((a,b)=>a+b,0));}
  return {approved:round(approved),potential:round(potential),pending:round(Math.max(0,potential-approved))};
}
export function assessmentSummary(book,{classId,studentId,assessmentId}={}) {
  const a=book?.assessments?.find(a=>a.id===(assessmentId||book.activeByClass?.[classId])&&a.classId===classId);
  if(!a)return {enabled:false,assessmentId:null,title:'Luyện tập',base:0,raw:0,pending:0,approved:0,applied:0,final:0,opportunities:0,sourceCount:0,byType:{}};
  const entries=book.entries.filter(e=>e.assessmentId===a.id&&e.studentId===studentId&&e.status!=='void');
  const totals=ledgerTotals(entries),base=Number(a.baseScores?.[studentId]??a.baseScore)||0;
  const ops=book.opportunities.filter(o=>o.assessmentId===a.id&&o.studentId===studentId&&!o.void);
  const byType={};for(const type of TYPES){const list=ops.filter(o=>o.type===type);byType[type]={count:list.length,max:round(list.reduce((n,o)=>n+o.maxPoints,0))};}
  return {enabled:true,assessmentId:a.id,title:a.title,base,raw:round(entries.reduce((n,e)=>n+e.earnedPoints,0)),pending:totals.pending,approved:totals.approved,applied:round(Math.min(10-base,totals.approved)),final:Math.round(Math.min(10,base+totals.approved)*10)/10,opportunities:round(ops.reduce((n,o)=>n+o.maxPoints,0)),sourceCount:new Set(ops.map(o=>o.sourceKey)).size,byType};
}
export function assessmentRows(book,{classId,assessmentId}={}) {
  if(!book)return [];
  const a=assessmentId||book.activeByClass?.[classId];
  const rows=book.entries.filter(e=>e.classId===classId&&e.assessmentId===a);
  return rows.map(e=>{
    const approved=rows.filter(x=>x.studentId===e.studentId&&x.id!==e.id&&x.status==='approved');
    const before=ledgerTotals(approved).approved;
    const proposed={...e,status:'approved',reviewedCriteria:e.status==='approved'?(e.reviewedCriteria||e.criteria):(e.proposedCriteria||e.criteria)};
    const creditEligible=e.status==='void'||e.status==='rejected'?0:round(Math.max(0,ledgerTotals([...approved,proposed]).approved-before));
    return {...clone(e),proposedPoints:e.proposedCriteria?round(e.proposedCriteria.reduce((n,c)=>n+c.earned,0)):e.earnedPoints,creditEligible,typeLabel:LABELS[e.type]||e.type};
  }).reverse();
}
function explicitReviewCriteria(original,edits){
  assert(Array.isArray(edits)&&edits.length===original.length,'Chấm đủ từng tiêu chí khi điều chỉnh bài có nhiều ý.');
  const ids=new Set(edits.map(c=>c?.id));assert(ids.size===original.length&&original.every(c=>ids.has(c.id)),'Các mã tiêu chí phải khớp bài đã chấm.');
  return original.map(c=>{
    const edit=edits.find(item=>item.id===c.id),earned=Number(edit.earned);
    assert(edit.earned!==''&&Number.isFinite(earned)&&earned>=0&&earned<=c.max,'Điểm tiêu chí phải từ 0 đến điểm tối đa đã công bố.');
    return {...clone(c),earned:round(earned)};
  });
}
export function reviewAssessmentEntry(value,{entryId,action,points,criteria,note='',reviewer='Giáo viên'}={}) {
  const book=ensureAssessmentBook(value),e=book.entries.find(e=>e.id===entryId);assert(e,'Không tìm thấy bài chấm.');assert(e.status!=='void','Lượt đã hoàn tác; không thể duyệt lại bài này.');
  assert(['approve','reject','revise','reopen'].includes(action),'Thao tác duyệt không hợp lệ.');
  if(action==='approve'){
    assert(e.ready,'Chốt kết quả của học sinh trong lượt chơi trước khi duyệt KTTX.');
    if(e.status==='approved')return book;
    assert(e.status==='pending','Mở lại bài chấm trước khi duyệt.');
    e.status='approved';e.reviewedCriteria=clone(e.proposedCriteria||e.criteria);e.reviewedPoints=round(e.reviewedCriteria.reduce((n,c)=>n+c.earned,0));e.reviewedAt=Date.now();e.reviewer=clean(reviewer)||'Giáo viên';
  }else if(action==='reject'){e.status='rejected';e.reviewedAt=Date.now();e.reviewer=clean(reviewer)||'Giáo viên';}
  else if(action==='reopen'){e.status='pending';delete e.reviewedCriteria;delete e.reviewedPoints;delete e.reviewedAt;delete e.proposedCriteria;}
  else {
    assert(clean(note),'Ghi lý do điều chỉnh điểm để lưu lịch sử.');
    if(criteria!==undefined||e.criteria.length>1)e.proposedCriteria=explicitReviewCriteria(e.criteria,criteria);
    else {const n=Number(points);assert(points!==''&&Number.isFinite(n)&&n>=0&&n<=e.maxPoints,'Điểm sửa phải từ 0 đến điểm tối đa của nhiệm vụ.');e.proposedCriteria=[{...clone(e.criteria[0]),earned:round(n)}];}
    e.status='pending';delete e.reviewedCriteria;delete e.reviewedPoints;delete e.reviewedAt;
  }
  if(clean(note))e.note=clean(note).slice(0,2000);e.updatedAt=Date.now();
  audit(book,'review',{entryId,action,points:action==='revise'?round(e.proposedCriteria.reduce((n,c)=>n+c.earned,0)):points??null,...(action==='revise'?{criteria:clone(e.proposedCriteria)}:{}),note:e.note,reviewer:clean(reviewer)||'Giáo viên'});return book;
}
export function exportAssessmentCSV(book,{classId,assessmentId,students=[]}={}) {
  const a=book?.assessments?.find(a=>a.id===(assessmentId||book.activeByClass?.[classId])&&a.classId===classId);assert(a,'Chọn cột KTTX trước khi xuất.');
  const roster=new Map(students.map(s=>[s.id,s.name]));for(const e of book.entries)if(e.assessmentId===a.id&&!roster.has(e.studentId))roster.set(e.studentId,e.studentName);
  const rows=[['SỔ THEO DÕI NỘI BỘ — GIÁO VIÊN DUYỆT, CHƯA NHẬP SỔ NHÀ TRƯỜNG'],['Cột đánh giá',a.title],['Mã học sinh','Họ và tên','Điểm gốc','Điểm bài làm thô','Cộng đã duyệt (chống trùng)','Cộng chờ duyệt','Thực cộng (trần 10)','Điểm sau duyệt','Cơ hội điểm đã giao','Số nguồn đã giao','Số TN','Số ĐS','Số tính/ngắn','Số tự luận']];
  for(const [id,name]of roster){const s=assessmentSummary(book,{classId,studentId:id,assessmentId:a.id});rows.push([id,name,s.base,s.raw,s.approved,s.pending,s.applied,s.final,s.opportunities,s.sourceCount,...TYPES.map(t=>s.byType[t]?.count||0)]);}
  const cell=value=>{let s=String(value??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
  return '\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
}
export function validateAssessmentBook(value) {
  const b=ensureAssessmentBook(value),unique=list=>new Set(list.map(x=>x.id)).size===list.length;
  assert(b.assessments.length<=1000&&b.entries.length<=30000&&b.opportunities.length<=50000&&b.bindings.length<=20000&&b.audit.length<=100000,'Sổ điểm vượt dung lượng hỗ trợ; hãy xuất và lưu bản sao.');
  for(const list of [b.assessments,b.entries,b.bindings,b.opportunities,b.audit])assert(unique(list),'Sổ KTTX có mã bản ghi trùng.');
  const ids=new Set(b.assessments.map(a=>a.id));
  for(const a of b.assessments){assert(clean(a.id)&&clean(a.classId)&&clean(a.title),'Cột KTTX thiếu thông tin.');assert(Number.isFinite(a.baseScore)&&a.baseScore>=0&&a.baseScore<=10,'Điểm gốc KTTX không hợp lệ.');a.points=pointsConfig(a.points);a.baseScores||={};for(const n of Object.values(a.baseScores))assert(Number.isFinite(n)&&n>=0&&n<=10,'Điểm gốc học sinh không hợp lệ.');}
  for(const e of b.entries){
    assert(ids.has(e.assessmentId)&&clean(e.id)&&clean(e.studentId)&&clean(e.sourceKey),'Bản ghi điểm thiếu cột/học sinh/nguồn.');assert(['pending','approved','rejected','void'].includes(e.status),'Trạng thái điểm không hợp lệ.');assert(TYPES.includes(e.type),'Dạng bài chấm không hợp lệ.');
    assert(Number.isFinite(e.maxPoints)&&e.maxPoints>0&&e.maxPoints<=10&&Number.isFinite(e.sourceMax)&&e.sourceMax>0&&e.sourceMax<=10&&Number.isFinite(e.earnedPoints)&&e.earnedPoints>=0&&e.earnedPoints<=e.maxPoints+1e-6,'Điểm nhiệm vụ KTTX không hợp lệ.');
    for(const list of [e.criteria,e.reviewedCriteria,e.proposedCriteria].filter(Boolean)){assert(Array.isArray(list)&&list.length>0&&list.length<=26,'Tiêu chí KTTX không hợp lệ.');assert(new Set(list.map(c=>c.id)).size===list.length,'Tiêu chí KTTX trùng.');for(const c of list)assert(clean(c.id)&&Number.isFinite(c.max)&&c.max>0&&c.max<=10&&Number.isFinite(c.earned)&&c.earned>=0&&c.earned<=c.max+1e-6,'Điểm tiêu chí KTTX không hợp lệ.');}
  }
  return b;
}
