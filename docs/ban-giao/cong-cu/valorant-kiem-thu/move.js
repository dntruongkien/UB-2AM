// Server chặn chạy quá nhanh và đếm đạn. Dựng bản thử với MOVE=True
const {go,ok,st,tp,phase,match}=require('./vlib.js'); const W=(p,ms)=>p.waitForTimeout(ms);
go(+process.argv[2]||8799,['An','Binh'],async(A,B)=>{ await match(A,B);
 for(const p of [A,B]) await p.evaluate(()=>{const f=__fps; f.render=()=>{}; f._fx=0; const t=f._toast.bind(f); f._toast=(m)=>{ if(m.startsWith('Mạng')) f._fx++; return t(m);};});
 await phase(A,'live',20000);
 const roam=(p,ms)=>p.evaluate(async ms=>{const f=__fps; f._equip('melee',true); f.keys.KeyW=true; const e=performance.now()+ms; let i=0; while(performance.now()<e){ if(i%6===0) f.p.yaw+=(Math.random()-.5)*1.6; const q=f.p.pos.clone(); await new Promise(r=>setTimeout(r,250)); if(f.p.pos.distanceTo(q)<.5) f.p.yaw+=1+Math.random()*2; if(Math.random()<.3) f._jump(); i++; } f.keys.KeyW=false;},ms);
 await Promise.all([roam(A,22000),roam(B,22000)]);
 const s=await st(A); ok('Chay 22 giay khong bi keo',await A.evaluate(()=>__fps._fx)===0&&await B.evaluate(()=>__fps._fx)===0);
 const near=async(p,n)=>{const s=await st(p),q=await p.evaluate(()=>__fps.p.pos.toArray()); const d=Math.hypot(s.me.x-q[0],s.me.z-q[2]); ok(n,d<1.2,d.toFixed(2));};
 await near(A,'Server dung cho voi client');
 // mang dung 1,5 giay roi don tin
 await A.evaluate(()=>{const f=__fps,o=f.send.bind(f); f._q=[]; f._o=o; f.send=(m)=>f._q?(f._q.push(m),true):o(m); });
 const r=roam(A,2600); await W(A,1500); await A.evaluate(()=>{const f=__fps,q=f._q; f._q=null; q.forEach(f._o);}); await r; await W(A,300); await near(A,'Mang dung 1,5 giay: khong mat vi tri'); ok('khong bi keo',await A.evaluate(()=>__fps._fx)===0);
 // gian lan
 const from=await A.evaluate(()=>__fps.p.pos.toArray()); await tp(A,from[0]>0?-50:50,0,0); await W(A,2000); const q=await A.evaluate(()=>__fps.p.pos.toArray()); ok('Dich chuyen thi bi keo ve',Math.hypot(q[0]-from[0],q[2]-from[2])<1.5&&await A.evaluate(()=>__fps._fx)===1,[from,q].map(v=>v.map(x=>x.toFixed(1))).join(' | '));
 await roam(A,1500); await W(A,300); await near(A,'Sau khi bi keo van di binh thuong');
 // dan sau khi tai lai trang
 await A.evaluate(async()=>{const f=__fps; f._equip('secondary',true); for(let i=0;i<5;i++){f.send({type:'fps_shot',weapon:'ranger',hits:[],ends:[]}); await new Promise(r=>setTimeout(r,200));}}); await W(A,200);
 ok('Server dem dan',(await A.evaluate(()=>__fps.net.me.ammo.secondary.join()))==='7,36',await A.evaluate(()=>__fps.net.me.ammo.secondary.join()));
});
