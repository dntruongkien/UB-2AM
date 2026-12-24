// Bảng mua đồ. Chạy với BUY_TIME = 14, START_CREDITS = 3500
const {go,match,phase,st}=require('./vlib.js'); const W=(p,ms)=>p.waitForTimeout(ms);
const ok=(n,v,x='')=>console.log(v?'OK ':'SAI',n,x);
const card=(p,id)=>p.evaluate(id=>{const e=document.querySelector(`.fps-item[data-item="${id}"]`); return [e.className.replace('fps-item ',''),e.querySelector('.fps-price').textContent,e.querySelector('.fps-have').textContent,e.querySelector('.fps-refund').classList.contains('hidden')?'':e.querySelector('.fps-refund').textContent].join('|')},id);
const me=async p=>(await st(p)).me;
go(+process.argv[2]||8799,['An','Binh'],async(A,B)=>{ await match(A,B); await phase(A,'buy');
 for(const p of [A,B]) p.on('pageerror',e=>console.log('LOI',e.message));
 await A.evaluate(()=>{__fps._lk=false; document.exitPointerLock(); __fps._openBuy();}); await W(A,300);
 ok('Vandal du tien',(await card(A,'thunder'))==='gun|$2900||',await card(A,'thunder')); ok('Operator thieu 1200',(await card(A,'longbow')).includes('Thiếu $1200'));
 await A.click('[data-buy="thunder"]'); await A.keyboard.press('Space'); await W(A,300); ok('Mua Vandal, Space khong mua lai',(await me(A)).credits===600,await card(A,'thunder'));
 await A.click('[data-buy="longbow"]'); await W(A,250); ok('Khong du tien thi khong mua duoc',(await me(A)).primary==='thunder');
 await A.click('[data-buy="light"]'); await A.click('[data-buy="smoke"]'); await W(A,300); await A.keyboard.press('Space'); await A.keyboard.press('Enter'); await W(A,200); ok('Giap, khoi',(await me(A)).credits===0&&(await me(A)).utils.smoke===1,[await card(A,'light'),await card(A,'smoke'),await card(A,'heavy')].join('  '));
 await A.hover('[data-buy="ghost"]'); await W(A,1500); await A.screenshot({path:'/tmp/pw/shop2.png'});
 await A.click('[data-refund="light"]'); await W(A,250); ok('Nut Hoan giap',(await me(A)).credits===400&&(await me(A)).armor===0,await card(A,'light'));
 await A.click('[data-refund="thunder"]',{button:'right'}); await W(A,250); ok('Chuot phai tren nut Hoan',(await me(A)).primary===null&&(await me(A)).credits===3300);
 await A.click('[data-buy="heavy"]'); await A.click('[data-buy="smoke"]'); await W(A,300); ok('Giap nang thi giap nhe khoa',(await card(A,'light')).includes('Đã có giáp tốt hơn'),await card(A,'smoke'));
 await A.keyboard.press('b'); await W(A,200); ok('B dong bang',!(await A.evaluate(()=>__fps.buyOpen)));
 await A.evaluate(()=>{document.exitPointerLock();__fps._openBuy()}); await A.keyboard.press('Escape'); await W(A,200); ok('Esc ra bang tam dung',await A.evaluate(()=>!__fps.buyOpen&&!__fps.el.overlay.classList.contains('hidden')));
 await A.evaluate(()=>__fps._openBuy()); await A.waitForFunction(()=>__fps.net.state.phase==='live',null,{timeout:40000}); await W(A,300); ok('Het gio tu dong',!(await A.evaluate(()=>__fps.buyOpen)));
 await A.evaluate(()=>{document.exitPointerLock();__fps._openBuy()}); await W(A,300); ok('Mo luc dang dau',await A.evaluate(()=>__fps.el.buy.classList.contains('closed')&&__fps.el.shopTip.textContent.startsWith('Đã hết giờ')&&__fps.el.shopTime.textContent.includes('Hết giờ'))); await A.screenshot({path:'/tmp/pw/shop2b.png'});
 // Bai tap
 await B.evaluate(()=>{document.exitPointerLock();const f=__fps; f.send({type:'fps_room_leave'});}); await W(B,600); await B.evaluate(()=>{const f=__fps; if(f.roomsOpen) f._closeRooms(); f._startPractice();}); await W(B,400); await B.evaluate(()=>{document.exitPointerLock();__fps._openBuy()});
 await B.click('[data-buy="ghost"]'); await B.click('[data-buy="heavy"]'); await W(B,200); ok('Tap: lay sung, giap',await B.evaluate(()=>__fps.inv.primary.id==='ghost'&&__fps.p.armor===50),[await card(B,'ghost'),await card(B,'ranger')].join('  '));
 await B.waitForFunction(()=>[...document.querySelectorAll('.fps-buy-art')].every(i=>!i.hidden),null,{timeout:20000}); await B.screenshot({path:'/tmp/pw/shop2c.png'});
 await B.click('[data-refund="ghost"]'); await B.click('[data-buy="heavy"]',{button:'right'}); ok('Tap: bo',await B.evaluate(()=>!__fps.inv.primary&&__fps.p.armor===0)); await B.click('[data-act="refill"]'); ok('Tap: nap day',await B.evaluate(()=>__fps.inv.smoke===2));
 await B.click('[data-act="buy-close"]'); ok('Xong dong bang',!(await B.evaluate(()=>__fps.buyOpen)));
});
