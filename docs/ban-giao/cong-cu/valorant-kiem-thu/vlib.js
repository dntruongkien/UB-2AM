const { chromium } = require('playwright');
exports.go = async (port, names, fn) => {
  const B='http://127.0.0.1:'+port;
  const api=async(p,b,t)=>(await fetch(B+p,{method:'POST',headers:{'content-type':'application/json',...(t&&{authorization:'Bearer '+t})},body:JSON.stringify(b)})).json();
  const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
  const ps=[];
  for (const n of names){
    const r=await api('/api/register',{username:n.toLowerCase()+Date.now()%1e6,password:'secret123'}); await api('/api/profile',{displayName:n},r.token);
    const c=await b.newContext({viewport:{width:1280,height:720}}); await c.addInitScript(t=>localStorage.setItem('ub2am_auth',t),r.token);
    const p=await c.newPage(); p.n=n; p.on('pageerror',e=>console.log(n,'PAGEERR',e.message)); p.on('console',m=>m.type()==='error'&&!/404/.test(m.text())&&console.log(n,'ERR',m.text()));
    await p.goto(B); await p.waitForTimeout(1500);
    await p.evaluate(()=>{document.getElementById('account-modal')?.classList.add('hidden');});
    await p.click('#btn-menu-play'); await p.waitForTimeout(300);
    await p.evaluate(()=>document.querySelector('.mode-card[data-mode=tactical]').click()); 
    await p.waitForFunction(()=>window.__fps?.el);
    await p.evaluate(()=>{const f=window.__fps; Object.defineProperty(f,'locked',{get:()=>f._lk!==false,configurable:true}); f._rr=f.renderer.render.bind(f.renderer); f.renderer.render=(s,c)=>{s.updateMatrixWorld(); c.updateMatrixWorld();}; f._ev=[]; const oe=f._onEvent.bind(f); f._onEvent=(e,...a)=>{f._ev.push(e); return oe(e,...a);};});
    ps.push(p);
  }
  try { await fn(...ps); } catch(e){ console.log('EXC',e.message.slice(0,500)); } finally { await b.close(); }
};
exports.ok=(name,c,info='')=>console.log(c?'OK  ':'SAI ',name,info);
exports.st=(p)=>p.evaluate(()=>{const s=window.__fps.net?.state; if(!s) return null; const f=window.__fps; const me={...s.players.find(x=>x.id===f.net.myId),...f.net.me}; return {phase:s.phase,round:s.round,score:s.score,bomb:s.bomb,me,players:s.players};});
exports.tp=(p,x,y,z,yaw,pitch=0)=>p.evaluate(a=>{const q=window.__fps.p; q.pos.set(a[0],a[1],a[2]); q.vel.set(0,0,0); if(a[3]!=null){q.yaw=a[3];q.pitch=a[4];}},[x,y,z,yaw,pitch]);
exports.phase=async(p,want,ms=15000)=>{const t=Date.now(); while(Date.now()-t<ms){const s=await exports.st(p); if(s&&[].concat(want).includes(s.phase)) return s; await p.waitForTimeout(60);} throw new Error('hết giờ chờ '+want+' đang '+(await exports.st(p))?.phase);};
exports.match=async(A,B)=>{
  await A.click('[data-act="rooms"]'); await B.click('[data-act="rooms"]'); await A.waitForTimeout(400);
  await A.click('[data-r="create"]'); await A.waitForTimeout(500);
  const code=await A.evaluate(()=>window.__fps.room?.code);
  await B.fill('.fps-code-input',code.toLowerCase()); await B.click('[data-r="join"]:not([data-code])'); await B.waitForTimeout(500);
  if (await B.evaluate(()=>window.__fps.room.members.find(m=>m.id===window.__fps.myId).squad)===1){await B.click('[data-r="team"][data-squad="2"]'); await B.waitForTimeout(300);}
  await A.waitForTimeout(200); await A.click('[data-r="start"]'); await A.waitForTimeout(700);
  await A.click('[data-hero="kien"]'); await B.click('[data-hero="dat_trinh"]'); await A.waitForTimeout(300);
  if(process.env.SEL){for(const h of process.env.SEL.split(',')){await A.click(`[data-hero="${h}"]`).catch(()=>{}); await A.waitForTimeout(2500); await A.screenshot({path:`/tmp/pw/sel_${h}.png`});}}
  await A.click('[data-r="lock"]'); await B.click('[data-r="lock"]');
  await A.waitForFunction(()=>window.__fps.net?.state,null,{timeout:60000}); await B.waitForFunction(()=>window.__fps.net?.state,null,{timeout:60000});
};
exports.buy=(p,...items)=>p.evaluate(async a=>{for(const i of a){window.__fps.send({type:'fps_buy',item:i}); await new Promise(r=>setTimeout(r,60));}},items);
