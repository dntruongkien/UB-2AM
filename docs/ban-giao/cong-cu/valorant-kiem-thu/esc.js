const {go,ok}=require('./vlib.js');
const W=(p,ms)=>p.waitForTimeout(ms);
go(+process.argv[2]||8799,['An'],async(A)=>{
 await A.evaluate(()=>{delete __fps.locked;});
 const L=()=>A.evaluate(()=>[__fps.locked,!__fps.el.overlay.classList.contains('hidden')].join());
 const is=async(n,want,ms=1200)=>{const t=Date.now(); let v; while((v=await L())!==want&&Date.now()-t<ms) await W(A,60); ok(n,v===want,v);};
 const pause=async()=>{await A.evaluate(()=>document.exitPointerLock()); await W(A,350);};
 for(const [act,mode] of [['play','practice'],['campus','campus']]){
  await A.click(`.fps-overlay [data-act="${act}"]`); await is(mode+': vào là khoá chuột','true,false',3000); await pause(); await is('Nhả chuột thì hiện bảng','false,true');
  if(act==='play') await A.screenshot({path:'/tmp/pw/m_practice.png'}); else await A.screenshot({path:'/tmp/pw/m_campus.png'});
  await A.click('.fps-close'); await is('✕ là chơi tiếp','true,false',2500); await pause(); await A.click('.fps-resume'); await is('Tiếp tục là chơi tiếp','true,false',2500);
  await pause(); await A.keyboard.press('Escape'); await is('Esc tắt bảng','false,false'); await A.keyboard.press('Escape'); await is('Esc mở lại bảng','false,true'); await W(A,300); await A.keyboard.press('Escape'); await A.mouse.click(640,360); await is('Bấm màn hình là chơi tiếp','true,false',2500);
  await pause(); await A.click('[data-act="modes"]'); await W(A,250); ok('Về chọn chế độ',await A.evaluate(()=>!__fps.mode&&__fps.active&&!__fps.el.overlay.classList.contains('paused')&&__fps.range.group.visible&&!__fps.campus?.group.visible&&__fps.dummies.length===12)); }
 await A.click('.fps-overlay [data-act="play"]'); await is('Vào lại The Range','true,false',2500); await pause();
 await A.click('.fps-overlay [data-act="settings"]'); await W(A,200); await A.keyboard.press('Escape'); await is('Esc trong cài đặt không tắt bảng tạm dừng','false,true');
 await A.evaluate(()=>{document.getElementById('settings-modal').classList.add('hidden'); const c=__fps.el.canvas,o=c.requestPointerLock.bind(c); let n=0; c.requestPointerLock=(...a)=>++n<=4?Promise.reject(new Error('x')):o(...a);}); await A.click('.fps-close'); await is('Bị từ chối thì tự thử lại','true,false',2500);
 await pause(); await A.click('[data-act="leave"]'); await A.screenshot({path:'/tmp/pw/m_ask.png'}); await W(A,3200); ok('3 giây không bấm thì nút trở lại như cũ',/Thoát về sảnh/.test(await A.innerText('[data-act="leave"]')));
 await A.setViewportSize({width:1366,height:600}); await W(A,300); await A.screenshot({path:'/tmp/pw/m_small.png'});
});
