const {go,ok,st,tp,phase}=require('./vlib.js');
const W=(p,ms)=>p.waitForTimeout(ms);
const shot=async(p,f)=>{const d=await p.evaluate(()=>{const f=__fps,r=f.renderer; f.render=()=>{}; f._updateHudFrame(performance.now()/1000); if(f.campus?.group.visible) f.campus.update(performance.now()/1000,f.camera); r.clear(); f._rr(f.scene,f.camera); r.clearDepth(); f._rr(f.vmScene,f.vmCamera); const u=f.el.canvas.toDataURL('image/jpeg',.85); return u;}); 
  await p.evaluate(u=>{let i=document.getElementById('dbg'); if(!i){i=new Image(); i.id='dbg'; i.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none'; __fps.el.canvas.after(i);} i.src=u;},d); await W(p,150); await p.screenshot({path:f}); await p.evaluate(()=>document.getElementById('dbg').remove());};
const steps=p=>p.evaluate(()=>{const r=__fps._st.splice(0); return r;});
const spec=p=>p.evaluate(()=>{const f=__fps,s=f.spec; return s&&{id:s.id,weapon:s.weapon,scoped:s.scoped,lost:s.lostAt,cam:f.camera.position.toArray(),rot:[f.camera.rotation.x,f.camera.rotation.y],fov:f.camera.fov,vm:f.vmRoot.visible,html:f.el.spec.innerText,hp:f.el.hp.textContent,bar:f.el.actbar.classList.contains('show')&&f.el.actbar.querySelector('i').style.width,hidden:[...f.net.avatars].filter(([,a])=>!a.group.visible).map(([i])=>i)};});
const kill=(p,id,at)=>p.evaluate(async([id])=>{const f=__fps; for(let i=0;i<3;i++){const t=f.net.state.players.find(x=>x.id===id); if(!t.alive) break; const e=f._eye(); f.send({type:'fps_shot',weapon:'ranger',ends:[[t.x,1,t.z]],hits:[{target:id,zone:'head',dist:Math.hypot(e.x-t.x,e.y-t.y-1.1,e.z-t.z)}]}); await new Promise(r=>setTimeout(r,260));}},[id]);
go(+process.argv[2]||8799,['An','Binh','Cuong','Dung'],async(...P)=>{
  for(const p of P) await p.click('[data-act="rooms"]'); await W(P[0],400);
  await P[0].click('[data-r="create"]'); await W(P[0],500); const code=await P[0].evaluate(()=>__fps.room.code);
  for(const p of P.slice(1)){await p.fill('.fps-code-input',code); await p.click('[data-r="join"]:not([data-code])'); await W(p,400);}
  await P[0].click('[data-r="start"]'); await W(P[0],600);
  const H=['kien','dat_trinh','minh_anh','bach']; for(let i=0;i<4;i++){await P[i].click(`[data-hero="${H[i]}"]`).catch(()=>{}); await W(P[i],150); await P[i].click('[data-r="lock"]');}
  for(const p of P){await p.waitForFunction(()=>__fps.net?.state?.you,null,{timeout:60000}); await p.evaluate(()=>{const f=__fps; f._st=[]; const o=f.audio.footstep.bind(f.audio); f.audio.footstep=(d,v,m,l)=>{f._st.push({d:d.toArray().map(x=>+x.toFixed(2)),v:+v.toFixed(3),m,l:!!l}); return o(d,v,m,l);};});}
  const id=new Map(); let atk=[],def=[]; for(const p of P){const s=await st(p); id.set(p,s.me.id); (s.me.side==='atk'?atk:def).push(p);}
  let s=await phase(P[0],'live',20000); const car=s.bomb.carrier; if(id.get(atk[0])!==car) atk.reverse(); const [a1,a2]=atk,[d1,d2]=def; console.log('công',a1.n,a2.n,'thủ',d1.n,d2.n);
  const Pq=await a1.evaluate(()=>{const f=__fps,V=f.p.pos.constructor; const free=(x,z)=>!f.campus.colliders.some(c=>x>c.minX-.6&&x<c.maxX+.6&&z>c.minZ-.6&&z<c.maxZ+.6&&c.minY<1.7&&c.maxY>0.05)&&!f.campus.ramps.some(c=>x>c.minX-1&&x<c.maxX+1&&z>c.minZ-1&&z<c.maxZ+1); for(let x=-40;x<50;x+=3) for(let z=-14;z<8;z+=2){ let ok=1; for(let k=0;k<=20;k++) if(!free(x,z+k)) ok=0; if(ok) return [x,z];} return null;}); const [X,Z]=Pq; console.log('chỗ thử',Pq);
  // bước chân: a1 đứng ở Z nhìn về +z (yaw=pi), d1 chạy phía trước
  await tp(a1,X,0,Z,Math.PI,0); await tp(a2,60,0,-4); await tp(d2,-57,0,-15); await tp(d1,X,0,Z+18,0,0); await W(a1,600); await steps(a1);
  const move=async(p,keys,ms)=>{await p.evaluate(k=>{for(const x of k) __fps.keys[x]=true;},keys); await W(p,ms); await p.evaluate(k=>{for(const x of k) __fps.keys[x]=false;},keys); await W(p,350);};
  await move(d1,['KeyW'],2000); let r=await steps(a1); ok('Nghe địch chạy',r.length>=3&&r.length<=5,JSON.stringify(r)); ok('Tiếng ở phía trước và to dần',r.length&&r[0].d[2]<-0.8&&r.at(-1).v>r[0].v);
  await tp(d1,X,0,Z+18,0,0); await W(a1,500); await steps(a1);
  await move(d1,['KeyW','ShiftLeft'],2000); r=await steps(a1); ok('Đi bộ không phát tiếng',r.length===0,JSON.stringify(r));
  await move(d1,['KeyW','KeyC'],1000); r=await steps(a1); ok('Đi ngồi không phát tiếng',r.length===0,JSON.stringify(r));
  await d1.evaluate(()=>__fps._jump()); await W(a1,1100); r=await steps(a1); ok('Nhảy xuống có đúng một tiếng tiếp đất',r.length===1&&r[0].l,JSON.stringify(r));
  await a1.evaluate(()=>{__fps.p.yaw=Math.PI/2;}); await tp(d1,X,0,Z+18,0,0); await W(a1,500); await steps(a1); await move(d1,['KeyW'],900); r=await steps(a1); ok('Quay mặt về -x thì địch ở +z nằm bên trái',r.length&&r[0].d[0]<-0.8,JSON.stringify(r));
  r=await steps(a2); ok('Người ở xa không nghe',r.length===0,JSON.stringify(r)); r=await steps(d1); ok('Mình không nghe tiếng thứ hai của chính mình',r.length===0,JSON.stringify(r));
  // a2 bị hạ -> xem a1
  await a1.evaluate(()=>{__fps.p.yaw=Math.PI;}); await tp(a2,X+1.5,0,Z+2,Math.PI); await tp(d1,X,0,Z+12,0,0); await W(d1,400); await kill(d1,id.get(a2)); await W(a2,400);
  ok('Chưa chuyển ngay lúc vừa chết',(await st(a2)).me.alive===false&&!(await spec(a2))); await W(a2,1700);
  let q=await spec(a2); const ap=await a1.evaluate(()=>({e:__fps._eye().toArray(),y:__fps.p.yaw})); console.log(JSON.stringify(q)); ok('Xem qua mắt đồng đội',q&&q.id===id.get(a1)&&Math.hypot(...q.cam.map((v,i)=>v-ap.e[i]))<0.15&&Math.abs(q.rot[1]-ap.y)<0.02&&q.vm&&q.hidden.length===1);
  await shot(a2,'/tmp/pw/spec1.png');
  await a1.evaluate(()=>{const f=__fps; f._equip('melee'); f.p.pitch=-0.2;}); await W(a2,700); q=await spec(a2); ok('Đồng đội đổi sang dao thì thấy dao',q.weapon==='knife'&&Math.abs(q.rot[0]+0.2)<0.02,JSON.stringify([q.weapon,q.rot]));
  await a1.evaluate(()=>{const f=__fps; f.p.pitch=0; f._equip('secondary',true); f.p.vel.set(0,0,0); f.wantShot=f.mouseDown=true;}); await W(a1,150); await a1.evaluate(()=>{__fps.mouseDown=false;}); await W(a2,300); q=await a2.evaluate(()=>({m:__fps.muzzleUntil,now:performance.now()/1000,ev:__fps._ev.filter(e=>e.type==='shot').length})); ok('Đồng đội bắn thì súng giật',q.now-q.m<1,JSON.stringify(q));
  await steps(a2); await move(d1,['KeyA'],900); r=await steps(a2); ok('Người đang xem nghe bước chân địch',r.length>=1,JSON.stringify(r));
  // đặt bom
  s=await st(a1); const site=await a1.evaluate(()=>__fps.net.state.sites.A); await tp(a1,site[0],0,site[1]); await W(a1,400); await a1.evaluate(()=>__fps._actionKey(true)); await W(a2,2000); q=await spec(a2); ok('Người xem thấy thanh đặt bom',!!q.bar&&parseFloat(q.bar)>35&&parseFloat(q.bar)<65,q.bar); await shot(a2,'/tmp/pw/spec_plant.png'); await W(a1,2400); s=await st(a1); ok('Đặt bom xong',s.phase==='planted');
  // d2 bị hạ -> xem d1 gỡ
  await tp(d2,site[0],0,site[1]+8); await W(a1,400); await kill(a1,id.get(d2)); await tp(a1,60,0,-4); const b=(await st(d1)).bomb; await tp(d1,b.x+0.6,b.y,b.z,0.9,-0.6); await W(d1,500);
  await d1.evaluate(()=>__fps._actionKey(true)); await W(d1,2500); await d1.evaluate(()=>__fps._actionKey(false)); await W(d1,300); s=await st(d1); ok('Gỡ 2,5 giây rồi thả: mất tiến độ',!s.bomb.half);
  await d1.evaluate(()=>__fps._actionKey(true)); await W(d1,3900); await shot(d2,'/tmp/pw/spec_defuse.png'); q=await spec(d2); ok('Người chết phe thủ thấy thanh gỡ bom',q?.id===id.get(d1)&&parseFloat(q.bar)>50,q&&q.bar);
  await d1.evaluate(()=>__fps._actionKey(false)); await W(d1,300); s=await st(d1); ok('Qua nửa: bom giữ tiến độ',s.bomb.half&&s.phase==='planted',await d1.evaluate(()=>__fps.el.hint.innerText+' | '+__fps.el.toast.innerText)); ok('Phe công không được báo',!/một nửa/.test(await a1.evaluate(()=>__fps.el.toast.innerText)));
  await W(d1,300); let t=Date.now(); await d1.evaluate(()=>__fps._actionKey(true)); await W(d1,200); const w0=await d1.evaluate(()=>__fps.el.actbar.querySelector('i').style.width); while((await st(d1)).phase==='planted'&&Date.now()-t<8000) await W(d1,50); const T=(Date.now()-t)/1000; s=await st(d1); ok('Gỡ tiếp chỉ còn khoảng 3,5 giây',s.phase==='end'&&T>3.2&&T<4.3&&parseFloat(w0)>=50,T+' '+w0+' '+JSON.stringify(s.score));
  // hiệp sau: trở lại bình thường
  await phase(a2,'buy',8000); await W(a2,400); q=await a2.evaluate(()=>{const f=__fps; return {spec:f.spec,cls:f.root.classList.contains('fps-spectating'),slot:f.slot,vm:f.viewAnim.vm===f._vmFor('ranger'),vis:f.vmRoot.visible,av:[...f.net.avatars.values()].every(a=>a.group.visible),box:f.el.spec.classList.contains('hidden')};}); ok('Hiệp mới trở lại góc nhìn của mình',!q.spec&&!q.cls&&q.slot==='secondary'&&q.vm&&q.vis&&q.av&&q.box,JSON.stringify(q));
  // cả đội 1 người còn lại chết trong lúc bị xem
  await phase(a1,'live',9000);
});
