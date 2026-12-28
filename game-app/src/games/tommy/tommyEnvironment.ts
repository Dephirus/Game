import * as THREE from 'three';
import { TommyTexturePack } from './tommyTextures';

export type CorridorVariant = 'base' | 'servers' | 'robots' | 'fans';

export const SEGMENT_LENGTH = 14;
export const SEGMENT_COUNT = 8;

interface AtmosphericMote {
  mesh: THREE.Sprite;
  speedY: number;
  phase: number;
  baseX: number;
  baseY: number;
}

/**
 * Modular futuristic robotics laboratory corridor system with 4 distinct architectural variants:
 *  1. 'base'    -> Clean sci-fi corridor with bow-tie cyan ceiling neon & cyan/amber side lights (laboratorio.jpeg)
 *  2. 'servers' -> Right-side illuminated server racks with cables + left cryo cylinders (laboratorio_1.jpeg)
 *  3. 'robots'  -> Left-side docked sleek humanoid robots + right consoles & ceiling conduits (laboratorio_2.jpeg)
 *  4. 'fans'    -> Dual-side industrial backlit cyan rotating cooling fans + amber arch accents (laboratorio_3.jpeg)
 */
export class LabEnvironment {
  private segments: THREE.Group[] = [];
  private spinningFans: THREE.Group[] = [];
  private robotHeads: THREE.Group[] = [];
  private floorMesh: THREE.Mesh;
  private motes: AtmosphericMote[] = [];

  private wallMat: THREE.MeshStandardMaterial;
  private darkMetalMat: THREE.MeshStandardMaterial;
  private silverMetalMat: THREE.MeshStandardMaterial;
  private serverMat: THREE.MeshStandardMaterial;
  private cyanNeonMat: THREE.MeshBasicMaterial;
  private amberNeonMat: THREE.MeshBasicMaterial;
  private blueChannelMat: THREE.MeshStandardMaterial;
  private textures: TommyTexturePack;

