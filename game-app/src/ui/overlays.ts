import { formatDurationIt } from '@shared/parentalCodec';
import { audio } from '../core/audio';
import { KidId, storage } from '../core/storage';

export function createBatterySvg(active: boolean): string {
  const fill = active ? '#22c55e' : '#475569';
  const stroke = active ? '#86efac' : '#64748b';
  return `
    <svg class="battery-svg" viewBox="0 0 34 18" aria-hidden="true">
      <rect x="1.5" y="2" width="27" height="14" rx="3.5" fill="rgba(15,23,42,0.8)" stroke="${stroke}" stroke-width="2"/>
      <rect x="29.5" y="5.5" width="3.5" height="7" rx="1.2" fill="${stroke}"/>
      ${
        active
          ? `<rect x="4" y="4.5" width="22" height="9" rx="1.8" fill="${fill}"/>
             <path d="M16 5.2 L12.5 9.6 L15.2 9.6 L14 13 L18 8.4 L15.3 8.4 Z" fill="#fef08a"/>`
          : ''
      }
    </svg>
  `;
}

export function showPauseModal(
  kid: KidId,
  onResume: () => void,
  onRestart: () => void,
  onMenu: () => void
): HTMLElement {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const isTommy = kid === 'tommy';
  backdrop.innerHTML = `
    <div class="modal-card ${isTommy ? 'tommy-theme' : 'melly-theme'}">
      <img class="modal-avatar" src="./assets/${isTommy ? 'tommy_portrait.jpg' : 'melly_portrait.jpg'}" alt="${isTommy ? 'Tommy' : 'Melly'}" />
      <h2 class="modal-title">Gioco in Pausa</h2>
      <p class="modal-text">Riprendi quando vuoi, ${isTommy ? 'Tommy' : 'Melly'}!</p>
      <div class="btn-stack">
        <button class="btn ${isTommy ? 'btn-primary-tommy' : 'btn-primary-melly'}" data-action="resume">▶ Continua</button>
        <button class="btn btn-secondary" data-action="restart">🔄 Ricomincia</button>
        <button class="btn btn-secondary" data-action="menu">🏠 Torna al Menu</button>
      </div>
    </div>
  `;

  backdrop.querySelector('[data-action="resume"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    onResume();
  });
  backdrop.querySelector('[data-action="restart"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    onRestart();
  });
  backdrop.querySelector('[data-action="menu"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    onMenu();
  });

  document.body.appendChild(backdrop);
  return backdrop;
}

export interface GameOverOptions {
  kid: KidId;
  score: number;
  best: number;
  isNewRecord: boolean;
  mustPassPhone: boolean;
  consecutiveLimit: number;
  timeExpired: boolean;
  extraStatLabel?: string;
  onReplay: () => void;
  onSwitchSibling: (other: KidId) => void;
  onMenu: () => void;
  onOpenParentCode: () => void;
}

