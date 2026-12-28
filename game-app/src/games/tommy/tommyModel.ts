import * as THREE from 'three';
import { TommyTexturePack } from './tommyTextures';

export interface TommyAnimationState {
  time: number;
  dt: number;
  slowFactor: number;
  isJumping: boolean;
  jumpProgress: number; // velocity-driven or height-based
  isSliding: boolean;
  laneTilt: number;
  invulnerable: boolean;
  invulnTimer: number;
  shieldActive: boolean;
  playerY: number;
}

/**
 * Smooth, sculpted modern 3D character rig for Tommy (matching tommy_retro.jpeg, salto1.jpeg, salto2.jpeg):
 * - Multi-layered curved spiky brown hair + crackling cyan lightning arcs
 * - Rounded blue tech jacket with cyan piping, collar, and crisp yellow lightning bolt on back
 * - Articulated upper/lower arms with fingerless tech gloves
 * - Dark navy cargo shorts with side pockets (and a mini chip peeking out) + cyan cuffs
 * - Articulated thighs + knees + calves + iconic red Sonic sneakers with white strap, gold buckle & red treaded soles
 * - Smooth animations: Continuous Run, Agile Jump, Back-Slide + dynamic grounded Contact Shadow!
 */
export class TommyCharacterRig {
  public readonly root: THREE.Group;
  public readonly body: THREE.Group;
  public readonly contactShadow: THREE.Mesh;

  private torsoGroup: THREE.Group;
  private headGroup: THREE.Group;
  private leftShoulder: THREE.Group;
  private rightShoulder: THREE.Group;
  private leftElbow: THREE.Group;
  private rightElbow: THREE.Group;
  private leftHip: THREE.Group;
  private rightHip: THREE.Group;
  private leftKnee: THREE.Group;
  private rightKnee: THREE.Group;
  private hairArcs: THREE.Group[] = [];
  private shieldBubble: THREE.Mesh;
  private shieldInnerRing: THREE.Mesh;
  private runPhase = 0;