  constructor(scene: THREE.Scene, textures: TommyTexturePack, laneWidth: number) {
    this.textures = textures;

    // Shared sleek modern materials
    this.wallMat = new THREE.MeshStandardMaterial({
      map: textures.wallPanel,
      roughness: 0.36,
      metalness: 0.45,
    });
    this.darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x162238,
      roughness: 0.32,
      metalness: 0.68,
    });
    this.silverMetalMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.28,
      metalness: 0.72,
    });
    this.serverMat = new THREE.MeshStandardMaterial({
      map: textures.serverFront,
      roughness: 0.35,
      metalness: 0.55,
      emissive: 0x0b3a58,
      emissiveIntensity: 0.35,
    });
    this.cyanNeonMat = new THREE.MeshBasicMaterial({ color: 0x3cf0ff });
    this.amberNeonMat = new THREE.MeshBasicMaterial({ color: 0xffb732 });
    this.blueChannelMat = new THREE.MeshStandardMaterial({
      color: 0x1e40af,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });

    // Glossy scrolling laboratory tiled floor
    const floorGeo = new THREE.PlaneGeometry(11.6, 130);
    const floorMat = new THREE.MeshStandardMaterial({
      map: textures.floorTile,
      roughness: 0.22,
      metalness: 0.62,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.set(0, 0, -48);
    this.floorMesh.receiveShadow = true;
    scene.add(this.floorMesh);

    // Sleek glowing cyan 3-lane guide strips + subtle glow aura
    const railX = [-laneWidth * 1.5, -laneWidth * 0.5, laneWidth * 0.5, laneWidth * 1.5];
    const railGlowMat = new THREE.MeshBasicMaterial({
      color: 0x00d9ff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    for (const rx of railX) {
      const coreRail = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 130), this.cyanNeonMat);
      coreRail.rotation.x = -Math.PI / 2;
      coreRail.position.set(rx, 0.018, -48);
      scene.add(coreRail);

      const softAura = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 130), railGlowMat);
      softAura.rotation.x = -Math.PI / 2;
      softAura.position.set(rx, 0.012, -48);
      scene.add(softAura);
    }

    // Build 8 modular corridor segments cycling smoothly through all 4 variants!
    const sequence: CorridorVariant[] = [
      'base',
      'servers',
      'robots',
      'fans',
      'base',
      'robots',
      'servers',
      'fans',
    ];

    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const seg = this.buildSegment(sequence[i]);
      seg.position.z = 10 - i * SEGMENT_LENGTH;
      scene.add(seg);
      this.segments.push(seg);
    }

    // Subtle atmospheric holographic dust motes floating down the corridor
    const moteMat = new THREE.SpriteMaterial({
      map: textures.glowSprite,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 28; i++) {
      const sp = new THREE.Sprite(moteMat);
      const bx = (Math.random() - 0.5) * 7.8;
      const by = 0.6 + Math.random() * 5.2;
      sp.position.set(bx, by, 4 - Math.random() * 68);
      const sc = 0.14 + Math.random() * 0.18;
      sp.scale.set(sc, sc, 1);
      scene.add(sp);
      this.motes.push({
        mesh: sp,
        speedY: 0.35 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        baseX: bx,
        baseY: by,
      });
    }
  }

  private buildSegment(variant: CorridorVariant): THREE.Group {
    const seg = new THREE.Group();
    const halfLen = SEGMENT_LENGTH / 2;
    const wallX = 4.95;
    const ceilingY = 6.7;

    // 1. Clean side walls, angled sci-fi baseboards & dark ceiling deck
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(SEGMENT_LENGTH, ceilingY), this.wallMat);
      wall.position.set(side * wallX, ceilingY / 2, -halfLen);
      wall.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
      seg.add(wall);

      // Clean angled sci-fi baseboard running flush along each side wall (never crossing lanes!)
      const baseboard = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.58, SEGMENT_LENGTH),
        this.darkMetalMat
      );
      baseboard.rotation.z = side * 0.52;
      baseboard.position.set(side * (wallX - 0.14), 0.24, -halfLen);
      seg.add(baseboard);
    }

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(wallX * 2.1, SEGMENT_LENGTH), this.darkMetalMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, ceilingY, -halfLen);
    seg.add(ceiling);

    // 2. Clean structural portal arch at front & middle of segment
    const archPositions = [0, -halfLen];
    for (const az of archPositions) {
      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.56, ceilingY, 0.58), this.darkMetalMat);
        col.position.set(side * (wallX - 0.25), ceilingY / 2, az);
        seg.add(col);

        // Vertical neon strips (cyan on left, warm amber/orange on right like laboratorio.jpeg & laboratorio_3.jpeg!)
        const stripMat = side === -1 ? this.cyanNeonMat : variant === 'servers' ? this.cyanNeonMat : this.amberNeonMat;
        const vNeon = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, ceilingY - 1.1, 8), stripMat);
        vNeon.position.set(side * (wallX - 0.55), ceilingY / 2, az);
        seg.add(vNeon);
      }

      // Top beam + horizontal cyan neon bar
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(wallX * 2, 0.52, 0.6), this.darkMetalMat);
      topBeam.position.set(0, ceilingY - 0.2, az);
      seg.add(topBeam);

      const topNeon = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 7.6, 8), this.cyanNeonMat);
      topNeon.rotation.z = Math.PI / 2;
      topNeon.position.set(0, ceilingY - 0.54, az);
      seg.add(topNeon);
    }

    // 3. Variant-specific architectural details!
    if (variant === 'base') {
      this.decorateBaseCorridor(seg, halfLen, ceilingY);
    } else if (variant === 'servers') {
      this.decorateServerCorridor(seg, halfLen, wallX);
    } else if (variant === 'robots') {
      this.decorateRobotCorridor(seg, halfLen, wallX, ceilingY);
    } else if (variant === 'fans') {
      this.decorateFanCorridor(seg, halfLen, wallX);
    }

    return seg;
  }

  /** Variant 1: Corridoio Base (laboratorio.jpeg) — Sleek bow-tie ceiling neon fixture */
  private decorateBaseCorridor(seg: THREE.Group, halfLen: number, ceilingY: number): void {
    const fixture = new THREE.Group();
    fixture.position.set(0, ceilingY - 0.85, -halfLen * 0.5);

    // Sculpted bow-tie cyan light tube frame suspended by thin rods
    const pts = [
      new THREE.Vector3(-2.3, 0, -0.35),
      new THREE.Vector3(-1.3, 0, -0.18),
      new THREE.Vector3(1.3, 0, -0.18),
      new THREE.Vector3(2.3, 0, -0.35),
      new THREE.Vector3(2.3, 0, 0.35),
      new THREE.Vector3(1.3, 0, 0.18),
      new THREE.Vector3(-1.3, 0, 0.18),
      new THREE.Vector3(-2.3, 0, 0.35),
    ];
    const loop = new THREE.CatmullRomCurve3(pts, true);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(loop, 36, 0.065, 8, true), this.cyanNeonMat);
    fixture.add(tube);

    for (const sx of [-1.8, 1.8]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.85, 6), this.silverMetalMat);
      rod.position.set(sx, 0.42, 0);
      fixture.add(rod);
    }
    seg.add(fixture);
  }

  /** Variant 2: Rack Server a Destra (laboratorio_1.jpeg) */
  private decorateServerCorridor(seg: THREE.Group, halfLen: number, wallX: number): void {
    // Tall illuminated server cabinets lined along the RIGHT side
    for (const rz of [-3.4, -10.4]) {
      const rack = new THREE.Group();
      rack.position.set(wallX - 0.9, 1.95, rz);

      const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.8, 2.35), this.darkMetalMat);
      rack.add(cabinet);

      // Front detailed LED faceplate facing the corridor
      const face = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 3.55), this.serverMat);
      face.rotation.y = -Math.PI / 2;
      face.position.x = -0.59;
      rack.add(face);

      // Glowing cyan trim bar on cabinet edge
      const edgeGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.6, 6), this.cyanNeonMat);
      edgeGlow.position.set(-0.58, 0, 1.16);
      rack.add(edgeGlow);

      // Floor cable pipes curving into the cabinet
      for (let c = 0; c < 3; c++) {
        const cable = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6),
          this.darkMetalMat
        );
        cable.rotation.x = Math.PI / 2;
        cable.position.set(-0.75 - c * 0.09, -1.9, 0);
        rack.add(cable);
      }
      seg.add(rack);
    }

    // Smooth cylindrical cryo/tech drums along the LEFT wall (like laboratorio_1.jpeg!)
    for (const lz of [-3.4, -10.4]) {
      const drum = new THREE.Group();
      drum.position.set(-(wallX - 0.88), 0, lz);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.62, 1.9, 18), this.silverMetalMat);
      body.position.y = 0.95;
      drum.add(body);
      const band1 = new THREE.Mesh(new THREE.TorusGeometry(0.59, 0.045, 8, 20), this.darkMetalMat);
      band1.rotation.x = Math.PI / 2;
      band1.position.y = 1.45;
      drum.add(band1);
      const band2 = band1.clone();
      band2.position.y = 0.55;
      drum.add(band2);
      const capRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.03, 8, 18), this.cyanNeonMat);
      capRing.rotation.x = Math.PI / 2;
      capRing.position.y = 1.92;
      drum.add(capRing);
      seg.add(drum);
    }

    // Recessed blue channels along the floor
    for (const cx of [-2.4, 2.4]) {
      const ch = new THREE.Mesh(new THREE.PlaneGeometry(0.28, SEGMENT_LENGTH - 0.8), this.blueChannelMat);
      ch.rotation.x = -Math.PI / 2;
      ch.position.set(cx, 0.015, -halfLen);
      seg.add(ch);
    }
  }

  /** Variant 3: Robot Umanoidi a Sinistra (laboratorio_2.jpeg) */
  private decorateRobotCorridor(seg: THREE.Group, halfLen: number, wallX: number, ceilingY: number): void {
    const botBodyMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.28,
      metalness: 0.65,
    });
    const botJointMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.5,
    });

    // Sleek humanoid robots docked on wall charging pads along the LEFT wall
    for (const rz of [-3.6, -10.4]) {
      const dock = new THREE.Group();
      dock.position.set(-(wallX - 0.62), 0, rz);

      // Wall mounting plate
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.4, 1.5), this.darkMetalMat);
      plate.position.set(-0.35, 1.8, 0);
      dock.add(plate);

      // Smooth rounded humanoid robot facing toward corridor (+X)
      const bot = new THREE.Group();
      bot.rotation.y = Math.PI / 2;
      bot.position.set(0.18, 0, 0);

      // Rounded torso
      const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.48, 8, 14), botBodyMat);
      chest.position.y = 1.65;
      bot.add(chest);
      const coreGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), this.cyanNeonMat);
      coreGlow.rotation.x = Math.PI / 2;
      coreGlow.position.set(0, 1.72, 0.31);
      bot.add(coreGlow);

      // Head with glowing cyan visor eyes & amber ear caps (matching laboratorio_2.jpeg!)
      const head = new THREE.Group();
      head.position.set(0, 2.34, 0);
      const headMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.12, 8, 14), botBodyMat);
      headMesh.rotation.z = Math.PI / 2;
      head.add(headMesh);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.1), botJointMat);
      visor.position.set(0, 0.02, 0.21);
      head.add(visor);
      for (const ex of [-0.09, 0.09]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), this.cyanNeonMat);
        eye.position.set(ex, 0.02, 0.26);
        head.add(eye);
      }
      for (const sx of [-0.29, 0.29]) {
        const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.08, 10), this.amberNeonMat);
        ear.rotation.z = Math.PI / 2;
        ear.position.set(sx, 0.02, 0);
        head.add(ear);
      }
      head.userData = { phase: rz * 0.7 };
      bot.add(head);
      this.robotHeads.push(head);

      // Smooth arms & legs
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.65, 6, 10), botBodyMat);
        arm.position.set(side * 0.45, 1.5, 0.06);
        arm.rotation.z = side * 0.12;
        bot.add(arm);

        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.78, 6, 10), botBodyMat);
        leg.position.set(side * 0.18, 0.65, 0.12);
        leg.rotation.x = -0.18;
        bot.add(leg);

        const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.18, 6, 10), botJointMat);
        foot.rotation.x = Math.PI / 2;
        foot.position.set(side * 0.18, 0.12, 0.24);
        bot.add(foot);
      }

      dock.add(bot);
      seg.add(dock);
    }

    // Right side consoles + glowing hexagonal wall emblem
    for (const cz of [-3.6, -10.4]) {
      const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.15, 1.8), this.silverMetalMat);
      consoleBox.position.set(wallX - 0.75, 0.58, cz);
      seg.add(consoleBox);

      const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.72), this.cyanNeonMat);
      screen.rotation.y = -Math.PI / 2;
      screen.rotation.z = 0;
      screen.position.set(wallX - 0.45, 2.35, cz);
      seg.add(screen);

      // Glowing hexagonal wall badge
      const hexRing = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.055, 6, 6), this.amberNeonMat);
      hexRing.rotation.y = Math.PI / 2;
      hexRing.position.set(wallX - 0.12, 3.65, cz);
      seg.add(hexRing);
    }

    // Overhead bundled laboratory pipes on ceiling (matching laboratorio_2.jpeg!)
    for (const px of [-2.4, -2.0, -1.6, 1.6, 2.0, 2.4]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, SEGMENT_LENGTH, 10), this.silverMetalMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(px, ceilingY - 0.25, -halfLen);
      seg.add(pipe);
    }
  }

  /** Variant 4: Ventole Laterali (laboratorio_3.jpeg) — Spinning cyan-backlit industrial turbines */
  private decorateFanCorridor(seg: THREE.Group, _halfLen: number, wallX: number): void {
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.28,
      metalness: 0.75,
    });
    const fanBacklightMat = new THREE.MeshBasicMaterial({ color: 0x00d8ff });

    for (const fz of [-3.5, -10.5]) {
      for (const side of [-1, 1]) {
        const fanUnit = new THREE.Group();
        fanUnit.position.set(side * (wallX - 0.58), 1.65, fz);
        fanUnit.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;

        // Metal turbine housing box + smooth circular shroud ring
        const housing = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.35, 0.5), this.darkMetalMat);
        housing.position.z = -0.25;
        fanUnit.add(housing);

        const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.13, 12, 24), this.silverMetalMat);
        shroud.position.z = 0.08;
        fanUnit.add(shroud);

        // Glowing cyan backlight disc behind blades!
        const backlight = new THREE.Mesh(new THREE.CircleGeometry(0.92, 20), fanBacklightMat);
        backlight.position.z = -0.02;
        fanUnit.add(backlight);

        // Rotating 5-blade impeller
        const rotor = new THREE.Group();
        rotor.position.z = 0.08;
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.22, 14), this.silverMetalMat);
        hub.rotation.x = Math.PI / 2;
        rotor.add(hub);

        for (let b = 0; b < 5; b++) {
          const angle = (b / 5) * Math.PI * 2;
          const bladePivot = new THREE.Group();
          bladePivot.rotation.z = angle;
          const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.72, 0.045), bladeMat);
          blade.position.y = 0.48;
          blade.rotation.y = 0.38; // Pitched aerodynamic blade
          bladePivot.add(blade);
          rotor.add(bladePivot);
        }
        rotor.userData = { speed: side * (5.2 + Math.random() * 1.2) };
        fanUnit.add(rotor);
        this.spinningFans.push(rotor);

        // Diagonal glowing amber-yellow accent bar above the turbine (matching laboratorio_3.jpeg!)
        const diagAccent = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.35, 8), this.amberNeonMat);
        diagAccent.position.set(0, 1.85, 0.02);
        diagAccent.rotation.z = side * 0.42;
        fanUnit.add(diagAccent);

        seg.add(fanUnit);
      }
    }
  }

  public update(dz: number, dt: number, now: number): void {
    // Scroll glossy tiled floor texture seamlessly
    this.textures.floorTile.offset.y -= dz * 0.088;

    // Recycle modular corridor segments infinitely
    const totalLength = SEGMENT_COUNT * SEGMENT_LENGTH;
    for (const seg of this.segments) {
      seg.position.z += dz;
      if (seg.position.z > SEGMENT_LENGTH + 4) {
        seg.position.z -= totalLength;
      }
    }

    // Spin industrial cooling turbine blades
    for (const rotor of this.spinningFans) {
      rotor.rotation.z += dt * (rotor.userData.speed as number);
    }

    // Subtle idle head turn on docked humanoid robots
    for (const head of this.robotHeads) {
      head.rotation.y = Math.sin(now * 0.0018 + (head.userData.phase as number)) * 0.35;
    }

    // Drift atmospheric holographic dust motes smoothly toward camera
    for (const m of this.motes) {
      m.mesh.position.z += dz * 0.85;
      m.mesh.position.y = m.baseY + Math.sin(now * 0.002 * m.speedY + m.phase) * 0.25;
      m.mesh.position.x = m.baseX + Math.cos(now * 0.0015 + m.phase) * 0.15;
      if (m.mesh.position.z > 6) {
        m.mesh.position.z -= 70;
      }
    }
  }
}
