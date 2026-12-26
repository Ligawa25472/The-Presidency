import * as THREE from 'three';
import './ui/grace-design.css';
import './style.css';
import countiesData from './data/counties.json';
import { seeded, clamp, createGame, national as nationalOf, counties25 as counties25Of,
  eventForTurn, applyEvent, applyAction, endTurn, BALANCE, saturation } from './game/logic.mjs';
import geoRaw from './data/kenya-counties.geojson?raw';
const geoData=JSON.parse(geoRaw);

type County = {
  code:number; name:string; region:string; centroid:{lon:number;lat:number}; weight:number; issues:string[];
  governor:{name:string;party:string;deputy:string}; senator:{name:string;party:string};
  womanRep:{name:string;party:string}; mpCount:number; mcaCount:{elected:number;nominated:number;total:number};
};
const counties = (countiesData as any).counties as County[];
const byCode = new Map(counties.map(c=>[c.code,c]));

// ---------- game state (pure logic in src/game/logic.mjs, shared with
// scripts/simulate-balance.mjs so simulated balance = shipped balance) ----------
const game = createGame(counties);
const support = game.support;
let started=false, election=false, selected:County|null=null;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
let candidateName='Your campaign', partyColour='#c9a227';
let prevStats:{funds:number,nat:number,c25:number}|null=null;
const ICONS:Record<string,string>={
 rally:'<svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 21V4m0 1h13l-2.5 3.5L17 12H4"/></svg>',
 coalition:'<svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="8" cy="8" r="3"/><circle cx="17" cy="10" r="2.5"/><path d="M3 20c0-3 2.5-5 5-5s5 2 5 5M14 15.5c2.8-.3 5 1.6 5 4.5"/></svg>',
 media:'<svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 11v3l4 1 11 5V5L7 10H3zM7 15v5h3v-4"/></svg>',
 end:'<svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>',
 close:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
 pin:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.6"/></svg>'};
const esc=(v:string)=>v.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]!));
const national=()=>nationalOf(counties,support);
const counties25=()=>counties25Of(counties,support);
const refreshAll=()=>counties.forEach(c=>refreshCounty(c.code));

