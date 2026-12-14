/**
 * Pure roster and game-state helpers. No DOM, storage or network access.
 *
 * parseRoster duplicates contain zero-based indices into names. TSV metadata:
 * columns: [{index, label, sample}], selectedColumn: number | number[] | null.
 * An array selection combines adjacent surname/given-name columns.
 */

let uidCounter = 0;

const FULL_NAME_HEADERS = new Set([
  'ho va ten', 'ho ten', 'hoten', 'ho va ten hoc sinh', 'ho ten hoc sinh',
  'ten hoc sinh', 'full name', 'fullname', 'student name', 'name',
]);
const FAMILY_HEADERS = new Set([
  'ho', 'ho dem', 'ho lot', 'ho va ten dem', 'ho va ten lot', 'surname', 'last name', 'family name',
]);
const GIVEN_HEADERS = new Set(['ten', 'ten goi', 'given name', 'first name']);
const ORDINAL_HEADERS = new Set(['stt', 'so thu tu', 'tt', 'no', 'number']);

function assertArray(value, label) {
  if (!Array.isArray(value)) throw new TypeError(label + ' phải là một mảng.');
}

function finiteNumber(value, label, minimum = -Infinity) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(label + ' phải là số hữu hạn.');
  }
  if (value < minimum) throw new RangeError(label + ' không hợp lệ.');
  return value;
}

function nonnegative(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, value)
    : fallback;
}

function cleanCell(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\uFEFF/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/gu, ' ')
    .trim();
}

function headerKey(value) {
  return cleanCell(value)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function cleanName(value) {
  return cleanCell(value)
    .replace(/^(?:[•●▪‣]\s*|[-*]\s+|\(\s*\d{1,4}\s*\)\s*|\d{1,4}\s*[.)]\s*|\d{1,4}\s*[-:]\s+|\d{1,4}\s+(?=\p{L}))/u, '')
    .trim();
}

function detectNameColumns(row) {
  const keys = row.map(headerKey);
  const full = keys.findIndex(key => FULL_NAME_HEADERS.has(key));
  if (full >= 0) return [full];
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (FAMILY_HEADERS.has(keys[i]) && GIVEN_HEADERS.has(keys[i + 1])) {
      return [i, i + 1];
    }
  }
  const given = keys.findIndex(key => GIVEN_HEADERS.has(key));
  return given >= 0 ? [given] : null;
}

function parseTSV(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
    } else if (char === '"' && value === '') {
      quoted = true;
    } else if (char === '\t') {
      row.push(value);
      value = '';
    } else if (char === '\n') {
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else {
      value += char;
    }
  }
  row.push(value);
  rows.push(row);
  const kept = rows.map((cells, index) => ({cells, sourceRow: index + 1})).filter(row => row.cells.some(cell => cleanCell(cell)));
  return { rows: kept.map(row => row.cells), sourceRows: kept.map(row => row.sourceRow), unclosedQuote: quoted };
}

function guessSplitNameColumns(rows, width) {
  // The confirmed classroom format is surname/middle names + given name.
  // Numeric ordinals and empty columns do not become part of a student's name.
  const textual = [];
  for (let index = 0; index < width; index += 1) {
    const values = rows.map(row => cleanCell(row[index])).filter(Boolean);
    if (values.every(value => /\p{L}/u.test(value) && !/\d/u.test(value))) textual.push(index);
  }
  return textual.length === 2 && textual[1] === textual[0] + 1 ? textual : null;
}

function normalizeSelection(column, width) {
  const values = Array.isArray(column) ? column : [column];
  if (values.length === 0) throw new RangeError('Cần chọn ít nhất một cột tên.');
  return [...new Set(values.map(value => {
    const index = typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : value;
    if (!Number.isInteger(index) || index < 0 || index >= width) {
      throw new RangeError('Cột tên được chọn không tồn tại.');
    }
    return index;
  }))];
}

