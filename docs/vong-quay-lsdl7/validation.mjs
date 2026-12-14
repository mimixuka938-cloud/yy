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
  text(q.prompt, 30000, 'Nội dung câu hỏi');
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

function validateSession(s, classroom, bankIds, snapshot = false) {
  record(s, 'Lượt chơi của lớp');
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
    optional(deck, 'warnings', [], value => strings(value, 500, 3000, 'Ghi chú bộ câu hỏi'));
    if (own(deck, 'filename')) text(deck.filename, 500, 'Tên tệp', true);
    if (own(deck, 'pages')) number(deck.pages, 1, 10000, 'Số trang', true);
    if (own(deck, 'isSample')) boolean(deck.isSample, 'Trạng thái đề mẫu');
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
  optional(state.settings, 'events', true, value => boolean(value, 'Cài đặt biến cố'));
  optional(state.settings, 'sound', true, value => boolean(value, 'Cài đặt âm thanh'));
  optional(state.settings, 'tv', true, value => boolean(value, 'Chế độ TV'));
  optional(state.settings, 'tvPresetVersion', 0, value => number(value, 0, 1, 'Cấu hình TV', true));
  optional(state.settings, 'textSize', 'large', value => enumeration(value, new Set(['large', 'very-large']), 'Cỡ chữ'));
  const reducedMotion = typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  optional(state.settings, 'motion', reducedMotion ? 'reduced' : 'full', value => enumeration(value, new Set(['full', 'light', 'reduced']), 'Mức hiệu ứng'));
  optional(state.settings, 'spinSpeed', 'normal', value => enumeration(value, new Set(['fast', 'normal', 'cinematic']), 'Nhịp quay'));
  record(state.sessions, 'Các lượt chơi');
  const classMap = new Map(state.classes.map(classroom => [classroom.id, classroom]));
  const bankIds = new Set(selectedDeck.questions.map(q => q.id));
  for (const [classId, session] of Object.entries(state.sessions)) {
    if (!classMap.has(classId)) fail('Có lượt chơi không thuộc lớp nào trong bản sao.');
    validateSession(session, classMap.get(classId), bankIds);
  }
  return state;
}
