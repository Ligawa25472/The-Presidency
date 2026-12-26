/**
 * CampaignActors — the living cast of The Presidency.
 *
 * Player + rival candidates (low-poly, waving), their campaign buses,
 * an instanced rally crowd, stage / market-stall props, flags, confetti
 * and animated travel arcs. Everything static is merged into vertex-
 * coloured geometry and the crowd/confetti are instanced, so the whole
 * cast adds roughly 30 draw calls worst-case.
 *
 * Usage:
 *   const actors = new CampaignActors(scene);
 *   actors.placePlayer(new THREE.Vector3(x, surfaceY, z));
 *   actors.placeRival(new THREE.Vector3(x, surfaceY, z));
 *   await actors.travelPlayer(target);          // bus drives the arc
 *   actors.showRally(p, 0x1f7a4d, 140);         // stage + crowd appear
 *   actors.celebrate(p, 0xc9a227);              // confetti burst
 *   actors.setBusLevel(2);                      // player bus upgrades
 *   actors.hideRally();
 *   // every frame:
 *   actors.update(dt, elapsedTime);
 *
 * Positions are in the parent group's local space (group sits at the
 * origin, so local == world unless the integrator moves it). The y of a
 * position is the ground surface the actor stands/drives on.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

type Vec3Tuple = [number, number, number];

interface PartOptions {
  p?: Vec3Tuple;
  r?: Vec3Tuple;
  s?: Vec3Tuple;
  parent?: THREE.Matrix4;
}

/** Append a transformed, vertex-coloured geometry to a merge list. */
function addPart(
  list: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  color: number,
  opts: PartOptions = {},
): void {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...(opts.p ?? [0, 0, 0])),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(opts.r ?? [0, 0, 0]))),
    new THREE.Vector3(...(opts.s ?? [1, 1, 1])),
  );
  if (opts.parent) m.premultiply(opts.parent);
  geo.applyMatrix4(m);
  const c = new THREE.Color(color);
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  list.push(geo);
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt: number, rb: number, h: number, seg = 10) =>
  new THREE.CylinderGeometry(rt, rb, h, seg);
const sph = (r: number) => new THREE.SphereGeometry(r, 12, 9);
const cone = (r: number, h: number, seg = 12) => new THREE.ConeGeometry(r, h, seg);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
/** Deterministic RNG so crowd layouts are stable between rallies. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* palette                                                             */
/* ------------------------------------------------------------------ */

const GOLD = 0xc9a227;
const PLAYER_GREEN = 0x1f7a4d;
const RIVAL_RED = 0xb0232a;
const CREAM = 0xf4ead5;
const GLASS = 0x22384f;
const SKIN_TONES = [0x6b4429, 0x7d5133, 0x8a5a3b, 0x5d3a22, 0x96684a];
const CROWD_CLOTHES = [0xd97742, 0x2e7f86, 0xe3b505, 0x7a4a9e, 0x3f6fb5, 0xc94f6d, 0x4a9e57, 0xe8e0cc];

const MAX_CROWD = 240;
const MAX_CONFETTI = 300;
const ARC_POINTS = 40;

/** Candidate / bus local layout inside an actor rig. */
const CAND_SIDE = new THREE.Vector3(1.0, 0, 0.5);
const CAND_ROOF = new THREE.Vector3(-0.35, 1.78, 0);
const CAND_STAGE = new THREE.Vector3(0, 0.38, -0.12);
const BUS_PARK = new THREE.Vector3(-0.55, 0, -0.3);
const BUS_CENTER = new THREE.Vector3(0, 0, 0);
const BUS_RALLY = new THREE.Vector3(-3.1, 0, -0.75);

/* ------------------------------------------------------------------ */
/* internal rig types                                                  */
/* ------------------------------------------------------------------ */

interface FlagRig {
  mesh: THREE.Mesh;
  base: Float32Array;
  width: number;
  phase: number;
}

interface WheelRig { pivot: THREE.Group; spin: THREE.Mesh; front: boolean; }
interface BusRig {
  group: THREE.Group;
  body: THREE.Group;
  wheels: WheelRig[];
  flag: FlagRig;
  headlights: THREE.Group;
  headlightMat: THREE.MeshStandardMaterial;
  lightBar: THREE.Mesh;
  lightMat: THREE.MeshStandardMaterial;
  trim: THREE.Mesh;
  extraSpeaker: THREE.Mesh;
}

interface TravelState {
  from: THREE.Vector3;
  to: THREE.Vector3;
  control: THREE.Vector3;
  curve: THREE.QuadraticBezierCurve3;
  dur: number;
  t: number;
  prevPos: THREE.Vector3;
  resolve: () => void;
}

interface Actor {
  kind: 'player' | 'rival';
  rig: THREE.Group;
  candidate: THREE.Group;
  waveArm: THREE.Group;
  waveSide: 1 | -1;
  phase: number;
  bus: BusRig;
  blob: THREE.Mesh;
  blobMat: THREE.MeshBasicMaterial;
  pos: THREE.Vector3; // === playerPos / rivalPos (public, kept in sync)
  groundY: number;
  candLocal: THREE.Vector3;
  busLocal: THREE.Vector3;
  candRotY: number;
  busRotY: number;
  yaw: number;
  celebrateT: number;
  driveSpeed: number; driveSteer: number; driveAccel: number;
  travel: TravelState | null;
  arcGroup: THREE.Group;
  arcTube: THREE.Mesh;
  arcPoints: THREE.Points;
  arcRing: THREE.Mesh;
}

/* ------------------------------------------------------------------ */
/* CampaignActors                                                      */
/* ------------------------------------------------------------------ */

export class CampaignActors {
  readonly group = new THREE.Group();
  readonly playerPos = new THREE.Vector3(-7.5, 1.05, 3.5);
  readonly rivalPos = new THREE.Vector3(8, 1.05, -2.5);

