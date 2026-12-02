import type { TextStyle } from 'react-native';
import { color, font } from './tokens';

/** Typography tokens (spec §6.2). letterSpacing is in px: −3% of 30 ≈ −0.9. */
export const type = {
  display: { fontFamily: font.manropeExtra, fontSize: 30, lineHeight: 35, letterSpacing: -0.9, color: color.text },
  title: { fontFamily: font.manropeExtra, fontSize: 26, lineHeight: 32, letterSpacing: -0.78, color: color.text },
  titleLarge: { fontFamily: font.manropeExtra, fontSize: 28, lineHeight: 34, letterSpacing: -0.84, color: color.text },
  heading: { fontFamily: font.manropeBold, fontSize: 19, lineHeight: 26, color: color.text },
  body: { fontFamily: font.inter, fontSize: 16, lineHeight: 24, color: color.textSoft },
  bodyStrong: { fontFamily: font.interSemi, fontSize: 16, lineHeight: 22, color: color.text },
  label: { fontFamily: font.inter, fontSize: 13, lineHeight: 18, color: color.muted },
  labelSmall: { fontFamily: font.inter, fontSize: 12, lineHeight: 17, color: color.muted },
  overline: { fontFamily: font.interSemi, fontSize: 13, lineHeight: 18, letterSpacing: 1.3, textTransform: 'uppercase', color: color.muted },
  secret: { fontFamily: font.monoMedium, fontSize: 16, lineHeight: 22, color: color.text },
  secretLarge: { fontFamily: font.monoMedium, fontSize: 26, lineHeight: 34, color: color.text },
  wordmark: { fontFamily: font.manropeExtra, fontSize: 24, lineHeight: 30, letterSpacing: -1.08, color: color.text, textTransform: 'lowercase' },
  wordmarkLarge: { fontFamily: font.manropeExtra, fontSize: 40, lineHeight: 46, letterSpacing: -1.8, color: color.text, textTransform: 'lowercase' },
} satisfies Record<string, TextStyle>;

export type TypeVariant = keyof typeof type;
