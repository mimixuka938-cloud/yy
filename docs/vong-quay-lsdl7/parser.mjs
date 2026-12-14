/**
 * Dependency-free, browser-compatible Vietnamese syllabus parser.
 *
 * parseSyllabus([{ number: 1, text, lines?: string[] }], metadata?)
 * parsePastedSyllabus(text)
 *
 * The parser extracts supplied answers; it never solves questions or fabricates
 * an answer key. Question identity includes document, section and question.
 */

const SUBJECTS = new Set(['history', 'geography', 'mixed']);
const LETTERS = 'ABCDEFGH';

function fold(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd').toLowerCase();
}

function compact(value) {
  return fold(value).replace(/[^a-z0-9]/g, '');
}

function cleanLine(value) {
  return String(value ?? '').normalize('NFC').replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '').replace(/[\t ]+/g, ' ').trim();
}

function joinLines(lines) {
  let text = '';
  for (const value of lines) {
    const line = cleanLine(value);
    if (!line) {
      if (text && !text.endsWith('\n\n')) text += '\n\n';
      continue;
    }
    const paragraphStart = /^[-–•]\s+(?!\d)/u.test(line)
      || /^[“"]/.test(line) || /^\((?:Nguồn|Source|\d+\))/iu.test(line);
    if (!text || text.endsWith('\n')) text += line;
    else text += (paragraphStart ? '\n' : ' ') + line;
  }
  return text.replace(/\n{3,}/g, '\n\n').trim();
}

function addUnique(list, value) {
  if (value && !list.includes(value)) list.push(value);
}

function romanNumber(token) {
  if (/^\d+$/.test(token)) return String(Number(token));
  const roman = String(token).toUpperCase();
  if (!/^(?=[MDCLXVI]+$)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(roman)) {
    return roman.toLowerCase();
  }
  const values = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  for (let i = 0; i < roman.length; i += 1) {
    const current = values[roman[i]];
    total += current < (values[roman[i + 1]] || 0) ? -current : current;
  }
  return String(total);
}

function sectionHeading(line) {
  if (!line || line.length > 180 || /%/.test(line) || /^c[âa]u\s*\d/iu.test(line)) return null;
  const prefix = line.match(/^\s*(?:(?:phần|mục)\s+)?([IVXLCDM]+|\d+|[A-Z])\s*[.):\-–—]\s*/iu)
    || line.match(/^\s*(?:phần|mục)\s+([IVXLCDM]+|\d+|[A-Z])\s+/iu);
  const body = prefix ? line.slice(prefix[0].length) : line;
  const key = compact(body);
  if (!prefix && !/^(phan|muc|tracnghiem|tuluan|traloi|dapan|dungsai|multiplechoice|shortanswer)/.test(key)) return null;
  let type = null;
  if (/traloingan|shortanswer/.test(key)) type = 'short';
  else if (/dungsai|truefalse/.test(key)) type = 'tf';
  else if (/tuluan|essay/.test(key)) type = 'essay';
  else if (/tracnghiem|luachon|multiplechoice/.test(key)) type = 'mcq';
  if (!type) return null;
  const optionCount = key.match(/([2-8])luachon/);
  return {
    type,
    token: prefix ? romanNumber(prefix[1]) : null,
    sourceToken: prefix ? prefix[1].toUpperCase() : null,
    label: prefix ? 'Phần ' + prefix[1].toUpperCase() : '',
    title: cleanLine(line),
    expectedOptions: optionCount ? Number(optionCount[1]) : null,
    answers: /dapan|huongdancham|answerkey/.test(key),
    subject: /lichsu/.test(key) && !/diali|dialy/.test(key) ? 'history'
      : /diali|dialy/.test(key) && !/lichsu/.test(key) ? 'geography' : null,
  };
}

function subjectHeading(line) {
  const key = compact(line).replace(/^(phan|mon|phanmon|noidung|muc)([ivx]+|[0-9]+)?/, '');
  if (key === 'lichsu') return 'history';
  if (key === 'diali' || key === 'dialy') return 'geography';
  return null;
}

function answerIntroduction(line) {
  const key = compact(line);
  return /^phuluc.*(?:dapan|huongdangiai|huongdancham)/.test(key)
    || /^(dapanthamkhao|goiydapan|huongdancham|answerkey)/.test(key)
    || (key === 'dapan' && /^[đd][aá]p\s*[aá]n$/iu.test(line));
}

