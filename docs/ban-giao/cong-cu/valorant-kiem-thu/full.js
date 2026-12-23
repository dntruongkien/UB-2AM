const {go,ok,st,tp,phase,match,buy}=require('./vlib.js');
const W=(p,ms)=>p.waitForTimeout(ms);
const aim=(p,x,y,z)=>p.evaluate(([x,y,z])=>{const f=__fps,e=f._eye(); f.p.yaw=Math.atan2(-(x-e.x),-(z-e.z)); f.p.pitch=Math.atan2(y-e.y,Math.hypot(x-e.x,z-e.z));},[x,y,z]);
const hold=(p,on)=>p.evaluate(on=>__fps._actionKey(on),on);
const shoot=async(p,n=1)=>{for(let i=0;i<n;i++){await p.evaluate(()=>{const f=__fps; f.p.vel.set(0,0,0); f.equipEnd=0; f.nextFire=0; f.spray=0; f.wantShot=true; f.mouseDown=true;}); await W(p,120); await p.evaluate(()=>{__fps.mouseDown=false;}); await W(p,330);}};
go(+process.argv[2]||8799,['Kien','Dat'],async(A,B)=>{
  await match(A,B); await phase(A,'buy');
  let a=await st(A); const atk=a.me.side==='atk'?A:B, def=atk===A?B:A; console.log('phe tấn công',atk.n);
  // Mua + chặn bắn lúc mua
  const am=await atk.evaluate(async()=>{const f=__fps; f._equip('secondary',true); f.equipEnd=0; const x=f.inv.secondary.ammo; f.wantShot=true; f.mouseDown=true; await new Promise(r=>setTimeout(r,200)); f.mouseDown=false; f.wantShot=false; return [x,f.inv.secondary.ammo];});
  ok('Giờ mua không bắn được',am[0]===am[1],am.join('>'));
  await atk.evaluate(()=>__fps._openBuy()); ok('Mở bảng mua',await atk.evaluate(()=>__fps.buyOpen));
  await buy(atk,'thunder','smoke','flash','frag'); await buy(def,'ghost','frag','smoke'); await W(A,300);
  const u=(await st(atk)).me; ok('Mua đồ',u.primary==='thunder'&&u.utils.smoke===1&&u.utils.flash===1,JSON.stringify([u.primary,u.utils,u.credits]));
  await phase(A,'live'); await W(A,300); ok('Bảng mua tự đóng khi vào hiệp',!(await atk.evaluate(()=>__fps.buyOpen)));
  const map=await A.evaluate(()=>{const f=__fps; const r=[]; for(const k of ['SITES','sites']) if(f[k]) r.push(f[k]); return JSON.stringify([r,f.net.state.sites]);}); console.log('bãi bom',map);
  // smoke
  const sm=async(p)=>p.evaluate(async()=>{const f=__fps; f._equip('smoke',true); f.equipEnd=0; f._ev.length=0; f.p.pitch=0.05; const o=f.p.pos.toArray(); f._throw(true); const t=performance.now(); let last,e; while(!(e=f._ev.find(e=>e.type==='detonate'))&&performance.now()-t<6000){ last=f.throwables[0]?.pos.toArray()||last; await new Promise(r=>setTimeout(r,20));} return {o,last,e:e?.pos,t:(performance.now()-t)/1000};});
  for(const [n,p] of [['tấn công',atk],['phòng thủ',def]]){const r=await sm(p); const D=(x,y)=>x&&y?Math.hypot(x[0]-y[0],x[2]-y[2]):-1; ok('Smoke đội '+n+' bung ở chỗ rơi',r.e&&D(r.last,r.e)<0.6&&D(r.o,r.e)>4,`cách người ném ${D(r.o,r.e).toFixed(1)} m, sau ${r.t.toFixed(1)} s`);}
  ok('Cả 2 máy thấy đủ 2 khói',(await A.evaluate(()=>__fps.smokes.length))===2&&(await B.evaluate(()=>__fps.smokes.length))===2);
  // tìm chỗ trống: 2 điểm cách 9 m nhìn thấy nhau
  const Pq=await A.evaluate(()=>{const f=__fps,V=f.p.pos.constructor; const free=(x,z)=>!f.campus.colliders.some(c=>x>c.minX-.6&&x<c.maxX+.6&&z>c.minZ-.6&&z<c.maxZ+.6&&c.minY<1.7&&c.maxY>0.05)&&!f.campus.ramps.some(c=>x>c.minX-1&&x<c.maxX+1&&z>c.minZ-1&&z<c.maxZ+1); for(let x=-40;x<50;x+=3) for(let z=-14;z<20;z+=2){ let ok=1; for(let k=0;k<=11;k++) if(!free(x,z+k)) ok=0; if(ok&&!f._lineBlockedByWall(new V(x,1.5,z),new V(x,1.5,z+10))) return [x,z];} return null;}); console.log('chỗ thử',Pq);
  const PX=Pq[0],PZ=Pq[1];
  // flash: thủ nhìn thấy -> mù
  const site=JSON.parse(map)[1]||null;
  await tp(atk,PX,0,PZ+9); await tp(def,PX,0,PZ); await W(A,250); await aim(def,PX,1.2,PZ+9); await aim(atk,PX,1.6,PZ); await atk.evaluate(()=>{const f=__fps; f._equip('flash',true); f.equipEnd=0; f._throw(false);}); let bl=0; for(let i=0;i<30&&!bl;i++){await W(A,60); bl=await def.evaluate(()=>__fps.blindUntil>performance.now()/1000);} ok('Flash làm mù đối thủ đang nhìn',!!bl);
  // frag
  await atk.evaluate(()=>{const f=__fps; f._equip('frag',true); f.equipEnd=0; f.p.pitch=-0.25; f._ev.length=0; f._throw(true);}); await W(A,2700); const h=(await st(def)).me.hp; console.log('  máu thủ sau lựu đạn',h,JSON.stringify(await atk.evaluate(()=>__fps._ev.filter(e=>e.type==='detonate').map(e=>e.pos))));
  // bắn hạ
  await atk.evaluate(()=>__fps._equip('primary',true)); await tp(def,PX,0,PZ); await tp(atk,PX,0,PZ+9); await W(A,400); await aim(atk,PX,1.0,PZ); await shoot(atk,6); await W(A,300);
  let s=await st(A); ok('Bắn hạ đối thủ, thắng hiệp vì hết người',s.phase==='end'||s.round>1,JSON.stringify([s.phase,s.score,(await st(def)).me.alive]));
  // hiệp 2: đặt bom khi đang chạy, gỡ bom
  await phase(A,'buy'); await buy(atk,'thunder'); await W(A,200); s=await phase(A,'live'); s=await st(A);
  const [X,Z]=JSON.parse(map)[1].A, Y=0;
  await tp(def,PX,0,PZ); await tp(atk,X,Y,Z); await W(A,300);
  ok('Người giữ bom là phe tấn công',(await atk.evaluate(()=>__fps._possibleAction()))==='plant');
  // vừa chạy vừa nhấn F
  await atk.evaluate(()=>{const f=__fps; f.keys.KeyW=true;}); await W(A,250); await hold(atk,true); await W(A,60); await atk.evaluate(()=>{__fps.keys.KeyW=false;}); await W(A,4700); await hold(atk,false);
  s=await st(A); ok('Vừa chạy vừa giữ F vẫn đặt được bom',s.phase==='planted',s.phase+JSON.stringify(s.bomb));
  ok('Bom hiện ra trên cả 2 máy',(await A.evaluate(()=>__fps.bombMesh.visible))&&(await B.evaluate(()=>__fps.bombMesh.visible)));
  const bp=await A.evaluate(()=>__fps.bombMesh.position.toArray()); await tp(atk,X+1,Y,Z+22); await tp(def,bp[0]+0.6,bp[1]>0.5?bp[1]-0.1:0,bp[2]); await W(A,350); await hold(def,true); await W(A,1000); const sh=await def.evaluate(()=>{const f=__fps; const x=f.inv.secondary.ammo; f._equip('secondary',true); f.wantShot=true; f.mouseDown=true; return x;}); await W(A,200); const sh2=await def.evaluate(()=>{const f=__fps; f.mouseDown=false; f.wantShot=false; return [f.inv.secondary.ammo,f.net.acting];}); ok('Đang gỡ bom không bắn nhầm',sh===sh2[0]&&sh2[1]==='defuse',JSON.stringify([sh,sh2])); await W(A,6500); await hold(def,false);
  s=await st(A); ok('Gỡ bom thành công',s.phase!=='planted',JSON.stringify([s.phase,s.score]));
  // hiệp 3: bom nổ
  await phase(A,'buy'); await buy(def,'ghost'); await phase(A,'live'); await tp(def,X+3,Y,Z+3); await tp(atk,X,Y,Z); await W(A,400); await hold(atk,true); await W(A,4500); await hold(atk,false); s=await st(A); console.log('  hiệp 3',s.phase); await tp(atk,X-60,0,Z+40);
  const t=Date.now(); while(Date.now()-t<45000&&(await st(A)).phase==='planted') await W(A,200); s=await st(def); ok('Bom nổ, phe tấn công thắng, người đứng gần chết và mất súng',s.phase!=='planted'&&!s.me.alive&&!s.me.primary,JSON.stringify([s.phase,s.score,s.me.alive,s.me.primary]));
  // các hiệp còn lại: hạ nhanh tới 8
  let side0=(await st(A)).me.side, swapped=false;
  for(let r=0;r<16;r++){
    s=await st(A); if(!s||s.phase==='gameover') break;
    try{ s=await phase(A,['live','gameover'],12000);}catch(e){console.log(e.message);break;} if(s.phase==='gameover') break;
    if((await st(A)).me.side!==side0) swapped=true;
    await A.evaluate(()=>__fps._equip('secondary',true)); await tp(B,PX,0,PZ); await tp(A,0,0,14); await W(A,350); await aim(A,PX,1.45,PZ);
    for(let k=0;k<12&&(await st(A)).phase==='live';k++){await aim(A,PX,1.45,PZ); await shoot(A,1);}
    const s2=await st(A); process.stdout.write(`  hiệp ${s.round}: ${JSON.stringify(s2?.score)} ${s2?.phase}\n`);
    const t=Date.now(); while(Date.now()-t<6000){const q=await st(A); if(!q||q.phase!=='end') break; await W(A,100);}
  }
  ok('Đổi phe sau hiệp 7',swapped); await A.waitForFunction(()=>__fps.mode==='rooms',null,{timeout:20000}).catch(()=>{});
  const end=await A.evaluate(()=>JSON.stringify([__fps.mode,__fps.room?.state,__fps.room?.lastResult])); ok('Chạm 8 kết thúc, về phòng',/rooms|lobby/.test(end),end);
  // sau trận: The Range + mở lại
  await A.evaluate(()=>{const f=__fps; if(f.roomsOpen) f._closeRooms(); f._showOverlay?.('menu');}); await A.evaluate(()=>__fps._startPractice()); await W(A,300);
  const pr=await A.evaluate(()=>{const f=__fps; return [f.mode,f.dummies.length,!f.campus?.group.visible,f.campus?.group.visible,f.solids===f.range.solids,f.p.pos.toArray(),f.inv.primary?.id];}); ok('Sau trận vào lại The Range',pr[1]===12&&pr[2]&&!pr[3]&&pr[4]&&pr[6]==='thunder',JSON.stringify(pr));
  await A.evaluate(()=>{__fps._startCampus();}); await W(A,300); ok('Sau trận vào được map tự do',await A.evaluate(()=>__fps.mode==='campus'&&__fps.campus.group.visible&&__fps.dummies.length>0));
});
