// Shared UI kit: one visual language for every micro-frontend.
import React from 'react';
import { Pressable, Text, View, ScrollView, Platform, StyleSheet, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, size, useSession, useBreakpoint } from './index.js';
import { themedStyles } from './theme.js';
import { localize } from './phrases.js';
import { FadeIn, Skeleton, smooth } from './motion.js';

export const shadow = Platform.select({
  web: { boxShadow: '0 1px 2px rgba(15,31,51,0.05), 0 6px 20px rgba(15,31,51,0.06)' },
  default: { elevation: 2, shadowColor: '#0F1F33', shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
});

/** Translator for the signed-in user's language. */
const useL = () => { const { lang } = useSession(); return (v) => localize(v, lang); };
/** Translates text children; adjacent strings and numbers are joined first so whole sentences can match. */
function translated(children, L) {
  const parts = React.Children.toArray(children);
  if (parts.every((c) => typeof c === 'string' || typeof c === 'number')) return L(parts.join(''));
  return parts.map((c) => (typeof c === 'string' ? L(c) : c));
}

/** Scrolling page with a centred max-width column and responsive padding. */
export function Page({ children, title, subtitle, loading }) {
  const { isDesktop } = useBreakpoint();
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: isDesktop ? 32 : 16, paddingBottom: 48, alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth: 1120 }}>
        {!isDesktop && !!title && (
          <View style={{ marginBottom: 14 }}>
            <T k="title">{title}</T>
            {!!subtitle && <T k="small" color={colors.muted}>{subtitle}</T>}
          </View>
        )}
        {loading ? <PageSkeleton /> : children}
      </View>
    </ScrollView>
  );
}

/** Shown instead of a spinner while a screen's first data arrives. */
export function PageSkeleton() {
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 14, marginBottom: 20 }}>
        {[0, 1, 2].map((i) => <View key={i} style={[s.card, { flex: 1, minWidth: 140, marginBottom: 0 }]}><Skeleton w="45%" h={12} /><Skeleton w="35%" h={28} r={6} style={{ marginTop: 14 }} /><Skeleton w="70%" h={12} style={{ marginTop: 12 }} /></View>)}
      </View>
      {[0, 1].map((i) => <View key={i} style={s.card}><Skeleton w="40%" h={18} /><Skeleton h={12} style={{ marginTop: 14 }} /><Skeleton w="85%" h={12} style={{ marginTop: 8 }} /><Skeleton w="60%" h={12} style={{ marginTop: 8 }} /></View>)}
    </View>
  );
}

/** Horizontal on desktop, stacked on mobile. `ratio` = flex weights for the columns. */
export function Cols({ children, ratio = [1, 1], gap = 20 }) {
  const { isDesktop } = useBreakpoint();
  const kids = React.Children.toArray(children);
  return (
    <View style={{ flexDirection: isDesktop ? 'row' : 'column', alignItems: 'flex-start', marginHorizontal: isDesktop ? -gap / 2 : 0 }}>
      {kids.map((k, i) => <View key={i} style={{ flex: isDesktop ? ratio[i] ?? 1 : undefined, width: isDesktop ? undefined : '100%', paddingHorizontal: isDesktop ? gap / 2 : 0 }}>{k}</View>)}
    </View>
  );
}

export function Btn({ title, onPress, kind = 'primary', disabled, icon, compact, style }) {
  const { fontScale } = useSession();
  const L = useL();
  const palette = {
    primary: [colors.primary, '#fff', colors.primary], secondary: [colors.soft, colors.primary, colors.soft],
    ghost: ['transparent', colors.primary, colors.line], danger: [colors.badSoft, colors.bad, colors.badSoft], onDark: ['rgba(255,255,255,0.16)', '#fff', 'rgba(255,255,255,0.25)'],
    emergency: [colors.bad, '#fff', colors.bad],
  }[kind];
  const fs = size(compact ? 14 : 16, fontScale);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled}
      style={({ pressed, hovered }) => [s.btn, compact && s.btnCompact, smooth, { backgroundColor: palette[0], borderColor: palette[2], opacity: disabled ? 0.5 : pressed ? 0.85 : hovered ? 0.92 : 1, transform: [{ scale: pressed && !disabled ? 0.97 : 1 }] }, style]}>
      {!!icon && <Ionicons name={icon} size={fs + 2} color={palette[1]} style={{ marginRight: 8 }} />}
      <Text style={{ color: palette[1], fontSize: fs, fontWeight: '700' }}>{L(title)}</Text>
    </Pressable>
  );
}

export function Card({ children, tone, style, flush, wrapStyle, delay = 0 }) {
  const t = { bad: [colors.badSoft, colors.badLine], warn: [colors.warnSoft, colors.warnLine], ok: [colors.okSoft, colors.okLine], info: [colors.soft, colors.infoLine] }[tone];
  return (
    <FadeIn y={8} duration={260} delay={delay} style={wrapStyle}>
      <View style={[s.card, shadow, t && { backgroundColor: t[0], borderColor: t[1] }, flush && { padding: 0 }, style]}>{children}</View>
    </FadeIn>
  );
}

export function T({ children, k = 'body', color, style, numberOfLines }) {
  const { fontScale } = useSession();
  const L = useL();
  const map = { title: [26, '800'], h: [18, '700'], body: [16, '400'], small: [13, '400'], big: [48, '800'], label: [12, '700'] };
  const [fs, fw] = map[k];
  return <Text numberOfLines={numberOfLines} style={[{ fontSize: size(fs, fontScale), fontWeight: fw, color: color ?? colors.ink }, k === 'label' && { letterSpacing: 0.6, textTransform: 'uppercase' }, style]}>{translated(children, L)}</Text>;
}

