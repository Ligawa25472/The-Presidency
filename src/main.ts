import * as THREE from 'three';
import './ui/grace-design.css';
import './style.css';
import './ui/actions.css';
import { CampaignActors } from './three/actors';
import { playRally, playDebate, playMarket, playHandshake } from './ui/actions';
import { mountPresident, hasPresidentSave } from './ui/president';
import { missionsForWeek, UPGRADES, comboMultiplier, dayPhaseForWeek, weatherForWeek, gradeFor } from './game/v2meta';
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
let coachStep=0; let campaignScore=0; let milestoneShown=0;
let combo=0, busy=false; const upgradeLevels:Record<string,number>={bus:0,team:0,media:0}; let missionDone=new Set<string>(); // 0 tap county, 1 rally, 2 second move, 3 end week, 4 free play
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
// ===== President Simulator 3D sets: State House + Parliament =====
function landmark(kind:'statehouse'|'parliament',at:THREE.Vector3){
 const g=new THREE.Group(); const M=(c:number)=>new THREE.MeshStandardMaterial({color:c,roughness:.75,flatShading:true});
 const add=(geo:THREE.BufferGeometry,c:number,x:number,y:number,z:number)=>{
  const m=new THREE.Mesh(geo,M(c));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;g.add(m);return m;};
 add(new THREE.CylinderGeometry(3.4,3.7,.22,24),0x2e6b3e,0,.1,0); // lawn
 if(kind==='statehouse'){
  add(new THREE.BoxGeometry(4.6,1.5,2.2),0xf2e8cf,0,.95,0);
  add(new THREE.ConeGeometry(3.1,1.1,4),0x8a4a3a,0,2.25,0).rotation.y=Math.PI/4;
  for(let i=0;i<6;i++)add(new THREE.CylinderGeometry(.13,.13,1.5,8),0xffffff,-1.9+i*.76,.95,1.25);
  add(new THREE.BoxGeometry(4.8,.24,2.9),0xc9a227,0,1.78,.25);
  add(new THREE.BoxGeometry(.8,1.15,.1),0x3a2a18,0,.78,1.16);
  for(const sd of[-1,1])add(new THREE.BoxGeometry(1.5,1,1.7),0xe8dcc2,sd*3,.7,-.2);
 } else {
  add(new THREE.BoxGeometry(5,1.35,2.1),0xd9c9a3,0,.88,0);
  add(new THREE.BoxGeometry(1.15,3.4,1.15),0xcbb489,0,2.3,0);       // clock tower
  add(new THREE.ConeGeometry(1,1.25,4),0x2e6b3e,0,4.6,0).rotation.y=Math.PI/4;
  add(new THREE.CylinderGeometry(.34,.34,.08,20),0xffffff,0,3.45,.6).rotation.x=Math.PI/2;
  for(let i=0;i<7;i++)add(new THREE.BoxGeometry(.42,.72,.08),0x22384f,-2.1+i*.7,.95,1.08);
  add(new THREE.BoxGeometry(5.2,.22,2.5),0x8a4a3a,0,1.66,0);
 }
 add(new THREE.CylinderGeometry(.035,.035,2.6,6),0x8a8a90,0,3.1,1.7);
 const flagCols=[0x1a1a1e,0xffffff,0xb3352b,0x1f7a4d];
 flagCols.forEach((c,i)=>add(new THREE.BoxGeometry(.95,.17,.03),c,.5,4.18-i*.18,1.7));
 g.position.copy(at); scene.add(g); return g;
}
const stateHousePos=new THREE.Vector3(nbo.x-8,1.56,-nbo.y+6.5);
const parliamentPos=new THREE.Vector3(nbo.x+8,1.56,-nbo.y+6.5);
landmark('statehouse',stateHousePos); landmark('parliament',parliamentPos);
let governing=false, governingScene:'statehouse'|'parliament'|'county'='statehouse';
// ===== v2: living actors — candidate, rival, buses, crowd, stage =====
const actors=new CampaignActors(scene);
const worldPos=(c:County,y=1.7)=>{const q=proj(c.centroid.lon,c.centroid.lat);return new THREE.Vector3(q.x,y,-q.y);};
actors.placePlayer(worldPos(byCode.get(30)||counties[0])); // Nairobi area start
actors.placeRival(worldPos(counties.reduce((a,b)=>(support.get(a.code)||50)<(support.get(b.code)||50)?a:b)));
actors.showRally(worldPos(byCode.get(30)||counties[0]),0xc9a227,140);
// ===== driving world: road network, towns, arrival ring =====
const roadEdges:{a:County,b:County,pts:THREE.Vector2[]}[]=[];
{
 const seen=new Set<string>();
 const addEdge=(a:County,b:County)=>{ const k=[a.code,b.code].sort().join('-');
  if(seen.has(k)||a.code===b.code)return; seen.add(k);
  const pa=proj(a.centroid.lon,a.centroid.lat), pb=proj(b.centroid.lon,b.centroid.lat);
  const A=new THREE.Vector2(pa.x,-pa.y), B=new THREE.Vector2(pb.x,-pb.y);
  const mid=A.clone().add(B).multiplyScalar(.5);
  const perp=new THREE.Vector2(-(B.y-A.y),B.x-A.x).normalize()
    .multiplyScalar((seeded(a.code*31+b.code)-.5)*Math.min(3,A.distanceTo(B)*.22));
  const ctrl=mid.add(perp), pts:THREE.Vector2[]=[];
  for(let i=0;i<=14;i++){const t=i/14;
   pts.push(new THREE.Vector2(
    (1-t)*(1-t)*A.x+2*(1-t)*t*ctrl.x+t*t*B.x,
    (1-t)*(1-t)*A.y+2*(1-t)*t*ctrl.y+t*t*B.y));}
  roadEdges.push({a,b,pts}); };
 for(const c of counties){
  const near=[...counties].filter(x=>x.code!==c.code)
   .sort((x,y)=>Math.hypot(x.centroid.lon-c.centroid.lon,x.centroid.lat-c.centroid.lat)
                -Math.hypot(y.centroid.lon-c.centroid.lon,y.centroid.lat-c.centroid.lat));
  addEdge(c,near[0]); addEdge(c,near[1]);
 }
 const nairobi=byCode.get(30)!;
 for(const name of ['Mombasa','Kisumu','Nakuru','Uasin Gishu','Kakamega','Meru','Garissa','Turkana','Narok','Kilifi']){
  const c=counties.find(x=>x.name===name); if(c)addEdge(nairobi,c); }
 // asphalt ribbons + edge lines + centre dashes, one vertex-coloured mesh
 const pos:number[]=[],col:number[]=[];
 const quad=(p1:THREE.Vector2,p2:THREE.Vector2,p3:THREE.Vector2,p4:THREE.Vector2,y:number,hex:number)=>{
  const c=new THREE.Color(hex);
  for(const q of [p1,p2,p3,p1,p3,p4]){pos.push(q.x,y,q.y);col.push(c.r,c.g,c.b);} };
 for(const e of roadEdges){
  for(let i=0;i<e.pts.length-1;i++){
   const A=e.pts[i],B=e.pts[i+1];
   const d=B.clone().sub(A).normalize(), n=new THREE.Vector2(-d.y,d.x);
   const w=.34;
   quad(A.clone().addScaledVector(n,w),A.clone().addScaledVector(n,-w),
        B.clone().addScaledVector(n,-w),B.clone().addScaledVector(n,w),1.56,0x2e3138);
   for(const sd of [-1,1]){ const o=sd*(w-.045);
    quad(A.clone().addScaledVector(n,o+.035),A.clone().addScaledVector(n,o-.035),
         B.clone().addScaledVector(n,o-.035),B.clone().addScaledVector(n,o+.035),1.575,0xf5f1e8); }
   if(i%2===0) quad(A.clone().addScaledVector(n,.045),A.clone().addScaledVector(n,-.045),
        A.clone().lerp(B,.55).addScaledVector(n,-.045),A.clone().lerp(B,.55).addScaledVector(n,.045),1.58,0xffd94d);
  } }
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
 g.computeVertexNormals();
 const roadsMesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92}));
 roadsMesh.receiveShadow=true; scene.add(roadsMesh);
 // towns: little building clusters at every county centroid, one mesh
 const tp:number[]=[],tc:number[]=[];
 const boxAt=(cx:number,cy:number,cz:number,w:number,h:number,d:number,hex:number)=>{
  const c=new THREE.Color(hex),x0=cx-w/2,x1=cx+w/2,y0=cy,y1=cy+h,z0=cz-d/2,z1=cz+d/2;
  const faces:[number[],number[],number[],number[]][]=[
   [[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1]],[[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]],
   [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],[[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],
   [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]]];
  for(const f of faces)for(const q of [f[0],f[1],f[2],f[0],f[2],f[3]]){tp.push(...q);tc.push(c.r,c.g,c.b);} };
 const roofCols=[0xb3562f,0x8a4a3a,0x3f6fb5,0x7a7f87,0xc9a227];
 for(const c of counties){ const w=worldPos(c,1.56);
  const nB=4+Math.floor(seeded(c.code*7)*4);
  for(let i=0;i<nB;i++){ const a=seeded(c.code*13+i)*6.28, r=.7+seeded(c.code+i*3)*1.1;
   const bx=w.x+Math.cos(a)*r, bz=w.z+Math.sin(a)*r, h=.35+seeded(c.code+i)*.75;
   boxAt(bx,1.56,bz,.34,h,.34,0xe8dcc2);
   boxAt(bx,1.56+h,bz,.42,.1,.42,roofCols[(c.code+i)%roofCols.length]); } }
 const tg=new THREE.BufferGeometry();
 tg.setAttribute('position',new THREE.Float32BufferAttribute(tp,3));
 tg.setAttribute('color',new THREE.Float32BufferAttribute(tc,3));
 tg.computeVertexNormals();
 const towns=new THREE.Mesh(tg,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.9,flatShading:true}));
 towns.castShadow=true; scene.add(towns);
}
const arrivalRing=new THREE.Mesh(new THREE.TorusGeometry(2.6,.12,8,40),
 new THREE.MeshBasicMaterial({color:0xffd94d,transparent:true,opacity:.95,toneMapped:false}));
