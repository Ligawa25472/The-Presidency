/**
 * CampaignActors — the living cast of The Presidency.
 *
 * Player + rival candidates (low-poly, waving), their campaign buses,
 * an instanced rally crowd, stage / market-stall props, flags, confetti
 * and animated travel arcs. Everything static is merged into vertex-
 * coloured geometry and the crowd/confetti are instanced, so the whole
 * cast adds roughly 30 draw calls worst-case.
 *
 * Deliberately imperfect: seeded variation (never reshuffled per load)
 * makes crowd members differ in build, clothes, posture and tempo,
 * stalls/trees/shops differ in size and lean, buses carry mud, dust,
 * stickers and crooked posters, and flags fade and gust individually.
 * All of it lives inside the existing merged/instanced meshes.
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

/*
 * Handcrafted imperfection helpers. Everything below is deliberately
 * seeded (never Math.random at build time) so the scene looks the same
 * on every load — like a set somebody built once, by hand, slightly
 * crooked — instead of reshuffling like a procedural demo.
 */
/** A colour nudged in hue/lightness, as if mixed or faded by hand. */
function varyColor(hex: number, rng: () => number, amt = 0.05): number {
  return new THREE.Color(hex)
    .offsetHSL((rng() - 0.5) * amt * 0.6, (rng() - 0.5) * amt, (rng() - 0.5) * amt * 1.6)
    .getHex();
}
/** rng() centred on 0: jitter(rng, 0.1) -> roughly -0.05..+0.05. */
const jitter = (rng: () => number, amt: number) => (rng() - 0.5) * amt;
/** Pick from a list with a seeded rng. */
const pick = <T,>(rng: () => number, list: readonly T[]): T =>
  list[Math.floor(rng() * list.length) % list.length];

/* ------------------------------------------------------------------ */
/* palette                                                             */
/* ------------------------------------------------------------------ */

