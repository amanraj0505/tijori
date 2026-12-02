export const color = {
  ink: '#0C0D10', // app background
  surface: '#15171B', // cards, sheets, inputs
  raised: '#1D2026', // rows inside cards, tiles
  line: '#2A2E36', // borders, dividers, inactive track
  divider: '#1D2026', // row separators inside cards
  text: '#F2EFE8', // primary text (warm white)
  textSoft: '#C9CDD6', // body copy on cards
  muted: '#9A9FAA', // labels, secondary text, idle icons
  placeholder: '#8C919C',
  brass: '#E2B65C', // THE accent
  brassSoft: 'rgba(226,182,92,0.14)',
  brassTint: 'rgba(226,182,92,0.06)',
  alert: '#F07167', // destructive + plaintext export only
  alertSoft: 'rgba(240,113,103,0.10)',
  alertBorder: 'rgba(240,113,103,0.35)',
  warn: '#E8C547', // validation warnings ("yellow text under the field")
  onBrass: '#0C0D10',
  toastBg: '#F2EFE8',
  toastText: '#0C0D10',
  toastTrack: '#D8D4CB',
  grab: '#3A3F49',
  scrim: 'rgba(5,6,8,0.62)',
  symbol: '#8FB8FF',
} as const;

// Item-type tints: icon colour + 14% tile background
export const typeTint = {
  login: '#8FB8FF',
  bank: '#E2B65C',
  card: '#F2A65A',
  upi: '#7FD38F',
  id: '#B79CFF',
  wifi: '#6FD3C4',
  note: '#C9CDD6',
  custom: '#E2B65C',
} as const;

export function tintBg(hex: string, alpha = 0.14): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 20, xxl: 24, screen: 20 } as const;
export const radius = { input: 14, card: 20, tile: 18, chip: 999, sheet: 28, button: 16 } as const;
export const icon = { stroke: 1.75, row: 20, button: 22 } as const;
export const motion = { fast: 150, base: 220 } as const;

export const font = {
  inter: 'Inter-Regular',
  interMedium: 'Inter-Medium',
  interSemi: 'Inter-SemiBold',
  manropeSemi: 'Manrope-SemiBold',
  manropeBold: 'Manrope-Bold',
  manropeExtra: 'Manrope-ExtraBold',
  mono: 'JetBrainsMono-Regular',
  monoMedium: 'JetBrainsMono-Medium',
} as const;
