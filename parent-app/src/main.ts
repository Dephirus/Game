import './style.css';
import {
  DEFAULT_PARENTAL_CONFIG,
  ParentalAction,
  buildDeepLinkUrl,
  encodeParentalCode,
  formatDurationIt,
} from '@shared/parentalCodec';

interface ParentAppState {
  pin: string;
  pinCustomized: boolean;
  maxConsecutiveGames: number; // 0 = illimitato, 1..15
  dailyLimitMinutes: number; // 0 = illimitato, step 5 min
  action: ParentalAction;
  seq: number;
}

const STORAGE_KEY = 'tommy_melly_parent_app_v1';

function loadState(): ParentAppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ParentAppState>;
      return {
        pin: parsed.pin ?? '1234',
        pinCustomized: parsed.pinCustomized ?? false,
        maxConsecutiveGames: parsed.maxConsecutiveGames ?? DEFAULT_PARENTAL_CONFIG.maxConsecutiveGames,
        dailyLimitMinutes: parsed.dailyLimitMinutes ?? DEFAULT_PARENTAL_CONFIG.dailyLimitMinutes,
        action: parsed.action ?? 'apply',
        seq: parsed.seq ?? 1,
      };
    }
  } catch {
    // ignore
  }
  return {
    pin: '1234',
    pinCustomized: false,
    maxConsecutiveGames: DEFAULT_PARENTAL_CONFIG.maxConsecutiveGames,
    dailyLimitMinutes: DEFAULT_PARENTAL_CONFIG.dailyLimitMinutes,
    action: 'apply',
    seq: 1,
  };
}

function saveState(st: ParentAppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
  } catch {
    // ignore
  }
}

class ParentControlApp {
  private root: HTMLElement;
  private state: ParentAppState;
  private unlocked = false;
  private changingPin = false;
  private statusMsg = '';

  constructor() {
    this.root = document.getElementById('app')!;
    this.state = loadState();
    this.render();
  }

  private getCurrentCode(): string {
    return encodeParentalCode({
      maxConsecutiveGames: this.state.maxConsecutiveGames,
      dailyLimitMinutes: this.state.dailyLimitMinutes,
      action: this.state.action,
      seq: this.state.seq,
    });
  }

  private render(): void {
    if (!this.unlocked || this.changingPin) {
      this.renderPinScreen();
    } else {
      this.renderDashboard();
    }
  }