arrivalRing.rotation.x=Math.PI/2; arrivalRing.visible=false; scene.add(arrivalRing);
const arrivalBeam=new THREE.Mesh(new THREE.CylinderGeometry(.5,.9,9,16,1,true),
 new THREE.MeshBasicMaterial({color:0xffd94d,transparent:true,opacity:.16,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
arrivalBeam.visible=false; scene.add(arrivalBeam);

// rain particles (weather weeks)
const rain=(()=>{const n=1400,pos=new Float32Array(n*3);
 for(let i=0;i<n;i++){pos[i*3]=(Math.random()-.5)*90;pos[i*3+1]=Math.random()*30;pos[i*3+2]=(Math.random()-.5)*80;}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));
 const pts=new THREE.Points(g,new THREE.PointsMaterial({color:0xaaccee,size:.18,transparent:true,opacity:.75}));
 pts.visible=false;scene.add(pts);return pts;})();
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
let theta=-0.25,phi=0.95,dist=36,target=new THREE.Vector3(nbo.x,0,-nbo.y),camGoal:{theta:number,phi:number,dist:number,target:THREE.Vector3}|null=null // title: close on candidate+bus+crowd,camGoal:{theta:number,phi:number,dist:number,target:THREE.Vector3}|null=null;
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
 if(started&&!election){ drive.orbit=clamp(drive.orbit-dx*0.006,-2.6,2.6);
   drive.orbitPitch=clamp(drive.orbitPitch+dy*0.01,-1.5,3.2); }
 else { theta=clamp(theta-dx*0.005,-0.95,0.55); phi=clamp(phi-dy*0.004,0.5,1.18); }
 camGoal=null; });
function endPointer(e:PointerEvent){ const wasPinch=pointers.size>1; pointers.delete(e.pointerId);
 if(pointers.size<2)pinchDist=0;
 if(pointers.size===0){dragging=false; if(!wasPinch&&moved<7) pick(e);} }
canvas.addEventListener('pointerup',endPointer);
canvas.addEventListener('pointercancel',endPointer);
canvas.addEventListener('wheel',e=>{e.preventDefault(); if(started&&!election)drive.camDist=clamp(drive.camDist*Math.exp(e.deltaY*0.001),6.5,18); else dist=clamp(dist*Math.exp(e.deltaY*0.001),34,130); camGoal=null;},{passive:false});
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
function flyTo(c:County){ if(started&&!election)return; const p=proj(c.centroid.lon,c.centroid.lat);
 // Offset so the county sits clear of the panel (desktop) / sheet (mobile).
 const mobile=innerWidth<=768;
 camGoal={theta:theta,phi:0.78,dist:mobile?58:46,
  target:new THREE.Vector3(p.x+(mobile?0:7),0,-p.y+(mobile?9:0))};
 if(reducedMotion){theta=camGoal.theta;phi=camGoal.phi;dist=camGoal.dist;target.copy(camGoal.target);camGoal=null;} }
function flyHome(){ if(started&&!election){drive.camMode=1;toast('Top camera — press C for chase view.');return;} camGoal={theta:-0.25,phi:0.92,dist:(innerWidth<innerHeight?112:74),target:new THREE.Vector3(0,0,2)};
 if(reducedMotion){theta=camGoal.theta;phi=camGoal.phi;dist=camGoal.dist;target.copy(camGoal.target);camGoal=null;} }

