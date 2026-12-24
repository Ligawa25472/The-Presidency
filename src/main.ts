import * as THREE from 'three';
import './ui/grace-design.css';
import './style.css';
import countiesData from './data/counties.json';
import geoRaw from './data/kenya-counties.geojson?raw';
const geoData=JSON.parse(geoRaw);

type County = {
  code:number; name:string; region:string; centroid:{lon:number;lat:number}; weight:number; issues:string[];
  governor:{name:string;party:string;deputy:string}; senator:{name:string;party:string};
  womanRep:{name:string;party:string}; mpCount:number; mcaCount:{elected:number;nominated:number;total:number};
};
const counties = (countiesData as any).counties as County[];
const byCode = new Map(counties.map(c=>[c.code,c]));

// ---------- game state ----------
const seeded = (n:number)=>{ const x=Math.sin(n*127.1)*43758.5453; return x-Math.floor(x); };
const support = new Map<number,number>(counties.map(c=>[c.code, Math.round(34+seeded(c.code)*28)]));
let turn=1, funds=120, started=false, election=false, selected:County|null=null, actionsLeft=2;
const national=()=>{ let s=0,w=0; counties.forEach(c=>{s+=(support.get(c.code)||50)*c.weight; w+=c.weight;}); return s/w; };
const counties25=()=>counties.filter(c=>(support.get(c.code)||0)>=25).length;
const clamp=(v:number,a=5,b=92)=>Math.max(a,Math.min(b,v));

// ---------- three scene ----------
const canvas=document.getElementById('scene') as HTMLCanvasElement;
const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x0a1626);
scene.fog=new THREE.Fog(0x0a1626,90,190);
const camera=new THREE.PerspectiveCamera(42,1,0.1,400);

// sky dome gradient
const sky=new THREE.Mesh(new THREE.SphereGeometry(220,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,
 vertexShader:'varying vec3 vP; void main(){vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'varying vec3 vP; void main(){float h=normalize(vP).y*.5+.5; vec3 c=mix(vec3(.98,.55,.25),vec3(.04,.09,.18),smoothstep(.42,.78,h)); c=mix(vec3(.05,.10,.16),c,smoothstep(.18,.45,h)); gl_FragColor=vec4(c,1.);}'}));
scene.add(sky);

const sun=new THREE.DirectionalLight(0xffd9a0,3.2); sun.position.set(-45,38,28); sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048); sun.shadow.camera.left=-55;sun.shadow.camera.right=55;sun.shadow.camera.top=55;sun.shadow.camera.bottom=-55;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbcd7ff,0x3a2a18,0.95));
const rim=new THREE.DirectionalLight(0x7fb4ff,0.9); rim.position.set(50,20,-40); scene.add(rim);

// ocean / ground
const ocean=new THREE.Mesh(new THREE.CircleGeometry(150,64),new THREE.MeshStandardMaterial({color:0x0d2b3d,roughness:.32,metalness:.25}));
ocean.rotation.x=-Math.PI/2; ocean.position.y=-1.25; ocean.receiveShadow=true; scene.add(ocean);

// projection lon/lat -> world
const LON0=37.9,LAT0=0.35,SCALE=7.2;
const proj=(lon:number,lat:number)=>new THREE.Vector2((lon-LON0)*SCALE,(lat-LAT0)*SCALE*1.08);
const colorFor=(s:number)=>{ // red -> stone -> green
  const red=new THREE.Color(0x9c3a2e), stone=new THREE.Color(0x9a8f7a), green=new THREE.Color(0x1f7a4d);
  return s<50? red.clone().lerp(stone,clamp((s-20)/30,0,1)) : stone.clone().lerp(green,clamp((s-50)/35,0,1));
};

