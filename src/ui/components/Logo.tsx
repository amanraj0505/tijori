import React from 'react';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { color } from '../tokens';
import { Text } from './Text';

interface Props {
  size?: number;
  variant?: 'default' | 'mono';
}

/** A safe door with its dial set to twelve (spec §6.4). */
export function Logo({ size = 64, variant = 'default' }: Props) {
  const door = variant === 'mono' ? color.ink : color.text;
  const dial = variant === 'mono' ? color.ink : color.brass;
  const small = size < 40;
  const sw = small ? 5 : 3.5;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none" accessibilityRole="image" accessibilityLabel="Tijori">
      <Rect x={5} y={5} width={54} height={54} rx={15} stroke={door} strokeWidth={sw} />
      <Circle cx={32} cy={32} r={13} stroke={dial} strokeWidth={sw} />
      <Line x1={32} y1={19} x2={32} y2={26} stroke={dial} strokeWidth={sw} strokeLinecap="round" />
      {!small && <Circle cx={32} cy={32} r={2.6} fill={dial} />}
    </Svg>
  );
}

export function Wordmark({ large }: { large?: boolean }) {
  return <Text variant={large ? 'wordmarkLarge' : 'wordmark'}>tijori</Text>;
}
