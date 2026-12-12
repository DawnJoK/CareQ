import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, FadeIn } from '@careq/mfe-sdk';
import { Btn, Field, Segmented, shadow } from '@careq/mfe-sdk/src/ui.js';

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
  const patient = type === 'patient';

  const submit = async () => {
    if (busy) return;
    setBusy(true); setError('');
    try { await onLogin(type, id.trim(), secret); } catch (e) { setError(e.message || 'Sign-in failed'); setSecret(''); } finally { setBusy(false); }
  };

  return (
    <LinearGradient colors={['#0A6EBD', '#0B2239']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <FadeIn y={-10} duration={360}>
        <View style={s.brand}>
          <View style={s.mark}><Ionicons name="heart" size={26} color="#fff" /></View>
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
            <View style={s.healthCard}>
              <Text style={s.hcLabel}>CareQ patient card</Text>
              <Text style={s.hcNum}>{id ? id.toUpperCase() : 'CQ-••••'}</Text>
              <Text style={s.hcHint}>Card number is on the front · PIN is on the back</Text>
            </View>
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

          <View style={s.foot}>
            <Ionicons name="shield-checkmark" size={16} color={colors.muted} />
            <Text style={s.footTxt}>Your access is protected and recorded. Locks after 5 wrong attempts.</Text>
          </View>
        </View>
        </FadeIn>
        <Text style={s.legal}>{process.env.EXPO_PUBLIC_DEMO === '1' ? 'Browser demo · fictional data · changes reset when you reload' : 'Demo build · all data is fictional'}</Text>
      </ScrollView>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', marginBottom: 22 },
  mark: { width: 46, height: 46, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  brandTxt: { color: '#fff', fontSize: 32, fontWeight: '800', marginLeft: 12 },
  card: { width: '100%', maxWidth: 440, backgroundColor: '#fff', borderRadius: 22, padding: 26 },
  h: { fontSize: 24, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 15, color: colors.muted, marginTop: 4, marginBottom: 18 },
  healthCard: { borderRadius: radius.md, padding: 16, marginBottom: 16, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#C5DDF0' },
  hcLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: colors.primary, textTransform: 'uppercase' },
  hcNum: { fontSize: 24, fontWeight: '800', color: colors.ink, marginTop: 4, ...Platform.select({ web: { fontVariant: ['tabular-nums'] }, default: {} }) },
  hcHint: { fontSize: 12, color: colors.muted, marginTop: 4 },
  msg: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: 10, marginTop: 4 },
  msgBad: { backgroundColor: colors.badSoft }, msgInfo: { backgroundColor: colors.soft },
  msgTxt: { marginLeft: 8, flex: 1, fontSize: 14, fontWeight: '600' },
  foot: { flexDirection: 'row', alignItems: 'center', marginTop: 16, justifyContent: 'center' },
  footTxt: { marginLeft: 6, fontSize: 12, color: colors.muted, flex: 1 },
  legal: { marginTop: 18, color: 'rgba(255,255,255,0.7)', fontSize: 12 },
});