// ---------- UI ----------
const app=document.getElementById('app')!;
app.innerHTML=`
<div id="labels" aria-hidden="true"></div>
<header class="hud-top game-hud" id="hud" hidden>
  <div class="scoreboard" aria-label="Score: you versus rival">
    <div class="score-side score-you"><span class="score-who">YOU</span><strong id="score-you">40%</strong></div>
    <div class="score-mid">
      <div class="tug" role="img" aria-label="National support bar"><div class="tug-fill" id="tug-fill"></div><span class="tug-line"></span></div>
      <div class="score-goals"><span class="goal-pill" id="goal-nat">Goal: over 50%</span><span class="goal-pill" id="goal-24">24 counties at 25%+</span></div>
    </div>
    <div class="score-side score-rival"><span class="score-who">RIVAL</span><strong id="score-rival">60%</strong></div>
  </div>
  <div class="hud-row2">
    <span class="week-pill" id="hud-turn">Week 1 of 10</span>
    <span class="week-dots" id="week-dots" aria-hidden="true"></span>
    <span class="moves-pill" id="moves-pill"><strong id="st-act">2</strong> moves left</span>
    <span class="money-pill" id="st-funds">KSh 120m</span><span class="score-pill" id="score-pill">Score 0</span>
    <span class="sr-only" id="st-nat"></span><span class="sr-only" id="st-24"></span>
    <span class="stat-delta" id="d-nat"></span><span class="stat-delta" id="d-24"></span><span class="stat-delta" id="d-funds"></span>
    <span class="combo-pill" id="combo-pill" hidden>COMBO ×1</span><button class="upgrade-btn" id="upgrades">⬆ UPGRADES</button><button class="tool-btn help-btn" id="help" aria-label="How to play">?</button><button class="tool-btn" id="find-county" aria-label="Find a county" title="Find a county">${ICONS.pin}</button>
    <button class="tool-btn" id="home" aria-label="See whole Kenya" title="See whole Kenya"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 11l8-7 8 7M6 10v10h12V10"/></svg></button>
    <button class="tool-btn" id="sound" aria-pressed="true" aria-label="Toggle sound" title="Toggle sound"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4zM16 9c1.2 1.8 1.2 4.2 0 6M18.5 6.5c2.4 3.4 2.4 7.6 0 11"/></svg></button>
  </div>
</header>
<div class="coach" id="coach" hidden role="status">
  <span class="coach-step" id="coach-step">1</span>
  <p class="coach-text" id="coach-text">Tap a red county — that is where the rival is winning.</p>
  <button class="coach-btn" id="coach-btn">Show me</button>
</div>
<div class="reward" id="reward" hidden aria-live="polite"></div>
<div class="legend" id="legend" hidden>
  <span class="legend-title">Green = you are winning · Red = rival is winning</span>
  <span class="legend-bar" aria-hidden="true"></span>
  <span class="legend-scale"><span>Rival</span><span>Close</span><span>You</span></span>
</div>
<section class="title-screen game-title v2-title" id="title">
  <div class="v2-logo"><span class="v2-logo-small">KENYA 2027</span>
  <h1 class="v2-game-name">THE<br/>PRESIDENCY</h1>
  <p class="v2-tag">Drive. Rally. Debate. Win Kenya!</p></div>
  <div class="v2-versus"><span class="v2-you">YOU 40%</span><span class="v2-vs">VS</span><span class="v2-rival">RIVAL 60%</span></div>
  <p class="v2-mission-line">10 weeks · 47 counties · Get over 50% + 25% in 24 counties</p>
  <div class="title-actions"><button class="btn btn-gold btn-play v2-play" id="start">▶ PLAY</button>
  <button class="btn v2-how" id="how">HOW TO PLAY</button>
  <button class="btn v2-how" id="president-btn">🏛️ PRESIDENT SIMULATOR</button></div>
  <p class="v2-controls-hint">🏎 W A S D to drive · Space handbrake · Shift boost · C camera · Drive into a county to rally</p>
  <input id="candidate-name" type="hidden" value="You"/>
  <div id="party-colours" hidden></div>
  <p class="title-disclaimer">Game support & governing numbers are invented — no real candidate is endorsed. Real leaders appear for info only.</p>
</section>
<div class="mission-banner" id="mission" hidden></div>
<div class="joystick" id="joystick" hidden aria-label="Steer your campaign bus"><div class="joy-knob" id="joy-knob"></div></div>
<div class="drive-hud" id="drive-hud" hidden>
  <canvas id="minimap" width="150" height="150" aria-label="Minimap"></canvas>
  <div class="nav-arrow-wrap"><div class="nav-arrow" id="nav-arrow">➤</div><span id="nav-dist">—</span></div>
  <div class="speedo"><strong id="speed-kmh">0</strong><span>km/h</span><em id="gear">N</em>
    <div class="boost-bar"><i id="boost-fill"></i></div></div>
  <div class="pedals">
    <button class="pedal pedal-brake" id="pedal-brake" aria-label="Brake / reverse">BRAKE</button>
    <button class="pedal pedal-gas" id="pedal-gas" aria-label="Accelerate">GAS</button>
  </div>
  <p class="drive-keys">W drive · S brake · A/D steer · Space handbrake · Shift boost · C camera</p>
</div>
<div class="action-stage" id="action-stage"></div>
<section class="president-ui" id="president-ui" hidden aria-label="President Simulator"></section>
<aside class="county-panel" id="panel" aria-hidden="true" aria-labelledby="panel-title"></aside>
<nav class="dock game-dock" id="dock" hidden aria-label="Your moves">
  <button class="dock-btn move-card" data-act="rally">${ICONS.rally}<span class="dock-label" id="rally-label">Hold a rally</span><span class="dock-effect" id="rally-effect">Win one county</span><span class="dock-cost">KSh 18m</span></button>
  <button class="dock-btn move-card" data-act="coalition">${ICONS.coalition}<span class="dock-label" id="coalition-label">Team up</span><span class="dock-effect" id="coalition-effect">Win a whole region</span><span class="dock-cost">KSh 25m</span></button>
  <button class="dock-btn move-card" data-act="media">${ICONS.media}<span class="dock-label">TV debate</span><span class="dock-effect">Beat the rival live!</span><span class="dock-cost">KSh 14m</span></button>
  <button class="dock-btn move-card" data-act="market"><span class="dock-emoji" aria-hidden="true">🧺</span><span class="dock-label" id="market-label">Market walk</span><span class="dock-effect">Meet voters + raise cash</span><span class="dock-cost">KSh 8m</span></button>
  <button class="dock-btn dock-btn--primary move-card move-end" data-act="end">${ICONS.end}<span class="dock-label" id="end-label">Finish week</span><span class="dock-effect" id="end-effect">Rival moves too</span><span class="dock-cost" id="end-cost">Week 1 → 2</span></button>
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

function suggestedCounty():County{
  return [...counties].sort((a,b)=>
    ((50-(support.get(b.code)||50))*b.weight)-((50-(support.get(a.code)||50))*a.weight))[0];
}
let rewardTimer=0;
function reward(big:string,small=''){
  const r=$('reward'); r.innerHTML=`<strong>${big}</strong>${small?`<span>${small}</span>`:''}`;
  r.hidden=false; r.classList.remove('is-pop'); void r.offsetWidth; r.classList.add('is-pop');
  clearTimeout(rewardTimer); rewardTimer=setTimeout(()=>{r.hidden=true;},3400) as unknown as number;
}
function setCoach(step:number){
  coachStep=step; const c=$('coach');
  if(step>=4||election){ c.hidden=true; return; }
  c.hidden=false;
  const sug=suggestedCounty();
  const texts=[
    `<b>Drive your bus</b> (W A S D) to a <b>red county</b>. Follow the gold arrow to <b>${sug.name}</b>, drive into the ring!`,
    selected?(isArrived(selected)?`You are in <b>${selected.name}</b> — press the gold <b>Rally</b> button and play the crowd!`:`Drive into the gold ring in <b>${selected.name}</b> to unlock the rally. W = go!`):'Tap a red county first.',
    `Nice! You have <b>1 move left</b> this week. Rally another county, team up, or go on TV.`,
    `Moves done. Press <b>Finish week</b> — then watch what the rival does.`,
  ];
  $('coach-step').textContent=String(step+1);
  $('coach-text').innerHTML=texts[step];
  $('coach-btn').textContent=step===0?`Target: ${sug.name}`:step===3?'Finish week':'Got it';
}
function syncDock(){
 const sug=selected||suggestedCounty();
 $('rally-label').textContent=selected?`Rally in ${selected.name}`:'Hold a rally';
 $('rally-effect').textContent=selected?`About +${expectedRally(selected)}% there`:`Tap ${sug.name} first`;
 $('coalition-label').textContent=selected?`Team up in ${selected.region}`:'Team up';
 $('coalition-effect').textContent=selected?'Whole region rises':'Win a whole region';
 document.querySelectorAll<HTMLButtonElement>('#dock button').forEach(b=>{
  const act=b.dataset.act!;
  if(act==='end'){ b.disabled=false;
   b.classList.toggle('is-ready',game.actionsLeft<=0);
   $('end-label').textContent=game.turn>=10?'ELECTION DAY':'Finish week';
   $('end-effect').textContent=game.turn>=10?'Count every county':game.actionsLeft>0?`${game.actionsLeft} move${game.actionsLeft>1?'s':''} still left`:'Rival moves too';
   $('end-cost').textContent=game.turn>=10?'10 Aug 2027':`Week ${game.turn} → ${game.turn+1}`; return; }
  b.disabled=election||busy||game.actionsLeft<=0||game.funds<(act==='market'?8:(BALANCE.costs[act]||0));
  b.classList.toggle('is-active',act!=='media'&&!!selected);
  b.classList.toggle('is-suggested',coachStep===1&&act==='rally'); }); }
function renderStats(withDelta=false){
 const nat=national(), c25=counties25();
 $('hud-turn').textContent=game.turn>=10?'Election week!':`Week ${game.turn} of 10`;
 $('week-dots').innerHTML=Array.from({length:10},(_,i)=>`<i class="${i<game.turn-1?'done':i===game.turn-1?'now':''}"></i>`).join('');
 $('st-funds').textContent=`Money KSh ${game.funds}m`;
 $('st-nat').textContent=nat.toFixed(1)+'%'; $('st-24').textContent=`${c25} / 24`;
 $('st-act').textContent=String(game.actionsLeft);
 $('score-you').textContent=nat.toFixed(1)+'%';
 $('score-rival').textContent=(100-nat).toFixed(1)+'%';
 ($('tug-fill') as HTMLElement).style.width=nat+'%';
 const weeksLeft=Math.max(1,11-game.turn);
 $('goal-nat').textContent=nat>50?'✓ Over 50% — hold it!':`Need +${((50.1-nat)/weeksLeft).toFixed(1)}% a week to win`;
 $('score-pill').textContent=`Score ${campaignScore}`;
 $('goal-nat').classList.toggle('is-done',nat>50);
 $('goal-24').textContent=c25>=24?`✓ 24 counties secured (${c25})`:`Counties at 25%+: ${c25}/24`;
 $('goal-24').classList.toggle('is-done',c25>=24);
 $('moves-pill').classList.toggle('is-empty',game.actionsLeft<=0);
 if(withDelta&&prevStats){ deltaEl('d-funds',game.funds,prevStats.funds,'m');
  deltaEl('d-nat',nat,prevStats.nat,'%',1); deltaEl('d-24',c25,prevStats.c25,''); }
 prevStats=snapshot(); syncDock(); }
function selectCounty(c:County,focusPanel=false){ selected=c; if(governing)presidentUI?.refresh(); counties.forEach(x=>refreshCounty(x.code)); flyTo(c); renderPanel(); if(coachStep===0)setCoach(1); syncDock();
 if(focusPanel) document.getElementById('panel-close')?.focus(); }
function closePanel(returnFocus=false){ selected=null; renderPanel(); counties.forEach(x=>refreshCounty(x.code)); flyHome();
 if(returnFocus) canvas.focus(); }
function expectedRally(c:County){ const uses=game.rallyUses.get(c.code)||0;
 const raw=13.5*Math.pow(0.8,uses)*saturation(support.get(c.code)||50);
 return Math.max(1,Math.round(raw)); }
function renderPanel(){ const p=$('panel');
 if(!selected){p.classList.remove('is-open','is-expanded');p.setAttribute('aria-hidden','true');p.innerHTML='';return;}
 const c=selected,s=support.get(c.code)||50, exp=expectedRally(c);
 const verdict=s>=50?`You are winning ${c.name}`:s>=40?`${c.name} is close — one rally can flip it`:s>=25?`The rival leads in ${c.name}`:`The rival is strong in ${c.name} — it needs work`;
 p.classList.add('is-open'); p.setAttribute('aria-hidden','false'); p.innerHTML=`
 <button class="panel-grabber-btn" id="panel-grabber" aria-expanded="false" aria-label="Expand county panel"><span class="panel-grabber" aria-hidden="true"></span></button>
 <div class="panel-head"><div class="panel-head-row"><div>
 <p class="kicker">${c.region}</p><h2 class="panel-title" id="panel-title">${c.name}</h2>
 <p class="panel-verdict">${verdict} <span class="county-tag">${s>=50?'SAFE':s>=40?'FLIP IT':s>=25?'AT RISK':'RIVAL STRONGHOLD'}</span></p></div>
 <button class="panel-close" id="panel-close" aria-label="Close county panel">${ICONS.close}</button></div></div>
 <div class="panel-body">
   <div class="versus" role="img" aria-label="You ${s.toFixed(0)} percent, rival ${(100-s).toFixed(0)} percent in ${c.name}">
     <span class="versus-you">YOU <strong>${s.toFixed(0)}%</strong></span>
     <span class="versus-bar"><i style="width:${s}%"></i></span>
     <span class="versus-rival"><strong>${(100-s).toFixed(0)}%</strong> RIVAL</span>
   </div>
   <p class="panel-issues">People here care about: <strong>${c.issues.join(' · ')}</strong></p>
   <details class="leaders-details"><summary>Meet ${c.name}'s leaders</summary>
   <ul class="leader-list">
    <li class="leader-row"><span class="leader-role">Governor</span><span class="leader-name">${c.governor.name} · ${c.governor.party}</span></li>
    <li class="leader-row"><span class="leader-role">Senator</span><span class="leader-name">${c.senator.name} · ${c.senator.party}</span></li>
    <li class="leader-row"><span class="leader-role">Woman Rep</span><span class="leader-name">${c.womanRep.name} · ${c.womanRep.party}</span></li>
    <li class="leader-row"><span class="leader-role">Also</span><span class="leader-name">${c.mpCount} MPs · ${c.mcaCount.total} MCAs</span></li>
   </ul></details>
 </div>
 <div class="panel-foot"><button class="btn btn-gold btn-block btn-rally-big" id="panel-rally" ${election||game.funds<18||game.actionsLeft<=0?'disabled':''}>Rally in ${c.name} → about +${exp}% <span class="btn-cost">KSh 18m</span></button>
 <p class="panel-foot-note">${isArrived(c)?'🚌 You are here — rally unlocked!':`🚌 Drive here to unlock: ${Math.round(distToCounty(c)*11)} km — follow the gold arrow`} · ${game.actionsLeft>0?`${game.actionsLeft} move${game.actionsLeft>1?'s':''} left this week`:'No moves left — finish the week below'}</p></div>`;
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
 openModal(`<div class="card-head"><p class="kicker">How to play</p><h2 class="card-title">Win Kenya in 10 weeks</h2></div>
 <div class="card-body game-how">
 <p><b>1. Tap a red county.</b> Red means the rival is winning there. Green means you are.</p>
 <p><b>2. Make 2 moves each week — and PLAY them.</b> Drive your bus with the joystick, tap CHEER at rallies, answer fast in the TV debate, tap voters in the market, time the coalition handshake. Better play = more votes.</p>
 <p><b>3. Finish the week.</b> The rival fights back in your weakest counties — and sometimes news breaks and you must choose.</p>
 <p><b>Win on Election Day</b> with over 50% of Kenya <em>and</em> at least 25% in 24 counties. Miss either one and it goes to a runoff.</p></div>
 <div class="card-actions"><button class="btn btn-gold" id="how-close">Got it — let's play</button></div>`,'How to play');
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
 if(opt.national&&opt.national>=0.5)bits.push('Big boost across Kenya');
 else if(opt.national&&opt.national>0)bits.push('Small boost across Kenya');
 else if(opt.national&&opt.national<0)bits.push('Voters may punish this');
 if(opt.region)bits.push(opt.region>1?'Your weakest region warms up':'A small lift where you are weak');
 if(opt.funds)bits.push(`Save KSh ${opt.funds}m`);
 if(opt.cost)bits.push(`Costs KSh ${opt.cost}m`);
 return bits.join(' · ')||'Free'; }
