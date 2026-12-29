import { audio } from '../../core/audio';
import {
  getMellyLevel,
  MellyAnimalKind,
  MellyLevelConfig,
  MellyUnicornPower,
} from './mellyLevels';

type EntityAnimalKind = MellyAnimalKind | 'unicorn';

interface AnimalEntity {
  id: number;
  kind: EntityAnimalKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  points: number;
  bobPhase: number;
  life: number;
  maxLife: number;
  unicornPower?: MellyUnicornPower;
}

interface HazardEntity {
  kind: 'cloud' | 'thorn';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
  text?: string;
}

interface FlowerDecor {
  x: number;
  y: number;
  color: string;
  size: number;
  phase: number;
}

interface AmbientSparkle {
  x: number;
  y: number;
  size: number;
  phase: number;
  speed: number;
}

export interface MellyGameCallbacks {
  onLevelComplete: (level: number, score: number, livesLeft: number, animalsCollected: number) => void;
  onGameOver: (level: number, score: number, animalsCollected: number, playedSeconds: number) => void;
  onPauseRequest: () => void;
  onMuteToggle: () => void;
}

const ANIMAL_CONFIG: Record<MellyAnimalKind, { points: number; radius: number }> = {
  kitten: { points: 15, radius: 34 },
  puppy: { points: 15, radius: 34 },
  bunny: { points: 20, radius: 33 },
  panda: { points: 25, radius: 36 },
  koala: { points: 25, radius: 35 },
};

export class MellyGame {
  private container: HTMLElement;
  private callbacks: MellyGameCallbacks;
  private levelConfig: MellyLevelConfig;

  private rootEl!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private progressLabelEl!: HTMLElement;
  private progressFillEl!: HTMLElement;
  private scoreSubEl!: HTMLElement;
  private livesEl!: HTMLElement;
  private bonusesEl!: HTMLElement;
  private bannerEl: HTMLElement | null = null;
  private muteBtn!: HTMLButtonElement;

  private width = 390;
  private height = 780;
  private dpr = 1;

  // Sprites
  private sprites: Record<string, HTMLImageElement> = {};

  // Player state (enlarged Melly sprite = 124px!)
  private readonly mellyDrawSize = 124;
  private playerX = 195;
  private playerY = 480;
  private targetX = 195;
  private targetY = 480;
  private facing = 1;
  private pointerActive = false;
  private keysPressed = new Set<string>();

  // Entities
  private animals: AnimalEntity[] = [];
  private hazards: HazardEntity[] = [];
  private particles: Particle[] = [];
  private flowers: FlowerDecor[] = [];
  private ambientSparkles: AmbientSparkle[] = [];
  private nextId = 1;

  // Game loop state
  private running = false;
  private paused = false;
  private destroyed = false;
  private levelWon = false;
  private rafId = 0;
  private lastTime = 0;
  private playedSeconds = 0;

  private score = 0;
  private collectedCount = 0;
  private lives = 3;
  private readonly maxLives = 3;
  private invulnTimer = 0;

  private animalSpawnTimer = 0.55;
  private unicornSpawnTimer = 7.5;
  private unicornPoolIdx = 0;
  private hazardSpawnTimer = 2.8;

  // Active Unicorn magic timers
  private magnetTimer = 0;
  private shieldTimer = 0;
  private x2Timer = 0;

  private boundResize: () => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;

  constructor(container: HTMLElement, levelNumber: number, callbacks: MellyGameCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.levelConfig = getMellyLevel(levelNumber);
    this.unicornSpawnTimer = Math.max(6.5, this.levelConfig.unicornIntervalSec - 1.5);

    this.boundResize = this.handleResize.bind(this);
    this.boundKeyDown = (e) => this.keysPressed.add(e.key);
    this.boundKeyUp = (e) => this.keysPressed.delete(e.key);

    this.preloadSprites();
    this.buildDom();
    this.handleResize();
    this.playerX = this.width / 2;
    this.playerY = this.height * 0.65;
    this.targetX = this.playerX;
    this.targetY = this.playerY;
    this.initZoneDecor();
    this.attachListeners();
    this.updateHud();
  }

