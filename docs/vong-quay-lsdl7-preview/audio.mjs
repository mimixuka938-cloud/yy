/**
 * One mixer for the classroom: rendered original music, short recorded cues,
 * and one active spin even when two canvases animate. Nothing autoplays on load.
 */
const BASE = new URL('./assets/audio/', import.meta.url);
const percent = (value, fallback) => Number.isFinite(Number(value)) ? Math.min(100, Math.max(0, Number(value))) : fallback;
const ALIASES = { event: 'lucky', double: 'multiplier', quad: 'multiplier', oct: 'multiplier',
  clone2: 'multiplier', clone4: 'multiplier', clone8: 'multiplier', protect: 'shield',
  resurrection: 'revive', success: 'safe', wrong: 'encourage' };

export class ClassroomAudio {
  constructor(environment = globalThis) {
    this.env = environment;
    this.config = { sound: true, musicVolume: 25, sfxVolume: 50, masterVolume: 60 };
    this.scene = 'silent';
    this.raw = new Map();
    this.buffers = new Map();
    this.voices = new Set();
    this.timers = new Set();
    this.serial = 0;
    this.previewSerial = 0;
    this.unlocked = false;
    this.error = '';
    this.visibilityHandler = () => { if (this.env.document?.hidden) this.stopAll(); };
    this.env.document?.addEventListener?.('visibilitychange', this.visibilityHandler);
  }

  now() { return this.env.performance?.now?.() ?? Date.now(); }
  allowed() { return this.config.sound && !this.env.document?.hidden; }

  configure(options = {}) {
    if (typeof options.sound === 'boolean') this.config.sound = options.sound;
    for (const key of ['musicVolume', 'sfxVolume', 'masterVolume']) {
      if (options[key] !== undefined) this.config[key] = percent(options[key], this.config[key]);
    }
    if (!this.config.sound) this.stopAll();
    this.applyLevels();
    return { ...this.config };
  }

  status() {
    return { ...this.config, scene: this.scene, unlocked: this.unlocked,
      loading: !!this.loading, ready: this.buffers.has('lobby') && this.buffers.has('cues'),
      activeVoices: this.voices.size, spinning: !!this.activeSpin, preview: this.scene === 'preview',
      error: this.error };
  }

  createContext() {
    if (this.context && this.context.state !== 'closed') return this.context;
    const Audio = this.env.AudioContext || this.env.webkitAudioContext;
    if (!Audio) return null;
    try {
      const context = new Audio();
      this.context = context;
      this.master = context.createGain();
      this.music = context.createGain();
      this.sfx = context.createGain();
      this.music.connect(this.master); this.sfx.connect(this.master);
      if (typeof context.createDynamicsCompressor === 'function') {
        this.limiter = context.createDynamicsCompressor();
        this.limiter.threshold.value = -8;
        this.limiter.knee.value = 5;
        this.limiter.ratio.value = 8;
        this.limiter.attack.value = .003;
        this.limiter.release.value = .12;
        this.master.connect(this.limiter); this.limiter.connect(context.destination);
      } else this.master.connect(context.destination);
      this.applyLevels(true);
      return context;
    } catch { this.error = 'Trình duyệt chưa mở được âm thanh.'; return null; }
  }

  ramp(param, value, seconds = .035) {
    if (!param || !this.context) return;
    const at = this.context.currentTime;
    try {
      param.cancelScheduledValues?.(at);
      if (seconds <= 0) param.setValueAtTime(value, at);
      else if (param.setTargetAtTime) param.setTargetAtTime(value, at, Math.max(.004, seconds / 4));
      else param.setValueAtTime(value, at);
    } catch { /* A closed context never blocks the classroom controller. */ }
  }

  applyLevels(immediate = false) {
    const enabled = this.allowed();
    const quiet = this.scene === 'board' || this.scene === 'silent';
    this.ramp(this.master?.gain, enabled ? this.config.masterVolume / 100 : 0, immediate ? 0 : .02);
    this.ramp(this.sfx?.gain, this.config.sfxVolume / 100, immediate ? 0 : .025);
    this.ramp(this.music?.gain, quiet ? 0 : this.config.musicVolume / 100, immediate ? 0 : quiet ? .25 : .35);
  }

  async prepare() {
    if (this.prepared) return this.prepared;
    if (!this.env.document || typeof this.env.fetch !== 'function') return false;
    this.loading = true;
    this.prepared = (async () => {
      try {
        const response = await this.env.fetch(new URL('manifest.json', BASE));
        if (!response.ok) throw new Error('manifest');
        const manifest = await response.json();
        if (!manifest || manifest.version !== 1 || !manifest.assets || !manifest.cues) throw new Error('manifest');
        this.manifest = manifest;
        const results = await Promise.allSettled(Object.entries(manifest.assets).map(async ([key, meta]) => {
          if (!/^[a-z0-9-]+\.ogg$/.test(meta.file)) throw new Error('asset name');
          const fetched = await this.env.fetch(new URL(meta.file, BASE));
          if (!fetched.ok) throw new Error(key);
          this.raw.set(key, await fetched.arrayBuffer());
        }));
        if (results.some(item => item.status === 'rejected')) this.error = 'Một số tệp nhạc chưa tải được. Trò chơi vẫn dùng được.';
        return this.raw.size > 0;
      } catch {
        this.error = 'Nhạc chưa tải được. Trò chơi vẫn dùng được.';
        return false;
      } finally { this.loading = false; }
    })();
    return this.prepared;
  }