function showEvent(){ const ev=eventForTurn(game.turn);
 openModal(`<div class="card-head"><p class="kicker">Breaking news · Week ${game.turn}</p><h2 class="card-title">${ev.title}</h2></div>
 <div class="card-body"><p>${ev.body}</p></div>
 <div class="card-actions">
  <button class="card-choice" id="ev-a" ${game.funds>=ev.a.cost?'':'disabled'}><span>${ev.a.label}</span><span class="card-choice-effect delta-up">${effectText(ev.a)}</span></button>
  <button class="card-choice" id="ev-b" ${game.funds>=ev.b.cost?'':'disabled'}><span>${ev.b.label}</span><span class="card-choice-effect">${effectText(ev.b)}</span></button>
 </div>`,'Campaign event: '+ev.title,false);
 const done=(choice:'a'|'b')=>()=>{ const before=snapshot(); prevStats=before;
   const r=applyEvent(game,counties,choice);
   if(!r.ok){ toast('Not enough funds for that option.'); return; }
   closeModal(); refreshAll(); renderStats(true); renderPanel();
   const dn=national()-before.nat;
   reward(dn>=0.3?'Good call!':dn<0?'Ouch — that hurt':'Noted by voters',
     `Kenya is now ${national().toFixed(0)}% for you · ${counties25()}/24 counties secured`);
   tick(dn>=0?880:320,0.12); };
 $('ev-a').onclick=done('a'); $('ev-b').onclick=done('b'); }

