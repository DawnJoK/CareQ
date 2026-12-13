import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Platform, ImageBackground, Pressable, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, FadeIn, canToggleTheme, toggleTheme, useTheme, themedStyles } from '@careq/mfe-sdk';
import { Btn, Field, Segmented, shadow } from '@careq/mfe-sdk/src/ui.js';
import { FloatingIcons, Heartbeat } from './MedicalMotion';

// Medical artwork drawn by tools/art/medical.py (one picture for wide screens, one for phones).
const WIDE = require('./assets/medical-wide.jpg');
const TALL = require('./assets/medical-tall.jpg');
const WIDE_DARK = require('./assets/medical-wide-dark.jpg');
const TALL_DARK = require('./assets/medical-tall-dark.jpg');

/**
 * Two doors into the app:
 *  - Patients: card number (username) + card PIN (a separate secret, never the card number itself)
 *  - Clinicians: staff ID + password
 */
export default function LoginScreen({ onLogin, notice }) {
  const [type, setType] = useState('patient');
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const patient = type === 'patient';
  const { width, height } = useWindowDimensions();
  const dark = useTheme() === 'dark';
  const art = width > height ? (dark ? WIDE_DARK : WIDE) : (dark ? TALL_DARK : TALL);

  const submit = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await onLogin(type, id.trim(), secret); } catch (e) { setError(e.message || 'Sign-in failed'); setSecret(''); } finally { setBusy(false); }
  };

  return (
    <ImageBackground source={art} resizeMode="cover" style={{ flex: 1, backgroundColor: colors.loginBg }}
      imageStyle={{ width: '100%', height: '100%' }}>
      <FloatingIcons />
      {canToggleTheme && (
        <Pressable onPress={toggleTheme} accessibilityRole="button" accessibilityLabel={dark ? 'Light mode' : 'Dark mode'} style={s.themeBtn}>
          <Ionicons name={dark ? 'sunny' : 'moon'} size={20} color={colors.ink} />
        </Pressable>
      )}
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <FadeIn y={-10} duration={360}>
        <View style={s.brand}>
          <Heartbeat><View style={s.mark}><Ionicons name="heart" size={26} color="#fff" /></View></Heartbeat>
          <Text style={s.brandTxt}>CareQ</Text>
        </View>
        </FadeIn>
        <FadeIn y={18} duration={420} delay={120} style={{ width: '100%', alignItems: 'center' }}>
        <View style={[s.card, shadow]}>
          <Text style={s.h}>Welcome back</Text>
          <Text style={s.sub}>{patient ? 'Sign in with your patient card.' : 'Clinic staff sign-in.'}</Text>

          <Segmented value={type} onChange={(v) => { setType(v); setId(''); setSecret(''); setError(''); }}
            options={[['patient', 'Patient', 'person'], ['staff', 'Doctor / Nurse', 'medkit']]} />

          {patient && (
            <LinearGradient colors={['#C2256B', '#A8458F']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.healthCard}>
              <Ionicons name="pulse" size={64} color="rgba(255,255,255,0.22)" style={s.hcMotif} />
              <Text style={s.hcLabel}>CareQ patient card</Text>
              <Text style={s.hcNum}>{id ? id.toUpperCase() : 'CQ-••••'}</Text>
              <Text style={s.hcHint}>Card number is on the front · PIN is on the back</Text>
            </LinearGradient>
          )}

          <Field label={patient ? 'Card number' : 'Staff ID'} icon={patient ? 'card' : 'id-card'} value={id} onChangeText={setId}
            placeholder={patient ? 'CQ-1234' : 'e.g. dr.name'} autoCapitalize={patient ? 'characters' : 'none'} onSubmit={submit} />
          <Field label={patient ? 'Card PIN' : 'Password'} icon="lock-closed" value={secret} onChangeText={setSecret} secure
            keyboardType={patient ? 'number-pad' : 'default'} placeholder={patient ? '6-digit PIN' : 'Your password'} onSubmit={submit} maxLength={patient ? 12 : 128} />

          {!!(error || notice) && (
            <View style={[s.msg, error ? s.msgBad : s.msgInfo]}>
              <Ionicons name={error ? 'alert-circle' : 'information-circle'} size={18} color={error ? colors.bad : colors.primary} />
              <Text style={[s.msgTxt, { color: error ? colors.bad : colors.primary }]}>{error || notice}</Text>
            </View>
          )}

          <Btn title={busy ? 'Signing in…' : 'Sign in'} icon="log-in" onPress={submit} disabled={busy || !id || !secret} />

          {patient && (
            <Pressable onPress={() => setForgot((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: forgot }} style={s.forgot}>
              <Text style={s.forgotTxt}>Forgot your PIN?</Text>
            </Pressable>
          )}
          {patient && forgot && (
            <View style={[s.msg, s.msgInfo]}>
              <Ionicons name="key" size={18} color={colors.primary} />
              <Text style={[s.msgTxt, { color: colors.primary }]}>Take your patient card and a photo ID to the front desk. A nurse will give you a new PIN.</Text>
            </View>
          )}
          <View style={s.foot}>
            <Ionicons name="shield-checkmark" size={16} color={colors.muted} />
            <Text style={s.footTxt}>Your access is protected and recorded. Locks after 5 wrong attempts.</Text>
          </View>
        </View>
        </FadeIn>
        {process.env.EXPO_PUBLIC_DEMO === '1' && <Text style={s.legal}>Browser demo · fictional data · changes reset when you reload</Text>}
      </ScrollView>
    </ImageBackground>
  );
}

const s = themedStyles(() => StyleSheet.create({
  themeBtn: { position: 'absolute', top: 16, right: 16, zIndex: 2, width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glass },
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', marginBottom: 22 },
  mark: { width: 46, height: 46, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  brandTxt: { color: colors.ink, fontSize: 32, fontWeight: '800', marginLeft: 12 },
  card: { width: '100%', maxWidth: 440, backgroundColor: colors.loginCard, borderRadius: 22, padding: 26, borderWidth: 1, borderColor: colors.loginLine },
  h: { fontSize: 24, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 15, color: colors.muted, marginTop: 4, marginBottom: 18 },
  healthCard: { borderRadius: radius.md, padding: 16, marginBottom: 16, overflow: 'hidden' },
  hcMotif: { position: 'absolute', right: 12, top: 14 },
  hcLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: '#FFE4F0', textTransform: 'uppercase' },
  hcNum: { fontSize: 24, fontWeight: '800', color: '#fff', marginTop: 4, ...Platform.select({ web: { fontVariant: ['tabular-nums'] }, default: {} }) },
  hcHint: { fontSize: 12, color: '#FFE4F0', marginTop: 4 },
  msg: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 10, marginTop: 4 },
  msgBad: { backgroundColor: colors.badSoft }, msgInfo: { backgroundColor: colors.soft },
  msgTxt: { marginLeft: 8, flex: 1, fontSize: 14, fontWeight: '600' },
  forgot: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 12, marginTop: 4 },
  forgotTxt: { color: colors.primary, fontWeight: '700', fontSize: 14 },
  foot: { flexDirection: 'row', alignItems: 'center', marginTop: 16, justifyContent: 'center' },
  footTxt: { marginLeft: 6, fontSize: 12, color: colors.muted, flex: 1 },
  legal: { marginTop: 18, color: colors.ink, fontSize: 12, fontWeight: '600', backgroundColor: colors.glass, paddingVertical: 4, paddingHorizontal: 12, borderRadius: 12, overflow: 'hidden' },
}));