function questionStart(line, allowBare = false) {
  let match = line.match(/^\s*(?:c[âa]u|question)\s*(\d{1,4})\s*[.:)\-–—]\s*(.*)$/iu);
  if (match) return { number: Number(match[1]), text: match[2] };
  // Some text layers lose the period after "Câu 1". An all-numeric row is
  // deliberately excluded: it can be an answer-table header.
  match = line.match(/^\s*(?:c[âa]u|question)\s*(\d{1,4})\s+(.+)$/iu);
  if (match && /\p{L}/u.test(match[2])) return { number: Number(match[1]), text: match[2] };
  if (allowBare) {
    match = line.match(/^\s*(\d{1,4})[.)]\s+(.+)$/u);
    if (match) return { number: Number(match[1]), text: match[2] };
  }
  return null;
}

function inlineAnswer(line) {
  const match = line.match(/^\s*(?:[đd][aá]p\s*[aá]n|tr[aả]\s*l[oờ]i|l[oờ]i\s*gi[aả]i)\s*[:：]\s*(.*)$/iu);
  if (!match) return null;
  const text = match[1].trim();
  return { text, placeholder: !text || /^[.\s…_\-]+$/u.test(text) };
}

function markers(line, lowerCase = false) {
  const regex = lowerCase ? /([a-h])\s*[.)]\s*/giu : /([A-H])\s*[.)]\s*/gu;
  const result = [];
  for (const match of line.matchAll(regex)) {
    const start = match.index;
    const previous = start ? line[start - 1] : '';
    if (previous && /[\p{L}\p{N}]/u.test(previous)) continue;
    result.push({ label: lowerCase ? match[1].toLowerCase() : match[1], start, end: start + match[0].length });
  }
  return result;
}

function inferSubject(text, fallback = null) {
  if (fallback && SUBJECTS.has(fallback)) return fallback;
  const key = compact(text);
  const historyWords = [
    'vuongtrieu', 'vuongquoc', 'phongkien', 'trungdai', 'trieudai', 'theki',
    'gupta', 'mogon', 'deli', 'xuntan', 'phangum', 'lanxang',
    'tongiao', 'phatgiao', 'hindugiao', 'congtrinhkientruc',
    'giaoluuvanhoa', 'thongnhatcacmuong', 'thinhvuong',
  ];
  const geographyWords = [
    'chauluc', 'chaua', 'chauphi', 'danso', 'matdo',
    'diahinh', 'khihau', 'songngoi', 'hoangmac', 'songnin', 'sonnguyen',
    'diatich', 'vido', 'nuicaonhat', 'tiepgiap', 'daitayduong',
    'thaibinhduong', 'bacbangduong', 'nguoikm2',
    'thunglung', 'nguoncungcapnuoc',
  ];
  const h = historyWords.filter(word => key.includes(word)).length;
  const g = geographyWords.filter(word => key.includes(word)).length;
  if (h > 0 && h > g) return 'history';
  if (g > 0 && g > h) return 'geography';
  return 'mixed';
}

function documentHash(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function flattenPages(pages, warnings) {
  if (!Array.isArray(pages)) {
    addUnique(warnings, 'Dữ liệu trang không hợp lệ. Cần danh sách các trang có văn bản.');
    return [];
  }
  const entries = [];
  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index] || {};
    const number = Number.isFinite(Number(page.number)) && Number(page.number) > 0 ? Number(page.number) : index + 1;
    const rawLines = Array.isArray(page.lines) && page.lines.length
      ? page.lines.filter(line => typeof line === 'string')
      : String(page.text ?? '').split(/\r?\n/);
    const lines = rawLines.flatMap(line => String(line).split(/\r?\n/)).map(cleanLine);
    let last = lines.length - 1;
    while (last >= 0 && !lines[last]) last -= 1;
    for (let i = 0; i < lines.length; i += 1) {
      const text = lines[i];
      // Remove only a final page-number line, never arbitrary numeric lines:
      // answer tables themselves can contain numeric cells.
      if (i === last && (text === String(number) || /^(?:trang|page)\s*\d+(?:\s*(?:\/|of)\s*\d+)?$/iu.test(text))) continue;
      if (/^[_\-–\s]*h[ếe]t[_\-–\s]*$/iu.test(text)) continue;
      entries.push({ text, page: number });
    }
  }
  return entries;
}