// ===== v2 game flow: drive there -> play the action -> votes move =====
function applyWeekMood(){
  const ph=dayPhaseForWeek(game.turn); sun.color.set(ph.sunColor); sun.intensity=ph.sunIntensity;
  nightTarget=ph.skyNight*0.7;
  const w=weatherForWeek(game.turn); rain.visible=(w==='rain');
  actors.setHeadlights(ph.skyNight>0.25||w==='rain');
  scene.fog && ((scene.fog as THREE.Fog).near=w==='cloud'?55:90);
  const m=missionsForWeek(game.turn)[0];
  const el=$('mission'); el.hidden=!started||election;
  el.innerHTML=`<b>LEVEL ${game.turn} · ${ph.name.toUpperCase()}${w==='rain'?' · 🌧 RAIN':w==='cloud'?' · ☁ CLOUDY':' · ☀ SUNNY'}</b> — Mission: ${m.title} <span>(${m.desc})</span>`;
}
function checkMissions(){
  for(const m of missionsForWeek(game.turn)){
    if(missionDone.has(m.id)) continue;
    const hit = m.id.includes('national') ? national()>=m.target
      : m.id.includes('counties')||m.id.includes('secured') ? counties25()>=m.target
      : combo>=m.target;
    if(hit){ missionDone.add(m.id); game.funds+=m.reward; campaignScore+=300;
      reward('MISSION COMPLETE!',`${m.title} · +KSh ${m.reward}m · +300 score`); fanfare(); }
  }
}
function showUpgrades(){
  const rows=UPGRADES.filter(u=>u.level===upgradeLevels[u.id]+1).map(u=>`
   <button class="card-choice" data-up="${u.id}" ${game.funds>=u.cost?'':'disabled'}>
    <span>${u.id==='bus'?'🚌':u.id==='team'?'👥':'📺'} ${u.name} Lv${u.level}</span>
    <span class="card-choice-effect">${u.desc} · KSh ${u.cost}m</span></button>`).join('');
  const card=openModal(`<div class="card-head"><p class="kicker">Campaign garage</p><h2 class="card-title">Upgrades · KSh ${game.funds}m</h2></div>
   <div class="card-body"><p>Bus Lv${upgradeLevels.bus} · Team Lv${upgradeLevels.team} · Media Lv${upgradeLevels.media}. Upgrades make your actions stronger.</p></div>
   <div class="card-actions">${rows||'<p>Everything maxed out!</p>'}
   <button class="btn btn-ghost" id="up-close">Back to campaign</button></div>`,'Upgrades');
  card.querySelectorAll<HTMLButtonElement>('[data-up]').forEach(b=>b.onclick=()=>{
    const u=UPGRADES.find(x=>x.id===b.dataset.up&&x.level===upgradeLevels[x.id]+1)!;
    if(game.funds<u.cost)return; game.funds-=u.cost; upgradeLevels[u.id]++;
    if(u.id==='bus')actors.setBusLevel(upgradeLevels.bus);
    closeModal(); renderStats(true); reward(`${u.name} Lv${u.level}!`,u.desc); fanfare(); });
  $('up-close').onclick=closeModal;
}
async function doAction(kind:string){
 if(election||busy)return;
 prevStats=snapshot();
 if(kind==='end'){
   if(game.turn>=10){ electionNight(); return; }
   if(game.actionsLeft>0&&coachStep>=4){
     openModal(`<div class="card-head"><p class="kicker">Week ${game.turn}</p><h2 class="card-title">You still have ${game.actionsLeft} move${game.actionsLeft>1?'s':''}</h2></div>
     <div class="card-body"><p>Use them, or finish and watch the rival campaign.</p></div>
     <div class="card-actions"><button class="btn btn-gold" id="use-move">Use my move</button><button class="btn btn-ghost" id="finish-anyway">Finish anyway</button></div>`,'Finish week early?');
     $('use-move').onclick=closeModal;
     $('finish-anyway').onclick=()=>{closeModal();coachStep=3;doAction('end');};
     return; }
   busy=true;
   const beforeNat=national(); const beforeSup=new Map(support);
   // Rival visibly campaigns: bus drives to your weakest county, rally scene.
   const weakest=[...counties].sort((a,b)=>(support.get(a.code)||50)-(support.get(b.code)||50))[0];
   reward('RIVAL IS CAMPAIGNING!',`Their bus is heading to ${weakest.name}…`);
   busyFocus.copy(worldPos(weakest));
   await actors.travelRival(worldPos(weakest),reducedMotion?60:1700);
   actors.showRally(worldPos(weakest),0xb3352b,110);
   tick(300,0.2); await new Promise(r=>setTimeout(r,reducedMotion?60:1100));
   actors.hideRally(); actors.setPlayerDrive(drive.pos,drive.yaw,0,0,0);
   endTurn(game,counties); combo=0;
   game.funds+=upgradeLevels.team*4;
   refreshAll(); renderStats(true); renderPanel(); applyWeekMood();
   const hits=[...counties].map(c=>({c,d:(support.get(c.code)||50)-(beforeSup.get(c.code)||50)}))
     .sort((a,b)=>a.d-b.d).slice(0,2);
   const dn=national()-beforeNat;
   reward(`Week ${game.turn} — rival fought back`,
     `${hits.map(h=>`${h.c.name} ${h.d.toFixed(0)}%`).join(' · ')} · You ${national().toFixed(0)}% (${dn>=0?'+':''}${dn.toFixed(1)})`);
   if(coachStep===3)setCoach(4);
   busy=false;
   setTimeout(showEvent,900); return; }
 if(kind!=='media'&&!selected){
   const sug=suggestedCounty(); selectCounty(sug);
   toast(`Drive to ${sug.name} — then press a big move button.`); return; }
 const logicKind=kind==='market'?'rally':kind;
 const cost=kind==='market'?8:(BALANCE.costs[logicKind]||0);
 if(game.actionsLeft<=0){toast('No moves left — press Finish week.');return;}
 if(game.funds<cost){toast('Not enough money for that move.');return;}
 const target0=selected||suggestedCounty();
 if(kind!=='media'&&!isArrived(target0)){
   if(!selected)selectCounty(target0);
   reward(`Drive to ${target0.name} first!`,
     `${Math.round(distToCounty(target0)*11)} km away — W to drive, follow the gold arrow into the ring.`);
   tick(320,0.12); return; }
 busy=true;
 const target=target0;
 const beforeNat=national(); const countyBefore=support.get(target.code)||50;
 // 1) You DROVE here yourself — park and raise the scene where the bus is
 busyFocus.copy(kind==='media'?drive.pos:worldPos(target));
 actors.showRally(kind==='media'?drive.pos.clone():worldPos(target),parseInt(partyColour.slice(1),16),kind==='rally'?180:90);
 const stage=$('action-stage');
 let result={score:0.6,label:'Done'};
 try{
   if(kind==='rally') result=await playRally(stage,target.name);
   else if(kind==='media') result=await playDebate(stage);
   else if(kind==='market') result=await playMarket(stage,target.name);
   else if(kind==='coalition') result=await playHandshake(stage,target.region);
 }catch{ result={score:0.5,label:'Done'}; }
 actors.hideRally(); actors.setPlayerDrive(drive.pos,drive.yaw,0,0,0);
 // 3) Votes move — skill matters
 if(kind==='market'){ game.funds-=8; game.actionsLeft-=1;
   const gain=(4+result.score*8)*(1+upgradeLevels.team*0.15);
   support.set(target.code,clamp((support.get(target.code)||50)+gain));
   game.funds+=Math.round(result.score*16); // market fundraising
 } else {
   const r=applyAction(game,counties,logicKind,selected);
   if(!r.ok){busy=false;toast('That move could not happen.');return;}
   const skill=(result.score-0.5)*2; // -1..1
   const bonus=skill*(kind==='rally'?5:kind==='coalition'?2.5:1.2)
     *(kind==='media'?1+upgradeLevels.media*0.35:1+upgradeLevels.bus*0.15);
   if(kind==='media') counties.forEach(c=>support.set(c.code,clamp((support.get(c.code)||50)+bonus*0.35)));
   else if(kind==='coalition') counties.filter(c=>c.region===target.region)
     .forEach(c=>support.set(c.code,clamp((support.get(c.code)||50)+bonus)));
   else support.set(target.code,clamp((support.get(target.code)||50)+bonus));
 }
 combo=result.score>=0.55?combo+1:0;
 const mult=comboMultiplier(combo);
 campaignScore+=Math.round((result.score*400+Math.max(0,(national()-beforeNat))*120)*mult);
 refreshAll();
 const now=support.get(target.code)||50; const dn=national()-beforeNat;
 const flipped=now>=50&&countyBefore<50;
 reward(flipped?`${target.name} FLIPS TO YOU!`:`${result.label}`,
   `${target.name}: You ${now.toFixed(0)}% vs Rival ${(100-now).toFixed(0)}% · Kenya ${national().toFixed(0)}% (${dn>=0?'+':''}${dn.toFixed(1)})${combo>1?` · COMBO ×${mult}`:''}`);
 if(flipped){actors.celebrate(worldPos(target),0xc9a227);
   if(!reducedMotion){confetti.visible=true;setTimeout(()=>confetti.visible=false,1800);}}
 fanfare();
 const cp=$('combo-pill'); cp.hidden=combo<2; cp.textContent=`🔥 COMBO ×${mult}`;
 renderStats(true); renderPanel(); checkMissions();
 const natNow=national(); const ms=natNow>50?3:natNow>=48?2:natNow>=45?1:0;
 if(ms>milestoneShown){milestoneShown=ms;
   setTimeout(()=>reward(ms===3?'YOU LEAD KENYA!':ms===2?'Too close to call!':'Within striking distance!',
     'Keep campaigning — defend your counties.'),3600);}
 if(game.actionsLeft<=0)setCoach(3); else if(coachStep<2)setCoach(2);
 busy=false;
}
document.querySelectorAll('#dock button').forEach(b=>b.addEventListener('click',()=>doAction((b as HTMLElement).dataset.act!)));
$('how').onclick=showHow; $('help').onclick=showHow; $('upgrades').onclick=showUpgrades;
$('find-county').onclick=showSearch;
$('home').onclick=()=>{closePanel();};
document.querySelectorAll<HTMLButtonElement>('#party-colours .chip').forEach(chip=>{
 chip.onclick=()=>{ partyColour=chip.dataset.colour!;
  document.querySelectorAll('#party-colours .chip').forEach(c=>{c.classList.toggle('is-selected',c===chip);c.setAttribute('aria-pressed',String(c===chip));}); }; });
