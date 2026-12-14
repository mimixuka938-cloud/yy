import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ClassroomAudio} from '../audio.mjs';

const manifest = JSON.parse(readFileSync(new URL('../assets/audio/manifest.json', import.meta.url)));
const assetList = Object.entries(manifest.assets);

function environment() {
  let clock = 0, nextTimer = 1;
  const timers = new Map(), events = new Map();
  const state = {contexts: [], sources: [], requests: []};
  const param = () => ({value: 0, calls: [], cancelScheduledValues() {},
    setValueAtTime(value, at) {this.value=value;this.calls.push(['set',value,at]);},
    setTargetAtTime(value, at, constant) {this.value=value;this.calls.push(['target',value,at,constant]);}});
  class Context {
    state = 'suspended'; destination = {};
    constructor() { state.contexts.push(this); }
    get currentTime() {return clock/1000;}
    resume() {this.state='running';return Promise.resolve();}
    createGain() {return {gain:param(),connect(){},disconnect(){}};}
    createBufferSource() {
      const voice = {stops:[],starts:[],connect(){},disconnect(){},
        start(...args){this.starts.push(args);}, stop(...args){this.stops.push(args);}};
      state.sources.push(voice);return voice;
    }
    async decodeAudioData(bytes) {const n=new Uint8Array(bytes)[0];return {duration:assetList[n][1].duration,key:assetList[n][0]};}
    close() {this.state='closed';}
  }
  const env = {
    AudioContext:Context, performance:{now:()=>clock},
    document:{hidden:false,addEventListener(type,fn){events.set(type,fn);},removeEventListener(type){events.delete(type);}},
    fetch:async url => {
      const filename=String(url).split('/').at(-1);state.requests.push(filename);
      if(filename==='manifest.json')return {ok:true,json:async()=>manifest};
      const n=assetList.findIndex(([,m])=>m.file===filename);
      return {ok:n>=0,arrayBuffer:async()=>new Uint8Array([n]).buffer};
    },
    setTimeout(fn,ms){const id=nextTimer++;timers.set(id,{fn,at:clock+ms});return id;},
    clearTimeout(id){timers.delete(id);},
  };
  return {env,state,timers,
    advance(milliseconds) {
      const to=clock+milliseconds;
      while(true){const ready=[...timers].filter(([,v])=>v.at<=to).sort((a,b)=>a[1].at-b[1].at)[0];if(!ready)break;timers.delete(ready[0]);clock=ready[1].at;ready[1].fn();}
      clock=to;
    },
    hidden(){env.document.hidden=true;events.get('visibilitychange')?.();},
  };
}

test('prefetch never autoplays; click unlock uses one context and one lobby loop', async () => {
  const fake=environment(), audio=new ClassroomAudio(fake.env);
  await audio.prepare();
  assert.equal(fake.state.contexts.length,0);
  assert.equal(fake.state.sources.length,0);
  assert.equal(fake.state.requests.length,8);
  audio.setScene('idle');
  assert.equal(fake.state.sources.length,0);
  assert.equal(await audio.unlock(),true);
  audio.setScene('idle');await audio.unlock();
  assert.equal(fake.state.contexts.length,1);
  assert.equal(fake.state.sources.length,1);
  assert.equal(fake.state.sources[0].loop,true);
  assert.deepEqual(audio.config,{sound:true,musicVolume:25,sfxVolume:50,masterVolume:60});
  audio.dispose();
});

test('board removes the music bed while preserving independently controlled short cues', async () => {
  const fake=environment(), audio=new ClassroomAudio(fake.env);
  audio.setScene('idle');await audio.unlock();
  audio.setScene('board');
  assert.equal(audio.music.gain.value,0);
  assert.equal(audio.sfx.gain.value,.5);
  assert.equal(audio.master.gain.value,.6);
  assert.equal(audio.voices.size,0);
  assert.equal(audio.playCue('safe'),true);
  assert.equal(audio.voices.size,1);
  audio.configure({musicVolume:-2,sfxVolume:0,masterVolume:103});
  assert.equal(audio.sfx.gain.value,0);
  assert.equal(audio.master.gain.value,1);
  assert.equal(audio.config.musicVolume,0);
  audio.dispose();
});

test('one active spin owns three synchronized stems and old completion cannot stop a newer owner', async () => {
  const fake=environment(), audio=new ClassroomAudio(fake.env);
  await audio.unlock();
  const first=audio.startSpin({duration:7000});
  assert.equal(audio.voices.size,3);
  const second=audio.startSpin({duration:7000,elapsed:2100});
  assert.equal(audio.voices.size,3,'new spin replaces, rather than layers onto, previous stems');
  audio.endSpin(first);
  assert.equal(audio.voices.size,3);
  assert.ok([...audio.voices].every(v=>v.source.starts[0][1]===2.1));
  audio.endSpin(second);
  assert.equal(audio.voices.size,0);
  for (const [duration,key] of [[3000,'spinFast'],[4500,'spinNormal']]) {
    const token=audio.startSpin({duration});
    assert.equal(audio.voices.size,1);
    assert.equal([...audio.voices][0].key,key);
    audio.endSpin(token);
  }
  audio.dispose();
});

test('mute and a hidden page cancel preview timers, pending spin and active voices immediately', async () => {
  const fake=environment(), audio=new ClassroomAudio(fake.env);
  assert.equal(await audio.preview(),true);
  assert.ok(fake.timers.size>0);
  const before=fake.state.sources.length;
  audio.configure({sound:false});
  assert.equal(fake.timers.size,0);
  assert.equal(audio.voices.size,0);
  fake.advance(12000);
  assert.equal(fake.state.sources.length,before,'no scheduled music or stinger survives mute');
  assert.equal(await audio.preview(),false);
  audio.configure({sound:true});
  audio.startSpin({duration:7000,delay:350});
  assert.equal(fake.timers.size,1);
  fake.hidden();fake.advance(1000);
  assert.equal(fake.state.sources.length,before);
  assert.equal(audio.status().spinning,false);
  assert.equal(audio.scene,'silent');
  audio.dispose();
});

test('slow first decode cannot resurrect sound after the teacher skips or mutes', async () => {
  const fake=environment(), audio=new ClassroomAudio(fake.env);
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const fetch=fake.env.fetch;
  fake.env.fetch=async url=>{await gate;return fetch(url);};
  audio.startSpin({duration:7000});
  audio.stopAll();release();
  await audio.unlock();
  await Promise.resolve();
  assert.equal(fake.state.sources.length,0);
  assert.equal(fake.timers.size,0);
  audio.dispose();
});

test('ten-second preview stops itself and all twelve recorded cues remain distinct', async () => {
  const fake=environment(), audio=new ClassroomAudio(fake.env);
  await audio.preview(10000);fake.advance(10000);
  assert.equal(audio.scene,'silent');assert.equal(audio.voices.size,0);assert.equal(fake.timers.size,0);
  assert.equal(Object.keys(manifest.cues).length,12);
  let end=0;
  for(const cue of Object.values(manifest.cues)) {
    assert.ok(cue.offset>=end);assert.ok(cue.duration>0);end=cue.offset+cue.duration;
  }
  assert.ok(end<=manifest.assets.cues.duration);
  audio.dispose();
});
