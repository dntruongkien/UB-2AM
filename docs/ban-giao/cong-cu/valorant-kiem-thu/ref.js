const {go,ok,st,tp,phase,match,buy}=require('./vlib.js');
const W=(p,ms)=>p.waitForTimeout(ms);
const R=(p,id)=>p.click(`[data-buy="${id}"]`,{button:'right'}), L=(p,id)=>p.click(`[data-buy="${id}"]`);
const inv=p=>p.evaluate(()=>[__fps.inv.primary?.id||null,__fps.inv.secondary?.id,__fps.slot,__fps.p.armor]);
go(+process.argv[2],['Kien','Dat'],async(A,B)=>{
  await match(A,B); await phase(A,'buy'); await A.evaluate(()=>__fps._openBuy());
  const c0=(await st(A)).me.credits;
  for(const i of ['magnum','thunder','heavy','smoke','smoke']) {await L(A,i); await W(A,60);} await W(A,250);
  let m=(await st(A)).me; ok('Mua 5 món',c0-m.credits===800+2900+1000+400,JSON.stringify([c0-m.credits,m.refund]));
  await A.screenshot({path:'/tmp/pw/ref_buy.png'});
  await R(A,'thunder'); await W(A,250); m=(await st(A)).me; let v=await inv(A); ok('Hoàn Vandal: tay về súng lục',c0-m.credits===2200&&v[0]===null&&v[2]==='secondary',JSON.stringify([c0-m.credits,v]));
  await R(A,'smoke'); await W(A,250); m=(await st(A)).me; ok('Hoàn 1 khói',m.utils.smoke===1&&c0-m.credits===2000);
  await R(A,'heavy'); await R(A,'magnum'); await R(A,'smoke'); await W(A,250); m=(await st(A)).me; v=await inv(A); ok('Hoàn hết: đủ tiền ban đầu',m.credits===c0&&v[1]==='ranger'&&v[3]===0&&m.utils.smoke===0,JSON.stringify([m.credits,v]));
  await R(A,'thunder'); await W(A,200); ok('Hoàn món không mua: không được thêm tiền',(await st(A)).me.credits===c0,await A.evaluate(()=>document.querySelector('.fps-toast').textContent));
  await L(A,'ghost'); await W(A,200); await A.evaluate(()=>__fps._closeBuy()); await phase(A,'live',30000);
  await A.evaluate(()=>__fps.send({type:'fps_refund',item:'ghost'})); await W(A,250); m=(await st(A)).me; ok('Hết giờ mua thì không hoàn được',m.primary==='ghost'&&m.credits===c0-2900,JSON.stringify(m.refund));
  // The Range
  await B.evaluate(()=>{const f=__fps; f.send({type:'fps_room_leave'});}); await W(B,600); await B.evaluate(()=>{const f=__fps; if(f.roomsOpen) f._closeRooms(); f._startPractice();}); await W(B,400); await B.evaluate(()=>__fps._openBuy());
  await L(B,'thunder'); await L(B,'heavy'); const x=await inv(B); await R(B,'thunder'); await R(B,'heavy'); const y=await inv(B); ok('The Range: bỏ súng và giáp',x[0]==='thunder'&&x[3]===50&&y[0]===null&&y[2]==='secondary'&&y[3]===0,JSON.stringify([x,y])); await W(B,300);
});