function parseQuestion(record, fallbackSubject) {
  const issues = [];
  let type = record.section.type;
  const source = record.lines.map(entry => entry.text).join('\n');
  if (!type) {
    if (/dungsai|truefalse/.test(compact(source)) && record.lines.some(entry => markers(entry.text, true).length)) type = 'tf';
    else if (record.lines.reduce((count, entry) => count + markers(entry.text).length, 0) >= 2) type = 'mcq';
    else type = 'essay';
    issues.push('Không có tiêu đề mục rõ ràng; cần kiểm tra loại câu hỏi.');
  }
  const prompt = [];
  const parts = new Map();
  const answer = [];
  let currentLabel = null;
  let readingAnswer = false;
  for (const entry of record.lines) {
    const line = entry.text;
    const suppliedAnswer = inlineAnswer(line);
    if (suppliedAnswer) {
      if (!suppliedAnswer.placeholder) {
        readingAnswer = true;
        answer.push(suppliedAnswer.text);
      }
      continue;
    }
    if (readingAnswer) {
      answer.push(line);
      continue;
    }
    const found = type === 'mcq' ? markers(line) : type === 'tf' ? markers(line, true) : [];
    if (found.length) {
      const before = line.slice(0, found[0].start).trim();
      if (before) {
        if (currentLabel) parts.get(currentLabel).push(before);
        else prompt.push(before);
      }
      found.forEach((marker, index) => {
        const value = line.slice(marker.end, found[index + 1]?.start ?? line.length).trim();
        if (parts.has(marker.label)) {
          addUnique(issues, `Nhãn ${marker.label} xuất hiện nhiều lần; cần kiểm tra cách tách dòng/cột.`);
        } else parts.set(marker.label, []);
        parts.get(marker.label).push(value);
        currentLabel = marker.label;
      });
    } else if (currentLabel) parts.get(currentLabel).push(line);
    else prompt.push(line);
  }
  const sortedParts = [...parts.entries()].sort(([a], [b]) => a.localeCompare(b));
  const options = type === 'mcq' ? sortedParts.map(([label, lines]) => ({ label, text: joinLines(lines) })) : [];
  const statements = type === 'tf' ? sortedParts.map(([label, lines]) => ({
    label,
    text: joinLines(lines).replace(/\s*[:：]?\s*(?:\.{3,}|…+|_{3,})\s*$/u, '').trim(),
    answer: null,
  })) : [];
  if (type === 'mcq') {
    if (options.length < 2) issues.push('Chưa đọc được ít nhất hai phương án lựa chọn.');
    if (record.section.expectedOptions && options.length !== record.section.expectedOptions) {
      issues.push(`Mục này yêu cầu ${record.section.expectedOptions} lựa chọn nhưng đọc được ${options.length}.`);
    }
    if (options.some(option => !option.text)) issues.push('Có phương án lựa chọn chưa có nội dung.');
  }
  if (type === 'tf' && !statements.length) issues.push('Chưa đọc được các ý đúng/sai có nhãn a), b), …');
  const promptText = joinLines(prompt);
  if (!promptText) issues.push('Nội dung câu hỏi đang trống.');
  // The stem outranks distractors: climate-related wrong options should not
  // turn a question explicitly about a medieval kingdom into geography.
  let subject = inferSubject(promptText, record.subject || fallbackSubject);
  if (subject === 'mixed' && !(record.subject || fallbackSubject)) {
    subject = inferSubject(promptText + '\n' + options.map(option => option.text).join('\n'));
  }
  if (subject === 'mixed') issues.push('Chưa xác định chắc chắn môn học; cần chọn Lịch sử hoặc Địa lí.');
  const lastContent = [...record.lines].reverse().find(entry => entry.text);
  return {
    id: '', type, number: record.number, sourceNumber: record.number, subject, prompt: promptText,
    sectionLabel: record.section.label || '',
    sectionTitle: record.section.title || '',
    sectionToken: record.section.sourceToken || '',
    sectionOrdinal: record.section.ordinal,
    options, statements, answerText: joinLines(answer), correctOption: null,
    sourcePage: record.sourcePage, sourceEndPage: lastContent?.page ?? record.sourcePage,
    needsReview: false, issues, enabled: true,
    _section: record.section, _explicitSubject: record.subject,
  };
}

