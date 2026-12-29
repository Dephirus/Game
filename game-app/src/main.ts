import './style.css';
import { App as CapApp } from '@capacitor/app';
import { audio } from './core/audio';
import { KidId, storage } from './core/storage';
import { renderMenu } from './ui/menu';
import { renderMellyLevelMap } from './ui/mellyMap';
import {
  showGameOverModal,
  showMellyLevelCompleteModal,
  showParentCodeModal,
  showPauseModal,
  showTimeExpiredModal,
  showTurnLockedModal,
} from './ui/overlays';
import { TommyGame } from './games/tommy/TommyGame';
import { MellyGame } from './games/melly/MellyGame';

type Screen = 'menu' | 'melly-map' | 'tommy' | 'melly';

class GameAppController {
  private root: HTMLElement;
  private screen: Screen = 'menu';
  private activeGame: TommyGame | MellyGame | null = null;
  private currentMellyLevel = 1;
  private oneMinuteWarnedDate = '';
  private timeWarningToast: HTMLElement | null = null;
  private lastTickMs = Date.now();

  constructor() {
    this.root = document.getElementById('app')!;
    this.setupDeepLinks();
    this.setupDailyUsageTimer();
    this.setupVisibilityHandlers();
    this.goToMenu();
  }

  private setupDeepLinks(): void {
    const handleUrl = (url: string) => {
      try {
        const parsed = new URL(url);
        const code = parsed.searchParams.get('code');
        if (code) {
          const res = storage.applyParentalCode(code);
          if (res.ok) {
            audio.playBonus();
            document.getElementById('time-expired-modal')?.remove();
            this.showToast(`✅ ${res.message}`, 4500);
            if (this.screen === 'menu') this.renderCurrentMenu();
          } else {
            this.showToast(`⚠️ ${res.message}`, 4000);
          }
        }
      } catch {
        // Ignore malformed URLs
      }
    };

    const browserCode = new URLSearchParams(window.location.search).get('code');
    if (browserCode) {
      handleUrl(window.location.href);
    }

    try {
      CapApp.addListener('appUrlOpen', (event) => {
        if (event.url) handleUrl(event.url);
      });
      CapApp.getLaunchUrl()
        .then((launch) => {
          if (launch?.url) handleUrl(launch.url);
        })
        .catch(() => {});
    } catch {
      // Plain browser
    }
  }

