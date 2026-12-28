import {
  DEFAULT_PARENTAL_CONFIG,
  ParentalCommand,
  decodeParentalCode,
  formatDurationIt,
} from '@shared/parentalCodec';

export type KidId = 'tommy' | 'melly';

export interface GameStateData {
  scores: {
    tommyBest: number;
    mellyBest: number;
  };
  audio: {
    muted: boolean;
  };
  parental: {
    maxConsecutiveGames: number; // 0 = illimitato
    dailyLimitMinutes: number; // 0 = illimitato
  };
  usage: {
    dateKey: string;
    usedSeconds: number;
    extraBonusMinutes: number;
    usedBonusCodes: string[];
  };
  turns: {
    activeKid: KidId | null;
    consecutiveCount: number;
    lockedKid: KidId | null;
  };
}

const STORAGE_KEY = 'tommy_melly_game_state_v1';

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createDefaultState(): GameStateData {
  return {
    scores: {
      tommyBest: 0,
      mellyBest: 0,
    },
    audio: {
      muted: false,
    },
    parental: {
      maxConsecutiveGames: DEFAULT_PARENTAL_CONFIG.maxConsecutiveGames,
      dailyLimitMinutes: DEFAULT_PARENTAL_CONFIG.dailyLimitMinutes,
    },
    usage: {
      dateKey: getTodayDateKey(),
      usedSeconds: 0,
      extraBonusMinutes: 0,
      usedBonusCodes: [],
    },
    turns: {
      activeKid: null,
      consecutiveCount: 0,
      lockedKid: null,
    },
  };
}

