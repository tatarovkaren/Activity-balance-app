import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text } from 'react-native-svg';
import { dayDiff, type ISODate } from '../core/dates';
import { useI18n } from '../i18n';
import { T } from './kit';
import { useTheme } from './theme';

type Points = { d: ISODate; v: number }[];

function scale(points: Points) {
  const values = points.map(point => point.v);
  const low = Math.floor((Math.min(...values) - 0.1) * 2) / 2;
  const high = Math.ceil((Math.max(...values) + 0.1) * 2) / 2;
  return { ticks: [high, (high + low) / 2, low], y: (value: number) => 114 - 100 * (value - low) / (high - low) };
}

export function ChillWeightChart({ from, to, weights, fat }: { from: ISODate; to: ISODate; weights: Points; fat: Points }) {
  const t = useTheme();
  const { f, tx } = useI18n();
  const green = t.dark ? '#57F46A' : '#00893E';
  const x = (date: ISODate) => 42 + 232 * dayDiff(from, date) / Math.max(1, dayDiff(from, to));
  const graph = (points: Points, color: string, right: boolean) => {
    if (!points.length) return null;
    const axis = scale(points);
    return (
      <>
        {axis.ticks.map(value => <Text key={value} x={right ? 280 : 36} y={axis.y(value) + 3} textAnchor={right ? 'start' : 'end'} fontSize={10} fill={t.muted}>{f.input(value)}</Text>)}
        {points.length === 1 ? <Circle cx={x(points[0].d)} cy={axis.y(points[0].v)} r={3} fill={color} /> :
          <Polyline points={points.map(point => `${x(point.d)},${axis.y(point.v)}`).join(' ')} stroke={color} strokeWidth={2.5} strokeDasharray={right ? '4 3' : undefined} fill="none" />}
      </>
    );
  };
  return (
    <View testID="chillWeightChart">
      <T size={12}>
        {weights.length ? <T color={t.red} size={12}>{tx.chill.weight} · {tx.common.kg}  </T> : null}
        {fat.length ? <T color={green} size={12}>{tx.charts.fat} · %</T> : null}
      </T>
      <Svg viewBox="0 0 320 140" width="100%" height={160}>
        {[14, 64, 114].map(y => <Line key={y} x1={42} x2={274} y1={y} y2={y} stroke={t.muted} opacity={0.22} />)}
        {graph(weights, t.red, false)}
        {graph(fat, green, true)}
        <Text x={42} y={134} fill={t.muted} fontSize={10}>{f.dm(from)}</Text>
        <Text x={274} y={134} fill={t.muted} fontSize={10} textAnchor="end">{f.dm(to)}</Text>
      </Svg>
    </View>
  );
}