  async decode() {
    if (this.decoding) return this.decoding;
    if (!this.context || typeof this.context.decodeAudioData !== 'function') return false;
    this.decoding = (async () => {
      await this.prepare();
      const results = await Promise.allSettled([...this.raw.entries()].map(async ([key, bytes]) => {
        if (!this.buffers.has(key)) this.buffers.set(key, await this.context.decodeAudioData(bytes.slice(0)));
      }));
      if (results.some(result => result.status === 'rejected')) this.error = 'Trình duyệt chưa đọc được một số tệp nhạc.';
      return this.buffers.size > 0;
    })();
    return this.decoding;
  }

  /** Call directly in a click/keydown handler, before awaiting fullscreen. */
  async unlock() {
    if (!this.allowed()) return false;
    const context = this.createContext();
    if (!context) return false;
    try {
      // resume is invoked synchronously while user activation is still present.
      const resume = context.state === 'suspended' ? context.resume() : Promise.resolve();
      await Promise.all([resume, this.decode()]);
      this.unlocked = context.state === 'running';
      if (this.unlocked && this.allowed() && this.scene === 'idle' && !this.activeSpin) this.startLobby();
      return this.unlocked;
    } catch { this.unlocked = false; return false; }
  }

  stopVoice(voice) {
    if (!this.voices.has(voice)) return;
    this.voices.delete(voice);
    const now = this.context?.currentTime || 0;
    try {
      voice.gain.gain.cancelScheduledValues?.(now);
      voice.gain.gain.setTargetAtTime?.(0, now, .004);
      voice.source.stop(now + .025);
    } catch { /* May already have ended. */ }
    voice.source.onended = () => {
      try { voice.source.disconnect(); voice.gain.disconnect(); } catch {}
    };
  }

  stopCategory(category) {
    for (const voice of [...this.voices]) if (voice.category === category) this.stopVoice(voice);
  }

  source(key, { category = 'sfx', gain = 1, offset = 0, duration, loop = false } = {}) {
    if (!this.unlocked || !this.allowed() || this.context?.state !== 'running') return false;
    const buffer = this.buffers.get(key);
    if (!buffer || offset >= buffer.duration) return false;
    const count = [...this.voices].filter(voice => voice.category === category).length;
    if (count >= (category === 'sfx' ? 8 : 4)) return true; // Drop excess, never stack a fallback sound.
    try {
      const source = this.context.createBufferSource(), voiceGain = this.context.createGain();
      source.buffer = buffer; source.loop = loop;
      voiceGain.gain.setValueAtTime(gain, this.context.currentTime);
      source.connect(voiceGain); voiceGain.connect(category === 'sfx' ? this.sfx : this.music);
      const voice = { source, gain: voiceGain, category, key };
      this.voices.add(voice);
      source.onended = () => {
        this.voices.delete(voice);
        try { source.disconnect(); voiceGain.disconnect(); } catch {}
      };
      if (Number.isFinite(duration)) source.start(0, Math.max(0, offset), Math.min(duration, buffer.duration - offset));
      else source.start(0, Math.max(0, offset));
      return true;
    } catch { return false; }
  }

  startLobby() {
    if (this.scene !== 'idle' || this.activeSpin || !this.allowed() || !this.unlocked) return false;
    if ([...this.voices].some(voice => voice.category === 'lobby')) return true;
    return this.source('lobby', { category: 'lobby', loop: true });
  }

  setScene(scene) {
    if (!['idle', 'board', 'silent'].includes(scene)) scene = 'silent';
    // Rendering a spinning canvas must not start a second lobby track.
    if (this.activeSpin && scene === 'idle') return;
    if (this.scene === 'preview') this.cancelPreview();
    this.scene = scene;
    if (scene !== 'idle') this.stopCategory('lobby');
    if (scene === 'board' || scene === 'silent') this.endSpin();
    this.applyLevels();
    if (scene === 'idle') this.startLobby();
  }

  /** Returns a token; only its owner may end this spin's music. */
  startSpin({ duration = 7000, delay = 0, elapsed = 0 } = {}) {
    this.cancelPreview();
    this.stopCategory('lobby'); this.stopCategory('spin');
    const token = { id: ++this.serial };
    this.activeSpin = token;
    this.scene = 'spin'; this.applyLevels();
    const start = this.now() + Math.max(0, Number(delay) || 0) - Math.max(0, Number(elapsed) || 0);
    const total = Math.max(1500, Math.min(10000, Number(duration) || 7000));
    const play = () => {
      if (this.activeSpin?.id !== token.id || !this.allowed()) return;
      const elapsed = Math.max(0, (this.now() - start) / 1000);
      if (elapsed >= total / 1000) return;
      const keys = total >= 6000 ? ['spinBody', 'spinRhythm', 'spinAir'] : total >= 3800 ? ['spinNormal'] : ['spinFast'];
      for (const key of keys) this.source(key, { category: 'spin', offset: elapsed, duration: total / 1000 - elapsed });
    };
    const ready = () => {
      const wait = start - this.now();
      if (wait > 0) this.timer(play, wait); else play();
    };
    if (this.unlocked && this.buffers.size) ready();
    else void this.unlock().then(ready);
    return token;
  }