export function showGameOverModal(opts: GameOverOptions): HTMLElement {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const isTommy = opts.kid === 'tommy';
  const other: KidId = isTommy ? 'melly' : 'tommy';
  const otherName = other === 'melly' ? 'Melly' : 'Tommy';
  const relation = other === 'melly' ? 'alla tua sorellina Melly' : 'al tuo fratellino Tommy';

  const avatarSrc = opts.mustPassPhone
    ? `./assets/${other === 'tommy' ? 'tommy_portrait.jpg' : 'melly_portrait.jpg'}`
    : `./assets/${isTommy ? 'tommy_portrait.jpg' : 'melly_portrait.jpg'}`;

  let actionButtons = '';
  if (opts.timeExpired) {
    actionButtons = `
      <button class="btn btn-gold" data-action="menu">🏠 Torna al Menu</button>
      <button class="btn btn-secondary" data-action="parent">🔒 Area Genitori</button>
    `;
  } else if (opts.mustPassPhone) {
    actionButtons = `
      <button class="btn ${other === 'tommy' ? 'btn-primary-tommy' : 'btn-primary-melly'}" data-action="switch">
        🎉 Tocca a ${otherName}!
      </button>
      <button class="btn btn-secondary" data-action="menu">🏠 Torna al Menu</button>
    `;
  } else {
    actionButtons = `
      <button class="btn ${isTommy ? 'btn-primary-tommy' : 'btn-primary-melly'}" data-action="replay">
        ⚡ Gioca ancora!
      </button>
      <button class="btn btn-secondary" data-action="menu">🏠 Torna al Menu</button>
    `;
  }

  backdrop.innerHTML = `
    <div class="modal-card ${isTommy ? 'tommy-theme' : 'melly-theme'}">
      <img class="modal-avatar" src="${avatarSrc}" alt="Personaggio" />
      ${opts.isNewRecord ? `<div class="new-record-badge">🏆 NUOVO RECORD!</div>` : ''}
      <h2 class="modal-title">${opts.isNewRecord ? 'Fantastico!' : 'Fine Partita!'}</h2>
      ${opts.extraStatLabel ? `<p class="modal-text" style="margin-bottom:6px">${opts.extraStatLabel}</p>` : ''}
      <div class="score-summary-grid">
        <div class="score-box">
          <span>Punteggio</span>
          <strong>${opts.score}</strong>
        </div>
        <div class="score-box">
          <span>Record</span>
          <strong style="color:#fde047">${opts.best}</strong>
        </div>
      </div>

      ${
        opts.timeExpired
          ? `<div class="pass-phone-box">
               <strong>⏰ Tempo di oggi terminato!</strong>
               <p>Bravissimi! Ora ci riposiamo e giochiamo ancora domani.</p>
             </div>`
          : opts.mustPassPhone
            ? `<div class="pass-phone-box">
                 <strong>📱 Passa il telefono a ${otherName}!</strong>
                 <p>Hai fatto ${opts.consecutiveLimit} ${opts.consecutiveLimit === 1 ? 'partita' : 'partite'} di fila: ora passa il telefono ${relation}!</p>
               </div>`
            : ''
      }

      <div class="btn-stack">${actionButtons}</div>
    </div>
  `;

  backdrop.querySelector('[data-action="replay"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    opts.onReplay();
  });
  backdrop.querySelector('[data-action="switch"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    opts.onSwitchSibling(other);
  });
  backdrop.querySelector('[data-action="menu"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    opts.onMenu();
  });
  backdrop.querySelector('[data-action="parent"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    opts.onOpenParentCode();
  });

  document.body.appendChild(backdrop);
  return backdrop;
}

export interface MellyLevelCompleteOptions {
  level: number;
  score: number;
  best: number;
  isNewRecord: boolean;
  stars: number;
  finishedAll: boolean;
  timeExpired: boolean;
  onNextLevel: (nextLevel: number) => void;
  onReplayLevel: () => void;
  onOpenMap: () => void;
  onMenu: () => void;
}