function tableNumbers(line, type) {
  let rest = line.replace(/^\s*(?:c[âa]u|questions?)\s*[:：]?\s*/iu, '');
  const hadLabel = rest !== line;
  if (!hadLabel && type !== 'mcq') return null;
  rest = rest.replace(/[|;,]/g, ' ').trim();
  if (!/^\d+(?:\s+\d+)+$/.test(rest)) return null;
  const numbers = rest.split(/\s+/).map(Number);
  return numbers.length >= 2 ? numbers : null;
}

function tableAnswers(line, count) {
  const rest = line.replace(/^\s*(?:[đd][aá]p\s*[aá]n|[đd]a|answers?)\s*[:：]?\s*/iu, '').trim();
  const hadLabel = rest !== line.trim();
  let tokens = rest.replace(/[|;,]/g, ' ').split(/\s+/).filter(Boolean);
  if (tokens.length === 1 && tokens[0].length === count && /^[A-H?\-]+$/i.test(tokens[0])) tokens = [...tokens[0]];
  tokens = tokens.map(token => token.replace(/^[([]|[).\]]$/g, '').toUpperCase());
  if (!hadLabel && !tokens.every(token => /^[A-H?\-_]$/.test(token))) return null;
  return tokens;
}

function simpleAnswerPairs(line) {
  const regex = /(?:c[âa]u\s*)?(\d{1,4})\s*[.):\-]\s*([A-H])(?=$|[\s;,|])/giu;
  const matches = [...line.matchAll(regex)];
  if (!matches.length) return null;
  let remaining = line;
  for (const match of [...matches].reverse()) remaining = remaining.slice(0, match.index) + remaining.slice(match.index + match[0].length);
  if (remaining.replace(/[\s;,|]/g, '')) return null;
  return matches.map(match => ({ number: Number(match[1]), text: match[2].toUpperCase() }));
}

function tfAnswers(text) {
  const values = new Map();
  const key = fold(text);
  const regex = /(?:^|[\s;,])([a-h])\s*[).:\-–—]+\s*(dung|sai|true|false|d|s|t|f)(?=$|[\s;,.])/g;
  for (const match of key.matchAll(regex)) {
    const value = ['dung', 'true', 'd', 't'].includes(match[2]);
    if (values.has(match[1]) && values.get(match[1]) !== value) values.set(match[1], null);
    else values.set(match[1], value);
  }
  return values;
}

function parseAnswers(entries, warnings) {
  const answers = [];
  let section = null;
  let subject = null;
  let current = null;
  let pendingTable = null;
  const flush = () => {
    if (!current) return;
    current.text = joinLines(current.lines);
    delete current.lines;
    if (!current.type) {
      if (/^[A-H](?:[.)]|$)/.test(current.text)) current.type = 'mcq';
      else if (tfAnswers(current.text).size) current.type = 'tf';
    }
    answers.push(current);
    current = null;
  };
  const abandonTable = () => {
    if (pendingTable) addUnique(warnings, `Trang ${pendingTable.page}: chưa ghép được hàng số câu với hàng đáp án; cần kiểm tra bảng đáp án.`);
    pendingTable = null;
  };
  for (const entry of entries) {
    const { text: line, page } = entry;
    if (!line) {
      if (current) current.lines.push('');
      continue;
    }
    const heading = sectionHeading(line);
    if (heading) {
      flush(); abandonTable();
      section = heading;
      subject = heading.subject;
      continue;
    }
    if (answerIntroduction(line)) {
      flush(); abandonTable(); section = null; subject = null;
      continue;
    }
    const subjectLine = subjectHeading(line);
    if (subjectLine) {
      flush(); abandonTable(); subject = subjectLine;
      continue;
    }
    const numberRow = tableNumbers(line, section?.type);
    if (numberRow) {
      flush(); abandonTable();
      pendingTable = { numbers: numberRow, page, section, subject };
      continue;
    }
    if (pendingTable) {
      const tokens = tableAnswers(line, pendingTable.numbers.length);
      if (tokens) {
        if (tokens.length !== pendingTable.numbers.length) {
          addUnique(warnings, `Trang ${page}: hàng đáp án có ${tokens.length} ô nhưng hàng số câu có ${pendingTable.numbers.length}; không tự ghép lệch cột.`);
        } else {
          pendingTable.numbers.forEach((number, index) => {
            const token = tokens[index];
            if (/^[A-H]$/.test(token)) answers.push({
              number, text: token, type: 'mcq', token: pendingTable.section?.token ?? null,
              subject: pendingTable.subject, page,
            });
            else addUnique(warnings, `Trang ${page}: đáp án câu ${number} không rõ; cần kiểm tra bản gốc.`);
          });
        }
        pendingTable = null;
        continue;
      }
      abandonTable();
    }
    const pairs = (!section || section.type === 'mcq') ? simpleAnswerPairs(line) : null;
    if (pairs) {
      flush();
      for (const pair of pairs) answers.push({ ...pair, type: 'mcq', token: section?.token ?? null, subject, page });
      continue;
    }
    const start = questionStart(line, true);
    if (start) {
      flush();
      current = { number: start.number, type: section?.type ?? null, token: section?.token ?? null, subject, page, lines: [start.text] };
    } else if (current) current.lines.push(line);
  }
  flush(); abandonTable();
  return answers;
}

