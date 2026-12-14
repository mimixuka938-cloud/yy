import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAU, WHEEL_PALETTE, wheelGeometry, targetRotation, pointerIndex,
  boundaryCrossings, normalizeAngle, wheelTimeline, wheelMotionAt,
  wheelTextColor, animateWheel, drawWheel, skipWheel, cancelWheel,
  tone, playCue, setSoundEnabled, stopAudio,
} from '../wheel.mjs';

const close = (actual, expected, epsilon = 1e-10) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} ≠ ${expected}`);

test('weighted geometry gives ×8 eight times the visible area and closes exactly', () => {
  const entries = [{ weight: 1 }, { weight: 8 }, { weight: 1 }];
  const geometry = wheelGeometry(entries);
  assert.equal(geometry.total, 10);
  close(geometry.segments[1].sweep / geometry.segments[0].sweep, 8);
  assert.equal(geometry.segments[2].end, TAU);
  close(geometry.segments.reduce((sum, segment) => sum + segment.sweep, 0), TAU);
});

test('every weighted result ends centred under the 12 o’clock pointer', () => {
  const pools = [
    [1], [1, 8, 1], [0, 3, 0, 2], Array(40).fill(1),
    [...Array(42).fill(70 / 42), 7, 4, 1, 5, 5, 3, 2, 3],
  ];
  for (const weights of pools) {
    const geometry = wheelGeometry(weights.map(weight => ({ weight })));
    for (const segment of geometry.segments) {
      for (const start of [0, .13, Math.PI, -20.1, 105.76]) {
        for (const turns of [0, 3, 5, 6]) {
          const target = targetRotation(geometry, segment.index, start, turns);
          assert.equal(pointerIndex(geometry, target), segment.index);
          close(normalizeAngle(-target), segment.mid);
          assert.ok(target >= start + TAU * turns - 1e-10);
          assert.ok(target < start + TAU * (turns + 1) + 1e-10);
        }
      }
    }
  }
});

test('zero weight is invisible; invalid geometry cannot invent a chance', () => {
  const geometry = wheelGeometry([{ weight: 0 }, { weight: 2 }, { weight: 0 }, { weight: 3 }]);
  assert.deepEqual(geometry.segments.map(segment => segment.index), [1, 3]);
  assert.equal(pointerIndex([], 0), -1);
  assert.throws(() => targetRotation(geometry, 0), /đủ điều kiện/);
  for (const weight of [-1, Infinity, NaN, '1', undefined]) {
    assert.throws(() => wheelGeometry([{ weight }]), /Trọng số/);
  }
});

test('ticks use real unequal seams and never a synthetic equal-bin cadence', () => {
  const geometry = wheelGeometry([{ weight: 8 }, { weight: 1 }, { weight: 1 }]);
  assert.equal(boundaryCrossings(geometry, 0, .6), 0);
  assert.equal(boundaryCrossings(geometry, .6, .7), 1);
  assert.equal(boundaryCrossings(geometry, .7, 1.3), 1);
  assert.equal(boundaryCrossings(geometry, 1.3, 6.2), 0);
  assert.equal(boundaryCrossings(geometry, 6.2, 6.4), 1);
  assert.equal(boundaryCrossings(geometry, 0, TAU * 5), 15);
  assert.equal(boundaryCrossings(geometry, TAU * 5, 0), 15);
  assert.equal(boundaryCrossings([{ weight: 1 }], 0, TAU * 5), 0);
});

test('normal, fast and cinematic timing reserve the reveal inside total duration', () => {
  for (const [speed, total] of [['normal', 3400], ['fast', 2000], ['cinematic', 4200]]) {
    const timeline = wheelTimeline(speed);
    assert.equal(timeline.duration, total);
    close(timeline.revealAt + timeline.revealDuration, total);
    assert.equal(wheelMotionAt(timeline.settleAt + .001, total).progress, 1);
    assert.equal(wheelMotionAt(timeline.motionStart, total).progress, 0);
  }
});

test('wheel angle and velocity are continuous through each motion phase without a bounce', () => {
  for (const boundary of [350, 850, 1900, 2900]) {
    const before = wheelMotionAt(boundary - .001), after = wheelMotionAt(boundary + .001);
    close(before.progress, after.progress, .000002);
    close(before.velocity, after.velocity, .00000001);
  }
  let previous = 0;
  for (let elapsed = 0; elapsed <= 3500; elapsed += 5) {
    const motion = wheelMotionAt(elapsed);
    assert.ok(motion.progress >= previous && motion.progress <= 1);
    assert.ok(motion.velocity >= 0);
    previous = motion.progress;
  }
  assert.equal(wheelMotionAt(0).velocity, 0);
  assert.equal(wheelMotionAt(2900).velocity, 0);
  assert.equal(wheelMotionAt(3500).velocity, 0);
});

test('the specified wheel palette uses its readable dark/light ink pairs', () => {
  assert.deepEqual(WHEEL_PALETTE.map(wheelTextColor), [
    '#F8F5FF', '#F8F5FF', '#F8F5FF', '#241B34', '#F8F5FF', '#241B34',
  ]);
});

function fakeCanvas(size = 540) {
  const calls = { labels: 0 };
  const context = new Proxy({
    font: '',
    measureText(text) {
      const fontSize = Number(this.font.match(/ ([\d.]+)px/)?.[1] || 28);
      return { width: text.length * fontSize * .55, actualBoundingBoxAscent: fontSize * .75, actualBoundingBoxDescent: fontSize * .08 };
    },
    createRadialGradient() { return { addColorStop() {} }; },
    fillText() { calls.labels += 1; },
  }, { get(target, name) { return name in target ? target[name] : () => {}; } });
  return {
    width: 0, height: 0, clientWidth: size, clientHeight: size, style: {}, dataset: {}, isConnected: true, calls,
    getBoundingClientRect() { return { width: this.clientWidth, height: this.clientHeight }; },
    getContext() { return context; },
  };
}

function fakeFrames(t) {
  let nextId = 1;
  const frames = new Map();
  const saved = { request: globalThis.requestAnimationFrame, cancel: globalThis.cancelAnimationFrame };
  globalThis.requestAnimationFrame = callback => { const id = nextId++; frames.set(id, callback); return id; };
  globalThis.cancelAnimationFrame = id => frames.delete(id);
  t.after(() => {
    if (saved.request) globalThis.requestAnimationFrame = saved.request; else delete globalThis.requestAnimationFrame;
    if (saved.cancel) globalThis.cancelAnimationFrame = saved.cancel; else delete globalThis.cancelAnimationFrame;
    stopAudio();
  });
  return {
    advance(timestamp) {
      const ready = [...frames.values()]; frames.clear();
      ready.forEach(callback => callback(timestamp));
    },
    get pending() { return frames.size; },
  };
}

const labelled = [
  { label: 'Minh An', compactLabel: '01', kind: 'player', weight: 1 },
  { label: 'Ngọc Bình', compactLabel: '02', kind: 'player', weight: 8, badge: '8 VÉ' },
  { label: 'Thùy Dương', compactLabel: '03', kind: 'player', weight: 1 },
];

test('animation transforms a cached disk and skip resolves exactly once at the saved winner', async t => {
  const frames = fakeFrames(t), canvas = fakeCanvas(), phases = [];
  const base = performance.now();
  const promise = animateWheel(canvas, labelled, 1, .9, { sound: false, onPhase: phase => phases.push(phase) });
  const labelsBefore = canvas.calls.labels;
  for (const elapsed of [400, 900, 1500, 2000]) frames.advance(base + elapsed);
  assert.equal(canvas.calls.labels, labelsBefore, 'text is not drawn again every animation frame');
  assert.match(canvas.style.transform, /^rotate\(/);
  let resolved = 0;
  promise.then(() => { resolved += 1; });
  assert.equal(skipWheel(canvas), true);
  assert.equal(skipWheel(canvas), false);
  promise.cancel();
  assert.equal(pointerIndex(labelled, await promise), 1);
  await Promise.resolve();
  assert.equal(resolved, 1);
  assert.equal(frames.pending, 0);
  assert.equal(phases.filter(phase => phase === 'reveal').length, 1);
});

test('normal completion, reduced motion, cancellation, abort and detach share one target', async t => {
  const frames = fakeFrames(t), angles = [];
  const base = performance.now();
  let canvas = fakeCanvas();
  let promise = animateWheel(canvas, labelled, 2, 1.4, false);
  frames.advance(base + 4000);
  angles.push(await promise);
  canvas = fakeCanvas();
  promise = animateWheel(canvas, labelled, 2, 1.4, { sound: false, motion: 'reduced' });
  angles.push(await promise);
  assert.equal(frames.pending, 0);
  canvas = fakeCanvas();
  promise = animateWheel(canvas, labelled, 2, 1.4, false);
  assert.equal(cancelWheel(canvas), true);
  angles.push(await promise);
  const controller = new AbortController();
  canvas = fakeCanvas();
  promise = animateWheel(canvas, labelled, 2, 1.4, { sound: false, signal: controller.signal });
  controller.abort();
  angles.push(await promise);
  canvas = fakeCanvas();
  promise = animateWheel(canvas, labelled, 2, 1.4, false);
  canvas.isConnected = false;
  frames.advance(base + 4500);
  angles.push(await promise);
  angles.forEach(angle => { close(angle, angles[0]); assert.equal(pointerIndex(labelled, angle), 2); });
  assert.equal(frames.pending, 0);
});

test('resize uses layout size rather than the rotated bounding box and keeps the angle', () => {
  const canvas = fakeCanvas();
  canvas.getBoundingClientRect = () => ({ width: 763.67, height: 763.67 });
  drawWheel(canvas, labelled, Math.PI / 4);
  assert.equal(canvas.width, 540);
  canvas.clientWidth = 600; canvas.clientHeight = 600;
  drawWheel(canvas, labelled, Math.PI / 4);
  assert.equal(canvas.width, 600);
  assert.equal(canvas.style.transform, `rotate(${Math.PI / 4}rad)`);
});

test('losing the drawing context during teardown cannot strand a committed result', async t => {
  fakeFrames(t);
  const canvas = fakeCanvas();
  const promise = animateWheel(canvas, labelled, 1, .3, false);
  canvas.getContext = () => { throw new Error('Context was lost'); };
  assert.equal(skipWheel(canvas), true);
  assert.equal(pointerIndex(labelled, await promise), 1);
  assert.equal(canvas.dataset.wheelRenderError, 'true');
});

test('muting immediately stops active audio and cancels pending cue notes', async t => {
  const oldAudio = globalThis.AudioContext;
  const oscillators = [];
  class TestAudio {
    state = 'running'; currentTime = 0; destination = {};
    createOscillator() {
      const oscillator = { frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        stops: [], connect() {}, disconnect() {}, start() {}, stop(when) { this.stops.push(when); } };
      oscillators.push(oscillator); return oscillator;
    }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }; }
  }
  globalThis.AudioContext = TestAudio;
  t.after(() => { stopAudio(); setSoundEnabled(true); if (oldAudio) globalThis.AudioContext = oldAudio; else delete globalThis.AudioContext; });
  setSoundEnabled(true);
  tone(true, 650, .2);
  playCue('safe', true);
  assert.equal(oscillators.length, 2);
  setSoundEnabled(false);
  oscillators.forEach(oscillator => assert.equal(oscillator.stops.at(-1), undefined));
  await new Promise(resolve => setTimeout(resolve, 210));
  assert.equal(oscillators.length, 2, 'no scheduled note starts after mute');
});