$('coach-btn').onclick=()=>{ if(coachStep===0)selectCounty(suggestedCounty());
 else if(coachStep===3)doAction('end'); else setCoach(4); };
$('start').onclick=()=>{ candidateName=($('candidate-name') as HTMLInputElement).value.trim()||'You';
 started=true; $('title').classList.add('is-hidden'); $('hud').hidden=false; $('dock').hidden=false; $('legend').hidden=true; $('joystick').hidden=false; $('drive-hud').hidden=false; initDrive(); applyWeekMood();
 document.documentElement.style.setProperty('--party',partyColour);
 ensureAudio(); fanfare(); flyHome(); prevStats=null; renderStats(); setCoach(0);
 reward('LEVEL 1 — you are behind 40% to 60%','Drive your bus to a red county. 2 moves this week.');
 canvas.focus(); };
let presidentUI:{refresh:()=>void}|null=null;
function enterPresident(){
 governing=true; started=true; election=false; document.body.classList.add('is-governing');
 $('title').classList.add('is-hidden'); $('end-screen').hidden=true;
 $('hud').hidden=true; $('dock').hidden=true; $('coach').hidden=true;
 $('mission').hidden=true; $('legend').hidden=true;
 $('joystick').hidden=false; $('drive-hud').hidden=false;
 if(!drive.pos.length())initDrive();
 drive.pos.copy(stateHousePos).add(new THREE.Vector3(0,0.06,4.2)); drive.vel.set(0,0);
 drive.yaw=Math.PI/2; actors.setPlayerDrive(drive.pos,drive.yaw,0,0,0);
 governingScene='statehouse';
 if(!presidentUI)presidentUI=mountPresident($('president-ui'),{
   getCounty:()=>selected?{code:selected.code,name:selected.name,region:selected.region}:null,
   onScene:(place)=>{governingScene=place;
     if(place!=='county'){const at=place==='statehouse'?stateHousePos:parliamentPos;
       drive.pos.copy(at).add(new THREE.Vector3(0,0.06,4.6));drive.vel.set(0,0);
       actors.setPlayerDrive(drive.pos,drive.yaw,0,0,0);} },
   toast,fanfare});
 else { $('president-ui').hidden=false; presidentUI.refresh(); }
 ensureAudio(); startEngine();
 reward('🏛️ PRESIDENT SIMULATOR','Govern Kenya for 5 years — 20 quarters. Progress saves automatically.');
}
$('president-btn').textContent=hasPresidentSave()?'🏛️ CONTINUE AS PRESIDENT':'🏛️ PRESIDENT SIMULATOR';
$('president-btn').onclick=enterPresident;
$('sound').onclick=()=>{ muted=!muted; try{localStorage.setItem('presidency-muted',muted?'1':'0');}catch{}
 syncSoundBtn(); if(!muted){ ensureAudio(); tick(760,0.06); } };