const countyMeshes=new Map<number,THREE.Mesh[]>();
const pickables:THREE.Mesh[]=[];
function shapeFromRing(ring:number[][]){
  const sh=new THREE.Shape();
  ring.forEach(([lon,lat],i)=>{const p=proj(lon,lat); i?sh.lineTo(p.x,p.y):sh.moveTo(p.x,p.y);});
  return sh;
}
for(const f of (geoData as any).features){
  const code=f.properties.code as number; const s=support.get(code)||50;
  const polys = f.geometry.type==='Polygon'? [f.geometry.coordinates] : f.geometry.coordinates;
  const meshes:THREE.Mesh[]=[];
  for(const poly of polys){
    const shape=shapeFromRing(poly[0]);
    for(let h=1;h<poly.length;h++){ const hole=new THREE.Path(); poly[h].forEach(([lon,lat]:number[],i:number)=>{const p=proj(lon,lat); i?hole.lineTo(p.x,p.y):hole.moveTo(p.x,p.y);}); shape.holes.push(hole); }
    const depth=0.55+s/55;
    const geo=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:.07,bevelSize:.06,bevelSegments:2,curveSegments:4});
    const mat=new THREE.MeshStandardMaterial({color:colorFor(s),roughness:.62,metalness:.06});
    const mesh=new THREE.Mesh(geo,mat);
    mesh.rotation.x=-Math.PI/2; mesh.position.y=0; mesh.castShadow=true; mesh.receiveShadow=true;
    mesh.userData.code=code; scene.add(mesh); meshes.push(mesh); pickables.push(mesh);
    // gold-ish edge lines
    const edges=new THREE.LineSegments(new THREE.EdgesGeometry(geo,18),new THREE.LineBasicMaterial({color:0xf5e7c1,transparent:true,opacity:.20}));
    edges.rotation.copy(mesh.rotation); edges.position.copy(mesh.position); scene.add(edges); mesh.userData.edges=edges;
  }
  countyMeshes.set(code,meshes);
}
function refreshCounty(code:number,animate=true){
  const s=support.get(code)||50; const col=colorFor(s);
  countyMeshes.get(code)?.forEach(m=>{
    (m.material as THREE.MeshStandardMaterial).color.copy(col);
    const target=(selected?.code===code?0.55:0)+ (s-50)/220;
    m.position.y=animate?target:target; if(m.userData.edges) m.userData.edges.position.y=m.position.y;
  });
}
counties.forEach(c=>refreshCounty(c.code,false));

// Mt Kenya + Lake Victoria + Nairobi glow + trees
const mt=new THREE.Group();
const cone=new THREE.Mesh(new THREE.ConeGeometry(2.5,4.6,7),new THREE.MeshStandardMaterial({color:0x5b6b62,roughness:.9,flatShading:true}));
cone.position.y=2.2; cone.castShadow=true; mt.add(cone);
const snow=new THREE.Mesh(new THREE.ConeGeometry(1.05,1.9,7),new THREE.MeshStandardMaterial({color:0xffffff,roughness:.55,flatShading:true}));
snow.position.y=4.15; mt.add(snow);
const mtP=proj(37.31,-0.15); mt.position.set(mtP.x,0.7,-mtP.y); scene.add(mt);
const lake=new THREE.Mesh(new THREE.CircleGeometry(4.4,40),new THREE.MeshStandardMaterial({color:0x2e7fb8,roughness:.18,metalness:.35,transparent:true,opacity:.92}));
lake.rotation.x=-Math.PI/2; const lk=proj(33.7,-0.35); lake.position.set(lk.x,0.62,-lk.y); scene.add(lake);
const nbo=proj(36.82,-1.29);
const glow=new THREE.PointLight(0xffc766,90,26,1.8); glow.position.set(nbo.x,3.2,-nbo.y); scene.add(glow);
const beacon=new THREE.Mesh(new THREE.SphereGeometry(.34,20,20),new THREE.MeshBasicMaterial({color:0xffd98a}));
beacon.position.copy(glow.position); scene.add(beacon);
// instanced acacia-ish trees
{
  const treeGeo=new THREE.ConeGeometry(.32,1.15,6); const treeMat=new THREE.MeshStandardMaterial({color:0x2e6b3e,roughness:.9,flatShading:true});
  const trees=new THREE.InstancedMesh(treeGeo,treeMat,260); const m4=new THREE.Matrix4(); let placed=0;
  for(let i=0;i<900&&placed<260;i++){ const c=counties[Math.floor(seeded(i+9)*47)]; const p=proj(c.centroid.lon+(seeded(i)-.5)*.7,c.centroid.lat+(seeded(i+3)-.5)*.7);
    m4.makeTranslation(p.x,1.25,-p.y); trees.setMatrixAt(placed++,m4); }
  trees.count=placed; trees.castShadow=true; scene.add(trees);
}
// confetti points (hidden until win)
const confetti=(()=>{ const n=900,pos=new Float32Array(n*3),col=new Float32Array(n*3); const cols=[new THREE.Color(0xc9a227),new THREE.Color(0x1f7a4d),new THREE.Color(0xf5f1e8),new THREE.Color(0xb3352b)];
 for(let i=0;i<n;i++){pos[i*3]=(Math.random()-.5)*70;pos[i*3+1]=Math.random()*26+8;pos[i*3+2]=(Math.random()-.5)*60;const c=cols[i%4];col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b;}
 const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('color',new THREE.BufferAttribute(col,3));
 const p=new THREE.Points(g,new THREE.PointsMaterial({size:.34,vertexColors:true})); p.visible=false; scene.add(p); return p; })();

