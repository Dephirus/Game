import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { audio } from '../../core/audio';
import { createBatterySvg } from '../../ui/overlays';
import { createTommyTextures, TommyTexturePack } from './tommyTextures';
import { TommyCharacterRig } from './tommyModel';
import { LabEnvironment } from './tommyEnvironment';
import { TommyBonusType, TommyEntityFactory, TommyObstacleKind } from './tommyEntities';

export type { TommyBonusType };

interface ObstacleEntity {
  mesh: THREE.Group;
  lane: number; // -1, 0, 1
  z: number;
  kind: TommyObstacleKind;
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
  private playerLight!: THREE.PointLight;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private textures!: TommyTexturePack;
  private tommyRig!: TommyCharacterRig;
  private labEnv!: LabEnvironment;
  private entityFactory!: TommyEntityFactory;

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
  private footSparkTimer = 0;

  private baseSpeed = 14.5;
  private distanceRun = 0;
  private spawnTimer = 0.85;
  private bonusSpawnCooldown = 6.5;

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

  private sparkGeo = new THREE.OctahedronGeometry(0.095, 0);

  constructor(container: HTMLElement, callbacks: TommyGameCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundResize = this.handleResize.bind(this);

    this.buildDom();
    this.initThree();

    this.textures = createTommyTextures();
    this.labEnv = new LabEnvironment(this.scene, this.textures, LANE_WIDTH);
    this.entityFactory = new TommyEntityFactory(this.textures);
    this.tommyRig = new TommyCharacterRig(this.textures);
    this.scene.add(this.tommyRig.root);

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

    window.setTimeout(() => {
      const hint = this.rootEl.querySelector('#tommy-hint') as HTMLElement | null;
      if (hint) hint.style.opacity = '0';
    }, 5200);
  }