function guessNameColumn(rows, width) {
  let bestIndex = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < width; i += 1) {
    const values = rows.map(row => cleanCell(row[i])).filter(Boolean);
    if (!values.length) continue;
    const score = values.reduce((sum, value) => {
      if (!/\p{L}/u.test(value)) return sum - 5;
      const wordCount = value.split(/\s+/u).length;
      return sum + Math.min(4, wordCount) + (/\d/u.test(value) ? -3 : 1);
    }, 0) / values.length;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = i;
    }
  }
  return bestIndex;
}

/**
 * Parse one name per line or an Excel TSV range.
 * column may be an index, an array of indices to combine, or null for detection.
 * Duplicate names are retained; matching is NFC + whitespace + Vietnamese case.
 */
export function parseRoster(text, { column = null } = {}) {
  if (typeof text !== 'string') throw new TypeError('Danh sách phải là văn bản.');
  const normalized = text.normalize('NFC').replace(/\uFEFF/g, '').replace(/\r\n?/g, '\n');
  const warnings = [];
  let rawNames = [];
  let sourceRows = [];
  let sourceCells = [];
  let nameParts = [];
  let metadata = {};

  if (normalized.includes('\t')) {
    const parsed = parseTSV(normalized);
    const rows = parsed.rows;
    if (!rows.length) return { names: [], duplicates: [], warnings };
    const width = Math.max(...rows.map(row => row.length));
    let headerIndex = -1;
    let detected = null;
    for (let i = 0; i < Math.min(rows.length, 5); i += 1) {
      const nameColumns = detectNameColumns(rows[i]);
      if (nameColumns) {
        headerIndex = i;
        detected = nameColumns;
        break;
      }
    }
    if (headerIndex < 0 && rows[0].some(cell => ORDINAL_HEADERS.has(headerKey(cell)))) {
      headerIndex = 0;
    }
    const header = headerIndex >= 0 ? rows[headerIndex] : null;
    const data = rows.slice(headerIndex + 1);
    const splitGuess = !detected ? guessSplitNameColumns(data, width) : null;
    const selected = column !== null
      ? normalizeSelection(column, width)
      : detected || splitGuess || [guessNameColumn(data, width)];
    if (column === null && !detected && !splitGuess && width > 1) {
      warnings.push('Chưa nhận diện rõ cột họ tên; đang dùng cột ' + (selected[0] + 1) + '. Hãy kiểm tra bản xem trước.');
    }
    if (headerIndex > 0) {
      warnings.push('Đã bỏ ' + headerIndex + ' dòng trước tiêu đề danh sách.');
    }
    if (parsed.unclosedQuote) {
      warnings.push('Dữ liệu có dấu ngoặc kép chưa đóng; hãy kiểm tra danh sách.');
    }
    metadata = {
      columns: Array.from({ length: width }, (_, index) => ({
        index,
        label: cleanCell(header?.[index]) || 'Cột ' + (index + 1),
        sample: data.slice(0, 3).map(row => cleanCell(row[index])).filter(Boolean).join(' · '),
      })),
      selectedColumn: selected.length === 1 ? selected[0] : selected,
      combinedColumns: selected.length > 1,
      headerDetected: headerIndex >= 0,
    };
    rawNames = data.map(row => selected.map(index => row[index] ?? '').join(' '));
    nameParts = data.map(row => selected.map(index => cleanCell(row[index])));
    sourceCells = data.map(row => row.map(cleanCell));
    sourceRows = parsed.sourceRows.slice(headerIndex + 1);
  } else {
    if (column !== null) normalizeSelection(column, 1);
    rawNames = normalized.split('\n');
    nameParts = rawNames.map(value => [cleanCell(value)]);
    sourceCells = nameParts;
    sourceRows = rawNames.map((_, index) => index + 1);
  }

  const names = [];
  const previewRows = [];
  let hasBlockingIssues = false;
  let skipped = 0;
  let longNames = 0;
  for (const [rawIndex, raw] of rawNames.entries()) {
    if (!cleanCell(raw)) continue;
    const name = cleanName(raw);
    const key = headerKey(name);
    if (FULL_NAME_HEADERS.has(key) || ORDINAL_HEADERS.has(key) || /^stt (?:ho va ten|ho ten)$/u.test(key)) continue;
    if (!name || !/\p{L}/u.test(name)) {
      skipped += 1;
      continue;
    }
    if (Array.from(name).length > 100) longNames += 1;
    const parts = nameParts[rawIndex] || [name];
    const incomplete = parts.length > 1 && parts.some(part => !part);
    const issues = [];
    if (incomplete) issues.push('Thiếu một ô họ đệm hoặc tên; kiểm tra đúng hàng này.');
    if (name.length > 200) issues.push('Tên dài hơn 200 ký tự; cần sửa trước khi lưu.');
    if (issues.length) hasBlockingIssues = true;
    previewRows.push({sourceRow:sourceRows[rawIndex],sourceLine:sourceRows[rawIndex],index:names.length,name,cells:sourceCells[rawIndex],parts,family:parts.length>1?parts[0]:'',given:parts.length>1?parts.slice(1).join(' '):'',incomplete,issues});
    names.push(name);
  }
  if (skipped) warnings.push('Đã bỏ ' + skipped + ' dòng không có tên hợp lệ.');
  if (longNames) warnings.push('Có ' + longNames + ' tên dài hơn 100 ký tự; hãy kiểm tra dữ liệu dán.');
  const missing = previewRows.filter(row => row.incomplete);
  if (missing.length) warnings.push('Có ' + missing.length + ' hàng thiếu họ đệm hoặc tên: dòng ' + missing.map(row => row.sourceRow).join(', ') + '. Cần sửa trước khi lưu.');

  const groups = new Map();
  names.forEach((name, index) => {
    const key = name.toLocaleLowerCase('vi').normalize('NFC');
    if (!groups.has(key)) groups.set(key, { name, count: 0, indices: [] });
    const group = groups.get(key);
    group.count += 1;
    group.indices.push(index);
  });
  const duplicates = [...groups.values()].filter(group => group.count > 1);
  if (duplicates.length) {
    warnings.push('Có ' + duplicates.length + ' tên trùng. Tất cả học sinh vẫn được giữ; có thể thêm hậu tố để phân biệt.');
  }
  return { names, duplicates, warnings, rows: previewRows, hasBlockingIssues, ...metadata };
}