// ---------- three scene ----------
const canvas=document.getElementById('scene') as HTMLCanvasElement;
let renderer:THREE.WebGLRenderer;
try{ renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'}); }
catch{ document.getElementById('loading')?.remove();
 document.getElementById('app')!.innerHTML='<section class="title-screen"><p class="kicker">The Presidency</p><h1 class="title-name">WebGL unavailable</h1><p class="title-sub">This 3D campaign needs WebGL. Please try a current browser with hardware acceleration enabled.</p></section>';
 throw new Error('WebGL unavailable'); }
const coarse=matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(Math.min(devicePixelRatio,coarse?1.5:2));
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
const scene=new THREE.Scene();
// One dusk palette across sky, fog and ocean: deep blue-teal with a
// restrained warm horizon (fog colour = horizon-mid, so counties fade
// into the sky instead of against it).
scene.background=new THREE.Color(0x1b2f47);
scene.fog=new THREE.Fog(0x2a3d55,90,190);
const camera=new THREE.PerspectiveCamera(42,1,0.1,400);

// sky dome gradient
const skyUniforms={uNight:{value:0}};
const sky=new THREE.Mesh(new THREE.SphereGeometry(220,32,16),new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,uniforms:skyUniforms,
 vertexShader:'varying vec3 vP; void main(){vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`uniform float uNight; varying vec3 vP;
  void main(){float h=normalize(vP).y*.5+.5;
   vec3 c=mix(vec3(.72,.42,.26),vec3(.07,.14,.24),smoothstep(.44,.80,h));
   c=mix(vec3(.10,.19,.28),c,smoothstep(.16,.46,h));
   c=mix(c,vec3(.02,.05,.10),uNight);
   float dith=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)/255.;
   gl_FragColor=vec4(c+dith,1.);}`}));
scene.add(sky);

const sun=new THREE.DirectionalLight(0xffd9a0,3.2); sun.position.set(-45,38,28); sun.castShadow=true;
sun.shadow.mapSize.set(coarse?1024:2048,coarse?1024:2048); sun.shadow.bias=-0.0002; sun.shadow.normalBias=0.12; sun.shadow.camera.left=-55;sun.shadow.camera.right=55;sun.shadow.camera.top=55;sun.shadow.camera.bottom=-55;
scene.add(sun);
scene.add(new THREE.HemisphereLight(0xbcd7ff,0x3a2a18,0.95));
const rim=new THREE.DirectionalLight(0x7fb4ff,0.9); rim.position.set(50,20,-40); scene.add(rim);

// ocean / ground
const ocean=new THREE.Mesh(new THREE.CircleGeometry(150,64),new THREE.MeshStandardMaterial({color:0x14344a,roughness:.32,metalness:.25}));
ocean.rotation.x=-Math.PI/2; ocean.position.y=-1.25; ocean.receiveShadow=true; scene.add(ocean);

// projection lon/lat -> world
const LON0=37.9,LAT0=0.35,SCALE=7.2;
const proj=(lon:number,lat:number)=>new THREE.Vector2((lon-LON0)*SCALE,(lat-LAT0)*SCALE*1.08);
const colorFor=(s:number)=>{ // deep red (below 25) -> stone (50) -> green
  const red=new THREE.Color(0x8f2f24), stone=new THREE.Color(0x9a8f7a), green=new THREE.Color(0x1f7a4d);
  return s<50? red.clone().lerp(stone,clamp((s-15)/35,0,1)) : stone.clone().lerp(green,clamp((s-50)/30,0,1));
};

// Muted neighbouring landmass so Kenya sits in East Africa, not on a plate.
{
 const ring:[number,number][]=[[29,-7.5],[36,-8.2],[38.8,-6.8],[39.25,-4.7],[39.65,-4.05],[40.15,-3.2],[40.9,-2.3],[41.6,-1.65],[44,-0.5],[48,1.5],[48,6],[42,7.5],[36,7.8],[30,6.5],[29,3],[29.5,-2],[29,-7.5]];
 const sh=new THREE.Shape(); ring.forEach(([lon,lat],i)=>{const q=proj(lon,lat); i?sh.lineTo(q.x,q.y):sh.moveTo(q.x,q.y);});
 const land=new THREE.Mesh(new THREE.ExtrudeGeometry(sh,{depth:.35,bevelEnabled:true,bevelThickness:.12,bevelSize:.18,bevelSegments:1}),
  new THREE.MeshStandardMaterial({color:0x2c3a33,roughness:1}));
 land.rotation.x=-Math.PI/2; land.position.y=-.85; land.receiveShadow=true; scene.add(land);
}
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
    const geo=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:.07,bevelSize:.06,bevelSegments:coarse?1:2,curveSegments:coarse?3:4});
    // Faith: two-material extrusion — matte lighter top (group 0), darker
    // side walls (group 1); subtle seeded per-county value variation.
    const vary=0.94+seeded(code*17)*0.12;
    const topCol=colorFor(s).multiplyScalar(vary);
    const top=new THREE.MeshStandardMaterial({color:topCol,roughness:.58,metalness:.05});
    const side=new THREE.MeshStandardMaterial({color:topCol.clone().multiplyScalar(.52),roughness:.82,metalness:.02});
    const mesh=new THREE.Mesh(geo,[top,side]);
    mesh.userData.targetY=0; mesh.userData.targetColor=topCol.clone(); mesh.userData.vary=vary;
    mesh.rotation.x=-Math.PI/2; mesh.position.y=0; mesh.castShadow=true; mesh.receiveShadow=true;
    mesh.userData.code=code; scene.add(mesh); meshes.push(mesh); pickables.push(mesh);
    // gold-ish edge lines
    const edges=new THREE.LineSegments(new THREE.EdgesGeometry(geo,18),new THREE.LineBasicMaterial({color:0xf5e7c1,transparent:true,opacity:.20}));
    edges.rotation.copy(mesh.rotation); edges.position.copy(mesh.position); scene.add(edges); mesh.userData.edges=edges;
  }
  countyMeshes.set(code,meshes);
}
let hovered:number|null=null;
function refreshCounty(code:number){
  const s=support.get(code)||50; const col=colorFor(s);
  countyMeshes.get(code)?.forEach(m=>{
    m.userData.targetColor=col.clone().multiplyScalar(m.userData.vary||1);
    if(reducedMotion){ const mats=m.material as THREE.MeshStandardMaterial[];
      mats[0].color.copy(m.userData.targetColor); mats[1].color.copy(m.userData.targetColor).multiplyScalar(.52); }
    const target=(selected?.code===code?0.55:hovered===code?0.22:0)+ (s-50)/220;
    m.userData.targetY=target;
    if(reducedMotion) m.position.y=target;
    if(m.userData.edges){ m.userData.edges.position.y=m.position.y;
      const em=m.userData.edges.material as THREE.LineBasicMaterial;
      const isSel=selected?.code===code;
      em.color.set(isSel?0xe3bc3a:hovered===code?0xffffff:0xf5e7c1); em.opacity=isSel?0.95:hovered===code?0.65:0.20;
      const top=(m.material as THREE.MeshStandardMaterial[])[0];
      top.emissive.set(0xc9a227); top.emissiveIntensity=isSel?0.18:hovered===code?0.10:0; }
  });
}
counties.forEach(c=>refreshCounty(c.code));

// Mt Kenya (sculpted massif, not a cone) + Lake Victoria (real shoreline
// polygon, not a circle) + Nairobi pin/ring/glow (not a floating sphere)
const mt=new THREE.Group();
{
 // Sculpted twin-peak massif (Batian/Nelion), per-face height colours:
 // forest -> rock -> scree -> jittered snowline. Deterministic, no random.
 const N=44,ext=2.7,pos:number[]=[],col:number[]=[];
 const hAt=(x:number,z:number)=>{ const r2=x*x+z*z;
  let y=2.9*Math.exp(-((x+.28)**2+(z+.12)**2)/1.15)+2.5*Math.exp(-((x-.38)**2+(z-.25)**2)/0.8)
   +1.2*Math.exp(-r2/4.5)+.35*Math.abs(Math.sin(Math.atan2(z,x)*5+1.7))*Math.exp(-r2/3);
  const edge=Math.max(Math.abs(x),Math.abs(z));
  return y*Math.min(1,Math.max(0,(ext-edge)/0.5)); };
 let maxY=0; const hs:number[][]=[];
 for(let i=0;i<=N;i++){hs.push([]);for(let j=0;j<=N;j++){
  const y=hAt(-ext+2*ext*i/N,-ext+2*ext*j/N);hs[i].push(y);maxY=Math.max(maxY,y);}}
 const bands:[number,THREE.Color][]=[[.38,new THREE.Color(0x2f4a34)],[.68,new THREE.Color(0x6b6257)],
  [.82,new THREE.Color(0x8a8175)],[2,new THREE.Color(0xf5f1e8)]];
 const pt=(i:number,j:number)=>[-ext+2*ext*i/N,hs[i][j]/maxY*4.4,-ext+2*ext*j/N];
 for(let i=0;i<N;i++)for(let j=0;j<N;j++){
  const quad=[pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1)];
  for(const tri of [[0,1,2],[0,2,3]]){
   const cy=tri.reduce((sum,k)=>sum+quad[k][1],0)/3/4.4;
   const theta=Math.atan2(quad[0][2],quad[0][0]);
   const c=bands.find(([lim])=>cy<lim+.05*Math.sin(theta*7))![1];
   for(const k of tri){pos.push(...quad[k]);col.push(c.r,c.g,c.b);} } }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
 g.computeVertexNormals();
 const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92,flatShading:true}));
 mesh.castShadow=true; mt.add(mesh);
}
const mtP=proj(37.31,-0.15); mt.position.set(mtP.x,0.35,-mtP.y); scene.add(mt);
{
 // Simplified Lake Victoria shoreline (lon/lat), drawn as a flat shape.
 const shore:[number,number][]=[[31.8,-1.15],[32.7,-1.55],[33.55,-1.35],[33.94,-1.0],[34.12,-0.82],[34.02,-0.62],[34.2,-0.45],[34.46,-0.52],[34.62,-0.3],[34.75,-0.08],[34.45,-0.02],[34.15,-0.06],[34.02,0.02],[33.94,0.18],[33.45,0.36],[32.7,0.48],[31.9,0.62],[31.65,-0.25],[31.8,-1.15]];
 const sh=new THREE.Shape(); shore.forEach(([lon,lat],i)=>{const q=proj(lon,lat); i?sh.lineTo(q.x,q.y):sh.moveTo(q.x,q.y);});
 const lake=new THREE.Mesh(new THREE.ShapeGeometry(sh),
  new THREE.MeshStandardMaterial({color:0x2e7fb8,roughness:.15,metalness:0,emissive:0x0a2e4a,transparent:true,opacity:.94}));
 lake.rotation.x=-Math.PI/2; lake.position.y=0.12; scene.add(lake);
}
const nbo=proj(36.82,-1.29);
const glow=new THREE.PointLight(0xffc766,90,26,1.8); glow.position.set(nbo.x,3.2,-nbo.y); scene.add(glow);
const beacon=new THREE.Group();
{
 const gold=new THREE.MeshBasicMaterial({color:0xffd98a});
 const pin=new THREE.Mesh(new THREE.ConeGeometry(.42,1.25,20),gold);
 pin.rotation.x=Math.PI; pin.position.y=2.55; beacon.add(pin);
 const head=new THREE.Mesh(new THREE.TorusGeometry(.38,.11,10,24),gold);
 head.position.y=3.35; beacon.add(head);
 const ring=new THREE.Mesh(new THREE.TorusGeometry(.85,.05,8,36),gold);
 ring.rotation.x=Math.PI/2; ring.position.y=1.82; beacon.add(ring);
 beacon.position.set(nbo.x,0,-nbo.y);
}
scene.add(beacon);
// Instanced flat-top acacias: trunk + canopy, by region — none in the arid
// north-east, none in lake/ocean; canopy height follows county top.
{
  const arid=new Set(['Turkana','Mandera','Wajir','Garissa','Marsabit','Isiolo']);
  const eligible=counties.filter(c=>!arid.has(c.name)&&c.region!=='North Eastern');
  const N=220;
  const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.045,.07,.85,5),
    new THREE.MeshStandardMaterial({color:0x4a3520,roughness:.95}),N);
  const canopies=new THREE.InstancedMesh(new THREE.CylinderGeometry(.55,.16,.16,7),
    new THREE.MeshStandardMaterial({color:0x2e6b3e,roughness:.9,flatShading:true}),N);
  const m4=new THREE.Matrix4(),q=new THREE.Quaternion(),sc=new THREE.Vector3(),pos=new THREE.Vector3();
  let placed=0;
  for(let i=0;i<1400&&placed<N;i++){
    const c=eligible[Math.floor(seeded(i+9)*eligible.length)];
    const lon=c.centroid.lon+(seeded(i)-.5)*.55, lat=c.centroid.lat+(seeded(i+3)-.5)*.55;
    if(lon<34.2&&lat<0.4&&lat>-1.2) continue; // keep out of Lake Victoria
    const p=proj(lon,lat); const topY=0.62+(support.get(c.code)||50)/55;
    const s=.75+seeded(i+6)*.7;
    pos.set(p.x,topY+.4*s,-p.y); sc.set(s,s,s); m4.compose(pos,q,sc); trunks.setMatrixAt(placed,m4);
    pos.y=topY+.92*s; sc.set(s*1.25,s,s*1.25); m4.compose(pos,q,sc); canopies.setMatrixAt(placed,m4);
    placed++;
  }
  trunks.count=canopies.count=placed; canopies.castShadow=true; trunks.frustumCulled=canopies.frustumCulled=false;
  scene.add(trunks,canopies);
}
// confetti points (hidden until win)
const confetti=(()=>{ const n=900,pos=new Float32Array(n*3),col=new Float32Array(n*3); const cols=[new THREE.Color(0xc9a227),new THREE.Color(0x1f7a4d),new THREE.Color(0xf5f1e8),new THREE.Color(0xb3352b)];
 for(let i=0;i<n;i++){pos[i*3]=(Math.random()-.5)*70;pos[i*3+1]=Math.random()*26+8;pos[i*3+2]=(Math.random()-.5)*60;const c=cols[i%4];col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b;}
 const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('color',new THREE.BufferAttribute(col,3));
 const p=new THREE.Points(g,new THREE.PointsMaterial({size:.34,vertexColors:true})); p.visible=false; scene.add(p); return p; })();

// camera control (drag orbit, wheel/pinch zoom, gentle auto-rotate on title)
let theta=-0.25,phi=0.92,dist=(innerWidth<innerHeight?112:74),target=new THREE.Vector3(0,0,2),camGoal:{theta:number,phi:number,dist:number,target:THREE.Vector3}|null=null;
function applyCam(){ camera.position.set(target.x+dist*Math.sin(phi)*Math.sin(theta),dist*Math.cos(phi),target.z+dist*Math.sin(phi)*Math.cos(theta)); camera.lookAt(target); }
let dragging=false,px=0,py=0,moved=0;
const pointers=new Map<number,{x:number,y:number}>(); let pinchDist=0;
canvas.addEventListener('pointerdown',e=>{pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 dragging=true;px=e.clientX;py=e.clientY;moved=0;canvas.setPointerCapture(e.pointerId);
 if(pointers.size===2){const [a,b]=[...pointers.values()];pinchDist=Math.hypot(a.x-b.x,a.y-b.y);}});
canvas.addEventListener('pointermove',e=>{
 if(pointers.has(e.pointerId)) pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointers.size===2){ const [a,b]=[...pointers.values()]; const d=Math.hypot(a.x-b.x,a.y-b.y);
   if(pinchDist) dist=clamp(dist*pinchDist/Math.max(d,1),34,130); pinchDist=d; moved=99; camGoal=null; return; }
 if(!dragging){ hover(e); return; }
 const dx=e.clientX-px,dy=e.clientY-py; px=e.clientX;py=e.clientY; moved+=Math.abs(dx)+Math.abs(dy);
 theta=clamp(theta-dx*0.005,-0.95,0.55); phi=clamp(phi-dy*0.004,0.5,1.18); camGoal=null; });
function endPointer(e:PointerEvent){ const wasPinch=pointers.size>1; pointers.delete(e.pointerId);
 if(pointers.size<2)pinchDist=0;
 if(pointers.size===0){dragging=false; if(!wasPinch&&moved<7) pick(e);} }
canvas.addEventListener('pointerup',endPointer);
canvas.addEventListener('pointercancel',endPointer);
canvas.addEventListener('wheel',e=>{e.preventDefault(); dist=clamp(dist*Math.exp(e.deltaY*0.001),34,130); camGoal=null;},{passive:false});
canvas.addEventListener('dblclick',e=>{e.preventDefault(); dist=clamp(dist*.72,34,130);});
const ray=new THREE.Raycaster();
function countyAt(e:PointerEvent):County|null{ const r=canvas.getBoundingClientRect();
 const v=new THREE.Vector2(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1); ray.setFromCamera(v,camera);
 const hit=ray.intersectObjects(pickables,false)[0];
 if(hit) return byCode.get(hit.object.userData.code)!;
 // Tap-near snapping for tiny counties: nearest centroid within 44px.
 let best:County|null=null,bestD=coarse?44:28; const pv=new THREE.Vector3();
 const small=new Set(['Nairobi','Mombasa','Vihiga','Nyamira','Kisii']);
 for(const c of counties.filter(x=>small.has(x.name))){ const q=proj(c.centroid.lon,c.centroid.lat);
  pv.set(q.x,1.6,-q.y).project(camera);
  const sx=(pv.x*.5+.5)*r.width, sy=(-pv.y*.5+.5)*r.height;
  const d=Math.hypot(sx-(e.clientX-r.left),sy-(e.clientY-r.top));
  if(d<bestD){bestD=d;best=c;} }
 return best; }
let hoverTick=0;
function hover(e:PointerEvent){ if(!started||election||e.pointerType!=='mouse')return;
 const now=performance.now(); if(now-hoverTick<50)return; hoverTick=now;
 const c=countyAt(e); const code=c?.code??null;
 if(code!==hovered){ const old=hovered; hovered=code;
  if(old)refreshCounty(old); if(code)refreshCounty(code);
  canvas.style.cursor=code?'pointer':'grab'; } }
function pick(e:PointerEvent){ if(!started||election)return; const c=countyAt(e); if(c)selectCounty(c); }
function flyTo(c:County){ const p=proj(c.centroid.lon,c.centroid.lat);
 // Offset so the county sits clear of the panel (desktop) / sheet (mobile).
 const mobile=innerWidth<=768;
 camGoal={theta:theta,phi:0.78,dist:mobile?58:46,
  target:new THREE.Vector3(p.x+(mobile?0:7),0,-p.y+(mobile?9:0))};
 if(reducedMotion){theta=camGoal.theta;phi=camGoal.phi;dist=camGoal.dist;target.copy(camGoal.target);camGoal=null;} }
function flyHome(){ camGoal={theta:-0.25,phi:0.92,dist:(innerWidth<innerHeight?112:74),target:new THREE.Vector3(0,0,2)};
 if(reducedMotion){theta=camGoal.theta;phi=camGoal.phi;dist=camGoal.dist;target.copy(camGoal.target);camGoal=null;} }

// ---------- UI ----------
const app=document.getElementById('app')!;
app.innerHTML=`
<div id="labels" aria-hidden="true"></div>
<header class="hud-top" id="hud" hidden>
  <div class="hud-brand"><span class="hud-brand-name">The <em>Presidency</em></span><span class="hud-turn num" id="hud-turn">Turn 1 of 10 · to 10 Aug 2027</span></div>
  <div class="hud-stats">
    <div class="hud-stat"><span class="hud-stat-label">Funds</span><strong class="hud-stat-value" id="st-funds">KSh 120m</strong><span class="stat-delta" id="d-funds"></span></div>
    <div class="hud-stat"><span class="hud-stat-label">National</span><strong class="hud-stat-value hud-stat-value--gold" id="st-nat">—</strong><span class="stat-delta" id="d-nat"></span></div>
    <div class="hud-stat hud-stat--secondary"><span class="hud-stat-label">25% rule</span><strong class="hud-stat-value" id="st-24">— / 24</strong><span class="stat-delta" id="d-24"></span></div>
    <div class="hud-stat hud-stat--secondary"><span class="hud-stat-label">Actions left</span><strong class="hud-stat-value" id="st-act">2</strong></div>
    <button class="tool-btn" id="find-county" aria-label="Find a county" title="Find a county ( / )">${ICONS.pin}</button>
    <button class="tool-btn" id="home" aria-label="Reset map view" title="Reset map view"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 11l8-7 8 7M6 10v10h12V10"/></svg></button>
    <button class="tool-btn" id="sound" aria-pressed="true" aria-label="Toggle sound" title="Toggle sound"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4zM16 9c1.2 1.8 1.2 4.2 0 6M18.5 6.5c2.4 3.4 2.4 7.6 0 11"/></svg></button>
  </div>
</header>
<div class="legend" id="legend" hidden>
  <span class="legend-title">Colour &amp; height = your support</span>
  <span class="legend-bar" aria-hidden="true"></span>
  <span class="legend-scale"><span>&lt;25%</span><span>25%</span><span>50%+</span></span>
</div>
<section class="title-screen" id="title">
  <p class="kicker title-kicker">Kenya · 10 August 2027</p>
  <h1 class="title-name">The <em>Presidency</em></h1><hr class="title-rule"/>
  <p class="title-sub">Fifty percent plus one. Twenty-five percent in twenty-four counties. Ten turns to get there.</p>
  <div class="candidate-setup">
    <label class="field"><span class="field-label">Candidate / campaign name</span>
    <input class="field-input" id="candidate-name" maxlength="32" placeholder="Your campaign" autocomplete="off"/></label>
    <div class="field"><span class="field-label" id="colour-label">Party colour</span>
    <div class="chip-row" role="group" aria-labelledby="colour-label" id="party-colours">
      ${[['#c9a227','Gold'],['#1f7a4d','Green'],['#2563eb','Blue'],['#b3352b','Red']].map(([hex,name],i)=>`<button type="button" class="chip${i===0?' is-selected':''}" data-colour="${hex}" aria-pressed="${i===0}"><span class="colour-dot" style="background:${hex}"></span>${name}</button>`).join('')}
    </div></div>
  </div>
  <div class="title-actions"><button class="btn btn-gold" id="start">Start Campaign</button><button class="btn btn-ghost" id="how">How to Play</button></div>
  <p class="title-meta">47 counties · real governors, senators and woman reps in panels · drag to orbit · tap a county</p>
  <p class="title-disclaimer">Fictional campaign, no endorsement implied. County support is invented for gameplay; real office-holders are shown for information only.</p>
</section>
<aside class="county-panel" id="panel" aria-hidden="true" aria-labelledby="panel-title"></aside>
<nav class="dock" id="dock" hidden aria-label="Campaign actions">
  <button class="dock-btn" data-act="rally" aria-label="Rally in selected county, cost KSh 18 million">${ICONS.rally}<span class="dock-label">Rally</span><span class="dock-cost">KSh 18m</span></button>
  <button class="dock-btn" data-act="coalition" aria-label="Coalition in selected county region, cost KSh 25 million">${ICONS.coalition}<span class="dock-label">Coalition</span><span class="dock-cost">KSh 25m</span></button>
  <button class="dock-btn" data-act="media" aria-label="National media, cost KSh 14 million">${ICONS.media}<span class="dock-label">Media</span><span class="dock-cost">KSh 14m</span></button>
  <span class="dock-sep" aria-hidden="true"></span>
  <button class="dock-btn dock-btn--primary" data-act="end">${ICONS.end}<span class="dock-label">End Turn</span><span class="dock-cost" id="end-cost">Turn 1 → 2</span></button>
</nav>
<div class="results-bar" id="results-bar" hidden>
  <div class="stat"><span class="stat-label" id="results-candidate">National</span><span class="results-total" id="results-total">—</span></div>
  <div class="threshold"><span class="stat-label">25% in 24 counties · <span id="threshold-count">0 / 24 declared</span></span>
  <div class="threshold-track"><div class="threshold-fill" id="threshold-fill"></div></div></div>
  <button class="btn btn-ghost" id="election-skip">Skip</button>
</div>
<section class="title-screen end-screen" id="end-screen" hidden></section>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<div class="scrim" id="scrim"></div><div id="modal"></div>
<footer class="ticker" id="ticker" hidden><span class="ticker-label">Results</span><div class="ticker-viewport" id="ticker-viewport" tabindex="0" aria-label="Election results ticker. Focus or hover to pause."><div class="ticker-track" id="ticker-track"><span class="ticker-item" id="ticker-text">Counties declaring…</span></div></div></footer>`;
const $=(id:string)=>document.getElementById(id)!;
let toastTimer=0;
function toast(msg:string){ const t=$('toast'); t.textContent=msg; t.classList.add('is-open');
 clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove('is-open'),3600) as unknown as number; }
function snapshot(){ return {funds:game.funds,nat:national(),c25:counties25()}; }
function deltaEl(id:string,now:number,before:number,unit:string,dec=0){
 const el=$(id),d=now-before;
 el.textContent=Math.abs(d)<0.05?'':`${d>0?'+':'−'}${Math.abs(d).toFixed(dec)}${unit}`;
 el.className='stat-delta '+(d>=0?'delta-up':'delta-down'); }
function syncDock(){
 document.querySelectorAll<HTMLButtonElement>('#dock button').forEach(b=>{
  const act=b.dataset.act!;
  if(act==='end'){ b.disabled=false;
   $('end-cost').textContent=game.turn>=10?'Election night':`Turn ${game.turn} → ${game.turn+1}`; return; }
  b.disabled=election||game.actionsLeft<=0||game.funds<(BALANCE.costs[act]||0);
  b.classList.toggle('is-active',act!=='media'&&!!selected); }); }
function renderStats(withDelta=false){
 $('hud-turn').innerHTML=`Turn ${Math.min(game.turn,10)} of 10<span class="hud-date"> · to 10 Aug 2027</span>`;
 $('st-funds').innerHTML=`<span class="hud-cur">KSh </span>${game.funds}m`;
 $('st-nat').textContent=national().toFixed(1)+'%';
 $('st-24').textContent=`${counties25()} / 24`;
 $('st-act').textContent=String(game.actionsLeft);
 if(withDelta&&prevStats){ deltaEl('d-funds',game.funds,prevStats.funds,'m');
  deltaEl('d-nat',national(),prevStats.nat,'%',1);
  deltaEl('d-24',counties25(),prevStats.c25,''); }
 prevStats=snapshot(); syncDock(); }
function selectCounty(c:County,focusPanel=false){ selected=c; counties.forEach(x=>refreshCounty(x.code)); flyTo(c); renderPanel();
 if(focusPanel) document.getElementById('panel-close')?.focus(); }
function closePanel(returnFocus=false){ selected=null; renderPanel(); counties.forEach(x=>refreshCounty(x.code)); flyHome();
 if(returnFocus) canvas.focus(); }
function expectedRally(c:County){ const uses=game.rallyUses.get(c.code)||0;
 const raw=13.5*Math.pow(0.8,uses)*saturation(support.get(c.code)||50);
 return Math.max(1,Math.round(raw)); }
function renderPanel(){ const p=$('panel');
 if(!selected){p.classList.remove('is-open','is-expanded');p.setAttribute('aria-hidden','true');p.innerHTML='';return;}
 const c=selected,s=support.get(c.code)||50, exp=expectedRally(c);
 p.classList.add('is-open'); p.setAttribute('aria-hidden','false'); p.innerHTML=`
 <button class="panel-grabber-btn" id="panel-grabber" aria-expanded="false" aria-label="Expand county panel"><span class="panel-grabber" aria-hidden="true"></span></button>
 <div class="panel-head"><div class="panel-head-row"><div>
 <p class="kicker">${c.region} · County ${String(c.code).padStart(2,'0')}</p><h2 class="panel-title" id="panel-title">${c.name}</h2>
 <p class="panel-subtitle">${c.mpCount} MPs · ${c.mcaCount.total} MCAs (${c.mcaCount.elected} elected + ${c.mcaCount.nominated} nominated)</p></div>
 <button class="panel-close" id="panel-close" aria-label="Close county panel">${ICONS.close}</button></div></div>
 <div class="panel-body">
  <section class="panel-section"><p class="kicker kicker--muted panel-section-title">Support</p>
   <div class="support-bar" role="img" aria-label="Your support in ${c.name} is ${s.toFixed(0)} percent, rival ${(100-s).toFixed(0)} percent"><div class="support-fill" style="width:${s}%"></div><span class="support-marker"></span></div>
   <div class="support-legend"><span class="is-you">${esc(candidateName)} <strong>${s.toFixed(0)}%</strong></span><span class="is-rival">Rival <strong>${(100-s).toFixed(0)}%</strong></span></div></section>
  <section class="panel-section"><p class="kicker kicker--muted panel-section-title">Leaders</p>
   <ul class="leader-list">
    <li class="leader-row"><span class="leader-role">Governor</span><span class="leader-name">${c.governor.name} · ${c.governor.party}</span></li>
    <li class="leader-row"><span class="leader-role">Senator</span><span class="leader-name">${c.senator.name} · ${c.senator.party}</span></li>
    <li class="leader-row"><span class="leader-role">Woman Rep</span><span class="leader-name">${c.womanRep.name} · ${c.womanRep.party}</span></li>
   </ul></section>
  <section class="panel-section"><p class="kicker kicker--muted panel-section-title">Top issues</p>
   <div class="chip-row">${c.issues.map(i=>`<span class="chip chip--issue">${i}</span>`).join('')}</div></section>
 </div>
 <div class="panel-foot"><button class="btn btn-gold btn-block" id="panel-rally" ${election||game.funds<18||game.actionsLeft<=0?'disabled':''}>Hold rally here <span class="btn-cost">· KSh 18m · about +${exp}% in ${c.name}</span></button>
 <p class="panel-foot-note">Cost and expected effect, before you commit.</p></div>`;
 $('panel-close').onclick=()=>closePanel(true);
 $('panel-rally').onclick=()=>doAction('rally');
 const grab=$('panel-grabber');
 grab.onclick=()=>{ const open=p.classList.toggle('is-expanded');
  grab.setAttribute('aria-expanded',String(open));
  grab.setAttribute('aria-label',open?'Collapse county panel':'Expand county panel'); };
 syncDock();
}
// Modal helper: focus in, Tab trap, Esc (when closable), focus back out.
let modalReturn:HTMLElement|null=null, modalClosable=true;
function openModal(html:string,label:string,closable=true){
 modalReturn=document.activeElement as HTMLElement; modalClosable=closable;
 $('scrim').classList.add('is-open');
 $('modal').innerHTML=`<div class="card" role="dialog" aria-modal="true" aria-label="${esc(label)}">${html}</div>`;
 const card=$('modal').querySelector<HTMLElement>('.card')!;
 (card.querySelector<HTMLElement>('button:not([disabled]),input,select')||card).focus();
 card.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&modalClosable){e.preventDefault();closeModal();}
  if(e.key!=='Tab')return;
  const f=[...card.querySelectorAll<HTMLElement>('button:not([disabled]),input,select,a[href]')];
  if(!f.length)return; const first=f[0],last=f[f.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();} });
 return card; }
function closeModal(){ $('modal').innerHTML=''; $('scrim').classList.remove('is-open');
 if(modalReturn&&modalReturn.offsetParent!==null)modalReturn.focus(); else canvas.focus();
 modalReturn=null; }
function showHow(){
 openModal(`<div class="card-head"><p class="kicker">How to play</p><h2 class="card-title">Win Kenya, county by county</h2></div>
 <div class="card-body"><p>Ten turns to <strong>10 August 2027</strong>. Win outright with <strong>over 50% nationally</strong> and <strong>at least 25% in 24 of 47 counties</strong> — otherwise it goes to a runoff.</p>
 <p><strong>Two actions per turn.</strong> Rally (KSh 18m) lifts one county hard. Coalition (KSh 25m) lifts its whole region. Media (KSh 14m) lifts Kenya a little, with fading returns. Tap a county first for Rally and Coalition.</p>
 <p>The rival campaigns back, especially in your weakest counties. Spread beyond your strongholds — the map's colour <em>and</em> height show your support. Arrow keys cycle counties; <strong>/</strong> finds a county by name.</p></div>
 <div class="card-actions"><button class="btn btn-gold" id="how-close">Back</button></div>`,'How to play');
 $('how-close').onclick=closeModal; }
function showSearch(){
 const card=openModal(`<div class="card-head"><p class="kicker">Find a county</p><h2 class="card-title">All 47 counties</h2></div>
 <div class="card-body"><label class="field"><span class="field-label">County name</span>
 <input class="field-input" id="county-search" list="county-list" placeholder="Start typing — e.g. Nakuru" autocomplete="off"/></label>
 <datalist id="county-list">${counties.map(c=>`<option value="${c.name}"></option>`).join('')}</datalist>
 <label class="field" style="margin-top:16px"><span class="field-label">Or choose</span>
 <select class="field-input" id="county-select">${counties.map(c=>`<option value="${c.code}">${c.name} · ${c.region}</option>`).join('')}</select></label></div>
 <div class="card-actions"><button class="btn btn-gold" id="search-go">Go to county</button><button class="btn btn-ghost" id="search-close">Cancel</button></div>`,'Find a county');
 const go=()=>{ const typed=($('county-search') as HTMLInputElement).value.trim().toLowerCase();
  const c=counties.find(x=>x.name.toLowerCase()===typed)||byCode.get(Number(($('county-select') as HTMLSelectElement).value));
  closeModal(); if(c)selectCounty(c,true); };
 $('search-go').onclick=go; $('search-close').onclick=closeModal;
 ($('county-search') as HTMLInputElement).addEventListener('keydown',e=>{if(e.key==='Enter')go();});
 void card; }
function effectText(opt:{cost:number,national?:number,region?:number,funds?:number}){
 const bits:string[]=[];
 if(opt.national)bits.push(`${opt.national>0?'+':'−'}${Math.abs(opt.national).toFixed(2)}% national`);
 if(opt.region)bits.push(`+${opt.region.toFixed(1)}% weakest region`);
 if(opt.funds)bits.push(`+KSh ${opt.funds}m`);
 if(opt.cost)bits.push(`KSh ${opt.cost}m`);
 return bits.join(' · ')||'No cost'; }
function showEvent(){ const ev=eventForTurn(game.turn);
 openModal(`<div class="card-head"><p class="kicker">Turn ${game.turn} · Campaign event</p><h2 class="card-title">${ev.title}</h2></div>
 <div class="card-body"><p>${ev.body}</p></div>
 <div class="card-actions">
  <button class="card-choice" id="ev-a" ${game.funds>=ev.a.cost?'':'disabled'}><span>${ev.a.label}</span><span class="card-choice-effect delta-up">${effectText(ev.a)}</span></button>
  <button class="card-choice" id="ev-b" ${game.funds>=ev.b.cost?'':'disabled'}><span>${ev.b.label}</span><span class="card-choice-effect">${effectText(ev.b)}</span></button>
 </div>`,'Campaign event: '+ev.title,false);
 const done=(choice:'a'|'b')=>()=>{ const before=snapshot(); prevStats=before;
   const r=applyEvent(game,counties,choice);
   if(!r.ok){ toast('Not enough funds for that option.'); return; }
   closeModal(); refreshAll(); renderStats(true); renderPanel(); };
 $('ev-a').onclick=done('a'); $('ev-b').onclick=done('b'); }
function doAction(kind:string){
 if(election)return;
 prevStats=snapshot();
 if(kind==='end'){
   if(game.turn>=10){ electionNight(); return; }
   endTurn(game,counties); refreshAll(); renderStats(true); renderPanel();
   toast(`Turn ${game.turn} — KSh 22m raised. The rival is pushing in your weakest counties.`);
   showEvent(); return; }
 const r=applyAction(game,counties,kind,selected);
 if(!r.ok){
   toast(r.reason==='actions'?'No actions left — end the turn.'
     :r.reason==='select-county'?'Tap a county first — this works where you campaign.'
     :'Not enough funds.');
   return; }
 refreshAll();
 if(kind==='rally'&&selected) toast(`Rally in ${selected.name}: +${(r.gain||0).toFixed(1)}% there, ${selected.region} warming.`);
 if(kind==='coalition'&&selected) toast(`Coalition deal lifts ${selected.region} (+${(r.gain||0).toFixed(1)}% before saturation).`);
 if(kind==='media') toast(game.mediaUses>3?'Media blitz — returns are fading, counties need you in person.':'National media blitz: support up across Kenya.');
 tick(kind==='media'?980:kind==='coalition'?660:520,0.07);
 renderStats(true); renderPanel();
}
document.querySelectorAll('#dock button').forEach(b=>b.addEventListener('click',()=>doAction((b as HTMLElement).dataset.act!)));
$('how').onclick=showHow;
$('find-county').onclick=showSearch;
$('home').onclick=()=>{closePanel();};
document.querySelectorAll<HTMLButtonElement>('#party-colours .chip').forEach(chip=>{
 chip.onclick=()=>{ partyColour=chip.dataset.colour!;
  document.querySelectorAll('#party-colours .chip').forEach(c=>{c.classList.toggle('is-selected',c===chip);c.setAttribute('aria-pressed',String(c===chip));}); }; });
$('start').onclick=()=>{ candidateName=($('candidate-name') as HTMLInputElement).value.trim()||'Your campaign';
 started=true; $('title').classList.add('is-hidden'); $('hud').hidden=false; $('dock').hidden=false; $('legend').hidden=false;
 document.documentElement.style.setProperty('--party',partyColour);
 ensureAudio(); fanfare(); prevStats=null; renderStats();
 toast('Tap any county to meet its leaders. Two actions per turn — spread beyond your strongholds.');
 canvas.focus(); showEvent(); };
$('sound').onclick=()=>{ muted=!muted; try{localStorage.setItem('presidency-muted',muted?'1':'0');}catch{}
 syncSoundBtn(); if(!muted){ ensureAudio(); tick(760,0.06); } };
let skipElection=false, electionAdvance:(()=>void)|null=null;
$('election-skip').onclick=()=>{ if(reducedMotion&&electionAdvance){electionAdvance();return;} skipElection=true; electionAdvance?.(); };
async function electionNight(){
 election=true; skipElection=false;
 $('dock').hidden=true; $('legend').hidden=true; selected=null; renderPanel();
 $('ticker').hidden=false; $('results-bar').hidden=false;
 $('app').classList.add('is-broadcast'); $('hud').hidden=true;
 $('results-candidate').textContent=candidateName+' · national';
 sun.intensity=1.1; nightTarget=1;
 scene.background=new THREE.Color(0x060d1a); (scene.fog as THREE.Fog).color.set(0x060d1a);
 flyHome();
 const order=[...counties].sort((a,b)=>seeded(a.code*13)-seeded(b.code*13));
 let declared=0, declared25=0, votes=0,totalW=0; const items:string[]=[];
 for(const c of order){
   if(!skipElection){
     if(reducedMotion){ $('election-skip').textContent='Next county';
       await new Promise<void>(r=>{electionAdvance=r;}); electionAdvance=null; }
     else await new Promise(r=>setTimeout(r,260));
   }
   declared++; const s=support.get(c.code)||50; votes+=s*c.weight; totalW+=c.weight;
   if(s>=25) declared25++;
   tick(s>=50?880:s>=25?620:380,0.09);
   const col=new THREE.Color(s>=50?0x1f7a4d:s>=25?0xc9a227:0xb3352b);
   countyMeshes.get(c.code)?.forEach(m=>{ m.userData.targetColor=col.clone(); m.userData.targetY=.7;
     if(reducedMotion){const mats=m.material as THREE.MeshStandardMaterial[];
       mats[0].color.copy(col);mats[1].color.copy(col).multiplyScalar(.52);m.position.y=.7;
       if(m.userData.edges)m.userData.edges.position.y=.7;} });
   $('results-total').textContent=(votes/totalW).toFixed(1)+'%';
   $('threshold-count').textContent=`${declared25} / 24 declared · ${declared}/47 in`;
   ($('threshold-fill') as HTMLElement).style.width=Math.min(100,declared25/24*100)+'%';
   items.unshift(`<span class="ticker-item"><strong>${c.name}</strong> <span class="${s>=50?'is-you':s>=25?'':'is-rival'}">${s.toFixed(0)}%</span></span>`);
   const seq=items.slice(0,14).join('<span class="ticker-sep">·</span>');
   $('ticker-track').innerHTML=seq+`<span aria-hidden="true" style="display:contents">${seq}</span>`;
 }
 const nat=national(), c25=counties25(), rule=c25>=24, win=nat>50&&rule;
 if(win&&!reducedMotion){ confetti.visible=true; } if(win)fanfare(); else tick(300,0.35);
 $('election-skip').hidden=true;
 const missedNat=nat>50?null:(50-nat).toFixed(1);
 const end=$('end-screen'); end.hidden=false;
 end.className='title-screen end-screen'+(win?' end-screen--win':'');
 end.innerHTML=`
  <p class="kicker title-kicker">Election night · 10 August 2027 · Final</p>
  <h2 class="title-name">${win?'President-elect':'Round Two'}</h2><hr class="title-rule"/>
  <p class="end-total">${nat.toFixed(1)}%</p>
  <ul class="end-tests">
   <li>${nat>50?'✓':'✗'} Over 50% nationally${missedNat?` — missed by ${missedNat} points`:''}</li>
   <li>${rule?'✓':'✗'} At least 25% in 24 counties — ${c25} of 47${rule?'':`, missed by ${24-c25} ${24-c25===1?'county':'counties'}`}</li>
  </ul>
  <p class="title-sub">${win?`${esc(candidateName)} takes State House — both constitutional tests passed.`
    :nat>50?'You won the popular vote but not the constitutional county spread. The runoff will be fought county by county.'
    :'No outright winner. The top two go to a runoff within 30 days.'}</p>
  <div class="title-actions">
   <button class="btn btn-gold" id="end-share">Share result</button>
   <button class="btn btn-ghost" id="end-results">See county results</button>
   <button class="btn btn-ghost" id="end-again">Play again</button>
  </div>`;
 $('end-again').onclick=()=>location.reload();
 $('end-share').onclick=async()=>{ const text=`The Presidency — ${candidateName}: ${nat.toFixed(1)}% nationally, 25%+ in ${c25}/47 counties. ${win?'President-elect!':'Runoff.'}`;
   try{ if(navigator.share){await navigator.share({title:'The Presidency',text});}
     else{await navigator.clipboard.writeText(text); toast('Result copied — paste it anywhere.');} }
   catch{ toast('Sharing was cancelled.'); } };
 $('end-results').onclick=()=>{ end.hidden=true; showSearch(); };
 ($('end-share') as HTMLButtonElement).focus();
 toast(win?'President-elect — both constitutional tests passed.':'Runoff — see exactly which test was missed.');
}

addEventListener('keydown',e=>{
 const typing=(e.target as HTMLElement)?.matches('input,select,textarea');
 if(e.key==='/'&&started&&!election&&!typing){e.preventDefault();showSearch();return;}
 if(!started||election||typing)return;
 if(e.key==='Escape'&&selected&&!$('modal').innerHTML){closePanel(true);}
 if(e.key==='Home'){closePanel();}
 if(e.key==='ArrowRight'||e.key==='ArrowLeft'){ const i=selected?counties.findIndex(c=>c.code===selected!.code):-1;
  const n=counties[(i+(e.key==='ArrowRight'?1:-1)+47)%47]; selectCounty(n); }
 if(e.key==='Enter'&&selected&&document.activeElement===canvas){document.getElementById('panel-close')?.focus();} });
// ---------- county labels (HTML overlay, projected from 3D) ----------
// Zoom-tiered so the map stays readable: major counties always, all 47
// when zoomed in, the selected county always. Nairobi is a major label.
const MAJOR=new Set(['Nairobi','Mombasa','Kisumu','Nakuru','Uasin Gishu','Turkana',
 'Mandera','Garissa','Kakamega','Kiambu','Meru','Kilifi','Narok','Kitui']);
const labelEls=new Map<number,HTMLDivElement>();
{
  const layer=$('labels');
  for(const c of counties){
    const el=document.createElement('div');
    el.className='county-label'+(MAJOR.has(c.name)?' is-major':'')+(c.name==='Nairobi'?' is-capital':'');
    el.textContent=c.name;
    layer.appendChild(el); labelEls.set(c.code,el);
  }
}
const labelVec=new THREE.Vector3();
function updateLabels(){
  const w=innerWidth,h=innerHeight, mobile=w<=768;
  // All-county tier kicks in earlier on desktop; on mobile it waits for a
  // closer zoom so labels never clutter a small screen.
  const showAll=dist<(mobile?58:78);
  for(const c of counties){
    const el=labelEls.get(c.code)!;
    const isSel=selected?.code===c.code;
    if(!started||(!showAll&&!MAJOR.has(c.name)&&!isSel)){ el.style.display='none'; continue; }
    const p=proj(c.centroid.lon,c.centroid.lat);
    labelVec.set(p.x,2.1,-p.y).project(camera);
    if(labelVec.z>1||labelVec.x<-1.05||labelVec.x>1.05||labelVec.y<-1.05||labelVec.y>1.05){
      el.style.display='none'; continue; }
    el.style.display='block';
    el.style.transform=`translate(-50%,-100%) translate(${((labelVec.x*.5+.5)*w).toFixed(1)}px,${((-labelVec.y*.5+.5)*h).toFixed(1)}px)`;
    el.classList.toggle('is-selected',isSel);
  }
}

// ---------- procedural sound (WebAudio, no assets) ----------
let audioCtx:AudioContext|null=null, masterGain:GainNode|null=null;
let muted=true; try{ muted=localStorage.getItem('presidency-muted')!=='0'; }catch{} // off by default (DESIGN)
function ensureAudio(){
  if(audioCtx){ if(audioCtx.state==='suspended') audioCtx.resume(); return; }
  const AC=window.AudioContext||(window as any).webkitAudioContext;
  if(!AC) return;
  audioCtx=new AC(); masterGain=audioCtx.createGain();
  masterGain.gain.value=0.5; masterGain.connect(audioCtx.destination);
}
function tick(freq:number,dur=0.08,delay=0){
  if(muted||!audioCtx||!masterGain) return;
  const t0=audioCtx.currentTime+delay;
  const osc=audioCtx.createOscillator(), g=audioCtx.createGain();
  osc.type='triangle'; osc.frequency.value=freq;
  g.gain.setValueAtTime(0.0001,t0);
  g.gain.exponentialRampToValueAtTime(0.22,t0+0.012);
  g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
  osc.connect(g); g.connect(masterGain); osc.start(t0); osc.stop(t0+dur+0.02);
}
function fanfare(){ [523,659,784].forEach((f,i)=>tick(f,0.22,i*0.13)); }
function syncSoundBtn(){ const b=document.getElementById('sound'); if(!b)return;
  b.classList.toggle('is-muted',muted); b.setAttribute('aria-pressed',String(muted));
  b.setAttribute('aria-label',muted?'Sound off — tap to turn on':'Sound on — tap to mute'); }
syncSoundBtn();

function resize(){ const w=innerWidth,h=innerHeight; renderer.setSize(w,h); camera.aspect=w/h; camera.updateProjectionMatrix(); }
addEventListener('resize',resize); resize();
canvas.tabIndex=0;
canvas.setAttribute('role','application');
canvas.setAttribute('aria-label',"3D map of Kenya's 47 counties. Arrow keys cycle counties, Enter opens the selected county, slash finds a county by name.");
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();
 toast('Graphics context lost — reload the page to continue.');});
let nightTarget=0;
const clock=new THREE.Clock();
let firstFrame=true, raf=0;
function loop(){ raf=requestAnimationFrame(loop); const t=clock.getElapsedTime();
 if(!started&&!dragging&&!reducedMotion) theta+=0.0007;
 if(camGoal){ theta+=(camGoal.theta-theta)*.06; phi+=(camGoal.phi-phi)*.06; dist+=(camGoal.dist-dist)*.06; target.lerp(camGoal.target,.06); }
 // Tween county lift + colour (support cross-fade, election declarations).
 if(!reducedMotion) for(const meshes of countyMeshes.values()) for(const m of meshes){
   const ty=m.userData.targetY??0;
   if(Math.abs(m.position.y-ty)>.001){ m.position.y+=(ty-m.position.y)*.09;
     if(m.userData.edges)m.userData.edges.position.y=m.position.y; }
   const tc=m.userData.targetColor as THREE.Color|undefined;
   if(tc){ const mats=m.material as THREE.MeshStandardMaterial[];
     mats[0].color.lerp(tc,.08); mats[1].color.copy(mats[0].color).multiplyScalar(.52); } }
 if(!reducedMotion){ beacon.scale.setScalar(1+Math.sin(t*2.4)*.06); glow.intensity=80+Math.sin(t*2.4)*22; }
 if(confetti.visible&&!reducedMotion){ confetti.rotation.y=t*.12; confetti.position.y=-((t*2.2)%10); }
 skyUniforms.uNight.value+=(nightTarget-skyUniforms.uNight.value)*(reducedMotion?1:.04);
 applyCam(); renderer.render(scene,camera); updateLabels();
 if(firstFrame){ firstFrame=false; document.getElementById('loading')?.remove(); } }
loop();
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){ cancelAnimationFrame(raf); audioCtx?.suspend(); }
 else { clock.getDelta(); audioCtx?.resume(); loop(); } });