  private setupVisibilityHandlers(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.activeGame?.pause();
        audio.stopMusic();
      } else {
        this.lastTickMs = Date.now();
        if (this.screen === 'menu') {
          this.renderCurrentMenu();
          audio.startMusic('menu');
        } else if (this.screen === 'melly-map') {
          this.renderMellyMap();
          audio.startMusic('menu');
        }
      }
    });

    const unlockOnce = () => {
      audio.unlock();
      if (this.screen === 'menu' || this.screen === 'melly-map') audio.startMusic('menu');
      window.removeEventListener('touchstart', unlockOnce);
      window.removeEventListener('mousedown', unlockOnce);
    };
    window.addEventListener('touchstart', unlockOnce, { passive: true });
    window.addEventListener('mousedown', unlockOnce);
  }

  private setupDailyUsageTimer(): void {
    this.lastTickMs = Date.now();
    window.setInterval(() => {
      const now = Date.now();
      const deltaSec = Math.min(5, (now - this.lastTickMs) / 1000);
      this.lastTickMs = now;

      if (document.visibilityState !== 'visible') return;
      if (storage.isDailyTimeExpired()) {
        if (this.screen === 'menu' || this.screen === 'melly-map') {
          showTimeExpiredModal(() => this.openParentModal());
        }
        return;
      }

      storage.addUsageSeconds(deltaSec);
      const rem = storage.getDailyRemainingSeconds();
      const today = storage.getState().usage.dateKey;

      if (rem !== null && rem <= 60 && rem > 0 && this.oneMinuteWarnedDate !== today) {
        this.oneMinuteWarnedDate = today;
        this.showToast('⏰ Ultimo minuto di gioco per oggi!', 4200);
      }

      if (rem !== null && rem <= 0) {
        if (this.screen === 'menu' || this.screen === 'melly-map') {
          this.goToMenu();
          showTimeExpiredModal(() => this.openParentModal());
        } else {
          this.showToast('🌙 Tempo finito! Completa questa partita.', 4000);
        }
      } else if (this.screen === 'menu') {
        const pill = this.root.querySelector('.time-pill');
        if (pill && rem !== null) {
          const mins = Math.ceil(rem / 60);
          pill.textContent =
            mins >= 60 ? `⏰ ${Math.floor(mins / 60)}h ${mins % 60}m rimasti` : `⏰ ${mins} min rimasti`;
          pill.classList.toggle('low', mins <= 5);
        }
      }
    }, 1000);
  }

  private showToast(msg: string, durationMs = 3000): void {
    if (this.timeWarningToast) this.timeWarningToast.remove();
    const el = document.createElement('div');
    el.className = 'time-warning-toast';
    el.textContent = msg;
    document.body.appendChild(el);
    this.timeWarningToast = el;
    window.setTimeout(() => {
      if (this.timeWarningToast === el) {
        el.remove();
        this.timeWarningToast = null;
      }
    }, durationMs);
  }

  private openParentModal(): void {
    showParentCodeModal(() => {
      if (this.screen === 'menu') {
        this.renderCurrentMenu();
      } else if (this.screen === 'melly-map') {
        this.renderMellyMap();
      }
    });
  }

  private destroyActiveGame(): void {
    if (this.activeGame) {
      this.activeGame.destroy();
      this.activeGame = null;
    }
  }

  private renderCurrentMenu(): void {
    renderMenu(this.root, {
      onSelectGame: (kid) => this.tryEnterKid(kid),
      onOpenParentArea: () => this.openParentModal(),
    });
    if (storage.isDailyTimeExpired()) {
      showTimeExpiredModal(() => this.openParentModal());
    }
  }

  private renderMellyMap(): void {
    this.destroyActiveGame();
    this.screen = 'melly-map';
    renderMellyLevelMap(this.root, {
      onSelectLevel: (level) => this.tryStartMellyLevel(level),
      onBackToMenu: () => this.goToMenu(),
    });
    audio.startMusic('menu');
    if (storage.isDailyTimeExpired()) {
      showTimeExpiredModal(() => this.openParentModal());
    }
  }

  private goToMenu(): void {
    this.destroyActiveGame();
    this.screen = 'menu';
    this.renderCurrentMenu();
    audio.startMusic('menu');
  }

  private checkAccess(kid: KidId): boolean {
    const check = storage.canStartGame(kid);
    if (!check.allowed) {
      if (check.reason === 'time_expired') {
        showTimeExpiredModal(() => this.openParentModal());
      } else if (check.reason === 'turn_locked') {
        audio.playTurnPass();
        showTurnLockedModal(kid, (other) => this.tryEnterKid(other));
      }
      return false;
    }
    return true;
  }

  private tryEnterKid(kid: KidId): void {
    if (!this.checkAccess(kid)) return;
    if (kid === 'tommy') {
      this.startTommyGame();
    } else {
      this.renderMellyMap();
    }
  }

  private tryStartMellyLevel(level: number): void {
    if (!this.checkAccess('melly')) return;
    this.startMellyLevel(level);
  }

  private startTommyGame(): void {
    this.destroyActiveGame();
    this.screen = 'tommy';

    const game = new TommyGame(this.root, {
      onGameOver: (score, chips) =>
        this.handleGameOver('tommy', score, `Hai raccolto ${chips} microchip nel laboratorio!`),
      onPauseRequest: () =>
        showPauseModal(
          'tommy',
          () => game.resume(),
          () => this.tryEnterKid('tommy'),
          () => this.goToMenu()
        ),
      onMuteToggle: () => audio.toggleMute(),
    });
    this.activeGame = game;
    game.start();
  }

  private startMellyLevel(level: number): void {
    this.destroyActiveGame();
    this.screen = 'melly';
    this.currentMellyLevel = level;

    const game = new MellyGame(this.root, level, {
      onLevelComplete: (lvl, score, livesLeft) =>
        this.handleMellyLevelWin(lvl, score, livesLeft),
      onGameOver: (lvl, score, collected) =>
        this.handleGameOver(
          'melly',
          score,
          `Livello ${lvl}: hai coccolato ${collected} animaletti prima di perdere i 3 cuoricini!`
        ),
      onPauseRequest: () =>
        showPauseModal(
          'melly',
          () => game.resume(),
          () => this.tryStartMellyLevel(this.currentMellyLevel),
          () => this.renderMellyMap()
        ),
      onMuteToggle: () => audio.toggleMute(),
    });
    this.activeGame = game;
    game.start();
  }

  private handleMellyLevelWin(level: number, score: number, livesLeft: number): void {
    audio.stopMusic();
    // Winning a level does NOT consume one of the 3 consecutive games (1 partita = 3 vite perse!)
    const res = storage.recordMellyLevelWin(level, livesLeft, score);
    const timeExpired = storage.isDailyTimeExpired();

    showMellyLevelCompleteModal({
      level,
      score,
      best: res.best,
      isNewRecord: res.isNewRecord,
      stars: res.stars,
      finishedAll: res.finishedAll,
      timeExpired,
      onNextLevel: (next) => this.tryStartMellyLevel(next),
      onReplayLevel: () => this.tryStartMellyLevel(level),
      onOpenMap: () => this.renderMellyMap(),
      onMenu: () => this.goToMenu(),
    });
  }

  private handleGameOver(kid: KidId, score: number, extraStatLabel: string): void {
    audio.stopMusic();
    const { isNewRecord, best } = storage.recordScore(kid, score);
    // Losing all 3 lives counts as 1 game toward the consecutive-game turn limit!
    const turnRes = storage.recordFinishedGame(kid);
    const timeExpired = storage.isDailyTimeExpired();

    if (isNewRecord) {
      audio.playNewRecord();
    } else if (turnRes.mustPassPhone) {
      audio.playTurnPass();
    } else {
      audio.playGameOver();
    }

    showGameOverModal({
      kid,
      score,
      best,
      isNewRecord,
      mustPassPhone: turnRes.mustPassPhone,
      consecutiveLimit: turnRes.limit,
      timeExpired,
      extraStatLabel,
      onReplay: () =>
        kid === 'tommy'
          ? this.tryEnterKid('tommy')
          : this.tryStartMellyLevel(this.currentMellyLevel),
      onSwitchSibling: (other) => this.tryEnterKid(other),
      onMenu: () => this.goToMenu(),
      onOpenParentCode: () => {
        this.goToMenu();
        this.openParentModal();
      },
    });
  }
}

new GameAppController();
