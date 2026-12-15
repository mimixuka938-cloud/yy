import {taskTemplateProblem} from './task-templates.mjs';
import {validateAssessmentBook} from './assessment.mjs';

/**
 * Validate a saved state or backup envelope before assigning it to live state.
 * Returns a detached, normalized clone; never writes storage or resets a game.
 * Text stays text: the UI must continue escaping it when rendering HTML.
 */
const BAD_KEYS = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype']);
const TYPES = new Set(['mcq', 'short', 'tf', 'essay']);
const SUBJECTS = new Set(['history', 'geography', 'mixed']);
const PHASES = new Set(['idle', 'nameReveal', 'namesDone', 'packReveal', 'event', 'question', 'result']);
const EVENTS = new Set(['double', 'quad', 'oct', 'lucky', 'choose', 'shield', 'revive', 'repair']);
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const fail = message => { throw new Error(message); };

function cloneJSON(input) {
  let nodes = 0, characters = 0;
  const ancestors = new Set();
  function visit(value, depth) {
    if (++nodes > 300000 || depth > 20) fail('Bản sao quá lớn hoặc lồng quá nhiều cấp.');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') {
      if (!Number.isFinite(value)) fail('Bản sao chứa số không hợp lệ.');
      return value;
    }
    if (typeof value === 'string') {
      characters += value.length;
      if (value.length > 250000 || characters > 10 * 1024 * 1024) fail('Nội dung bản sao vượt giới hạn cho phép.');
      return value;
    }
    if (!value || typeof value !== 'object') fail('Bản sao chứa dữ liệu không được hỗ trợ.');
    const array = Array.isArray(value);
    if (!array && ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail('Định dạng đối tượng trong bản sao không hợp lệ.');
    if (ancestors.has(value)) fail('Bản sao có dữ liệu tham chiếu vòng.');
    const keys = Object.keys(value);
    if (keys.length > 10000 || (array && value.length > 10000)) fail('Danh sách trong bản sao quá dài.');
    if (Object.getOwnPropertySymbols(value).length) fail('Bản sao chứa dữ liệu không được hỗ trợ.');
    ancestors.add(value);
    const result = array ? [] : {};
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (BAD_KEYS.has(key) || descriptor.get || descriptor.set) fail('Bản sao chứa trường dữ liệu không hợp lệ.');
      if (array && !/^(0|[1-9]\d*)$/.test(key)) fail('Danh sách trong bản sao không hợp lệ.');
      result[key] = visit(descriptor.value, depth + 1);
    }
    if (array && keys.length !== value.length) fail('Danh sách trong bản sao bị thiếu phần tử.');
    ancestors.delete(value);
    return result;
  }
  return visit(input, 0);
}

function record(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(label + ' không hợp lệ.');
  return value;
}
function list(value, max, label, min = 0) {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(label + ' không hợp lệ hoặc vượt giới hạn.');
  return value;
}
function text(value, max, label, empty = false) {
  if (typeof value !== 'string' || value.length > max || (!empty && !value.trim())) fail(label + ' không hợp lệ.');
  return value;
}
function id(value, label = 'Mã dữ liệu') {
  text(value, 200, label);
  if (BAD_KEYS.has(value) || /[\u0000-\u001f\u007f]/u.test(value)) fail(label + ' không hợp lệ.');
  return value;
}
function number(value, min, max, label, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) fail(label + ' không hợp lệ.');
  return value;
}
function boolean(value, label) {
  if (typeof value !== 'boolean') fail(label + ' không hợp lệ.');
  return value;
}
function enumeration(value, values, label) {
  if (!values.has(value)) fail(label + ' không hợp lệ.');
  return value;
}
function optional(object, key, fallback, check) {
  if (!own(object, key)) object[key] = fallback;
  check(object[key]);
}
function unique(values, label) {
  if (new Set(values).size !== values.length) fail(label + ' bị trùng mã.');
}
function ids(value, max, label, allowDuplicates = false) {
  list(value, max, label).forEach(item => id(item, label));
  if (!allowDuplicates) unique(value, label);
  return value;
}
function strings(value, max, length, label) {
  list(value, max, label).forEach(item => text(item, length, label, true));
}
function date(value, label) {
  text(value, 64, label);
  if (!Number.isFinite(Date.parse(value))) fail(label + ' không hợp lệ.');
}

function question(q, index = 0) {
  record(q, 'Câu hỏi');
  id(q.id, 'Mã câu hỏi');
  enumeration(q.type, TYPES, 'Dạng câu hỏi');
  enumeration(q.subject, SUBJECTS, 'Môn học');
  if (own(q, 'referenceOnly')) boolean(q.referenceOnly, 'Chế độ chỉ số câu');
  text(q.prompt, 30000, 'Nội dung câu hỏi', q.referenceOnly === true);
  if (own(q, 'statementCount')) number(q.statementCount, 1, 26, 'Số ý nhận định', true);
  list(q.options, 26, 'Các lựa chọn');
  list(q.statements, 26, 'Các nhận định');
  for (const option of q.options) {
    record(option, 'Lựa chọn');
    text(option.label, 12, 'Nhãn lựa chọn');
    text(option.text, 10000, 'Nội dung lựa chọn', true);
  }
  unique(q.options.map(option => option.label), 'Nhãn lựa chọn');
  for (const statement of q.statements) {
    record(statement, 'Nhận định');
    text(statement.label, 12, 'Nhãn nhận định');
    text(statement.text, 10000, 'Nội dung nhận định');
    optional(statement, 'answer', null, value => {
      if (value !== null) boolean(value, 'Đáp án nhận định');
    });
  }
  unique(q.statements.map(statement => statement.label), 'Nhãn nhận định');
  optional(q, 'number', index + 1, value => number(value, 1, 1000000, 'Số câu', true));
  optional(q, 'sourceNumber', q.number, value => number(value, 1, 1000000, 'Số câu nguồn', true));
  optional(q, 'sectionLabel', '', value => text(value, 300, 'Tên phần', true));
  optional(q, 'sectionTitle', '', value => text(value, 500, 'Tiêu đề phần nguồn', true));
  optional(q, 'sectionToken', '', value => text(value, 80, 'Ký hiệu phần', true));
  optional(q, 'sectionOrdinal', 0, value => number(value, 0, 10000, 'Thứ tự phần trong tài liệu', true));
  if (own(q, 'deckId')) id(q.deckId, 'Mã bộ câu hỏi nguồn');
  if (own(q, 'sourceSetId')) id(q.sourceSetId, 'Mã tập nguồn ổn định');
  for(const key of ['sourceSetLabel','exerciseType','worksheetKind','answerUnit'])if(own(q,key))text(q[key],500,'Thông tin dạng bài',true);
  for(const key of ['roundingRule','teacherNotes','suggestedStatementD'])if(own(q,key))text(q[key],10000,'Ghi chú chấm bài',true);
  if(own(q,'answerValue'))number(q.answerValue,-1e15,1e15,'Kết quả tham chiếu');
  if(own(q,'tolerance'))number(q.tolerance,0,1e15,'Sai số cho phép');
  for(const key of ['manualReviewStatementIds','manualReviewStatements'])if(own(q,key))strings(q[key],26,100,'Ý cần giáo viên duyệt');
  if(own(q,'sourceStatementCount'))number(q.sourceStatementCount,1,26,'Số ý nguồn',true);
  if(own(q,'rubric'))for(const item of list(q.rubric,26,'Tiêu chí của nguồn')){record(item,'Tiêu chí');text(item.id,100,'Mã tiêu chí');text(item.label,300,'Tên tiêu chí');number(item.max,0.000000001,100,'Điểm tối đa tiêu chí');}
  for (const key of ['sourceQuestionId','parentQuestionId','sourceId']) if (own(q,key)&&q[key]!==null&&q[key]!=='') id(q[key],'Mã câu nguồn');
  if (own(q, 'aliasIds')) ids(q.aliasIds, 100, 'Các mã nguồn đã ghép');
  if (own(q, 'sourceKey')) text(q.sourceKey, 1000, 'Khóa câu nguồn');
  optional(q, 'sourcePage', 1, value => number(value, 1, 10000, 'Trang nguồn', true));
  optional(q, 'sourceEndPage', q.sourcePage, value => number(value, q.sourcePage, 10000, 'Trang cuối', true));
  optional(q, 'answerText', '', value => text(value, 30000, 'Đáp án', true));
  optional(q, 'correctOption', null, value => {
    if (value !== null && value !== '') {
      text(value, 12, 'Đáp án lựa chọn');
      if (!q.options.some(option => option.label === value)) fail('Đáp án không khớp các lựa chọn.');
    }
  });
  optional(q, 'enabled', true, value => boolean(value, 'Trạng thái câu hỏi'));
  optional(q, 'needsReview', false, value => boolean(value, 'Trạng thái kiểm tra câu hỏi'));
  optional(q, 'issues', [], value => strings(value, 100, 2000, 'Ghi chú câu hỏi'));
  return q;
}