const GOLD = 0xc9a227;
const PLAYER_GREEN = 0x1f7a4d;
const RIVAL_RED = 0xb0232a;
const CREAM = 0xf4ead5;
const GLASS = 0x22384f;
const SKIN_TONES = [0x6b4429, 0x7d5133, 0x8a5a3b, 0x5d3a22, 0x96684a, 0x4e3018, 0xa4713f, 0x74452a];
// Street clothes, not a swatch card: brights next to washed-out and
// workaday tones, a couple of near-duplicates nobody would pick on purpose.
const CROWD_CLOTHES = [
  0xd97742, 0x2e7f86, 0xe3b505, 0x7a4a9e, 0x3f6fb5, 0xc94f6d, 0x4a9e57,
  0xe8e0cc, 0xb5522f, 0x274156, 0xd9c9a3, 0x8c2f39, 0x5b7553, 0xe0e4ea,
  0x2b2d42, 0xf2cc8f, 0x386641, 0x9d4edd, 0xbc6c25, 0x606c76,
];
const MUD_TONES = [0x6e5136, 0x7d5f3d, 0x5d432c, 0x8a6d47, 0x4f3826];
const WOOD_TONES = [0x7a5230, 0x86592f, 0x6f4a2a, 0x93653a, 0x5d3d22];
const LEAF_TONES = [0x3e6b34, 0x4a7d3e, 0x35602e, 0x557f3a, 0x2f5527, 0x6b8f3e];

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
  /** Per-flag cloth character: no two flags flap alike. */
  speed: number;
  amp: number;
  gust: number;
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
  /* Per-person character, packed so the crowd stays 3 instanced draws:
     width/height proportions, head size, resting lean, facing, how
     lively they are, their own bounce/sway tempo, and which arm (if
     either) they bother to raise, how high and how fast. */
  private readonly crowdWidth = new Float32Array(MAX_CROWD);
  private readonly crowdHead = new Float32Array(MAX_CROWD);
  private readonly crowdLean = new Float32Array(MAX_CROWD);
  private readonly crowdYaw = new Float32Array(MAX_CROWD);
  private readonly crowdEnergy = new Float32Array(MAX_CROWD);
  private readonly crowdTempo = new Float32Array(MAX_CROWD);
  private readonly crowdArmSide = new Float32Array(MAX_CROWD);
  private readonly crowdArmRaise = new Float32Array(MAX_CROWD);
  private readonly crowdArmLen = new Float32Array(MAX_CROWD);

  /* confetti (1 instanced draw call) */
  private readonly confetti: THREE.InstancedMesh;
  private confettiActive = false;
  private confettiFloorY = 0;
  private readonly confPos = new Float32Array(MAX_CONFETTI * 3);
  private readonly confVel = new Float32Array(MAX_CONFETTI * 3);
  private readonly confRot = new Float32Array(MAX_CONFETTI * 3);
  private readonly confRotVel = new Float32Array(MAX_CONFETTI * 3);
  private readonly confLife = new Float32Array(MAX_CONFETTI);
  private readonly confSize = new Float32Array(MAX_CONFETTI * 2); // w/h, hand-cut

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
    backdrop.position.set(0.02, 1.31, -1.02);
    backdrop.rotation.z = 0.008; // hung by eye, not by spirit level
    backdrop.rotation.y = -0.01;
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
      // hand-cut pieces: sizes and proportions all differ a little
      this.confSize[i * 2] = 0.65 + rng() * 0.8;
      this.confSize[i * 2 + 1] = 0.6 + rng() * 0.9;
      const tone = rng() < 0.12
        ? palette[Math.floor(rng() * palette.length)]
        : palette[i % palette.length];
      this.confetti.setColorAt(i,
        this.tmpC.setHex(varyColor(tone, rng, 0.08)));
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
      // Road shake is two uneven frequencies beating, not one clean
      // sine; parked, the idling engine still trembles faintly and
      // the body settles a touch lower on its springs.
      const road = clamp(spd / 6, 0, 1);
      const idle = actor.travel ? 0 : 0.16 + 0.1 * Math.sin(time * 0.7 + actor.phase);
      actor.bus.body.rotation.x = clamp(-actor.driveSteer * spd * 0.012, -0.09, 0.09)
        + (Math.sin(time * 13.7 + actor.phase) * 0.005
          + Math.sin(time * 8.3 + actor.phase * 2.1) * 0.004) * road
        + Math.sin(time * 23 + actor.phase) * 0.0012 * idle;
      actor.bus.body.rotation.z = clamp(actor.driveAccel * 0.012, -0.07, 0.07)
        + Math.sin(time * 9.1 + actor.phase) * 0.004 * road;
      actor.bus.body.position.y =
        (Math.abs(Math.sin(time * 11.3 + actor.phase)) * 0.015
          + Math.abs(Math.sin(time * 6.7 + actor.phase * 1.7)) * 0.008) * clamp(spd / 7, 0, 1)
        + Math.sin(time * 21 + actor.phase) * 0.0016 * idle
        - (actor.travel ? 0 : 0.006);
      actor.celebrateT = Math.max(0, actor.celebrateT - step);
      this.animateCandidate(actor, time);
      this.syncActor(actor, time);
    }
    this.player.bus.lightMat.emissiveIntensity =
      this.busLevel >= 1
        ? 1.3 + Math.sin(time * 6.3) * 0.45 + Math.sin(time * 17.7) * 0.12 : 0.4;
    this.rival.bus.lightMat.emissiveIntensity =
      1.1 + Math.sin(time * 5.4 + 2) * 0.38 + Math.sin(time * 14.9) * 0.1;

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
    // Seeded off the phase so each flag keeps its own character.
    const rng = mulberry32(7919 + Math.round(phase * 1000) + Math.round(width * 997));
    const geo = new THREE.PlaneGeometry(width, height, 10, 3);
    geo.translate((dir * width) / 2, 0, 0);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const droop = 0.02 + rng() * 0.05;        // cloth sags toward the fly end
    const fade = rng() * 0.09;                // sun has had some of them longer
    for (let i = 0; i < pos.count; i++) {
      const reach = Math.abs(pos.getX(i)) / width;
      // Sag + a slightly uneven hem, baked into the rest shape.
      pos.setY(i, pos.getY(i) - droop * reach * reach
        + (pos.getY(i) < -height * 0.49 ? jitter(rng, 0.012) : 0));
      const v = pos.getY(i) / height + 0.5; // 0 bottom .. 1 top
      const band = bands[clamp(Math.floor((1 - v) * bands.length), 0, bands.length - 1)];
      // Uneven dye / fading: brighter at the hoist, patchy elsewhere.
      this.tmpC.setHex(band).offsetHSL(
        jitter(rng, 0.008), -fade * reach, fade * 0.7 * reach + jitter(rng, 0.02));
      colors.set([this.tmpC.r, this.tmpC.g, this.tmpC.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geo, this.matFlag);
    const rig: FlagRig = {
      mesh, base: new Float32Array(pos.array), width, phase,
      speed: 5.6 + rng() * 3.4, amp: 0.05 + rng() * 0.045, gust: rng() * Math.PI * 2,
    };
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

    const rng = mulberry32(isPlayer ? 4242 : 9871);
    // legs + shoes: weight on one leg, toes not quite parallel, one
    // shoe scuffed pale at the toe from a long day of handshakes.
    for (const s of [-1, 1]) {
      const stance = s === waveSide ? 0.145 : 0.12;
      addPart(parts, box(0.17, 0.58, 0.2), varyColor(suitDark, rng, 0.03),
        { p: [s * stance, 0.29, s === waveSide ? 0.015 : -0.01], r: [0, s * 0.05, s * 0.02] });
      addPart(parts, box(0.18, 0.09, 0.31), 0x1a1a1e,
        { p: [s * stance, 0.045, 0.05 + (s === waveSide ? 0.02 : 0)], r: [0, s * (0.1 + rng() * 0.08), 0] });
      if (s === waveSide) {
        addPart(parts, box(0.13, 0.03, 0.05), 0x4a4038, { p: [s * stance, 0.075, 0.19], r: [0, s * 0.12, 0] });
      }
    }
    // hips, torso, shoulders
    addPart(parts, box(0.44, 0.2, 0.29), suit, { p: [0, 0.64, 0] });
    addPart(parts, cyl(0.23, 0.3, 0.64, 10), suit, { p: [0, 0.99, 0], s: [1, 1, 0.78] });
    addPart(parts, sph(0.27), suit, { p: [0, 1.28, 0], s: [1.28, 0.55, 0.78] });
    // shirt, tie, lapels, sash — tie a touch crooked, one lapel
    // sitting prouder than the other, pocket square not folded square.
    addPart(parts, box(0.2, 0.44, 0.05), 0xf7f3e8, { p: [0.005, 1.04, 0.2], r: [-0.06, 0, 0.015] });
    addPart(parts, box(0.07, 0.38, 0.03), isPlayer ? GOLD : 0x1d3557,
      { p: [0.012, 1.02, 0.235], r: [0, 0, isPlayer ? 0.045 : -0.06] });
    addPart(parts, box(0.075, 0.07, 0.035), isPlayer ? 0xb08a1e : 0x16283f,
      { p: [0, 1.24, 0.225], r: [0, 0, 0.08] }); // knot, pulled slightly off-centre
    for (const s of [-1, 1]) {
      addPart(parts, box(0.1, 0.34, 0.03), suitDark,
        { p: [s * 0.14, 1.12 + (s > 0 ? 0.012 : 0), 0.21], r: [0, 0, s * (s > 0 ? 0.39 : 0.31)] });
    }
    addPart(parts, box(0.09, 0.06, 0.02), sash,
      { p: [-waveSide * 0.19, 1.2, 0.215], r: [0, 0, -waveSide * 0.18] }); // pocket square
    addPart(parts, box(0.14, 0.82, 0.035), varyColor(sash, rng, 0.04),
      { p: [0, 1.0, 0.255], r: [0, 0, 0.72 + jitter(rng, 0.05)] });
    addPart(parts, sph(0.07), sash, { p: [0.24, 0.72, 0.24], s: [1, 0.88, 0.8] }); // sash rosette
    // head, hair, ears, nose
    addPart(parts, cyl(0.08, 0.09, 0.14, 8), skin, { p: [0, 1.4, 0] });
    addPart(parts, sph(0.215), skin, { p: [0, 1.6, 0], s: [0.95, 1.08, 0.98] });
    addPart(parts, sph(0.22), 0x171310,
      { p: [isPlayer ? 0.012 : -0.015, 1.69, -0.04], s: [0.98, 0.72, 1], r: [0, 0, isPlayer ? 0.03 : -0.04] });
    for (const s of [-1, 1]) {
      addPart(parts, sph(0.05), skin, { p: [s * 0.2, 1.6 + (s > 0 ? 0.008 : 0), 0] });
    }
    addPart(parts, cone(0.04, 0.1, 6), skin, { p: [0, 1.57, 0.22], r: [Math.PI / 2, 0, 0] });
    // resting arm (opposite the waving one), elbow not quite straight,
    // cuff showing a sliver more on this side than the other
    const rest = -waveSide;
    addPart(parts, cyl(0.065, 0.075, 0.54, 8), suit,
      { p: [rest * 0.41, 0.98, 0.01], r: [0.06, 0, rest * (isPlayer ? 0.31 : 0.24)] });
    addPart(parts, cyl(0.07, 0.07, 0.07, 8), 0xf7f3e8, { p: [rest * 0.475, 0.73, 0.03], r: [0, 0, rest * 0.3] });
    addPart(parts, sph(0.085), skin, { p: [rest * 0.49, 0.65, 0.04], s: [0.9, 1.1, 0.95] });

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
      addPart(parts, box(0.06, 0.52, 0.46), sd > 0 ? GLASS : 0x273e55,
        { p: [1.44, 1.34, sd * 0.26], r: [0, 0, -0.16] });
      // wipers parked at whatever angle they last stopped at
      addPart(parts, box(0.03, 0.4, 0.035), 0x1a1a1e,
        { p: [1.5, 1.3, sd * 0.24], r: [0, 0, sd > 0 ? -0.42 : -0.63] });
    }
    addPart(parts, box(0.07, 0.54, 0.07), CREAM, { p: [1.45, 1.34, 0], r: [0, 0, -0.16] });
    addPart(parts, box(0.05, 0.16, 0.78), 0x14181f, { p: [1.47, 1.66, 0] });       // destination board
    for (let i = 0; i < 7; i++) addPart(parts, box(0.02, 0.07, 0.07), 0xffd94d, { p: [1.5, 1.66, -0.3 + i * 0.1] });
    const busRng = mulberry32(isPlayer ? 13579 : 24680);
    // side windows: 6 framed panes per side + driver window. No two
    // panes catch the light alike: some curtained, one slid open,
    // one replaced with slightly wrong-tinted glass after a stone.
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const wx = -1.08 + i * 0.42;
        const roll = busRng();
        const glass = roll < 0.14 ? 0x2e4a63 : roll < 0.24 ? 0x1a2c3e : GLASS;
        addPart(parts, box(0.34, 0.36, 0.04), glass, { p: [wx, 1.37, sd * 0.56] });
        addPart(parts, box(0.36, 0.045, 0.045), 0x8a8a90, { p: [wx, 1.17, sd * 0.56] });
        if (roll >= 0.24 && roll < 0.46) {
          // curtain pulled across part-way, hanging a little crooked
          const cw = 0.12 + busRng() * 0.16;
          addPart(parts, box(cw, 0.34, 0.045), pick(busRng, [0xe8ddc4, 0xd9c9a3, 0xcbb489]),
            { p: [wx - 0.17 + cw / 2, 1.37, sd * 0.565], r: [0, 0, jitter(busRng, 0.05)] });
        } else if (roll < 0.14) {
          addPart(parts, box(0.3, 0.05, 0.05), 0x141c26, { p: [wx, 1.52, sd * 0.565] }); // slid open
        }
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
      // mirrors on arms — the offside one droops a fraction, as they do
      const droop = sd < 0 ? (isPlayer ? 0.05 : -0.03) : 0;
      addPart(parts, box(0.3, 0.04, 0.04), 0x2b2b30, { p: [1.42, 1.52 - droop / 2, sd * 0.66], r: [sd * droop, 0, 0] });
      addPart(parts, box(0.05, 0.26, 0.15), 0x2b2b30, { p: [1.52, 1.4 - droop, sd * 0.78], r: [sd * droop * 1.6, 0, 0] });
      addPart(parts, box(0.02, 0.22, 0.12), 0xbfe3ff, { p: [1.5, 1.4 - droop, sd * 0.78], r: [sd * droop * 1.6, 0, 0] });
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
    addPart(parts, box(0.03, 0.13, 0.42), 0xf2efe4, { p: [1.58, 0.36, 0.01], r: [0.03, 0, 0] }); // plates,
    addPart(parts, box(0.03, 0.13, 0.42), 0xe9e4d2, { p: [-1.58, 0.355, -0.015], r: [-0.05, 0, 0] }); // never quite straight
    addPart(parts, box(0.5, 0.5, 0.04), GLASS, { p: [-1.46, 1.32, 0] });           // rear window
    addPart(parts, cyl(0.05, 0.05, 0.34, 8), 0x55555e, { p: [-1.5, 0.24, -0.36], r: [0, 0, Math.PI / 2] }); // exhaust
    // roof speakers (twin megaphones) + flag pole
    addPart(parts, box(0.52, 0.16, 0.56), 0x2b2b30, { p: [0.62, 1.72, 0] });
    for (const sd of [-1, 1]) {
      addPart(parts, cone(0.21, 0.38, 12), party,
        { p: [0.62, 1.82, sd * 0.46], r: [sd > 0 ? -Math.PI / 2 : Math.PI / 2, 0, 0] });
      addPart(parts, cyl(0.05, 0.05, 0.18, 8), 0x2b2b30, { p: [0.62, 1.82, sd * 0.23], r: [Math.PI / 2, 0, 0] });
    }
    // flag pole leaning a degree or two off true (flag sits on it below)
    addPart(parts, cyl(0.025, 0.025, 0.9, 6), 0x8a8a90,
      { p: [-1.28, 2.02, 0], r: [isPlayer ? 0.02 : -0.03, 0, isPlayer ? -0.025 : 0.04] });
    addPart(parts, sph(0.045), GOLD, { p: [-1.28 + (isPlayer ? -0.02 : 0.035), 2.48, 0] });

    /* ---- wear: this bus has actually been on Kenyan roads ---- */
    // Dust film along the skirt and lower panels, heavier at the back.
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const dx = -1.35 + i * 0.33 + jitter(busRng, 0.08);
        addPart(parts, box(0.3 + busRng() * 0.14, 0.1 + busRng() * 0.16, 0.015),
          varyColor(pick(busRng, MUD_TONES), busRng, 0.06),
          { p: [dx, 0.3 + busRng() * 0.14, sd * 0.563], r: [0, 0, jitter(busRng, 0.06)] });
      }
      // Mud thrown up behind each wheel, thinning as it climbs.
      for (const wx of [0.95, -0.95]) {
        for (let i = 0; i < 14; i++) {
          const t = busRng();
          const r = 0.02 + busRng() * 0.05 * (1 - t * 0.6);
          addPart(parts, sph(r), varyColor(pick(busRng, MUD_TONES), busRng, 0.05), {
            p: [wx - 0.3 - t * 0.75 + jitter(busRng, 0.12),
              0.16 + t * 0.5 + jitter(busRng, 0.1), sd * 0.565],
            s: [1 + busRng() * 0.9, 0.7 + busRng() * 0.6, 0.28],
            r: [0, 0, jitter(busRng, 0.8)],
          });
        }
      }
      // Stickers and hand-painted touches, stuck on by eye: a party
      // roundel, a faded rectangle where an old one peeled off, a
      // small flag stripe near the door. All slightly crooked.
      addPart(parts, cyl(0.09, 0.09, 0.015, 12), varyColor(GOLD, busRng, 0.05),
        { p: [-1.28, 0.92, sd * 0.565], r: [Math.PI / 2, 0, jitter(busRng, 0.2)] });
      addPart(parts, box(0.34, 0.2, 0.012), varyColor(0xe8e0cc, busRng, 0.04),
        { p: [0.62, 0.66, sd * 0.565], r: [0, 0, jitter(busRng, 0.09)] }); // ghost of an old poster
      for (let i = 0; i < 3; i++) {
        addPart(parts, box(0.16, 0.035, 0.012),
          [0x1a1a1e, RIVAL_RED, PLAYER_GREEN][i],
          { p: [1.32, 0.98 - i * 0.045, sd * 0.565], r: [0, 0, jitter(busRng, 0.05)] });
      }
      // Scuffs and a touched-up scratch on the lower body.
      for (let i = 0; i < 4; i++) {
        addPart(parts, box(0.14 + busRng() * 0.3, 0.018, 0.012),
          varyColor(partyDark, busRng, 0.1),
          { p: [-1.1 + busRng() * 2.2, 0.52 + busRng() * 0.4, sd * 0.566],
            r: [0, 0, jitter(busRng, 0.35)] });
      }
    }
    // Rear: dustier still, exhaust soot, a crooked plate, one
    // sticker half-peeled and curling away from the panel.
    for (let i = 0; i < 10; i++) {
      addPart(parts, sph(0.03 + busRng() * 0.06), varyColor(pick(busRng, MUD_TONES), busRng, 0.05), {
        p: [-1.465, 0.25 + busRng() * 0.65, jitter(busRng, 0.85)],
        s: [0.3, 0.8, 1.1], r: [jitter(busRng, 0.6), 0, 0],
      });
    }
    addPart(parts, box(0.02, 0.16, 0.3), 0x2e2a26, { p: [-1.47, 0.3, -0.36], r: [0, 0, 0.1] }); // soot
    addPart(parts, box(0.015, 0.14, 0.2), GOLD,
      { p: [-1.47, 1.02, 0.3], r: [0.35, 0.15, 0.12] }); // peeling sticker
    // Roof: dust settled around the AC pod, a strapped spare bundle.
    addPart(parts, box(1.1, 0.02, 0.8), 0xcbb489, { p: [-0.35, 1.675, 0.02], r: [0, 0.03, 0] });
    addPart(parts, box(0.55, 0.16, 0.4), varyColor(0x386641, busRng, 0.05),
      { p: [0.15, 1.75, -0.18], r: [0, 0.07, 0.02] }); // tarpaulin bundle
    addPart(parts, box(0.57, 0.03, 0.06), 0x3a3a40, { p: [0.15, 1.8, -0.18], r: [0, 0.07, 0] }); // strap

    const group = new THREE.Group();
    const body = new THREE.Group();
    body.add(this.mergeMesh(parts));
    group.add(body);

    // Candidate poster on both sides: sign-written, not printed —
    // brushy ground, lettering a degree off level, tape at the
    // corners, sun-fade and road dust worked into the paint.
    const poster = (() => {
      const rng = mulberry32(isPlayer ? 5150 : 6260);
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 160;
      const g = cv.getContext('2d')!;
      g.fillStyle = isPlayer ? '#1f7a4d' : '#b0232a'; g.fillRect(0, 0, 512, 160);
      // uneven brush passes over the ground colour
      for (let i = 0; i < 26; i++) {
        g.fillStyle = `rgba(${isPlayer ? '18,84,50' : '126,26,32'},${0.1 + rng() * 0.16})`;
        g.fillRect(rng() * 512 - 40, rng() * 160, 90 + rng() * 190, 5 + rng() * 13);
      }
      // gold band with a hand-ruled top edge that wanders
      g.fillStyle = '#c9a227'; g.beginPath(); g.moveTo(0, 160); g.lineTo(0, 130);
      for (let x = 0; x <= 512; x += 64) g.lineTo(x, 127 + rng() * 5);
      g.lineTo(512, 160); g.closePath(); g.fill();
      g.beginPath(); g.arc(82, 62, 42, 0, 7); g.fillStyle = isPlayer ? '#8a5a3b' : '#6b4429'; g.fill();
      g.fillStyle = '#171310'; g.beginPath(); g.arc(84, 43, 42, Math.PI, 7); g.fill();
      g.fillStyle = isPlayer ? '#1d3557' : '#7e1a20'; g.fillRect(38, 104, 88, 56);
      g.strokeStyle = '#c9a227'; g.lineWidth = 16;
      g.beginPath(); g.moveTo(44, 104); g.lineTo(122, 158); g.stroke();
      // lettering set by eye: whole block tilted, baseline imperfect
      g.save(); g.translate(150, 92); g.rotate(isPlayer ? -0.012 : 0.016);
      g.fillStyle = '#ffffff'; g.font = '900 74px Archivo, system-ui, sans-serif';
      g.fillText(isPlayer ? 'VOTE YOU' : 'RIVAL', 0, 0);
      g.font = '800 34px Archivo, system-ui, sans-serif'; g.fillStyle = '#ffe9a8';
      g.fillText(isPlayer ? 'PRESIDENT 2027' : 'WATCH OUT!', 2, 40);
      g.restore();
      // sun-fade streaks, dust speckle, a scratch through the paint
      for (let i = 0; i < 7; i++) {
        g.fillStyle = `rgba(244,234,213,${0.05 + rng() * 0.09})`;
        g.fillRect(rng() * 512, 0, 14 + rng() * 46, 160);
      }
      for (let i = 0; i < 130; i++) {
        g.fillStyle = `rgba(110,81,54,${0.12 + rng() * 0.3})`;
        g.beginPath(); g.arc(rng() * 512, 96 + rng() * 64, 0.6 + rng() * 2.1, 0, 7); g.fill();
      }
      g.strokeStyle = 'rgba(232,224,204,0.55)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(300 + rng() * 80, 118); g.lineTo(392 + rng() * 70, 104 + rng() * 14); g.stroke();
      // tape holding the corners down, none of it square
      g.fillStyle = 'rgba(233,222,190,0.75)';
      for (const [tx, ty, ta] of [[8, 4, 0.5], [478, 2, -0.4], [10, 140, -0.45], [476, 142, 0.55]] as const) {
        g.save(); g.translate(tx, ty); g.rotate(ta + jitter(rng, 0.25));
        g.fillRect(-17, -6, 34, 12); g.restore();
      }
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })();
    for (const sd of [-1, 1]) {
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.48),
        new THREE.MeshStandardMaterial({ map: poster, roughness: 0.72 }));
      // pasted on by hand: a hair out of level, differently each side
      pm.position.set(-0.35 + (sd > 0 ? 0.012 : -0.018), 0.84 + (sd > 0 ? 0.006 : -0.01), sd * 0.575);
      pm.rotation.z = sd > 0 ? 0.008 : -0.011;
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
        // One tyre is a dustier replacement, hubs are grubby to
        // different degrees, and a lug nut or two has gone missing.
        const worn = wx < 0 && sd > 0;
        addPart(wp, cyl(0.27, 0.27, 0.19, 18), worn ? 0x2a2723 : 0x17171b, { r: [Math.PI / 2, 0, 0] }); // tyre
        addPart(wp, cyl(0.275, 0.275, 0.1, 18), worn ? 0x37312a : 0x232328, { r: [Math.PI / 2, 0, 0] }); // tread band
        addPart(wp, cyl(0.15, 0.15, 0.21, 14), varyColor(0xb9b9c0, busRng, 0.06), { r: [Math.PI / 2, 0, 0] }); // hub
        addPart(wp, cyl(0.06, 0.06, 0.24, 10), party, { r: [Math.PI / 2, 0, 0] });          // centre cap
        const spokePhase = busRng() * Math.PI; // wheels never line up
        for (let i = 0; i < 5; i++) {
          const a = spokePhase + (i / 5) * Math.PI * 2;
          addPart(wp, box(0.2, 0.055, 0.22), 0x8a8a90,
            { p: [Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0], r: [0, 0, a] });            // spokes
          if (!(worn && i === 2)) {
            addPart(wp, sph(0.028), 0x3a3a40,
              { p: [Math.cos(a) * 0.1, Math.sin(a) * 0.1, sd * 0.11] });                    // lug nuts
          }
        }
        for (let i = 0; i < 6; i++) { // mud caked on the sidewall
          const a = busRng() * Math.PI * 2;
          addPart(wp, sph(0.02 + busRng() * 0.035), pick(busRng, MUD_TONES), {
            p: [Math.cos(a) * 0.22, Math.sin(a) * 0.22, sd * 0.09], s: [1, 1, 0.4],
          });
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

  /** Stage, stalls, speakers, podium, trees, shops, ground mat — one mesh. */
  private buildRallyProps(): THREE.Mesh {
    const parts: THREE.BufferGeometry[] = [];
    const rng = mulberry32(20271226);
    const wood = 0x7a5230;
    const woodDark = 0x5d3d22;

    // sandy ground mat under stage + crowd, worn in patches where
    // feet have scuffed it and darker where a jerrycan spilled
    addPart(parts, new THREE.CircleGeometry(4.4, 28), 0xcbb489,
      { p: [0, 0.02, 1.1], r: [-Math.PI / 2, 0, 0.04], s: [1.15, 0.78, 1] });
    for (let i = 0; i < 16; i++) {
      const px = jitter(rng, 6.4);
      addPart(parts, new THREE.CircleGeometry(0.22 + rng() * 0.5, 9),
        varyColor(pick(rng, [0xbfa678, 0xd8c49a, 0xa98f63, 0xc2a878]), rng, 0.04),
        { p: [px, 0.025 + i * 0.0004, 0.4 + rng() * 2.6],
          r: [-Math.PI / 2, 0, rng() * 3], s: [1, 0.55 + rng() * 0.5, 1] });
    }
    // stage platform: individual planks, each a shade off its
    // neighbour and a hair out of level, over a plain base
    addPart(parts, box(3.5, 0.34, 1.9), woodDark, { p: [0, 0.17, -0.15] });
    for (let i = 0; i < 8; i++) {
      addPart(parts, box(3.48, 0.05, 0.215), varyColor(pick(rng, WOOD_TONES), rng, 0.05),
        { p: [jitter(rng, 0.03), 0.365 + jitter(rng, 0.008), -1.0 + i * 0.235],
          r: [jitter(rng, 0.012), jitter(rng, 0.01), jitter(rng, 0.008)] });
    }
    // gold front trim in hand-painted lengths, not one perfect strip
    for (let i = 0; i < 5; i++) {
      addPart(parts, box(0.72, 0.1, 0.05), varyColor(GOLD, rng, 0.06),
        { p: [-1.42 + i * 0.71, 0.33 + jitter(rng, 0.014), 0.82], r: [0, 0, jitter(rng, 0.03)] });
    }
    addPart(parts, box(3.52, 0.34, 0.04), woodDark, { p: [0, 0.17, 0.81] });
    for (let i = 0; i < 3; i++) {
      addPart(parts, box(0.7 - i * 0.04, 0.13, 0.34), varyColor(woodDark, rng, 0.05),
        { p: [2.05 + jitter(rng, 0.04), 0.07 + i * 0.13, 0.55 - i * 0.3], r: [0, jitter(rng, 0.06), 0] });
    }
    // a crate and a coiled cable left at the side of the stage
    addPart(parts, box(0.44, 0.36, 0.44), varyColor(0x9a6b40, rng, 0.05),
      { p: [-2.05, 0.18, 0.62], r: [0, 0.28, 0] });
    addPart(parts, new THREE.TorusGeometry(0.2, 0.035, 6, 16), 0x232328,
      { p: [1.95, 0.05, -0.72], r: [Math.PI / 2, 0, 0.4] });
    // backdrop inner panel + frame poles (party panel is separate);
    // the cream panel is patched and its gold band sags in the middle
    addPart(parts, box(3.3, 1.6, 0.05), 0xefe3c8, { p: [0.015, 1.32, -0.94], r: [0, 0, 0.006] });
    for (let i = 0; i < 4; i++) {
      addPart(parts, box(0.68, 0.34, 0.03), varyColor(GOLD, rng, 0.07),
        { p: [-1.0 + i * 0.67, 1.86 - Math.sin((i + 0.5) / 4 * Math.PI) * 0.035, -0.9],
          r: [0, 0, (i - 1.5) * 0.045] });
    }
    addPart(parts, box(0.5, 0.42, 0.02), 0xe2d3ae, { p: [-1.28, 0.92, -0.905], r: [0, 0, 0.05] }); // patch
    for (const s of [-1, 1]) {
      addPart(parts, cyl(0.04, 0.04, s < 0 ? 2.5 : 2.44, 6), 0x8a8a90,
        { p: [s * 1.9, 1.25, -1.05], r: [0, 0, s * 0.012] });
      addPart(parts, cyl(0.04, 0.04, s < 0 ? 2.6 : 2.52, 6), 0x7e7e86,
        { p: [s * 2.65, 1.3, 0.6], r: [s * 0.014, 0, -s * 0.01] });
    }
    // podium + microphone, set down not-quite-square to the stage
    addPart(parts, box(0.52, 0.95, 0.42), varyColor(woodDark, rng, 0.04),
      { p: [0.68, 0.86, 0.28], r: [0, -0.06, 0] });
    addPart(parts, box(0.62, 0.07, 0.5), wood, { p: [0.68, 1.36, 0.28], r: [0.12, -0.06, 0.01] });
    addPart(parts, box(0.3, 0.02, 0.22), 0xf7f3e8, { p: [0.66, 1.41, 0.3], r: [0.12, 0.14, 0] }); // speech notes
    addPart(parts, cyl(0.015, 0.015, 0.42, 5), 0x2b2b30,
      { p: [0.6, 1.58, 0.22], r: [0.5, 0, 0.25] });
    addPart(parts, sph(0.055), 0x2b2b30, { p: [0.55, 1.76, 0.13] });
    // speaker stacks flanking the stage: one taller, one toed in,
    // both scuffed, the right-hand one propped on a crate
    for (const s of [-1, 1]) {
      const tall = s < 0 ? 1.15 : 1.02;
      const baseY = s < 0 ? 0 : 0.14;
      if (s > 0) {
        addPart(parts, box(0.62, 0.16, 0.52), varyColor(0x9a6b40, rng, 0.05),
          { p: [s * 2.22, 0.07, -0.42], r: [0, 0.09, 0] });
      }
      addPart(parts, box(0.58, tall, 0.48), varyColor(0x232328, rng, 0.05),
        { p: [s * 2.2, baseY + tall / 2, -0.45], r: [0, s * (s < 0 ? 0.05 : -0.13), s * 0.008] });
      addPart(parts, cyl(0.19, 0.19, 0.06, 14), 0x4a4a52,
        { p: [s * 2.2, baseY + 0.42, -0.19], r: [Math.PI / 2, 0, 0] });
      addPart(parts, cyl(0.12, 0.12, 0.06, 12), s < 0 ? 0x4a4a52 : 0x3c3c44,
        { p: [s * 2.2, baseY + tall - 0.27, -0.19], r: [Math.PI / 2, 0, 0] });
      addPart(parts, sph(0.05), GOLD, { p: [s * 2.2, baseY + tall + 0.05, -0.45] });
      for (let i = 0; i < 3; i++) { // scuffed corners
        addPart(parts, box(0.1 + rng() * 0.14, 0.03, 0.02), 0x5a5a62,
          { p: [s * 2.2 + jitter(rng, 0.36), baseY + 0.15 + rng() * (tall - 0.3), -0.2],
            r: [0, 0, jitter(rng, 0.5)] });
      }
    }
    // flag poles behind the backdrop: dug in by hand, so heights and
    // lean wander (buildStageFlags matches these tops approximately)
    for (let i = 0; i < 6; i++) {
      const h = 2.78 + ((i * 37) % 5) * 0.07;
      addPart(parts, cyl(0.03, 0.035, h, 6), varyColor(0x8a8a90, rng, 0.04),
        { p: [-2.6 + i * 1.04 + jitter(rng, 0.05), h / 2, -1.45 + jitter(rng, 0.05)],
          r: [jitter(rng, 0.03), 0, jitter(rng, 0.035)] });
    }
    // market stalls either side, angled toward the crowd — different
    // sizes, cloths and stock, because different people run them
    this.addStall(parts, -3.75, 1.2, 0.52, 0xd97742, 111);
    this.addStall(parts, 3.62, 1.05, -0.44, 0x2e7f86, 222);
    // small shops behind the stalls, the way a rally ground is
    // usually somebody's trading centre the rest of the week
    this.addShop(parts, -4.85, -1.85, 0.32, 1.5, 1.25, 0xe3d3ae, 0x9c4a2f, 444);
    this.addShop(parts, 5.0, -2.0, -0.24, 1.15, 1.02, 0xd8c9a3, 0x6b7f7a, 555);
    // acacia trees: no mirrored pair — lean, canopy and size all differ
    this.addTree(parts, -4.75, -0.85, 1.0, 0.16, 777);
    this.addTree(parts, 4.35, -1.35, 0.82, -0.1, 888);
    this.addTree(parts, -3.35, -2.15, 0.66, 0.07, 999);
    return this.mergeMesh(parts);
  }

  /** One acacia: leaning trunk, a branch or two, lopsided flat canopy. */
  private addTree(
    parts: THREE.BufferGeometry[], x: number, z: number,
    scale: number, lean: number, seed: number,
  ): void {
    const rng = mulberry32(seed);
    const trunkH = 1.7 * scale;
    addPart(parts, cyl(0.08 * scale, 0.17 * scale, trunkH, 7),
      varyColor(0x5d3d22, rng, 0.06),
      { p: [x, trunkH / 2, z], r: [jitter(rng, 0.05), 0, lean] });
    const topX = x - Math.sin(lean) * trunkH;
    for (let i = 0; i < 2; i++) { // branches reaching into the canopy
      const dir = i === 0 ? 1 : -1;
      addPart(parts, cyl(0.03 * scale, 0.055 * scale, 0.85 * scale, 6),
        varyColor(0x5d3d22, rng, 0.06),
        { p: [topX + dir * 0.3 * scale, trunkH + 0.18 * scale, z + jitter(rng, 0.2)],
          r: [jitter(rng, 0.3), 0, dir * (0.75 + rng() * 0.3)] });
    }
    const blobs = 3 + Math.floor(rng() * 2);
    for (let i = 0; i < blobs; i++) {
      const r = (0.55 + rng() * 0.55) * scale;
      addPart(parts, sph(r), varyColor(pick(rng, LEAF_TONES), rng, 0.05), {
        p: [topX + jitter(rng, 1.15 * scale), trunkH + (0.22 + rng() * 0.3) * scale,
          z + jitter(rng, 0.6 * scale)],
        s: [1.15 + rng() * 0.35, 0.32 + rng() * 0.14, 0.95 + rng() * 0.3],
        r: [jitter(rng, 0.1), rng() * 3, jitter(rng, 0.1)],
      });
    }
  }

  /** A small trading-centre shop: plaster walls, corrugated roof. */
  private addShop(
    parts: THREE.BufferGeometry[], x: number, z: number, rotY: number,
    w: number, h: number, wall: number, roof: number, seed: number,
  ): void {
    const rng = mulberry32(seed);
    const parent = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    addPart(parts, box(w, h, 0.95), varyColor(wall, rng, 0.04), { p: [0, h / 2, 0], parent });
    // plaster patches and a painted band along the bottom, scuffed
    addPart(parts, box(w * 0.4, h * 0.34, 0.02), varyColor(wall, rng, 0.12),
      { p: [jitter(rng, w * 0.5), h * (0.35 + rng() * 0.3), 0.485], r: [0, 0, jitter(rng, 0.04)], parent });
    addPart(parts, box(w, 0.16, 0.02), varyColor(roof, rng, 0.08), { p: [0, 0.09, 0.485], parent });
    // corrugated roof: ridged strips, one sheet a different age
    const sheets = 6;
    for (let i = 0; i < sheets; i++) {
      addPart(parts, box(w / sheets + 0.03, 0.045, 1.2),
        i === 2 ? 0x9aa0a4 : varyColor(roof, rng, 0.07),
        { p: [-w / 2 + (i + 0.5) * (w / sheets), h + 0.1 + (i % 2) * 0.012, 0.02],
          r: [0.14, 0, jitter(rng, 0.015)], parent });
    }
    // sign board, painted blank-bright and hung crooked
    addPart(parts, box(w * 0.72, 0.24, 0.04), varyColor(pick(rng, [0x2e7f86, 0xd97742, 0xe3b505]), rng, 0.05),
      { p: [jitter(rng, 0.1), h - 0.18, 0.52], r: [0, 0, jitter(rng, 0.045)], parent });
    // door ajar + window with one shutter hanging loose
    addPart(parts, box(0.34, h * 0.66, 0.04), varyColor(0x5d3d22, rng, 0.05),
      { p: [-w * 0.28, h * 0.34, 0.49], r: [0, 0.14, 0], parent });
    addPart(parts, box(0.4, 0.42, 0.04), 0x22384f, { p: [w * 0.26, h * 0.58, 0.49], parent });
    addPart(parts, box(0.2, 0.44, 0.03), varyColor(roof, rng, 0.06),
      { p: [w * 0.26 + 0.3, h * 0.56, 0.5], r: [0, 0, 0.09], parent });
    // crates and a jerrycan by the door
    addPart(parts, box(0.36, 0.3, 0.36), varyColor(0x9a6b40, rng, 0.06),
      { p: [w * 0.42, 0.15, 0.62], r: [0, rng() * 0.6, 0], parent });
    addPart(parts, box(0.2, 0.3, 0.14), 0xe3b505,
      { p: [-w * 0.05, 0.15, 0.6], r: [0, jitter(rng, 0.5), 0], parent });
  }

  private addStall(
    parts: THREE.BufferGeometry[], x: number, z: number, rotY: number,
    cloth: number, seed: number,
  ): void {
    const rng = mulberry32(seed);
    const w = 1.35 + rng() * 0.45;            // no two stalls the same width
    const counterH = 0.66 + rng() * 0.16;
    const canopyH = counterH + 0.78 + rng() * 0.22;
    const parent = new THREE.Matrix4().compose(
      new THREE.Vector3(x, 0, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    const wood = pick(rng, WOOD_TONES);
    addPart(parts, box(w, counterH, 0.72), varyColor(wood, rng, 0.05),
      { p: [0, counterH / 2, 0], parent });
    // front cloth hung crooked, hem uneven, one corner tucked up
    addPart(parts, box(w + 0.02, 0.5, 0.04), varyColor(cloth, rng, 0.06),
      { p: [jitter(rng, 0.04), counterH - 0.3, 0.38], r: [0, 0, jitter(rng, 0.045)], parent });
    addPart(parts, box(0.3, 0.2, 0.045), varyColor(cloth, rng, 0.1),
      { p: [w / 2 - 0.16, counterH - 0.16, 0.385], r: [0.3, 0, 0.22], parent });
    addPart(parts, box(w + 0.1, 0.07, 0.85), varyColor(0x9a6b40, rng, 0.05),
      { p: [jitter(rng, 0.04), counterH + 0.04, 0], r: [jitter(rng, 0.02), jitter(rng, 0.03), jitter(rng, 0.015)], parent });
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const poleH = canopyH + jitter(rng, 0.12); // poles cut by eye
        addPart(parts, cyl(0.032, 0.04, poleH, 6), varyColor(wood, rng, 0.06),
          { p: [sx * (w / 2 - 0.04), poleH / 2, sz * 0.4],
            r: [jitter(rng, 0.045), 0, jitter(rng, 0.045)], parent });
      }
    }
    // awning: striped canvas strips, each sagging/tilting its own
    // way, one strip patched with a different cloth entirely
    const strips = 4 + Math.floor(rng() * 3);
    const patchStrip = Math.floor(rng() * strips);
    for (let i = 0; i < strips; i++) {
      const sw = (w + 0.34) / strips;
      const tone = i === patchStrip
        ? pick(rng, CROWD_CLOTHES)
        : i % 2 ? varyColor(CREAM, rng, 0.05) : varyColor(cloth, rng, 0.06);
      addPart(parts, box(sw + 0.02, 0.05, 1.02 + rng() * 0.14), tone, {
        p: [-(w + 0.34) / 2 + (i + 0.5) * sw, canopyH + jitter(rng, 0.045), jitter(rng, 0.05)],
        r: [0.13 + rng() * 0.1, jitter(rng, 0.03), jitter(rng, 0.05)],
        parent,
      });
    }
    // crates stacked however they landed, a sack slumped beside them
    const crateSide = rng() < 0.5 ? 1 : -1;
    const crates = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < crates; i++) {
      const cs = 0.34 + rng() * 0.14;
      addPart(parts, box(cs, cs * 0.82, cs), varyColor(pick(rng, WOOD_TONES), rng, 0.07), {
        p: [crateSide * (w / 2 + 0.3) + jitter(rng, 0.1), cs * 0.41 + i * cs * 0.8,
          0.22 + jitter(rng, 0.16)],
        r: [jitter(rng, 0.05), rng() * 0.7, jitter(rng, 0.05)],
        parent,
      });
    }
    addPart(parts, sph(0.24), varyColor(0xb8a888, rng, 0.06),
      { p: [-crateSide * (w / 2 + 0.22), 0.17, 0.3], s: [1, 0.78, 0.9], r: [0, rng() * 3, 0.08], parent });
    // produce in heaps, not a grid: clustered, sizes and ripeness vary,
    // and whatever this stall sells is mostly one thing
    const produce = [0xe8862e, 0x7ab648, 0xc94f3d, 0xe3b505, 0x8a5a3b];
    const main = pick(rng, produce);
    const heaps = 2 + Math.floor(rng() * 3);
    for (let heap = 0; heap < heaps; heap++) {
      const hx = -w / 2 + 0.28 + (heap / Math.max(1, heaps - 1)) * (w - 0.56) + jitter(rng, 0.1);
      const hz = jitter(rng, 0.3);
      const tone = heap === 0 ? main : pick(rng, produce);
      const n = 5 + Math.floor(rng() * 6);
      for (let i = 0; i < n; i++) {
        const layer = i > n * 0.65 ? 1 : 0;
        addPart(parts, sph(0.065 + rng() * 0.045), varyColor(tone, rng, 0.09), {
          p: [hx + jitter(rng, 0.3 - layer * 0.14),
            counterH + 0.13 + layer * 0.11 + jitter(rng, 0.03),
            hz + jitter(rng, 0.26 - layer * 0.1)],
          s: [1, 0.85 + rng() * 0.3, 1],
          parent,
        });
      }
    }
    // a weighing scale / tin left on the counter corner
    addPart(parts, cyl(0.09, 0.11, 0.05, 10), 0x8a8a90,
      { p: [w / 2 - 0.18, counterH + 0.1, 0.28], r: [jitter(rng, 0.06), 0, jitter(rng, 0.06)], parent });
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
    const rng = mulberry32(31337);
    for (let i = 0; i < count; i++) {
      // Strung by hand: spacing wanders, triangles are cut to
      // slightly different sizes, one has twisted half-round, and
      // the string sags a little more on the left than the right.
      const u = (i + 0.5 + jitter(rng, 0.35)) / count;
      const x = lerp(-2.65, 2.65, u);
      const y = 2.58 - Math.sin(u * Math.PI) * 0.42 - (1 - u) * 0.05 + jitter(rng, 0.02);
      const slope = Math.atan2(-Math.cos(u * Math.PI) * 0.42 * Math.PI, 5.3);
      const twist = i === 11 ? 1.15 : jitter(rng, 0.35);
      this.tmpQ.setFromEuler(this.tmpE.set(jitter(rng, 0.15), twist, slope + jitter(rng, 0.09)));
      this.tmpM.compose(
        this.tmpV.set(x, y, 0.6 + jitter(rng, 0.03)), this.tmpQ,
        this.tmpS.set(0.85 + rng() * 0.35, 0.8 + rng() * 0.45, 1));
      mesh.setMatrixAt(i, this.tmpM);
      mesh.setColorAt(i, this.tmpC.setHex(GOLD));
    }
    mesh.instanceMatrix.needsUpdate = true;
    return mesh;
  }

  private colourBunting(partyColor: number): void {
    const palette = [partyColor, 0xffffff, GOLD];
    const rng = mulberry32(60606 + partyColor);
    for (let i = 0; i < this.bunting.count; i++) {
      // Mostly the party sequence, with the odd triangle sewn in
      // out of order and every colour faded by a different amount.
      const tone = rng() < 0.14 ? pick(rng, palette) : palette[i % 3];
      this.bunting.setColorAt(i, this.tmpC.setHex(varyColor(tone, rng, 0.07)));
    }
    if (this.bunting.instanceColor) this.bunting.instanceColor.needsUpdate = true;
  }

  private buildStageFlags(): void {
    const rng = mulberry32(121212);
    for (let i = 0; i < 6; i++) {
      // Flags bought at different times: sizes differ, one is
      // noticeably smaller and newer-looking than its neighbours.
      const w = i === 4 ? 0.48 : 0.56 + rng() * 0.14;
      const flag = this.buildFlag(w, w * (0.6 + rng() * 0.09),
        [0x1a1a1e, 0xffffff, RIVAL_RED, PLAYER_GREEN], 1, i * 0.9 + jitter(rng, 0.5));
      const poleTop = 2.78 + ((i * 37) % 5) * 0.07; // matches buildRallyProps
      flag.mesh.position.set(
        -2.6 + i * 1.04 + jitter(rng, 0.05), poleTop - 0.24 - rng() * 0.06,
        -1.45 + jitter(rng, 0.05));
      flag.mesh.rotation.z = jitter(rng, 0.03);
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
    // Breathing/idle sway on two slow, unrelated periods so it never
    // visibly loops; celebration hops ease out and land with a
    // little squash-and-lean instead of bouncing like a spring toy.
    const breathe = Math.sin(time * 1.9 + actor.phase) * 0.011
      + Math.sin(time * 0.83 + actor.phase * 2.3) * 0.007;
    const hopPhase = celebrating ? (1.6 - actor.celebrateT) * 8.2 : 0;
    const hop = celebrating
      ? Math.pow(Math.abs(Math.sin(hopPhase)), 1.35) * 0.2 * (actor.celebrateT / 1.6)
      : breathe;
    actor.candidate.position.set(
      actor.candLocal.x + (celebrating ? 0 : Math.sin(time * 0.61 + actor.phase) * 0.012),
      actor.candLocal.y + hop, actor.candLocal.z);
    actor.candidate.rotation.y = actor.candRotY
      + (celebrating ? Math.sin(hopPhase * 0.5) * 0.08 : Math.sin(time * 0.47 + actor.phase) * 0.045);
    actor.candidate.rotation.z = celebrating
      ? Math.sin(hopPhase) * 0.05 * (actor.celebrateT / 1.6)
      : Math.sin(time * 0.9 + actor.phase * 1.4) * 0.014; // weight shifting foot to foot
    const squash = celebrating
      ? 1 - Math.max(0, Math.cos(hopPhase * 2)) * 0.045 * (actor.celebrateT / 1.6) : 1;
    actor.candidate.scale.set(0.82 / Math.sqrt(squash), 0.82 * squash, 0.82 / Math.sqrt(squash));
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
    // Each candidate waves at their own tempo, with a harmonic so
    // the swing hurries one way and lingers the other, and brief
    // rests where the arm drops before picking up again — a person
    // greeting a crowd, not a metronome.
    const baseFreq = actor.kind === 'player' ? 7.1 : 6.3;
    const freq = excited ? baseFreq : baseFreq * 0.58;
    const amp = excited ? 0.52 : 0.32;
    const t = time * freq + actor.phase;
    const rest = excited ? 1 : 0.55 + 0.45 * Math.sin(time * 0.53 + actor.phase * 3.1);
    const swing = Math.sin(t) + Math.sin(t * 2 + 0.7) * 0.22 + Math.sin(t * 0.5) * 0.12;
    actor.waveArm.rotation.z =
      -actor.waveSide * (0.1 + swing * amp * 0.82 * rest + (1 - rest) * -0.18);
    actor.waveArm.rotation.x =
      Math.sin(time * 2.35 + actor.phase) * 0.13 + Math.sin(t * 0.5) * 0.05;
  }

  private waveFlag(flag: FlagRig, time: number): void {
    const pos = flag.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    // Gusts: each flag catches the wind on its own slow cycle, so
    // the row never ripples in lockstep; in a lull it mostly hangs.
    const gust = 0.55 + 0.45 * Math.sin(time * 0.71 + flag.gust)
      * Math.sin(time * 0.29 + flag.gust * 1.7);
    const amp = flag.amp * (0.45 + gust);
    for (let i = 0; i < pos.count; i++) {
      const bx = flag.base[i * 3];
      const by = flag.base[i * 3 + 1];
      const reach = Math.abs(bx) / flag.width;
      arr[i * 3 + 2] =
        Math.sin(bx * 4.2 - time * flag.speed + flag.phase) * amp * reach +
        Math.sin(bx * 9.1 - time * flag.speed * 1.63 + flag.phase * 2) * amp * 0.32 * reach * reach +
        Math.sin(by * 5 + time * flag.speed * 0.74 + flag.phase) * 0.018 * reach;
      // the fly end also lifts and settles with the gust
      arr[i * 3 + 1] = by + Math.sin(time * 1.7 + flag.gust + reach * 1.6) * 0.02 * gust * reach;
    }
    pos.needsUpdate = true;
  }

  private updateDust(dt: number): void {
    const a = this.player;
    if (Math.abs(a.driveSpeed) > 2.4 && !a.travel) {
      const fwdX = Math.cos(a.yaw), fwdZ = -Math.sin(a.yaw);
      // Puffs, not a steady stream: sometimes one mote, sometimes a
      // burst off a wheel, always starting at uneven heights.
      const puffs = Math.random() < 0.3 ? 1 : 3;
      for (let n = 0; n < puffs; n++) {
        const i = this.dustIdx; this.dustIdx = (this.dustIdx + 1) % 240;
        const side = (Math.random() - 0.5) * 1.05;
        this.dustPos.set([
          a.pos.x - fwdX * (1.3 + Math.random() * 0.5) + fwdZ * side,
          a.pos.y + 0.1 + Math.random() * 0.3,
          a.pos.z - fwdZ * (1.3 + Math.random() * 0.5) - fwdX * side,
        ], i * 3);
        this.dustVel.set([
          -fwdX * (0.4 + Math.random() * 1.3) + (Math.random() - 0.5) * 0.5,
          0.3 + Math.random() * 0.9,
          -fwdZ * (0.4 + Math.random() * 1.3) + (Math.random() - 0.5) * 0.5,
        ], i * 3);
        this.dustLife[i] = 0.7 + Math.random() * 1.1;
      }
    }
    for (let i = 0; i < 240; i++) {
      if (this.dustLife[i] <= 0) { this.dustPos[i * 3 + 1] = -50; continue; }
      this.dustLife[i] -= dt;
      // motes slow, sink and drift sideways as they age
      const drag = 1 - 0.9 * dt;
      this.dustVel[i * 3] *= drag;
      this.dustVel[i * 3 + 2] *= drag;
      this.dustVel[i * 3 + 1] -= 0.35 * dt;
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
    // People arrive in little groups and leave gaps: each cluster of
    // a few neighbours shares a drift, rows bow around the stage,
    // and the odd person stands well back or off to one side.
    let clusterDriftX = 0;
    let clusterDriftZ = 0;
    for (let i = 0; i < count; i++) {
      if (i % 5 === 0) {
        clusterDriftX = jitter(rng, 0.34);
        clusterDriftZ = jitter(rng, 0.3);
      }
      const row = Math.floor(i / cols);
      const col = i % cols;
      const gx = (col - (cols - 1) / 2) * 0.37;
      const straggler = rng();
      this.crowdX[i] = gx + clusterDriftX + jitter(rng, 0.24)
        + (straggler > 0.96 ? Math.sign(gx || 1) * (0.5 + rng() * 0.7) : 0);
      this.crowdZ[i] = 1.42 + row * (0.38 + (row % 3) * 0.035) + clusterDriftZ
        + jitter(rng, 0.24) + Math.abs(gx) * 0.07 // arc around the stage
        + (straggler < 0.04 ? 0.6 + rng() * 0.8 : 0);
      this.crowdPhase[i] = rng() * Math.PI * 2;
      // Heights skew adult with a few shorter (youths, elders);
      // width and head size vary independently of height.
      const youth = rng() < 0.12;
      this.crowdScale[i] = youth ? 0.62 + rng() * 0.16 : 0.84 + rng() * 0.3;
      this.crowdWidth[i] = 0.82 + rng() * 0.42;
      this.crowdHead[i] = 0.88 + rng() * 0.26;
      this.crowdLean[i] = jitter(rng, 0.11);          // resting posture
      this.crowdYaw[i] = jitter(rng, 0.55);           // not all square to the stage
      this.crowdEnergy[i] = Math.pow(rng(), 1.4);     // most calm, a few tireless
      this.crowdTempo[i] = 0.78 + rng() * 0.55;       // own bounce/sway speed
      this.crowdArmSide[i] = rng() < 0.62 ? 1 : -1;   // left-handers exist
      // How high the arm goes: many wave, some half-raise, a few
      // keep it down and just watch (raise ~0 = arm hangs).
      const raiseRoll = rng();
      this.crowdArmRaise[i] = raiseRoll < 0.58 ? 0.75 + rng() * 0.45
        : raiseRoll < 0.86 ? 0.3 + rng() * 0.35 : rng() * 0.12;
      this.crowdArmLen[i] = 0.85 + rng() * 0.35;
      // ~38% party colours (each faded differently), the rest street
      // clothes; a few in near-white, a few in dark work clothes.
      if (rng() < 0.38) {
        this.tmpC.setHex(partyColor)
          .offsetHSL(jitter(rng, 0.02), jitter(rng, 0.12), jitter(rng, 0.2));
      } else {
        this.tmpC.setHex(varyColor(pick(rng, CROWD_CLOTHES), rng, 0.09));
      }
      this.crowdBodies.setColorAt(i, this.tmpC);
      const bodyTone = this.tmpC.getHex();
      // Arms are sometimes bare skin (short sleeves), sometimes a
      // different shirt tone from the body.
      const skin = varyColor(pick(rng, SKIN_TONES), rng, 0.05);
      const sleeveRoll = rng();
      if (sleeveRoll < 0.34) this.crowdArms.setColorAt(i, this.tmpC.setHex(skin));
      else if (sleeveRoll < 0.5) {
        this.crowdArms.setColorAt(i,
          this.tmpC.setHex(varyColor(pick(rng, CROWD_CLOTHES), rng, 0.09)));
      } else this.crowdArms.setColorAt(i, this.tmpC.setHex(bodyTone));
      this.crowdHeads.setColorAt(i, this.tmpC.setHex(skin));
    }
    for (const m of [this.crowdBodies, this.crowdHeads, this.crowdArms]) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.updateCrowd(0);
  }

  private updateCrowd(time: number): void {
    const jumpAmp = 0.03 + this.crowdExcite * 0.08;
    for (let i = 0; i < this.crowdCount; i++) {
      const s = this.crowdScale[i];
      const w = this.crowdWidth[i];
      const energy = this.crowdEnergy[i];
      const tempo = this.crowdTempo[i];
      const phase = this.crowdPhase[i];
      // Bounce only as much as this person ever bounces; the lively
      // few leave the ground, most just rise on their toes, and
      // everyone eases into the landing (pow) rather than pinging.
      const bounce = Math.pow(
        Math.abs(Math.sin(time * 3.05 * tempo + phase)), 1.4);
      const jump = bounce * jumpAmp * (0.15 + energy * 1.15)
        * (0.35 + this.crowdExcite * 0.65);
      // Idle sway: slow weight-shift plus a smaller quicker rock,
      // around each person's resting lean. Heads lag the body.
      const sway = Math.sin(time * 1.55 * tempo + phase) * (0.028 + energy * 0.035)
        + Math.sin(time * 0.62 * tempo + phase * 2.7) * 0.02;
      const lean = this.crowdLean[i] + sway;
      const yaw = this.crowdYaw[i] + Math.sin(time * 0.44 * tempo + phase * 1.9) * 0.09;
      // body (non-uniform: tall/narrow and short/broad both exist)
      this.tmpQ.setFromEuler(this.tmpE.set(sway * 0.35, yaw, lean));
      this.tmpM.compose(
        this.tmpV.set(this.crowdX[i] + lean * 0.3 * s, 0.44 * s + jump, this.crowdZ[i]),
        this.tmpQ, this.tmpS.set(s * w, s, s * (0.85 + w * 0.18)));
      this.crowdBodies.setMatrixAt(i, this.tmpM);
      // head, bobbing a beat behind the body and nodding along
      const headBob = Math.sin(time * 3.05 * tempo + phase - 0.55) * 0.012 * (0.4 + energy);
      const hs = s * this.crowdHead[i];
      this.tmpQ.setFromEuler(this.tmpE.set(
        Math.sin(time * 1.9 * tempo + phase) * 0.07 * (0.4 + energy),
        yaw + Math.sin(time * 0.58 * tempo + phase * 3.3) * 0.16,
        lean * 0.7));
      this.tmpM.compose(
        this.tmpV.set(this.crowdX[i] + lean * 0.55 * s,
          0.92 * s + jump * 0.94 + headBob, this.crowdZ[i]),
        this.tmpQ, this.tmpS.set(hs * 0.94, hs * 1.06, hs * 0.98));
      this.crowdHeads.setMatrixAt(i, this.tmpM);
      // arm: side, height, length and wave speed are this person's
      // own; waving comes and goes in spells (slow gate), and a
      // hanging arm just swings gently with the sway.
      const side = this.crowdArmSide[i];
      const raise = this.crowdArmRaise[i];
      const spell = 0.45 + 0.55 * Math.sin(time * 0.37 * tempo + phase * 4.1);
      const waveAmp = (0.14 + energy * 0.42) * raise * spell;
      // Arm geometry points up: hanging is ~pi, raised-and-out is
      // ~2pi-0.55 (mirrored for the left arm), half-raise in between.
      const wave = side * (Math.PI + 0.15 + raise * (Math.PI - 0.7))
        + Math.sin(time * 5.1 * tempo + phase * 2.3) * waveAmp
        + Math.sin(time * 1.55 * tempo + phase) * 0.06 * (1 - raise);
      this.tmpQ.setFromEuler(this.tmpE.set(
        Math.sin(time * 2.2 * tempo + phase) * 0.12 * raise, yaw * 0.5, wave));
      this.tmpM.compose(
        this.tmpV.set(
          this.crowdX[i] + side * 0.17 * s * w + lean * 0.4 * s,
          0.68 * s + jump, this.crowdZ[i]),
        this.tmpQ, this.tmpS.set(s, s * this.crowdArmLen[i], s));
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
        this.tmpQ, this.tmpS.set(
          scale * this.confSize[i * 2], scale * this.confSize[i * 2 + 1], scale));
      this.confetti.setMatrixAt(i, this.tmpM);
    }
    this.confetti.instanceMatrix.needsUpdate = true;
    if (alive === 0) {
      this.confettiActive = false;
      this.confetti.count = 0;
    }
  }
}
