import { configureAudio, playAudioCue, playFallbackTone, startSpinAudio, endSpinAudio, stopAllAudio } from './audio.mjs?v=5.1.1';

/**
 * Presentation only: the caller picks and persists a result before animating.
 * Angles are clockwise; rotation zero puts the first boundary at 12 o'clock.
 * The rim, pointer and hub are independent DOM layers. Only this canvas rotates.
 */
export const TAU = Math.PI * 2;
export const WHEEL_PALETTE = Object.freeze([
  '#5B34A2', '#146A63', '#29478C', '#F6C85F', '#8B2D56', '#F1A65A',
]);
const INK_LIGHT = '#F8F5FF';
const INK_DARK = '#241B34';
const FONT = '"Be Vietnam Pro", system-ui, Arial, sans-serif';
const TICK_INTERVAL = 92; // At most 10.9 ticks/second, with no delayed tick queue.
const canvasStates = new WeakMap();
const animations = new WeakMap();
const trackedCanvases = new Set();
let resizeObserver;
let detachObserver;
let watchingDocument = false;
let fontRevision = 0;
let fontPromise;

export function random() {
  const value = new Uint32Array(1);
  globalThis.crypto.getRandomValues(value);
  return value[0] / 4294967296;
}

export function normalizeAngle(angle) {
  return ((angle % TAU) + TAU) % TAU;
}

/** Zero-weight entries have no area, but original indices are retained. */
export function wheelGeometry(entries) {
  if (!Array.isArray(entries)) throw new TypeError('Các ô vòng quay phải là một mảng.');
  let total = 0;
  const weighted = [];
  entries.forEach((entry, index) => {
    const weight = entry?.weight;
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0) {
      throw new RangeError('Trọng số vòng quay phải là số hữu hạn không âm.');
    }
    if (weight > 0) {
      total += weight;
      weighted.push({ entry, index, weight });
    }
  });
  if (!Number.isFinite(total)) throw new RangeError('Tổng trọng số vòng quay quá lớn.');
  let before = 0;
  const segments = weighted.map((item, position) => {
    const start = before / total * TAU;
    before += item.weight;
    // Close the final seam exactly, even for fractional question weights.
    const end = position === weighted.length - 1 ? TAU : before / total * TAU;
    return { ...item, start, end, sweep: end - start, mid: (start + end) / 2, fraction: item.weight / total };
  });
  return { total, segments };
}

function asGeometry(entriesOrGeometry) {
  return Array.isArray(entriesOrGeometry) ? wheelGeometry(entriesOrGeometry) : entriesOrGeometry;
}

/** The selected segment's centre, never a visually ambiguous boundary. */
export function targetRotation(entriesOrGeometry, pickedIndex, start = 0, turns = 5) {
  const geometry = asGeometry(entriesOrGeometry);
  const picked = geometry.segments.find(segment => segment.index === pickedIndex);
  if (!picked) throw new RangeError('Ô trúng không có trong tập đủ điều kiện.');
  if (!Number.isFinite(start) || !Number.isInteger(turns) || turns < 0) {
    throw new RangeError('Góc quay hoặc số vòng không hợp lệ.');
  }
  const desired = normalizeAngle(-picked.mid);
  const extra = normalizeAngle(desired - normalizeAngle(start));
  return start + TAU * turns + extra;
}

export function pointerIndex(entriesOrGeometry, rotation) {
  const geometry = asGeometry(entriesOrGeometry);
  const localAngle = normalizeAngle(-rotation);
  return geometry.segments.find(segment => localAngle >= segment.start && localAngle < segment.end)?.index ?? -1;
}

/** Count actual weighted seams crossing the pointer, not equal angular bins. */
export function boundaryCrossings(entriesOrGeometry, from, to) {
  const geometry = asGeometry(entriesOrGeometry);
  if (geometry.segments.length < 2 || from === to) return 0;
  const low = Math.min(from, to), high = Math.max(from, to);
  return geometry.segments.reduce((count, segment) => {
    return count + Math.floor((high + segment.start) / TAU + 1e-11)
      - Math.floor((low + segment.start) / TAU + 1e-11);
  }, 0);
}

export function wheelTimeline(speed = 'normal') {
  const duration = speed === 'fast' ? 3000 : speed === 'cinematic' ? 7000 : 4500;
  const scale = duration / 7000;
  return {
    duration, pressEnd: 180 * scale, motionStart: 850 * scale,
    cruiseStart: 1650 * scale, decelerateAt: 3850 * scale,
    settleAt: 5650 * scale, revealAt: 6000 * scale,
    revealDuration: 1000 * scale,
    turns: speed === 'fast' ? 4 : speed === 'cinematic' ? 7 : 5,
  };
}

/**
 * Integrate smooth velocity ramps: zero velocity/acceleration at rest, a
 * continuous cruise, and no overshoot. The last second belongs to the result UI
 * in the seven-second cinematic preset; all presets preserve the same target.
 * velocity is progress per millisecond, useful for validating continuity.
 */