function event(value) {
  record(value, 'Biến cố');
  enumeration(value.id, EVENTS, 'Mã biến cố');
  text(value.title, 200, 'Tên biến cố');
  text(value.description, 3000, 'Nội dung biến cố', true);
  if (own(value, 'label')) text(value.label, 200, 'Nhãn biến cố');
  if (own(value, 'weight')) number(value.weight, 0.000000001, 100, 'Trọng số biến cố');
  if (own(value, 'multiplier')) number(value.multiplier, 1, 8, 'Hệ số biến cố', true);
  return value;
}

function validatePlayer(player) {
  record(player, 'Học sinh trong lượt chơi');
  id(player.id, 'Mã học sinh');
  text(player.name, 200, 'Tên học sinh');
  number(player.weight, 1, 8, 'Số ô tên', true);
  number(player.score, 0, 10000000, 'Điểm trò chơi');
  boolean(player.safe, 'Trạng thái an toàn');
  optional(player, 'cooldown', 0, value => number(value, 0, 100, 'Số lượt nghỉ', true));
  optional(player, 'remaining', 0, value => number(value, 0, 2, 'Thời hạn nhân tên', true));
  optional(player, 'revived', 0, value => number(value, 0, 1, 'Số lần hồi sinh', true));
  optional(player, 'answered', 0, value => number(value, 0, 1000000, 'Số lượt trả lời', true));
  optional(player, 'creditedQuestionIds', [], value => ids(value, 10000, 'Các câu đã nhận điểm'));
  if (player.weight > 1 && player.remaining === 0) fail('Hiệu ứng nhân tên thiếu thời hạn.');
  if (player.safe && (player.weight !== 1 || player.remaining !== 0)) fail('Trạng thái an toàn và ô tên không khớp.');
  if (own(player, 'absent')) boolean(player.absent, 'Trạng thái vắng mặt');
  if (own(player, 'archived')) boolean(player.archived, 'Trạng thái ngừng tham gia');
  if (own(player, 'present')) boolean(player.present, 'Trạng thái có mặt');
  if (own(player, 'shield')) boolean(player.shield, 'Trạng thái lá chắn');
  if (own(player, 'repairs')) number(player.repairs, 0, 1000000, 'Số lần sửa lỗi', true);
}

function pendingDraw(draw, session, playerIds, bankIds) {
  record(draw, 'Lượt quay đang chờ');
  id(draw.id, 'Mã lượt quay');
  enumeration(draw.kind, new Set(['names', 'questions']), 'Loại lượt quay');
  optional(draw, 'completed', false, value => boolean(value, 'Trạng thái lượt quay'));
  if (draw.completed) fail('Lượt quay đã hoàn tất không được nằm trong danh sách chờ.');
  ids(draw.eligibleIds, 800, 'Danh sách đủ điều kiện', true);
  draw.eligibleIds = [...new Set(draw.eligibleIds)];
  for (const value of draw.eligibleIds) if (!playerIds.has(value)) fail('Lượt quay chứa học sinh không thuộc lớp.');
  ids(draw.queueIds, 3, 'Gói câu hỏi đang chờ');
  for (const value of draw.queueIds) if (!bankIds.has(value)) fail('Gói đang chờ chứa câu hỏi không còn trong bộ đã chọn.');
  optional(draw, 'reviveId', null, value => {
    if (value !== null && (!playerIds.has(id(value)) || !session.players.some(p => p.id === value && p.safe && p.revived < 1))) fail('Học sinh được hồi sinh không hợp lệ.');
  });
  const entry = record(draw.entry, 'Kết quả quay đang chờ');
  id(entry.id, 'Mã ô quay');
  text(entry.label, 300, 'Tên ô quay');
  number(entry.weight, 0.000000001, 100, 'Trọng số ô quay');
  if (own(entry, 'colorIndex')) number(entry.colorIndex, 0, 1000, 'Màu ô quay', true);
  // V1 draws did not save their complete wheel. They remain recoverable;
  // V2 snapshots additionally prove that the visual projection is a partition
  // of the same leaves with the same weights, never a second random choice.
  if (own(draw, 'frozenEntries')) {
    const leaves = list(draw.frozenEntries, 800, 'Tập đủ điều kiện đã lưu', 1);
    for (const leaf of leaves) {
      record(leaf, 'Mục trong tập đã lưu');
      id(leaf.id, 'Mã mục trong tập đã lưu');
      text(leaf.label, 300, 'Nhãn mục trong tập đã lưu');
      number(leaf.weight, 0.000000001, 100, 'Trọng số đã lưu');
      if (draw.kind === 'names') {
        if (!playerIds.has(id(leaf.playerId)) || !draw.eligibleIds.includes(leaf.playerId)) fail('Tập vé đã lưu không khớp học sinh đủ điều kiện.');
      } else {
        enumeration(leaf.kind, new Set(['question', 'event']), 'Loại mục đã lưu');
        if (leaf.kind === 'question' && !bankIds.has(leaf.id)) fail('Tập đã lưu chứa câu hỏi không thuộc bộ đang chọn.');
        if (leaf.kind === 'event') enumeration(leaf.id, EVENTS, 'Biến cố trong tập đã lưu');
      }
    }
    unique(leaves.map(leaf => leaf.id), 'Các mục trong tập đã lưu');
    const selectedLeaf = leaves.find(leaf => leaf.id === entry.id);
    if (!selectedLeaf || Math.abs(selectedLeaf.weight - entry.weight) > 1e-9 || (draw.kind === 'names' && selectedLeaf.playerId !== entry.playerId)) fail('Kết quả không khớp tập và trọng số đã lưu.');
    if (draw.kind === 'names') {
      const savedPlayers = new Set(leaves.map(leaf => leaf.playerId));
      if (savedPlayers.size !== draw.eligibleIds.length) fail('Tập vé đã lưu thiếu học sinh đủ điều kiện.');
    }
    if (own(draw, 'displayEntries')) {
      const display = list(draw.displayEntries, 800, 'Các vùng hiển thị đã lưu', 1);
      const used = [], byId = new Map(leaves.map(leaf => [leaf.id, leaf]));
      for (const region of display) {
        record(region, 'Vùng hiển thị');
        id(region.id, 'Mã vùng hiển thị');
        text(region.label, 300, 'Nhãn vùng hiển thị');
        number(region.weight, 0.000000001, 800, 'Trọng số vùng hiển thị');
        const members = own(region, 'memberIds') ? ids(region.memberIds, 800, 'Thành viên vùng hiển thị') : [region.id];
        if (!members.length || members.some(member => !byId.has(member))) fail('Vùng hiển thị chứa mục ngoài tập đủ điều kiện.');
        const sum = members.reduce((total, member) => total + byId.get(member).weight, 0);
        if (Math.abs(sum - region.weight) > 1e-8 * Math.max(1, sum)) fail('Diện tích vùng hiển thị không khớp tổng trọng số.');
        used.push(...members);
      }
      unique(display.map(region => region.id), 'Các vùng hiển thị');
      if (used.length !== leaves.length || new Set(used).size !== leaves.length) fail('Mỗi mục đủ điều kiện phải xuất hiện đúng một lần trên vòng.');
    }
  } else if (own(draw, 'displayEntries')) fail('Các vùng hiển thị đang thiếu tập đủ điều kiện.');
  if (own(draw, 'queue')) {
    list(draw.queue, 3, 'Nội dung gói đã lưu').forEach(question);
    if (draw.queue.length !== draw.queueIds.length || draw.queue.some((q, index) => q.id !== draw.queueIds[index])) fail('Nội dung gói không khớp các câu đã chọn.');
  }
  if (draw.kind === 'names') {
    if (session.phase !== 'idle' || !playerIds.has(id(entry.playerId)) || !draw.eligibleIds.includes(entry.playerId)) fail('Lượt quay tên không khớp lượt chơi.');
    const selected = session.players.find(p => p.id === entry.playerId);
    if (selected.safe || selected.absent || draw.queueIds.length || draw.reviveId !== null) fail('Kết quả quay tên không hợp lệ.');
    for (const eligibleId of draw.eligibleIds) {
      const player = session.players.find(p => p.id === eligibleId);
      if (player.safe || player.absent) fail('Danh sách quay có học sinh đang được ẩn.');
    }
  } else {
    if (session.phase !== 'namesDone') fail('Lượt quay câu hỏi không khớp lượt chơi.');
    enumeration(entry.kind, new Set(['question', 'event']), 'Loại ô quay');
    if (entry.kind === 'question') {
      if (!bankIds.has(entry.id) || draw.queueIds[0] !== entry.id || draw.reviveId !== null) fail('Câu hỏi đang chờ không khớp kết quả quay.');
    } else {
      event(entry);
      if (draw.reviveId !== null && entry.id !== 'revive') fail('Biến cố hồi sinh không khớp kết quả quay.');
    }
  }
}