  private readonly matVertex = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.68, metalness: 0.04, flatShading: true,
  });
  private readonly matFlag = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide,
  });

  private readonly player: Actor;
  private readonly rival: Actor;
  private readonly flags: FlagRig[] = [];
  private busLevel = 0;

  /* rally */
  private readonly rallyGroup = new THREE.Group();
  private readonly backdropMat = new THREE.MeshStandardMaterial({ color: PLAYER_GREEN, roughness: 0.8 });
  private readonly bunting: THREE.InstancedMesh;
  private rallyActor: Actor | null = null;
  private crowdExcite = 0;

  /* crowd (instanced bodies + heads + waving arms = 3 draw calls) */
  private readonly crowdBodies: THREE.InstancedMesh;
  private readonly crowdHeads: THREE.InstancedMesh;
  private readonly crowdArms: THREE.InstancedMesh;
  private crowdCount = 0;
  private readonly crowdX = new Float32Array(MAX_CROWD);
  private readonly crowdZ = new Float32Array(MAX_CROWD);
  private readonly crowdPhase = new Float32Array(MAX_CROWD);
  private readonly crowdScale = new Float32Array(MAX_CROWD);

  /* confetti (1 instanced draw call) */
  private readonly confetti: THREE.InstancedMesh;
  private confettiActive = false;
  private confettiFloorY = 0;
  private readonly confPos = new Float32Array(MAX_CONFETTI * 3);
  private readonly confVel = new Float32Array(MAX_CONFETTI * 3);
  private readonly confRot = new Float32Array(MAX_CONFETTI * 3);
  private readonly confRotVel = new Float32Array(MAX_CONFETTI * 3);
  private readonly confLife = new Float32Array(MAX_CONFETTI);

  /* dust trail (1 points draw call) */
  private readonly dust: THREE.Points;
  private readonly dustPos = new Float32Array(240 * 3);
  private readonly dustVel = new Float32Array(240 * 3);
  private readonly dustLife = new Float32Array(240);
  private dustIdx = 0;
  private headlightsOn = false;

  /* temps */
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpE = new THREE.Euler();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpS = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();

  constructor(scene: THREE.Scene) {
    this.group.name = 'CampaignActors';
    scene.add(this.group);

    this.player = this.buildActor('player', this.playerPos);
    this.rival = this.buildActor('rival', this.rivalPos);
    this.group.add(this.player.rig, this.rival.rig);
    this.group.add(this.player.arcGroup, this.rival.arcGroup);
    // The rival arrives established: flag up, light bar on.
    this.rival.bus.flag.mesh.scale.setScalar(1.15);
    this.rival.bus.lightBar.visible = true;

    /* --- rally props (stage, stalls, speakers, trees: 1 merged mesh) --- */
    this.rallyGroup.visible = false;
    this.rallyGroup.add(this.buildRallyProps());
    const backdrop = new THREE.Mesh(box(3.7, 1.95, 0.12), this.backdropMat);
    backdrop.position.set(0, 1.32, -1.02);
    backdrop.castShadow = true;
    this.rallyGroup.add(backdrop);
    this.bunting = this.buildBunting();
    this.rallyGroup.add(this.bunting);
    this.buildStageFlags();
    this.group.add(this.rallyGroup);

    /* --- instanced crowd --- */
    const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 });
    this.crowdBodies = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.17, 0.42, 3, 8), crowdMat, MAX_CROWD);
    this.crowdHeads = new THREE.InstancedMesh(sph(0.145), crowdMat.clone(), MAX_CROWD);
    const armGeo = box(0.07, 0.44, 0.07);
    armGeo.translate(0, 0.22, 0);
    this.crowdArms = new THREE.InstancedMesh(armGeo, crowdMat.clone(), MAX_CROWD);
    for (const m of [this.crowdBodies, this.crowdHeads, this.crowdArms]) {
      m.count = 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      for (let i = 0; i < MAX_CROWD; i++) m.setColorAt(i, this.tmpC.setHex(0xffffff));
      this.rallyGroup.add(m);
    }

    /* --- confetti --- */
    this.confetti = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.11, 0.065),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }),
      MAX_CONFETTI,
    );
    this.confetti.count = 0;
    this.confetti.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.confetti.frustumCulled = false;
    for (let i = 0; i < MAX_CONFETTI; i++) this.confetti.setColorAt(i, this.tmpC.setHex(GOLD));
    this.group.add(this.confetti);

    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      color: 0xd8c49a, size: 0.34, transparent: true, opacity: 0.42, depthWrite: false,
    }));
    this.dust.frustumCulled = false;
    this.group.add(this.dust);
    this.placeActor(this.player, this.playerPos);
    this.placeActor(this.rival, this.rivalPos);
    this.setBusLevel(0);
  }

  /* ---------------------------------------------------------------- */
  /* public API                                                        */
  /* ---------------------------------------------------------------- */

  /** Instantly place the player candidate + bus at p (y = ground). */
  placePlayer(p: THREE.Vector3): void {
    if (this.rallyActor === this.player) this.hideRally();
    this.placeActor(this.player, p);
  }

  /** Instantly place the rival candidate + bus at p (y = ground). */
  placeRival(p: THREE.Vector3): void {
    if (this.rallyActor === this.rival) this.hideRally();
    this.placeActor(this.rival, p);
  }

  /**
   * Drive the player bus to `to` along a lifted arc: the candidate hops
   * onto the roof and waves, wheels spin, the bus bobs, and a dotted
   * gold arc + target ring show the route. Camera-independent; the
   * promise resolves on arrival (or immediately if interrupted by a
   * new travel/place call, so awaiters never hang). Default duration
   * scales with distance (1.2s–3.2s).
   */
  travelPlayer(to: THREE.Vector3, dur?: number): Promise<void> {
    return this.travel(this.player, to, dur);
  }

  /** Same as travelPlayer, for the rival (red arc). */
  travelRival(to: THREE.Vector3, dur?: number): Promise<void> {
    return this.travel(this.rival, to, dur);
  }

  /** Driving-game control: place player bus, heading, speed (units/s),
   *  front-wheel steer (rad) and acceleration for suspension pitch. */
  setPlayerDrive(p: THREE.Vector3, yaw: number, speed: number, steer: number, accel: number): void {
    if (this.rallyActor === this.player) this.hideRally();
    this.cancelTravel(this.player);
    const a = this.player;
    a.pos.copy(p); a.groundY = p.y; a.yaw = yaw;
    a.driveSpeed = speed; a.driveSteer = steer; a.driveAccel = accel;
    a.candLocal.copy(CAND_ROOF); a.candRotY = Math.PI / 2;
    a.busLocal.copy(BUS_CENTER); a.busRotY = 0;
  }
  setHeadlights(on: boolean): void {
    this.headlightsOn = on;
    for (const a of [this.player, this.rival]) {
      a.bus.headlights.visible = on;
      a.bus.headlightMat.emissiveIntensity = on ? 2.6 : 0.55;
    }
  }

  /**
   * Raise the rally stage at p: backdrop, bunting, Kenyan flags,
   * speaker stacks, market stalls, and an instanced crowd of
   * `crowdSize` (default 120, max 240) facing the stage. The candidate
   * stands on stage waving; their bus parks alongside. A red-dominant
   * partyColor stages the rival's rally, anything else the player's.
   */
  showRally(p: THREE.Vector3, partyColor: number, crowdSize = 120): void {
    const c = this.tmpC.setHex(partyColor);
    const actor = c.r > 0.45 && c.r > c.g * 1.8 && c.r > c.b * 1.8 ? this.rival : this.player;
    if (this.rallyActor && this.rallyActor !== actor) this.hideRally();
    this.cancelTravel(actor);
    actor.pos.copy(p);
    actor.groundY = p.y;
    actor.yaw = 0;
    actor.candLocal.copy(CAND_STAGE);
    actor.candRotY = 0;
    actor.busLocal.copy(actor.kind === 'player' ? BUS_RALLY : this.tmpV.set(2.7, 0, -0.75));
    actor.busRotY = actor.kind === 'player' ? 0.35 : -0.35;
    this.rallyActor = actor;

    this.rallyGroup.position.copy(p);
    this.rallyGroup.visible = true;
    this.backdropMat.color.setHex(partyColor);
    this.layoutCrowd(clamp(Math.round(crowdSize), 0, MAX_CROWD), partyColor);
    this.colourBunting(partyColor);
    this.crowdExcite = 1;
    this.syncActor(actor, 0);
  }

  /** Hide the stage/crowd and return the candidate beside their bus. */
  hideRally(): void {
    this.rallyGroup.visible = false;
    this.crowdCount = 0;
    this.crowdBodies.count = 0;
    this.crowdHeads.count = 0;
    this.crowdArms.count = 0;
    if (this.rallyActor) {
      const a = this.rallyActor;
      this.rallyActor = null;
      if (!a.travel) {
        a.candLocal.copy(CAND_SIDE);
        a.busLocal.copy(BUS_PARK);
        a.busRotY = 0.18;
        this.syncActor(a, 0);
      }
    }
  }

  /**
   * Confetti burst at p in party colours (+ gold/white). The nearest
   * candidate hops and waves faster; a visible crowd jumps too.
   */
  celebrate(p: THREE.Vector3, color: number): void {
    const rng = Math.random;
    const palette = [color, GOLD, 0xffffff, PLAYER_GREEN, RIVAL_RED, color, GOLD];
    this.confettiFloorY = p.y + 0.03;
    for (let i = 0; i < MAX_CONFETTI; i++) {
      const a = rng() * Math.PI * 2;
      const out = 0.6 + rng() * 2.6;
      this.confPos.set([p.x + (rng() - 0.5) * 0.6, p.y + 1.5 + rng() * 0.5, p.z + (rng() - 0.5) * 0.6], i * 3);
      this.confVel.set([Math.cos(a) * out, 3.4 + rng() * 3.2, Math.sin(a) * out], i * 3);
      this.confRot.set([rng() * 6.28, rng() * 6.28, rng() * 6.28], i * 3);
      this.confRotVel.set([(rng() - 0.5) * 14, (rng() - 0.5) * 14, (rng() - 0.5) * 14], i * 3);
      this.confLife[i] = 2.2 + rng() * 1.4;
      this.confetti.setColorAt(i, this.tmpC.setHex(palette[i % palette.length]));
    }
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
    this.confetti.count = MAX_CONFETTI;
    this.confettiActive = true;

    const near = p.distanceTo(this.playerPos) <= p.distanceTo(this.rivalPos) ? this.player : this.rival;
    if (p.distanceTo(near.pos) < 6) near.celebrateT = 1.6;
    if (this.rallyGroup.visible) this.crowdExcite = 1.6;
  }

  /**
   * Player-bus upgrades, level 0–3 (clamped): bigger flag each level,
   * roof light bar from 1, gold side trim from 2, extra rear speaker
   * at 3. The rival bus is unaffected.
   */
  setBusLevel(level: number): void {
    this.busLevel = clamp(Math.round(level), 0, 3);
    const bus = this.player.bus;
    bus.flag.mesh.scale.setScalar(1 + this.busLevel * 0.3);
    bus.lightBar.visible = this.busLevel >= 1;
    bus.lightBar.scale.setScalar(1 + Math.max(0, this.busLevel - 1) * 0.18);
    bus.trim.visible = this.busLevel >= 2;
    bus.extraSpeaker.visible = this.busLevel >= 3;
  }

  /** Advance all animation. Call once per frame with dt + elapsed time. */
  update(dt: number, time: number): void {
    const step = clamp(dt, 0, 0.05);
    for (const actor of [this.player, this.rival]) {
      if (actor.travel) this.advanceTravel(actor, step, time);
      else if (actor === this.player && Math.abs(actor.driveSpeed) > 0.001) {
        for (const w of actor.bus.wheels) w.spin.rotation.z -= (actor.driveSpeed * step) / 0.27;
      }
      for (const w of actor.bus.wheels) if (w.front) w.pivot.rotation.y = -actor.driveSteer;
      const spd = actor.travel ? 5 : Math.abs(actor.driveSpeed);
      actor.bus.body.rotation.x = clamp(-actor.driveSteer * spd * 0.012, -0.09, 0.09)
        + Math.sin(time * 13 + actor.phase) * 0.006 * clamp(spd / 6, 0, 1);
      actor.bus.body.rotation.z = clamp(actor.driveAccel * 0.012, -0.07, 0.07);
      actor.bus.body.position.y = Math.abs(Math.sin(time * 11 + actor.phase)) * 0.018 * clamp(spd / 7, 0, 1);
      actor.celebrateT = Math.max(0, actor.celebrateT - step);
      this.animateCandidate(actor, time);
      this.syncActor(actor, time);
    }
    this.player.bus.lightMat.emissiveIntensity =
      this.busLevel >= 1 ? 1.3 + Math.sin(time * 6) * 0.55 : 0.4;
    this.rival.bus.lightMat.emissiveIntensity = 1.1 + Math.sin(time * 6 + 2) * 0.45;

    for (const f of this.flags) this.waveFlag(f, time);
    if (this.rallyGroup.visible && this.crowdCount > 0) this.updateCrowd(time);
    this.crowdExcite = Math.max(0, this.crowdExcite - step * 0.45);
    if (this.confettiActive) this.updateConfetti(step, time);
    this.updateDust(step);
  }

  /* ---------------------------------------------------------------- */
  /* construction                                                      */
  /* ---------------------------------------------------------------- */

  private mergeMesh(parts: THREE.BufferGeometry[]): THREE.Mesh {
    const geo = mergeGeometries(parts, false);
    if (!geo) throw new Error('CampaignActors: geometry merge failed');
    const mesh = new THREE.Mesh(geo, this.matVertex);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildFlag(
    width: number, height: number, bands: number[], dir: 1 | -1, phase: number,
  ): FlagRig {
    const geo = new THREE.PlaneGeometry(width, height, 10, 3);
    geo.translate((dir * width) / 2, 0, 0);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const v = pos.getY(i) / height + 0.5; // 0 bottom .. 1 top
      const band = bands[clamp(Math.floor((1 - v) * bands.length), 0, bands.length - 1)];
      this.tmpC.setHex(band);
      colors.set([this.tmpC.r, this.tmpC.g, this.tmpC.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, this.matFlag);
    const rig: FlagRig = { mesh, base: new Float32Array(pos.array), width, phase };
    this.flags.push(rig);
    return rig;
  }

  private buildCandidate(kind: 'player' | 'rival'): {
    group: THREE.Group; waveArm: THREE.Group; waveSide: 1 | -1;
  } {
    const isPlayer = kind === 'player';
    const suit = isPlayer ? 0x1d3557 : RIVAL_RED;
    const suitDark = isPlayer ? 0x152741 : 0x7e1a20;
    const sash = isPlayer ? GOLD : 0xf2e8cf;
    const skin = isPlayer ? 0x8a5a3b : 0x6b4429;
    const waveSide: 1 | -1 = isPlayer ? 1 : -1;
    const parts: THREE.BufferGeometry[] = [];

    // legs + shoes
    for (const s of [-1, 1]) {
      addPart(parts, box(0.17, 0.58, 0.2), suitDark, { p: [s * 0.13, 0.29, 0] });
      addPart(parts, box(0.18, 0.09, 0.31), 0x1a1a1e, { p: [s * 0.13, 0.045, 0.05] });
    }
    // hips, torso, shoulders
    addPart(parts, box(0.44, 0.2, 0.29), suit, { p: [0, 0.64, 0] });
    addPart(parts, cyl(0.23, 0.3, 0.64, 10), suit, { p: [0, 0.99, 0], s: [1, 1, 0.78] });
    addPart(parts, sph(0.27), suit, { p: [0, 1.28, 0], s: [1.28, 0.55, 0.78] });
    // shirt, tie, lapels, sash
    addPart(parts, box(0.2, 0.44, 0.05), 0xffffff, { p: [0, 1.04, 0.2], r: [-0.06, 0, 0] });
    addPart(parts, box(0.07, 0.38, 0.03), isPlayer ? GOLD : 0x1d3557, { p: [0, 1.02, 0.235] });
    for (const s of [-1, 1]) {
      addPart(parts, box(0.1, 0.34, 0.03), suitDark,
        { p: [s * 0.14, 1.12, 0.21], r: [0, 0, s * 0.35] });
    }
    addPart(parts, box(0.14, 0.82, 0.035), sash, { p: [0, 1.0, 0.255], r: [0, 0, 0.72] });
    addPart(parts, sph(0.07), sash, { p: [0.24, 0.72, 0.24] }); // sash rosette
    // head, hair, ears, nose
    addPart(parts, cyl(0.08, 0.09, 0.14, 8), skin, { p: [0, 1.4, 0] });
    addPart(parts, sph(0.215), skin, { p: [0, 1.6, 0], s: [0.95, 1.08, 0.98] });
    addPart(parts, sph(0.22), 0x171310, { p: [0, 1.69, -0.04], s: [0.98, 0.72, 1] });
    for (const s of [-1, 1]) addPart(parts, sph(0.05), skin, { p: [s * 0.2, 1.6, 0] });
    addPart(parts, cone(0.04, 0.1, 6), skin, { p: [0, 1.57, 0.22], r: [Math.PI / 2, 0, 0] });
    // resting arm (opposite the waving one)
    const rest = -waveSide;
    addPart(parts, cyl(0.065, 0.075, 0.54, 8), suit,
      { p: [rest * 0.41, 0.98, 0], r: [0, 0, rest * 0.28] });
    addPart(parts, sph(0.085), skin, { p: [rest * 0.49, 0.68, 0] });

    const group = new THREE.Group();
    group.add(this.mergeMesh(parts));
    group.scale.setScalar(0.82);

    // waving arm on a shoulder pivot (merged upper+fore+hand = 1 mesh)
    const armParts: THREE.BufferGeometry[] = [];
    addPart(armParts, cyl(0.065, 0.075, 0.42, 8), suit,
      { p: [waveSide * 0.13, 0.17, 0], r: [0, 0, -waveSide * 0.65] });
    addPart(armParts, cyl(0.055, 0.065, 0.4, 8), suit,
      { p: [waveSide * 0.28, 0.44, 0], r: [0, 0, -waveSide * 0.3] });
    addPart(armParts, cyl(0.07, 0.07, 0.09, 8), 0xffffff,
      { p: [waveSide * 0.33, 0.6, 0], r: [0, 0, -waveSide * 0.3] });
    addPart(armParts, sph(0.09), skin, { p: [waveSide * 0.36, 0.72, 0] });
    const waveArm = new THREE.Group();
    waveArm.position.set(waveSide * 0.32, 1.26, 0);
    waveArm.add(this.mergeMesh(armParts));
    group.add(waveArm);
    return { group, waveArm, waveSide };
  }

  private buildBus(kind: 'player' | 'rival'): BusRig {
    const isPlayer = kind === 'player';
    const party = isPlayer ? PLAYER_GREEN : RIVAL_RED;
    const partyDark = isPlayer ? 0x14532f : 0x7e1a20;
    const parts: THREE.BufferGeometry[] = [];
    // ---- REAL coach body: 2.9 long (x, nose +x), 1.12 wide, roof 1.62 ----
    addPart(parts, box(2.9, 0.34, 1.08), partyDark, { p: [0, 0.42, 0] });          // skirt
    addPart(parts, box(2.9, 0.52, 1.12), party, { p: [0, 0.82, 0] });              // lower body
    addPart(parts, box(2.92, 0.1, 1.14), GOLD, { p: [0, 1.1, 0] });                // gold waist stripe
    addPart(parts, box(2.86, 0.44, 1.1), CREAM, { p: [-0.02, 1.36, 0] });          // upper cabin
    addPart(parts, box(2.6, 0.1, 0.98), party, { p: [-0.08, 1.62, 0] });           // roof
    addPart(parts, box(0.9, 0.12, 0.62), 0xd9d9de, { p: [-0.35, 1.72, 0] });       // roof AC pod
    addPart(parts, box(0.16, 0.5, 1.02), party, { p: [1.42, 0.78, 0] });           // nose
    // windshield (two panes + centre pillar + wipers) and destination board
    for (const sd of [-1, 1]) {
      addPart(parts, box(0.06, 0.52, 0.46), GLASS, { p: [1.44, 1.34, sd * 0.26], r: [0, 0, -0.16] });
      addPart(parts, box(0.03, 0.4, 0.035), 0x1a1a1e, { p: [1.5, 1.3, sd * 0.24], r: [0, 0, -0.5] });
    }
    addPart(parts, box(0.07, 0.54, 0.07), CREAM, { p: [1.45, 1.34, 0], r: [0, 0, -0.16] });
    addPart(parts, box(0.05, 0.16, 0.78), 0x14181f, { p: [1.47, 1.66, 0] });       // destination board
    for (let i = 0; i < 7; i++) addPart(parts, box(0.02, 0.07, 0.07), 0xffd94d, { p: [1.5, 1.66, -0.3 + i * 0.1] });
    // side windows: 6 framed panes per side + driver window
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        addPart(parts, box(0.34, 0.36, 0.04), GLASS, { p: [-1.08 + i * 0.42, 1.37, sd * 0.56] });
        addPart(parts, box(0.36, 0.045, 0.045), 0x8a8a90, { p: [-1.08 + i * 0.42, 1.17, sd * 0.56] });
      }
      addPart(parts, box(0.4, 0.42, 0.04), GLASS, { p: [1.22, 1.34, sd * 0.55] });
      // passenger door (front, both sides for game readability) with steps
      addPart(parts, box(0.46, 0.98, 0.035), partyDark, { p: [1.05, 0.86, sd * 0.565] });
      addPart(parts, box(0.36, 0.4, 0.04), GLASS, { p: [1.05, 1.12, sd * 0.57] });
      addPart(parts, box(0.4, 0.06, 0.12), 0x3a3a40, { p: [1.05, 0.34, sd * 0.6] });
      // chrome side trim, indicators, fuel flap
      addPart(parts, box(2.7, 0.045, 0.03), 0xc9ccd4, { p: [-0.05, 0.62, sd * 0.575] });
      addPart(parts, box(0.14, 0.07, 0.04), 0xff9f1c, { p: [1.36, 0.72, sd * 0.57] });
      addPart(parts, cyl(0.09, 0.09, 0.03, 10), partyDark, { p: [-0.55, 0.78, sd * 0.57], r: [Math.PI / 2, 0, 0] });
      // mirrors on arms
      addPart(parts, box(0.3, 0.04, 0.04), 0x2b2b30, { p: [1.42, 1.52, sd * 0.66] });
      addPart(parts, box(0.05, 0.26, 0.15), 0x2b2b30, { p: [1.52, 1.4, sd * 0.78] });
      addPart(parts, box(0.02, 0.22, 0.12), 0xbfe3ff, { p: [1.5, 1.4, sd * 0.78] });
      // wheel-arch trims + mudflaps
      for (const wx of [0.95, -0.95]) {
        addPart(parts, new THREE.TorusGeometry(0.34, 0.055, 6, 12, Math.PI), partyDark,
          { p: [wx, 0.3, sd * 0.56] });
        addPart(parts, box(0.05, 0.3, 0.3), 0x1c1c20, { p: [wx - 0.36, 0.22, sd * 0.5] });
      }
    }
    // grille slats, headlights, indicators, bumper, plate
    for (let i = 0; i < 4; i++) addPart(parts, box(0.04, 0.045, 0.56), 0xc9ccd4, { p: [1.52, 0.62 + i * 0.09, 0] });
    addPart(parts, box(0.05, 0.42, 0.62), 0x232328, { p: [1.5, 0.76, 0] });
    for (let i = 0; i < 4; i++) addPart(parts, box(0.03, 0.04, 0.54), 0xc9ccd4, { p: [1.53, 0.62 + i * 0.09, 0] });
    for (const sd of [-1, 1]) {
      addPart(parts, cyl(0.11, 0.11, 0.06, 14), 0x2b2b30, { p: [1.51, 0.86, sd * 0.42], r: [0, 0, Math.PI / 2] });
      addPart(parts, box(0.05, 0.09, 0.16), 0xff9f1c, { p: [1.52, 0.66, sd * 0.44] });
      addPart(parts, box(0.05, 0.3, 0.14), 0xd7263d, { p: [-1.47, 0.82, sd * 0.44] }); // taillights
      addPart(parts, box(0.05, 0.09, 0.14), 0xffffff, { p: [-1.47, 0.62, sd * 0.44] }); // reverse
    }
    addPart(parts, box(0.14, 0.18, 1.14), 0x3a3a40, { p: [1.5, 0.34, 0] });
    addPart(parts, box(0.14, 0.18, 1.14), 0x3a3a40, { p: [-1.5, 0.34, 0] });
    addPart(parts, box(0.03, 0.13, 0.42), 0xffffff, { p: [1.58, 0.36, 0] });       // number plate
    addPart(parts, box(0.03, 0.13, 0.42), 0xffffff, { p: [-1.58, 0.36, 0] });
    addPart(parts, box(0.5, 0.5, 0.04), GLASS, { p: [-1.46, 1.32, 0] });           // rear window
    addPart(parts, cyl(0.05, 0.05, 0.34, 8), 0x55555e, { p: [-1.5, 0.24, -0.36], r: [0, 0, Math.PI / 2] }); // exhaust
    // roof speakers (twin megaphones) + flag pole
    addPart(parts, box(0.52, 0.16, 0.56), 0x2b2b30, { p: [0.62, 1.72, 0] });
    for (const sd of [-1, 1]) {
      addPart(parts, cone(0.21, 0.38, 12), party,
        { p: [0.62, 1.82, sd * 0.46], r: [sd > 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0] });
      addPart(parts, cyl(0.05, 0.05, 0.18, 8), 0x2b2b30, { p: [0.62, 1.82, sd * 0.23], r: [Math.PI / 2, 0, 0] });
    }
    addPart(parts, cyl(0.025, 0.025, 0.9, 6), 0x8a8a90, { p: [-1.28, 2.02, 0] });
    addPart(parts, sph(0.045), GOLD, { p: [-1.28, 2.48, 0] });

    const group = new THREE.Group();
    const body = new THREE.Group();
    body.add(this.mergeMesh(parts));
    group.add(body);

    // candidate poster on both sides (procedural canvas: sash colours + VOTE)
    const poster = (() => {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
      const g = cv.getContext('2d')!;
      g.fillStyle = isPlayer ? '#1f7a4d' : '#b0232a'; g.fillRect(0, 0, 512, 160);
      g.fillStyle = '#c9a227'; g.fillRect(0, 128, 512, 32);
      g.beginPath(); g.arc(82, 62, 42, 0, 7); g.fillStyle = isPlayer ? '#8a5a3b' : '#6b4429'; g.fill();
      g.fillStyle = '#171310'; g.beginPath(); g.arc(82, 44, 42, Math.PI, 7); g.fill();
      g.fillStyle = isPlayer ? '#1d3557' : '#7e1a20'; g.fillRect(38, 104, 88, 56);
      g.strokeStyle = '#c9a227'; g.lineWidth = 16;
      g.beginPath(); g.moveTo(44, 104); g.lineTo(122, 158); g.stroke();
      g.fillStyle = '#ffffff'; g.font = '900 74px Archivo, system-ui, sans-serif';
      g.fillText(isPlayer ? 'VOTE YOU' : 'RIVAL', 150, 92);
      g.font = '800 34px Archivo, system-ui, sans-serif'; g.fillStyle = '#ffe9a8';
      g.fillText(isPlayer ? 'PRESIDENT 2027' : 'WATCH OUT!', 152, 132);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })();
    for (const sd of [-1, 1]) {
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.48),
        new THREE.MeshStandardMaterial({ map: poster, roughness: 0.6 }));
      pm.position.set(-0.35, 0.84, sd * 0.575);
      if (sd < 0) pm.rotation.y = Math.PI;
      body.add(pm);
    }

    // headlights: emissive lamps + light cones (+ real spotlight, player)
    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff2c4, emissive: 0xffdf8a, emissiveIntensity: 0.55, roughness: 0.3,
    });
    const headlights = new THREE.Group();
    headlights.visible = false;
    for (const sd of [-1, 1]) {
      const lamp = new THREE.Mesh(cyl(0.09, 0.09, 0.05, 14), headlightMat);
      lamp.rotation.z = Math.PI / 2; lamp.position.set(1.54, 0.86, sd * 0.42);
      body.add(lamp);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.85, 5.2, 16, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xffe9a8, transparent: true, opacity: 0.13,
          blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
        }));
      beam.rotation.z = Math.PI / 2; beam.position.set(4.1, 0.72, sd * 0.42);
      headlights.add(beam);
    }
    if (isPlayer) {
      const spot = new THREE.SpotLight(0xffdf8a, 260, 34, 0.5, 0.55, 1.6);
      spot.position.set(1.6, 1.0, 0);
      spot.target.position.set(16, 0, 0);
      headlights.add(spot, spot.target);
    }
    body.add(headlights);

    // ---- wheels: individual, front pair steers on pivots, all spin ----
    const wheels: WheelRig[] = [];
    for (const wx of [0.95, -0.95]) {
      for (const sd of [-1, 1]) {
        const wp: THREE.BufferGeometry[] = [];
        addPart(wp, cyl(0.27, 0.27, 0.19, 18), 0x17171b, { r: [Math.PI / 2, 0, 0] });       // tyre
        addPart(wp, cyl(0.275, 0.275, 0.1, 18), 0x232328, { r: [Math.PI / 2, 0, 0] });      // tread band
        addPart(wp, cyl(0.15, 0.15, 0.21, 14), 0xb9b9c0, { r: [Math.PI / 2, 0, 0] });       // hub
        addPart(wp, cyl(0.06, 0.06, 0.24, 10), party, { r: [Math.PI / 2, 0, 0] });          // centre cap
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          addPart(wp, box(0.2, 0.055, 0.22), 0x8a8a90,
            { p: [Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0], r: [0, 0, a] });            // spokes
          addPart(wp, sph(0.028), 0x3a3a40,
            { p: [Math.cos(a) * 0.1, Math.sin(a) * 0.1, sd * 0.11] });                      // lug nuts
        }
        const spin = this.mergeMesh(wp);
        const pivot = new THREE.Group();
        pivot.position.set(wx, 0.27, sd * 0.52);
        pivot.add(spin);
        group.add(pivot);
        wheels.push({ pivot, spin, front: wx > 0 });
      }
    }

    const flag = this.buildFlag(0.78, 0.46,
      isPlayer ? [PLAYER_GREEN, GOLD, PLAYER_GREEN] : [RIVAL_RED, 0xffffff, RIVAL_RED],
      -1, isPlayer ? 0 : 2.1);
    flag.mesh.position.set(-1.28, 2.24, 0);
    body.add(flag.mesh);

    // upgrade visuals (toggled by setBusLevel for the player)
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xffd970, emissive: 0xffb52e, emissiveIntensity: 0.4, roughness: 0.4,
    });
    const lightParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      addPart(lightParts, sph(0.06), 0xffffff, { p: [0, 0, -0.32 + i * 0.16] });
    }
    addPart(lightParts, box(0.08, 0.05, 0.8), 0x2b2b30, { p: [-0.02, -0.06, 0] });
    const lightGeo = mergeGeometries(lightParts, false);
    if (!lightGeo) throw new Error('CampaignActors: light bar merge failed');
    const lightBar = new THREE.Mesh(lightGeo, lightMat);
    lightBar.position.set(1.18, 1.74, 0);
    lightBar.visible = false;
    body.add(lightBar);

    const trimParts: THREE.BufferGeometry[] = [];
    for (const sd of [-1, 1]) {
      addPart(trimParts, box(2.94, 0.07, 0.03), GOLD, { p: [0, 0.3, sd * 0.57] });
    }
    const trim = this.mergeMesh(trimParts);
    trim.visible = false;
    body.add(trim);

    const spkParts: THREE.BufferGeometry[] = [];
    addPart(spkParts, box(0.4, 0.14, 0.4), 0x2b2b30, { p: [0, 0, 0] });
    addPart(spkParts, cone(0.24, 0.42, 12), GOLD, { p: [-0.3, 0.16, 0], r: [0, 0, -Math.PI / 2.4] });
    const extraSpeaker = this.mergeMesh(spkParts);
    extraSpeaker.position.set(-0.85, 1.72, 0);
    extraSpeaker.visible = false;
    body.add(extraSpeaker);

    return { group, body, wheels, flag, headlights, headlightMat, lightBar, lightMat, trim, extraSpeaker };
  }

  private buildActor(kind: 'player' | 'rival', pos: THREE.Vector3): Actor {
    const isPlayer = kind === 'player';
    const { group: candidate, waveArm, waveSide } = this.buildCandidate(kind);
    const bus = this.buildBus(kind);
    const rig = new THREE.Group();
    rig.add(candidate, bus.group);

    const blobMat = new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false,
    });
    const blob = new THREE.Mesh(new THREE.CircleGeometry(1, 24), blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.scale.set(1.9, 1.05, 1);
    blob.renderOrder = 1;
    rig.add(blob);

    // travel arc: faint tube + dotted reveal + pulsing target ring
    const arcColor = isPlayer ? GOLD : 0xe5484d;
    const arcGroup = new THREE.Group();
    arcGroup.visible = false;
    const arcTube = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)),
        8, 0.035, 6),
      new THREE.MeshBasicMaterial({
        color: arcColor, transparent: true, opacity: 0.32, depthWrite: false, toneMapped: false,
      }),
    );
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position',
      new THREE.BufferAttribute(new Float32Array(ARC_POINTS * 3), 3));
    const arcPoints = new THREE.Points(arcGeo, new THREE.PointsMaterial({
      color: arcColor, size: 0.17, transparent: true, opacity: 0.95,
      depthWrite: false, toneMapped: false,
    }));
    arcPoints.frustumCulled = false;
    const arcRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.045, 8, 28),
      new THREE.MeshBasicMaterial({
        color: arcColor, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false,
      }),
    );
    arcRing.rotation.x = Math.PI / 2;
    arcGroup.add(arcTube, arcPoints, arcRing);

    return {
      kind, rig, candidate, waveArm, waveSide,
      phase: isPlayer ? 0 : 1.7,
      bus, blob, blobMat, pos,
      groundY: pos.y,
      candLocal: CAND_SIDE.clone(),
      busLocal: BUS_PARK.clone(),
      candRotY: 0, busRotY: 0.18, yaw: 0,
      celebrateT: 0, driveSpeed: 0, driveSteer: 0, driveAccel: 0, travel: null,
      arcGroup, arcTube, arcPoints, arcRing,
    };
  }

  /** Stage, stalls, speakers, podium, trees, ground mat — one mesh. */
  private buildRallyProps(): THREE.Mesh {
    const parts: THREE.BufferGeometry[] = [];
    const wood = 0x7a5230;
    const woodDark = 0x5d3d22;

    // sandy ground mat under stage + crowd
    addPart(parts, new THREE.CircleGeometry(4.4, 28), 0xcbb489,
      { p: [0, 0.02, 1.1], r: [-Math.PI / 2, 0, 0], s: [1.15, 0.78, 1] });
    // stage platform + gold front trim + steps
    addPart(parts, box(3.5, 0.38, 1.9), wood, { p: [0, 0.19, -0.15] });
    addPart(parts, box(3.52, 0.1, 0.05), GOLD, { p: [0, 0.33, 0.82] });
    addPart(parts, box(3.52, 0.34, 0.04), woodDark, { p: [0, 0.17, 0.81] });
    for (let i = 0; i < 3; i++) {
      addPart(parts, box(0.7, 0.13, 0.34), woodDark,
        { p: [2.05, 0.07 + i * 0.13, 0.55 - i * 0.3] });
    }
    // backdrop inner panel + frame poles (party panel is separate)
    addPart(parts, box(3.3, 1.6, 0.05), CREAM, { p: [0, 1.32, -0.94] });
    addPart(parts, box(2.6, 0.34, 0.03), GOLD, { p: [0, 1.86, -0.9] });
    for (const s of [-1, 1]) {
      addPart(parts, cyl(0.04, 0.04, 2.5, 6), 0x8a8a90, { p: [s * 1.9, 1.25, -1.05] });
      addPart(parts, cyl(0.04, 0.04, 2.6, 6), 0x8a8a90, { p: [s * 2.65, 1.3, 0.6] });
    }
    // podium + microphone
    addPart(parts, box(0.52, 0.95, 0.42), woodDark, { p: [0.68, 0.86, 0.28] });
    addPart(parts, box(0.62, 0.07, 0.5), wood, { p: [0.68, 1.36, 0.28], r: [0.12, 0, 0] });
    addPart(parts, cyl(0.015, 0.015, 0.42, 5), 0x2b2b30,
      { p: [0.6, 1.58, 0.22], r: [0.5, 0, 0.25] });
    addPart(parts, sph(0.055), 0x2b2b30, { p: [0.55, 1.76, 0.13] });
    // speaker stacks flanking the stage
    for (const s of [-1, 1]) {
      addPart(parts, box(0.58, 1.15, 0.48), 0x232328, { p: [s * 2.2, 0.58, -0.45] });
      addPart(parts, cyl(0.19, 0.19, 0.06, 14), 0x4a4a52,
        { p: [s * 2.2, 0.42, -0.19], r: [Math.PI / 2, 0, 0] });
      addPart(parts, cyl(0.12, 0.12, 0.06, 12), 0x4a4a52,
        { p: [s * 2.2, 0.88, -0.19], r: [Math.PI / 2, 0, 0] });
      addPart(parts, sph(0.05), GOLD, { p: [s * 2.2, 1.2, -0.45] });
    }
    // flag poles behind the backdrop
    for (let i = 0; i < 6; i++) {
      addPart(parts, cyl(0.03, 0.03, 2.9, 6), 0x8a8a90, { p: [-2.6 + i * 1.04, 1.45, -1.45] });
    }
    // market stalls either side, angled toward the crowd
    this.addStall(parts, -3.7, 1.15, 0.5, 0xd97742);
    this.addStall(parts, 3.7, 1.15, -0.5, 0x2e7f86);
    // acacia trees behind the stalls
    for (const s of [-1, 1]) {
      addPart(parts, cyl(0.09, 0.16, 1.7, 7), woodDark,
        { p: [s * 4.7, 0.85, -0.9], r: [0, 0, s * 0.14] });
      addPart(parts, sph(1.05), 0x3e6b34, { p: [s * 4.85, 1.95, -0.9], s: [1.25, 0.38, 1.1] });
      addPart(parts, sph(0.7), 0x4a7d3e, { p: [s * 4.35, 1.75, -0.7], s: [1.2, 0.36, 1] });
    }
    return this.mergeMesh(parts);
  }

  private addStall(
    parts: THREE.BufferGeometry[], x: number, z: number, rotY: number, cloth: number,
  ): void {
    const parent = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    const wood = 0x7a5230;
    addPart(parts, box(1.55, 0.72, 0.72), wood, { p: [0, 0.36, 0], parent });
    addPart(parts, box(1.57, 0.5, 0.04), cloth, { p: [0, 0.42, 0.38], parent });
    addPart(parts, box(1.65, 0.07, 0.85), 0x9a6b40, { p: [0, 0.76, 0], parent });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addPart(parts, cyl(0.035, 0.035, 1.6, 6), wood,
          { p: [sx * 0.74, 0.8, sz * 0.4], parent });
      }
    }
    // striped canopy
    for (let i = 0; i < 5; i++) {
      addPart(parts, box(0.36, 0.06, 1.05), i % 2 ? CREAM : cloth,
        { p: [-0.72 + i * 0.36, 1.66, 0], r: [0.16, 0, 0], parent });
    }
    // crates + produce piles
    addPart(parts, box(0.42, 0.34, 0.42), 0x9a6b40, { p: [1.05, 0.17, 0.25], parent });
    addPart(parts, box(0.38, 0.3, 0.38), 0x8a5f36, { p: [1.02, 0.5, 0.22], r: [0, 0.3, 0], parent });
    const produce = [0xe8862e, 0x7ab648, 0xc94f3d];
    for (let i = 0; i < 9; i++) {
      addPart(parts, sph(0.09), produce[i % 3],
        { p: [-0.55 + (i % 3) * 0.34 + Math.floor(i / 3) * 0.1, 0.88, -0.18 + Math.floor(i / 3) * 0.2], parent });
    }
  }

  private buildBunting(): THREE.InstancedMesh {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(
      new Float32Array([-0.1, 0, 0, 0.1, 0, 0, 0, -0.24, 0]), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(
      new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(
      new Float32Array([0, 1, 1, 1, 0.5, 0]), 2));
    const count = 18;
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({
      roughness: 0.85, side: THREE.DoubleSide,
    }), count);
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count;
      const x = lerp(-2.65, 2.65, u);
      const y = 2.58 - Math.sin(u * Math.PI) * 0.42;
      const slope = Math.atan2(-Math.cos(u * Math.PI) * 0.42 * Math.PI, 5.3);
      this.tmpQ.setFromEuler(this.tmpE.set(0, 0, slope));
      this.tmpM.compose(this.tmpV.set(x, y, 0.6), this.tmpQ, this.tmpS.set(1, 1, 1));
      mesh.setMatrixAt(i, this.tmpM);
      mesh.setColorAt(i, this.tmpC.setHex(GOLD));
    }
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }

  private colourBunting(partyColor: number): void {
    const palette = [partyColor, 0xffffff, GOLD];
    for (let i = 0; i < this.bunting.count; i++) {
      this.bunting.setColorAt(i, this.tmpC.setHex(palette[i % 3]));
    }
    if (this.bunting.instanceColor) this.bunting.instanceColor.needsUpdate = true;
  }

  private buildStageFlags(): void {
    for (let i = 0; i < 6; i++) {
      const flag = this.buildFlag(0.62, 0.4, [0x1a1a1e, 0xffffff, RIVAL_RED, PLAYER_GREEN], 1, i * 0.9);
      flag.mesh.position.set(-2.6 + i * 1.04, 2.62, -1.45);
      this.rallyGroup.add(flag.mesh);
    }
  }

  /* ---------------------------------------------------------------- */
  /* placement + travel                                                */
  /* ---------------------------------------------------------------- */

  private placeActor(actor: Actor, p: THREE.Vector3): void {
    this.cancelTravel(actor);
    actor.pos.copy(p);
    actor.groundY = p.y;
    actor.yaw = 0;
    actor.candLocal.copy(CAND_SIDE);
    actor.candRotY = 0;
    actor.busLocal.copy(BUS_PARK);
    actor.busRotY = 0.18;
    this.syncActor(actor, 0);
  }

  private cancelTravel(actor: Actor): void {
    if (!actor.travel) return;
    const { resolve } = actor.travel;
    actor.travel = null;
    actor.arcGroup.visible = false;
    resolve();
  }

  private travel(actor: Actor, to: THREE.Vector3, dur?: number): Promise<void> {
    if (this.rallyActor === actor) this.hideRally();
    this.cancelTravel(actor);
    const from = actor.pos.clone();
    const dist = from.distanceTo(to);
    if (dist < 0.01) {
      this.placeActor(actor, to);
      return Promise.resolve();
    }
    const duration = dur !== undefined && dur > 0 ? dur : clamp(dist / 7, 1.2, 3.2);
    const lift = clamp(dist * 0.16, 0.5, 3.0);
    const control = from.clone().add(to).multiplyScalar(0.5);
    control.y = Math.max(from.y, to.y) + lift;
    const curve = new THREE.QuadraticBezierCurve3(from.clone(), control, to.clone());

    // rebuild the arc tube for this route, refill the dotted points
    actor.arcTube.geometry.dispose();
    actor.arcTube.geometry = new THREE.TubeGeometry(curve, 40, 0.035, 6);
    const posAttr = actor.arcPoints.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < ARC_POINTS; i++) {
      curve.getPoint(i / (ARC_POINTS - 1), this.tmpV);
      posAttr.setXYZ(i, this.tmpV.x, this.tmpV.y + 0.12, this.tmpV.z);
    }
    posAttr.needsUpdate = true;
    actor.arcPoints.geometry.setDrawRange(0, 0);
    actor.arcRing.position.set(to.x, to.y + 0.06, to.z);
    actor.arcGroup.visible = true;

    return new Promise<void>((resolve) => {
      actor.travel = {
        from, to: to.clone(), control, curve,
        dur: duration, t: 0, prevPos: from.clone(), resolve,
      };
    });
  }

  private advanceTravel(actor: Actor, dt: number, time: number): void {
    const tr = actor.travel;
    if (!tr) return;
    tr.t += dt / tr.dur;
    const t = clamp(tr.t, 0, 1);
    const eased = easeInOut(t);
    tr.curve.getPoint(eased, actor.pos);
    actor.groundY = lerp(tr.from.y, tr.to.y, eased);

    // face along the direction of travel (bus forward = local +x),
    // easing back to the parked facing at the end
    tr.curve.getTangent(eased, this.tmpV);
    const travelYaw = Math.atan2(-this.tmpV.z, this.tmpV.x);
    actor.yaw = lerpAngle(travelYaw, 0, smoothstep(0.86, 1, t));

    // candidate climbs to the roof, rides, then hops back down
    const mount = smoothstep(0, 0.16, t) * (1 - smoothstep(0.84, 1, t));
    actor.candLocal.lerpVectors(CAND_SIDE, CAND_ROOF, mount);
    actor.candRotY = mount * (Math.PI / 2);
    actor.busLocal.lerpVectors(BUS_PARK, BUS_CENTER, mount);
    actor.busRotY = 0.18 * (1 - mount);

    // wheel spin from actual ground speed + engine bob while mounted
    const speed = dt > 0 ? actor.pos.distanceTo(tr.prevPos) / dt : 0;
    tr.prevPos.copy(actor.pos);
    for (const w of actor.bus.wheels) w.spin.rotation.z -= (speed * dt) / 0.27;
    actor.driveSpeed = speed;
    actor.bus.body.position.y =
      Math.sin(time * 17 + actor.phase) * 0.022 * mount * clamp(speed / 4, 0, 1);

    actor.arcPoints.geometry.setDrawRange(0, Math.floor(eased * ARC_POINTS));
    const pulse = 1 + Math.sin(time * 5) * 0.16;
    actor.arcRing.scale.set(pulse, pulse, 1);

    if (tr.t >= 1) {
      const { resolve } = tr;
      actor.travel = null;
      actor.arcGroup.visible = false;
      actor.pos.copy(tr.to);
      actor.groundY = tr.to.y;
      actor.yaw = 0;
      actor.candLocal.copy(CAND_SIDE);
      actor.candRotY = 0;
      actor.busLocal.copy(BUS_PARK);
      actor.busRotY = 0.18;
      resolve();
    }
  }

  /* ---------------------------------------------------------------- */
  /* per-frame animation                                               */
  /* ---------------------------------------------------------------- */

  private syncActor(actor: Actor, time: number): void {
    actor.rig.position.copy(actor.pos);
    actor.rig.rotation.y = actor.yaw;
    const celebrating = actor.celebrateT > 0;
    const hop = celebrating
      ? Math.abs(Math.sin((1.6 - actor.celebrateT) * 9)) * 0.2 * (actor.celebrateT / 1.6)
      : Math.sin(time * 2.1 + actor.phase) * 0.015;
    actor.candidate.position.set(actor.candLocal.x, actor.candLocal.y + hop, actor.candLocal.z);
    actor.candidate.rotation.y = actor.candRotY;
    actor.bus.group.position.copy(actor.busLocal);
    actor.bus.group.rotation.y = actor.busRotY;
    // blob shadow stays on the ground even while the bus is airborne
    const lift = Math.max(0, actor.pos.y - actor.groundY);
    actor.blob.position.set(0, actor.groundY - actor.pos.y + 0.03, 0.05);
    const spread = 1 + lift * 0.12;
    actor.blob.scale.set(1.9 * spread, 1.05 * spread, 1);
    actor.blobMat.opacity = 0.28 / (1 + lift * 0.55);
  }

  private animateCandidate(actor: Actor, time: number): void {
    const excited = actor.travel !== null || actor.celebrateT > 0 || this.rallyActor === actor;
    const freq = excited ? 7.5 : 4.2;
    const amp = excited ? 0.52 : 0.34;
    actor.waveArm.rotation.z =
      -actor.waveSide * (0.12 + Math.sin(time * freq + actor.phase) * amp);
    actor.waveArm.rotation.x = Math.sin(time * 2.6 + actor.phase) * 0.14;
  }

  private waveFlag(flag: FlagRig, time: number): void {
    const pos = flag.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const bx = flag.base[i * 3];
      const by = flag.base[i * 3 + 1];
      const reach = Math.abs(bx) / flag.width;
      arr[i * 3 + 2] =
        Math.sin(bx * 4.2 - time * 7 + flag.phase) * 0.07 * reach +
        Math.sin(by * 5 + time * 5.2 + flag.phase) * 0.02 * reach;
    }
    pos.needsUpdate = true;
  }

  private updateDust(dt: number): void {
    const a = this.player;
    if (Math.abs(a.driveSpeed) > 2.4 && !a.travel) {
      const fwdX = Math.cos(a.yaw), fwdZ = -Math.sin(a.yaw);
      for (let n = 0; n < 3; n++) {
        const i = this.dustIdx; this.dustIdx = (this.dustIdx + 1) % 240;
        const side = (Math.random() - 0.5) * 0.9;
        this.dustPos.set([
          a.pos.x - fwdX * 1.5 + fwdZ * side, a.pos.y + 0.18, a.pos.z - fwdZ * 1.5 - fwdX * side,
        ], i * 3);
        this.dustVel.set([-fwdX * (0.6 + Math.random()), 0.5 + Math.random() * 0.7,
          -fwdZ * (0.6 + Math.random())], i * 3);
        this.dustLife[i] = 0.9 + Math.random() * 0.7;
      }
    }
    for (let i = 0; i < 240; i++) {
      if (this.dustLife[i] <= 0) { this.dustPos[i * 3 + 1] = -50; continue; }
      this.dustLife[i] -= dt;
      this.dustPos[i * 3] += this.dustVel[i * 3] * dt;
      this.dustPos[i * 3 + 1] += this.dustVel[i * 3 + 1] * dt;
      this.dustPos[i * 3 + 2] += this.dustVel[i * 3 + 2] * dt;
    }
    (this.dust.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  /* ---------------------------------------------------------------- */
  /* crowd                                                             */
  /* ---------------------------------------------------------------- */

  private layoutCrowd(count: number, partyColor: number): void {
    this.crowdCount = count;
    this.crowdBodies.count = count;
    this.crowdHeads.count = count;
    this.crowdArms.count = count;
    const rng = mulberry32(1234567 + count * 97 + partyColor);
    const cols = Math.max(4, Math.ceil(Math.sqrt(count) * 1.85));
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      this.crowdX[i] = (col - (cols - 1) / 2) * 0.37 + (rng() - 0.5) * 0.16;
      this.crowdZ[i] = 1.45 + row * 0.4 + (rng() - 0.5) * 0.16;
      this.crowdPhase[i] = rng() * Math.PI * 2;
      this.crowdScale[i] = 0.82 + rng() * 0.34;
      // ~40% party colours, the rest a Kenyan street palette
      if (rng() < 0.4) {
        this.tmpC.setHex(partyColor).offsetHSL(0, 0, (rng() - 0.5) * 0.14);
      } else {
        this.tmpC.setHex(CROWD_CLOTHES[Math.floor(rng() * CROWD_CLOTHES.length)]);
      }
      this.crowdBodies.setColorAt(i, this.tmpC);
      this.crowdArms.setColorAt(i, this.tmpC);
      this.crowdHeads.setColorAt(i,
        this.tmpC.setHex(SKIN_TONES[Math.floor(rng() * SKIN_TONES.length)]));
    }
    for (const m of [this.crowdBodies, this.crowdHeads, this.crowdArms]) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.updateCrowd(0);
  }

  private updateCrowd(time: number): void {
    const jumpAmp = 0.035 + this.crowdExcite * 0.075;
    for (let i = 0; i < this.crowdCount; i++) {
      const s = this.crowdScale[i];
      const jump = Math.abs(Math.sin(time * 3.1 + this.crowdPhase[i])) * jumpAmp;
      const sway = Math.sin(time * 1.7 + this.crowdPhase[i]) * 0.05;
      // body
      this.tmpQ.setFromEuler(this.tmpE.set(0, sway, sway * 0.6));
      this.tmpM.compose(
        this.tmpV.set(this.crowdX[i], 0.44 * s + jump, this.crowdZ[i]),
        this.tmpQ, this.tmpS.set(s, s, s));
      this.crowdBodies.setMatrixAt(i, this.tmpM);
      // head
      this.tmpM.compose(
        this.tmpV.set(this.crowdX[i], 0.92 * s + jump, this.crowdZ[i]),
        this.tmpQ, this.tmpS.set(s, s, s));
      this.crowdHeads.setMatrixAt(i, this.tmpM);
      // raised waving arm
      const wave = -0.55 + Math.sin(time * 5.4 + this.crowdPhase[i] * 2.3) * 0.5;
      this.tmpQ.setFromEuler(this.tmpE.set(0, 0, wave));
      this.tmpM.compose(
        this.tmpV.set(this.crowdX[i] + 0.17 * s, 0.68 * s + jump, this.crowdZ[i]),
        this.tmpQ, this.tmpS.set(s, s, s));
      this.crowdArms.setMatrixAt(i, this.tmpM);
    }
    this.crowdBodies.instanceMatrix.needsUpdate = true;
    this.crowdHeads.instanceMatrix.needsUpdate = true;
    this.crowdArms.instanceMatrix.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- */
  /* confetti                                                          */
  /* ---------------------------------------------------------------- */

  private updateConfetti(dt: number, time: number): void {
    let alive = 0;
    for (let i = 0; i < MAX_CONFETTI; i++) {
      if (this.confLife[i] <= 0) {
        this.tmpM.makeScale(0, 0, 0);
        this.confetti.setMatrixAt(i, this.tmpM);
        continue;
      }
      alive++;
      this.confLife[i] -= dt;
      const j = i * 3;
      this.confVel[j + 1] -= 5.6 * dt;
      const drag = 1 - 0.55 * dt;
      this.confVel[j] *= drag;
      this.confVel[j + 2] *= drag;
      this.confPos[j] += (this.confVel[j] + Math.sin(time * 6 + i) * 0.35) * dt;
      this.confPos[j + 1] += this.confVel[j + 1] * dt;
      this.confPos[j + 2] += this.confVel[j + 2] * dt;
      if (this.confPos[j + 1] < this.confettiFloorY) {
        this.confPos[j + 1] = this.confettiFloorY;
        this.confVel[j + 1] = 0;
        this.confRotVel[j] *= 0.8;
        this.confRotVel[j + 2] *= 0.8;
      }
      this.confRot[j] += this.confRotVel[j] * dt;
      this.confRot[j + 1] += this.confRotVel[j + 1] * dt;
      this.confRot[j + 2] += this.confRotVel[j + 2] * dt;
      const scale = clamp(this.confLife[i] / 0.45, 0, 1);
      this.tmpQ.setFromEuler(this.tmpE.set(
        this.confRot[j], this.confRot[j + 1], this.confRot[j + 2]));
      this.tmpM.compose(
        this.tmpV.set(this.confPos[j], this.confPos[j + 1], this.confPos[j + 2]),
        this.tmpQ, this.tmpS.set(scale, scale, scale));
      this.confetti.setMatrixAt(i, this.tmpM);
    }
    this.confetti.instanceMatrix.needsUpdate = true;
    if (alive === 0) {
      this.confettiActive = false;
      this.confetti.count = 0;
    }
  }
}
