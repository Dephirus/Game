import * as THREE from 'three';
import { audio } from '../../core/audio';
import { createBatterySvg } from '../../ui/overlays';

export type TommyBonusType = 'magnet' | 'shield' | 'slowmo' | 'x2' | 'battery';

interface ObstacleEntity {
  mesh: THREE.Group;
  lane: number; // -1, 0, 1
  z: number;
  kind: 'low' | 'high' | 'full';
  hit: boolean;
}

interface ChipEntity {
  mesh: THREE.Group;
  lane: number;
  baseX: number;
  y: number;
  z: number;
  collected: boolean;
}

interface BonusEntity {
  mesh: THREE.Group;
  lane: number;
  z: number;
  type: TommyBonusType;
  collected: boolean;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

export interface TommyGameCallbacks {
  onGameOver: (score: number, chipsCollected: number, playedSeconds: number) => void;
  onPauseRequest: () => void;
  onMuteToggle: () => void;
}

const LANE_WIDTH = 2.35;
const LANE_X = [-LANE_WIDTH, 0, LANE_WIDTH];

export class TommyGame {
  private container: HTMLElement;
  private callbacks: TommyGameCallbacks;

  private rootEl!: HTMLElement;
  private canvasHost!: HTMLElement;
  private scoreEl!: HTMLElement;
  private livesEl!: HTMLElement;
  private bonusesEl!: HTMLElement;
  private bannerEl: HTMLElement | null = null;
  private muteBtn!: HTMLButtonElement;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;

  // Player rig
  private playerRoot!: THREE.Group;
  private playerBody!: THREE.Group;
  private leftLeg!: THREE.Group;
  private rightLeg!: THREE.Group;
  private leftArm!: THREE.Group;
  private rightArm!: THREE.Group;
  private hairSparks: THREE.Mesh[] = [];
  private shieldBubble!: THREE.Mesh;

  // Scrolling lab environment
  private labSegments: THREE.Group[] = [];
  private robotArms: THREE.Group[] = [];
  private floorStrips: THREE.Mesh[] = [];

  // Entities
  private obstacles: ObstacleEntity[] = [];
  private chips: ChipEntity[] = [];
  private bonuses: BonusEntity[] = [];
  private sparks: SparkParticle[] = [];

  // Gameplay state
  private running = false;
  private paused = false;
  private destroyed = false;
  private rafId = 0;
  private lastTime = 0;
  private playedSeconds = 0;

  private score = 0;
  private chipsCollected = 0;
  private lives = 3;
  private readonly maxLives = 3;
  private invulnTimer = 0;

  private currentLane = 1; // 0=left, 1=center, 2=right
  private playerX = 0;
  private playerY = 0;
  private velocityY = 0;
  private isJumping = false;
  private slideTimer = 0;

  private baseSpeed = 14.5; // Friendly start speed for 6-7yo
  private distanceRun = 0;
  private spawnTimer = 0.8;
  private bonusSpawnCooldown = 7.0;

  // Active bonus timers
  private magnetTimer = 0;
  private shieldTimer = 0;
  private slowmoTimer = 0;
  private x2Timer = 0;

  // Input tracking
  private touchStartX = 0;
  private touchStartY = 0;
  private touchHandled = false;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundResize: () => void;

  // Shared geometries/materials
  private sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
  private chipGeo = new THREE.BoxGeometry(0.55, 0.55, 0.14);

  constructor(container: HTMLElement, callbacks: TommyGameCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundResize = this.handleResize.bind(this);

    this.buildDom();
    this.initThree();
    this.buildLabEnvironment();
    this.buildTommyCharacter();
    this.attachInputListeners();
    this.updateHud();
  }

  private buildDom(): void {
    this.container.innerHTML = '';
    this.rootEl = document.createElement('div');
    this.rootEl.className = 'game-screen';
    this.rootEl.innerHTML = `
      <div class="game-canvas-host"></div>
      <div class="game-hud">
        <div class="hud-left">
          <div class="hud-score-box">
            <span class="hud-score-label">⚡ Chip & Punti</span>
            <span class="hud-score-value" id="tommy-score">0</span>
          </div>
          <div class="hud-lives" id="tommy-lives"></div>
        </div>
        <div class="hud-right">
          <div class="hud-controls-row">
            <button class="icon-btn" id="tommy-mute" aria-label="Audio">${audio.isMuted() ? '🔇' : '🔊'}</button>
            <button class="icon-btn" id="tommy-pause" aria-label="Pausa">⏸</button>
          </div>
        </div>
      </div>
      <div class="hud-bonuses" id="tommy-bonuses"></div>
      <div class="hint-bar" id="tommy-hint">👆 Scorri: ⬅️ ➡️ corsia • ⬆️ salta • ⬇️ scivola</div>
    `;
    this.container.appendChild(this.rootEl);

    this.canvasHost = this.rootEl.querySelector('.game-canvas-host') as HTMLElement;
    this.scoreEl = this.rootEl.querySelector('#tommy-score') as HTMLElement;
    this.livesEl = this.rootEl.querySelector('#tommy-lives') as HTMLElement;
    this.bonusesEl = this.rootEl.querySelector('#tommy-bonuses') as HTMLElement;
    this.muteBtn = this.rootEl.querySelector('#tommy-mute') as HTMLButtonElement;

    this.muteBtn.addEventListener('click', () => {
      this.callbacks.onMuteToggle();
      this.muteBtn.textContent = audio.isMuted() ? '🔇' : '🔊';
    });

    this.rootEl.querySelector('#tommy-pause')?.addEventListener('click', () => {
      audio.playClick();
      this.pause();
      this.callbacks.onPauseRequest();
    });

    // Fade out hint after 5 seconds
    window.setTimeout(() => {
      const hint = this.rootEl.querySelector('#tommy-hint') as HTMLElement | null;
      if (hint) hint.style.opacity = '0';
    }, 5200);
  }