let skipElection=false, electionAdvance:(()=>void)|null=null;
$('election-skip').onclick=()=>{ if(reducedMotion&&electionAdvance){electionAdvance();return;} skipElection=true; electionAdvance?.(); };
async function electionNight(){
 election=true; skipElection=false; $('coach').hidden=true; $('reward').hidden=true; $('drive-hud').hidden=true; $('joystick').hidden=true; stopEngine();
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
  <p class="end-total">${nat.toFixed(1)}%</p><p class="end-score">Campaign score ${campaignScore} · Grade ${gradeFor(Math.min(100,campaignScore/40),nat)}</p>
  <ul class="end-tests">
   <li>${nat>50?'✓':'✗'} Over 50% nationally${missedNat?` — missed by ${missedNat} points`:''}</li>
   <li>${rule?'✓':'✗'} At least 25% in 24 counties — ${c25} of 47${rule?'':`, missed by ${24-c25} ${24-c25===1?'county':'counties'}`}</li>
  </ul>
  <p class="title-sub">${win?`${esc(candidateName)} takes State House — both constitutional tests passed.`
    :nat>50?'You won the popular vote but not the constitutional county spread. The runoff will be fought county by county.'
    :'No outright winner. The top two go to a runoff within 30 days.'}</p>
  <div class="title-actions">
   <button class="btn btn-gold btn-play" id="end-again">${win?'Play again':'Try again — win Round Two'}</button>
   <button class="btn btn-ghost" id="end-share">Share result</button>
   <button class="btn btn-ghost" id="end-results">See county results</button>
   <button class="btn btn-gold" id="end-govern">${win?'🏛️ GOVERN KENYA — 5 YEARS':'🏛️ Try President Simulator'}</button>
  </div>`;
 $('end-again').onclick=()=>location.reload();
 $('end-share').onclick=async()=>{ const text=`The Presidency — ${candidateName}: ${nat.toFixed(1)}% nationally, 25%+ in ${c25}/47 counties. ${win?'President-elect!':'Runoff.'}`;
   try{ if(navigator.share){await navigator.share({title:'The Presidency',text});}
     else{await navigator.clipboard.writeText(text); toast('Result copied — paste it anywhere.');} }
   catch{ toast('Sharing was cancelled.'); } };
 $('end-results').onclick=()=>{ end.hidden=true; showSearch(); };
 $('end-govern').onclick=()=>enterPresident();
 ($('end-again') as HTMLButtonElement).focus();
 toast(win?'President-elect — both constitutional tests passed.':'Runoff — see exactly which test was missed.');
}

// ===== DRIVING GAME: real bus, real driving =====
const drive={pos:new THREE.Vector3(),vel:new THREE.Vector2(),yaw:0.8,steer:0,
 camMode:0,camDist:11.5,orbit:0,orbitPitch:0,keys:new Set<string>(),
 joyX:0,joyY:0,gas:false,brake:false,boost:1,accel:0,arrivedCode:-1,mapTick:0};
const busyFocus=new THREE.Vector3();
function initDrive(){
 const home=byCode.get(30)||counties[0];
 drive.pos.copy(worldPos(home,1.62));
 const sug=suggestedCounty(), w=worldPos(sug);
 drive.yaw=Math.atan2(-(w.z-drive.pos.z),w.x-drive.pos.x);
 drive.vel.set(0,0); drive.steer=0; drive.camMode=0; drive.orbit=0;
 actors.setPlayerDrive(drive.pos,drive.yaw,0,0,0);
 camera.position.copy(drive.pos).add(new THREE.Vector3(-9,5,9));
 startEngine();
}
function targetCounty(){ return selected||suggestedCounty(); }
function distToCounty(c:County){ const w=worldPos(c);
 return Math.hypot(w.x-drive.pos.x,w.z-drive.pos.z); }
function isArrived(c:County){ return started&&distToCounty(c)<3.6; }
function nearestRoadDist(){
 let best=1e9;
 for(const e of roadEdges)for(let i=0;i<e.pts.length-1;i++){
  const A=e.pts[i],B=e.pts[i+1];
  const abx=B.x-A.x,aby=B.y-A.y,len2=abx*abx+aby*aby||1;
  const t=clamp(((drive.pos.x-A.x)*abx+(drive.pos.z-A.y)*aby)/len2,0,1);
  const dx=drive.pos.x-(A.x+abx*t),dy=drive.pos.z-(A.y+aby*t);
  const d=dx*dx+dy*dy; if(d<best)best=d; }
 return Math.sqrt(best);
}
function updateDrive(dt:number,t:number){
 const tgt=targetCounty(), tw=worldPos(tgt);
 arrivalRing.visible=arrivalBeam.visible=started&&!election;
 arrivalRing.position.set(tw.x,1.66,tw.z);
 arrivalBeam.position.set(tw.x,6,tw.z);
 const pulse=1+Math.sin(t*4)*0.07; arrivalRing.scale.set(pulse,pulse,1);
 (arrivalRing.material as THREE.MeshBasicMaterial).color.set(isArrived(tgt)?0x2ea36a:0xffd94d);
 if(busy||$('modal').innerHTML||$('action-stage').childElementCount>0){
   updateEngine(0,false); return; }
 const k=drive.keys;
 const throttle=(k.has('w')||k.has('arrowup')||drive.gas||drive.joyY<-0.3)?1:0;
 const braking=(k.has('s')||k.has('arrowdown')||drive.brake||drive.joyY>0.3)?1:0;
 const hand=k.has(' ');
 const boosting=(k.has('shift'))&&throttle>0&&drive.boost>0.02;
 const steerIn=((k.has('a')||k.has('arrowleft'))?1:0)-((k.has('d')||k.has('arrowright'))?1:0)-drive.joyX;
 const fwd=new THREE.Vector2(Math.cos(drive.yaw),-Math.sin(drive.yaw));
 const right=new THREE.Vector2(Math.sin(drive.yaw),Math.cos(drive.yaw));
 let vF=drive.vel.dot(fwd), vL=drive.vel.dot(right);
 const offroad=nearestRoadDist()>0.85;
 const maxSpeed=(boosting?17.5:11.5)*(offroad?0.55:1);
 let accel=0;
 if(throttle){ accel=(boosting?13:8.5)*Math.max(0,1-Math.max(0,vF)/maxSpeed); vF+=accel*dt; }
 if(braking){ if(vF>0.4){accel=-11;vF=Math.max(0,vF-11*dt);}
   else {accel=-4.5;vF=Math.max(-4.5,vF-4.5*dt);} }
 if(hand){ const dec=8*dt; vF-=Math.sign(vF)*Math.min(Math.abs(vF),dec); accel=-Math.sign(vF)*8; }
 if(!throttle&&!braking) vF*=Math.exp(-0.55*dt);
 vF*=Math.exp(-(offroad?0.5:0.12)*dt);
 drive.boost=clamp(drive.boost+(boosting?-dt*0.32:dt*0.14),0,1);
 // steering: less lock at speed, bicycle model, handbrake = drift
 const maxSteer=0.55/(1+Math.abs(vF)*0.09);
 const steerTarget=clamp(steerIn,-1,1)*maxSteer;
 drive.steer+=(steerTarget-drive.steer)*Math.min(1,dt*9);
 if(Math.abs(vF)>0.05)
   drive.yaw+=(vF/1.9)*Math.tan(drive.steer)*(hand?1.55:1)*dt;
 vL*=Math.exp(-(hand?1.7:8.5)*dt);           // lateral grip (low = drift)
 const fwd2=new THREE.Vector2(Math.cos(drive.yaw),-Math.sin(drive.yaw));
 const right2=new THREE.Vector2(Math.sin(drive.yaw),Math.cos(drive.yaw));
 drive.vel.copy(fwd2.multiplyScalar(vF).add(right2.multiplyScalar(vL)));
 drive.pos.x=clamp(drive.pos.x+drive.vel.x*dt,-42,42);
 drive.pos.z=clamp(drive.pos.z+drive.vel.y*dt,-38,42);
 drive.pos.y=1.62+(offroad&&Math.abs(vF)>2?Math.sin(t*31)*0.02:0);
 drive.accel+=(accel-drive.accel)*Math.min(1,dt*6);
 actors.setPlayerDrive(drive.pos,drive.yaw,vF,drive.steer,drive.accel);
 updateEngine(Math.abs(vF),throttle>0);
 // arrival unlock
 const arrived=isArrived(tgt);
 if(arrived&&drive.arrivedCode!==tgt.code){
   drive.arrivedCode=tgt.code;
   reward(`You arrived in ${tgt.name}!`,'Rally unlocked — press the gold Rally button.');
   fanfare(); if(coachStep===0)setCoach(1); renderPanel();
 } else if(!arrived) drive.arrivedCode=-1;
 // HUD
 $('speed-kmh').textContent=String(Math.round(Math.abs(vF)*11));
 $('gear').textContent=vF>0.4?'D':vF<-0.4?'R':'N';
 ($('boost-fill') as HTMLElement).style.width=(drive.boost*100)+'%';
 const bearing=Math.atan2(tw.z-drive.pos.z,tw.x-drive.pos.x)-Math.atan2(fwd.y,fwd.x);
 ($('nav-arrow') as HTMLElement).style.transform=`rotate(${(bearing*180/Math.PI-90).toFixed(0)}deg)`;
 $('nav-dist').textContent=arrived?`${tgt.name} ✓`:`${tgt.name} ${Math.round(distToCounty(tgt)*11)} km`;
 if(t-drive.mapTick>0.12){drive.mapTick=t;drawMinimap(tgt);}
 // nearest county auto-select while driving through it
 if(Math.abs(vF)>1){ let best:County|null=null,bd=3.6;
  for(const c of counties){const d=distToCounty(c);if(d<bd){bd=d;best=c;}}
  if(best&&selected?.code!==best.code){selected=best;counties.forEach(x=>refreshCounty(x.code));
   renderPanel();syncDock();if(coachStep===0)setCoach(1);} }
}
function drawMinimap(tgt:County){
 const cv=$('minimap') as HTMLCanvasElement, g=cv.getContext('2d'); if(!g)return;
 const W=cv.width,H=cv.height, mx=(x:number)=>(x+42)/84*W, mz=(z:number)=>(z+38)/80*H;
 g.fillStyle='rgba(10,26,44,1)'; g.fillRect(0,0,W,H);
 g.strokeStyle='rgba(245,241,232,.28)'; g.lineWidth=1.4; g.beginPath();
 for(const e of roadEdges){e.pts.forEach((pt,i)=>i?g.lineTo(mx(pt.x),mz(pt.y)):g.moveTo(mx(pt.x),mz(pt.y))); }
 g.stroke();
 for(const c of counties){const w=worldPos(c);
  g.fillStyle=(support.get(c.code)||50)>=50?'#2ea36a':'#e5484d';
  g.beginPath();g.arc(mx(w.x),mz(w.z),2.4,0,7);g.fill();}
 const tw=worldPos(tgt);
 g.strokeStyle='#ffd94d';g.lineWidth=2.4;g.beginPath();g.arc(mx(tw.x),mz(tw.z),7,0,7);g.stroke();
 const alpha=Math.atan2(-Math.sin(drive.yaw),Math.cos(drive.yaw));
 g.save();g.translate(mx(drive.pos.x),mz(drive.pos.z));g.rotate(alpha);
 g.fillStyle='#ffffff';g.beginPath();g.moveTo(8,0);g.lineTo(-5,-5);g.lineTo(-5,5);g.closePath();g.fill();
 g.restore();
}
const camPos=new THREE.Vector3(-20,24,30);
function updateDriveCam(dt:number){
 let desired:THREE.Vector3, look:THREE.Vector3;
 if(governing&&governingScene!=='county'){
   const at=governingScene==='statehouse'?stateHousePos:parliamentPos;
   desired=at.clone().add(new THREE.Vector3(7.5,5.2,10.5)); look=at.clone().add(new THREE.Vector3(0,1.4,0)); }
 else if(busy){ desired=busyFocus.clone().add(new THREE.Vector3(9,7.5,9)); look=busyFocus.clone().add(new THREE.Vector3(0,1,0)); }
 else if(drive.camMode===1){ desired=drive.pos.clone().add(new THREE.Vector3(0,58,0.01));
   look=drive.pos.clone(); }
 else { const d=drive.camMode===2?6.2:drive.camDist;
   const back=drive.yaw+Math.PI+drive.orbit;
   desired=new THREE.Vector3(
     drive.pos.x+Math.cos(back)*d,
     drive.pos.y+(drive.camMode===2?2.4:4.6)+drive.orbitPitch,
     drive.pos.z-Math.sin(back)*d);
   const fwd=new THREE.Vector3(Math.cos(drive.yaw),0,-Math.sin(drive.yaw));
   look=drive.pos.clone().addScaledVector(fwd,4.5).add(new THREE.Vector3(0,1.3,0)); }
 camPos.lerp(desired,1-Math.exp(-dt*(busy?2.2:4.2)));
 camera.position.copy(camPos); camera.lookAt(look);
}
addEventListener('keydown',e=>{
 const typing=(e.target as HTMLElement)?.matches('input,select,textarea');
 if(e.key==='/'&&started&&!election&&!typing){e.preventDefault();showSearch();return;}
 if(!started||election||typing)return;
 const key=e.key.toLowerCase();
 if(['w','a','s','d',' ','arrowup','arrowdown','arrowleft','arrowright','shift'].includes(key)){
   e.preventDefault(); drive.keys.add(key); ensureAudio(); return; }
 if(key==='c'){ drive.camMode=(drive.camMode+1)%3; drive.orbit=0; drive.orbitPitch=0;
   toast(['Chase camera','Top camera','Close camera'][drive.camMode]+' — C to change'); return; }
 if(key==='h'){ tick(392,0.28); tick(392,0.28,0.05); return; }
 if(e.key==='Escape'&&selected&&!$('modal').innerHTML){closePanel(true);}
 if(e.key==='Home'){closePanel();}
 if(e.key===','||e.key==='.'){ const i=selected?counties.findIndex(c=>c.code===selected!.code):-1;
  const n=counties[(i+(e.key==='.'?1:-1)+47)%47]; selectCounty(n); } });
addEventListener('keyup',e=>{ drive.keys.delete(e.key.toLowerCase()); });
addEventListener('blur',()=>drive.keys.clear());

// joystick = steering + throttle; pedals = gas/brake
{
 const joy=$('joystick'), knob=$('joy-knob'); let joyId:number|null=null;
 const setKnob=(dx:number,dy:number)=>{knob.style.transform=`translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;};
 joy.addEventListener('pointerdown',e=>{joyId=e.pointerId;joy.setPointerCapture(e.pointerId);ensureAudio();});
 joy.addEventListener('pointermove',e=>{
   if(e.pointerId!==joyId)return;
   const r=joy.getBoundingClientRect();
   let dx=e.clientX-(r.left+r.width/2), dy=e.clientY-(r.top+r.height/2);
   const len=Math.hypot(dx,dy), max=r.width/2-8;
   if(len>max){dx*=max/len;dy*=max/len;}
   setKnob(dx,dy); drive.joyX=dx/max; drive.joyY=dy/max; });
 const endJoy=(e:PointerEvent)=>{if(e.pointerId===joyId){joyId=null;setKnob(0,0);drive.joyX=0;drive.joyY=0;}};
 joy.addEventListener('pointerup',endJoy); joy.addEventListener('pointercancel',endJoy);
 for(const [id,prop] of [['pedal-gas','gas'],['pedal-brake','brake']] as const){
   const el=$(id);
   const on=(e:PointerEvent)=>{e.preventDefault();(drive as any)[prop]=true;el.classList.add('is-down');ensureAudio();};
   const off=()=>{(drive as any)[prop]=false;el.classList.remove('is-down');};
   el.addEventListener('pointerdown',on); el.addEventListener('pointerup',off);
   el.addEventListener('pointercancel',off); el.addEventListener('pointerleave',off); }
}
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
  const showAll=started?(drive.camMode===1||!mobile):dist<(mobile?58:78);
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
    el.classList.toggle('is-suggested',coachStep===0&&started&&c.code===suggestedCounty().code);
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
// procedural engine: sawtooth + lowpass, pitch follows speed
let engineOsc:OscillatorNode|null=null, engineGain:GainNode|null=null, engineFilter:BiquadFilterNode|null=null;
function startEngine(){
 if(!audioCtx||!masterGain||engineOsc)return;
 engineOsc=audioCtx.createOscillator(); engineOsc.type='sawtooth'; engineOsc.frequency.value=52;
 engineFilter=audioCtx.createBiquadFilter(); engineFilter.type='lowpass'; engineFilter.frequency.value=320;
 engineGain=audioCtx.createGain(); engineGain.gain.value=0;
 engineOsc.connect(engineFilter); engineFilter.connect(engineGain); engineGain.connect(masterGain);
 engineOsc.start(); }