const V3_EVENTS = new Set(['lucky','choose','teacher','twin','substitute','revive','shield','double','quad','oct','cleanse','swap','hint','time','retry','explain']);
function v3Settings(settings) {
  record(settings, 'Luật V3');
  number(settings.packSize, 1, 3, 'Số nhiệm vụ', true);
  optional(settings,'taskMode','legacy',value=>enumeration(value,new Set(['legacy','slots','templates']),'Chế độ ô nhiệm vụ'));
  optional(settings,'eventShare',settings.taskMode==='templates'?.15:.18,value=>number(value,0,.8,'Tỷ lệ biến cố'));
  optional(settings,'eventPreset',settings.taskMode==='templates'?'compact':'all',value=>enumeration(value,new Set(['compact','all']),'Bộ thẻ'));
  enumeration(settings.nameMode, new Set(['single','twins']), 'Chế độ gọi tên');
  enumeration(settings.preset, new Set(['study','dramatic','uniform']), 'Phân bố câu hỏi');
  for (const key of ['mixedPack','events','prioritizeUnseen','allowSharedQuestion']) boolean(settings[key], 'Cài đặt '+key);
  number(settings.timerSeconds, 0, 3600, 'Thời gian chuẩn bị', true);
  number(settings.questionCooldown, 0, 100, 'Thời hạn nghỉ câu', true);
  number(settings.passThreshold, 0, 1, 'Ngưỡng đạt');
  if (settings.passThreshold === 1) fail('Ngưỡng đạt phải nhỏ hơn 100%.');
}
function v3SourceIds(value, label) { strings(value,10000,1000,label); unique(value,label); }
function v4SourceKey(q) { return `${q.sourceSetId||q.deckId||''}::${q.sourceQuestionId||q.parentQuestionId||q.sourceId||q.id}`; }

