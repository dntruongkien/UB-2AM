const {go,st,phase,match,ok,buy}=require('./vlib.js');
go(+process.argv[2],['Kien','Dat'],async(A,B)=>{
  await match(A,B); const f0=await A.evaluate(()=>new Promise(r=>{let n=0,t=performance.now();(function k(){n++; performance.now()-t>1000?r(n):requestAnimationFrame(k)})()})); console.log('fps',f0);
  await phase(A,'buy'); await buy(A,'smoke'); await phase(A,'live'); console.log('utils',JSON.stringify((await st(A)).me.utils));
  for (const strong of [true,false]) {
    await A.evaluate(()=>{const f=window.__fps; f._equip('smoke',true); f._ev.length=0;});
    const from=await A.evaluate((s)=>{const f=window.__fps; f.net.me&&0; const p=f.p.pos.toArray(); f.p.pitch=-0.05; f._throw(s); return p;},strong);
    const t=Date.now(); let last=null, spos=null;
    while(Date.now()-t<6000){ const r=await A.evaluate(()=>{const f=window.__fps; return {t:f.throwables[0]?.pos.toArray(), ev:f._ev.find(e=>e.type==='detonate')};}); if(r.t) last=r.t; if(r.ev){spos=r.ev.pos;break;} await A.waitForTimeout(30);}
    const d=(a,b)=>a&&b?Math.hypot(a[0]-b[0],a[2]-b[2]).toFixed(2):null;
    const bs=await B.evaluate(()=>window.__fps.smokes.map(s=>s.center?.toArray?.()||s.pos));
    console.log(strong?'ném mạnh':'ném nhẹ','| quả khói nằm cách người ném',d(from,last),'m | khói bung cách người ném',d(from,spos),'m | sau',((Date.now()-t)/1000).toFixed(1),'s | máy đối thủ thấy',JSON.stringify(bs));
    break;
  }
});