function updateEngine(speed:number,throttle:boolean){
 if(!engineOsc||!engineGain||!engineFilter||!audioCtx)return;
 const t=audioCtx.currentTime;
 engineOsc.frequency.setTargetAtTime(52+speed*13+(throttle?26:0),t,0.08);
 engineFilter.frequency.setTargetAtTime(300+speed*90,t,0.1);
 engineGain.gain.setTargetAtTime(muted?0:0.028+Math.min(0.05,speed*0.004)+(throttle?0.02:0),t,0.12); }
function stopEngine(){ try{engineOsc?.stop();}catch{} engineOsc=null; engineGain=null; }
function syncSoundBtn(){ const b=document.getElementById('sound'); if(!b)return;
  b.classList.toggle('is-muted',muted); b.setAttribute('aria-pressed',String(muted));
  b.setAttribute('aria-label',muted?'Sound off — tap to turn on':'Sound on — tap to mute'); }
syncSoundBtn();

function resize(){ const w=innerWidth,h=innerHeight; renderer.setSize(w,h); camera.aspect=w/h; camera.updateProjectionMatrix(); }
addEventListener('resize',resize); resize();
canvas.tabIndex=0;
canvas.setAttribute('role','application');
canvas.setAttribute('aria-label',"3D Kenya driving game. W A S D or arrow keys drive the campaign bus, Space handbrake, Shift boost, C camera, comma and full stop cycle counties, slash finds a county.");
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();
 toast('Graphics context lost — reload the page to continue.');});
let nightTarget=0;
const clock=new THREE.Clock();
let firstFrame=true, raf=0;
let lastT=0; function loop(){ raf=requestAnimationFrame(loop); const t=clock.getElapsedTime(); const dt=Math.min(Math.max(t-lastT,0),0.05); lastT=t;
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
 if(started&&!election){updateDrive(dt,t);}
 actors.update(dt,t);
 if(rain.visible&&!reducedMotion){rain.position.y=-((t*9)%12);}
 if(started&&!election)updateDriveCam(dt); else applyCam(); renderer.render(scene,camera); updateLabels();
 if(firstFrame){ firstFrame=false; document.getElementById('loading')?.remove(); } }
loop();
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){ cancelAnimationFrame(raf); audioCtx?.suspend(); }
 else { clock.getDelta(); audioCtx?.resume(); loop(); } });