  constructor(textures: TommyTexturePack) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);

    // Dynamic grounded contact shadow (always stays at y=0.03 regardless of jump height)
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.75),
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
      })
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.03;
    this.root.add(this.contactShadow);

    // Shared smooth PBR materials
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xf4c29d,
      roughness: 0.58,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x4b2c19,
      roughness: 0.78,
      metalness: 0.02,
    });
    const hairTipMat = new THREE.MeshStandardMaterial({
      color: 0x673f26,
      roughness: 0.72,
      metalness: 0.04,
    });
    const jacketBlueMat = new THREE.MeshStandardMaterial({
      color: 0x1a82f0,
      roughness: 0.36,
      metalness: 0.14,
    });
    const jacketDarkMat = new THREE.MeshStandardMaterial({
      color: 0x134da3,
      roughness: 0.42,
      metalness: 0.15,
    });
    const cyanTrimMat = new THREE.MeshStandardMaterial({
      color: 0x5ceeff,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    });
    const yellowBoltMat = new THREE.MeshStandardMaterial({
      color: 0xffe424,
      emissive: 0xfacc15,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });
    const shortsMat = new THREE.MeshStandardMaterial({
      color: 0x1b2438,
      roughness: 0.62,
      metalness: 0.05,
    });
    const shoeRedMat = new THREE.MeshStandardMaterial({
      color: 0xd91e27,
      roughness: 0.3,
      metalness: 0.12,
    });
    const shoeWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.35,
      metalness: 0.05,
    });
    const treadRedMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      roughness: 0.72,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd54a,
      roughness: 0.22,
      metalness: 0.85,
    });

    // === PELVIS / SHORTS BASE ===
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.y = 0.86;
    this.body.add(this.torsoGroup);

    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), shortsMat);
    pelvis.scale.set(1.06, 0.68, 0.84);
    pelvis.position.y = -0.04;
    pelvis.castShadow = true;
    this.torsoGroup.add(pelvis);

    // Cute back pockets (clean silhouette matching tommy_retro.jpeg)
    for (const side of [-1, 1]) {
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.04), shortsMat);
      pocket.position.set(side * 0.15, -0.02, 0.28);
      this.torsoGroup.add(pocket);
    }

    // === SCULPTED ROUNDED TORSO (BLUE TECH JACKET) ===
    const torsoShapePoints = [
      new THREE.Vector2(0.28, 0.0),
      new THREE.Vector2(0.34, 0.12),
      new THREE.Vector2(0.36, 0.42),
      new THREE.Vector2(0.39, 0.68),
      new THREE.Vector2(0.30, 0.82),
      new THREE.Vector2(0.20, 0.86),
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoShapePoints, 22);
    const torsoMesh = new THREE.Mesh(torsoGeo, jacketBlueMat);
    torsoMesh.scale.set(1.05, 1.0, 0.78);
    torsoMesh.position.y = 0.04;
    torsoMesh.castShadow = true;
    this.torsoGroup.add(torsoMesh);

    // Jacket hem waistband
    const waistBand = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.34, 0.11, 20), jacketDarkMat);
    waistBand.scale.set(1.06, 1, 0.8);
    waistBand.position.y = 0.07;
    this.torsoGroup.add(waistBand);

    // Rounded standing tech collar with cyan rim
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.16, 18), jacketBlueMat);
    collar.position.y = 0.91;
    this.torsoGroup.add(collar);
    const collarRim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.024, 8, 20), cyanTrimMat);
    collarRim.rotation.x = Math.PI / 2;
    collarRim.position.y = 0.98;
    this.torsoGroup.add(collarRim);

    // Cyan jacket back contour strips
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.25, 0.82, 0.24),
        new THREE.Vector3(side * 0.21, 0.48, 0.29),
        new THREE.Vector3(side * 0.22, 0.14, 0.26),
      ]);
      const seam = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.018, 6, false), cyanTrimMat);
      this.torsoGroup.add(seam);
    }

    // Crisp 3D extruded yellow lightning bolt on back of jacket (matching tommy_retro.jpeg!)
    const boltShape = new THREE.Shape();
    boltShape.moveTo(-0.04, 0.25);
    boltShape.lineTo(0.11, 0.25);
    boltShape.lineTo(0.03, 0.04);
    boltShape.lineTo(0.14, 0.04);
    boltShape.lineTo(-0.08, -0.26);
    boltShape.lineTo(-0.03, -0.04);
    boltShape.lineTo(-0.14, -0.04);
    boltShape.closePath();
    const boltGeo = new THREE.ExtrudeGeometry(boltShape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 });
    const boltMesh = new THREE.Mesh(boltGeo, yellowBoltMat);
    boltMesh.position.set(0, 0.5, 0.275);
    this.torsoGroup.add(boltMesh);

    // === HEAD & MULTI-LAYER SCULPTED SPIKY HAIR ===
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.0, 0);
    this.torsoGroup.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.16, 14), skinMat);
    neck.position.y = 0.06;
    this.headGroup.add(neck);

    const headSphere = new THREE.Mesh(new THREE.SphereGeometry(0.42, 24, 20), skinMat);
    headSphere.scale.set(1.0, 0.96, 0.98);
    headSphere.position.y = 0.42;
    headSphere.castShadow = true;
    this.headGroup.add(headSphere);

    // Cute rounded ears
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 12), skinMat);
      ear.scale.set(0.65, 1.05, 0.85);
      ear.position.set(side * 0.42, 0.39, 0.02);
      this.headGroup.add(ear);
    }

    // Smooth dark-brown hair dome
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.445, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.64),
      hairMat
    );
    hairCap.position.set(0, 0.43, 0.03);
    this.headGroup.add(hairCap);

    // Sculpted layered spiky hair tufts (matching the rich multi-tier rosette in tommy_retro.jpeg!)
    const spikeProfile = [
      new THREE.Vector2(0.0, 0.38),
      new THREE.Vector2(0.05, 0.28),
      new THREE.Vector2(0.115, 0.14),
      new THREE.Vector2(0.13, 0.04),
      new THREE.Vector2(0.09, 0.0),
    ];
    const tuftGeo = new THREE.LatheGeometry(spikeProfile, 10);

    const addTuft = (
      x: number,
      y: number,
      z: number,
      rx: number,
      rz: number,
      scale = 1,
      bright = false
    ) => {
      const m = new THREE.Mesh(tuftGeo, bright ? hairTipMat : hairMat);
      m.position.set(x, y, z);
      m.rotation.set(rx, 0, rz);
      m.scale.setScalar(scale);
      this.headGroup.add(m);
    };

    // Crown top tier (tallest spikes pointing upward & slightly back)
    addTuft(0.0, 0.78, -0.02, 0.22, 0.0, 1.18, true);
    addTuft(-0.2, 0.75, 0.0, 0.25, 0.36, 1.12, true);
    addTuft(0.2, 0.75, 0.0, 0.25, -0.36, 1.12, true);
    addTuft(-0.36, 0.66, 0.04, 0.3, 0.68, 1.0, true);
    addTuft(0.36, 0.66, 0.04, 0.3, -0.68, 1.0, true);

    // Mid back tier (layered overlapping tufts seen clearly from behind)
    addTuft(0.0, 0.68, 0.2, 0.66, 0.0, 1.15, true);
    addTuft(-0.18, 0.64, 0.19, 0.64, 0.34, 1.1, false);
    addTuft(0.18, 0.64, 0.19, 0.64, -0.34, 1.1, false);
    addTuft(-0.34, 0.56, 0.16, 0.58, 0.68, 1.02, true);
    addTuft(0.34, 0.56, 0.16, 0.58, -0.68, 1.02, true);

    // Center back coverage layer (eliminates smooth dome gap from behind!)
    addTuft(0.0, 0.56, 0.31, 0.88, 0.0, 1.08, true);
    addTuft(-0.17, 0.54, 0.29, 0.86, 0.28, 1.02, false);
    addTuft(0.17, 0.54, 0.29, 0.86, -0.28, 1.02, false);
    addTuft(-0.31, 0.48, 0.25, 0.82, 0.56, 0.94, true);
    addTuft(0.31, 0.48, 0.25, 0.82, -0.56, 0.94, true);

    // Lower back rosette tier
    addTuft(0.0, 0.42, 0.36, 1.1, 0.0, 0.92, false);
    addTuft(-0.14, 0.41, 0.34, 1.08, 0.24, 0.88, true);
    addTuft(0.14, 0.41, 0.34, 1.08, -0.24, 0.88, true);
    addTuft(-0.27, 0.38, 0.29, 1.04, 0.5, 0.82, false);
    addTuft(0.27, 0.38, 0.29, 1.04, -0.5, 0.82, false);
    addTuft(0.0, 0.3, 0.37, 1.28, 0.0, 0.76, false);
    addTuft(-0.15, 0.29, 0.35, 1.25, 0.34, 0.72, false);
    addTuft(0.15, 0.29, 0.35, 1.25, -0.34, 0.72, false);

    // Crackling electric cyan lightning zig-zag bolts cleanly outside sides of hair
    const arcMat = new THREE.MeshBasicMaterial({ color: 0x5ceeff });
    for (let i = 0; i < 4; i++) {
      const arcGroup = new THREE.Group();
      const pts = [
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.08, 0.11, 0.02),
        new THREE.Vector3(-0.04, 0.2, -0.02),
        new THREE.Vector3(0.06, 0.32, 0.03),
      ];
      const curve = new THREE.CatmullRomCurve3(pts);
      const bolt = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.02, 5, false), arcMat);
      arcGroup.add(bolt);

      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.glowSprite,
          color: 0x00e5ff,
          transparent: true,
          blending: THREE.AdditiveBlending,
          opacity: 0.6,
          depthWrite: false,
        })
      );
      halo.scale.set(0.42, 0.42, 1);
      halo.position.set(0.02, 0.16, 0);
      arcGroup.add(halo);

      const side = i % 2 === 0 ? -1 : 1;
      arcGroup.position.set(side * (0.56 + (i >= 2 ? 0.06 : 0)), 0.7 + (i >= 2 ? 0.16 : 0), -0.02);
      arcGroup.rotation.z = side * -0.45;
      arcGroup.userData = { side, idx: i };
      this.headGroup.add(arcGroup);
      this.hairArcs.push(arcGroup);
    }

    // === ARTICULATED ARMS WITH TECH SLEEVES & FINGERLESS GLOVES ===
    const buildArm = (side: number) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.41, 0.76, 0);

      // Rounded shoulder cap + short blue sleeve
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 12), jacketBlueMat);
      shoulder.add(cap);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.135, 0.24, 14), jacketDarkMat);
      sleeve.position.y = -0.14;
      shoulder.add(sleeve);
      const sleeveCuff = new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.02, 8, 16), cyanTrimMat);
      sleeveCuff.rotation.x = Math.PI / 2;
      sleeveCuff.position.y = -0.25;
      shoulder.add(sleeveCuff);

      // Elbow pivot + smooth forearm + fingerless blue tech glove + rounded hand
      const elbow = new THREE.Group();
      elbow.position.y = -0.28;
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.22, 8, 12), skinMat);
      forearm.position.y = -0.14;
      elbow.add(forearm);

      // Wristband + fingerless glove
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.07, 14), cyanTrimMat);
      wrist.position.y = -0.26;
      elbow.add(wrist);
      const glove = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.09, 8, 12), jacketBlueMat);
      glove.position.y = -0.34;
      elbow.add(glove);
      const fingers = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), skinMat);
      fingers.scale.set(0.95, 0.78, 0.85);
      fingers.position.y = -0.43;
      elbow.add(fingers);

      return { shoulder, elbow };
    };

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    this.leftShoulder = leftArm.shoulder;
    this.leftElbow = leftArm.elbow;
    this.rightShoulder = rightArm.shoulder;
    this.rightElbow = rightArm.elbow;
    this.torsoGroup.add(this.leftShoulder, this.rightShoulder);

    // === ARTICULATED LEGS + CARGO SHORTS + SONIC SPEED SNEAKERS ===
    const buildLeg = (side: number) => {
      const hip = new THREE.Group();
      hip.position.set(side * 0.19, 0.78, 0);

      // Cargo short leg with cyan trim & side pocket
      const shortLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.155, 0.3, 16), shortsMat);
      shortLeg.position.y = -0.14;
      hip.add(shortLeg);

      const shortTrim = new THREE.Mesh(new THREE.TorusGeometry(0.156, 0.018, 8, 16), cyanTrimMat);
      shortTrim.rotation.x = Math.PI / 2;
      shortTrim.position.y = -0.27;
      hip.add(shortTrim);

      const cargoPocket = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.16, 0.15), shortsMat);
      cargoPocket.position.set(side * 0.15, -0.15, 0.02);
      hip.add(cargoPocket);

      // Knee pivot
      const knee = new THREE.Group();
      knee.position.y = -0.32;
      hip.add(knee);

      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.22, 8, 12), skinMat);
      calf.position.y = -0.13;
      knee.add(calf);

      // === ICONIC SMOOTH SONIC HIGH-TOP SNEAKER (matching tommy_retro.jpeg & salto1.jpeg!) ===
      const shoe = new THREE.Group();
      shoe.position.set(0, -0.34, -0.05);
      knee.add(shoe);

      // White ankle sock cuff
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.135, 0.12, 16), shoeWhiteMat);
      sock.position.set(0, 0.14, 0.06);
      shoe.add(sock);

      // Red high-top ankle collar
      const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.15, 16), shoeRedMat);
      ankle.position.set(0, 0.05, 0.06);
      shoe.add(ankle);

      // Smooth rounded red sneaker body (capsule oriented horizontally forward)
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.145, 0.24, 10, 16), shoeRedMat);
      upper.rotation.x = Math.PI / 2;
      upper.scale.set(1.06, 1.0, 0.84);
      upper.position.set(0, -0.02, -0.02);
      shoe.add(upper);

      // Iconic white horizontal strap wrapping smoothly across the shoe
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.042, 8, 18), shoeWhiteMat);
      strap.scale.set(1.07, 0.88, 1.3);
      strap.position.set(0, -0.01, -0.04);
      shoe.add(strap);

      // White heel accent stripe (visible from behind like tommy_retro.jpeg!)
      const heelStrip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.04), shoeWhiteMat);
      heelStrip.position.set(0, -0.01, 0.21);
      shoe.add(heelStrip);

      // Shiny gold side buckle
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.095, 0.1), goldMat);
      buckle.position.set(side * 0.165, -0.01, -0.04);
      shoe.add(buckle);

      // Thick rounded white sole
      const sole = new THREE.Mesh(new THREE.CapsuleGeometry(0.155, 0.26, 8, 16), shoeWhiteMat);
      sole.rotation.x = Math.PI / 2;
      sole.scale.set(1.08, 1.0, 0.36);
      sole.position.set(0, -0.11, -0.02);
      shoe.add(sole);

      // Deep red tread outsole underneath (clearly visible when Tommy jumps like salto1.jpeg!)
      const tread = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.24, 6, 12), treadRedMat);
      tread.rotation.x = Math.PI / 2;
      tread.scale.set(1.02, 1.0, 0.16);
      tread.position.set(0, -0.155, -0.02);
      shoe.add(tread);

      return { hip, knee };
    };

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);
    this.leftHip = leftLeg.hip;
    this.leftKnee = leftLeg.knee;
    this.rightHip = rightLeg.hip;
    this.rightKnee = rightLeg.knee;
    this.body.add(this.leftHip, this.rightHip);

    // === HEXAGONAL ENERGY SHIELD BUBBLE (matching scudo.jpeg!) ===
    this.shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.48, 22, 18),
      new THREE.MeshBasicMaterial({
        map: textures.hexShieldBubble,
        color: 0x38e8ff,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.shieldBubble.position.y = 1.25;
    this.shieldBubble.visible = false;
    this.root.add(this.shieldBubble);

    this.shieldInnerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.46, 0.035, 8, 32),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      })
    );
    this.shieldInnerRing.position.y = 1.25;
    this.shieldInnerRing.visible = false;
    this.root.add(this.shieldInnerRing);
  }

  public update(state: TommyAnimationState): void {
    const { dt, time, slowFactor, isJumping, isSliding, laneTilt, invulnerable, invulnTimer, shieldActive, playerY } =
      state;

    // 1. Dynamic contact shadow stays grounded at y=0.03, shrinks/softens on jump, stretches on slide!
    this.contactShadow.position.y = 0.03 - playerY;
    const heightScale = THREE.MathUtils.clamp(1.0 - playerY * 0.22, 0.42, 1.0);
    if (isSliding) {
      this.contactShadow.scale.set(0.95, 1.55, 1);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.78;
    } else {
      this.contactShadow.scale.set(heightScale, heightScale, 1);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.82 * heightScale;
    }

    const lerp = (a: number, b: number, speed: number) => THREE.MathUtils.lerp(a, b, Math.min(1, dt * speed));

    if (isSliding) {
      // === ANIMATION 3: BACK-SLIDE (Scivolata sulla schiena sotto le barriere alte!) ===
      // Slide forward slightly (-Z) so the entire reclining body + Sonic shoes stay fully in-frame!
      this.body.position.y = lerp(this.body.position.y, 0.56, 18);
      this.body.position.z = lerp(this.body.position.z, -0.68, 16);
      this.body.rotation.x = lerp(this.body.rotation.x, 1.08, 18); // Smooth back-slide recline
      this.body.rotation.z = lerp(this.body.rotation.z, laneTilt * 0.35, 12);

      // Head lifted forward looking ahead under the barrier
      this.headGroup.rotation.x = lerp(this.headGroup.rotation.x, -0.62, 16);

      // Legs extended straight forward (Sonic shoes leading with sparks!)
      this.leftHip.rotation.x = lerp(this.leftHip.rotation.x, -0.15, 18);
      this.rightHip.rotation.x = lerp(this.rightHip.rotation.x, -0.35, 18);
      this.leftKnee.rotation.x = lerp(this.leftKnee.rotation.x, 0.12, 18);
      this.rightKnee.rotation.x = lerp(this.rightKnee.rotation.x, 0.38, 18);

      // Arms braced outward/upward for dynamic style
      this.leftShoulder.rotation.set(lerp(this.leftShoulder.rotation.x, -0.4, 15), 0, lerp(this.leftShoulder.rotation.z, -0.65, 15));
      this.rightShoulder.rotation.set(lerp(this.rightShoulder.rotation.x, -0.4, 15), 0, lerp(this.rightShoulder.rotation.z, 0.65, 15));
      this.leftElbow.rotation.x = lerp(this.leftElbow.rotation.x, -0.35, 15);
      this.rightElbow.rotation.x = lerp(this.rightElbow.rotation.x, -0.35, 15);
    } else if (isJumping) {
      // === ANIMATION 2: AGILE JUMP (matching salto1.jpeg & salto2.jpeg!) ===
      // Arms spread wide for balance, knees tucked athletically showing Sonic shoe soles!
      this.body.position.y = lerp(this.body.position.y, 0.08, 14);
      this.body.position.z = lerp(this.body.position.z, 0.0, 14);
      this.body.rotation.x = lerp(this.body.rotation.x, -0.16, 12);
      this.body.rotation.z = lerp(this.body.rotation.z, laneTilt * 0.75, 12);
      this.headGroup.rotation.x = lerp(this.headGroup.rotation.x, 0.1, 12);

      // Wide balance arms like salto1.jpeg / salto2.jpeg
      this.leftShoulder.rotation.set(lerp(this.leftShoulder.rotation.x, -0.2, 14), 0, lerp(this.leftShoulder.rotation.z, -1.08, 14));
      this.rightShoulder.rotation.set(lerp(this.rightShoulder.rotation.x, -0.2, 14), 0, lerp(this.rightShoulder.rotation.z, 1.08, 14));
      this.leftElbow.rotation.x = lerp(this.leftElbow.rotation.x, -0.22, 14);
      this.rightElbow.rotation.x = lerp(this.rightElbow.rotation.x, -0.22, 14);

      // Asymmetric athletic knee tuck showing red soles from behind!
      this.leftHip.rotation.x = lerp(this.leftHip.rotation.x, -0.52, 14);
      this.rightHip.rotation.x = lerp(this.rightHip.rotation.x, -0.92, 14);
      this.leftKnee.rotation.x = lerp(this.leftKnee.rotation.x, 1.15, 14);
      this.rightKnee.rotation.x = lerp(this.rightKnee.rotation.x, 1.38, 14);
    } else {
      // === ANIMATION 1: SMOOTH CONTINUOUS SPRINT (viewed from behind) ===
      this.runPhase += dt * 15.5 * slowFactor;
      const s = Math.sin(this.runPhase);
      const c = Math.cos(this.runPhase);

      this.body.position.y = lerp(this.body.position.y, Math.abs(s) * 0.14, 22);
      this.body.position.z = lerp(this.body.position.z, 0.0, 14);
      // Slight athletic forward sprint lean
      this.body.rotation.x = lerp(this.body.rotation.x, -0.15, 14);
      this.body.rotation.z = lerp(this.body.rotation.z, laneTilt, 14);
      this.headGroup.rotation.x = lerp(this.headGroup.rotation.x, 0.08, 12);

      // Natural two-joint leg pumping cycle (thigh swings + knee bends on recovery!)
      this.leftHip.rotation.x = s * 0.88;
      this.rightHip.rotation.x = -s * 0.88;
      this.leftKnee.rotation.x = Math.max(0.08, -c * 1.15 + 0.35);
      this.rightKnee.rotation.x = Math.max(0.08, c * 1.15 + 0.35);

      // Opposite arm sprint pumping with bent elbows
      this.leftShoulder.rotation.set(-s * 0.82, 0, lerp(this.leftShoulder.rotation.z, -0.18, 14));
      this.rightShoulder.rotation.set(s * 0.82, 0, lerp(this.rightShoulder.rotation.z, 0.18, 14));
      this.leftElbow.rotation.x = -0.68 - Math.max(0, s * 0.35);
      this.rightElbow.rotation.x = -0.68 - Math.max(0, -s * 0.35);
    }

    // Crackling lightning hair arcs pulse dynamically
    for (const arc of this.hairArcs) {
      const idx = arc.userData.idx as number;
      const pulse = 0.72 + Math.sin(time * 0.018 + idx * 1.9) * 0.38;
      arc.scale.setScalar(pulse);
      arc.rotation.y = Math.sin(time * 0.01 + idx) * 0.5;
    }

    // Invulnerability blink after a hit
    this.body.visible = !invulnerable || Math.floor(invulnTimer * 14) % 2 === 0;

    // Hexagonal energy shield force-field animation
    this.shieldBubble.visible = shieldActive;
    this.shieldInnerRing.visible = shieldActive;
    if (shieldActive) {
      this.shieldBubble.rotation.y += dt * 1.4;
      this.shieldBubble.rotation.x = Math.sin(time * 0.002) * 0.25;
      this.shieldInnerRing.rotation.x = time * 0.003;
      this.shieldInnerRing.rotation.y = time * 0.0022;
    }
  }
}