export function showMellyLevelCompleteModal(opts: MellyLevelCompleteOptions): HTMLElement {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  const starsText = '⭐'.repeat(opts.stars) + '☆'.repeat(3 - opts.stars);

  backdrop.innerHTML = `
    <div class="modal-card melly-theme">
      <img class="modal-avatar" src="./assets/melly_portrait.jpg" alt="Melly" />
      ${
        opts.finishedAll
          ? `<div class="new-record-badge">👑 CAMPIONESSA DEL REGNO!</div>`
          : opts.isNewRecord
            ? `<div class="new-record-badge">🏆 NUOVO RECORD!</div>`
            : ''
      }
      <h2 class="modal-title">${
        opts.finishedAll
          ? 'Hai completato tutti i 20 livelli!'
          : `Livello ${opts.level} Completato!`
      }</h2>
      <div class="level-stars-big">${starsText}</div>
      <p class="modal-text">
        ${
          opts.finishedAll
            ? 'Bravissima Melly! Sei la regina di tutti gli animaletti e degli unicorni magici!'
            : 'Bravissima Melly! Pronta per la prossima avventura?'
        }
      </p>

      <div class="score-summary-grid">
        <div class="score-box">
          <span>Punteggio</span>
          <strong>${opts.score}</strong>
        </div>
        <div class="score-box">
          <span>Record</span>
          <strong style="color:#fde047">${opts.best}</strong>
        </div>
      </div>

      <div class="btn-stack">
        ${
          !opts.finishedAll && !opts.timeExpired
            ? `<button class="btn btn-primary-melly" data-action="next">✨ Livello ${opts.level + 1} ▶</button>`
            : `<button class="btn btn-primary-melly" data-action="replay">🔄 Rigioca Livello ${opts.level}</button>`
        }
        <button class="btn btn-secondary" data-action="map">🗺️ Mappa dei 20 Livelli</button>
        <button class="btn btn-secondary" data-action="menu">🏠 Torna al Menu</button>
      </div>
    </div>
  `;

  backdrop.querySelector('[data-action="next"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    opts.onNextLevel(opts.level + 1);
  });
  backdrop.querySelector('[data-action="replay"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    opts.onReplayLevel();
  });
  backdrop.querySelector('[data-action="map"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    opts.onOpenMap();
  });
  backdrop.querySelector('[data-action="menu"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    opts.onMenu();
  });

  document.body.appendChild(backdrop);
  return backdrop;
}

export function showTurnLockedModal(
  lockedKid: KidId,
  onStartOther: (other: KidId) => void
): HTMLElement {
  const other: KidId = lockedKid === 'tommy' ? 'melly' : 'tommy';
  const otherName = other === 'melly' ? 'Melly' : 'Tommy';
  const relation = other === 'melly' ? 'alla tua sorellina Melly' : 'al tuo fratellino Tommy';
  const limit = storage.getState().parental.maxConsecutiveGames;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card ${other === 'tommy' ? 'tommy-theme' : 'melly-theme'}">
      <img class="modal-avatar" src="./assets/${other === 'tommy' ? 'tommy_portrait.jpg' : 'melly_portrait.jpg'}" alt="${otherName}" />
      <h2 class="modal-title">📱 Ora tocca a ${otherName}!</h2>
      <p class="modal-text">
        Hai già fatto ${limit} ${limit === 1 ? 'partita' : 'partite'} di fila!<br/>
        Passa il telefono ${relation} per far giocare anche lei/lui.
      </p>
      <div class="btn-stack">
        <button class="btn ${other === 'tommy' ? 'btn-primary-tommy' : 'btn-primary-melly'}" data-action="go-other">
          🎉 Avvia ${otherName}!
        </button>
        <button class="btn btn-secondary" data-action="close">Chiudi</button>
      </div>
    </div>
  `;

  backdrop.querySelector('[data-action="go-other"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
    onStartOther(other);
  });
  backdrop.querySelector('[data-action="close"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
  });

  document.body.appendChild(backdrop);
  return backdrop;
}

export function showTimeExpiredModal(onOpenParentCode: () => void): HTMLElement {
  const existing = document.getElementById('time-expired-modal');
  if (existing) return existing;

  const backdrop = document.createElement('div');
  backdrop.id = 'time-expired-modal';
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal-card">
      <img class="modal-avatar" src="./assets/app_icon.jpg" alt="Tommy e Melly" />
      <h2 class="modal-title">🌙 Tempo finito per oggi!</h2>
      <p class="modal-text">
        Avete giocato benissimo oggi!<br/>
        Il tempo giornaliero è terminato: ci vediamo domani per battere nuovi record!
      </p>
      <div class="btn-stack">
        <button class="btn btn-secondary" data-action="parent">🔒 Inserisci Codice Genitori</button>
      </div>
    </div>
  `;

  backdrop.querySelector('[data-action="parent"]')?.addEventListener('click', () => {
    audio.playClick();
    onOpenParentCode();
  });

  document.body.appendChild(backdrop);
  return backdrop;
}