export function uid() {
  try {
    if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      globalThis.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
      return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
    }
  } catch {
    // Some browser contexts expose a crypto method but do not permit using it.
  }
  uidCounter += 1;
  return 'p-' + Date.now().toString(36) + '-' + uidCounter.toString(36) + '-' + Math.random().toString(36).slice(2);
}

function freshPlayer(name, id = uid()) {
  if (typeof name !== 'string' || !cleanCell(name)) throw new TypeError('Tên học sinh không được để trống.');
  return {
    id,
    name: cleanCell(name),
    weight: 1,
    score: 10,
    safe: false,
    cooldown: 0,
    remaining: 0,
    revived: 0,
    answered: 0,
    creditedQuestionIds: [],
  };
}

export function makePlayers(names) {
  assertArray(names, 'Danh sách tên');
  return names.map(name => freshPlayer(name));
}

export function eligiblePlayers(players) {
  assertArray(players, 'Danh sách học sinh');
  const active = players.filter(player => player && !player.safe && !player.absent);
  const ready = active.filter(player => nonnegative(player.cooldown) <= 0);
  if (ready.length || !active.length) return ready;
  const least = Math.min(...active.map(player => nonnegative(player.cooldown)));
  return active.filter(player => nonnegative(player.cooldown) === least);
}

/**
 * Apply BEFORE freezing the name-wheel entries. A small eligible pool downgrades
 * an eligible ×8 effect to ×2 without extending or consuming its remaining
 * lifetime. Students excluded by cooldown retain their effect until eligible.
 * Returns a new array; the input players are never mutated.
 */