  private renderPinScreen(): void {
    let entered = '';
    const isChange = this.changingPin;

    this.root.innerHTML = `
      <div class="pin-screen">
        <img class="pin-logo" src="./assets/app_icon.png" alt="Controllo Genitori" />
        <h1 style="margin:0 0 6px; font-size:1.35rem; font-weight:900;">
          ${isChange ? 'Imposta Nuovo PIN' : 'Genitori — Tommy e Melly'}
        </h1>
        <p style="margin:0; font-size:0.88rem; color:#94a3b8;">
          ${
            isChange
              ? 'Scegli un nuovo PIN a 4 cifre per proteggere questa app.'
              : 'Inserisci il PIN Genitori per gestire i limiti di gioco.'
          }
        </p>
        ${
          !isChange && !this.state.pinCustomized
            ? `<div class="pin-hint">PIN iniziale predefinito: <strong style="color:#fde047">1234</strong> (puoi cambiarlo subito dentro)</div>`
            : ''
        }

        <div class="pin-dots" id="pin-dots">
          <div class="pin-dot"></div>
          <div class="pin-dot"></div>
          <div class="pin-dot"></div>
          <div class="pin-dot"></div>
        </div>
        <div class="pin-err" id="pin-err"></div>

        <div class="pin-pad">
          ${['1', '2', '3', '4', '5', '6', '7', '8', '9', isChange ? '✕' : '', '0', '⌫']
            .map((k) =>
              k
                ? `<button class="pin-key" data-k="${k}">${k}</button>`
                : `<div></div>`
            )
            .join('')}
        </div>
      </div>
    `;

    const dots = Array.from(this.root.querySelectorAll('.pin-dot'));
    const errEl = this.root.querySelector('#pin-err') as HTMLElement;

    const refreshDots = () => {
      dots.forEach((d, idx) => d.classList.toggle('filled', idx < entered.length));
    };

    this.root.querySelectorAll<HTMLButtonElement>('[data-k]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.k!;
        if (k === '✕') {
          this.changingPin = false;
          this.render();
          return;
        }
        if (k === '⌫') {
          entered = entered.slice(0, -1);
          errEl.textContent = '';
          refreshDots();
          return;
        }
        if (entered.length < 4) {
          entered += k;
          errEl.textContent = '';
          refreshDots();
          if (entered.length === 4) {
            if (isChange) {
              this.state.pin = entered;
              this.state.pinCustomized = true;
              saveState(this.state);
              this.changingPin = false;
              this.statusMsg = '✅ Nuovo PIN salvato!';
              this.render();
            } else if (entered === this.state.pin) {
              this.unlocked = true;
              this.render();
            } else {
              errEl.textContent = 'PIN errato. Riprova.';
              entered = '';
              setTimeout(refreshDots, 260);
            }
          }
        }
      });
    });
  }

  private renderDashboard(): void {
    const { maxConsecutiveGames, dailyLimitMinutes, action } = this.state;
    const code = this.getCurrentCode();
    const hours = Math.floor(dailyLimitMinutes / 60);
    const mins = dailyLimitMinutes % 60;
    const isUnlimitedTurns = maxConsecutiveGames === 0;
    const isUnlimitedTime = dailyLimitMinutes === 0;

    this.root.innerHTML = `
      <div class="page">
        <div class="header">
          <div class="brand">
            <img class="brand-icon" src="./assets/app_icon.png" alt="Icona" />
            <div>
              <h1>Controllo Genitori</h1>
              <p>Le avventure di Tommy e Melly</p>
            </div>
          </div>
          <button class="pin-btn" id="btn-change-pin">🔑 PIN</button>
        </div>

        <!-- 1. CONSECUTIVE GAMES LIMIT -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">🔄 Turno partite consecutive</h2>
            <button class="toggle-chip ${isUnlimitedTurns ? 'active' : ''}" id="toggle-turns-unlim">
              ${isUnlimitedTurns ? '✓ Illimitate' : 'Illimitate'}
            </button>
          </div>
          <p class="card-sub">
            Dopo quante partite consecutive (su Tommy o su Melly) compare il messaggio di passare il telefono al fratello/sorella.
          </p>
          <div class="stepper-row">
            <button class="step-btn" id="turns-minus" ${isUnlimitedTurns || maxConsecutiveGames <= 1 ? 'disabled' : ''}>−</button>
            <div class="step-value">
              <strong>${isUnlimitedTurns ? '∞' : maxConsecutiveGames}</strong>
              <span>${
                isUnlimitedTurns
                  ? 'Nessun blocco turno'
                  : maxConsecutiveGames === 1
                    ? '1 partita poi cambia turno'
                    : `${maxConsecutiveGames} partite di fila poi cambia turno`
              }</span>
            </div>
            <button class="step-btn" id="turns-plus" ${isUnlimitedTurns || maxConsecutiveGames >= 15 ? 'disabled' : ''}>+</button>
          </div>
        </section>

        <!-- 2. DAILY TIME LIMIT -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">⏰ Tempo massimo al giorno</h2>
            <button class="toggle-chip ${isUnlimitedTime ? 'active' : ''}" id="toggle-time-unlim">
              ${isUnlimitedTime ? '✓ Illimitato' : 'Illimitato'}
            </button>
          </div>
          <p class="card-sub">
            Imposta quante ore e minuti complessivi i bambini possono usare il gioco ogni giorno (si azzera a mezzanotte).
          </p>

          <div class="time-grid" style="${isUnlimitedTime ? 'opacity:0.42; pointer-events:none;' : ''}">
            <div class="time-col">
              <label>Ore</label>
              <div class="mini-stepper">
                <button class="mini-btn" id="h-minus">−</button>
                <span class="mini-val">${hours}h</span>
                <button class="mini-btn" id="h-plus">+</button>
              </div>
            </div>
            <div class="time-col">
              <label>Minuti</label>
              <div class="mini-stepper">
                <button class="mini-btn" id="m-minus">−</button>
                <span class="mini-val">${String(mins).padStart(2, '0')}m</span>
                <button class="mini-btn" id="m-plus">+</button>
              </div>
            </div>
          </div>

          <div class="presets-row">
            ${[
              { label: '30 min', min: 30 },
              { label: '45 min', min: 45 },
              { label: '1 ora', min: 60 },
              { label: '1h 30m', min: 90 },
              { label: '2 ore', min: 120 },
            ]
              .map(
                (p) =>
                  `<button class="preset-btn ${dailyLimitMinutes === p.min ? 'selected' : ''}" data-preset="${p.min}">${p.label}</button>`
              )
              .join('')}
          </div>
        </section>

        <!-- 3. BONUS ACTIONS FOR TODAY -->
        <section class="card">
          <div class="card-head">
            <h2 class="card-title">✨ Azione extra per oggi</h2>
          </div>
          <div class="actions-grid">
            <button class="action-option ${action === 'apply' ? 'selected' : ''}" data-act="apply">
              Solo aggiorna limiti
            </button>
            <button class="action-option ${action === 'add15' ? 'selected' : ''}" data-act="add15">
              ⏱️ +15 min oggi
            </button>
            <button class="action-option ${action === 'add30' ? 'selected' : ''}" data-act="add30">
              ⏱️ +30 min oggi
            </button>
            <button class="action-option ${action === 'reset' ? 'selected' : ''}" data-act="reset">
              🔓 Azzera oggi & turni
            </button>
          </div>
        </section>

        <!-- 4. GENERATED OFFLINE CODE & APPLY -->
        <section class="card code-card">
          <div class="card-head">
            <h2 class="card-title">🔐 Codice Sicuro Offline</h2>
            <span style="font-size:0.76rem; color:#7dd3fc; font-weight:700;">
              ${formatDurationIt(dailyLimitMinutes)} • ${isUnlimitedTurns ? 'Turni liberi' : `${maxConsecutiveGames} partite`}
            </span>
          </div>
          <p class="card-sub" style="margin-bottom:6px; color:#cbd5e1;">
            Funziona <strong>senza internet</strong>. Se il gioco è su un altro telefono, apri <strong>🔒 Area Genitori</strong> nel gioco e digita queste 10 cifre:
          </p>

          <div class="code-box" id="code-box">${code}</div>

          <button class="btn btn-primary" id="btn-apply-direct">
            ⚡ Applica subito su questo telefono
          </button>

          <div class="btn-row">
            <button class="btn btn-secondary" id="btn-copy">📋 Copia codice</button>
            <button class="btn btn-secondary" id="btn-new-code">🔄 Nuovo codice</button>
          </div>

          <div class="status-toast" id="status-toast">${this.statusMsg}</div>
        </section>
      </div>
    `;

    this.bindDashboardEvents(code);
  }

  private bindDashboardEvents(code: string): void {
    const updateAndRender = (msg = '') => {
      this.statusMsg = msg;
      saveState(this.state);
      this.render();
    };

    this.root.querySelector('#btn-change-pin')?.addEventListener('click', () => {
      this.changingPin = true;
      this.render();
    });

    this.root.querySelector('#toggle-turns-unlim')?.addEventListener('click', () => {
      this.state.maxConsecutiveGames = this.state.maxConsecutiveGames === 0 ? 3 : 0;
      updateAndRender();
    });

    this.root.querySelector('#turns-minus')?.addEventListener('click', () => {
      if (this.state.maxConsecutiveGames > 1) {
        this.state.maxConsecutiveGames--;
        updateAndRender();
      }
    });

    this.root.querySelector('#turns-plus')?.addEventListener('click', () => {
      if (this.state.maxConsecutiveGames < 15) {
        this.state.maxConsecutiveGames++;
        updateAndRender();
      }
    });

    this.root.querySelector('#toggle-time-unlim')?.addEventListener('click', () => {
      this.state.dailyLimitMinutes = this.state.dailyLimitMinutes === 0 ? 60 : 0;
      updateAndRender();
    });

    this.root.querySelector('#h-minus')?.addEventListener('click', () => {
      const next = Math.max(5, this.state.dailyLimitMinutes - 60);
      this.state.dailyLimitMinutes = next;
      updateAndRender();
    });
    this.root.querySelector('#h-plus')?.addEventListener('click', () => {
      const next = Math.min(12 * 60, this.state.dailyLimitMinutes + 60);
      this.state.dailyLimitMinutes = next;
      updateAndRender();
    });
    this.root.querySelector('#m-minus')?.addEventListener('click', () => {
      const next = Math.max(5, this.state.dailyLimitMinutes - 5);
      this.state.dailyLimitMinutes = next;
      updateAndRender();
    });
    this.root.querySelector('#m-plus')?.addEventListener('click', () => {
      const next = Math.min(12 * 60, this.state.dailyLimitMinutes + 5);
      this.state.dailyLimitMinutes = next;
      updateAndRender();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.dailyLimitMinutes = Number(btn.dataset.preset);
        updateAndRender();
      });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.action = btn.dataset.act as ParentalAction;
        if (this.state.action !== 'apply') {
          this.state.seq = (this.state.seq + 1) % 32;
        }
        updateAndRender();
      });
    });

    this.root.querySelector('#btn-apply-direct')?.addEventListener('click', () => {
      const deepLink = buildDeepLinkUrl(code);
      // Advance sequence so next bonus code is always unique
      if (this.state.action !== 'apply') {
        this.state.seq = (this.state.seq + 1) % 32;
        saveState(this.state);
      }
      window.location.href = deepLink;
      const toast = this.root.querySelector('#status-toast');
      if (toast) toast.textContent = '🚀 Invio impostazioni a "Le avventure di Tommy e Melly"...';
    });

    this.root.querySelector('#btn-copy')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code);
        updateAndRender(`📋 Codice ${code} copiato!`);
      } catch {
        updateAndRender(`Codice pronto: ${code}`);
      }
    });

    this.root.querySelector('#btn-new-code')?.addEventListener('click', () => {
      this.state.seq = (this.state.seq + 1) % 32;
      updateAndRender('🔄 Nuovo codice univoco generato!');
    });
  }
}

new ParentControlApp();
