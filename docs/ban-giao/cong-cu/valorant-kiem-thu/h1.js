// contact sheet: node h1.js <out> <mode: old|new> [yaw]
const {chromium}=require('playwright'); (async()=>{const [,,out,mode,yaw='0.5']=process.argv; const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']}); const p=await b.newPage({viewport:{width:1900,height:760}}); p.on('pageerror',e=>console.log('ERR',e.message)); p.on('console',m=>m.type()=='error'&&console.log(m.text()));
await p.goto('http://127.0.0.1:8801/hero.html'); await p.waitForFunction(()=>window.ready,null,{timeout:20000});
await p.evaluate(async([mode,yaw])=>{
 const r=new THREE.WebGLRenderer({antialias:true}); r.setSize(1900,760); document.body.append(r.domElement); const s=new THREE.Scene(); s.background=new THREE.Color(0x8fa3b5);
 s.add(new THREE.HemisphereLight(0xffffff,0x8090a0,2.2)); const d=new THREE.DirectionalLight(0xffffff,2.2); d.position.set(2,4,5); s.add(d);
 const c=new THREE.PerspectiveCamera(14,1900/760,.1,100); c.position.set(0,1.1,20); c.lookAt(0,0.95,0);
 let i=0; const N=ids.length; const {createHeroMesh,updateHeroMesh}=await import('/js/animator.js');
 for(const id of ids){ let g; if(mode==='old'){ const f={id,heroId:id,team:'red',x:0,y:0,aimAngle:0,anim:'idle'}; const m=createHeroMesh(f,cfg[id],false); m.children[0].visible=false; m.scale.setScalar(1.8/58); g=new THREE.Group(); const h=new THREE.Group(); h.add(m); h.rotation.y=-Math.PI/2; g.add(h); }
  else { const F=await import('/js/fpsHero.js'); g=F.buildHeroAvatar(id,cfg[id],"atk"); const h=new THREE.Group(); h.add(g); h.children[0].rotation.y=0; g=h; }
  g.position.x=(i-(N-1)/2)*1.15; g.rotation.y=+yaw+(mode==='old'?0:0); s.add(g); i++; }
 r.render(s,c);
},[mode,yaw]); await p.screenshot({path:out}); await b.close();})();