export function wheelMotionAt(elapsed, duration = 4500) {
  const total = Number.isFinite(duration) && duration > 0 ? duration : 4500;
  const t = Math.max(0, elapsed) * 7000 / total;
  let distance = 0, velocity = 0;
  if (t > 850 && t < 1650) {
    const u = (t - 850) / 800;
    distance = 800 * (u ** 3 - u ** 4 / 2);
    velocity = 3 * u ** 2 - 2 * u ** 3;
  } else if (t >= 1650 && t < 3850) {
    distance = 400 + t - 1650;
    velocity = 1;
  } else if (t >= 3850 && t < 5650) {
    const u = (t - 3850) / 1800;
    distance = 2600 + 1800 * (u - u ** 3 + u ** 4 / 2);
    velocity = 1 - (3 * u ** 2 - 2 * u ** 3);
  } else if (t >= 5650) {
    distance = 3500;
  }
  const phase = t < 180 ? 'press' : t < 850 ? 'charge' : t < 1650 ? 'accelerate'
    : t < 3850 ? 'cruise' : t < 5650 ? 'decelerate' : t < 6000 ? 'settled' : 'reveal';
  return { progress: distance / 3500, velocity: velocity / 3500 * 7000 / total, phase };
}

function refreshCanvas(canvas) {
  const state = canvasStates.get(canvas);
  if (!state) return;
  drawWheel(canvas, state.entries, state.rotation, {
    layoutRotation: state.layoutRotation, highlightIndex: state.highlightIndex,
  });
}

function cleanDetachedCanvases() {
  for (const canvas of trackedCanvases) {
    if (canvas.isConnected === false) {
      animations.get(canvas)?.finish('detached');
      resizeObserver?.unobserve(canvas);
      trackedCanvases.delete(canvas);
    }
  }
}

function observeCanvas(canvas) {
  if (typeof document === 'undefined' || canvas.isConnected === false) return;
  if (!watchingDocument) {
    watchingDocument = true;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(changes => {
        cleanDetachedCanvases();
        changes.forEach(change => {
          if (trackedCanvases.has(change.target)) refreshCanvas(change.target);
        });
      });
    }
    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      detachObserver = new MutationObserver(cleanDetachedCanvases);
      detachObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
    globalThis.addEventListener?.('resize', () => {
      cleanDetachedCanvases();
      trackedCanvases.forEach(refreshCanvas);
    }, { passive: true });
    document.fonts?.addEventListener?.('loadingdone', () => {
      fontRevision += 1;
      cleanDetachedCanvases();
      trackedCanvases.forEach(refreshCanvas);
    });
  }
  if (!trackedCanvases.has(canvas)) {
    trackedCanvases.add(canvas);
    resizeObserver?.observe(canvas);
  }
}

/** Explicitly load the measured weights; a failed font uses the declared fallback. */
export function loadWheelFonts() {
  if (fontPromise) return fontPromise;
  const fonts = globalThis.document?.fonts;
  if (!fonts) return Promise.resolve(false);
  fontPromise = (async () => {
    const loaded = await Promise.allSettled([
      fonts.load('600 22px "Be Vietnam Pro"', 'Địa lí · Lịch sử · PHẦN I'),
      fonts.load('700 28px "Be Vietnam Pro"', 'Nguyễn Thị Thùy Dương Trần Ngọc Bình'),
      fonts.load('800 36px "Be Vietnam Pro"', 'Câu 16 · 0123456789 ×8 VÉ'),
    ]);
    try { await fonts.ready; } catch { /* System fonts remain fully usable. */ }
    fontRevision += 1;
    cleanDetachedCanvases();
    trackedCanvases.forEach(refreshCanvas);
    return loaded.every(result => result.status === 'fulfilled' && result.value.length > 0);
  })().catch(() => false);
  return fontPromise;
}