export function Chip({ label, active, onPress }) {
  const { fontScale } = useSession();
  const L = useL();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed, hovered }) => [s.chip, smooth, active && { backgroundColor: colors.primary, borderColor: colors.primary }, !active && hovered && { backgroundColor: colors.soft }, { transform: [{ scale: pressed ? 0.96 : 1 }] }]}>
      <Text style={{ color: active ? '#fff' : colors.ink, fontSize: size(14, fontScale), fontWeight: '600' }}>{L(label)}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone = 'neutral', icon }) {
  const { fontScale } = useSession();
  const L = useL();
  const t = { ok: [colors.okSoft, colors.ok], warn: [colors.warnSoft, colors.warn], bad: [colors.badSoft, colors.bad], info: [colors.soft, colors.primary], neutral: [colors.chip, colors.muted] }[tone];
  return (
    <View style={[s.badge, { backgroundColor: t[0] }]}>
      {!!icon && <Ionicons name={icon} size={13} color={t[1]} style={{ marginRight: 4 }} />}
      <Text style={{ color: t[1], fontSize: size(12, fontScale), fontWeight: '700' }}>{L(label)}</Text>
    </View>
  );
}

export function Avatar({ name = '?', dim = 36, tone = colors.primary }) {
  const ini = name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return <View style={{ width: dim, height: dim, borderRadius: dim / 2, backgroundColor: tone, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '800', fontSize: dim * 0.38 }}>{ini}</Text></View>;
}

export function Stat({ label, value, hint, icon, tone = 'info' }) {
  const c = { info: [colors.soft, colors.primary], ok: [colors.okSoft, colors.ok], warn: [colors.warnSoft, colors.warn], bad: [colors.badSoft, colors.bad] }[tone];
  return (
    <Card wrapStyle={{ flex: 1, minWidth: 160 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T k="label" color={colors.muted}>{label}</T>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c[0], alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={18} color={c[1]} /></View>
      </View>
      <T k="title" style={{ marginTop: 6, fontSize: 30 }}>{value}</T>
      {!!hint && <T k="small" color={colors.muted}>{hint}</T>}
    </Card>
  );
}

export function StatRow({ children }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 20 }}>{children}</View>;
}

export function SectionTitle({ children, right }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, marginTop: 4 }}><T k="h">{children}</T>{right}</View>;
}

export function EmptyState({ icon = 'checkmark-circle-outline', text }) {
  return <View style={{ alignItems: 'center', padding: 24 }}><Ionicons name={icon} size={34} color={colors.muted} /><T color={colors.muted} style={{ marginTop: 8, textAlign: 'center' }}>{text}</T></View>;
}

/** Labelled text input. `secure` hides the value (PINs, passwords). */
export function Field({ label, value, onChangeText, placeholder, secure, keyboardType, icon, autoCapitalize = 'none', onSubmit, maxLength, multiline, style }) {
  const { fontScale } = useSession();
  const L = useL();
  return (
    <View style={[{ marginBottom: 12 }, style]}>
      {!!label && <T k="label" color={colors.muted} style={{ marginBottom: 6 }}>{label}</T>}
      <View style={[s.field, multiline && { alignItems: 'flex-start' }]}>
        {!!icon && <Ionicons name={icon} size={18} color={colors.muted} style={{ marginRight: 10, marginTop: multiline ? 12 : 0 }} />}
        <TextInput
          value={value} onChangeText={onChangeText} placeholder={L(placeholder)} placeholderTextColor={colors.placeholder}
          secureTextEntry={secure} keyboardType={keyboardType} autoCapitalize={autoCapitalize} autoCorrect={false}
          onSubmitEditing={onSubmit} maxLength={maxLength} multiline={multiline} accessibilityLabel={label}
          style={[{ flex: 1, fontSize: size(16, fontScale), color: colors.ink, paddingVertical: 12, minHeight: multiline ? 90 : 46 }, Platform.OS === 'web' && { outlineStyle: 'none' }]}
        />
      </View>
    </View>
  );
}

/** Two-or-more option toggle (e.g. Patient / Doctor-Nurse). */
export function Segmented({ options, value, onChange }) {
  const { fontScale } = useSession();
  const L = useL();
  return (
    <View style={s.seg}>
      {options.map(([key, label, icon]) => {
        const on = key === value;
        return (
          <Pressable key={key} onPress={() => onChange(key)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={[s.segItem, on && s.segOn]}>
            {!!icon && <Ionicons name={icon} size={17} color={on ? colors.primary : colors.muted} style={{ marginRight: 7 }} />}
            <Text style={{ fontWeight: '700', fontSize: size(14, fontScale), color: on ? colors.primary : colors.muted }}>{L(label)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = themedStyles(() => StyleSheet.create({
  btn: { flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 18, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', marginTop: 10, minHeight: 46, borderWidth: 1 },
  btnCompact: { paddingVertical: 8, paddingHorizontal: 12, minHeight: 36, marginTop: 0 },
  card: { backgroundColor: colors.card, borderRadius: radius.md, padding: 18, marginBottom: 14, borderWidth: 1, borderColor: colors.line },
  chip: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 24, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, marginRight: 8, marginBottom: 8 },
  field: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm, paddingHorizontal: 12, backgroundColor: colors.field },
  seg: { flexDirection: 'row', backgroundColor: colors.chip, borderRadius: 12, padding: 4, marginBottom: 18 },
  segItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 9 },
  segOn: { backgroundColor: colors.segOn, ...Platform.select({ web: { boxShadow: '0 1px 3px rgba(15,31,51,0.12)' }, default: { elevation: 1 } }) },
  badge: { flexDirection: 'row', alignItems: 'center', paddingVertical: 3, paddingHorizontal: 9, borderRadius: 12, alignSelf: 'flex-start' },
}));