function v5Templates(value,label='Các mẫu gói'){
  const templates=list(value,250,label);unique(templates.map(t=>t?.id),label);
  for(const template of templates){const issue=taskTemplateProblem(template);if(issue)fail(issue);}
  return templates;
}
function v5AssessmentContext(value){
  if(value===null)return;
  record(value,'Cột KTTX đã chọn');id(value.assessmentId,'Mã cột KTTX');text(value.title,300,'Tên cột KTTX');
  record(value.points,'Mức điểm nguồn');for(const type of TYPES)number(value.points[type],0.000000001,100,'Điểm nguồn '+type);
}
function v5TemplateEntry(entry,bankIds=null,{resolved=false}={}){
  record(entry,'Mẫu gói cụ thể');id(entry.id,'Mã ô gói');id(entry.templateId,'Mã mẫu gói');
  if(entry.id!=='template:'+entry.templateId)fail('Mã ô gói không khớp mẫu.');
  enumeration(entry.kind,new Set(['question']),'Loại gói');enumeration(entry.slotKind,new Set(['template']),'Kiểu gói');
  number(entry.weight,0.000000001,100,'Trọng số gói');text(entry.label,300,'Nhãn gói');
  if(own(entry,'fullLabel'))text(entry.fullLabel,10000,'Mô tả gói');
  const problem=taskTemplateProblem(entry.taskTemplate);if(problem)fail(problem);
  if(entry.taskTemplate.id!==entry.templateId||entry.taskTemplate.label!==entry.label)fail('Nhãn gói không khớp mẫu đã chọn.');
  number(entry.taskCount,1,10,'Số nguồn đã công bố',true);
  const parts=list(entry.eligibleComponents,10,'Thành phần gói',1);
  if(parts.length!==entry.taskTemplate.components.length)fail('Gói thiếu thành phần của mẫu.');
  let expectedCount=0;
  for(const [index,part] of parts.entries()){
    record(part,'Thành phần đã chốt');enumeration(part.kind,new Set(['random','fixed']),'Kiểu thành phần');number(part.count,1,10,'Số nguồn thành phần',true);ids(part.questionIds,500,'Nguồn đủ điều kiện');
    const definition=entry.taskTemplate.components[index],count=definition.kind==='random'?definition.count:(definition.questionIds||definition.selector.sourceNumbers).length;
    if(part.kind!==definition.kind||part.count!==count||part.questionIds.length<part.count)fail('Cơ cấu gói không khớp mẫu đã công bố.');
    if(part.kind==='fixed'&&(part.questionIds.length!==part.count||(definition.questionIds&&JSON.stringify(part.questionIds)!==JSON.stringify(definition.questionIds))))fail('Thành phần cố định đã đổi nguồn.');
    if(bankIds&&part.questionIds.some(value=>!bankIds.has(value)))fail('Thành phần gói nằm ngoài ngân hàng nguồn đã lưu.');
    expectedCount+=part.count;
  }
  if(expectedCount!==entry.taskCount)fail('Tổng số nguồn của gói không khớp mẫu.');
  ids(entry.questionIds,10,'Nguồn cụ thể của gói');list(entry.questions,10,'Câu cụ thể của gói').forEach(question);
  if(entry.questionIds.length!==entry.questions.length)fail('Nguồn và nội dung gói chưa khớp.');
  if(resolved&&!entry.questionIds.length)fail('Gói trúng cần các nguồn cụ thể trước khi quay.');
  if(entry.questionIds.length){
    if(entry.questionIds.length!==entry.taskCount||entry.questions.some((q,index)=>q.id!==entry.questionIds[index]))fail('Gói đã bị rút ngắn hoặc đổi câu.');
    unique(entry.questions.map(v4SourceKey),'Nguồn cụ thể trong gói');
    let offset=0;
    for(const part of parts){
      const selected=entry.questionIds.slice(offset,offset+part.count);offset+=part.count;
      if(part.kind==='fixed'?JSON.stringify(selected)!==JSON.stringify(part.questionIds):selected.some(id=>!part.questionIds.includes(id)))fail('Câu cụ thể không đúng thành phần đã công bố.');
    }
    if(entry.questionId!==entry.questionIds[0])fail('Câu đầu của gói không khớp.');
    question(entry.question);if(entry.question.id!==entry.questionId)fail('Nội dung câu đầu của gói không khớp.');
  }
}
function v4SlotEntry(entry,bankIds=null) {
  record(entry,'Ô nhiệm vụ cụ thể');id(entry.id,'Mã ô');text(entry.label,300,'Nhãn ô');
  enumeration(entry.kind,new Set(['question']),'Loại ô câu');enumeration(entry.slotKind,new Set(['single','bundle']),'Kiểu ô câu');
  number(entry.weight,0.000000001,100,'Trọng số ô');
  ids(entry.questionIds,10,'Các câu trong ô');
  if(!entry.questionIds.length)fail('Ô nhiệm vụ chưa có câu.');
  list(entry.questions,10,'Nội dung các câu trong ô',1).forEach(question);
  if(entry.questions.length!==entry.questionIds.length||entry.questions.some((q,index)=>q.id!==entry.questionIds[index]))fail('Danh sách câu không khớp ô nhiệm vụ.');
  unique(entry.questions.map(v4SourceKey),'Nguồn câu trong ô');
  if(bankIds&&entry.questionIds.some(value=>!bankIds.has(value)))fail('Ô nhiệm vụ chứa câu không thuộc ngân hàng đã lưu.');
  if(entry.questionId!==entry.questionIds[0])fail('Câu đầu không khớp ô nhiệm vụ.');
  question(entry.question);if(entry.question.id!==entry.questionIds[0])fail('Nội dung câu đầu không khớp ô nhiệm vụ.');
  if(entry.slotKind==='single'&&(entry.questionIds.length!==1||entry.id!==entry.questionIds[0]))fail('Ô câu đơn không khớp câu đã chọn.');
  if(entry.slotKind==='bundle'&&(entry.questionIds.length<2||entry.id!=='slot:'+id(entry.slotId,'Mã tổ hợp')))fail('Mã hoặc số câu của ô tổ hợp không hợp lệ.');
  if(own(entry,'fullLabel'))text(entry.fullLabel,10000,'Nhãn nhiệm vụ đầy đủ');
  if(own(entry,'sourceWeight'))number(entry.sourceWeight,0.000000001,100,'Trọng số gốc');
}
function v3Event(value, playerIds) {
  record(value,'Thẻ V3'); enumeration(value.id,V3_EVENTS,'Mã thẻ V3');
  text(value.label,200,'Tên thẻ'); text(value.description,3000,'Luật thẻ',true);
  boolean(value.resolved,'Trạng thái thẻ');
  if(value.choiceMode==='slots'){
    list(value.choices,800,'Các ô để lựa chọn').forEach(entry=>entry.slotKind==='template'?v5TemplateEntry(entry,null,{resolved:true}):v4SlotEntry(entry));
    unique(value.choices.map(entry=>entry.id),'Các ô để lựa chọn');
  }else{
    if(own(value,'choiceMode'))enumeration(value.choiceMode,new Set(['legacy']),'Chế độ lựa chọn câu');
    list(value.choices,500,'Các lựa chọn câu').forEach(question);
  }
  list(value.questionPool,500,'Phạm vi đã chốt').forEach(question);
  if(value.choiceMode==='slots'){
    const scopeIds=new Set(value.questionPool.map(q=>q.id));
    if(value.choices.some(entry=>entry.questionIds.some(qid=>!scopeIds.has(qid))))fail('Ô lựa chọn nằm ngoài phạm vi thẻ đã chốt.');
  }
  ids(value.targetIds,100,'Mục tiêu thẻ');
  for(const target of value.targetIds) if(!playerIds.has(target)) fail('Thẻ có mục tiêu ngoài lớp.');
  if(value.targetId!==null&&value.targetId!==undefined&&!playerIds.has(id(value.targetId))) fail('Mục tiêu đã chọn không thuộc lớp.');
  if(value.chosenId!==null&&value.chosenId!==undefined){id(value.chosenId,'Câu đã chọn');if(!value.choices.some(choice=>choice.id===value.chosenId))fail('Lựa chọn đã chốt không thuộc thẻ.');}
  for(const key of ['factor','targetWeight'])if(own(value,key))number(value[key],1,8,'Hệ số thẻ',true);
  if(own(value,'eligiblePoolSize'))number(value.eligiblePoolSize,0,100,'Số người đủ điều kiện',true);
}
function v3Draw(draw, playerIds, bankIds, taskMode='legacy') {
  record(draw,'Kết quả quay V3'); id(draw.id,'Mã quay');
  enumeration(draw.kind,new Set(['names','questions']),'Loại vòng');
  const exact=draw.kind==='questions'&&['slots','templates'].includes(taskMode),templates=draw.kind==='questions'&&taskMode==='templates';
  if(draw.kind==='questions'&&(draw.taskMode||'legacy')!==taskMode)fail('Chế độ của kết quả quay không khớp luật đã chốt.');
  const byId=new Map();
  for(const entry of list(draw.entries,800,'Tập quay đã chốt',1)){
    record(entry,'Ô quay');id(entry.id,'Mã ô');text(entry.label,300,'Nhãn ô');number(entry.weight,0.000000001,100,'Số vé ô');
    if(byId.has(entry.id))fail('Tập quay bị trùng mã.');byId.set(entry.id,entry);
    if(draw.kind==='names'){
      if(!playerIds.has(entry.id)||entry.playerId!==entry.id)fail('Vé tên không thuộc lớp.');
    }else{
      enumeration(entry.kind,new Set(['question','event']),'Loại ô nhiệm vụ');
      if(entry.kind==='question'){
        if(templates)v5TemplateEntry(entry,bankIds);
        else if(exact)v4SlotEntry(entry,bankIds);
        else{
          if(!bankIds.has(entry.id))fail('Câu trong lượt quay không thuộc ngân hàng đã lưu.');
          question(entry.question);if(entry.question.id!==entry.id)fail('Mã câu không khớp ô quay.');
        }
      }else enumeration(entry.eventId,V3_EVENTS,'Biến cố trong tập quay');
    }
  }
  const wheels=list(draw.wheels,draw.kind==='names'?2:1,'Các vòng đã chốt',1);
  for(const [wheelIndex,wheel] of wheels.entries()){
    record(wheel,'Vòng đã lưu');id(wheel.winningId,'Ô trúng');
    const entries=list(wheel.entries,800,'Các ô đã vẽ',1);
    unique(entries.map(e=>e.id),'Các ô đã vẽ');
    const expectedSize=byId.size-(draw.kind==='names'&&wheelIndex===1?1:0);
    if(entries.length!==expectedSize)fail('Vòng hiển thị thiếu ô trong tập đã chọn.');
    for(const entry of entries){
      const base=byId.get(entry.id);if(!base||entry.weight!==base.weight)fail('Diện tích vòng không khớp trọng số đã chọn.');
      if(exact&&(entry.label!==base.label||entry.kind!==base.kind||JSON.stringify(entry.questionIds)!==JSON.stringify(base.questionIds)))fail('Nhãn hoặc danh sách câu trên vòng không khớp tập đã chọn.');
    }
    number(wheel.winningIndex,0,entries.length-1,'Vị trí trúng',true);
    if(entries[wheel.winningIndex].id!==wheel.winningId)fail('Kim chỉ không khớp kết quả đã lưu.');
  }
  if(draw.kind==='names'){
    if(own(draw,'bonusRound'))boolean(draw.bonusRound,'Lượt may mắn đang chờ gọi tên');
    enumeration(draw.mode,new Set(['single','twins']),'Chế độ lượt tên');
    ids(draw.eligibleIds,100,'Học sinh đủ điều kiện');ids(draw.selectedIds,2,'Học sinh được chọn');
    if(draw.selectedIds.length!==(draw.mode==='twins'?2:1)||wheels.length!==draw.selectedIds.length)fail('Lượt Sinh đôi thiếu hai người riêng.');
    if(draw.eligibleIds.length!==byId.size||draw.eligibleIds.some(value=>!byId.has(value)))fail('Danh sách tên không khớp tập đã vẽ.');
    draw.selectedIds.forEach((value,index)=>{if(!byId.has(value)||wheels[index].winningId!==value)fail('Tên đã chọn không khớp vòng.');});
    if(wheels.length===2&&wheels[1].entries.some(e=>e.id===draw.selectedIds[0]))fail('Vòng thứ hai không được chọn lại người thứ nhất.');
    v3Settings(draw.settings);
    if(own(draw,'assessmentContext'))v5AssessmentContext(draw.assessmentContext);
  }else{
    if(!playerIds.has(id(draw.participantId)))fail('Người nhận câu không thuộc lớp.');
    record(draw.entry,'Ô nhiệm vụ đã chọn');
    if(!byId.has(draw.entry.id)||wheels[0].winningId!==draw.entry.id||draw.entry.weight!==byId.get(draw.entry.id).weight)fail('Kết quả nhiệm vụ không khớp tập đã lưu.');
    list(draw.pack,exact?10:3,'Gói đang chờ').forEach(question);
    if(draw.entry.kind==='question'){
      if(templates){
        v5TemplateEntry(draw.entry,bankIds,{resolved:true});
        const base=byId.get(draw.entry.id);
        if(JSON.stringify(base.taskTemplate)!==JSON.stringify(draw.entry.taskTemplate)||JSON.stringify(base.eligibleComponents)!==JSON.stringify(draw.entry.eligibleComponents)||base.label!==draw.entry.label)fail('Gói đã trúng không khớp mẫu và cơ cấu trên vòng.');
        if(JSON.stringify(draw.pack.map(q=>q.id))!==JSON.stringify(draw.entry.questionIds))fail('Gói chờ phải khớp đúng các nguồn đã bốc trước hoạt ảnh.');
      }else if(exact){
        v4SlotEntry(draw.entry,bankIds);
        const base=byId.get(draw.entry.id);
        if(JSON.stringify(draw.entry.questionIds)!==JSON.stringify(base.questionIds)||draw.entry.label!==base.label)fail('Ô đã chọn không khớp danh sách đã vẽ.');
        if(JSON.stringify(draw.pack.map(q=>q.id))!==JSON.stringify(base.questionIds))fail('Gói phải khớp chính xác các câu trên ô đã trúng.');
      }else if(draw.pack[0]?.id!==draw.entry.id)fail('Gói câu không bắt đầu bằng ô đã trúng.');
    }
    if(draw.entry.kind==='event'){
      v3Event(draw.eventOutcome,playerIds);
      if(draw.eventOutcome.id!==draw.entry.eventId||draw.pack.length)fail('Thẻ đang chờ không khớp kết quả.');
      if(exact&&['lucky','choose','teacher'].includes(draw.entry.eventId)&&draw.eventOutcome.choiceMode!=='slots')fail('Thẻ V4 phải chọn nguyên ô nhiệm vụ.');
    }
  }
}
function validateSessionV3(s,classroom,bankIds,snapshot=false){
  record(s,'Phiên V3');id(s.id,'Mã phiên');number(s.round,1,1000000,'Lượt chơi',true);number(s.nextId,1,100000000,'Bộ đếm lượt',true);
  enumeration(s.phase,PHASES,'Giai đoạn V3');v3Settings(s.settings);
  list(s.players,100,'Học sinh trong phiên');unique(s.players.map(p=>p.id),'Học sinh trong phiên');
  const playerIds=new Set(s.players.map(p=>p.id));
  if(playerIds.size!==classroom.students.length||classroom.students.some(p=>!playerIds.has(p.id)))fail('Phiên V3 không khớp danh sách lớp.');
  for(const p of s.players){
    record(p,'Học sinh');id(p.id);text(p.name,200,'Họ tên');number(p.score,0,10000000,'Điểm game');
    enumeration(p.weight,new Set([1,2,3,4,6,8]),'Số vé tên');number(p.remaining,0,2,'Thời hạn nhân bản',true);
    number(p.cooldown,0,100,'Số lượt nghỉ',true);number(p.answered,0,10000000,'Số câu đã trả lời',true);
    for(const key of ['safe','absent','archived','awaitingSafety','onBoard'])boolean(p[key],'Trạng thái '+key);
    if(own(p,'teacherHidden'))boolean(p.teacherHidden,'Giáo viên tạm ẩn tên');
    if(own(p,'present'))boolean(p.present,'Có mặt');
    for(const key of ['revived','shield','substitutionsUsed','replacementsUsed'])number(p[key],0,1,'Giới hạn '+key,true);
    number(p.eligibleFromRound,1,1000001,'Lượt bắt đầu tham gia',true);
    ids(p.creditedQuestionIds,10000,'Câu đã nhận điểm');v3SourceIds(p.creditedSourceIds,'Nguồn đã nhận điểm');
    if(p.weight>1&&p.remaining===0)fail('Nhân bản thiếu thời hạn.');
    if(p.safe&&(p.weight!==1||p.remaining!==0||p.awaitingSafety))fail('Trạng thái an toàn không khớp hiệu ứng.');
  }
  number(s.revivalCount,0,3,'Số lần hồi sinh',true);boolean(s.octUsed,'Lần nhân tám');
  if(own(s,'luckyCycle')){
    const c=record(s.luckyCycle,'Chu kỳ may mắn');
    number(c.normalCompleted,0,3,'Số lượt trả bài đã hoàn thành trong chu kỳ',true);
    boolean(c.bonusDue,'Đã mở lượt may mắn');
    number(c.bonusCompleted,0,1000000,'Số lượt may mắn đã hoàn thành',true);
    if(c.bonusDue&&c.normalCompleted!==3)fail('Chu kỳ may mắn chưa đủ ba lượt trả bài.');
  }
  const tasks=list(s.tasks,1000,'Nhiệm vụ sửa V3');unique(tasks.map(t=>t.id),'Nhiệm vụ sửa V3');
  const waiting=new Set();
  for(const task of tasks){
    record(task,'Nhóm sửa lỗi');id(task.id);if(!playerIds.has(id(task.playerId)))fail('Nhóm sửa lỗi không thuộc học sinh trong lớp.');
    id(task.turnId);ids(task.turnIds,1000,'Các lượt phát sinh');enumeration(task.status,new Set(['pending','complete']),'Tiến độ sửa lỗi');
    boolean(task.requiresRecall,'Kiểm tra lại bằng lời');number(task.createdRound,1,s.round,'Lượt tạo nhiệm vụ',true);
    if(own(task,'completedRound'))number(task.completedRound,task.createdRound,s.round,'Lượt hoàn thành',true);
    const terms=list(task.terms,3,'Từ khóa đang sửa');unique(terms.map(t=>t.id),'Từ khóa đang sửa');
    for(const term of terms){
      record(term,'Từ khóa');id(term.id);text(term.term,240,'Từ mẫu');text(term.key,240,'Khóa từ mẫu');
      if(term.repetitions!==10)fail('Nhiệm vụ V3 phải dùng 10 lần cho mỗi từ khóa.');
      for(const key of ['written','recalled','waiveWriting'])boolean(term[key],'Tiến độ từ khóa');
      ids(term.sourceQuestionIds,500,'Các câu cần nhớ');number(term.round,1,s.round,'Lượt phát sinh từ khóa',true);
      if(term.recalled&&!term.written&&!term.waiveWriting)fail('Từ khóa chưa hoàn thành bước viết hoặc đổi cách ôn.');
    }
    list(task.reviewTerms,1000,'Từ cần ôn thêm').forEach(term=>{record(term,'Từ cần ôn');text(term.term,240,'Từ cần ôn');ids(term.sourceQuestionIds,500,'Câu cần ôn');});
    if(task.status==='complete'&&(task.requiresRecall||terms.some(t=>!t.recalled)))fail('Nhiệm vụ còn thiếu kiểm tra nhớ lại.');
    if(task.status==='pending'){if(waiting.has(task.playerId))fail('Mỗi học sinh chỉ có một nhóm sửa đang chờ.');waiting.add(task.playerId);}
  }
  for(const p of s.players){if(p.awaitingSafety&&!waiting.has(p.id))fail('Trạng thái chờ sửa thiếu nhiệm vụ.');}
  if(s.turn!==null){
    const turn=record(s.turn,'Lượt đang chơi');id(turn.id);number(turn.round,1,s.round,'Số lượt đã chốt',true);v3Settings(turn.settings);
    const maxPack=['slots','templates'].includes(turn.settings.taskMode)?10:3;
    if(own(turn,'assessmentContext'))v5AssessmentContext(turn.assessmentContext);
    if(own(turn,'templateSnapshot')){
      const snap=record(turn.templateSnapshot,'Nguồn đã chốt cho cả lượt');list(snap.questions,500,'Câu nguồn của lượt').forEach(question);unique(snap.questions.map(q=>q.id),'Nguồn đã chốt cho cả lượt');v5Templates(snap.taskTemplates,'Mẫu gói đã chốt cho cả lượt');
    }
    enumeration(turn.mode,new Set(['single','twins']),'Kiểu lượt');boolean(turn.eventUsed,'Biến cố đã dùng');
    if(own(turn,'bonusRound'))boolean(turn.bonusRound,'Lượt may mắn đang chơi');
    const participants=list(turn.participants,2,'Người trong lượt',1);unique(participants.map(p=>p.playerId),'Người trong lượt');
    ids(turn.participantIds,2,'Mã người trong lượt');
    if(turn.participantIds.length!==participants.length||participants.some(p=>!turn.participantIds.includes(p.playerId)))fail('Danh sách người trong lượt không khớp.');
    if(!participants.some(p=>p.playerId===turn.activeParticipantId))fail('Người đang làm bài không nằm trong lượt.');
    for(const p of participants){
      record(p,'Người nhận nhiệm vụ');id(p.id);if(!playerIds.has(id(p.playerId)))fail('Người nhận nhiệm vụ không thuộc lớp.');
      if(p.originalPlayerId!==null&&!playerIds.has(id(p.originalPlayerId)))fail('Chủ lượt làm thay không hợp lệ.');
      enumeration(p.status,new Set(['waiting','assigned','answering','graded']),'Tiến độ người chơi');
      list(p.pack,maxPack,'Gói của học sinh').forEach(question);unique(p.pack.map(q=>q.id),'Gói của học sinh');unique(p.pack.map(v4SourceKey),'Nguồn trong gói của học sinh');
      const grades=list(p.grades,p.pack.length,'Các câu đã chấm');unique(grades.map(g=>g.questionId),'Các câu đã chấm');
      for(const grade of grades){
        record(grade,'Kết quả câu');id(grade.questionId);boolean(grade.correct,'Đúng sai');if(!p.pack.some(q=>q.id===grade.questionId))fail('Kết quả chấm nằm ngoài gói.');if(grade.operationId!==null&&grade.operationId!==undefined)text(grade.operationId,1000,'Mã chấm');if(own(grade,'revised'))boolean(grade.revised,'Đã sửa đáp án');
        if(own(grade,'earnedPoints')||own(grade,'maxPoints')){
          number(grade.maxPoints,0.000000001,100,'Điểm tối đa nguồn');number(grade.earnedPoints,0,grade.maxPoints,'Điểm đạt được');
          if(grade.correct!==(Math.abs(grade.earnedPoints-grade.maxPoints)<1e-8))fail('Trạng thái câu đúng không khớp điểm thành phần.');
          if(own(grade,'criteria')){
            const items=list(grade.criteria,26,'Các tiêu chí đã chấm',1);unique(items.map(c=>c.id),'Tiêu chí đã chấm');
            for(const item of items){record(item,'Điểm tiêu chí');text(item.id,100,'Mã tiêu chí');text(item.label,300,'Tên tiêu chí',true);number(item.max,0.000000001,grade.maxPoints,'Điểm tối đa tiêu chí');number(item.earned,0,item.max,'Điểm tiêu chí');}
            if(Math.abs(items.reduce((sum,c)=>sum+c.max,0)-grade.maxPoints)>1e-8||Math.abs(items.reduce((sum,c)=>sum+c.earned,0)-grade.earnedPoints)>1e-8)fail('Tổng điểm tiêu chí không khớp nguồn.');
          }
        }else if(own(grade,'criteria'))fail('Tiêu chí chấm thiếu tổng điểm nguồn.');
      }
      number(p.questionIndex,0,p.pack.length,'Câu đang làm',true);
      const effects=record(p.effects,'Thẻ của người chơi');number(effects.multiplier,1,8,'Hệ số mới',true);number(effects.extraSeconds,0,15,'Giây thêm',true);
      for(const key of ['swapAvailable','swapUsed','retryAvailable','retryUsed','hintAvailable','hintUsed','requireExplanation'])boolean(effects[key],'Hiệu lực thẻ');
      text(effects.hintText,160,'Gợi ý',true);
      if(p.event!==null){
        v3Event(p.event,playerIds);
        if(['slots','templates'].includes(turn.settings.taskMode)&&['lucky','choose','teacher'].includes(p.event.id)&&p.event.choiceMode!=='slots')fail('Thẻ chọn bài phải chọn nguyên ô nhiệm vụ.');
      }
      if(own(p,'assignedSlot')){
        const slot=record(p.assignedSlot,'Ô đã giao');id(slot.id,'Mã ô đã giao');text(slot.label,300,'Nhãn ô đã giao');
        ids(slot.questionIds,10,'Các câu đã công bố');
        if(!effects.swapUsed&&JSON.stringify(slot.questionIds)!==JSON.stringify(p.pack.map(q=>q.id)))fail('Gói của học sinh đã thay đổi so với ô công bố.');
        if(effects.swapUsed){
          const change=record(p.changedByCard,'Quyền đổi câu đã dùng');
          if(change.eventId!=='swap'||!slot.questionIds.includes(change.previousQuestionId)||!p.pack.some(q=>q.id===change.replacementQuestionId)||p.pack.length!==slot.questionIds.length)fail('Danh sách đổi câu không khớp quyền đã dùng.');
          const expected=slot.questionIds.map(qid=>qid===change.previousQuestionId?change.replacementQuestionId:qid);
          if(JSON.stringify(expected)!==JSON.stringify(p.pack.map(q=>q.id)))fail('Thẻ Đổi câu chỉ được thay đúng một câu đã công bố.');
        }
      }
      if(p.result!==null){
        const result=record(p.result,'Kết quả riêng');number(result.total,1,maxPack,'Tổng nhiệm vụ',true);number(result.correct,0,result.total,'Số nhiệm vụ đúng',true);
        if(result.total!==p.pack.length||result.correct!==grades.filter(g=>g.correct).length||grades.length!==p.pack.length)fail('Kết quả riêng không khớp các câu đã chấm.');
        const earnedPoints=turn.settings.taskMode==='templates'?grades.reduce((sum,g)=>sum+(g.earnedPoints??(g.correct?1:0)),0):result.correct,maxPoints=turn.settings.taskMode==='templates'?grades.reduce((sum,g)=>sum+(g.maxPoints??1),0):result.total;
        if(own(result,'earnedPoints')||own(result,'maxPoints')){
          number(result.earnedPoints,0,maxPoints,'Tổng điểm đạt');number(result.maxPoints,0.000000001,1000,'Tổng điểm tối đa');number(result.safetyRatio,0,1,'Tỷ lệ hoàn thành');
          if(Math.abs(result.earnedPoints-earnedPoints)>1e-8||Math.abs(result.maxPoints-maxPoints)>1e-8||Math.abs(result.safetyRatio-earnedPoints/maxPoints)>1e-8)fail('Tỷ lệ hoàn thành không khớp điểm thành phần.');
        }
        boolean(result.passed,'Đạt lượt');if(result.passed!==(earnedPoints/maxPoints>turn.settings.passThreshold))fail('Ngưỡng đạt không khớp kết quả.');
        for(const key of ['safe','awaitingCorrection','shieldUsed','cloneApplied'])boolean(result[key],'Hệ quả lượt');
        number(result.scoreBefore,0,10000000,'Điểm trước');number(result.scoreAfter,0,10000000,'Điểm sau');number(result.reward,0,maxPack*2,'Điểm thưởng',true);number(result.deduction,0,3,'Điểm trừ');number(result.delta,-3,maxPack*2,'Chênh lệch điểm');
        if(result.scoreAfter-result.scoreBefore!==result.delta||result.reward-result.deduction!==result.delta)fail('Điểm của lượt không nhất quán.');
        if(result.safe&&!result.passed)fail('Kết quả an toàn thiếu điều kiện học bài.');
      }
      if(p.status==='graded'&&!p.result)fail('Người đã chấm thiếu kết quả riêng.');
      if(p.result&&p.status!=='graded')fail('Kết quả riêng không khớp tiến độ.');
    }
    if(['slots','templates'].includes(turn.settings.taskMode)&&!turn.settings.allowSharedQuestion){
      const sourceIds=participants.flatMap(p=>p.pack.map(v4SourceKey));
      unique(sourceIds,'Nguồn câu của hai bạn khi chưa cho phép dùng chung');
    }
  }else if(s.phase!=='idle')fail('Giai đoạn V3 thiếu lượt chơi.');
  if(s.pendingDraw!==null){if(snapshot)fail('Bản hoàn tác không được giữ một lượt chưa chốt.');v3Draw(s.pendingDraw,playerIds,bankIds,s.turn?.settings.taskMode||s.settings.taskMode||'legacy');if(s.pendingDraw.kind==='names'&&s.turn!==null)fail('Lượt tên đang chờ đã có người nhận nhiệm vụ.');}
  if(s.lastDraw!==null){record(s.lastDraw,'Kết quả vừa công bố');id(s.lastDraw.id);enumeration(s.lastDraw.kind,new Set(['names','questions']),'Vòng vừa công bố');}
  record(s.questionStats,'Thống kê câu');
  for(const item of Object.values(s.questionStats)){record(item,'Lượt ôn câu');for(const key of ['asked','completed','correct','wrong','lastRound'])number(item[key],0,10000000,'Thống kê '+key,true);}
  list(s.log,250,'Nhật ký V3').forEach(entry=>{record(entry,'Nhật ký');if(own(entry,'id'))id(entry.id);if(own(entry,'round'))number(entry.round,1,1000000,'Lượt trong nhật ký',true);});
  list(s.history,snapshot?0:30,'Hoàn tác V3').forEach(entry=>{record(entry,'Bản hoàn tác');id(entry.id);if(entry.snapshot?.rulesVersion!==3)fail('Bản hoàn tác V3 sai phiên bản.');validateSessionV3(entry.snapshot,classroom,bankIds,true);});
}