  private preloadSprites(): void {
    const map: Record<string, string> = {
      melly: './assets/melly_sprite.png',
      kitten: './assets/animal_kitten.png',
      puppy: './assets/animal_puppy.png',
      bunny: './assets/animal_bunny.png',
      panda: './assets/animal_panda.png',
      koala: './assets/animal_koala.png',
      unicorn: './assets/animal_unicorn.png',
    };
    for (const [key, src] of Object.entries(map)) {
      const img = new Image();
      img.src = src;
      this.sprites[key] = img;
    }
  }

  private buildDom(): void {
    this.container.innerHTML = '';
    this.rootEl = document.createElement('div');
    this.rootEl.className = 'game-screen';
    this.rootEl.innerHTML = `
      <div class="game-canvas-host">
        <canvas id="melly-canvas"></canvas>
      </div>
      <div class="game-hud">
        <div class="hud-left">
          <div class="hud-score-box melly-mission-box">
            <div class="mission-top-row">
              <span class="hud-score-label" style="color:#fbcfe8;">Lv.${this.levelConfig.level} • ${this.levelConfig.zoneName}</span>
            </div>
            <div class="mission-count-row">
              <span class="hud-score-value" id="melly-progress-label">${this.levelConfig.missionEmoji} 0 / ${this.levelConfig.targetCount}</span>
              <span class="mission-pts" id="melly-score-sub">0 pt</span>
            </div>
            <div class="mission-bar-track">
              <div class="mission-bar-fill" id="melly-progress-fill" style="width: 0%"></div>
            </div>
          </div>
          <div class="hud-lives" id="melly-lives"></div>
        </div>
        <div class="hud-right">
          <div class="hud-controls-row">
            <button class="icon-btn" id="melly-mute" aria-label="Audio">${audio.isMuted() ? '🔇' : '🔊'}</button>
            <button class="icon-btn" id="melly-pause" aria-label="Pausa">⏸</button>
          </div>
        </div>
      </div>
      <div class="hud-bonuses" id="melly-bonuses"></div>
      <div class="hint-bar" id="melly-hint">✨ ${this.levelConfig.missionLabel}</div>
    `;
    this.container.appendChild(this.rootEl);

    this.canvas = this.rootEl.querySelector('#melly-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.progressLabelEl = this.rootEl.querySelector('#melly-progress-label') as HTMLElement;
    this.progressFillEl = this.rootEl.querySelector('#melly-progress-fill') as HTMLElement;
    this.scoreSubEl = this.rootEl.querySelector('#melly-score-sub') as HTMLElement;
    this.livesEl = this.rootEl.querySelector('#melly-lives') as HTMLElement;
    this.bonusesEl = this.rootEl.querySelector('#melly-bonuses') as HTMLElement;
    this.muteBtn = this.rootEl.querySelector('#melly-mute') as HTMLButtonElement;

    this.muteBtn.addEventListener('click', () => {
      this.callbacks.onMuteToggle();
      this.muteBtn.textContent = audio.isMuted() ? '🔇' : '🔊';
    });

    this.rootEl.querySelector('#melly-pause')?.addEventListener('click', () => {
      audio.playClick();
      this.pause();
      this.callbacks.onPauseRequest();
    });

    window.setTimeout(() => {
      const hint = this.rootEl.querySelector('#melly-hint') as HTMLElement | null;
      if (hint) hint.style.opacity = '0';
    }, 4500);
  }

  private handleResize(): void {
    const host = this.canvas.parentElement!;
    this.width = host.clientWidth || window.innerWidth;
    this.height = host.clientHeight || window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  private initZoneDecor(): void {
    const palettes: Record<MellyLevelConfig['zone'], string[]> = {
      meadow: ['#ffffff', '#fde047', '#f9a8d4', '#c4b5fd', '#bae6fd'],
      rainbow: ['#fbcfe8', '#fde047', '#99f6e4', '#e9d5ff', '#ffffff'],
      forest: ['#fde047', '#fdba74', '#fef08a', '#f9a8d4', '#ffffff'],
      starlight: ['#e9d5ff', '#93c5fd', '#fbcfe8', '#fef08a', '#ffffff'],
    };
    const palette = palettes[this.levelConfig.zone];

    this.flowers = [];
    for (let i = 0; i < 32; i++) {
      this.flowers.push({
        x: Math.random() * this.width,
        y: 125 + Math.random() * (this.height - 155),
        color: palette[i % palette.length],
        size: 5 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.ambientSparkles = [];
    for (let i = 0; i < 24; i++) {
      this.ambientSparkles.push({
        x: Math.random() * this.width,
        y: 40 + Math.random() * (this.height - 80),
        size: 2 + Math.random() * 3.2,
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 1.4,
      });
    }
  }

  private attachListeners(): void {
    const updateTarget = (clientX: number, clientY: number) => {
      const rect = this.canvas.getBoundingClientRect();
      this.targetX = Math.max(46, Math.min(this.width - 46, clientX - rect.left));
      this.targetY = Math.max(125, Math.min(this.height - 52, clientY - rect.top));
    };

    this.canvas.addEventListener(
      'touchstart',
      (e) => {
        if (this.paused || !this.running) return;
        this.pointerActive = true;
        const t = e.touches[0];
        updateTarget(t.clientX, t.clientY);
      },
      { passive: true }
    );

    this.canvas.addEventListener(
      'touchmove',
      (e) => {
        if (this.paused || !this.running) return;
        const t = e.touches[0];
        updateTarget(t.clientX, t.clientY);
      },
      { passive: true }
    );

    this.canvas.addEventListener('touchend', () => {
      this.pointerActive = false;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.paused || !this.running) return;
      this.pointerActive = true;
      updateTarget(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.pointerActive || this.paused || !this.running) return;
      updateTarget(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', () => {
      this.pointerActive = false;
    });

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
  }

  private showBanner(text: string, durationMs = 1600): void {
    if (this.bannerEl) this.bannerEl.remove();
    const el = document.createElement('div');
    el.className = 'hud-banner';
    el.style.borderColor = '#f472b6';
    el.textContent = text;
    this.rootEl.appendChild(el);
    this.bannerEl = el;
    window.setTimeout(() => {
      if (this.bannerEl === el) {
        el.remove();
        this.bannerEl = null;
      }
    }, durationMs);
  }

  private pickNextUnicornPower(): MellyUnicornPower {
    const pool = this.levelConfig.unicornPowers;
    // If heart is in this level's pool and Melly is missing a heart, prioritize heart!
    if (this.lives < this.maxLives && pool.includes('heart') && Math.random() < 0.55) {
      return 'heart';
    }
    const power = pool[this.unicornPoolIdx % pool.length];
    this.unicornPoolIdx++;
    return power;
  }

  private spawnAnimal(isUnicorn = false): void {
    const pad = 48;
    const minY = 135;
    const maxY = this.height - 68;

    let x = pad + Math.random() * (this.width - pad * 2);
    let y = minY + Math.random() * (maxY - minY);
    if (Math.hypot(x - this.playerX, y - this.playerY) < 120) {
      x = this.playerX < this.width / 2 ? this.width - 72 : 72;
    }

    if (isUnicorn) {
      const power = this.pickNextUnicornPower();
      const angle = Math.random() * Math.PI * 2;
      const spd = 58;
      this.animals.push({
        id: this.nextId++,
        kind: 'unicorn',
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        radius: 40,
        points: 60,
        bobPhase: Math.random() * Math.PI * 2,
        life: 9.5,
        maxLife: 9.5,
        unicornPower: power,
      });
      this.showBanner('🦄 È apparso un Unicorno Magico!');
      return;
    }

    const kinds = this.levelConfig.targetAnimals;
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const cfg = ANIMAL_CONFIG[kind];
    const angle = Math.random() * Math.PI * 2;
    const spd = this.levelConfig.animalSpeed + Math.random() * 24;

    this.animals.push({
      id: this.nextId++,
      kind,
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      radius: cfg.radius,
      points: cfg.points,
      bobPhase: Math.random() * Math.PI * 2,
      life: 11.5,
      maxLife: 11.5,
    });
  }

  private spawnHazard(): void {
    const kind: HazardEntity['kind'] = Math.random() < 0.55 ? 'cloud' : 'thorn';
    const edge = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    if (edge === 0) {
      x = -30;
      y = 140 + Math.random() * (this.height - 210);
    } else if (edge === 1) {
      x = this.width + 30;
      y = 140 + Math.random() * (this.height - 210);
    } else if (edge === 2) {
      x = 40 + Math.random() * (this.width - 80);
      y = 100;
    } else {
      x = 40 + Math.random() * (this.width - 80);
      y = this.height + 30;
    }

    const speedBase = this.levelConfig.hazardSpeed + Math.random() * 14;
    const targetPtX = this.width * (0.2 + Math.random() * 0.6);
    const targetPtY = 170 + Math.random() * (this.height - 270);
    const angle = Math.atan2(targetPtY - y, targetPtX - x);

    this.hazards.push({
      kind,
      x,
      y,
      vx: Math.cos(angle) * speedBase,
      vy: Math.sin(angle) * speedBase,
      radius: kind === 'cloud' ? 26 : 23,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private spawnBurst(x: number, y: number, colors: string[], count: number, popupText?: string): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 135;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 20,
        color: colors[i % colors.length],
        size: 4 + Math.random() * 5,
        life: 0.65,
        maxLife: 0.65,
      });
    }
    if (popupText) {
      this.particles.push({
        x,
        y: y - 18,
        vx: 0,
        vy: -55,
        color: '#ffffff',
        size: 20,
        life: 0.9,
        maxLife: 0.9,
        text: popupText,
      });
    }
  }

  private activateUnicornBonus(power: MellyUnicornPower): void {
    audio.playBonus();
    switch (power) {
      case 'magnet':
        this.magnetTimer = 8.5;
        this.showBanner('🦄🧲 CALAMITA MAGICA!');
        break;
      case 'shield':
        this.shieldTimer = 12.0;
        this.showBanner('🦄🌈 SCUDO ARCOBALENO!');
        break;
      case 'x2':
        this.x2Timer = 10.0;
        this.showBanner('🦄⭐ PUNTI x2!');
        break;
      case 'heart':
        if (this.lives < this.maxLives) {
          this.lives++;
          this.showBanner('🦄💖 +1 CUORICINO!');
        } else {
          this.score += 100;
          this.showBanner('🦄✨ SUPER MAGIA +100!');
        }
        break;
    }
    this.updateHud();
  }

  private handleHit(): void {
    if (this.invulnTimer > 0 || this.levelWon) return;

    if (this.shieldTimer > 0) {
      this.shieldTimer = 0;
      this.invulnTimer = 1.15;
      audio.playShieldBlock();
      this.spawnBurst(this.playerX, this.playerY, ['#f472b6', '#38bdf8', '#fde047', '#c084fc'], 18, '🌈 SALVATA!');
      this.showBanner('🌈 SCUDO ARCOBALENO!');
      this.updateHud();
      return;
    }

    this.lives--;
    this.invulnTimer = 1.85;
    audio.playHit();
    this.spawnBurst(this.playerX, this.playerY, ['#ef4444', '#fb923c', '#fde047'], 16, 'Ops!');
    this.updateHud();

    if (this.lives <= 0) {
      this.running = false;
      this.callbacks.onGameOver(
        this.levelConfig.level,
        Math.floor(this.score),
        this.collectedCount,
        this.playedSeconds
      );
    } else {
      this.showBanner(
        this.lives === 1
          ? '💖 Attenta Melly! Resta 1 cuoricino!'
          : `💖 Attenta Melly! Restano ${this.lives} cuoricini!`
      );
    }
  }

  private triggerLevelWin(): void {
    if (this.levelWon) return;
    this.levelWon = true;
    this.running = false;
    this.score += this.lives * 50; // Heart bonus!
    audio.playNewRecord();
    this.spawnBurst(
      this.playerX,
      this.playerY,
      ['#ff6ec7', '#fde047', '#38bdf8', '#a855f7', '#4ade80', '#ffffff'],
      36,
      '🎉 LIVELLO COMPLETATO!'
    );
    this.updateHud();

    window.setTimeout(() => {
      if (!this.destroyed) {
        this.callbacks.onLevelComplete(
          this.levelConfig.level,
          Math.floor(this.score),
          this.lives,
          this.collectedCount
        );
      }
    }, 650);
  }

  private updateHud(): void {
    const pct = Math.min(100, Math.round((this.collectedCount / this.levelConfig.targetCount) * 100));
    this.progressLabelEl.textContent = `${this.levelConfig.missionEmoji} ${this.collectedCount} / ${this.levelConfig.targetCount}`;
    this.progressFillEl.style.width = `${pct}%`;
    this.scoreSubEl.textContent = `${Math.floor(this.score)} pt`;

    let heartsHtml = '';
    for (let i = 0; i < this.maxLives; i++) {
      heartsHtml += `<span class="life-icon ${i < this.lives ? '' : 'lost'}">❤️</span>`;
    }
    this.livesEl.innerHTML = heartsHtml;

    const pills: string[] = [];
    if (this.magnetTimer > 0) pills.push(`<div class="bonus-pill">🦄🧲 ${Math.ceil(this.magnetTimer)}s</div>`);
    if (this.shieldTimer > 0) pills.push(`<div class="bonus-pill">🦄🌈 ${Math.ceil(this.shieldTimer)}s</div>`);
    if (this.x2Timer > 0) pills.push(`<div class="bonus-pill">🦄⭐ x2 (${Math.ceil(this.x2Timer)}s)</div>`);
    this.bonusesEl.innerHTML = pills.join('');
  }

  start(): void {
    this.running = true;
    this.paused = false;
    this.lastTime = performance.now();
    audio.startMusic('melly');
    this.showBanner(`Lv.${this.levelConfig.level}: ${this.levelConfig.missionLabel}`, 2200);
    // Seed 3 mission animals immediately
    this.spawnAnimal(false);
    this.spawnAnimal(false);
    this.spawnAnimal(false);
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
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.container.innerHTML = '';
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.running && !this.paused) {
      this.update(dt);
    } else if (this.levelWon) {
      // Keep celebratory particles animating briefly
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
    }
    this.render(now);
  };

  private update(dt: number): void {
    this.playedSeconds += dt;

    const prevBonusSum =
      Math.ceil(this.magnetTimer) + Math.ceil(this.shieldTimer) + Math.ceil(this.x2Timer);

    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.x2Timer > 0) this.x2Timer = Math.max(0, this.x2Timer - dt);
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    const keySpd = 330 * dt;
    if (this.keysPressed.has('ArrowLeft') || this.keysPressed.has('a')) this.targetX -= keySpd;
    if (this.keysPressed.has('ArrowRight') || this.keysPressed.has('d')) this.targetX += keySpd;
    if (this.keysPressed.has('ArrowUp') || this.keysPressed.has('w')) this.targetY -= keySpd;
    if (this.keysPressed.has('ArrowDown') || this.keysPressed.has('s')) this.targetY += keySpd;
    this.targetX = Math.max(46, Math.min(this.width - 46, this.targetX));
    this.targetY = Math.max(125, Math.min(this.height - 52, this.targetY));

    const dx = this.targetX - this.playerX;
    const dy = this.targetY - this.playerY;
    if (Math.abs(dx) > 2) this.facing = dx >= 0 ? 1 : -1;
    const lerpFactor = Math.min(1, dt * 11.5);
    this.playerX += dx * lerpFactor;
    this.playerY += dy * lerpFactor;

    // Magical sparkle footsteps behind Melly
    if (Math.hypot(dx, dy) > 10 && Math.random() < 0.48) {
      this.particles.push({
        x: this.playerX + (Math.random() - 0.5) * 22,
        y: this.playerY + 34,
        vx: (Math.random() - 0.5) * 22,
        vy: 15 + Math.random() * 20,
        color: Math.random() < 0.5 ? '#fde047' : '#f9a8d4',
        size: 4,
        life: 0.42,
        maxLife: 0.42,
      });
    }

    // Spawners tuned to current level config
    this.animalSpawnTimer -= dt;
    if (this.animalSpawnTimer <= 0 && this.animals.length < 7) {
      this.spawnAnimal(false);
      this.animalSpawnTimer = 1.05;
    }

    this.unicornSpawnTimer -= dt;
    if (this.unicornSpawnTimer <= 0) {
      this.spawnAnimal(true);
      this.unicornSpawnTimer = this.levelConfig.unicornIntervalSec + Math.random() * 3.0;
    }

    this.hazardSpawnTimer -= dt;
    if (this.hazardSpawnTimer <= 0 && this.hazards.length < this.levelConfig.maxHazards) {
      this.spawnHazard();
      this.hazardSpawnTimer = Math.max(1.4, 2.7 - this.levelConfig.level * 0.06);
    }

    const mult = this.x2Timer > 0 ? 2 : 1;

    // Update cute animals & unicorns
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      a.life -= dt;
      a.bobPhase += dt * 5.2;

      if (this.magnetTimer > 0) {
        const mdx = this.playerX - a.x;
        const mdy = this.playerY - a.y;
        const dist = Math.hypot(mdx, mdy);
        if (dist < 280 && dist > 1) {
          a.x += (mdx / dist) * 305 * dt;
          a.y += (mdy / dist) * 305 * dt;
        }
      }

      a.x += a.vx * dt;
      a.y += a.vy * dt;

      if (a.x < 38 || a.x > this.width - 38) {
        a.vx *= -1;
        a.x = Math.max(38, Math.min(this.width - 38, a.x));
      }
      if (a.y < 125 || a.y > this.height - 54) {
        a.vy *= -1;
        a.y = Math.max(125, Math.min(this.height - 54, a.y));
      }

      // Generous kid-friendly catch radius matching enlarged Melly sprite!
      if (Math.hypot(a.x - this.playerX, a.y - this.playerY) < a.radius + 44) {
        const gained = a.points * mult;
        this.score += gained;
        if (a.kind === 'unicorn') {
          this.spawnBurst(
            a.x,
            a.y,
            ['#ff6ec7', '#fde047', '#38bdf8', '#a855f7', '#4ade80'],
            24,
            `+${gained} 🦄`
          );
          this.activateUnicornBonus(a.unicornPower ?? 'magnet');
        } else {
          this.collectedCount++;
          audio.playCuteCatch(a.points >= 25);
          this.spawnBurst(a.x, a.y, ['#fde047', '#f472b6', '#ffffff', '#67e8f9'], 12, `+${gained}`);
        }
        this.animals.splice(i, 1);
        this.updateHud();

        if (this.collectedCount >= this.levelConfig.targetCount) {
          this.triggerLevelWin();
          return;
        }
        continue;
      }

      if (a.life <= 0) {
        this.animals.splice(i, 1);
      }
    }

    // Update hazards (forgiving hitbox radius = 28 so bigger Melly stays fair and fun!)
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.phase += dt * 4;
      h.x += h.vx * dt;
      h.y += h.vy * dt;

      if (Math.hypot(h.x - this.playerX, h.y - this.playerY) < h.radius + 28) {
        this.hazards.splice(i, 1);
        this.handleHit();
        continue;
      }

      if (h.x < -70 || h.x > this.width + 70 || h.y < 50 || h.y > this.height + 70) {
        this.hazards.splice(i, 1);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    const newBonusSum =
      Math.ceil(this.magnetTimer) + Math.ceil(this.shieldTimer) + Math.ceil(this.x2Timer);
    if (newBonusSum !== prevBonusSum) {
      this.updateHud();
    }
  }

  private renderZoneBackground(ctx: CanvasRenderingContext2D, now: number): void {
    const zone = this.levelConfig.zone;
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);

    if (zone === 'meadow') {
      bgGrad.addColorStop(0, '#7dd3fc');
      bgGrad.addColorStop(0.16, '#bbf7d0');
      bgGrad.addColorStop(0.48, '#86efac');
      bgGrad.addColorStop(1, '#4ade80');
    } else if (zone === 'rainbow') {
      bgGrad.addColorStop(0, '#f9a8d4');
      bgGrad.addColorStop(0.22, '#bae6fd');
      bgGrad.addColorStop(0.55, '#99f6e4');
      bgGrad.addColorStop(1, '#6ee7b7');
    } else if (zone === 'forest') {
      bgGrad.addColorStop(0, '#fde68a');
      bgGrad.addColorStop(0.22, '#bef264');
      bgGrad.addColorStop(0.58, '#4ade80');
      bgGrad.addColorStop(1, '#16a34a');
    } else {
      // starlight — Regno Stellato degli Unicorni
      bgGrad.addColorStop(0, '#312e81');
      bgGrad.addColorStop(0.28, '#581c87');
      bgGrad.addColorStop(0.65, '#4c1d95');
      bgGrad.addColorStop(1, '#1e1b4b');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Rainbow / Aurora arc
    const rbColors = ['#fda4af', '#fcd34d', '#86efac', '#7dd3fc', '#d8b4fe'];
    ctx.save();
    ctx.globalAlpha = zone === 'rainbow' ? 0.36 : zone === 'starlight' ? 0.28 : 0.22;
    rbColors.forEach((col, idx) => {
      ctx.beginPath();
      ctx.strokeStyle = col;
      ctx.lineWidth = zone === 'rainbow' ? 14 : 11;
      ctx.arc(this.width / 2, 168, this.width * 0.56 - idx * 12, Math.PI, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();

    // Soft hills tint
    ctx.fillStyle = zone === 'starlight' ? 'rgba(192, 132, 252, 0.14)' : 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath();
    ctx.ellipse(this.width * 0.25, this.height * 0.42, 180, 90, 0, 0, Math.PI * 2);
    ctx.ellipse(this.width * 0.8, this.height * 0.74, 200, 110, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ambient twinkling stars / golden fireflies for Forest & Starlight (and soft glints in Rainbow)
    if (zone !== 'meadow') {
      for (const sp of this.ambientSparkles) {
        const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(now * 0.0025 * sp.speed + sp.phase));
        ctx.save();
        ctx.globalAlpha = twinkle * (zone === 'starlight' ? 0.85 : 0.55);
        ctx.fillStyle = zone === 'forest' ? '#fef08a' : '#ffffff';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y + Math.sin(now * 0.001 + sp.phase) * 8, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Swaying meadow/moon flowers
    for (const f of this.flowers) {
      const sway = Math.sin(now * 0.002 + f.phase) * 2.5;
      ctx.save();
      ctx.translate(f.x + sway, f.y);
      ctx.fillStyle = f.color;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * f.size * 0.6, Math.sin(a) * f.size * 0.6, f.size * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = zone === 'starlight' ? '#38bdf8' : '#facc15';
      ctx.beginPath();
      ctx.arc(0, 0, f.size * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private render(now: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Zone background
    this.renderZoneBackground(ctx, now);

    const shadowColor =
      this.levelConfig.zone === 'starlight' ? 'rgba(15, 23, 42, 0.42)' : 'rgba(21, 128, 61, 0.25)';

    // 2. Cute animals & magical unicorns
    for (const a of this.animals) {
      const bounce = Math.abs(Math.sin(a.bobPhase)) * 7;
      const drawSize = a.kind === 'unicorn' ? 92 : 76;

      ctx.fillStyle = shadowColor;
      ctx.beginPath();
      ctx.ellipse(a.x, a.y + drawSize * 0.36, drawSize * 0.32, drawSize * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();

      if (a.kind === 'unicorn') {
        const pulse = 1 + Math.sin(now * 0.008) * 0.12;
        const glow = ctx.createRadialGradient(a.x, a.y - bounce, 6, a.x, a.y - bounce, 56 * pulse);
        glow.addColorStop(0, 'rgba(255, 255, 255, 0.94)');
        glow.addColorStop(0.5, 'rgba(244, 114, 182, 0.58)');
        glow.addColorStop(1, 'rgba(168, 85, 247, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(a.x, a.y - bounce, 56 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }

      const img = this.sprites[a.kind];
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.save();
        if (a.life < 2.0 && Math.floor(a.life * 8) % 2 === 0) {
          ctx.globalAlpha = 0.5;
        }
        ctx.drawImage(img, a.x - drawSize / 2, a.y - drawSize / 2 - bounce, drawSize, drawSize);
        ctx.restore();
      }
    }

    // 3. Funny hazards
    for (const h of this.hazards) {
      ctx.save();
      ctx.translate(h.x, h.y);
      if (h.kind === 'cloud') {
        const bob = Math.sin(h.phase) * 4;
        ctx.translate(0, bob);
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(-14, 2, 16, 0, Math.PI * 2);
        ctx.arc(0, -6, 20, 0, Math.PI * 2);
        ctx.arc(16, 2, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(-7, -2, 3.2, 0, Math.PI * 2);
        ctx.arc(7, -2, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.moveTo(0, 12);
        ctx.lineTo(-6, 22);
        ctx.lineTo(1, 22);
        ctx.lineTo(-3, 31);
        ctx.lineTo(7, 19);
        ctx.lineTo(1, 19);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.rotate(h.phase * 0.45);
        ctx.fillStyle = '#581c87';
        const spikes = 10;
        ctx.beginPath();
        for (let s = 0; s < spikes * 2; s++) {
          const r = s % 2 === 0 ? 27 : 16;
          const a = (s / (spikes * 2)) * Math.PI * 2;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-6, -2, 4, 0, Math.PI * 2);
        ctx.arc(6, -2, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(-6, -2, 2, 0, Math.PI * 2);
        ctx.arc(6, -2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Enlarged Melly sprite (124px — clear, vibrant hero!)
    const showPlayer = this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 14) % 2 === 0;
    if (showPlayer) {
      const mSize = this.mellyDrawSize;
      const walkBob = Math.sin(now * 0.012) * 4;

      ctx.fillStyle = shadowColor;
      ctx.beginPath();
      ctx.ellipse(this.playerX, this.playerY + mSize * 0.41, 36, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      if (this.magnetTimer > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.72)';
        ctx.lineWidth = 3.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(this.playerX, this.playerY, 74 + Math.sin(now * 0.008) * 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const mImg = this.sprites['melly'];
      if (mImg && mImg.complete && mImg.naturalWidth > 0) {
        ctx.save();
        ctx.translate(this.playerX, this.playerY - walkBob);
        ctx.scale(this.facing, 1);
        ctx.drawImage(mImg, -mSize / 2, -mSize / 2, mSize, mSize);
        ctx.restore();
      }

      if (this.shieldTimer > 0) {
        ctx.save();
        const shGrad = ctx.createRadialGradient(this.playerX, this.playerY, 24, this.playerX, this.playerY, 68);
        shGrad.addColorStop(0, 'rgba(255,255,255,0.05)');
        shGrad.addColorStop(0.75, 'rgba(56, 189, 248, 0.25)');
        shGrad.addColorStop(1, 'rgba(244, 114, 182, 0.76)');
        ctx.fillStyle = shGrad;
        ctx.beginPath();
        ctx.arc(this.playerX, this.playerY, 68, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2.8;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Particles & score popups
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.text) {
        ctx.font = '900 20px "Fredoka", "Nunito", ui-rounded, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#701a75';
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = '#fef08a';
        ctx.fillText(p.text, p.x, p.y);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
