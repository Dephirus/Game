import * as THREE from 'three';
import { TommyTexturePack } from './tommyTextures';

export type TommyObstacleKind = 'low_laser' | 'high_laser' | 'high_pipe' | 'server_block';
export type TommyBonusType = 'magnet' | 'shield' | 'slowmo' | 'x2' | 'battery';

function makeGlowSprite(textures: TommyTexturePack, color: number, scale: number, opacity = 0.65): THREE.Sprite {
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: textures.glowSprite,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  sp.scale.set(scale, scale, 1);
  return sp;
}

function makeGroundShadow(textures: TommyTexturePack, sx: number, sz: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(sx, sz),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.025;
  return m;
}

/**
 * Factory for crisp, smooth 3D obstacles, hexagonal tech chips, and all 5 power-ups
 * modeled directly from the user's reference artwork.
 */
export class TommyEntityFactory {
  private textures: TommyTexturePack;

  // Reusable PBR materials
  private gunmetalMat: THREE.MeshStandardMaterial;
  private brushedSilverMat: THREE.MeshStandardMaterial;
  private darkTrimMat: THREE.MeshStandardMaterial;
  private goldMat: THREE.MeshStandardMaterial;
  private redMetalMat: THREE.MeshStandardMaterial;
  private redCoreGlowMat: THREE.MeshStandardMaterial;
  private cyanLaserCoreMat: THREE.MeshBasicMaterial;
  private cyanLaserHaloMat: THREE.MeshBasicMaterial;
  private amberGlowMat: THREE.MeshBasicMaterial;
  private greenLedMat: THREE.MeshStandardMaterial;
  private cryoPipeBlueMat: THREE.MeshStandardMaterial;
  private hazardMat: THREE.MeshStandardMaterial;