function answerMatches(question, answer) {
  if (answer.number !== question.number) return false;
  if (answer.type && answer.type !== question.type) return false;
  if (answer.token && question._section.token && answer.token !== question._section.token) return false;
  if (answer.subject && question._explicitSubject && answer.subject !== question._explicitSubject) return false;
  return true;
}

function attachAnswers(questions, answers, warnings) {
  for (const question of questions) {
    if (!question.answerText) {
      const candidates = answers.filter(answer => answerMatches(question, answer));
      const unambiguous = candidates.filter(answer => questions.filter(other => answerMatches(other, answer)).length === 1);
      if (candidates.length && !unambiguous.length) {
        question.issues.push('Đáp án chưa phân biệt được các câu trùng số ở nhiều mục; cần ghép thủ công.');
      }
      const texts = [...new Set(unambiguous.map(answer => answer.text.trim()).filter(Boolean))];
      if (texts.length === 1) question.answerText = texts[0];
      else if (texts.length > 1) question.issues.push('Có nhiều đáp án khác nhau cho cùng câu; cần đối chiếu bản gốc.');
    }
    if (!question.answerText) question.issues.push('Chưa tìm thấy đáp án tương ứng trong tài liệu.');
    if (question.type === 'mcq' && question.answerText) {
      const answer = question.answerText.match(/^\s*(?:ch[oọ]n\s*)?([A-H])(?:[.)\s:–—\-]|$)/iu);
      if (answer) {
        const label = answer[1].toUpperCase();
        if (question.options.some(option => option.label === label)) question.correctOption = label;
        else question.issues.push(`Đáp án ${label} không khớp với các lựa chọn đã đọc được.`);
      } else question.issues.push('Chưa nhận diện được chữ cái của đáp án trắc nghiệm.');
    }
    if (question.type === 'tf') {
      const values = tfAnswers(question.answerText);
      for (const statement of question.statements) {
        statement.answer = values.has(statement.label) ? values.get(statement.label) : null;
        if (statement.answer === null) question.issues.push(`Chưa có đáp án rõ ràng cho ý ${statement.label}).`);
      }
      if ([...values.keys()].some(label => !question.statements.some(statement => statement.label === label))) {
        question.issues.push('Nhãn trong đáp án đúng/sai không khớp toàn bộ các ý đã đọc được.');
      }
    }
    question.issues = [...new Set(question.issues)];
    question.needsReview = question.issues.length > 0;
  }
  if (questions.length && !questions.some(question => question.answerText)) {
    addUnique(warnings, 'Chưa ghép được đáp án. Hãy nhập hoặc kiểm tra đáp án trước khi dùng để chấm tự động.');
  }
}