  private initThree(): void {
    const w = this.canvasHost.clientWidth || window.innerWidth;
    const h = this.canvasHost.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07122c);
    this.scene.fog = new THREE.Fog(0x07122c, 26, 78);

    this.camera = new THREE.PerspectiveCamera(62, w / h, 0.1, 110);
    this.camera.position.set(0, 4.3, 6.4);
    this.camera.lookAt(0, 1.5, -10);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.canvasHost.appendChild(this.renderer.domElement);

    // Lighting — vibrant futuristic robotics lab
    const hemi = new THREE.HemisphereLight(0x88e5ff, 0x102044, 1.15);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xffffff, 1.25);
    dir.position.set(5, 14, 8);
    this.scene.add(dir);

    const cyanGlow = new THREE.PointLight(0x00d2ff, 2.0, 22);
    cyanGlow.position.set(0, 4.5, -6);
    this.scene.add(cyanGlow);
  }

  private buildLabEnvironment(): void {
    // Base endless reflective metal floor
    const floorGeo = new THREE.PlaneGeometry(14, 120);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x111f42,
      roughness: 0.35,
      metalness: 0.55,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -45);
    this.scene.add(floor);

    // 3 glowing lane divider rails
    const railMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    const outerRailMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    const railXPositions = [-LANE_WIDTH * 1.5, -LANE_WIDTH * 0.5, LANE_WIDTH * 0.5, LANE_WIDTH * 1.5];
    railXPositions.forEach((rx, idx) => {
      const mat = idx === 0 || idx === 3 ? outerRailMat : railMat;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 120), mat);
      rail.position.set(rx, 0.03, -45);
      this.scene.add(rail);
    });

    // Moving floor chevrons / strips for speed feeling
    const stripMat = new THREE.MeshBasicMaterial({ color: 0x1d4ed8, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 16; i++) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(LANE_WIDTH * 3, 0.32), stripMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(0, 0.02, 8 - i * 6);
      this.scene.add(strip);
      this.floorStrips.push(strip);
    }

    // Repeating futuristic robotics laboratory arch segments with animated robot arms & pods
    const segLength = 12;
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 });
    const neonBlueMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    const neonOrangeMat = new THREE.MeshBasicMaterial({ color: 0xff9f1c });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.35,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.4,
    });
    const botMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.25 });

    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Group();
      seg.position.z = 8 - i * segLength;

      // Left & Right arch pillars
      for (const side of [-1, 1]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 7.5, 0.9), pillarMat);
        pillar.position.set(side * 4.8, 3.75, 0);
        seg.add(pillar);

        // Glowing neon strip on pillar
        const glow = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.2, 0.2), side === -1 ? neonBlueMat : neonOrangeMat);
        glow.position.set(side * 4.32, 3.5, 0);
        seg.add(glow);

        // Side wall lab panel
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.5, segLength), pillarMat);
        wall.position.set(side * 5.6, 3.25, -segLength / 2);
        seg.add(wall);

        // Robot assembly pod along the wall
        const podBase = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.5, 12), pillarMat);
        podBase.position.set(side * 4.75, 0.25, -segLength / 2);
        seg.add(podBase);

        const podGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.4, 12), glassMat);
        podGlass.position.set(side * 4.75, 1.7, -segLength / 2);
        seg.add(podGlass);

        // Mini robot silhouette inside pod
        const miniBotBody = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.85, 0.45), botMat);
        miniBotBody.position.set(side * 4.75, 1.45, -segLength / 2);
        seg.add(miniBotBody);
        const miniBotHead = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.42), botMat);
        miniBotHead.position.set(side * 4.75, 2.15, -segLength / 2);
        seg.add(miniBotHead);
        const miniEye = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.1), neonBlueMat);
        miniEye.position.set(side * 4.75 - side * 0.2, 2.18, -segLength / 2);
        seg.add(miniEye);

        // Articulated robotic welding arm mounted high
        const armGroup = new THREE.Group();
        armGroup.position.set(side * 4.35, 5.2, -3.5);
        const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.7, 0.24), neonOrangeMat);
        upperArm.position.y = -0.75;
        armGroup.add(upperArm);
        const claw = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.42), neonBlueMat);
        claw.position.y = -1.6;
        armGroup.add(claw);
        armGroup.rotation.z = side * 0.35;
        armGroup.userData = { side, phase: i * 1.1 + (side > 0 ? 1.5 : 0) };
        seg.add(armGroup);
        this.robotArms.push(armGroup);
      }

      // Top overhead arch beam + light bar
      const topBeam = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.7, 0.9), pillarMat);
      topBeam.position.set(0, 7.2, 0);
      seg.add(topBeam);

      const ceilingLight = new THREE.Mesh(new THREE.BoxGeometry(6.5, 0.18, 0.35), neonBlueMat);
      ceilingLight.position.set(0, 6.8, 0);
      seg.add(ceilingLight);

      this.scene.add(seg);
      this.labSegments.push(seg);
    }
  }

  private buildTommyCharacter(): void {
    this.playerRoot = new THREE.Group();
    this.playerBody = new THREE.Group();
    this.playerRoot.add(this.playerBody);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4c7a1, roughness: 0.65 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.55 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1680f5, roughness: 0.4, metalness: 0.2 });
    const cyanTrimMat = new THREE.MeshBasicMaterial({ color: 0x22f2ff });
    const boltMat = new THREE.MeshBasicMaterial({ color: 0xffe600 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: 0x16213e, roughness: 0.6 });
    const shoeRedMat = new THREE.MeshStandardMaterial({ color: 0xe61c24, roughness: 0.32 });
    const shoeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 });
    const buckleGoldMat = new THREE.MeshStandardMaterial({ color: 0xffd700, metalness: 0.85, roughness: 0.2 });

    // Torso (Electric Blue Tech Jacket)
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.84, 0.46), jacketMat);
    torso.position.y = 1.18;
    this.playerBody.add(torso);

    // Glowing cyan jacket trim lines on back (visible from behind!)
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.48), cyanTrimMat);
    trimL.position.set(-0.22, 1.18, 0);
    this.playerBody.add(trimL);
    const trimR = trimL.clone();
    trimR.position.x = 0.22;
    this.playerBody.add(trimR);

    // Glowing yellow lightning emblem on back of jacket
    const boltTop = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.05), boltMat);
    boltTop.position.set(0.03, 1.3, 0.24);
    boltTop.rotation.z = -0.35;
    this.playerBody.add(boltTop);
    const boltBot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.05), boltMat);
    boltBot.position.set(-0.03, 1.12, 0.24);
    boltBot.rotation.z = -0.35;
    this.playerBody.add(boltBot);

    // Shorts
    const shorts = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.36, 0.44), shortsMat);
    shorts.position.y = 0.66;
    this.playerBody.add(shorts);

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 16), skinMat);
    head.position.y = 1.94;
    this.playerBody.add(head);

    // Cute ears
    const earGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const earL = new THREE.Mesh(earGeo, skinMat);
    earL.position.set(-0.41, 1.92, 0);
    this.playerBody.add(earL);
    const earR = earL.clone();
    earR.position.x = 0.41;
    this.playerBody.add(earR);

    // Hair base cap
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.44, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hairCap.position.set(0, 1.97, 0.02);
    this.playerBody.add(hairCap);

    // Spiky "Son of the Lightning God" hair spikes!
    const spikeConfigs = [
      { pos: [0, 2.48, 0.0], rot: [0.22, 0, 0], r: 0.16, h: 0.56 },
      { pos: [-0.22, 2.42, 0.05], rot: [0.25, 0, 0.38], r: 0.15, h: 0.52 },
      { pos: [0.22, 2.42, 0.05], rot: [0.25, 0, -0.38], r: 0.15, h: 0.52 },
      { pos: [-0.36, 2.25, 0.12], rot: [0.35, 0, 0.72], r: 0.13, h: 0.44 },
      { pos: [0.36, 2.25, 0.12], rot: [0.35, 0, -0.72], r: 0.13, h: 0.44 },
      { pos: [0, 2.34, 0.25], rot: [0.75, 0, 0], r: 0.15, h: 0.5 },
      { pos: [-0.2, 2.24, 0.26], rot: [0.78, 0, 0.35], r: 0.13, h: 0.45 },
      { pos: [0.2, 2.24, 0.26], rot: [0.78, 0, -0.35], r: 0.13, h: 0.45 },
    ];
    for (const sc of spikeConfigs) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(sc.r, sc.h, 6), hairMat);
      spike.position.set(sc.pos[0], sc.pos[1], sc.pos[2]);
      spike.rotation.set(sc.rot[0], sc.rot[1], sc.rot[2]);
      this.playerBody.add(spike);
    }

    // Crackling lightning aura sparks around Tommy's spiky hair
    const sparkYellow = new THREE.MeshBasicMaterial({ color: 0xffe600 });
    const sparkCyan = new THREE.MeshBasicMaterial({ color: 0x00f5ff });
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), i % 2 === 0 ? sparkYellow : sparkCyan);
      s.userData = { angle: (i / 6) * Math.PI * 2, radius: 0.56, baseY: 2.35 + (i % 2) * 0.16 };
      this.playerBody.add(s);
      this.hairSparks.push(s);
    }

    // Arms with tech gloves
    const makeArm = (side: number) => {
      const g = new THREE.Group();
      g.position.set(side * 0.49, 1.46, 0);
      const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.22), jacketMat);
      sleeve.position.y = -0.1;
      g.add(sleeve);
      const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.32, 0.18), skinMat);
      forearm.position.y = -0.36;
      g.add(forearm);
      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.18, 0.21), cyanTrimMat);
      glove.position.y = -0.54;
      g.add(glove);
      return g;
    };
    this.leftArm = makeArm(-1);
    this.rightArm = makeArm(1);
    this.playerBody.add(this.leftArm, this.rightArm);

    // Legs with ICONIC SONIC SPEED SHOES (Red body, white strap, gold buckle, white sole!)
    const makeLeg = (side: number) => {
      const g = new THREE.Group();
      g.position.set(side * 0.21, 0.62, 0);

      const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.24), skinMat);
      thigh.position.y = -0.22;
      g.add(thigh);

      // Sonic Sneaker Group
      const shoe = new THREE.Group();
      shoe.position.set(0, -0.48, -0.06);

      // White thick sole
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.58), shoeWhiteMat);
      sole.position.y = -0.09;
      shoe.add(sole);

      // Bright red upper sneaker
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.54), shoeRedMat);
      upper.position.y = 0.04;
      shoe.add(upper);

      // Iconic white horizontal stripe across sneaker
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.14), shoeWhiteMat);
      strap.position.set(0, 0.05, -0.02);
      shoe.add(strap);

      // Shiny gold buckle on outer side of shoe
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.12), buckleGoldMat);
      buckle.position.set(side * 0.17, 0.05, -0.02);
      shoe.add(buckle);

      // White ankle cuff
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.09, 0.27), shoeWhiteMat);
      cuff.position.set(0, 0.18, 0.11);
      shoe.add(cuff);

      g.add(shoe);
      return g;
    };
    this.leftLeg = makeLeg(-1);
    this.rightLeg = makeLeg(1);
    this.playerBody.add(this.leftLeg, this.rightLeg);

    // Energy Shield bubble (shown when shield bonus active)
    this.shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(1.45, 18, 16),
      new THREE.MeshBasicMaterial({
        color: 0x00f5ff,
        transparent: true,
        opacity: 0.26,
        wireframe: false,
      })
    );
    this.shieldBubble.position.y = 1.25;
    this.shieldBubble.visible = false;
    this.playerRoot.add(this.shieldBubble);

    this.scene.add(this.playerRoot);
  }

  private attachInputListeners(): void {
    this.rootEl.addEventListener(
      'touchstart',
      (e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        const t = e.touches[0];
        this.touchStartX = t.clientX;
        this.touchStartY = t.clientY;
        this.touchHandled = false;
      },
      { passive: true }
    );

    this.rootEl.addEventListener(
      'touchmove',
      (e) => {
        if (this.touchHandled || this.paused || !this.running) return;
        const t = e.touches[0];
        const dx = t.clientX - this.touchStartX;
        const dy = t.clientY - this.touchStartY;
        const threshold = 24;
        if (Math.abs(dx) > threshold || Math.abs(dy) > threshold) {
          this.touchHandled = true;
          if (Math.abs(dx) > Math.abs(dy)) {
            if (dx > 0) this.moveLane(1);
            else this.moveLane(-1);
          } else {
            if (dy < 0) this.jump();
            else this.slide();
          }
        }
      },
      { passive: true }
    );

    // Pointer fallback for mouse testing
    let mouseDown = false;
    this.rootEl.addEventListener('mousedown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      mouseDown = true;
      this.touchStartX = e.clientX;
      this.touchStartY = e.clientY;
      this.touchHandled = false;
    });
    this.rootEl.addEventListener('mousemove', (e) => {
      if (!mouseDown || this.touchHandled || this.paused || !this.running) return;
      const dx = e.clientX - this.touchStartX;
      const dy = e.clientY - this.touchStartY;
      if (Math.abs(dx) > 28 || Math.abs(dy) > 28) {
        this.touchHandled = true;
        if (Math.abs(dx) > Math.abs(dy)) {
          this.moveLane(dx > 0 ? 1 : -1);
        } else {
          if (dy < 0) this.jump();
          else this.slide();
        }
      }
    });
    window.addEventListener('mouseup', () => {
      mouseDown = false;
    });

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('resize', this.boundResize);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.running || this.paused) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.moveLane(-1);
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.moveLane(1);
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ' ') this.jump();
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') this.slide();
  }

  private handleResize(): void {
    if (this.destroyed || !this.renderer || !this.camera) return;
    const w = this.canvasHost.clientWidth || window.innerWidth;
    const h = this.canvasHost.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private moveLane(delta: number): void {
    const next = Math.max(0, Math.min(2, this.currentLane + delta));
    if (next !== this.currentLane) {
      this.currentLane = next;
      audio.playLaneSwitch();
    }
  }

  private jump(): void {
    if (!this.isJumping) {
      this.isJumping = true;
      this.slideTimer = 0;
      this.velocityY = 12.2;
      audio.playJump();
      this.spawnSparks(this.playerX, 0.3, 0, 0x00f5ff, 8);
    }
  }

  private slide(): void {
    if (this.isJumping) {
      // Fast drop slam into slide
      this.velocityY = -18;
    }
    this.slideTimer = 0.72;
    audio.playSlide();
  }

  private spawnWave(): void {
    const zStart = -66;
    const lanes = [0, 1, 2];
    // Shuffle lanes
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }

    // 1 or 2 obstacles max (always leaving at least 1 clear lane for 6-7yo friendliness)
    const obstacleCount = Math.random() < 0.58 ? 1 : 2;
    const blockedLanes = new Set<number>();

    for (let i = 0; i < obstacleCount; i++) {
      const laneIdx = lanes[i];
      blockedLanes.add(laneIdx);
      const r = Math.random();
      const kind: ObstacleEntity['kind'] = r < 0.36 ? 'low' : r < 0.68 ? 'high' : 'full';
      this.createObstacle(laneIdx, zStart, kind);
    }

    // Spawn a line of 4 microchips in the open lane (or arcing over a low obstacle)
    const chipLane = lanes[obstacleCount] ?? lanes[0];
    const chipCount = 4;
    for (let c = 0; c < chipCount; c++) {
      this.createChip(chipLane, zStart + 4 - c * 2.4, 0.95);
    }

    // Occasionally spawn one of the 5 bonuses on the open lane
    if (this.bonusSpawnCooldown <= 0) {
      this.bonusSpawnCooldown = 8.5 + Math.random() * 5.0;
      const types: TommyBonusType[] = ['magnet', 'shield', 'slowmo', 'x2', 'battery'];
      // Slightly higher chance of battery when missing lives
      const chosen =
        this.lives < this.maxLives && Math.random() < 0.36
          ? 'battery'
          : types[Math.floor(Math.random() * types.length)];
      this.createBonus(chipLane, zStart - 10, chosen);
    }
  }

  private createObstacle(laneIdx: number, z: number, kind: ObstacleEntity['kind']): void {
    const g = new THREE.Group();
    const x = LANE_X[laneIdx];
    g.position.set(x, 0, z);

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 });
    const warnMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0xea580c, emissiveIntensity: 0.4 });
    const laserMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });

    if (kind === 'low') {
      // Low glowing laser hurdle — JUMP OVER!
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.15, 8), frameMat);
      postL.position.set(-0.9, 0.58, 0);
      const postR = postL.clone();
      postR.position.x = 0.9;
      const beam1 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.24, 0.22), laserMat);
      beam1.position.y = 0.88;
      const beam2 = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.18), warnMat);
      beam2.position.y = 0.42;
      g.add(postL, postR, beam1, beam2);
    } else if (kind === 'high') {
      // Overhead robotic beam — SLIDE UNDER!
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.0, 0.3), frameMat);
      postL.position.set(-0.98, 1.5, 0);
      const postR = postL.clone();
      postR.position.x = 0.98;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.05, 0.55), warnMat);
      bar.position.y = 2.08;
      const laserUnder = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.22), laserMat);
      laserUnder.position.y = 1.48;
      g.add(postL, postR, bar, laserUnder);
    } else {
      // Full robot assembly crate — CHANGE LANE!
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(1.75, 2.15, 1.4),
        new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.65, roughness: 0.35 })
      );
      crate.position.y = 1.08;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.35, 1.46), warnMat);
      stripe.position.y = 1.25;
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.28, 0.1), laserMat);
      eye.position.set(0, 1.78, 0.72);
      g.add(crate, stripe, eye);
    }

    this.scene.add(g);
    this.obstacles.push({ mesh: g, lane: laneIdx - 1, z, kind, hit: false });
  }

  private createChip(laneIdx: number, z: number, y: number): void {
    const g = new THREE.Group();
    const x = LANE_X[laneIdx];
    g.position.set(x, y, z);

    const body = new THREE.Mesh(
      this.chipGeo,
      new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x0284c7,
        emissiveIntensity: 0.65,
        metalness: 0.7,
        roughness: 0.2,
      })
    );
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.32, 0.18),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    g.add(body, core);

    this.scene.add(g);
    this.chips.push({ mesh: g, lane: laneIdx - 1, baseX: x, y, z, collected: false });
  }

  private createBonus(laneIdx: number, z: number, type: TommyBonusType): void {
    const g = new THREE.Group();
    const x = LANE_X[laneIdx];
    g.position.set(x, 1.25, z);

    const colorMap: Record<TommyBonusType, number> = {
      magnet: 0xef4444,
      shield: 0x00f5ff,
      slowmo: 0xa855f7,
      x2: 0xfacc15,
      battery: 0x22c55e,
    };

    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55, 0),
      new THREE.MeshStandardMaterial({
        color: colorMap[type],
        emissive: colorMap[type],
        emissiveIntensity: 0.7,
        roughness: 0.2,
      })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.07, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    g.add(orb, ring);

    this.scene.add(g);
    this.bonuses.push({ mesh: g, lane: laneIdx - 1, z, type, collected: false });
  }

  private spawnSparks(x: number, y: number, z: number, colorHex: number, count: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 6,
        vy: Math.random() * 5 + 1.5,
        vz: (Math.random() - 0.5) * 6,
        life: 0.45,
        maxLife: 0.45,
      });
    }
  }

  private showBanner(text: string): void {
    if (this.bannerEl) this.bannerEl.remove();
    const el = document.createElement('div');
    el.className = 'hud-banner';
    el.textContent = text;
    this.rootEl.appendChild(el);
    this.bannerEl = el;
    window.setTimeout(() => {
      if (this.bannerEl === el) {
        el.remove();
        this.bannerEl = null;
      }
    }, 1500);
  }

  private activateBonus(type: TommyBonusType): void {
    audio.playBonus();
    this.spawnSparks(this.playerX, 1.3, 0, 0xfacc15, 14);
    switch (type) {
      case 'magnet':
        this.magnetTimer = 8.5;
        this.showBanner('🧲 CALAMITA CHIP!');
        break;
      case 'shield':
        this.shieldTimer = 12.0;
        this.showBanner('🛡️ SCUDO ENERGETICO!');
        break;
      case 'slowmo':
        this.slowmoTimer = 7.0;
        this.showBanner('⏱️ RALLENTATORE!');
        break;
      case 'x2':
        this.x2Timer = 10.0;
        this.showBanner('✨ PUNTI x2!');
        break;
      case 'battery':
        if (this.lives < this.maxLives) {
          this.lives++;
          this.showBanner('🔋 +1 BATTERIA RICARICATA!');
        } else {
          this.score += 100;
          this.showBanner('🔋 SUPER CARICA +100!');
        }
        break;
    }
    this.updateHud();
  }

  private handleHit(): void {
    if (this.invulnTimer > 0) return;

    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      this.invulnTimer = 1.0;
      audio.playShieldBlock();
      this.spawnSparks(this.playerX, 1.3, 0, 0x00f5ff, 16);
      this.showBanner('🛡️ SCUDO SALVATO!');
      this.updateHud();
      return;
    }

    this.lives--;
    this.invulnTimer = 1.7;
    audio.playHit();
    this.spawnSparks(this.playerX, 1.1, 0, 0xff4444, 14);
    this.updateHud();

    if (this.lives <= 0) {
      this.running = false;
      this.callbacks.onGameOver(Math.floor(this.score), this.chipsCollected, this.playedSeconds);
    } else {
      this.showBanner(
        this.lives === 1
          ? '⚡ Attento! Resta 1 batteria!'
          : `⚡ Attento! Restano ${this.lives} batterie!`
      );
    }
  }

  private updateHud(): void {
    this.scoreEl.textContent = String(Math.floor(this.score));

    // Render 3 batteries
    let html = '';
    for (let i = 0; i < this.maxLives; i++) {
      html += `<span class="life-icon ${i < this.lives ? '' : 'lost'}">${createBatterySvg(i < this.lives)}</span>`;
    }
    this.livesEl.innerHTML = html;

    // Render active bonuses
    const pills: string[] = [];
    if (this.magnetTimer > 0) pills.push(`<div class="bonus-pill">🧲 ${Math.ceil(this.magnetTimer)}s</div>`);
    if (this.shieldTimer > 0) pills.push(`<div class="bonus-pill">🛡️ ${Math.ceil(this.shieldTimer)}s</div>`);
    if (this.slowmoTimer > 0) pills.push(`<div class="bonus-pill">⏱️ ${Math.ceil(this.slowmoTimer)}s</div>`);
    if (this.x2Timer > 0) pills.push(`<div class="bonus-pill">✨ x2 (${Math.ceil(this.x2Timer)}s)</div>`);
    this.bonusesEl.innerHTML = pills.join('');
  }

  start(): void {
    this.running = true;
    this.paused = false;
    this.lastTime = performance.now();
    audio.startMusic('tommy');
    this.loop(this.lastTime);
  }

  pause(): void {
    this.paused = true;
  }

  resume(): void {
    if (!this.running) return;
    this.paused = false;
    this.lastTime = performance.now();
  }

  destroy(): void {
    this.destroyed = true;
    this.running = false;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('resize', this.boundResize);
    this.renderer?.dispose();
    this.container.innerHTML = '';
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (!this.running || this.paused) {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.playedSeconds += rawDt;

    // Bonus timers
    const prevBonusSum =
      Math.ceil(this.magnetTimer) +
      Math.ceil(this.shieldTimer) +
      Math.ceil(this.slowmoTimer) +
      Math.ceil(this.x2Timer);

    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - rawDt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - rawDt);
    if (this.slowmoTimer > 0) this.slowmoTimer = Math.max(0, this.slowmoTimer - rawDt);
    if (this.x2Timer > 0) this.x2Timer = Math.max(0, this.x2Timer - rawDt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - rawDt);

    const slowFactor = this.slowmoTimer > 0 ? 0.56 : 1.0;
    const speed = Math.min(27, this.baseSpeed + this.distanceRun * 0.0085) * slowFactor;
    const dz = speed * rawDt;
    this.distanceRun += dz;

    const mult = this.x2Timer > 0 ? 2 : 1;
    this.score += dz * 0.65 * mult;

    // Update player lane position smoothly
    const targetX = LANE_X[this.currentLane];
    const diffX = targetX - this.playerX;
    this.playerX += diffX * Math.min(1, rawDt * 14);
    this.playerRoot.position.x = this.playerX;

    // Jump physics
    if (this.isJumping) {
      this.playerY += this.velocityY * rawDt;
      this.velocityY -= 32 * rawDt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.velocityY = 0;
        this.isJumping = false;
      }
    }
    this.playerRoot.position.y = this.playerY;

    // Slide animation & scale
    if (this.slideTimer > 0) {
      this.slideTimer = Math.max(0, this.slideTimer - rawDt);
      this.playerBody.scale.y = THREE.MathUtils.lerp(this.playerBody.scale.y, 0.52, rawDt * 18);
      this.playerBody.rotation.x = THREE.MathUtils.lerp(this.playerBody.rotation.x, 0.45, rawDt * 16);
    } else {
      this.playerBody.scale.y = THREE.MathUtils.lerp(this.playerBody.scale.y, 1.0, rawDt * 14);
      this.playerBody.rotation.x = THREE.MathUtils.lerp(this.playerBody.rotation.x, 0.08, rawDt * 12);
    }

    // Lean slightly when switching lanes
    this.playerBody.rotation.z = THREE.MathUtils.clamp(-diffX * 0.16, -0.35, 0.35);

    // Running leg/arm cycle
    const t = now * 0.015 * slowFactor;
    if (!this.isJumping && this.slideTimer <= 0) {
      this.leftLeg.rotation.x = Math.sin(t) * 0.95;
      this.rightLeg.rotation.x = -Math.sin(t) * 0.95;
      this.leftArm.rotation.x = -Math.sin(t) * 0.75;
      this.rightArm.rotation.x = Math.sin(t) * 0.75;
      this.playerBody.position.y = Math.abs(Math.sin(t)) * 0.12;
    } else if (this.isJumping) {
      this.leftLeg.rotation.x = 0.55;
      this.rightLeg.rotation.x = -0.35;
      this.leftArm.rotation.x = -0.9;
      this.rightArm.rotation.x = -0.9;
    }

    // Orbiting lightning sparks around Tommy's spiky hair
    this.hairSparks.forEach((s, idx) => {
      const a = s.userData.angle + now * 0.005 * (idx % 2 === 0 ? 1 : -1);
      s.position.set(
        Math.cos(a) * s.userData.radius,
        s.userData.baseY + Math.sin(now * 0.012 + idx) * 0.12,
        Math.sin(a) * s.userData.radius * 0.6
      );
      s.rotation.y += rawDt * 8;
    });

    // Blinking when invulnerable + shield bubble
    this.playerBody.visible = this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 14) % 2 === 0;
    this.shieldBubble.visible = this.shieldTimer > 0;
    if (this.shieldBubble.visible) {
      this.shieldBubble.rotation.y += rawDt * 2.5;
    }

    // Scroll laboratory segments & animate robotic arms
    for (const seg of this.labSegments) {
      seg.position.z += dz;
      if (seg.position.z > 16) {
        seg.position.z -= 8 * 12;
      }
    }
    for (const strip of this.floorStrips) {
      strip.position.z += dz;
      if (strip.position.z > 12) strip.position.z -= 16 * 6;
    }
    for (const arm of this.robotArms) {
      const side = arm.userData.side as number;
      const phase = arm.userData.phase as number;
      arm.rotation.z = side * (0.35 + Math.sin(now * 0.0025 + phase) * 0.25);
    }

    // Spawn waves
    this.spawnTimer -= rawDt * slowFactor;
    this.bonusSpawnCooldown -= rawDt;
    if (this.spawnTimer <= 0) {
      this.spawnWave();
      this.spawnTimer = Math.max(0.75, 1.55 - this.distanceRun * 0.0005);
    }

    // Update obstacles & collision
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      ob.z += dz;
      ob.mesh.position.z = ob.z;

      if (!ob.hit && Math.abs(ob.z) < 0.85) {
        const obX = LANE_X[ob.lane + 1];
        if (Math.abs(this.playerX - obX) < 1.05) {
          const clearedLow = ob.kind === 'low' && this.playerY > 0.95;
          const clearedHigh = ob.kind === 'high' && this.slideTimer > 0;
          if (!clearedLow && !clearedHigh) {
            ob.hit = true;
            this.handleHit();
          }
        }
      }

      if (ob.z > 10) {
        this.scene.remove(ob.mesh);
        this.obstacles.splice(i, 1);
      }
    }

    // Update chips
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const ch = this.chips[i];
      ch.z += dz;
      ch.mesh.rotation.y += rawDt * 4.5;

      // Magnet pulls chips toward Tommy!
      if (this.magnetTimer > 0 && ch.z > -16 && ch.z < 2) {
        ch.mesh.position.x = THREE.MathUtils.lerp(ch.mesh.position.x, this.playerX, rawDt * 9);
        ch.mesh.position.y = THREE.MathUtils.lerp(ch.mesh.position.y, this.playerY + 1.1, rawDt * 9);
      }
      ch.mesh.position.z = ch.z;

      if (
        !ch.collected &&
        Math.abs(ch.z) < 1.05 &&
        Math.abs(ch.mesh.position.x - this.playerX) < 1.1 &&
        Math.abs(ch.mesh.position.y - (this.playerY + 1.0)) < 1.35
      ) {
        ch.collected = true;
        this.chipsCollected++;
        this.score += 10 * mult;
        audio.playChip();
        this.spawnSparks(ch.mesh.position.x, ch.mesh.position.y, ch.z, 0xfacc15, 5);
        this.scene.remove(ch.mesh);
        this.chips.splice(i, 1);
        continue;
      }

      if (ch.z > 8) {
        this.scene.remove(ch.mesh);
        this.chips.splice(i, 1);
      }
    }

    // Update bonuses
    for (let i = this.bonuses.length - 1; i >= 0; i--) {
      const b = this.bonuses[i];
      b.z += dz;
      b.mesh.position.z = b.z;
      b.mesh.position.y = 1.25 + Math.sin(now * 0.006) * 0.22;
      b.mesh.rotation.y += rawDt * 3.5;

      if (
        !b.collected &&
        Math.abs(b.z) < 1.15 &&
        Math.abs(b.mesh.position.x - this.playerX) < 1.2
      ) {
        b.collected = true;
        this.activateBonus(b.type);
        this.scene.remove(b.mesh);
        this.bonuses.splice(i, 1);
        continue;
      }

      if (b.z > 8) {
        this.scene.remove(b.mesh);
        this.bonuses.splice(i, 1);
      }
    }

    // Update spark particles
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= rawDt;
      sp.mesh.position.x += sp.vx * rawDt;
      sp.mesh.position.y += sp.vy * rawDt;
      sp.mesh.position.z += sp.vz * rawDt;
      sp.vy -= 12 * rawDt;
      const scale = Math.max(0.01, sp.life / sp.maxLife);
      sp.mesh.scale.setScalar(scale);
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        this.sparks.splice(i, 1);
      }
    }

    // Subtle camera follow
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, this.playerX * 0.35, rawDt * 5);
    this.camera.lookAt(this.playerX * 0.2, 1.5, -10);

    // Refresh HUD score & bonus countdowns
    this.scoreEl.textContent = String(Math.floor(this.score));
    const newBonusSum =
      Math.ceil(this.magnetTimer) +
      Math.ceil(this.shieldTimer) +
      Math.ceil(this.slowmoTimer) +
      Math.ceil(this.x2Timer);
    if (newBonusSum !== prevBonusSum) {
      this.updateHud();
    }

    this.renderer.render(this.scene, this.camera);
  };
}
