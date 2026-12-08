import { motion } from './motion';
import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextStyle, type ViewStyle } from 'react-native';
import { MONO, useFs, useTheme } from './theme';
import { useI18n } from '../i18n';
import { parseNum, maskDate } from './kit.parse';

export function Card({
  title,
  accent,
  right,
  titleAction,
  children,
  style,
}: {
  title?: string;
  accent?: string;
  right?: React.ReactNode;
  titleAction?: React.ReactNode;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const fs = useFs();
  return (
    <View
      style={[
        s.card,
        { backgroundColor: t.card, borderColor: accent ? accent + '55' : t.cardBorder },
        style,
      ]}
    >
      {title ? (
        <View style={s.cardHead}>
          {titleAction ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', maxWidth: '100%', gap: 6, flexShrink: 1 }}>
              {accent ? <View style={[s.dot, { backgroundColor: accent }]} /> : null}
              <Text style={[s.cardTitle, { flexShrink: 1, minWidth: 0, color: accent || t.muted, fontSize: fs(12) }]}>{title.toUpperCase()}</Text>
              {titleAction}
            </View>
          ) : <>
            {accent ? <View style={[s.dot, { backgroundColor: accent }]} /> : null}
            <Text style={[s.cardTitle, { color: accent || t.muted, fontSize: fs(12) }]}>{title.toUpperCase()}</Text>
          </>}
          {!titleAction || right ? <View style={{ flex: 1 }} /> : null}
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function T({
  children,
  muted,
  color,
  size,
  bold,
  mono,
  style,
  numberOfLines,
  onPress,
  testID,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  testID?: string;
  muted?: boolean;
  color?: string;
  size?: number;
  bold?: boolean;
  mono?: boolean;
  style?: TextStyle;
  numberOfLines?: number;
}) {
  const t = useTheme();
  const px = useFs()(size || 14);
  return (
    <Text
      testID={testID}
      numberOfLines={numberOfLines}
      onPress={onPress}
      style={[
        {
          color: color || (muted ? t.muted : t.text),
          fontSize: px,
          lineHeight: Math.round(px * 1.4),
          fontWeight: bold ? '700' : '400',
          fontFamily: mono ? MONO : undefined,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export const Row = ({ children, gap = 8, style }: { children: React.ReactNode; gap?: number; style?: ViewStyle }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: 'wrap' }, style]}>{children}</View>
);

/** Строка полей ввода: каждое поле растягивается поровну, на узком экране переносится. */
export function Fields({ children, min = 72, gap = 8 }: { children: React.ReactNode; min?: number; gap?: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap, alignItems: 'flex-end' }}>
      {React.Children.toArray(children)
        .filter(Boolean)
        .map((c, i) => (
          <View key={i} style={{ flexGrow: 1, flexShrink: 1, flexBasis: min, minWidth: min }}>
            {c}
          </View>
        ))}
    </View>
  );
}

export const Gap = ({ h = 8 }: { h?: number }) => <View style={{ height: h }} />;

export { parseNum, maskDate } from './kit.parse';


export function NumField({
  label,
  value,
  onChange,
  onCommitText,
  onDraftText,
  placeholder,
  digits,
  big,
  disabled,
  width,
  testID,
  suffix,
  autoFocus,
  fitTextScale,
  compactValue,
  accessibilityLabel,
}: {
  label?: string;
  value: number | undefined;
  placeholder?: string;
  digits?: number;
  big?: boolean;
  disabled?: boolean;
  width?: number | `${number}%`;
  testID?: string;
  suffix?: string;
  autoFocus?: boolean;
  fitTextScale?: number;
  compactValue?: boolean;
  accessibilityLabel?: string;
  onDraftText?: (text: string | undefined) => void;
} & (
  | { onChange: (v: number | undefined) => void; onCommitText?: never }
  | { onChange?: never; onCommitText: (text: string) => void }
)) {
  const t = useTheme();
  const { f } = useI18n();
  // десятичный разделитель — по языку (72,5 / 72.5); ввод принимает и запятую, и точку
  const [text, setText] = useState(f.input(value));
  const pendingText = useRef<string | undefined>(undefined);
  const finish = () => {
    const draft = pendingText.current;
    if (draft === undefined || !onCommitText) return;
    pendingText.current = undefined;
    onDraftText?.(undefined);
    onCommitText(draft);
    setText(f.input(value));
  };
  const [previous, setPrevious] = useState({ value, format: f });
  if (value !== previous.value || f !== previous.format) {
    setPrevious({ value, format: f });
    if (f !== previous.format || parseNum(text, f.decimal) !== value) setText(f.input(value));
  }
  const k = useFs();
  const preferredSize = k(compactValue ? 22 : big ? (text.length > 6 ? 22 : 27) : 16);
  const [inputWidth, setInputWidth] = useState(0);
  // The layout width excludes the sibling unit, but still includes the input padding.
  const characters = Math.max(1, (text || placeholder || '').length);
  const fitSize = inputWidth > 0 ? Math.floor((inputWidth - (compactValue ? 23 : 16)) / (0.65 * characters * (fitTextScale || 1))) : preferredSize;
  const fs = fitTextScale ? Math.max(compactValue ? 13 : 16, Math.min(preferredSize, fitSize)) : preferredSize;
  return (
    <View style={{ width: width as any, alignSelf: width ? undefined : 'stretch', opacity: disabled ? 0.4 : 1 }}>
      {label ? <Text style={[s.label, { color: t.muted, fontSize: k(12) }]}>{label}</Text> : null}
      <View style={[s.inputWrap, { backgroundColor: t.input, borderColor: t.line }]}>
        <TextInput
          testID={testID}
          accessibilityLabel={accessibilityLabel}
          onLayout={fitTextScale ? (event) => setInputWidth(event.nativeEvent.layout.width) : undefined}
          autoFocus={autoFocus}
          editable={!disabled}
          value={text}
          placeholder={placeholder}
          placeholderTextColor={t.muted + '99'}
          inputMode="decimal"
          keyboardType="decimal-pad"
          returnKeyType={onCommitText ? 'done' : undefined}
          onBlur={onCommitText ? finish : undefined}
          onSubmitEditing={onCommitText ? finish : undefined}
          onChangeText={(x) => {
            if (onCommitText) {
              pendingText.current = x;
              setText(x);
              onDraftText?.(x);
              return;
            }
            const clean = x.replace(/[^\d.,\-\s]/g, '');
            setText(clean);
            const v = parseNum(clean, f.decimal);
            onChange(v == null ? undefined : digits != null ? Math.round(v * 10 ** digits) / 10 ** digits : v);
          }}
          style={[
            s.input,
            { color: t.text, fontSize: fs, fontFamily: MONO, fontWeight: big ? '700' : '500', height: k(big ? 46 : 38) },
            fitTextScale ? { paddingHorizontal: 6 } : null,
          ]}
        />
        {suffix ? <Text style={{ color: t.muted, paddingRight: 8, fontSize: k(14) }}>{suffix}</Text> : null}
      </View>
    </View>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  testID,
  secure,
  numeric,
}: {
  label?: string;
  value: string | undefined;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  testID?: string;
  secure?: boolean;
  /** Цифровая клавиатура на телефоне (дата). */
  numeric?: boolean;
}) {
  const t = useTheme();
  const k = useFs();
  return (
    <View style={{ alignSelf: 'stretch' }}>
      {label ? <Text style={[s.label, { color: t.muted, fontSize: k(12) }]}>{label}</Text> : null}
      <TextInput
        testID={testID}
        value={value || ''}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.muted + '99'}
        multiline={multiline}
        secureTextEntry={secure}
        inputMode={numeric ? 'numeric' : undefined}
        keyboardType={numeric ? 'number-pad' : undefined}
        style={[
          s.input,
          s.inputWrap,
          {
            color: t.text,
            backgroundColor: t.input,
            borderColor: t.line,
            fontSize: k(14),
            minHeight: k(multiline ? 72 : 38),
            textAlignVertical: multiline ? 'top' : 'center',
            paddingTop: multiline ? 8 : 0,
          },
        ]}
      />
    </View>
  );
}

/** Поле даты: формат по языку (ДД.ММ.ГГГГ / YYYY-MM-DD), точки или дефисы ставятся сами. */
export function DateField({
  label,
  value,
  onChange,
  placeholder,
  testID,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  /** Своя подсказка; по умолчанию — формат даты языка. */
  placeholder?: string;
  testID?: string;
}) {
  const { f } = useI18n();
  return (
    <TextField
      label={label}
      value={value}
      numeric
      placeholder={placeholder || f.dateInputPlaceholder}
      onChange={(v) => onChange(maskDate(v, f.dateInputPlaceholder))}
      testID={testID}
    />
  );
}

export function Btn({
  title,
  onPress,
  kind = 'ghost',
  color,
  disabled,
  small,
  testID,
  accessibilityLabel,
  expanded,
  caption,
  textColor,
  style,
}: {
  title: string;
  textColor?: string;
  caption?: { text: string; textColor: string; fill: string };
  onPress: () => void;
  kind?: 'solid' | 'ghost' | 'link';
  color?: string;
  disabled?: boolean;
  small?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  expanded?: boolean;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const fs = useFs();
  const c = color || t.amber;
  if (kind === 'link')
    return (
      <Pressable testID={testID} onPress={onPress} disabled={disabled} hitSlop={6} style={{ flexShrink: 1, maxWidth: '100%' }}>
        <Text style={{ color: c, textDecorationLine: 'underline', fontSize: fs(small ? 13 : 14) }}>{title}</Text>
      </Pressable>
    );
  return (
    <Pressable
      {...motion("action")}
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={expanded == null && !caption ? undefined : "button"}
      accessibilityState={expanded == null ? undefined : { expanded }}
      aria-expanded={expanded}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.btn,
        small && { paddingVertical: 7, paddingHorizontal: 12 },
        kind === 'solid' ? { backgroundColor: c, borderColor: c } : { borderColor: t.line, backgroundColor: t.input },
        { opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      <Text style={{ color: textColor ?? (kind === 'solid' ? t.onAccent : t.text), fontWeight: '600', fontSize: fs(small ? 13 : 15), textAlign: 'center' }}>
        {title}
      </Text>
      {caption ? <Text testID={testID ? testID + 'Status' : undefined} style={{
        color: caption.textColor, backgroundColor: caption.fill, borderRadius: 5,
        fontSize: fs(11), fontWeight: '700', textAlign: 'center',
        paddingHorizontal: 5, paddingVertical: 1, marginTop: 2, maxWidth: '100%',
      }}>{caption.text}</Text> : null}
    </Pressable>
  );
}

export function Seg<V extends string>({
  options,
  value,
  onChange,
  color,
  testID,
  fit = false,
}: {
  options: { v: V; label: string }[];
  value: V | undefined;
  onChange: (v: V) => void;
  color?: string;
  testID?: string;
  fit?: boolean;
}) {
  const t = useTheme();
  const fs = useFs();
  const c = color || t.amber;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} testID={testID}>
      {options.map((o) => {
        const on = o.v === value;
        return (
          <Pressable
            key={o.v}
            {...motion("action")}
            onPress={() => onChange(o.v)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={[s.chip, fit && { flexShrink: 1, maxWidth: '100%' }, { borderColor: on ? c : t.line, backgroundColor: on ? c + '22' : 'transparent' }]}
          >
            <Text style={{ color: on ? c : t.text, fontSize: fs(13), fontWeight: on ? '700' : '400' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Bar({ value, color }: { value: number; color: string }) {
  const t = useTheme();
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: t.line, overflow: 'hidden' }}>
      <View {...motion("bar-fill")} style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, height: 6, backgroundColor: color }} />
    </View>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: 1, backgroundColor: t.line, marginVertical: 10 }} />;
}

export function Note({ children, color }: { children: React.ReactNode; color?: string }) {
  const t = useTheme();
  const fs = useFs();
  return <Text style={{ color: color || t.amber, fontSize: fs(13), lineHeight: fs(18) }}>{children}</Text>;
}

const s = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 1, padding: 14, marginBottom: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' },
  dot: { width: 10, height: 10, borderRadius: 3 },
  cardTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 1.2 },
  label: { fontSize: 12, marginBottom: 4 },
  inputWrap: { borderWidth: 1, borderRadius: 10, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minWidth: 0, width: '100%', paddingHorizontal: 10, outlineStyle: 'none' as any },
  btn: { borderWidth: 1, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  chip: { borderWidth: 1, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 },
});
