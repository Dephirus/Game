import './style.css';
import { App as CapApp } from '@capacitor/app';
import { audio } from './core/audio';
import { KidId, storage } from './core/storage';
import { renderMenu } from './ui/menu';
import {
  showGameOverModal,
  showParentCodeModal,
  showPauseModal,
  showTimeExpiredModal,
  showTurnLockedModal,
} from './ui/overlays';
import { TommyGame } from './games/tommy/TommyGame';
import { MellyGame } from './games/melly/MellyGame';

type Screen = 'menu' | 'tommy' | 'melly';

class GameAppController {
  private root: HTMLElement;
  private screen: Screen = 'menu';
  private activeGame: TommyGame | MellyGame | null = null;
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

    // Check URL query parameter in browser / web testing too
    const browserCode = new URLSearchParams(window.location.search).get('code');
    if (browserCode) {
      handleUrl(window.location.href);
    }

    // Capacitor Android deep link (`tommymelly://apply?code=XXXXXXXXXX`)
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
      // Running in plain browser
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
        }
      }
    });

    // First user tap unlocks WebAudio on Android WebView
    const unlockOnce = () => {
      audio.unlock();
      if (this.screen === 'menu') audio.startMusic('menu');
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
        if (this.screen === 'menu') {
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
        if (this.screen === 'menu') {
          this.renderCurrentMenu();
          showTimeExpiredModal(() => this.openParentModal());
        } else {
          // Gently let active run stop with a clear notice
          this.showToast('🌙 Tempo finito! Completa questa corsa.', 4000);
        }
      } else if (this.screen === 'menu') {
        // Keep remaining-time pill fresh on menu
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
      onSelectGame: (kid) => this.tryStartGame(kid),
      onOpenParentArea: () => this.openParentModal(),
    });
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

  private tryStartGame(kid: KidId): void {
    const check = storage.canStartGame(kid);
    if (!check.allowed) {
      if (check.reason === 'time_expired') {
        showTimeExpiredModal(() => this.openParentModal());
      } else if (check.reason === 'turn_locked') {
        audio.playTurnPass();
        showTurnLockedModal(kid, (other) => this.tryStartGame(other));
      }
      return;
    }
    this.startGame(kid);
  }

  private startGame(kid: KidId): void {
    this.destroyActiveGame();
    this.screen = kid;

    if (kid === 'tommy') {
      const game = new TommyGame(this.root, {
        onGameOver: (score, chips) =>
          this.handleGameOver('tommy', score, `Hai raccolto ${chips} microchip nel laboratorio!`),
        onPauseRequest: () =>
          showPauseModal(
            'tommy',
            () => game.resume(),
            () => this.tryStartGame('tommy'),
            () => this.goToMenu()
          ),
        onMuteToggle: () => audio.toggleMute(),
      });
      this.activeGame = game;
      game.start();
    } else {
      const game = new MellyGame(this.root, {
        onGameOver: (score, animals) =>
          this.handleGameOver('melly', score, `Hai coccolato ${animals} animaletti nel prato magico!`),
        onPauseRequest: () =>
          showPauseModal(
            'melly',
            () => game.resume(),
            () => this.tryStartGame('melly'),
            () => this.goToMenu()
          ),
        onMuteToggle: () => audio.toggleMute(),
      });
      this.activeGame = game;
      game.start();
    }
  }

  private handleGameOver(kid: KidId, score: number, extraStatLabel: string): void {
    audio.stopMusic();
    const { isNewRecord, best } = storage.recordScore(kid, score);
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
      onReplay: () => this.tryStartGame(kid),
      onSwitchSibling: (other) => this.tryStartGame(other),
      onMenu: () => this.goToMenu(),
      onOpenParentCode: () => {
        this.goToMenu();
        this.openParentModal();
      },
    });
  }
}

new GameAppController();