// camera control (drag orbit, wheel/pinch zoom, gentle auto-rotate on title)
let theta=-0.25,phi=0.92,dist=(innerWidth<innerHeight?112:74),target=new THREE.Vector3(0,0,2),camGoal:{theta:number,phi:number,dist:number,target:THREE.Vector3}|null=null;
function applyCam(){ camera.position.set(target.x+dist*Math.sin(phi)*Math.sin(theta),dist*Math.cos(phi),target.z+dist*Math.sin(phi)*Math.cos(theta)); camera.lookAt(target); }
let dragging=false,px=0,py=0,moved=0,pinch=0;
canvas.addEventListener('pointerdown',e=>{dragging=true;px=e.clientX;py=e.clientY;moved=0;canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener('pointermove',e=>{ if(!dragging)return; const dx=e.clientX-px,dy=e.clientY-py; px=e.clientX;py=e.clientY; moved+=Math.abs(dx)+Math.abs(dy);
 theta-=dx*0.005; phi=clamp(phi-dy*0.004,0.45,1.25); camGoal=null; });
canvas.addEventListener('pointerup',e=>{dragging=false; if(moved<7) pick(e);});
canvas.addEventListener('wheel',e=>{e.preventDefault(); dist=clamp(dist+e.deltaY*0.045,34,130);},{passive:false});
canvas.addEventListener('touchmove',e=>{ if(e.touches.length===2){ const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
 if(pinch) dist=clamp(dist-(d-pinch)*0.12,34,130); pinch=d; }},{passive:true});
canvas.addEventListener('touchend',()=>pinch=0);
const ray=new THREE.Raycaster();
function pick(e:PointerEvent){ if(!started||election)return; const r=canvas.getBoundingClientRect();
 const v=new THREE.Vector2(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1); ray.setFromCamera(v,camera);
 const hit=ray.intersectObjects(pickables,false)[0]; if(hit) selectCounty(byCode.get(hit.object.userData.code)!); }
function flyTo(c:County){ const p=proj(c.centroid.lon,c.centroid.lat);
 camGoal={theta:theta,phi:0.78,dist:46,target:new THREE.Vector3(p.x,0,-p.y)}; }
function flyHome(){ camGoal={theta:-0.25,phi:0.92,dist:(innerWidth<innerHeight?112:74),target:new THREE.Vector3(0,0,2)}; }

// ---------- UI ----------
const app=document.getElementById('app')!;
app.innerHTML=`
<header class="hud-top" id="hud" hidden>
  <div class="hud-brand"><span class="hud-brand-name">The <em>Presidency</em></span><span class="hud-turn num" id="hud-turn">Turn 1 of 10 · to 10 Aug 2027</span></div>
  <div class="hud-stats">
    <div class="hud-stat"><span class="hud-stat-label">Funds</span><strong class="hud-stat-value" id="st-funds">KSh 120m</strong></div>
    <div class="hud-stat"><span class="hud-stat-label">National</span><strong class="hud-stat-value hud-stat-value--gold" id="st-nat">—</strong></div>
    <div class="hud-stat hud-stat--secondary"><span class="hud-stat-label">25% counties</span><strong class="hud-stat-value" id="st-24">— / 24</strong></div>
    <div class="hud-stat hud-stat--secondary"><span class="hud-stat-label">Actions</span><strong class="hud-stat-value" id="st-act">2</strong></div>
  </div>
</header>
<section class="title-screen" id="title">
  <p class="kicker title-kicker">Kenya · 10 August 2027 · 47 counties</p>
  <h1 class="title-name">The <em>Presidency</em></h1><hr class="title-rule"/>
  <p class="title-sub">Win <strong>50% + 1</strong> nationally and at least <strong>25% in 24 counties</strong>. Ten turns. Every governor, senator and MCA on the map is real.</p>
  <div class="title-actions"><button class="btn btn-gold" id="start">Start Campaign</button></div>
  <p class="title-meta">Drag to orbit · Scroll or pinch to zoom · Tap a county</p>
</section>
<aside class="county-panel" id="panel" aria-hidden="true"></aside>
<nav class="dock" id="dock" hidden aria-label="Campaign actions">
  <button class="dock-btn" data-act="rally"><span class="dock-label">Rally</span><span class="dock-cost">KSh 18m</span></button>
  <button class="dock-btn" data-act="coalition"><span class="dock-label">Coalition</span><span class="dock-cost">KSh 25m</span></button>
  <button class="dock-btn" data-act="media"><span class="dock-label">Media</span><span class="dock-cost">KSh 14m</span></button>
  <span class="dock-sep" aria-hidden="true"></span>
  <button class="dock-btn dock-btn--primary" data-act="end"><span class="dock-label">End Turn</span></button>
</nav>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<div class="scrim" id="scrim"></div><div id="modal"></div>
<footer class="ticker" id="ticker" hidden><span class="ticker-label">Results</span><div class="ticker-viewport"><span class="ticker-item" id="ticker-text"></span></div></footer>`;
const $=(id:string)=>document.getElementById(id)!;
function toast(msg:string){ const t=$('toast'); t.textContent=msg; t.classList.add('is-open'); setTimeout(()=>t.classList.remove('is-open'),3400); }
function renderStats(){ $('hud-turn').textContent=`Turn ${Math.min(turn,10)} of 10 · to 10 Aug 2027`; $('st-funds').textContent=`KSh ${funds}m`;
 $('st-nat').textContent=national().toFixed(1)+'%'; $('st-24').textContent=`${counties25()} / 24`; $('st-act').textContent=String(actionsLeft); }
function selectCounty(c:County){ selected=c; counties.forEach(x=>refreshCounty(x.code)); flyTo(c); renderPanel(); }
function renderPanel(){ const p=$('panel'); if(!selected){p.classList.remove('is-open');p.setAttribute('aria-hidden','true');return;} const c=selected,s=support.get(c.code)||50;
 p.classList.add('is-open'); p.setAttribute('aria-hidden','false'); p.innerHTML=`
 <span class="panel-grabber" aria-hidden="true"></span>
 <div class="panel-head"><div class="panel-head-row"><div>
 <p class="kicker">${c.region} · County ${String(c.code).padStart(2,'0')}</p><h2 class="panel-title">${c.name}</h2>
 <p class="panel-subtitle">${c.mpCount} MPs · ${c.mcaCount.total} MCAs</p></div>
 <button class="panel-close" id="panel-close" aria-label="Close county panel">×</button></div></div>
 <div class="panel-body">
  <section class="panel-section"><p class="kicker kicker--muted panel-section-title">Support</p>
   <div class="support-bar"><div class="support-fill" style="width:${s}%"></div><span class="support-marker"></span></div>
   <div class="support-legend"><span class="is-you">You <strong>${s.toFixed(0)}%</strong></span><span class="is-rival">Rival <strong>${(100-s).toFixed(0)}%</strong></span></div></section>
  <section class="panel-section"><p class="kicker kicker--muted panel-section-title">Leaders</p>
   <ul class="leader-list">
    <li class="leader-row"><span class="leader-role">Governor</span><span class="leader-name">${c.governor.name} · ${c.governor.party}</span></li>
    <li class="leader-row"><span class="leader-role">Senator</span><span class="leader-name">${c.senator.name} · ${c.senator.party}</span></li>
    <li class="leader-row"><span class="leader-role">Woman Rep</span><span class="leader-name">${c.womanRep.name} · ${c.womanRep.party}</span></li>
    <li class="leader-row"><span class="leader-role">MCAs</span><span class="leader-name">${c.mcaCount.elected} elected + ${c.mcaCount.nominated} nominated</span></li>
   </ul></section>
  <section class="panel-section"><p class="kicker kicker--muted panel-section-title">Top issues</p>
   <div class="chip-row">${c.issues.map(i=>`<span class="chip chip--issue">${i}</span>`).join('')}</div></section>
 </div>
 <div class="panel-foot"><button class="btn btn-gold btn-block" id="panel-rally">Hold rally here <span class="btn-cost">· KSh 18m</span></button>
 <p class="panel-foot-note">Cost shown before you commit.</p></div>`;
 $('panel-close').onclick=()=>{selected=null;renderPanel();counties.forEach(x=>refreshCounty(x.code));flyHome();};
 $('panel-rally').onclick=()=>doAction('rally');
}
const events=[
 {t:'Youth registration drive',d:'Young voters queue at Huduma centres. Back the drive or save funds?',a:['Fund it · KSh 10m',()=>{funds=Math.max(0,funds-10);shiftAll(1.2);}],b:['Save funds',()=>{funds+=8;}]},
 {t:'Cost of living debate',d:'A televised debate on unga, fuel and rent. Go bold or stay measured?',a:['Bold plan',()=>shiftAll(1.6)],b:['Measured',()=>shiftAll(.6)]},
 {t:'County tour invitation',d:'Governors invite you to a devolution summit. Attend or send your deputy?',a:['Attend · KSh 8m',()=>{funds=Math.max(0,funds-8);shiftRegion(2.2);}],b:['Send deputy',()=>shiftRegion(.8)]},
 {t:'Viral clip',d:'A rally clip is everywhere. Amplify it or let it ride?',a:['Amplify · KSh 6m',()=>{funds=Math.max(0,funds-6);shiftAll(1.1);}],b:['Let it ride',()=>shiftAll(.4)]},
 {t:'Integrity pledge',d:'Civil society asks candidates to sign an integrity charter.',a:['Sign publicly',()=>shiftAll(1.3)],b:['Decline quietly',()=>shiftAll(-.8)]},
];
function shiftAll(d:number){ counties.forEach(c=>{support.set(c.code,clamp((support.get(c.code)||50)+d+(seeded(c.code+turn)-.5)));refreshCounty(c.code);}); }
function shiftRegion(d:number){ const r=selected?.region; counties.filter(c=>!r||c.region===r).forEach(c=>{support.set(c.code,clamp((support.get(c.code)||50)+d));refreshCounty(c.code);}); }
function showEvent(){ const ev=events[(turn-1)%events.length]; const m=$('modal'); $('scrim').classList.add('is-open');
 m.innerHTML=`<div class="card"><div class="card-head"><p class="kicker">Turn ${turn} · Campaign event</p><h2 class="card-title">${ev.t}</h2></div><div class="card-body"><p>${ev.d}</p></div><div class="card-actions"><button class="btn btn-gold" id="ev-a">${ev.a[0]}</button><button class="btn btn-ghost" id="ev-b">${ev.b[0]}</button></div></div>`;
 const done=(fn:any)=>()=>{fn();m.innerHTML='';$('scrim').classList.remove('is-open');renderStats();renderPanel();};
 $('ev-a').onclick=done(ev.a[1]); $('ev-b').onclick=done(ev.b[1]); }
function doAction(kind:string){
 if(election)return;
 if(kind==='end'){ if(turn>=10){ electionNight(); return; }
   turn++; actionsLeft=2; funds+=22; // fundraising
   counties.forEach(c=>{ const drift=(seeded(c.code*3+turn)-.58)*2.4; support.set(c.code,clamp((support.get(c.code)||50)+drift)); refreshCounty(c.code); });
   renderStats(); renderPanel(); toast(`Turn ${turn} — KSh 22m raised. Rival is campaigning too.`); showEvent(); return; }
 if(actionsLeft<=0){ toast('No actions left — end the turn.'); return; }
 const cost=kind==='rally'?18:kind==='coalition'?25:14;
 if(funds<cost){ toast('Not enough funds.'); return; }
 if(kind==='rally'&&!selected){ toast('Tap a county first, then rally there.'); return; }
 funds-=cost; actionsLeft--;
 if(kind==='rally'&&selected){ const gain=4+seeded(selected.code+turn*7)*3;
   support.set(selected.code,clamp((support.get(selected.code)||50)+gain)); refreshCounty(selected.code);
   counties.filter(c=>c.region===selected!.region&&c.code!==selected!.code).forEach(c=>{support.set(c.code,clamp((support.get(c.code)||50)+1));refreshCounty(c.code);});
   toast(`Rally in ${selected.name}: +${gain.toFixed(1)}% there, neighbours warming.`); }
 if(kind==='coalition'){ shiftRegion(2.6); toast(selected?`Coalition deal lifts ${selected.region}.`:'Coalition deal lifts support nationwide.'); }
 if(kind==='media'){ shiftAll(1.5); toast('National media blitz: support up across Kenya.'); }
 renderStats(); renderPanel();
}
document.querySelectorAll('#dock button').forEach(b=>b.addEventListener('click',()=>doAction((b as HTMLElement).dataset.act!)));
$('start').onclick=()=>{ started=true; $('title').classList.add('is-hidden'); $('hud').hidden=false; $('dock').hidden=false;
 renderStats(); toast('Tap any county to meet its leaders. Two actions per turn.'); showEvent(); };

async function electionNight(){
 election=true; $('dock').hidden=true; selected=null; renderPanel(); $('ticker').hidden=false;
 sun.intensity=1.1; scene.background=new THREE.Color(0x060d1a); (scene.fog as THREE.Fog).color.set(0x060d1a);
 const order=[...counties].sort((a,b)=>seeded(a.code*13)-seeded(b.code*13));
 let declared=0, votes=0,totalW=0;
 for(const c of order){
   await new Promise(r=>setTimeout(r,260));
   declared++; const s=support.get(c.code)||50; votes+=s*c.weight; totalW+=c.weight;
   countyMeshes.get(c.code)?.forEach(m=>{ (m.material as THREE.MeshStandardMaterial).color.set(s>=50?0x1f7a4d:s>=25?0xc9a227:0xb3352b); m.position.y=.7; if(m.userData.edges)m.userData.edges.position.y=.7; });
   $('ticker-text').textContent=`${c.name} declares — You ${s.toFixed(0)}% · National ${(votes/totalW).toFixed(1)}% · ${declared}/47 counties in · 25% rule: ${counties25()}/24`;
 }
 const nat=national(), rule=counties25()>=24, win=nat>50&&rule;
 if(win) confetti.visible=true;
 const m=$('modal'); $('scrim').classList.add('is-open');
 m.innerHTML=`<div class="card"><div class="card-head"><p class="kicker">Election night · 10 August 2027</p>
 <h2>${win?'PRESIDENT-ELECT':nat>50?'RUNOFF — 24-COUNTY RULE MISSED':'ROUND TWO'}</h2>
 <p>You finished on <strong>${nat.toFixed(1)}%</strong> nationally, clearing 25% in <strong>${counties25()} of 47</strong> counties (24 needed).</p>
 <p>${win?'50% + 1 and the county threshold — State House is yours.':nat>50?'You won the popular vote but not the constitutional county spread. The runoff will be fought county by county.':'No outright winner. The top two go to a runoff within 30 days.'}</p>
 <div class="card-actions"><button class="btn btn-gold" onclick="location.reload()">Play again</button></div></div>`;
}

addEventListener('keydown',e=>{ if(!started||election)return;
 if(e.key==='Escape'&&selected){selected=null;renderPanel();flyHome();}
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){ const i=selected?counties.findIndex(c=>c.code===selected!.code):-1;
  const n=counties[(i+(e.key==='ArrowRight'?1:-1)+47)%47]; selectCounty(n); }});
function resize(){ const w=innerWidth,h=innerHeight; renderer.setSize(w,h); camera.aspect=w/h; camera.updateProjectionMatrix(); }
addEventListener('resize',resize); resize();
const clock=new THREE.Clock();
function loop(){ requestAnimationFrame(loop); const t=clock.getElapsedTime();
 if(!started&&!dragging) theta+=0.0007;
 if(camGoal){ theta+=(camGoal.theta-theta)*.06; phi+=(camGoal.phi-phi)*.06; dist+=(camGoal.dist-dist)*.06; target.lerp(camGoal.target,.06); }
 beacon.scale.setScalar(1+Math.sin(t*2.4)*.18); glow.intensity=80+Math.sin(t*2.4)*22;
 if(confetti.visible){ confetti.rotation.y=t*.12; confetti.position.y=-((t*2.2)%10); }
 applyCam(); renderer.render(scene,camera); }
loop();
