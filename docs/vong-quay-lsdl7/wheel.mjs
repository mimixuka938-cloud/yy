const COLORS=['#b69add','#f4cd72','#9dcdb5','#eb9d9e','#90c8db','#cab9eb','#efb78c','#abc18c'];
const TAU=Math.PI*2;
export function random(){const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]/4294967296;}
export function drawWheel(canvas,entries,rotation=0) {
  if(!canvas) return;
  const size=canvas.getBoundingClientRect().width||394;
  const dpr=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(size*dpr)){canvas.width=Math.round(size*dpr);canvas.height=Math.round(size*dpr);}
  const ctx=canvas.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,size,size);
  const c=size/2,r=c-9,total=entries.reduce(function(n,e){return n+e.weight;},0)||1;
  if(!entries.length) entries=[{label:'Thêm lớp để bắt đầu',weight:1}];
  ctx.beginPath();ctx.arc(c,c,r+7,0,TAU);ctx.fillStyle='#fff';ctx.fill();
  let angle=-Math.PI/2+rotation;
  entries.forEach(function(entry,i){
    const arc=entry.weight/total*TAU;
    ctx.beginPath();ctx.moveTo(c,c);ctx.arc(c,c,r,angle,angle+arc);ctx.closePath();
    ctx.fillStyle=entry.color||COLORS[(entry.colorIndex??i)%COLORS.length];ctx.fill();
    ctx.strokeStyle='#ffffff99';ctx.lineWidth=1.4;ctx.stroke();
    if(arc>.055){
      const mid=angle+arc/2;ctx.save();ctx.translate(c,c);ctx.rotate(mid);
      ctx.textAlign='right';ctx.textBaseline='middle';
      const maxChars=arc<.18?8:16;
      let label=entry.label||'';
      if(label.length>maxChars)label=label.slice(0,maxChars-1)+'…';
      ctx.fillStyle='#392e4c';
      ctx.font=(arc>.5?'650 ': '600 ')+(arc>.5?Math.min(15,size*.04):arc>.16?12:10)+'px "Segoe UI",Arial';
      ctx.fillText(label,r-17,0);ctx.restore();
    }
    angle+=arc;
  });
  ctx.beginPath();ctx.arc(c,c,r,0,TAU);ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke();
}
let audio;
export function tone(enabled,freq=650,duration=.035) {
  if(!enabled)return;
  try {
    audio=audio||new (window.AudioContext||window.webkitAudioContext)();
    if(audio.state==='suspended')audio.resume();
    const o=audio.createOscillator(),g=audio.createGain();
    o.type='sine';o.frequency.value=freq;g.gain.setValueAtTime(.035,audio.currentTime);
    g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);
    o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration);
  } catch {}
}
export function animateWheel(canvas,entries,pickedIndex,start,sound) {
  const total=entries.reduce(function(n,e){return n+e.weight;},0);
  let before=0;for(let i=0;i<pickedIndex;i++)before+=entries[i].weight;
  const mid=(before+entries[pickedIndex].weight/2)/total*TAU;
  const normalized=((start%TAU)+TAU)%TAU;
  const desired=((TAU-mid)%TAU+TAU)%TAU;
  const extra=(desired-normalized+TAU)%TAU;
  const finish=start+TAU*5+extra;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const duration=reduced?180:2950;
  let t0,lastTick=-1;
  return new Promise(function(resolve){
    function frame(t){
      if(!t0)t0=t;
      const progress=Math.min(1,(t-t0)/duration);
      const eased=1-Math.pow(1-progress,4);
      const rotation=start+(finish-start)*eased;
      drawWheel(canvas,entries,rotation);
      const tick=Math.floor(rotation/(TAU/Math.min(entries.length,24)));
      if(tick!==lastTick){if(!reduced)tone(sound);lastTick=tick;}
      if(progress<1)requestAnimationFrame(frame);else{tone(sound,930,.15);resolve(finish%TAU);}
    }
    requestAnimationFrame(frame);
  });
}