function validateSession(s, classroom, bankIds, snapshot = false) {
  record(s, 'Lượt chơi của lớp');
  if(s.rulesVersion===3){validateSessionV3(s,classroom,bankIds,snapshot);return;}
  list(s.players, 100, 'Học sinh trong lượt chơi');
  s.players.forEach(validatePlayer);
  const playerIds = new Set(s.players.map(player => player.id));
  unique(s.players.map(player => player.id), 'Học sinh trong lượt chơi');
  if (playerIds.size !== classroom.students.length || classroom.students.some(student => !playerIds.has(student.id))) fail('Lượt chơi không khớp danh sách lớp.');
  enumeration(s.phase, PHASES, 'Giai đoạn lượt chơi');
  number(s.round, 1, 1000000, 'Số lượt chơi', true);
  if (s.selectedId !== null && (!playerIds.has(id(s.selectedId)))) fail('Học sinh được chọn không thuộc lớp.');
  if (s.phase !== 'idle' && s.selectedId === null) fail('Lượt chơi đang thiếu học sinh được chọn.');
  list(s.queue, 3, 'Gói câu hỏi').forEach(question);
  unique(s.queue.map(q => q.id), 'Gói câu hỏi');
  list(s.grades, 3, 'Kết quả từng câu').forEach(value => {
    if (value !== 0 && value !== 1) fail('Kết quả câu trả lời không hợp lệ.');
  });
  number(s.questionIndex, 0, 3, 'Vị trí câu hỏi', true);
  if (s.phase === 'question' && (!s.queue.length || s.questionIndex >= s.queue.length || s.grades.length !== s.questionIndex)) fail('Tiến độ trả lời câu hỏi không hợp lệ.');
  if (s.phase === 'packReveal' && (!s.queue.length || s.questionIndex !== 0 || s.grades.length)) fail('Gói công bố phải được giữ nguyên trước khi bắt đầu trả lời.');
  if (s.phase === 'nameReveal' && (s.queue.length || s.questionIndex !== 0 || s.grades.length)) fail('Công bố tên chưa được bắt đầu gói câu hỏi.');
  optional(s, 'multiplier', 1, value => number(value, 1, 8, 'Hệ số lượt chơi', true));
  optional(s, 'repair', false, value => boolean(value, 'Nhiệm vụ sửa lỗi'));
  optional(s, 'waiveWrongPenalty', false, value => boolean(value, 'Miễn trừ điểm sai'));
  optional(s, 'showAnswer', false, value => boolean(value, 'Trạng thái đáp án'));
  optional(s, 'octUsed', false, value => boolean(value, 'Trạng thái nhân tám'));
  optional(s, 'revivalCount', 0, value => number(value, 0, 3, 'Số lượt hồi sinh', true));
  optional(s, 'event', null, value => { if (value !== null) event(value); });
  optional(s, 'eventMessage', '', value => text(value, 3000, 'Thông báo biến cố', true));
  optional(s, 'choiceId', null, value => { if (value !== null) id(value, 'Câu tự chọn'); });
  optional(s, 'lastDraw', null, value => {
    if (value === null) return;
    record(value, 'Kết quả quay gần nhất');
    id(value.id, 'Mã kết quả quay');
    enumeration(value.kind, new Set(['names', 'questions']), 'Loại kết quả quay');
    number(value.poolSize, 0, 800, 'Số mục trong tập đã quay', true);
    const entry = record(value.entry, 'Mục được chọn');
    id(entry.id, 'Mã mục được chọn');
    text(entry.label, 300, 'Nhãn mục được chọn');
    number(entry.weight, 0.000000001, 100, 'Trọng số mục được chọn');
    if (value.kind === 'names' && !playerIds.has(id(entry.playerId))) fail('Kết quả quay tên không thuộc lớp.');
  });
  if (s.phase === 'event' && s.event === null) fail('Lượt chơi đang thiếu biến cố.');
  optional(s, 'result', null, value => {
    if (value === null) return;
    record(value, 'Kết quả lượt chơi');
    if (own(value, 'lucky')) boolean(value.lucky, 'Kết quả may mắn');
    if (value.lucky !== true) {
      number(value.total, 1, 3, 'Số câu đã trả lời', true);
      number(value.correct, 0, value.total, 'Số câu đúng', true);
      number(value.delta, -100, 100, 'Điểm của lượt');
      boolean(value.safe, 'Kết quả an toàn');
      if (value.safe !== (value.correct / value.total > .5)) fail('Kết quả an toàn không khớp số câu đúng.');
    }
    for (const key of ['repairNeeded', 'repairDone']) if (own(value, key)) boolean(value[key], 'Trạng thái sửa lỗi');
  });
  if (s.phase === 'result' && s.result === null) fail('Lượt chơi đang thiếu kết quả.');
  optional(s, 'tasks', [], value => {
    list(value, 1000, 'Nhiệm vụ sửa lỗi');
    for (const task of value) {
      record(task, 'Nhiệm vụ');
      id(task.id, 'Mã nhiệm vụ');
      if (!playerIds.has(id(task.playerId))) fail('Nhiệm vụ không khớp học sinh trong lớp.');
      text(task.title, 300, 'Tên nhiệm vụ');
      ids(task.questionIds, 3, 'Các câu cần sửa');
      enumeration(task.status, new Set(['pending', 'done', 'waived']), 'Trạng thái nhiệm vụ');
      number(task.createdRound, 1, s.round, 'Lượt tạo nhiệm vụ', true);
      if (task.awarded !== 0 && task.awarded !== 1) fail('Điểm thưởng nhiệm vụ không hợp lệ.');
      if (task.status !== 'done' && task.awarded !== 0) fail('Nhiệm vụ chưa hoàn thành không được nhận điểm.');
      if (own(task, 'completedAt') && task.completedAt !== null) date(task.completedAt, 'Thời điểm hoàn thành');
    }
    unique(value.map(task => task.id), 'Nhiệm vụ');
  });
  optional(s, 'log', [], value => {
    list(value, 100, 'Lịch sử hiển thị');
    for (const entry of value) {
      record(entry, 'Dòng lịch sử');
      number(entry.round, 1, 1000000, 'Lượt trong lịch sử', true);
      text(entry.name, 200, 'Tên trong lịch sử', true);
      text(entry.text, 3000, 'Nội dung lịch sử', true);
      if (own(entry, 'time')) date(entry.time, 'Thời điểm lịch sử');
    }
  });
  optional(s, 'pendingDraw', null, value => {
    if (value !== null) {
      if (snapshot) fail('Bản hoàn tác không được chứa lượt quay chưa hoàn tất.');
      pendingDraw(value, s, playerIds, bankIds);
    }
  });
  optional(s, 'history', [], value => {
    list(value, snapshot ? 0 : 12, 'Các lượt hoàn tác');
    value.forEach(previous => validateSession(previous, classroom, bankIds, true));
  });
}