export function showParentCodeModal(onUpdated: () => void): HTMLElement {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.style.zIndex = '120';

  const st = storage.getState();
  const remSec = storage.getDailyRemainingSeconds();
  const remText =
    remSec === null
      ? 'Illimitato'
      : `${Math.floor(remSec / 60)}m ${String(remSec % 60).padStart(2, '0')}s`;
  const usedMin = Math.floor(st.usage.usedSeconds / 60);

  let digits = '';
  let wrongTries = 0;
  let lockUntil = 0;

  backdrop.innerHTML = `
    <div class="modal-card">
      <h2 class="modal-title">🔒 Area Genitori</h2>
      <div class="parent-info-box">
        <div><strong>Limite turni:</strong> ${
          st.parental.maxConsecutiveGames === 0
            ? 'Illimitato'
            : `Max ${st.parental.maxConsecutiveGames} partite di fila`
        }</div>
        <div><strong>Limite al giorno:</strong> ${formatDurationIt(st.parental.dailyLimitMinutes)}${
          st.usage.extraBonusMinutes > 0 ? ` (+${st.usage.extraBonusMinutes}m bonus)` : ''
        }</div>
        <div><strong>Usato oggi:</strong> ${usedMin} min &nbsp;•&nbsp; <strong>Rimasto:</strong> ${remText}</div>
      </div>

      <p class="modal-text" style="font-size:0.84rem; margin-bottom:8px;">
        Inserisci il <strong>codice a 10 cifre</strong> generato dall'app <em>Genitori - Tommy e Melly</em>:
      </p>

      <div class="code-display" id="code-display">_____ - _____</div>
      <div class="code-feedback" id="code-feedback"></div>

      <div class="keypad">
        ${['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓']
          .map(
            (k) =>
              `<button class="key-btn ${k === '⌫' || k === '✓' ? 'action' : ''}" data-key="${k}">${k}</button>`
          )
          .join('')}
      </div>

      <button class="btn btn-secondary" data-action="close">Chiudi</button>
    </div>
  `;

  const displayEl = backdrop.querySelector('#code-display') as HTMLElement;
  const feedbackEl = backdrop.querySelector('#code-feedback') as HTMLElement;

  const renderDigits = () => {
    const padded = digits.padEnd(10, '_');
    displayEl.textContent = `${padded.slice(0, 5)} - ${padded.slice(5)}`;
  };

  const submit = () => {
    const now = Date.now();
    if (now < lockUntil) {
      const waitS = Math.ceil((lockUntil - now) / 1000);
      feedbackEl.className = 'code-feedback err';
      feedbackEl.textContent = `Troppi tentativi: riprova tra ${waitS}s.`;
      return;
    }
    if (digits.length < 10) {
      feedbackEl.className = 'code-feedback err';
      feedbackEl.textContent = 'Inserisci tutte le 10 cifre del codice.';
      return;
    }
    const res = storage.applyParentalCode(digits);
    if (res.ok) {
      audio.playBonus();
      feedbackEl.className = 'code-feedback ok';
      feedbackEl.textContent = res.message;
      setTimeout(() => {
        backdrop.remove();
        document.getElementById('time-expired-modal')?.remove();
        onUpdated();
      }, 1100);
    } else {
      audio.playHit();
      wrongTries++;
      if (wrongTries >= 3) {
        lockUntil = Date.now() + 20000;
        wrongTries = 0;
      }
      feedbackEl.className = 'code-feedback err';
      feedbackEl.textContent = res.message;
      digits = '';
      renderDigits();
    }
  };

  backdrop.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playClick();
      const k = btn.dataset.key!;
      if (k === '⌫') {
        digits = digits.slice(0, -1);
        feedbackEl.textContent = '';
        renderDigits();
      } else if (k === '✓') {
        submit();
      } else if (digits.length < 10) {
        digits += k;
        feedbackEl.textContent = '';
        renderDigits();
        if (digits.length === 10) {
          submit();
        }
      }
    });
  });

  backdrop.querySelector('[data-action="close"]')?.addEventListener('click', () => {
    audio.playClick();
    backdrop.remove();
  });

  document.body.appendChild(backdrop);
  return backdrop;
}
