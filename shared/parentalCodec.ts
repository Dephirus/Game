/**
 * Offline signed 10-digit parental control codec shared between:
 *  - "Le avventure di Tommy e Melly" (game-app)
 *  - "Genitori - Tommy e Melly" (parent-app)
 *
 * Works 100% offline:
 *  - On the same device: sent directly via Android deep link `tommymelly://apply?code=XXXXXXXXXX`
 *  - Across two devices: typed as a 10-digit code `XXXXX-XXXXX`
 */

export type ParentalAction = 'apply' | 'add15' | 'add30' | 'reset';

export interface ParentalCommand {
  /** 0 = illimitato, 1..15 = partite consecutive massime prima di passare il telefono */
  maxConsecutiveGames: number;
  /** 0 = illimitato, 5..1275 (step di 5 min) = limite giornaliero in minuti */
  dailyLimitMinutes: number;
  /** Azione opzionale immediata per la giornata corrente */
  action: ParentalAction;
  /** Contatore 0..31 per impedire il riutilizzo di codici bonus (+15/+30/reset) */
  seq: number;
}

export const DEFAULT_PARENTAL_CONFIG = {
  maxConsecutiveGames: 3,
  dailyLimitMinutes: 60, // 1 ora al giorno di default (modificabile dai genitori)
};

export const DEEP_LINK_SCHEME = 'tommymelly';

const ACTION_TO_NUM: Record<ParentalAction, number> = {
  apply: 0,
  add15: 1,
  add30: 2,
  reset: 3,
};

const NUM_TO_ACTION: ParentalAction[] = ['apply', 'add15', 'add30', 'reset'];

// Shared offline authentication constants (embedded in both APKs)
const SECRET_A = 0x5a7c3e91;
const SECRET_B = 0x9e3779b9;
const SECRET_C = 0x2f6e2b1d;

function mix32(x: number): number {
  let h = x >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function computeMac14(payload19: number): number {
  let h = (payload19 ^ SECRET_A) >>> 0;
  h = mix32(h + SECRET_B);
  h = mix32((h ^ (payload19 * 0x45d9f3b)) + SECRET_C);
  return h & 0x3fff; // 14 bits
}

function deriveMask19(mac14: number): number {
  const h = mix32((mac14 ^ SECRET_C) + SECRET_A);
  return h & 0x7ffff; // 19 bits
}

/**
 * Normalizes and encodes a ParentalCommand into a 10-digit signed code (e.g. "48291-03752").
 */
export function encodeParentalCode(cmd: ParentalCommand): string {
  const maxConsec = Math.max(0, Math.min(15, Math.round(cmd.maxConsecutiveGames)));
  const dailySteps =
    cmd.dailyLimitMinutes <= 0
      ? 0
      : Math.max(1, Math.min(255, Math.round(cmd.dailyLimitMinutes / 5)));
  const actionNum = ACTION_TO_NUM[cmd.action] ?? 0;
  const seq = ((Math.round(cmd.seq) % 32) + 32) % 32;

  // Pack 19-bit payload: [maxConsec:4][dailySteps:8][action:2][seq:5]
  const payload19 =
    ((maxConsec & 0xf) << 15) |
    ((dailySteps & 0xff) << 7) |
    ((actionNum & 0x3) << 5) |
    (seq & 0x1f);

  const mac14 = computeMac14(payload19);
  const obfPayload19 = payload19 ^ deriveMask19(mac14);

  const combined = (BigInt(obfPayload19) << 14n) | BigInt(mac14);
  const raw = combined.toString(10).padStart(10, '0');
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

/**
 * Decodes and verifies a 10-digit parental code. Returns null if invalid/tampered.
 */
export function decodeParentalCode(input: string): (ParentalCommand & { rawCode: string }) | null {
  const digits = input.replace(/\D/g, '');
  if (digits.length !== 10) return null;

  let combined: bigint;
  try {
    combined = BigInt(digits);
  } catch {
    return null;
  }

  if (combined < 0n || combined >= (1n << 33n)) return null;

  const mac14 = Number(combined & 0x3fffn);
  const obfPayload19 = Number(combined >> 14n);
  const payload19 = obfPayload19 ^ deriveMask19(mac14);

  if (computeMac14(payload19) !== mac14) {
    return null;
  }

  const maxConsecutiveGames = (payload19 >> 15) & 0xf;
  const dailySteps = (payload19 >> 7) & 0xff;
  const actionNum = (payload19 >> 5) & 0x3;
  const seq = payload19 & 0x1f;

  return {
    maxConsecutiveGames,
    dailyLimitMinutes: dailySteps * 5,
    action: NUM_TO_ACTION[actionNum] ?? 'apply',
    seq,
    rawCode: digits,
  };
}

export function buildDeepLinkUrl(code: string): string {
  const digits = code.replace(/\D/g, '');
  return `${DEEP_LINK_SCHEME}://apply?code=${digits}`;
}

export function formatDurationIt(totalMinutes: number): string {
  if (totalMinutes <= 0) return 'Illimitato';
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return h === 1 ? '1 ora' : `${h} ore`;
  return `${h}h ${m}m`;
}
