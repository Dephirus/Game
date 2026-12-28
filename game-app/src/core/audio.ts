import { storage } from './storage';

type MusicTrack = 'none' | 'menu' | 'tommy' | 'melly';

/**
 * 100% offline Web Audio API synthesizer for cheerful kid-friendly sound effects
 * and looping background melodies (Menu, Tommy futuristic lab, Melly enchanted meadow).
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private currentTrack: MusicTrack = 'none';
  private musicTimer: number | null = null;
  private stepIdx = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();

      this.musicGain.gain.value = 0.22;
      this.sfxGain.gain.value = 0.55;
      this.masterGain.gain.value = storage.isMuted() ? 0 : 0.85;

      this.musicGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  unlock(): void {
    this.ensureContext();
  }

  setMuted(muted: boolean): void {
    storage.setMuted(muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.03);
    }
  }

  isMuted(): boolean {
    return storage.isMuted();
  }

  toggleMute(): boolean {
    const next = !this.isMuted();
    this.setMuted(next);
    if (!next) this.playClick();
    return next;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    dest: 'sfx' | 'music',
    delay = 0,
    slideToFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.musicGain) return;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideToFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideToFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.02, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(dest === 'sfx' ? this.sfxGain : this.musicGain);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  // --- Sound Effects ---
  playClick(): void {
    this.playTone(620, 0.07, 'sine', 0.3, 'sfx', 0, 880);
  }

  playJump(): void {
    this.playTone(280, 0.16, 'triangle', 0.45, 'sfx', 0, 660);
  }

  playSlide(): void {
    this.playTone(440, 0.14, 'sawtooth', 0.18, 'sfx', 0, 180);
  }

  playLaneSwitch(): void {
    this.playTone(420, 0.06, 'sine', 0.25, 'sfx', 0, 560);
  }

  playChip(): void {
    this.playTone(880, 0.08, 'sine', 0.32, 'sfx', 0);
    this.playTone(1318, 0.11, 'triangle', 0.3, 'sfx', 0.05);
  }

  playCuteCatch(high = false): void {
    const base = high ? 660 : 523;
    this.playTone(base, 0.09, 'sine', 0.32, 'sfx', 0);
    this.playTone(base * 1.25, 0.09, 'sine', 0.3, 'sfx', 0.06);
    this.playTone(base * 1.5, 0.14, 'triangle', 0.32, 'sfx', 0.12);
  }

  playBonus(): void {
    const notes = [523, 659, 784, 1046, 1318];
    notes.forEach((n, i) => {
      this.playTone(n, 0.13, 'triangle', 0.34, 'sfx', i * 0.055);
    });
  }

  playShieldBlock(): void {
    this.playTone(540, 0.14, 'triangle', 0.38, 'sfx', 0, 880);
    this.playTone(720, 0.16, 'sine', 0.32, 'sfx', 0.07, 1100);
  }

  playHit(): void {
    this.playTone(200, 0.22, 'sawtooth', 0.38, 'sfx', 0, 75);
    this.playTone(150, 0.25, 'square', 0.22, 'sfx', 0.05, 60);
  }

  playGameOver(): void {
    const notes = [440, 392, 349, 293];
    notes.forEach((n, i) => {
      this.playTone(n, 0.22, 'triangle', 0.32, 'sfx', i * 0.16);
    });
  }

  playNewRecord(): void {
    const notes = [523, 659, 784, 1046, 784, 1046, 1318];
    notes.forEach((n, i) => {
      this.playTone(n, 0.16, 'triangle', 0.38, 'sfx', i * 0.09);
    });
  }

  playTurnPass(): void {
    const notes = [587, 740, 880, 1175];
    notes.forEach((n, i) => {
      this.playTone(n, 0.16, 'sine', 0.32, 'sfx', i * 0.1);
    });
  }

  // --- Background Music Loops ---
  startMusic(track: MusicTrack): void {
    if (this.currentTrack === track && this.musicTimer !== null) return;
    this.stopMusic();
    this.currentTrack = track;
    this.stepIdx = 0;
    if (track === 'none') return;

    const tempoMs = track === 'tommy' ? 165 : track === 'melly' ? 210 : 250;

    // Friendly pentatonic/major melodies
    const melodies: Record<Exclude<MusicTrack, 'none'>, { lead: number[]; bass: number[]; wave: OscillatorType }> = {
      menu: {
        lead: [523, 659, 784, 659, 880, 784, 659, 587, 523, 587, 659, 784, 1046, 880, 784, 0],
        bass: [261, 0, 261, 0, 220, 0, 220, 0, 174, 0, 174, 0, 196, 0, 196, 0],
        wave: 'triangle',
      },
      tommy: {
        // Energetic futuristic synth-pop arcade groove
        lead: [523, 0, 659, 784, 880, 784, 659, 523, 587, 0, 784, 880, 1046, 880, 784, 659],
        bass: [130, 130, 196, 130, 146, 146, 220, 146, 174, 174, 220, 174, 196, 196, 246, 196],
        wave: 'square',
      },
      melly: {
        // Sweet magical fairy-tale music box melody
        lead: [659, 784, 880, 1046, 880, 784, 659, 587, 523, 659, 784, 880, 784, 659, 587, 0],
        bass: [261, 0, 329, 0, 220, 0, 261, 0, 174, 0, 220, 0, 196, 0, 246, 0],
        wave: 'sine',
      },
    };

    const m = melodies[track];
    const tick = () => {
      if (this.currentTrack !== track) return;
      if (!storage.isMuted() && document.visibilityState === 'visible') {
        const i = this.stepIdx % m.lead.length;
        const leadNote = m.lead[i];
        const bassNote = m.bass[i];
        if (leadNote > 0) {
          this.playTone(
            leadNote,
            (tempoMs / 1000) * 0.85,
            m.wave,
            track === 'tommy' ? 0.14 : 0.22,
            'music'
          );
        }
        if (bassNote > 0) {
          this.playTone(bassNote, (tempoMs / 1000) * 0.9, 'triangle', 0.2, 'music');
        }
      }
      this.stepIdx++;
    };

    tick();
    this.musicTimer = window.setInterval(tick, tempoMs);
  }

  stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.currentTrack = 'none';
  }
}

export const audio = new AudioEngine();
