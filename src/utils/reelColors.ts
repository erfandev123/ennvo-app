/**
 * Deterministic multi-color accent palette for Reel Like & Favorite buttons.
 * Rotates vibrant colors cleanly per reel (blue, pink, red, amber/yellow, violet, emerald)
 * so every reel feels lively instead of showing the same single color every time.
 */

export interface ReelAccentColors {
  likeHex: string;
  likeGlow: string;
  favHex: string;
  favGlow: string;
}

export const REEL_LIKE_PALETTE: Array<{ hex: string; glow: string }> = [
  { hex: '#ff3b5c', glow: 'rgba(255, 59, 92, 0.55)' },   // vibrant red-rose
  { hex: '#0a84ff', glow: 'rgba(10, 132, 255, 0.55)' },  // sky blue
  { hex: '#ff4fa3', glow: 'rgba(255, 79, 163, 0.55)' },  // pink
  { hex: '#f59e0b', glow: 'rgba(245, 158, 11, 0.55)' },  // warm amber-yellow
  { hex: '#a855f7', glow: 'rgba(168, 85, 247, 0.55)' },  // violet
  { hex: '#10b981', glow: 'rgba(16, 185, 129, 0.55)' },  // emerald
];

export const REEL_FAV_PALETTE: Array<{ hex: string; glow: string }> = [
  { hex: '#facc15', glow: 'rgba(250, 204, 21, 0.55)' },  // gold yellow
  { hex: '#fb7185', glow: 'rgba(251, 113, 133, 0.55)' }, // coral pink
  { hex: '#38bdf8', glow: 'rgba(56, 189, 248, 0.55)' },  // bright sky
  { hex: '#c084fc', glow: 'rgba(192, 132, 252, 0.55)' }, // soft purple
  { hex: '#f97316', glow: 'rgba(249, 115, 22, 0.55)' },  // sunset orange
  { hex: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.55)' },  // aqua teal
];

function stableHash(key: string): number {
  let h = 5381;
  for (let i = 0; i < key.length; i++) {
    h = ((h << 5) + h) ^ key.charCodeAt(i);
  }
  return Math.abs(h >>> 0);
}

export function getReelActionColors(reelId: string): ReelAccentColors {
  const hash = stableHash(reelId || 'ennvo-reel');
  const likePick = REEL_LIKE_PALETTE[hash % REEL_LIKE_PALETTE.length];
  const favPick = REEL_FAV_PALETTE[(hash + 3) % REEL_FAV_PALETTE.length];
  return {
    likeHex: likePick.hex,
    likeGlow: likePick.glow,
    favHex: favPick.hex,
    favGlow: favPick.glow,
  };
}