class StorageManager {
  private state: GameStateData;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.state = this.load();
    this.ensureTodayUsage();
  }

  private load(): GameStateData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw) as Partial<GameStateData>;
      const def = createDefaultState();
      return {
        scores: { ...def.scores, ...(parsed.scores ?? {}) },
        audio: { ...def.audio, ...(parsed.audio ?? {}) },
        parental: { ...def.parental, ...(parsed.parental ?? {}) },
        usage: { ...def.usage, ...(parsed.usage ?? {}) },
        turns: { ...def.turns, ...(parsed.turns ?? {}) },
      };
    } catch {
      return createDefaultState();
    }
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore storage quota errors
    }
    this.listeners.forEach((fn) => fn());
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  getState(): Readonly<GameStateData> {
    this.ensureTodayUsage();
    return this.state;
  }

  ensureTodayUsage(): void {
    const today = getTodayDateKey();
    if (this.state.usage.dateKey !== today) {
      this.state.usage = {
        dateKey: today,
        usedSeconds: 0,
        extraBonusMinutes: 0,
        usedBonusCodes: [],
      };
      this.save();
    }
  }

  setMuted(muted: boolean): void {
    this.state.audio.muted = muted;
    this.save();
  }

  isMuted(): boolean {
    return this.state.audio.muted;
  }

  recordScore(kid: KidId, score: number): { isNewRecord: boolean; best: number } {
    const clean = Math.max(0, Math.floor(score));
    if (kid === 'tommy') {
      const isNewRecord = clean > this.state.scores.tommyBest;
      if (isNewRecord) this.state.scores.tommyBest = clean;
      this.save();
      return { isNewRecord, best: this.state.scores.tommyBest };
    } else {
      const isNewRecord = clean > this.state.scores.mellyBest;
      if (isNewRecord) this.state.scores.mellyBest = clean;
      this.save();
      return { isNewRecord, best: this.state.scores.mellyBest };
    }
  }

  /**
   * Registers a finished run for turn-taking control.
   * Returns true if the kid just reached their consecutive game limit and must pass the phone.
   */
  recordFinishedGame(kid: KidId): {
    mustPassPhone: boolean;
    consecutiveCount: number;
    limit: number;
  } {
    const limit = this.state.parental.maxConsecutiveGames;
    const other: KidId = kid === 'tommy' ? 'melly' : 'tommy';

    if (this.state.turns.activeKid === kid) {
      this.state.turns.consecutiveCount += 1;
    } else {
      // The other sibling played! Unlock previous lock and start this kid's streak at 1
      this.state.turns.activeKid = kid;
      this.state.turns.consecutiveCount = 1;
      if (this.state.turns.lockedKid === other) {
        this.state.turns.lockedKid = null;
      }
    }

    let mustPassPhone = false;
    if (limit > 0 && this.state.turns.consecutiveCount >= limit) {
      this.state.turns.lockedKid = kid;
      mustPassPhone = true;
    } else if (limit === 0) {
      this.state.turns.lockedKid = null;
    }

    this.save();
    return {
      mustPassPhone,
      consecutiveCount: this.state.turns.consecutiveCount,
      limit,
    };
  }

  canStartGame(kid: KidId): {
    allowed: boolean;
    reason?: 'turn_locked' | 'time_expired';
  } {
    this.ensureTodayUsage();
    if (this.isDailyTimeExpired()) {
      return { allowed: false, reason: 'time_expired' };
    }
    const limit = this.state.parental.maxConsecutiveGames;
    if (limit > 0 && this.state.turns.lockedKid === kid) {
      return { allowed: false, reason: 'turn_locked' };
    }
    return { allowed: true };
  }

  getRemainingGamesInTurn(kid: KidId): number | null {
    const limit = this.state.parental.maxConsecutiveGames;
    if (limit <= 0) return null;
    if (this.state.turns.lockedKid === kid) return 0;
    if (this.state.turns.activeKid === kid) {
      return Math.max(0, limit - this.state.turns.consecutiveCount);
    }
    return limit;
  }

  addUsageSeconds(deltaSec: number): void {
    this.ensureTodayUsage();
    if (deltaSec <= 0) return;
    this.state.usage.usedSeconds += deltaSec;
    this.save();
  }

  getDailyAllowedSeconds(): number | null {
    this.ensureTodayUsage();
    const base = this.state.parental.dailyLimitMinutes;
    if (base <= 0) return null; // unlimited
    return (base + this.state.usage.extraBonusMinutes) * 60;
  }

  getDailyRemainingSeconds(): number | null {
    const allowed = this.getDailyAllowedSeconds();
    if (allowed === null) return null;
    return Math.max(0, Math.floor(allowed - this.state.usage.usedSeconds));
  }

  isDailyTimeExpired(): boolean {
    const rem = this.getDailyRemainingSeconds();
    return rem !== null && rem <= 0;
  }

  applyParentalCode(codeInput: string): {
    ok: boolean;
    message: string;
    command?: ParentalCommand;
  } {
    this.ensureTodayUsage();
    const decoded = decodeParentalCode(codeInput);
    if (!decoded) {
      return {
        ok: false,
        message: 'Codice non valido. Controlla le 10 cifre nell’app Genitori.',
      };
    }

    const isOneTimeBonus = decoded.action !== 'apply';
    if (isOneTimeBonus && this.state.usage.usedBonusCodes.includes(decoded.rawCode)) {
      return {
        ok: false,
        message: 'Questo codice bonus è già stato usato oggi. Generane uno nuovo nell’app Genitori.',
      };
    }

    this.state.parental.maxConsecutiveGames = decoded.maxConsecutiveGames;
    this.state.parental.dailyLimitMinutes = decoded.dailyLimitMinutes;

    // If new consecutive limit is higher than current streak or unlimited, lift lock
    if (
      decoded.maxConsecutiveGames === 0 ||
      this.state.turns.consecutiveCount < decoded.maxConsecutiveGames
    ) {
      this.state.turns.lockedKid = null;
    }

    const notes: string[] = [];
    notes.push(
      decoded.maxConsecutiveGames === 0
        ? 'Partite consecutive: illimitate'
        : `Max ${decoded.maxConsecutiveGames} partite di fila`
    );
    notes.push(`Tempo al giorno: ${formatDurationIt(decoded.dailyLimitMinutes)}`);

    if (decoded.action === 'add15') {
      this.state.usage.extraBonusMinutes += 15;
      this.state.usage.usedBonusCodes.push(decoded.rawCode);
      notes.push('+15 minuti aggiunti oggi!');
    } else if (decoded.action === 'add30') {
      this.state.usage.extraBonusMinutes += 30;
      this.state.usage.usedBonusCodes.push(decoded.rawCode);
      notes.push('+30 minuti aggiunti oggi!');
    } else if (decoded.action === 'reset') {
      this.state.usage.usedSeconds = 0;
      this.state.usage.extraBonusMinutes = 0;
      this.state.turns.activeKid = null;
      this.state.turns.consecutiveCount = 0;
      this.state.turns.lockedKid = null;
      this.state.usage.usedBonusCodes.push(decoded.rawCode);
      notes.push('Tempo di oggi e turni azzerati!');
    }

    this.save();
    return {
      ok: true,
      message: `Impostazioni aggiornate! ${notes.join(' • ')}`,
      command: decoded,
    };
  }
}

export const storage = new StorageManager();
