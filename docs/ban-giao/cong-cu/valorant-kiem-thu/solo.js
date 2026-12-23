const {go,ok,tp}=require('./vlib.js');
go(+process.argv[2]||8799,['Solo'],async(P)=>{
  const ev=(f,a)=>P.evaluate(f,a);
  // điều khiển thời gian: tự chạy step
  await ev(()=>{const f=window.__fps; window.T=performance.now()/1000;});
  await P.click('[data-act="play"]'); await P.waitForTimeout(300);
  ok('Vào The Range',await ev(()=>__fps.mode==='practice'&&__fps.dummies.length>5),await ev(()=>__fps.dummies.length+' hình nộm'));
  // từng khẩu súng: bắn mục tiêu đứng yên
  const guns=await ev(async()=>{const m=await import('/js/tactical.js'); return Object.keys(m.WEAPONS||{});}).catch(()=>[]);
  const list=guns.length?guns.filter(g=>g!=='knife'):['ranger','magnum','hornet','breaker','thunder','ghost','longbow'];
  for (const g of list){
    const r=await ev(async(g)=>{const f=window.__fps; const W=f._giveWeapon; try{f._giveWeapon(g);}catch(e){return 'ERR '+e.message;}
      const slot=['primary','secondary'].find(s=>f.inv[s]?.id===g); if(!slot) return 'không có khẩu này'; f._equip(slot,true); await new Promise(r=>setTimeout(r,120));
      const d=f.dummies.find(d=>d.alive&&!d.moving)||f.dummies[0]; const e=f._eye(); const c=d.chest(); f.p.vel.set(0,0,0); f.p.yaw=Math.atan2(-(c.x-e.x),-(c.z-e.z)); f.p.pitch=Math.atan2(c.y-e.y,Math.hypot(c.x-e.x,c.z-e.z));
      if(g==='longbow'){f.scoped=true; }
      const a0=f.inv[slot].ammo,h0=f.stats.hits,dm=f.stats.dmg; f.equipEnd=0; f.nextFire=0; f.wantShot=true; f.mouseDown=true; await new Promise(r=>setTimeout(r,60)); f.mouseDown=false; await new Promise(r=>setTimeout(r,200));
      const a1=f.inv[slot].ammo; f._startReload(); const rl=f.reloadEnd>0; const wait=(f.reloadEnd-performance.now()/1000)*1000+250; await new Promise(r=>setTimeout(r,Math.max(0,wait)));
      const rr={dan:a0+'>'+a1+'>'+f.inv[slot].ammo,trung:f.stats.hits-h0,st:Math.round(f.stats.dmg-dm),nap:rl}; for(const x of f.dummies){x.hp=100;} return rr;},g);
    ok('Súng '+g,r.trung>0&&r.nap&&typeof r==='object',JSON.stringify(r));
  }
  // dao + dao không xuyên tường
  const kn=await ev(async()=>{const f=__fps; const d=f.dummies.find(d=>d.alive&&!d.moving); f._equip('melee',true); f.equipEnd=0; const c=d.chest(); f.p.pos.set(c.x,0,c.z+1.2); f.p.yaw=0; f.p.pitch=-0.1; await new Promise(r=>setTimeout(r,60)); const h=d.hp; f.nextFire=0; f._knife(performance.now()/1000,false); const h1=d.hp; return [h,h1];});
  ok('Dao trúng gần',kn[1]<kn[0],kn.join('>'));
  // lăn chuột / Q khi không có súng chính
  const w=await ev(async()=>{const f=__fps; f.inv.primary=null; f.inv.frag=f.inv.smoke=f.inv.flash=0; f._equip('secondary',true); const seq=[]; for(let i=0;i<4;i++){f._onWheel({deltaY:100,preventDefault(){} ,target:f.el.canvas}); seq.push(f.slot);} f.inv.flash=1; f._equip('flash',true); f.equipEnd=0; f._throw(true); await new Promise(r=>setTimeout(r,500)); const after=f.slot; f._onKey({code:'KeyQ',preventDefault(){},stopPropagation(){},target:document.body},true); return {seq,after,q:f.slot};});
  ok('Lăn chuột không kẹt, ném hết lựu đạn vẫn có súng',new Set(w.seq).size>=2&&w.after==='secondary',JSON.stringify(w));
  // ném ở The Range
  await ev(()=>{const f=__fps; f._resetPlayer(); f._equip?.('primary',true);});
  const thr=(type,strong,pitch)=>ev(async([type,strong,pitch])=>{const f=__fps; f.inv[type]=1; f._equip(type,true); f.equipEnd=0; f.p.pitch=pitch; const from=f.p.pos.clone(); let end=null; const n={frag:'_explode',smoke:'_spawnSmoke',flash:'_flashPop'}[type]; const o=f[n]; const t0=performance.now(); f[n]=function(p,...a){end={p:p.toArray().map(v=>+v.toFixed(2)),t:+((performance.now()-t0)/1000).toFixed(2)}; f[n]=o; return o.call(f,p,...a);}; f._throw(strong); while(!end&&performance.now()-t0<5000) await new Promise(r=>setTimeout(r,30)); if(!end) return null; end.d=+Math.hypot(end.p[0]-from.x,end.p[2]-from.z).toFixed(1); end.center=type==='smoke'?f.smokes.at(-1)?.pos.y:undefined; return end;},[type,strong,pitch]);
  for(const [t,s] of [['smoke',true],['smoke',false],['frag',true],['flash',true]]){const r=await thr(t,s,0.05); ok('The Range ném '+t+(s?' mạnh':' nhẹ'),r&&r.d>2.5,JSON.stringify(r));}
  // campus
  await ev(()=>__fps._startCampus()); await P.waitForTimeout(500);
  ok('Vào map THPT Uông Bí',await ev(()=>__fps.mode==='campus'&&!!__fps.campus&&__fps.dummies.length>0));
  // tìm chỗ tầng 2
  const up=await ev(()=>{const f=__fps; const r=f.campus.ramps.map(r=>({...r})); return r.slice(0,8);}); console.log('ramps',JSON.stringify(up));
  const col=await ev(()=>__fps.campus.colliders.filter(c=>c.maxY!==undefined).length+' '+JSON.stringify(__fps.campus.colliders[0])); console.log(col);
  // ném vào cầu thang từ dưới: quả nằm trên bậc
  const res=await ev(()=>{const f=__fps; const out=[]; for(const r of f.campus.ramps){const cx=(r.minX+r.maxX)/2,cz=(r.minZ+r.maxZ)/2; const t={pos:f.p.pos.clone().set(cx,Math.max(r.y0,r.y1)*0+ (r.y0+r.y1)/2+0.8,cz),vel:f.p.vel.clone().set(0,0,0)}; for(let i=0;i<240*2;i++) f._stepThrowable(t,1/240); const k=((r.axis==='x'?t.pos.x:t.pos.z)-r.fromCoord)/(r.toCoord-r.fromCoord); out.push([+( (r.y0+k*(r.y1-r.y0))).toFixed(2),+t.pos.y.toFixed(2),t.grounded]);} return out;});
  ok('Lựu đạn nằm trên cầu thang, không lọt',res.every(x=>Math.abs(x[1]-0.07-x[0])<0.15&&x[2]),JSON.stringify(res.slice(0,8)));
  // khói tầng 2
  const s2=await ev(async()=>{const f=__fps; const top=f.campus.ramps.find(r=>Math.max(r.y0,r.y1)>3.4&&Math.min(r.y0,r.y1)<0.5)||f.campus.ramps[0]; const hi=top.y1>top.y0?top.toCoord:top.fromCoord, lo=top.y1>top.y0?top.fromCoord:top.toCoord; const s=Math.sign(hi-lo); const cx=(top.minX+top.maxX)/2,cz=(top.minZ+top.maxZ)/2; const x=top.axis==='x'?hi+s*0.8:cx, z=top.axis==='x'?cz:hi+s*0.8; const y=Math.max(top.y0,top.y1); f.smokes.length=0; f._spawnSmoke(f.p.pos.clone().set(x,y+0.07,z),performance.now()/1000); return {san:y,floor:f._floorBelow(f.p.pos.clone().set(x,y+0.07,z)),tam:f.smokes[0].pos.y};});
  ok('Khói ở tầng 2 bung đúng tầng',Math.abs(s2.tam-s2.san-1.6)<0.2,JSON.stringify(s2));
  // ném nhanh vào mọi hướng từ nhiều điểm: không xuyên tường mỏng (so với raycast), không ra ngoài map
  const tn=await ev(()=>{const f=__fps; let n=0,bad=0,ex=[]; const V=f.p.pos.constructor; for(const sp of [[65,0,-4],[-53,0,5],[0,0,0],[20,0,10],[-20,0,-10]]) for(let a=0;a<24;a++){const o=new V(sp[0],1.5,sp[2]); if(f._lineBlockedByWall(o,o.clone().add(new V(0,1,0)))) continue; const dir=new V(Math.sin(a*Math.PI/12),0.02,Math.cos(a*Math.PI/12)); const t={pos:o.clone(),vel:dir.clone().multiplyScalar(22)}; let prev=t.pos.clone(); n++; for(let i=0;i<240*2;i++){f._stepThrowable(t,1/240); if(i%4===3){ if(prev.distanceTo(t.pos)>0.02&&f._lineBlockedByWall(prev,t.pos)){bad++; ex.push([sp,a,t.pos.toArray().map(v=>+v.toFixed(1))]); break;} prev=t.pos.clone();}}} return {n,bad,ex:ex.slice(0,6)};});
  ok('Ném nhanh không xuyên tường',tn.bad===0,JSON.stringify(tn));
  // sát tường
  const wl=await ev(()=>{const f=__fps; const V=f.p.pos.constructor; let c=0,b=0; for(let a=0;a<36;a++){const y=a*Math.PI/18; const eye0=new V(0,1.6,0); const d=new V(-Math.sin(y),0,-Math.cos(y)); f.raycaster.set(new V(f.p.pos.x,1.6,f.p.pos.z),d); f.raycaster.far=80; const h=f.raycaster.intersectObjects(f.solids,false)[0]; if(!h) continue; const old=f.p.pos.clone(); f.p.pos.set(h.point.x-d.x*0.38,0,h.point.z-d.z*0.38); f.p.yaw=y; f.p.pitch=0; f.inv.smoke=1; f._equip('smoke',true); f.equipEnd=0; const e=f._eye(); f.throwables.length=0; f._throw(true); const t=f.throwables[0]; c++; if(t&&f._lineBlockedByWall(e,t.pos)) b++; f.scene.remove(t?.mesh); f.throwables.length=0; f.p.pos.copy(old);} return [c,b];});
  ok('Đứng sát tường ném không lọt sang bên kia',wl[0]>3&&wl[1]===0,wl.join('/'));
  // tự nổ chết -> hồi sinh đúng chỗ
  const rs=await ev(async()=>{const f=__fps; f._hurt(500,performance.now()/1000,'thử'); const t=performance.now(); while(f.p.deadUntil&&performance.now()-t<8000) await new Promise(r=>setTimeout(r,50)); return f.p.pos.toArray();});
  ok('Hồi sinh ở map đúng cổng',Math.abs(rs[0]-65)<1.5,rs.map(v=>v.toFixed(1)).join());
  // mù khi bị flash trước mặt, sau tường không mù
  const fl=await ev(()=>{const f=__fps; const now=performance.now()/1000; const V=f.p.pos.constructor; f.blindUntil=0; const e=f._eye(); const fw=new V(-Math.sin(f.p.yaw),0,-Math.cos(f.p.yaw)); f._flashPop(e.clone().addScaledVector(fw,4),now); const a=f.blindUntil>now; f.blindUntil=0; f.raycaster.set(e,fw); f.raycaster.far=100; let r=null; for(let k=0;k<72;k++){const d=new V(Math.sin(k*Math.PI/36),0,Math.cos(k*Math.PI/36)); f.raycaster.set(e,d); f.raycaster.far=30; const h=f.raycaster.intersectObjects(f.solids,false)[0]; if(h&&f._lineBlockedByWall(e,h.point.clone().addScaledVector(d,1.5))){ f._flashPop(h.point.clone().addScaledVector(d,1.5),now); r=f.blindUntil>now; break;}} f.blindUntil=0; f.p.deadUntil=now+9; f._flashPop(e.clone().addScaledVector(fw,4),now); const dd=f.blindUntil>now; f.p.deadUntil=0; f.blindUntil=0; return {truoc:a,sauTuong:r,khiChet:dd};});
  ok('Flash',fl.truoc&&fl.sauTuong===false&&!fl.khiChet,JSON.stringify(fl));
  // ảnh khói
  await ev(()=>{const f=__fps; f.renderer.render=f._rr;}); await P.waitForTimeout(100);
  // đóng, mở lại The Range
  await ev(()=>__fps.close()); await P.waitForTimeout(300);
  ok('Thoát',await ev(()=>__fps.mode===null));
});