  private initThree(): void {
    const w = this.canvasHost.clientWidth || window.innerWidth;
    const h = this.canvasHost.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x061024);
    // Atmospheric corridor fog for depth and crisp distant fade-in
    this.scene.fog = new THREE.FogExp2(0x061229, 0.0175);

    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 115);
    this.camera.position.set(0, 3.85, 5.75);
    this.camera.lookAt(0, 1.45, -12);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // Vivid, contrasted game/comic aesthetic with ACES tone mapping (lightweight & crisp on mobile)
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.canvasHost.appendChild(this.renderer.domElement);

    // Lightweight procedural PBR environment map so GLB metallic/roughness textures gleam vividly offline
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    // Rich dynamic multi-color lab lighting
    const hemi = new THREE.HemisphereLight(0x9be7ff, 0x0d1b36, 1.15);
    this.scene.add(hemi);

    // Key directional light from above-front-left for crisp sculptural shading on Tommy & props
    const keyLight = new THREE.DirectionalLight(0xf0f9ff, 1.55);
    keyLight.position.set(-4, 11, 7);
    this.scene.add(keyLight);

    // Warm amber rim light from the right corridor wall (echoes laboratorio.jpeg right amber neons!)
    const warmRim = new THREE.DirectionalLight(0xffbe55, 0.72);
    warmRim.position.set(7, 5, -4);
    this.scene.add(warmRim);

    // Dynamic cyan point light tracking Tommy as he moves between lanes
    this.playerLight = new THREE.PointLight(0x28e5ff, 2.2, 16);
    this.playerLight.position.set(0, 3.2, 1.6);
    this.scene.add(this.playerLight);

    // Distant horizon corridor glow light
    const corridorGlow = new THREE.PointLight(0x00c8ff, 2.5, 34);
    corridorGlow.position.set(0, 4.2, -22);
    this.scene.add(corridorGlow);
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
            this.moveLane(dx > 0 ? 1 : -1);
          } else {
            if (dy < 0) this.jump();
            else this.slide();
          }
        }
      },
      { passive: true }
    );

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
      this.spawnSparks(this.playerX, 0.3, 0.1, 0x38e8ff, 5);
    }
  }

  private jump(): void {
    if (!this.isJumping) {
      this.isJumping = true;
      this.slideTimer = 0;
      this.velocityY = 12.6;
      audio.playJump();
      this.spawnSparks(this.playerX, 0.25, 0, 0x00f5ff, 9);
    }
  }

  private slide(): void {
    if (this.isJumping) {
      this.velocityY = -19;
    }
    this.slideTimer = 0.78;
    audio.playSlide();
    this.spawnSparks(this.playerX, 0.22, -0.2, 0xffe600, 8);
  }

  private spawnWave(): void {
    const zStart = -68;
    const lanes = [0, 1, 2];
    for (let i = lanes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }

    // 1 or 2 obstacles max (always leaving at least 1 clear path for 6-7yo friendliness)
    const obstacleCount = Math.random() < 0.56 ? 1 : 2;
    let firstLowLaserLane: number | null = null;

    for (let i = 0; i < obstacleCount; i++) {
      const laneIdx = lanes[i];
      const r = Math.random();
      // Mix all 4 obstacle types: Low Laser (jump), High Laser (slide), Cryo Pipe (slide), Server Block (dodge)
      let kind: TommyObstacleKind;
      if (r < 0.28) {
        kind = 'low_laser';
        firstLowLaserLane = laneIdx;
      } else if (r < 0.48) {
        kind = 'high_laser';
      } else if (r < 0.68) {
        kind = 'high_pipe';
      } else {
        kind = 'server_block';
      }
      this.createObstacle(laneIdx, zStart, kind);
    }

    // Spawn hexagonal tech chips in open lane OR arcing enticingly over a low laser!
    if (firstLowLaserLane !== null && Math.random() < 0.45) {
      const arcHeights = [0.95, 1.85, 2.25, 1.85, 0.95];
      arcHeights.forEach((cy, idx) => {
        this.createChip(firstLowLaserLane!, zStart + 4.4 - idx * 2.2, cy);
      });
    } else {
      const chipLane = lanes[obstacleCount] ?? lanes[0];
      for (let c = 0; c < 4; c++) {
        this.createChip(chipLane, zStart + 4.2 - c * 2.4, 0.98);
      }
    }

    // Spawn one of the 5 detailed 3D bonuses periodically
    if (this.bonusSpawnCooldown <= 0) {
      this.bonusSpawnCooldown = 8.0 + Math.random() * 4.5;
      const types: TommyBonusType[] = ['magnet', 'shield', 'slowmo', 'x2', 'battery'];
      const chosen =
        this.lives < this.maxLives && Math.random() < 0.38
          ? 'battery'
          : types[Math.floor(Math.random() * types.length)];
      const bonusLane = lanes[obstacleCount] ?? lanes[0];
      this.createBonus(bonusLane, zStart - 11, chosen);
    }
  }

  private createObstacle(laneIdx: number, z: number, kind: TommyObstacleKind): void {
    const mesh = this.entityFactory.createObstacle(kind);
    mesh.position.set(LANE_X[laneIdx], 0, z);
    this.scene.add(mesh);
    this.obstacles.push({ mesh, lane: laneIdx - 1, z, kind, hit: false });
  }

  private createChip(laneIdx: number, z: number, y: number): void {
    const mesh = this.entityFactory.createChip();
    const x = LANE_X[laneIdx];
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.chips.push({ mesh, lane: laneIdx - 1, baseX: x, y, z, collected: false });
  }

  private createBonus(laneIdx: number, z: number, type: TommyBonusType): void {
    const mesh = this.entityFactory.createBonus(type);
    mesh.position.set(LANE_X[laneIdx], 1.25, z);
    this.scene.add(mesh);
    this.bonuses.push({ mesh, lane: laneIdx - 1, z, type, collected: false });
  }

  private spawnSparks(x: number, y: number, z: number, colorHex: number, count: number): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.set(x, y, z);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 5.8,
        vy: Math.random() * 4.8 + 1.2,
        vz: (Math.random() - 0.5) * 5.0 + 2.0,
        life: 0.42,
        maxLife: 0.42,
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
    this.spawnSparks(this.playerX, 1.35, 0, 0xfde047, 15);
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
        this.showBanner('✨ PUNTI 2X!');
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
      this.spawnSparks(this.playerX, 1.3, 0, 0x38e8ff, 18);
      this.showBanner('🛡️ SCUDO SALVATO!');
      this.updateHud();
      return;
    }

    this.lives--;
    this.invulnTimer = 1.75;
    audio.playHit();
    this.spawnSparks(this.playerX, 1.15, 0, 0xff3b5c, 15);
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

    let html = '';
    for (let i = 0; i < this.maxLives; i++) {
      html += `<span class="life-icon ${i < this.lives ? '' : 'lost'}">${createBatterySvg(i < this.lives)}</span>`;
    }
    this.livesEl.innerHTML = html;

    const pills: string[] = [];
    if (this.magnetTimer > 0) pills.push(`<div class="bonus-pill">🧲 ${Math.ceil(this.magnetTimer)}s</div>`);
    if (this.shieldTimer > 0) pills.push(`<div class="bonus-pill">🛡️ ${Math.ceil(this.shieldTimer)}s</div>`);
    if (this.slowmoTimer > 0) pills.push(`<div class="bonus-pill">⏱️ ${Math.ceil(this.slowmoTimer)}s</div>`);
    if (this.x2Timer > 0) pills.push(`<div class="bonus-pill">✨ 2X (${Math.ceil(this.x2Timer)}s)</div>`);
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
    this.tommyRig?.dispose();
    this.envRenderTarget?.dispose();
    this.textures?.dispose();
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

    // Bonus countdown timers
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

    // Smooth lateral lane tracking
    const targetX = LANE_X[this.currentLane];
    const diffX = targetX - this.playerX;
    this.playerX += diffX * Math.min(1, rawDt * 14.5);

    // Jump physics
    if (this.isJumping) {
      this.playerY += this.velocityY * rawDt;
      this.velocityY -= 32.5 * rawDt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.velocityY = 0;
        this.isJumping = false;
        this.spawnSparks(this.playerX, 0.12, 0, 0x38e8ff, 5);
      }
    }

    // Slide countdown
    if (this.slideTimer > 0) {
      this.slideTimer = Math.max(0, this.slideTimer - rawDt);
    }

    // Position Tommy root & update smooth 3D skeletal animations!
    this.tommyRig.root.position.set(this.playerX, this.playerY, 0);
    const laneTilt = THREE.MathUtils.clamp(-diffX * 0.16, -0.34, 0.34);

    this.tommyRig.update({
      time: now,
      dt: rawDt,
      slowFactor,
      isJumping: this.isJumping,
      jumpProgress: this.playerY,
      isSliding: this.slideTimer > 0,
      laneTilt,
      invulnerable: this.invulnTimer > 0,
      invulnTimer: this.invulnTimer,
      shieldActive: this.shieldTimer > 0,
      playerY: this.playerY,
    });

    // Dynamic cyan footstep/slide electric sparks from Sonic shoes!
    this.footSparkTimer -= rawDt;
    if (this.footSparkTimer <= 0 && !this.isJumping) {
      const isSlide = this.slideTimer > 0;
      this.footSparkTimer = isSlide ? 0.05 : 0.14;
      this.spawnSparks(
        this.playerX + (Math.random() - 0.5) * 0.45,
        0.12,
        isSlide ? -0.35 : 0.28,
        isSlide ? 0xffe600 : 0x38e8ff,
        isSlide ? 2 : 1
      );
    }

    // Move dynamic player lighting with Tommy
    this.playerLight.position.set(this.playerX, 3.0 + this.playerY * 0.5, 1.8);
    this.playerLight.color.setHex(this.slowmoTimer > 0 ? 0xa855f7 : 0x28e5ff);

    // Update 4 modular lab corridors + fans + robots + atmospheric particles
    this.labEnv.update(dz, rawDt, now);

    // Wave spawner
    this.spawnTimer -= rawDt * slowFactor;
    this.bonusSpawnCooldown -= rawDt;
    if (this.spawnTimer <= 0) {
      this.spawnWave();
      this.spawnTimer = Math.max(0.76, 1.52 - this.distanceRun * 0.0005);
    }

    // Update obstacles & collision checks
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      ob.z += dz;
      ob.mesh.position.z = ob.z;

      if (!ob.hit && Math.abs(ob.z) < 0.85) {
        const obX = LANE_X[ob.lane + 1];
        if (Math.abs(this.playerX - obX) < 1.02) {
          const clearedLow = ob.kind === 'low_laser' && this.playerY > 0.88;
          const clearedHigh =
            (ob.kind === 'high_laser' || ob.kind === 'high_pipe') && this.slideTimer > 0;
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

    // Update hexagonal tech chips
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const ch = this.chips[i];
      ch.z += dz;
      ch.mesh.rotation.y += rawDt * 4.2;

      if (this.magnetTimer > 0 && ch.z > -18 && ch.z < 2.5) {
        ch.mesh.position.x = THREE.MathUtils.lerp(ch.mesh.position.x, this.playerX, rawDt * 9.5);
        ch.mesh.position.y = THREE.MathUtils.lerp(ch.mesh.position.y, this.playerY + 1.15, rawDt * 9.5);
      }
      ch.mesh.position.z = ch.z;

      if (
        !ch.collected &&
        Math.abs(ch.z) < 1.05 &&
        Math.abs(ch.mesh.position.x - this.playerX) < 1.1 &&
        Math.abs(ch.mesh.position.y - (this.playerY + 1.0)) < 1.38
      ) {
        ch.collected = true;
        this.chipsCollected++;
        this.score += 10 * mult;
        audio.playChip();
        this.spawnSparks(ch.mesh.position.x, ch.mesh.position.y, ch.z, 0xfacc15, 6);
        this.scene.remove(ch.mesh);
        this.chips.splice(i, 1);
        continue;
      }

      if (ch.z > 8) {
        this.scene.remove(ch.mesh);
        this.chips.splice(i, 1);
      }
    }

    // Update 3D bonuses
    for (let i = this.bonuses.length - 1; i >= 0; i--) {
      const b = this.bonuses[i];
      b.z += dz;
      b.mesh.position.z = b.z;
      b.mesh.position.y = 1.28 + Math.sin(now * 0.0055) * 0.22;
      b.mesh.rotation.y += rawDt * 2.8;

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

    // Update sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= rawDt;
      sp.mesh.position.x += sp.vx * rawDt;
      sp.mesh.position.y += sp.vy * rawDt;
      sp.mesh.position.z += sp.vz * rawDt;
      sp.vy -= 12 * rawDt;
      sp.mesh.scale.setScalar(Math.max(0.01, sp.life / sp.maxLife));
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        this.sparks.splice(i, 1);
      }
    }

    // Dynamic responsive third-person camera following Tommy smoothly (pulls back slightly on slide for full-body framing)
    const isSliding = this.slideTimer > 0;
    const camTargetX = this.playerX * 0.42;
    const camTargetY = 3.85 + this.playerY * 0.26 - (isSliding ? 0.18 : 0);
    const camTargetZ = isSliding ? 6.45 : 5.75;
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, camTargetX, rawDt * 6);
    this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, camTargetY, rawDt * 6);
    this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, camTargetZ, rawDt * 6);
    this.camera.lookAt(this.playerX * 0.24, 1.38 + this.playerY * 0.16 - (isSliding ? 0.22 : 0), -11);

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