export function normalizeWeightsForPool(players) {
  assertArray(players, 'Danh sách học sinh');
  const eligible = eligiblePlayers(players);
  const eligibleIds = new Set(eligible.map(player => player.id));
  const smallPool = eligible.length < 10;
  return players.map(player => {
    if (!player || typeof player !== 'object') throw new TypeError('Học sinh không hợp lệ.');
    const weight = smallPool && eligibleIds.has(player.id) && player.weight >= 8
      ? 2
      : player.weight;
    return { ...player, weight };
  });
}

/**
 * Returns an original entry reference, or null if no positive finite weights.
 * Exact cumulative boundaries select the next entry. RNG values are clamped.
 */
export function pickWeighted(entries, rng = Math.random) {
  assertArray(entries, 'Danh sách lựa chọn');
  if (typeof rng !== 'function') throw new TypeError('rng phải là một hàm.');
  const valid = entries.filter(entry => entry && typeof entry.weight === 'number' && Number.isFinite(entry.weight) && entry.weight > 0);
  if (!valid.length) return null;
  const sample = rng();
  finiteNumber(sample, 'Giá trị ngẫu nhiên');
  const unit = Math.max(0, Math.min(1 - Number.EPSILON, sample));
  // Scaling avoids Infinity when several individually finite weights are huge.
  const scale = Math.max(...valid.map(entry => entry.weight));
  const total = valid.reduce((sum, entry) => sum + entry.weight / scale, 0);
  let cursor = unit * total;
  for (const entry of valid) {
    const weight = entry.weight / scale;
    if (cursor < weight) return entry;
    cursor -= weight;
  }
  return valid[valid.length - 1];
}

/**
 * Call once after a name draw using the IDs eligible for that completed draw.
 * Snapshotting those IDs keeps cooldown/weight expiry aligned with the wheel.
 */
export function advanceDraw(players, eligibleIds) {
  assertArray(players, 'Danh sách học sinh');
  if (!Array.isArray(eligibleIds) && !(eligibleIds instanceof Set)) {
    throw new TypeError('eligibleIds phải là mảng hoặc Set ID.');
  }
  const eligible = new Set(eligibleIds);
  return players.map(player => {
    const cooldown = Math.max(0, nonnegative(player.cooldown) - 1);
    let remaining = nonnegative(player.remaining);
    if (eligible.has(player.id) && remaining > 0) remaining = Math.max(0, remaining - 1);
    return { ...player, cooldown, remaining, weight: remaining === 0 ? 1 : player.weight };
  });
}

export function applyMultiplier(player, factor) {
  if (!player || typeof player !== 'object') throw new TypeError('Học sinh không hợp lệ.');
  finiteNumber(factor, 'Hệ số', 0);
  if (factor === 0) throw new RangeError('Hệ số phải lớn hơn 0.');
  const currentWeight = typeof player.weight === 'number' && Number.isFinite(player.weight) && player.weight > 0
    ? player.weight
    : 1;
  const weight = Math.min(8, currentWeight * factor);
  return { ...player, weight, remaining: weight === 8 ? 1 : 2 };
}

function questionIdList(value, label, unique = true) {
  assertArray(value, label);
  if (value.some(id => typeof id !== 'string' || !id.trim())) {
    throw new TypeError(label + ' phải chứa các ID câu hỏi không rỗng.');
  }
  const ids = [...new Set(value)];
  if (unique && ids.length !== value.length) throw new RangeError(label + ' không được chứa ID trùng.');
  return ids;
}

/**
 * Safety requires strictly >50%. A failed turn earns no correct-answer bonus
 * and adds no credit IDs. A successful turn rewards each new correct question
 * once per student/session. The score floor is zero; deductions cap at 3/turn.
 *
 * Pass questionIds and correctQuestionIds to enable per-question credit. Old
 * numeric callers remain supported but cannot deduplicate unseen question IDs.
 * creditedQuestionIds optionally supplements (never replaces) the saved ledger.
 * waiveWrongPenalty is independent of multiplier, e.g. a shield can block ×4
 * while the risk card still waives wrong-answer penalties. Omitting this flag
 * preserves the old multiplier/repair inference. Hints are never waived here.
 */