export function validateState(input) {
  let state = cloneJSON(input);
  record(state, 'Bản sao');
  if (own(state, 'format')) {
    if (state.format !== 'vong-quay-lop-hoc' || state.version !== 1) fail('Tệp không phải bản sao được hỗ trợ của trò chơi.');
    state = record(state.data, 'Dữ liệu bản sao');
  }
  if (state.version !== 1) fail('Phiên bản dữ liệu chưa được hỗ trợ.');
  list(state.classes, 100, 'Danh sách lớp', 1);
  for (const classroom of state.classes) {
    record(classroom, 'Lớp học');
    id(classroom.id, 'Mã lớp');
    text(classroom.name, 200, 'Tên lớp');
    list(classroom.students, 100, 'Danh sách học sinh');
    for (const student of classroom.students) {
      record(student, 'Học sinh');
      id(student.id, 'Mã học sinh');
      text(student.name, 200, 'Tên học sinh');
      if (own(student, 'archived')) boolean(student.archived, 'Trạng thái ngừng tham gia');
      if (own(student, 'present')) boolean(student.present, 'Trạng thái có mặt');
    }
    unique(classroom.students.map(student => student.id), 'Học sinh trong lớp');
    if (own(classroom, 'isDemo')) boolean(classroom.isDemo, 'Trạng thái lớp mẫu');
  }
  unique(state.classes.map(classroom => classroom.id), 'Lớp học');
  list(state.decks, 100, 'Các bộ câu hỏi', 1);
  for (const deck of state.decks) {
    record(deck, 'Bộ câu hỏi');
    id(deck.id, 'Mã bộ câu hỏi');
    text(deck.title, 300, 'Tên bộ câu hỏi');
    list(deck.questions, 500, 'Câu hỏi trong bộ').forEach((q, index) => { question(q, index); if (!own(q, 'deckId')) q.deckId = deck.id; });
    unique(deck.questions.map(q => q.id), 'Câu hỏi trong bộ');
    if(own(deck,'wheelSlots')){
      const slots=list(deck.wheelSlots,250,'Các ô nhiệm vụ tùy chỉnh'),byId=new Map(deck.questions.map(q=>[q.id,q]));
      for(const slot of slots){
        record(slot,'Ô nhiệm vụ');id(slot.id,'Mã ô nhiệm vụ');
        if(slot.id.length>190)fail('Mã ô nhiệm vụ quá dài.');
        ids(slot.questionIds,10,'Các câu trong ô nhiệm vụ');
        if(!slot.questionIds.length)fail('Ô nhiệm vụ cần ít nhất một câu.');
        optional(slot,'label','',value=>text(value,300,'Tên ô nhiệm vụ',true));
        optional(slot,'enabled',true,value=>boolean(value,'Trạng thái ô nhiệm vụ'));
        optional(slot,'weight',1,value=>number(value,0.000000001,100,'Trọng số ô nhiệm vụ'));
        // A deleted/out-of-scope question leaves a reviewable disabled slot in
        // the editor. It must not make an otherwise intact backup unreadable.
        if(slot.questionIds.every(value=>byId.has(value)))unique(slot.questionIds.map(value=>v4SourceKey(byId.get(value))),'Nguồn câu trong ô nhiệm vụ');
      }
      unique(slots.map(slot=>slot.id),'Mã ô nhiệm vụ');
    }
    if(own(deck,'taskTemplates'))v5Templates(deck.taskTemplates);
    if(own(deck,'pendingTaskTemplates'))v5Templates(deck.pendingTaskTemplates,'Mẫu sẽ áp dụng ở lượt sau');
    if(own(deck,'v5WorksheetPending'))boolean(deck.v5WorksheetPending,'Phiếu chờ ghép');
    optional(deck, 'warnings', [], value => strings(value, 500, 3000, 'Ghi chú bộ câu hỏi'));
    if (own(deck, 'filename')) text(deck.filename, 500, 'Tên tệp', true);
    if (own(deck, 'pages')) number(deck.pages, 1, 10000, 'Số trang', true);
    if (own(deck, 'isSample')) boolean(deck.isSample, 'Trạng thái đề mẫu');
    if (own(deck, 'isReference')) boolean(deck.isReference, 'Trạng thái bộ số câu');
    if (own(deck, 'mode')) enumeration(deck.mode, new Set(['reference-only', 'full-content']), 'Chế độ nội dung đề');
    if (own(deck, 'createdAt')) number(deck.createdAt, 0, 8640000000000000, 'Thời điểm tạo');
  }
  unique(state.decks.map(deck => deck.id), 'Bộ câu hỏi');
  optional(state, 'selectedClassId', state.classes[0].id, value => id(value, 'Lớp đã chọn'));
  optional(state, 'selectedDeckId', state.decks[0].id, value => id(value, 'Bộ câu hỏi đã chọn'));
  if (!state.classes.some(classroom => classroom.id === state.selectedClassId)) fail('Lớp đã chọn không còn trong bản sao.');
  const selectedDeck = state.decks.find(deck => deck.id === state.selectedDeckId);
  if (!selectedDeck) fail('Bộ câu hỏi đã chọn không còn trong bản sao.');
  record(state.settings, 'Cài đặt');
  optional(state.settings, 'subject', 'all', value => enumeration(value, new Set(['all', ...SUBJECTS]), 'Bộ lọc môn'));
  optional(state.settings, 'type', 'all', value => enumeration(value, new Set(['all', ...TYPES]), 'Bộ lọc dạng câu'));
  optional(state.settings, 'section', 'all', value => text(value, 800, 'Bộ lọc phần'));
  optional(state.settings, 'packSize', 1, value => number(value, 1, 3, 'Số câu mỗi lượt', true));
  if(own(state.settings,'taskMode'))enumeration(state.settings.taskMode,new Set(['legacy','slots','templates']),'Chế độ ô nhiệm vụ');
  if(own(state.settings,'eventShare'))number(state.settings.eventShare,0,.8,'Tỷ lệ biến cố');
  if(own(state.settings,'eventPreset'))enumeration(state.settings.eventPreset,new Set(['compact','all']),'Bộ thẻ');
  if(own(state.settings,'tvMax'))boolean(state.settings.tvMax,'Vòng TV tối đa');
  if(own(state.settings,'v5DefaultsVersion'))number(state.settings.v5DefaultsVersion,0,100,'Phiên bản cấu hình V5',true);
  if(own(state.settings,'pendingFilters')){
    const pending=record(state.settings.pendingFilters,'Bộ lọc chờ lượt sau');
    enumeration(pending.subject,new Set(['all',...SUBJECTS]),'Môn chờ lượt sau');enumeration(pending.type,new Set(['all',...TYPES]),'Dạng chờ lượt sau');text(pending.section,800,'Phần chờ lượt sau');
  }
  optional(state.settings, 'events', true, value => boolean(value, 'Cài đặt biến cố'));
  optional(state.settings, 'sound', true, value => boolean(value, 'Cài đặt âm thanh'));
  optional(state.settings, 'tv', true, value => boolean(value, 'Chế độ TV'));
  optional(state.settings, 'tvPresetVersion', 0, value => number(value, 0, 5, 'Cấu hình TV', true));
  optional(state.settings, 'textSize', 'large', value => enumeration(value, new Set(['large', 'very-large']), 'Cỡ chữ'));
  const reducedMotion = typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  optional(state.settings, 'motion', reducedMotion ? 'reduced' : 'full', value => enumeration(value, new Set(['full', 'light', 'reduced']), 'Mức hiệu ứng'));
  optional(state.settings, 'spinSpeed', 'normal', value => enumeration(value, new Set(['fast', 'normal', 'cinematic']), 'Nhịp quay'));
  for(const key of ['boardMode','mixedPack','prioritizeUnseen'])if(own(state.settings,key))boolean(state.settings[key],'Cài đặt '+key);
  for(const key of ['musicVolume','sfxVolume','masterVolume'])if(own(state.settings,key))number(state.settings[key],0,100,'Âm lượng');
  if(own(state.settings,'v3PackSize'))number(state.settings.v3PackSize,1,3,'Số nhiệm vụ V3',true);
  if(own(state.settings,'nameMode'))enumeration(state.settings.nameMode,new Set(['single','twins']),'Chế độ gọi tên');
  if(own(state.settings,'questionPreset'))enumeration(state.settings.questionPreset,new Set(['study','dramatic','uniform']),'Phân bố câu hỏi');
  if(own(state.settings,'timerSeconds'))number(state.settings.timerSeconds,0,3600,'Thời gian chuẩn bị',true);
  if(own(state.settings,'questionCooldown'))number(state.settings.questionCooldown,0,100,'Lượt nghỉ câu',true);
  record(state.sessions, 'Các lượt chơi');
  const classMap = new Map(state.classes.map(classroom => [classroom.id, classroom]));
  const bankIds = new Set(selectedDeck.questions.map(q => q.id));
  const allBankIds = new Set(state.decks.flatMap(deck=>deck.questions.map(q=>q.id)));
  for (const [classId, session] of Object.entries(state.sessions)) {
    if (!classMap.has(classId)) fail('Có lượt chơi không thuộc lớp nào trong bản sao.');
    validateSession(session, classMap.get(classId), session.rulesVersion===3?allBankIds:bankIds);
  }
  if(own(state,'kttx'))state.kttx=validateAssessmentBook(state.kttx);
  return state;
}