function rgb(hex) {
  if (!/^#[\da-f]{3}([\da-f]{3})?$/i.test(hex || '')) return null;
  const value = hex.length === 4 ? hex.slice(1).split('').map(char => char + char).join('') : hex.slice(1);
  return [0, 2, 4].map(offset => parseInt(value.slice(offset, offset + 2), 16));
}

function luminance(color) {
  return rgb(color)?.map(channel => {
    const value = channel / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0) ?? 0;
}

export function wheelTextColor(background) {
  const value = luminance(background);
  const lightRatio = (luminance(INK_LIGHT) + .05) / (value + .05);
  const darkRatio = (value + .05) / (luminance(INK_DARK) + .05);
  return lightRatio >= darkRatio ? INK_LIGHT : INK_DARK;
}

function shade(color, factor) {
  const channels = rgb(color);
  if (!channels) return color;
  return '#' + channels.map(channel => Math.round(Math.max(0, Math.min(255, channel * factor))).toString(16).padStart(2, '0')).join('');
}

function cleanLabel(value) {
  return String(value ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();
}

function lineVariants(label) {
  const variants = [[label]];
  const words = label.split(' ');
  if (words.length > 1) {
    let best = 1;
    for (let at = 2; at < words.length; at += 1) {
      if (Math.abs(words.slice(0, at).join(' ').length - words.slice(at).join(' ').length)
        < Math.abs(words.slice(0, best).join(' ').length - words.slice(best).join(' ').length)) best = at;
    }
    variants.push([words.slice(0, best).join(' '), words.slice(best).join(' ')]);
  }
  return variants;
}

// A person's name is an identity, never a replaceable numeric alias. Try word
// boundaries at different lengths because a balanced character split alone can
// be a poor fit for the measured Vietnamese font.
function nameVariants(label) {
  const words = label.split(' '), result = [[label]];
  const pairs = [];
  for (let at = 1; at < words.length; at += 1) pairs.push([words.slice(0, at).join(' '), words.slice(at).join(' ')]);
  pairs.sort((a, b) => Math.max(...a.map(x => x.length)) - Math.max(...b.map(x => x.length)));
  result.push(...pairs);
  if (words.length >= 5) {
    const one = Math.ceil(words.length / 3), two = Math.ceil(words.length * 2 / 3);
    result.push([words.slice(0, one).join(' '), words.slice(one, two).join(' '), words.slice(two).join(' ')]);
  }
  return result;
}

function makeBlock(ctx, lines) {
  let height = 0, width = 0;
  const measured = lines.map((line, index) => {
    ctx.font = `${line.weight} ${line.size}px ${FONT}`;
    const metrics = ctx.measureText(line.text);
    const ascent = Number.isFinite(metrics.actualBoundingBoxAscent) ? Math.max(0, metrics.actualBoundingBoxAscent) : line.size * .82;
    const descent = Number.isFinite(metrics.actualBoundingBoxDescent) ? Math.max(0, metrics.actualBoundingBoxDescent) : line.size * .2;
    const padding = line.badge ? line.size * .27 : 0;
    const textWidth = Math.max(metrics.width, (metrics.actualBoundingBoxLeft || 0) + (metrics.actualBoundingBoxRight || 0));
    const gap = index ? line.size * (line.secondary ? .43 : .26) : 0;
    height += gap;
    const item = { ...line, width: textWidth, ascent, descent, padding, top: height };
    height += ascent + descent + padding * 2;
    width = Math.max(width, textWidth + padding * 3);
    return item;
  });
  return { lines: measured, width, height };
}

/** A measured label rectangle must stay inside its wedge and clear the hub. */
function fitBlock(block, sweep, radius, innerRadius, orientation) {
  const padding = sweep < .04 ? .45 : sweep < .14 ? .8 : 2;
  const radialHalf = (orientation === 'radial' ? block.width : block.height) / 2 + padding;
  const tangentHalf = (orientation === 'radial' ? block.height : block.width) / 2 + padding;
  const usableRadius = radius - 12;
  if (tangentHalf >= usableRadius) return null;
  const outer = Math.sqrt(usableRadius ** 2 - tangentHalf ** 2) - radialHalf;
  const halfAngle = Math.max(.001, sweep / 2 - Math.min(.008, sweep * .025));
  const inner = Math.max(innerRadius + radialHalf,
    halfAngle < Math.PI / 2 ? tangentHalf / Math.tan(halfAngle) + radialHalf : innerRadius);
  if (inner > outer) return null;
  return { ...block, orientation, radius: Math.max(inner, Math.min(outer, radius * .7)) };
}

function labelLayout(ctx, entry, segment, size, radius) {
  const label = cleanLabel(entry.label);
  const isName = entry.kind === 'name' || entry.kind === 'player' || !!entry.playerId;
  if (isName) {
    const fullName = cleanLabel(entry.fullName || label);
    const variants = nameVariants(fullName);
    const target = Math.round(Math.max(22, Math.min(34, size * .042)));
    // Small twin wheels have large independent name readouts. Keep their disk
    // labels complete as well; never fall back to a code or an ellipsis.
    const preferredMinimum = size >= 600 ? 20 : 18;
    const floor = 14;
    const innerRadius = size * .119;
    const sizes = [];
    for (let fontSize = target; fontSize >= preferredMinimum; fontSize -= 2) sizes.push(fontSize);
    for (const fontSize of [18, 16, floor]) if (!sizes.includes(fontSize) && fontSize < preferredMinimum) sizes.push(fontSize);
    for (const fontSize of sizes) {
      for (const horizontalScale of [1, .9, .8, .7, .6]) {
        for (const lines of variants) {
          const block = makeBlock(ctx, lines.map(text => ({ text, size: fontSize, weight: 700 })));
          const measured = { ...block, width: block.width * horizontalScale };
          for (const orientation of ['radial', 'tangential']) {
            const fit = fitBlock(measured, segment.sweep, radius, innerRadius, orientation);
            if (fit) return { ...fit, horizontalScale, compact: false, metadataVisible: false,
              dense: fontSize < preferredMinimum, fullName: true };
          }
        }
      }
    }
    // Some five-syllable names need a final condensed fit on 720p twins.
    // Keep the 14px text height and every syllable; do not replace the name
    // with an ID or shrink it to the tiny question-label fallback.
    for (const horizontalScale of [.55, .5]) {
      for (const lines of variants) {
        const block = makeBlock(ctx, lines.map(text => ({ text, size: floor, weight: 700 })));
        const measured = { ...block, width: block.width * horizontalScale };
        for (const orientation of ['radial', 'tangential']) {
          const fit = fitBlock(measured, segment.sweep, radius, innerRadius, orientation);
          if (fit) return { ...fit, horizontalScale, compact: false, metadataVisible: false, dense: true, fullName: true };
        }
      }
    }
    return null; // The independent full-name reader and focus view remain usable.
  }
  const compact = cleanLabel(entry.compactLabel || entry.code || entry.shortLabel);
  const sublabel = cleanLabel(entry.sublabel || entry.meta);
  const badge = cleanLabel(entry.badge);
  const numeric = /^\d+(?:[+–\-]\d+)*$/u.test(label);
  const target = Math.round(Math.max(numeric ? 30 : 28, Math.min(numeric ? 60 : 46, size * (numeric ? .067 : .052))));
  const minimum = numeric && entry.kind !== 'player' ? 28 : 24;
  const secondarySize = Math.round(Math.max(18, Math.min(28, size * .037)));
  const innerRadius = size * .125;
  const variants = lineVariants(label).map(lines => ({ lines, compact: false }));
  if (compact && compact !== label) variants.push({ lines: [compact], compact: true });
  const metadata = [];
  if (sublabel || badge) {
    metadata.push([
      ...(sublabel ? [{ text: sublabel, size: secondarySize, weight: 600, secondary: true }] : []),
      ...(badge ? [{ text: badge, size: secondarySize, weight: 800, secondary: true, badge: true }] : []),
    ]);
    if (sublabel && badge) metadata.push([{ text: badge, size: secondarySize, weight: 800, secondary: true, badge: true }]);
  }
  metadata.push([]);
  const sizes = [];
  for (let fontSize = target; fontSize > minimum; fontSize -= 2) sizes.push(fontSize);
  sizes.push(minimum);
  // Prefer complete text at a readable size; use a supplied, traceable alias next.
  for (const variant of variants) {
    for (const extraLines of metadata) {
      for (const fontSize of sizes) {
        const block = makeBlock(ctx, [
          ...variant.lines.map(text => ({ text, size: fontSize, weight: numeric || variant.compact ? 800 : 700 })),
          ...extraLines,
        ]);
        const orientations = numeric && variant.lines.length === 1 ? ['tangential', 'radial'] : ['radial', 'tangential'];
        for (const orientation of orientations) {
          const fit = fitBlock(block, segment.sweep, radius, innerRadius, orientation);
          if (fit) return { ...fit, compact: variant.compact, metadataVisible: extraLines.length > 0 };
        }
      }
    }
  }
  // V3 keeps every original question/event on the disk. A supplied, traceable
  // short code can shrink on a dense disk; the pointer readout keeps the full
  // label large. We never silently merge, remove or invent a numbered entry.
  const denseText = compact || label;
  // Long exact bundles keep every question number. Tighten only the spacing
  // around + and the horizontal glyph width before reducing text height.
  const exactCode=/^(?:TN|TL|ĐS|C|TÍNH)\s+\d+(?:\s*[+–-]\s*\d+)*$/u.test(denseText);
  const unpadded=exactCode?denseText.replace(/\b0+(?=\d)/gu,''):denseText;
  const denseVariants = [...new Set([denseText, denseText.replace(/\s*\+\s*/gu, '+'),unpadded.replace(/\s*\+\s*/gu,'+')])];
  for (const fontSize of [22, 20, 18, 16, 14, 12, 10, 8]) {
    for (const horizontalScale of [1, .9, .8, .7, .6]) {
      for (const text of denseVariants) {
        const block = makeBlock(ctx, [{ text, size: fontSize, weight: 800 }]);
        const measured = { ...block, width: block.width * horizontalScale };
        for (const orientation of ['radial', 'tangential']) {
          const fit = fitBlock(measured, segment.sweep, radius, innerRadius, orientation);
          if (fit) return { ...fit, horizontalScale, compact: !!compact && compact !== label, metadataVisible: false, dense: true };
        }
      }
    }
  }
  return null; // An exceptionally tiny slice remains available in the pointer readout.
}

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r); ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawLabel(ctx, layout, segment, c, color, layoutRotation) {
  const mid = segment.mid - Math.PI / 2;
  let direction = mid + (layout.orientation === 'tangential' ? Math.PI / 2 : 0);
  const displayedDirection = normalizeAngle(direction + layoutRotation);
  if (displayedDirection > Math.PI / 2 && displayedDirection < Math.PI * 1.5) direction += Math.PI;
  ctx.save();
  ctx.translate(c + Math.cos(mid) * layout.radius, c + Math.sin(mid) * layout.radius);
  ctx.rotate(direction);
  if (layout.horizontalScale && layout.horizontalScale !== 1) ctx.scale(layout.horizontalScale, 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (const line of layout.lines) {
    const top = line.top - layout.height / 2;
    if (line.badge) {
      const width = line.width + line.padding * 3;
      const height = line.ascent + line.descent + line.padding * 2;
      roundRect(ctx, -width / 2, top, width, height, height / 2);
      ctx.fillStyle = color === INK_LIGHT ? '#15122566' : '#FFF8EDaa';
      ctx.fill();
      ctx.strokeStyle = color === INK_LIGHT ? '#FFF8ED88' : '#241B3444';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.font = `${line.weight} ${line.size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(line.text, 0, top + line.padding + line.ascent);
  }
  ctx.restore();
}

/** For crowded task wheels, show a numbered sector keyed to the full legend.
 * The precise arc/weight never changes. Names are never replaced with numbers.
 */
function drawDenseTaskNumber(ctx, segment, center, radius, color, layoutRotation) {
  const arcPixels = segment.sweep * radius;
  if (arcPixels < 13) return 0;
  const mid=segment.mid-Math.PI/2;
  let direction=mid;
  const facing=normalizeAngle(direction+layoutRotation);
  if(facing>Math.PI/2&&facing<Math.PI*1.5)direction+=Math.PI;
  const fontSize=Math.max(9,Math.min(12,Math.floor(arcPixels*.55)));
  ctx.save();
  ctx.translate(center+Math.cos(mid)*radius*.8,center+Math.sin(mid)*radius*.8);
  ctx.rotate(direction);
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillStyle=color;
  ctx.font=`800 ${fontSize}px ${FONT}`;
  ctx.fillText(String(segment.index+1),0,0);
  ctx.restore();
  return fontSize;
}

/** Fit the exact TL code radially into a very narrow but real weighted wedge.
 * Unlike a random number, this text is the actual frozen source combination.
 * Squash only its cross-sector height; preserve the full text along the spoke.
 */
function drawThinEssayCode(ctx,segment,center,radius,color,layoutRotation){
 const arcPixels=segment.sweep*radius;
 if(arcPixels<4.8)return 0;
 const label=String(segment.entry.label||'');
 if(!/^TL\s+[0-9]/u.test(label))return 0;
 const mid=segment.mid-Math.PI/2;
 let direction=mid;
 const facing=normalizeAngle(direction+layoutRotation);
 if(facing>Math.PI/2&&facing<Math.PI*1.5)direction+=Math.PI;
 const fontSize=Math.max(10,Math.min(13,Math.floor(arcPixels*1.55)));
 // Compressed vertically to stay within the true arc without changing odds.
 const verticalScale=Math.min(1,Math.max(.42,(arcPixels*.77)/fontSize));
 ctx.save();
 ctx.translate(center+Math.cos(mid)*radius*.68,center+Math.sin(mid)*radius*.68);
 ctx.rotate(direction);
 ctx.scale(1,verticalScale);
 ctx.font=`850 ${fontSize}px ${FONT}`;
 ctx.fillStyle=color;
 ctx.textAlign='center';
 ctx.textBaseline='middle';
 ctx.fillText(label,0,0,radius*.56);
 ctx.restore();
 return fontSize*verticalScale;
}

function paintDisk(canvas, state) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { size, dpr, geometry, layoutRotation, highlightIndex } = state;
  const c = size / 2, radius = c - Math.max(8, size * .022);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  if (size < 32) return; // A collapsed layout must not create an invalid arc.
  const segments = geometry.segments.length ? geometry.segments : wheelGeometry([
    { label: 'Chưa có mục', sublabel: 'Thêm lớp hoặc câu hỏi', weight: 1 },
  ]).segments;
  let compactCount = 0, overflowCount = 0, missingMetadataCount = 0, minLabelSize = Infinity, denseUnreadableCount = 0, numberedTaskCount = 0, essayCodeCount = 0;
  for (const segment of segments) {
    const { entry, index } = segment;
    const fill = rgb(entry.color) ? entry.color : WHEEL_PALETTE[((entry.colorIndex ?? index) % WHEEL_PALETTE.length + WHEEL_PALETTE.length) % WHEEL_PALETTE.length];
    const ink = wheelTextColor(fill);
    const start = segment.start - Math.PI / 2, end = segment.end - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(c, c); ctx.arc(c, c, radius, start, end); ctx.closePath();
    const gradient = ctx.createRadialGradient(c, c, radius * .12, c, c, radius);
    gradient.addColorStop(0, shade(fill, .76));
    gradient.addColorStop(.36, fill);
    gradient.addColorStop(.86, fill);
    gradient.addColorStop(1, shade(fill, .88));
    ctx.fillStyle = gradient;
    ctx.fill();
    if (segments.length > 1) {
      ctx.strokeStyle = '#211A36b3';
      // Dense task wheels keep their true weighted geometry. A thin seam
      // leaves each coloured sliver visible instead of covering it in ink.
      ctx.lineWidth = segments.length>80 ? Math.max(.65,Math.min(1.25,size/800)) : Math.max(1.5, Math.min(2.6, size / 270));
      ctx.stroke();
    }
    if (index === highlightIndex && geometry.segments.length) {
      ctx.save();
      ctx.strokeStyle = '#FFF3B5';
      ctx.lineWidth = Math.max(3, size * .007);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c, c, radius - 5, start + .005, end - .005);
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = Math.max(4, size * .012);
      ctx.stroke();
      ctx.restore();
    }
    // V6: never paint illegible glyphs into very narrow question/event slices.
    // The complete label stays available in the pointer reader and result card;
    // colour, weighted sweep and the chosen outcome remain unchanged.
    const isName = entry.kind === 'name' || entry.kind === 'player' || !!entry.playerId;
    const arcPixels = segment.sweep * radius;
    const denseTask = !isName && (segments.length >= 55 || arcPixels < 28);
    const suppressLabel = denseTask && arcPixels < Math.max(26, size * .036);
    const layout = suppressLabel ? null : labelLayout(ctx, entry, segment, size, radius);
    if (layout && (!denseTask || Math.min(...layout.lines.filter(line=>!line.secondary).map(line=>line.size)) >= 16)) {
      drawLabel(ctx, layout, segment, c, ink, layoutRotation);
      minLabelSize = Math.min(minLabelSize, ...layout.lines.filter(line => !line.secondary).map(line => line.size));
      if (layout.compact) compactCount += 1;
      if ((entry.sublabel || entry.meta || entry.badge) && !layout.metadataVisible) missingMetadataCount += 1;
    } else if (!isName && entry.exactNumbers) {
      const exactSize=drawThinEssayCode(ctx,segment,c,radius,ink,layoutRotation);
      if(exactSize){
        essayCodeCount+=1;
        minLabelSize=Math.min(minLabelSize,exactSize);
      }else{
        overflowCount+=1;
        denseUnreadableCount+=1;
      }
    } else if (!isName && (segments.length >= 55 || arcPixels < 28)) {
      const numberedSize=drawDenseTaskNumber(ctx, segment, c, radius, ink, layoutRotation);
      if(numberedSize){
        numberedTaskCount+=1;
        minLabelSize=Math.min(minLabelSize,numberedSize);
        if(entry.sublabel||entry.meta||entry.badge)missingMetadataCount+=1;
      }else{
        overflowCount+=1;
        denseUnreadableCount+=1;
      }
    } else {
      overflowCount += 1;
      if (!isName) denseUnreadableCount += 1;
    }
  }
  ctx.beginPath(); ctx.arc(c, c, radius, 0, TAU);
  ctx.strokeStyle = '#FFF8ED55'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(c, c, size * .101, 0, TAU);
  ctx.fillStyle = '#211A36'; ctx.fill();
  ctx.strokeStyle = '#F6C85F'; ctx.lineWidth = Math.max(2, size * .005); ctx.stroke();
  if (canvas.dataset) {
    canvas.dataset.compactLabels = String(compactCount);
    canvas.dataset.labelOverflow = String(overflowCount);
    canvas.dataset.metadataInLegend = String(missingMetadataCount);
    canvas.dataset.minLabelPx = Number.isFinite(minLabelSize) ? String(minLabelSize) : '0';
    canvas.dataset.segmentCount = String(geometry.segments.length);
    canvas.dataset.denseDisk = String(geometry.segments.length>80);
    canvas.dataset.denseUnlabeled = String(denseUnreadableCount);
    canvas.dataset.denseNumbered = String(numberedTaskCount);
    canvas.dataset.exactEssayCodes = String(essayCodeCount);
  }
}

function setRotation(canvas, rotation) {
  const state = canvasStates.get(canvas);
  if (state) state.rotation = rotation;
  if (canvas?.style) {
    canvas.style.transformOrigin = '50% 50%';
    canvas.style.transform = `rotate(${rotation}rad)`;
  }
}

/**
 * Renders a cached disk; subsequent rotation changes only its CSS transform.
 * compactLabel must have an app-visible legend; no generated/truncated names.
 */
export function drawWheel(canvas, entries, rotation = 0, options = {}) {
  if (!canvas) return;
  const geometry = wheelGeometry(entries);
  const bounds = canvas.getBoundingClientRect();
  // BoundingClientRect includes CSS rotation, so use untransformed layout size.
  const width = canvas.clientWidth || bounds.width || 540;
  const height = canvas.clientHeight || bounds.height || width;
  const size = Math.max(1, Math.min(width, height));
  const dpr = Math.max(1, Math.min(globalThis.devicePixelRatio || 1, 2));
  const pixelSize = Math.round(size * dpr);
  const layoutRotation = options.layoutRotation ?? rotation;
  const highlightIndex = options.highlightIndex ?? -1;
  const signature = JSON.stringify(entries.map(entry => [entry.id, entry.kind, entry.playerId, entry.weight, entry.label, entry.fullName, entry.compactLabel, entry.code, entry.shortLabel, entry.sublabel, entry.meta, entry.badge, entry.color, entry.colorIndex]));
  const previous = canvasStates.get(canvas);
  const repaint = !previous || previous.signature !== signature || previous.pixelSize !== pixelSize
    || previous.fontRevision !== fontRevision || previous.highlightIndex !== highlightIndex
    || previous.layoutRotation !== layoutRotation || previous.dpr !== dpr;
  if (canvas.width !== pixelSize || canvas.height !== pixelSize) {
    canvas.width = pixelSize;
    canvas.height = pixelSize;
  }
  const state = { entries, geometry, signature, size, dpr, pixelSize, layoutRotation, rotation, highlightIndex, fontRevision };
  canvasStates.set(canvas, state);
  if (repaint) paintDisk(canvas, state);
  setRotation(canvas, rotation);
  observeCanvas(canvas);
  void loadWheelFonts();
  return { ...geometry, size, overflow: Number(canvas.dataset?.labelOverflow || 0) };
}

let soundEnabled = true;
const soundTimers = new Set();

export function stopAudio() {
  stopAllAudio();
  soundTimers.forEach(timer => clearTimeout(timer));
  soundTimers.clear();
}

export function setSoundEnabled(enabled) {
  soundEnabled = Boolean(enabled);
  configureAudio({ sound: soundEnabled });
  if (!soundEnabled) stopAudio();
}

function canPlay(enabled) {
  let allowed = false;
  try { allowed = typeof enabled === 'function' ? enabled() : enabled; } catch { /* Treat a stale UI getter as muted. */ }
  if (!allowed || !soundEnabled || globalThis.document?.hidden) {
    stopAudio();
    return false;
  }
  return true;
}

/** Short synthesized cues are local/offline and start only after user action. */
export function tone(enabled, frequency = 650, duration = .035, options = {}) {
  if (!canPlay(enabled)) return;
  return playFallbackTone(frequency, duration, options);
}

export function playCue(kind, enabled = true) {
  if (!canPlay(enabled)) return;
  if (playAudioCue(kind)) return;
  if (kind === 'tick') { tone(enabled, 590, .025, { volume: .024, endFrequency: 420 }); return; }
  if (kind === 'click') { tone(enabled, 420, .035, { volume: .025, endFrequency: 260 }); return; }
  if (kind === 'stop') { tone(enabled, 285, .15, { volume: .05, endFrequency: 155 }); return; }
  const notes = kind === 'safe' ? [783.99, 987.77, 1174.66] : [659.25, 987.77, 1318.51];
  notes.forEach((frequency, index) => {
    if (index === 0) tone(enabled, frequency, .14, { volume: .032 });
    else {
      const timer = setTimeout(() => {
        soundTimers.delete(timer);
        tone(enabled, frequency, .16, { volume: .032 });
      }, index * 90);
      soundTimers.add(timer);
    }
  });
}

function normalizeAnimationOptions(soundOrOptions, extraOptions) {
  if (soundOrOptions && typeof soundOrOptions === 'object') return { ...soundOrOptions, ...extraOptions };
  return { sound: soundOrOptions, ...extraOptions };
}

/**
 * Resolves at the start of the reveal (6s cinematic + a 1s UI reveal).
 * Reduced motion resolves with a static result, for the UI's 180ms fade.
 * Skip, abort, detach and cancellation all settle once at the SAME saved target;
 * none reject or draw another random result. The Promise also has skip/cancel.
 */
export function animateWheel(canvas, entries, pickedIndex, start = 0, soundOrOptions = true, extraOptions = {}) {
  const options = normalizeAnimationOptions(soundOrOptions, extraOptions);
  const geometry = wheelGeometry(entries);
  const timeline = wheelTimeline(options.speed);
  const prefersReduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
  const reduced = options.motion === 'reduced' || (options.motion !== 'full' && options.motion !== 'light' && prefersReduced);
  const finishAngle = targetRotation(geometry, pickedIndex, start, reduced ? 0 : timeline.turns);
  const resultAngle = normalizeAngle(finishAngle);
  animations.get(canvas)?.finish('replaced');
  let resolvePromise;
  const promise = new Promise(resolve => { resolvePromise = resolve; });
  let raf = 0, done = false, phase = '', stopped = false;
  let previousAngle = start, lastTickAt = -Infinity, lastPointerAt = -Infinity, lastPointerIndex = -1;
  const delay = Math.max(0, Math.min(1500, Number(options.delay) || 0));
  const started = (globalThis.performance?.now?.() ?? 0) + delay;
  const sound = options.sound ?? true;
  const audioOwner = options.audioOwner !== false;
  let audioRun = null, musicAllowed = false, clicked = false, pointerSettled = false;
  const updatePointer = (angle, timestamp = Infinity, settled = false) => {
    if (pointerSettled) return;
    const index = pointerIndex(geometry, angle);
    if (index < 0) return;
    const throttle = phase === 'cruise' || phase === 'accelerate' ? 180 : 80;
    if (!settled && (index === lastPointerIndex || timestamp - lastPointerAt < throttle)) return;
    lastPointerIndex = index; lastPointerAt = timestamp;
    if (settled) pointerSettled = true;
    try { options.onPointer?.({ entry: entries[index], index, angle, phase, settled }); } catch {}
  };
  const setPhase = (next, reason = 'complete') => {
    if (phase === next) return;
    phase = next;
    if (canvas?.dataset) canvas.dataset.wheelPhase = next;
    if (canvas?.parentElement?.dataset) canvas.parentElement.dataset.wheelPhase = next;
    const detail = { reason, angle: resultAngle, duration: timeline.duration,
      revealDuration: reduced || reason !== 'complete' ? 180 : timeline.revealDuration };
    try { options.onPhase?.(next, detail); } catch { /* A visual callback cannot lose the committed outcome. */ }
  };
  const paintFinal = () => {
    if (canvas && canvas.isConnected !== false) {
      try {
        drawWheel(canvas, entries, finishAngle, { highlightIndex: pickedIndex, layoutRotation: finishAngle });
      } catch {
        // A context lost during scene teardown must still resolve the stored draw.
        if (canvas.dataset) canvas.dataset.wheelRenderError = 'true';
      }
    }
    updatePointer(finishAngle, Infinity, true);
  };
  const finish = (reason = 'complete') => {
    if (done) return false;
    done = true;
    if (raf) globalThis.cancelAnimationFrame?.(raf);
    options.signal?.removeEventListener?.('abort', abort);
    globalThis.document?.removeEventListener?.('visibilitychange', visibilityChange);
    if (audioOwner) {
      if (reason !== 'complete') stopAudio();
      else if (audioRun) endSpinAudio(audioRun);
    }
    if (canvas?.style) canvas.style.willChange = '';
    if (animations.get(canvas)?.promise === promise) animations.delete(canvas);
    paintFinal();
    if (!['cancel', 'detached', 'replaced', 'aborted'].includes(reason)) setPhase('reveal', reason);
    resolvePromise(resultAngle);
    return true;
  };
  const abort = () => finish('aborted');
  const visibilityChange = () => {
    if (globalThis.document?.hidden) finish('hidden');
  };
  promise.skip = () => { finish('skip'); return promise; };
  promise.cancel = () => { finish('cancel'); return promise; };
  if (canvas) animations.set(canvas, { finish, promise });
  if (canvas?.parentElement?.style?.setProperty) {
    canvas.parentElement.style.setProperty('--spin-ms', timeline.duration + 'ms');
    canvas.parentElement.style.setProperty('--charge-ms', timeline.motionStart - timeline.pressEnd + 'ms');
  }
  if (canvas?.style) canvas.style.willChange = reduced ? '' : 'transform';
  if (options.signal?.aborted) { finish('aborted'); return promise; }
  if (!canvas || canvas.isConnected === false || typeof requestAnimationFrame !== 'function') {
    finish('detached'); return promise;
  }
  options.signal?.addEventListener?.('abort', abort, { once: true });
  globalThis.document?.addEventListener?.('visibilitychange', visibilityChange);
  if (globalThis.document?.hidden) { finish('hidden'); return promise; }
  if (reduced) { finish('reduced'); return promise; }
  try { drawWheel(canvas, entries, start, { layoutRotation: start }); }
  catch { finish('render-unavailable'); return promise; }
  setPhase(delay ? 'waiting' : 'press');
  updatePointer(start, started, false);
  musicAllowed = audioOwner && canPlay(sound);
  if (musicAllowed) audioRun = startSpinAudio({ duration: timeline.duration, delay });
  function frame(timestamp) {
    if (done) return;
    if (canvas.isConnected === false) { finish('detached'); return; }
    const elapsed = timestamp - started;
    if (elapsed < 0) { raf = requestAnimationFrame(frame); return; }
    if (!clicked) { clicked = true; if (audioOwner) playCue('click', sound); }
    const motion = wheelMotionAt(elapsed, timeline.duration);
    if (elapsed >= timeline.revealAt) {
      if (!stopped) paintFinal();
      finish('complete');
      return;
    }
    setPhase(motion.phase);
    const rotation = start + (finishAngle - start) * motion.progress;
    setRotation(canvas, rotation);
    updatePointer(rotation, timestamp);
    if (motion.phase === 'settled' && !stopped) {
      stopped = true;
      paintFinal();
      if (audioOwner) playCue('stop', sound);
    } else if (motion.progress > 0 && motion.progress < 1) {
      const crossed = boundaryCrossings(geometry, previousAngle, rotation);
      if (crossed && timestamp - lastTickAt >= TICK_INTERVAL) {
        if (audioOwner) playCue('tick', sound);
        lastTickAt = timestamp;
      }
    }
    previousAngle = rotation;
    // The getter is also polled on frames without a seam, so mute is immediate.
    if (audioOwner) {
      const allowed = canPlay(sound);
      if (allowed && !musicAllowed) audioRun = startSpinAudio({ duration: timeline.duration, elapsed });
      if (!allowed && musicAllowed) stopAudio();
      musicAllowed = allowed;
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  return promise;
}

export function skipWheel(canvas) {
  return animations.get(canvas)?.finish('skip') ?? false;
}

export function cancelWheel(canvas) {
  return animations.get(canvas)?.finish('cancel') ?? false;
}