function resolveContextSubjects(questions) {
  const initialSubjects = questions.map(question => question.subject);
  questions.forEach((question, index) => {
    if (question.subject !== 'mixed' || question._explicitSubject) return;
    const previous = questions[index - 1];
    const next = questions[index + 1];
    if (!previous || !next || previous._section.ordinal !== question._section.ordinal
      || next._section.ordinal !== question._section.ordinal) return;
    if (initialSubjects[index - 1] === initialSubjects[index + 1] && initialSubjects[index - 1] !== 'mixed') {
      question.subject = initialSubjects[index - 1];
      question.issues = question.issues.filter(issue => !issue.startsWith('Chưa xác định chắc chắn môn học'));
      question.issues.push('Môn học được suy luận từ hai câu liền kề cùng mục; cần xác nhận.');
    }
  });
}

/** Extract questions and supplied answers from ordered PDF/text pages. */
export function parseSyllabus(pages, metadata = {}) {
  const warnings = [];
  const entries = flattenPages(pages, warnings);
  const firstTitle = entries.find(entry => /^(decuong|ontap|nganhangcauhoi|baikiemtra|dekiemtra)/.test(compact(entry.text)))?.text;
  const fallbackTitle = String(metadata.filename ?? metadata.name ?? '').replace(/\.(pdf|txt)$/i, '');
  const title = cleanLine(metadata.title || firstTitle || fallbackTitle || 'Đề cương ôn tập');
  const records = [];
  const answerEntries = [];
  let section = null;
  let sectionCount = 0;
  let subject = null;
  let current = null;
  let readingAnswers = false;
  const flush = () => { if (current) records.push(current); current = null; };
  for (const entry of entries) {
    const line = entry.text;
    if (readingAnswers) { answerEntries.push(entry); continue; }
    const heading = sectionHeading(line);
    if (answerIntroduction(line) || heading?.answers) {
      flush(); readingAnswers = true; answerEntries.push(entry); continue;
    }
    if (heading) {
      const sameSection = section && section.type === heading.type && section.token && heading.token === section.token;
      if (!sameSection) {
        flush();
        section = { ...heading, ordinal: ++sectionCount };
        subject = heading.subject || subject;
      }
      continue;
    }
    const subjectLine = subjectHeading(line);
    if (subjectLine) { flush(); subject = subjectLine; continue; }
    const start = questionStart(line, Boolean(section));
    if (start) {
      flush();
      if (!section) section = { type: null, token: null, expectedOptions: null, ordinal: ++sectionCount };
      current = { number: start.number, sourcePage: entry.page, section, subject, lines: [{ text: start.text, page: entry.page }] };
      continue;
    }
    if (current) current.lines.push(entry);
  }
  flush();
  const defaultSubject = SUBJECTS.has(metadata.subject) ? metadata.subject : null;
  const questions = records.map(record => parseQuestion(record, defaultSubject));
  resolveContextSubjects(questions);
  const answers = parseAnswers(answerEntries, warnings);
  attachAnswers(questions, answers, warnings);
  const fingerprint = documentHash(entries.map(entry => entry.text).join('\n'));
  const usedIds = new Map();
  const usedSourceScopes = new Set();
  for (const question of questions) {
    const base = `q-${fingerprint}-${question.type}-${question._section.ordinal}-${question.number}`;
    const count = (usedIds.get(base) || 0) + 1;
    usedIds.set(base, count);
    question.id = count === 1 ? base : `${base}-${count}`;
    const sourceScope = [question.subject, question._section.ordinal, question.type, question.number].join(':');
    if (usedSourceScopes.has(sourceScope)) {
      addUnique(question.issues, 'Số câu bị lặp trong cùng mục; cần kiểm tra tên mục hoặc số câu.');
      question.needsReview = true;
    }
    usedSourceScopes.add(sourceScope);
    if (metadata.deckId) question.deckId = String(metadata.deckId);
    delete question._section;
    delete question._explicitSubject;
  }
  if (!questions.length) addUnique(warnings, 'Chưa tìm thấy câu hỏi dạng “Câu 1.” hoặc câu đánh số trong một mục. PDF ảnh cần được nhận dạng chữ trước.');
  const reviewCount = questions.filter(question => question.needsReview).length;
  if (reviewCount) addUnique(warnings, `${reviewCount}/${questions.length} câu cần kiểm tra trước khi đưa vào trò chơi.`);
  return { title, questions, warnings };
}

/** TXT/paste fallback; form feeds retain source-page boundaries when present. */
export function parsePastedSyllabus(text) {
  const pages = String(text ?? '').split('\f').map((pageText, index) => ({ number: index + 1, text: pageText }));
  return parseSyllabus(pages);
}

