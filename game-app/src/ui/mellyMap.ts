import { audio } from '../core/audio';
import { storage } from '../core/storage';
import { MELLY_LEVELS, MELLY_ZONES } from '../games/melly/mellyLevels';

export interface MellyMapCallbacks {
  onSelectLevel: (level: number) => void;
  onBackToMenu: () => void;
}

export function renderMellyLevelMap(container: HTMLElement, callbacks: MellyMapCallbacks): void {
  const st = storage.getState();
  const { unlockedLevel, levelStars, completedAll } = st.mellyProgress;
  const totalStars = Object.values(levelStars).reduce((acc, v) => acc + v, 0);

  const zonesHtml = MELLY_ZONES.map((zone) => {
    const levels = MELLY_LEVELS.filter((l) => l.zone === zone.id);
    const tilesHtml = levels
      .map((lvl) => {
        const unlocked = lvl.level <= unlockedLevel;
        const stars = levelStars[lvl.level] ?? 0;
        const isCurrent = lvl.level === unlockedLevel && !completedAll;
        const starsDisplay = unlocked
          ? '★'.repeat(stars) + '☆'.repeat(3 - stars)
          : '🔒';

        return `
          <button
            class="level-tile ${unlocked ? 'unlocked' : 'locked'} ${isCurrent ? 'current' : ''} zone-${zone.id}"
            data-level="${lvl.level}"
            ${unlocked ? '' : 'disabled'}
          >
            <span class="level-tile-emoji">${unlocked ? lvl.missionEmoji : '🔒'}</span>
            <strong class="level-tile-num">${lvl.level}</strong>
            <span class="level-tile-stars">${starsDisplay}</span>
          </button>
        `;
      })
      .join('');

    return `
      <section class="zone-card zone-${zone.id}">
        <div class="zone-header">
          <h3>${zone.name}</h3>
          <span>${zone.subtitle}</span>
        </div>
        <div class="level-grid">${tilesHtml}</div>
      </section>
    `;
  }).join('');

  container.innerHTML = `
    <div class="melly-map-screen">
      <div class="melly-map-topbar">
        <button class="icon-btn" id="map-back" aria-label="Torna al Menu">⬅️</button>
        <div class="melly-map-title-wrap">
          <h2>🦄 Regno di Melly</h2>
          <p>⭐ ${totalStars} / 60 Stelle • 🏆 Record ${st.scores.mellyBest}</p>
        </div>
        <button class="icon-btn" id="map-mute" aria-label="Audio">${audio.isMuted() ? '🔇' : '🔊'}</button>
      </div>

      <button class="btn btn-primary-melly map-continue-btn" id="map-continue">
        ▶ Gioca Livello ${unlockedLevel}${completedAll ? ' (Gran Finale!)' : ''}
      </button>

      <div class="zones-scroll">
        ${zonesHtml}
      </div>
    </div>
  `;

  container.querySelector('#map-back')?.addEventListener('click', () => {
    audio.playClick();
    callbacks.onBackToMenu();
  });

  const muteBtn = container.querySelector('#map-mute') as HTMLButtonElement;
  muteBtn?.addEventListener('click', () => {
    const muted = audio.toggleMute();
    muteBtn.textContent = muted ? '🔇' : '🔊';
  });

  container.querySelector('#map-continue')?.addEventListener('click', () => {
    audio.playClick();
    callbacks.onSelectLevel(unlockedLevel);
  });

  container.querySelectorAll<HTMLButtonElement>('.level-tile.unlocked').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.playClick();
      callbacks.onSelectLevel(Number(btn.dataset.level));
    });
  });
}