  endSpin(token) {
    if (token && this.activeSpin?.id !== token.id) return;
    this.activeSpin = null;
    this.serial += 1;
    this.stopCategory('spin');
  }

  playCue(kind) {
    kind = ALIASES[kind] || kind;
    const cue = this.manifest?.cues?.[kind];
    if (!cue || !this.buffers.has('cues')) return false;
    return this.source('cues', { category: 'sfx', offset: cue.offset, duration: cue.duration,
      gain: kind === 'tick' ? .7 : kind === 'click' ? .8 : 1 });
  }

  /** Tiny local fallback if recordings are not ready; shares this same mixer. */
  fallbackTone(frequency = 650, duration = .035, options = {}) {
    if (!this.allowed() || !this.config.masterVolume || !this.config.sfxVolume) return false;
    const context = this.createContext();
    if (!context || typeof context.createOscillator !== 'function') return false;
    try {
      if (context.state === 'suspended') context.resume()?.catch?.(() => {});
      if ([...this.voices].filter(v => v.category === 'sfx').length >= 6) return false;
      const source = context.createOscillator(), gain = context.createGain();
      const now = context.currentTime, length = Math.max(.015, Math.min(.6, duration));
      source.type = options.type || 'sine';
      source.frequency.setValueAtTime(frequency, now);
      if (options.endFrequency) source.frequency.exponentialRampToValueAtTime(options.endFrequency, now + length);
      gain.gain.setValueAtTime(.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(.0001, options.volume ?? .038), now + Math.min(.005, length / 3));
      gain.gain.exponentialRampToValueAtTime(.0001, now + length);
      source.connect(gain); gain.connect(this.sfx);
      const voice = {source,gain,category:'sfx',key:'fallback'};
      this.voices.add(voice);
      source.onended = () => {
        this.voices.delete(voice);
        try {source.disconnect();gain.disconnect();} catch {}
      };
      source.start(now); source.stop(now + length + .008);
      return true;
    } catch { return false; }
  }

  timer(callback, ms) {
    const schedule = this.env.setTimeout || setTimeout;
    const id = schedule(() => { this.timers.delete(id); callback(); }, Math.max(0, ms));
    this.timers.add(id); return id;
  }

  clearTimers() {
    const clear = this.env.clearTimeout || clearTimeout;
    for (const id of this.timers) clear(id);
    this.timers.clear();
  }

  cancelPreview() {
    this.previewSerial += 1;
    this.clearTimers();
    this.stopCategory('preview');
  }

  /** A deliberate ten-second audition; does not change the saved mute setting. */
  async preview(milliseconds = 10000) {
    if (!this.allowed()) return false;
    this.stopAll();
    const generation = ++this.previewSerial;
    this.scene = 'preview'; this.applyLevels();
    if (!await this.unlock() || generation !== this.previewSerial || !this.allowed()) return false;
    const length = Math.min(10000, Math.max(1000, Number(milliseconds) || 10000));
    this.source('lobby', { category: 'preview', duration: Math.min(2.5, length / 1000) });
    if (length > 2500) this.timer(() => {
      if (this.scene === 'preview' && generation === this.previewSerial) this.source('spinFast', { category: 'preview', duration: 3 });
    }, 2500);
    for (const [at, kind] of [[5400, 'reveal'], [6500, 'lucky'], [8200, 'safe']]) {
      if (at < length) this.timer(() => { if (generation === this.previewSerial) this.playCue(kind); }, at);
    }
    this.timer(() => { if (generation === this.previewSerial) this.stopAll(); }, length);
    return true;
  }

  stopAll() {
    this.cancelPreview();
    this.activeSpin = null; this.serial += 1;
    for (const voice of [...this.voices]) this.stopVoice(voice);
    this.scene = 'silent';
    this.applyLevels();
  }

  dispose() {
    this.stopAll();
    this.env.document?.removeEventListener?.('visibilitychange', this.visibilityHandler);
    try { this.context?.close?.(); } catch {}
  }
}

const director = new ClassroomAudio();
export const prepareAudio = () => director.prepare();
export const configureAudio = options => director.configure(options);
export const unlockAudio = () => director.unlock();
export const setAudioScene = scene => director.setScene(scene);
export const playAudioCue = kind => director.playCue(kind);
export const playFallbackTone = (frequency, duration, options) => director.fallbackTone(frequency, duration, options);
export const startSpinAudio = options => director.startSpin(options);
export const endSpinAudio = token => director.endSpin(token);
export const previewAudio = (milliseconds = 10000) => director.preview(milliseconds);
export const stopAllAudio = () => director.stopAll();
export const getAudioStatus = () => director.status();
