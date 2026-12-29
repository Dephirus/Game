import { audio } from '../core/audio';
import { KidId, storage } from '../core/storage';

export interface MenuCallbacks {
  onSelectGame: (kid: KidId) => void;
  onOpenParentArea: () => void;
}

export function renderMenu(container: HTMLElement, callbacks: MenuCallbacks): void {
  const st = storage.getState();
  const remSec = storage.getDailyRemainingSeconds();
  const limit = st.parental.maxConsecutiveGames;

  const tommyLocked = limit > 0 && st.turns.lockedKid === 'tommy';
  const mellyLocked = limit > 0 && st.turns.lockedKid === 'melly';

  const tommyRemTurns = storage.getRemainingGamesInTurn('tommy');
  const mellyRemTurns = storage.getRemainingGamesInTurn('melly');

  let timeBadgeText = '⏰ Illimitato';
  let timeLow = false;
  if (remSec !== null) {
    const mins = Math.ceil(remSec / 60);
    if (remSec <= 0) {
      timeBadgeText = '🌙 Tempo finito';
      timeLow = true;
    } else if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      timeBadgeText = `⏰ ${h}h ${m}m rimasti`;
    } else {
      timeBadgeText = `⏰ ${mins} min rimasti`;
      timeLow = mins <= 5;
    }
  }

  container.innerHTML = `
    <div class="menu-screen">
      <div class="menu-topbar">
        <div class="time-pill ${timeLow ? 'low' : ''}">${timeBadgeText}</div>
        <div class="topbar-actions">
          <button class="icon-btn" id="menu-mute" aria-label="Audio">${audio.isMuted() ? '🔇' : '🔊'}</button>
          <button class="icon-btn" id="menu-parent" aria-label="Area Genitori">🔒</button>
        </div>
      </div>

      <header class="menu-header">
        <h1 class="menu-title">Le avventure di<br/>Tommy e Melly</h1>
        <p class="menu-subtitle">Scegli con chi giocare adesso!</p>
      </header>

      <div class="cards-stack">
        <button class="game-card tommy ${tommyLocked ? 'locked' : ''} ${mellyLocked ? 'highlighted' : ''}" id="card-tommy">
          <div class="card-portrait-wrap">
            <img class="card-portrait" src="./assets/tommy_portrait.jpg" alt="Tommy" />
          </div>
          <div class="card-info">
            <div>
              <div class="card-badge-row">
                <span class="card-tag">⚡ Corsa 3D Robot</span>
                ${
                  tommyRemTurns !== null && !tommyLocked
                    ? `<span class="turn-pips">${tommyRemTurns}/${limit} partite</span>`
                    : ''
                }
              </div>
              <h2 class="card-name">Tommy</h2>
              <p class="card-desc">Corri nel laboratorio dei robot, prendi i chip e i super bonus!</p>
            </div>
            <div class="card-footer">
              <span class="record-badge">🏆 ${st.scores.tommyBest}</span>
              <span class="play-pill">GIOCA ▶</span>
            </div>
          </div>
          ${
            tommyLocked
              ? `<div class="card-lock-banner">
                   <div class="lock-pill">📱 Ora tocca a Melly!</div>
                 </div>`
              : ''
          }
        </button>

        <button class="game-card melly ${mellyLocked ? 'locked' : ''} ${tommyLocked ? 'highlighted' : ''}" id="card-melly">
          <div class="card-portrait-wrap">
            <img class="card-portrait" src="./assets/melly_portrait.jpg" alt="Melly" />
          </div>
          <div class="card-info">
            <div>
              <div class="card-badge-row">
                <span class="card-tag">🦄 Lv ${st.mellyProgress.unlockedLevel}/20</span>
                ${
                  mellyRemTurns !== null && !mellyLocked
                    ? `<span class="turn-pips">${mellyRemTurns}/${limit} partite</span>`
                    : ''
                }
              </div>
              <h2 class="card-name">Melly</h2>
              <p class="card-desc">20 livelli magici con gattini, panda, cagnolini, coniglietti, koala e unicorni!</p>
            </div>
            <div class="card-footer">
              <span class="record-badge">🏆 ${st.scores.mellyBest}</span>
              <span class="play-pill">GIOCA ▶</span>
            </div>
          </div>
          ${
            mellyLocked
              ? `<div class="card-lock-banner">
                   <div class="lock-pill">📱 Ora tocca a Tommy!</div>
                 </div>`
              : ''
          }
        </button>
      </div>

      <div class="menu-footer-note">
        ${
          limit > 0
            ? `Regola dei turni: max ${limit} ${limit === 1 ? 'partita' : 'partite'} di fila, poi si passa il telefono!`
            : 'Modalità turni libera • Gioca e batti il tuo record!'
        }
      </div>
    </div>
  `;

  container.querySelector('#card-tommy')?.addEventListener('click', () => {
    audio.unlock();
    audio.playClick();
    callbacks.onSelectGame('tommy');
  });

  container.querySelector('#card-melly')?.addEventListener('click', () => {
    audio.unlock();
    audio.playClick();
    callbacks.onSelectGame('melly');
  });

  const muteBtn = container.querySelector('#menu-mute') as HTMLButtonElement;
  muteBtn?.addEventListener('click', () => {
    audio.unlock();
    const muted = audio.toggleMute();
    muteBtn.textContent = muted ? '🔇' : '🔊';
  });

  container.querySelector('#menu-parent')?.addEventListener('click', () => {
    audio.unlock();
    audio.playClick();
    callbacks.onOpenParentArea();
  });
}