export function settleTurn(players, playerId, {
  correct,
  total,
  hintCost = 0,
  multiplier = 1,
  repair = false,
  waiveWrongPenalty,
  questionIds,
  correctQuestionIds,
  creditedQuestionIds,
} = {}) {
  assertArray(players, 'Danh sách học sinh');
  finiteNumber(total, 'Tổng số ý', 0);
  finiteNumber(correct, 'Số ý đúng', 0);
  finiteNumber(hintCost, 'Điểm gợi ý', 0);
  finiteNumber(multiplier, 'Hệ số', 0);
  if (total === 0 || correct > total) throw new RangeError('Cần 0 ≤ số ý đúng ≤ tổng số ý và tổng số ý > 0.');
  if (multiplier === 0) throw new RangeError('Hệ số phải lớn hơn 0.');
  if (typeof repair !== 'boolean') throw new TypeError('repair phải là boolean.');
  if (waiveWrongPenalty !== undefined && typeof waiveWrongPenalty !== 'boolean') {
    throw new TypeError('waiveWrongPenalty phải là boolean.');
  }
  const index = players.findIndex(player => player.id === playerId);
  if (index < 0) throw new RangeError('Không tìm thấy học sinh được chọn.');
  const selected = players[index];
  const safe = correct / total > 0.5;
  const ledger = new Set(Array.isArray(selected.creditedQuestionIds)
    ? questionIdList(selected.creditedQuestionIds, 'Các câu đã được thưởng', false)
    : []);
  if (creditedQuestionIds !== undefined) {
    for (const id of questionIdList(creditedQuestionIds, 'Các câu đã được thưởng bổ sung', false)) ledger.add(id);
  }
  let newCorrectIds = [];
  let creditedCorrectCount = safe ? correct : 0;
  if (questionIds !== undefined || correctQuestionIds !== undefined) {
    const assigned = questionIdList(questionIds, 'Các câu được giao');
    if (!Number.isInteger(total) || !Number.isInteger(correct) || assigned.length !== total) {
      throw new RangeError('Số câu được giao phải khớp tổng số câu nguyên.');
    }
    let correctIds;
    if (correctQuestionIds !== undefined) correctIds = questionIdList(correctQuestionIds, 'Các câu trả lời đúng');
    else if (correct === total) correctIds = [...assigned];
    else if (correct === 0) correctIds = [];
    else throw new TypeError('Cần correctQuestionIds để xác định những câu đã trả lời đúng.');
    const assignedSet = new Set(assigned);
    if (correctIds.length !== correct || correctIds.some(id => !assignedSet.has(id))) {
      throw new RangeError('Các câu trả lời đúng phải thuộc gói câu hỏi và khớp số câu đúng.');
    }
    newCorrectIds = safe ? correctIds.filter(id => !ledger.has(id)) : [];
    creditedCorrectCount = newCorrectIds.length;
  }
  const waived = waiveWrongPenalty ?? (multiplier > 1 || repair);
  const wrong = waived ? 0 : total - correct;
  const reward = 2 * creditedCorrectCount;
  const deduction = Math.min(3, wrong + hintCost);
  const rawDelta = reward - deduction;
  const oldScore = nonnegative(selected.score, 10);
  const score = Math.max(0, oldScore + rawDelta);
  const next = players.map(player => ({ ...player }));
  let updated = {
    ...selected,
    score,
    safe,
    answered: nonnegative(selected.answered) + 1,
    cooldown: safe ? 0 : 1,
    creditedQuestionIds: [...ledger, ...newCorrectIds],
  };
  if (safe) {
    updated.weight = 1;
    updated.remaining = 0;
  } else if (multiplier !== 1) {
    updated = applyMultiplier(updated, multiplier);
  }
  next[index] = updated;
  return { players: next, safe, delta: score - oldScore, reward, deduction, newlyCreditedQuestionIds: newCorrectIds };
}

export function resetPlayers(players) {
  assertArray(players, 'Danh sách học sinh');
  return players.map(player => {
    if (!player || typeof player.id !== 'string' || !player.id) throw new TypeError('ID học sinh không hợp lệ.');
    return freshPlayer(player.name, player.id);
  });
}