  constructor(textures: TommyTexturePack) {
    this.textures = textures;

    this.gunmetalMat = new THREE.MeshStandardMaterial({
      color: 0x263144,
      roughness: 0.34,
      metalness: 0.76,
    });
    this.brushedSilverMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.28,
      metalness: 0.78,
    });
    this.darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.42,
      metalness: 0.65,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xf4c430,
      roughness: 0.24,
      metalness: 0.88,
    });
    this.redMetalMat = new THREE.MeshStandardMaterial({
      color: 0xc81e2b,
      roughness: 0.28,
      metalness: 0.72,
    });
    this.redCoreGlowMat = new THREE.MeshStandardMaterial({
      color: 0xef233c,
      emissive: 0xd90429,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    this.cyanLaserCoreMat = new THREE.MeshBasicMaterial({ color: 0xb8f9ff });
    this.cyanLaserHaloMat = new THREE.MeshBasicMaterial({
      color: 0x00d9ff,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.amberGlowMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
    this.greenLedMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 1.1,
      roughness: 0.18,
    });
    this.cryoPipeBlueMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      emissive: 0x1e3a8a,
      emissiveIntensity: 0.22,
      roughness: 0.35,
      metalness: 0.45,
    });
    this.hazardMat = new THREE.MeshStandardMaterial({
      map: textures.hazardStripe,
      roughness: 0.45,
      metalness: 0.25,
    });
  }

  public createObstacle(kind: TommyObstacleKind): THREE.Group {
    switch (kind) {
      case 'low_laser':
        return this.buildLowLaser();
      case 'high_laser':
        return this.buildHighLaser();
      case 'high_pipe':
        return this.buildCryoPipe();
      case 'server_block':
        return this.buildServerMonolith();
    }
  }

  /**
   * OGGETTO A (due_tipi_di_laser.jpeg): Barriera Laser Rasoterra — JUMP OVER!
   * Sleek beveled baseplate, twin angled emitter pods with amber LEDs, glowing cyan laser beam.
   */
  private buildLowLaser(): THREE.Group {
    const g = new THREE.Group();
    g.add(makeGroundShadow(this.textures, 2.3, 0.95));

    // Sleek floor baseplate with silver front lip
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.52), this.darkTrimMat);
    base.position.y = 0.05;
    g.add(base);

    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.14), this.brushedSilverMat);
    lip.position.set(0, 0.04, 0.28);
    g.add(lip);

    // Twin sculpted metallic emitter pods
    for (const side of [-1, 1]) {
      const pod = new THREE.Group();
      pod.position.set(side * 0.9, 0.36, 0);

      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.56, 6), this.brushedSilverMat);
      pod.add(housing);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.34), this.darkTrimMat);
      cap.position.y = 0.3;
      pod.add(cap);

      // Amber warning LEDs
      const ledTop = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.16), this.amberGlowMat);
      ledTop.position.set(0, 0.37, 0);
      pod.add(ledTop);
      const ledSide = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.16), this.amberGlowMat);
      ledSide.position.set(side * 0.21, -0.1, 0.06);
      pod.add(ledSide);

      // Emitter lens glow
      const lensGlow = makeGlowSprite(this.textures, 0x00e5ff, 0.65, 0.8);
      lensGlow.position.set(-side * 0.2, 0.14, 0);
      pod.add(lensGlow);

      g.add(pod);
    }

    // Crisp horizontal cyan laser beam + soft additive glow shell (around shin/knee height = 0.52..0.75)
    const beamCore = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.72, 12), this.cyanLaserCoreMat);
    beamCore.rotation.z = Math.PI / 2;
    beamCore.position.y = 0.58;
    g.add(beamCore);

    const beamHalo = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.72, 12), this.cyanLaserHaloMat);
    beamHalo.rotation.z = Math.PI / 2;
    beamHalo.position.y = 0.58;
    g.add(beamHalo);

    return g;
  }

  /**
   * Barriera Laser Alta — SLIDE UNDER!
   * Sleek suspended side emitters firing twin high horizontal laser beams with wide open slide clearance below.
   */
  private buildHighLaser(): THREE.Group {
    const g = new THREE.Group();
    g.add(makeGroundShadow(this.textures, 2.25, 0.8));

    // Twin sleek vertical side stanchions holding overhead emitter pods
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.65, 10), this.gunmetalMat);
      post.position.set(side * 1.0, 1.32, 0);
      g.add(post);

      const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.85, 8), this.brushedSilverMat);
      emitter.position.set(side * 0.96, 2.02, 0);
      g.add(emitter);

      const warn = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.24), this.amberGlowMat);
      warn.position.set(side * 0.96, 2.48, 0);
      g.add(warn);

      const glow = makeGlowSprite(this.textures, 0x00e5ff, 0.7, 0.72);
      glow.position.set(side * 0.76, 1.98, 0);
      g.add(glow);
    }

    // Top cross-bar
    const header = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.24, 0.3), this.darkTrimMat);
    header.position.y = 2.58;
    g.add(header);

    // Twin high cyan laser beams (at y=1.68 and y=2.12 -> clear open space under y=1.4 for back-slide!)
    for (const ly of [1.68, 2.12]) {
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.88, 12), this.cyanLaserCoreMat);
      core.rotation.z = Math.PI / 2;
      core.position.y = ly;
      g.add(core);

      const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.88, 12), this.cyanLaserHaloMat);
      halo.rotation.z = Math.PI / 2;
      halo.position.y = ly;
      g.add(halo);
    }

    return g;
  }

  /**
   * OGGETTO B (due_tipi_di_laser.jpeg): Tubo di Raffreddamento Sospeso — SLIDE UNDER!
   * Twin frosted blue cryogenic U-pipes hanging from telescopic ceiling struts with hazard stripes & gauges.
   */
  private buildCryoPipe(): THREE.Group {
    const g = new THREE.Group();
    g.add(makeGroundShadow(this.textures, 2.2, 0.9));

    // Twin ceiling telescopic hydraulic mounting struts
    for (const side of [-1, 1]) {
      const upperStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.1, 10), this.brushedSilverMat);
      upperStrut.position.set(side * 0.68, 3.65, 0);
      g.add(upperStrut);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.28, 10), this.cryoPipeBlueMat);
      collar.position.set(side * 0.68, 2.95, 0);
      g.add(collar);

      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.65, 0.68), this.gunmetalMat);
      clamp.position.set(side * 0.68, 2.1, 0);
      g.add(clamp);
    }

    // Twin horizontal frosted blue cryogenic pipes (U-looped at ends!)
    for (const py of [1.72, 2.2]) {
      for (const pz of [-0.22, 0.22]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 1.88, 14), this.cryoPipeBlueMat);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(0, py, pz);
        g.add(pipe);
      }
    }

    // Rounded U-bend end caps connecting upper & lower cryo pipes
    for (const side of [-1, 1]) {
      for (const pz of [-0.22, 0.22]) {
        const elbow = new THREE.Mesh(
          new THREE.TorusGeometry(0.24, 0.16, 10, 14, Math.PI),
          this.cryoPipeBlueMat
        );
        elbow.rotation.z = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        elbow.position.set(side * 0.94, 1.96, pz);
        g.add(elbow);
      }
      // Metallic pipe coupling rings
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 12), this.brushedSilverMat);
      ring.rotation.z = Math.PI / 2;
      ring.position.set(side * 0.85, 1.72, 0.22);
      g.add(ring);
    }

    // Center control manifold with yellow-black hazard chevron stripe & pressure dial
    const centerBlock = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.62, 0.72), this.gunmetalMat);
    centerBlock.position.set(0, 1.96, 0);
    g.add(centerBlock);

    const hazardPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.2), this.hazardMat);
    hazardPlate.position.set(0, 1.78, 0.37);
    g.add(hazardPlate);

    const statusLed = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.06), this.cyanLaserCoreMat);
    statusLed.position.set(0, 2.08, 0.36);
    g.add(statusLed);

    // Pressure gauge dial on top
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 14), this.brushedSilverMat);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(0.12, 2.42, 0.15);
    g.add(gauge);

    return g;
  }

  /**
   * BLOCCO DA EVITARE (blocco_da_evitare.jpeg): Tall dark metallic server monolith with
   * vertical ribbed sides, glowing cyan LED perimeter frame, and glowing red hexagon core!
   */
  private buildServerMonolith(): THREE.Group {
    const g = new THREE.Group();
    g.add(makeGroundShadow(this.textures, 2.1, 1.75));

    // Base plinth
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 1.38), this.darkTrimMat);
    base.position.y = 0.07;
    g.add(base);

    // Main dark brushed-metal monolith cabinet
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.62, 2.55, 1.24), this.gunmetalMat);
    body.position.y = 1.4;
    g.add(body);

    // Recessed front panel
    const frontPanel = new THREE.Mesh(new THREE.BoxGeometry(1.32, 2.22, 0.06), this.darkTrimMat);
    frontPanel.position.set(0, 1.4, 0.62);
    g.add(frontPanel);

    // Glowing cyan perimeter LED frame on front face!
    const topLed = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.46, 8), this.cyanLaserCoreMat);
    topLed.rotation.z = Math.PI / 2;
    topLed.position.set(0, 2.56, 0.65);
    g.add(topLed);

    const botLed = topLed.clone();
    botLed.position.y = 0.24;
    g.add(botLed);

    for (const side of [-1, 1]) {
      const sideLed = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 2.34, 8), this.cyanLaserCoreMat);
      sideLed.position.set(side * 0.73, 1.4, 0.65);
      g.add(sideLed);

      // Ribbed vertical side cooling fins (matching blocco_da_evitare.jpeg!)
      for (let r = -2; r <= 2; r++) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.32, 0.11), this.darkTrimMat);
        rib.position.set(side * 0.83, 1.4, r * 0.22);
        g.add(rib);
      }
    }

    // Prominent glowing RED HEXAGON stop emblem right in the center!
    const hexHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.38, 0.1, 6), this.darkTrimMat);
    hexHousing.rotation.x = Math.PI / 2;
    hexHousing.position.set(0, 1.42, 0.66);
    g.add(hexHousing);

    const redHex = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.13, 6), this.redCoreGlowMat);
    redHex.rotation.x = Math.PI / 2;
    redHex.position.set(0, 1.42, 0.68);
    g.add(redHex);

    const redAura = makeGlowSprite(this.textures, 0xff2a55, 1.25, 0.55);
    redAura.position.set(0, 1.42, 0.78);
    g.add(redAura);

    return g;
  }

  /**
   * CHIP TECNOLOGICO (chip.jpeg): Beveled hexagonal 3D PCB chip with gold trim, cyan circuits & lightning bolt!
   */
  public createChip(): THREE.Group {
    const g = new THREE.Group();

    const faceMat = new THREE.MeshStandardMaterial({
      map: this.textures.chipFace,
      emissive: 0x0ea5e9,
      emissiveMap: this.textures.chipFace,
      emissiveIntensity: 0.55,
      roughness: 0.25,
      metalness: 0.45,
    });

    // Extruded hexagon wafer (facing player while rotating smoothly!)
    const chipMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.11, 6),
      [this.goldMat, faceMat, faceMat]
    );
    chipMesh.rotation.x = Math.PI / 2;
    g.add(chipMesh);

    const halo = makeGlowSprite(this.textures, 0x38e8ff, 1.15, 0.42);
    g.add(halo);

    return g;
  }

  /**
   * All 5 detailed 3D Bonuses modeled from the user's reference artwork!
   */
  public createBonus(type: TommyBonusType): THREE.Group {
    const g = new THREE.Group();
    switch (type) {
      case 'magnet':
        return this.buildMagnetBonus(g);
      case 'battery':
        return this.buildBatteryBonus(g);
      case 'shield':
        return this.buildShieldBonus(g);
      case 'slowmo':
        return this.buildSlowmoBonus(g);
      case 'x2':
        return this.buildMultiplierBonus(g);
    }
  }

  /** CALAMITA A FORMA DI C (calamita.jpeg): Red metallic C-magnet with glowing cyan LED tubes & gold tips */
  private buildMagnetBonus(g: THREE.Group): THREE.Group {
    const body = new THREE.Group();
    body.rotation.z = Math.PI * 0.25;

    // Red metallic C-curve body (260° arc)
    const arc = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.14, 14, 28, Math.PI * 1.48),
      this.redMetalMat
    );
    arc.rotation.z = Math.PI * 0.26;
    body.add(arc);

    // Recessed glowing cyan LED inner/outer accent tube along the C-curve
    const ledArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.055, 8, 24, Math.PI * 1.38),
      this.cyanLaserCoreMat
    );
    ledArc.rotation.z = Math.PI * 0.31;
    ledArc.position.z = 0.11;
    body.add(ledArc);

    const ledArcBack = ledArc.clone();
    ledArcBack.position.z = -0.11;
    body.add(ledArcBack);

    // Gold magnetic pole caps + glowing blue electromagnetic rings at the two open tips
    for (const tipAngle of [Math.PI * 0.26, Math.PI * 1.74]) {
      const tx = Math.cos(tipAngle) * 0.46;
      const ty = Math.sin(tipAngle) * 0.46;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 12), this.goldMat);
      cap.position.set(tx, ty, 0);
      cap.rotation.z = tipAngle;
      body.add(cap);

      const poleGlow = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.028, 6, 14), this.cyanLaserCoreMat);
      poleGlow.position.set(tx * 1.0, ty * 1.0, 0);
      poleGlow.rotation.x = Math.PI / 2;
      body.add(poleGlow);
    }

    // Gold gear emblem on the spine of the C
    const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.32, 8), this.goldMat);
    gear.rotation.x = Math.PI / 2;
    gear.position.set(-0.46, 0, 0);
    body.add(gear);

    g.add(body);
    g.add(makeGlowSprite(this.textures, 0x00e5ff, 1.8, 0.45));
    return g;
  }

  /** BATTERIA STILO (batteria.jpeg): Dark brushed-metal cylinder with gold trim & 3 glowing green LED energy cells */
  private buildBatteryBonus(g: THREE.Group): THREE.Group {
    const body = new THREE.Group();
    body.rotation.z = -0.18;

    // Brushed metallic battery casing
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.96, 18), this.gunmetalMat);
    body.add(shell);

    // Rounded metallic top & bottom caps + positive terminal nub
    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.12, 18), this.brushedSilverMat);
    topCap.position.y = 0.54;
    body.add(topCap);

    const terminal = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 14), this.goldMat);
    terminal.position.y = 0.63;
    body.add(terminal);

    const botCap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.12, 18), this.brushedSilverMat);
    botCap.position.y = -0.54;
    body.add(botCap);

    // Gold trim rings
    for (const ry of [-0.42, 0.42]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.325, 0.022, 8, 20), this.goldMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = ry;
      body.add(ring);
    }

    // 3 glowing neon-green energy segments wrapped around window!
    for (const sy of [-0.22, 0.0, 0.22]) {
      const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.15, 16), this.greenLedMat);
      cell.position.y = sy;
      body.add(cell);
    }

    g.add(body);
    g.add(makeGlowSprite(this.textures, 0x22c55e, 1.9, 0.55));
    return g;
  }

  /** SCUDO ENERGETICO (scudo.jpeg): Faceted metallic hex core with gold trim, cyan shield face & hex force bubble */
  private buildShieldBonus(g: THREE.Group): THREE.Group {
    const faceMat = new THREE.MeshStandardMaterial({
      map: this.textures.shieldFace,
      emissive: 0x00d9ff,
      emissiveMap: this.textures.shieldFace,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.55,
    });

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.44, 1), this.brushedSilverMat);
    g.add(core);

    // Front & back glowing hexagonal shield faceplates
    const faceplate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 0.86, 6),
      [this.goldMat, faceMat, faceMat]
    );
    faceplate.rotation.x = Math.PI / 2;
    g.add(faceplate);

    // Translucent cyan hexagonal force-field sphere around it
    const bubble = new THREE.Mesh(
      new THREE.SphereGeometry(0.66, 16, 14),
      new THREE.MeshBasicMaterial({
        map: this.textures.hexShieldBubble,
        color: 0x3cf0ff,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    g.add(bubble);
    g.add(makeGlowSprite(this.textures, 0x00e5ff, 1.9, 0.48));
    return g;
  }

  /** RALLENTATORE (rallentatore.jpeg): Metallic sci-fi chronometer stopwatch with gold bezel & glowing hourglass */
  private buildSlowmoBonus(g: THREE.Group): THREE.Group {
    const dialMat = new THREE.MeshStandardMaterial({
      map: this.textures.slowmoFace,
      emissive: 0x0ea5e9,
      emissiveMap: this.textures.slowmoFace,
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.35,
    });

    // Metallic round watch body with glowing hourglass dial on both sides
    const watch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.48, 0.18, 24),
      [this.gunmetalMat, dialMat, dialMat]
    );
    watch.rotation.x = Math.PI / 2;
    g.add(watch);

    // Gold outer bezel ring + glowing cyan rim
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.065, 10, 24), this.goldMat);
    g.add(bezel);
    const cyanRim = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.025, 8, 24), this.cyanLaserCoreMat);
    g.add(cyanRim);

    // Top & side stopwatch crowns (like rallentatore.jpeg!)
    const topCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.16, 12), this.brushedSilverMat);
    topCrown.position.y = 0.58;
    g.add(topCrown);
    const sideCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.14, 12), this.brushedSilverMat);
    sideCrown.rotation.z = Math.PI / 2;
    sideCrown.position.x = 0.57;
    g.add(sideCrown);

    g.add(makeGlowSprite(this.textures, 0x38bdf8, 1.85, 0.46));
    return g;
  }

  /** MOLTIPLICATORE 2X (moltiplicatore.jpeg): Beveled steel & gold hexagonal medallion with glowing 2X */
  private buildMultiplierBonus(g: THREE.Group): THREE.Group {
    const faceMat = new THREE.MeshStandardMaterial({
      map: this.textures.multiplierFace,
      emissive: 0xfacc15,
      emissiveMap: this.textures.multiplierFace,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.45,
    });

    const medallion = new THREE.Mesh(
      new THREE.CylinderGeometry(0.54, 0.54, 0.16, 6),
      [this.goldMat, faceMat, faceMat]
    );
    medallion.rotation.x = Math.PI / 2;
    g.add(medallion);

    const outerHex = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.035, 6, 6), this.cyanLaserCoreMat);
    outerHex.rotation.z = Math.PI / 6;
    g.add(outerHex);

    g.add(makeGlowSprite(this.textures, 0xfde047, 1.9, 0.48));
    return g;
  }
}
