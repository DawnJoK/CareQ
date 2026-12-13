import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import {
  SessionContext, bus, gql, colors, size, store, secureToken, setAuthToken, haptic, speak, stopSpeaking, describePush, detectLang,
  translate, LANGS, notifyNow, useBreakpoint, clearAsyncCache, clearMedReminders, localize, canToggleTheme, toggleTheme, useTheme, themedStyles, PageTransition, SlideIn, smooth,
} from '@careq/mfe-sdk';
import { Avatar, Badge, shadow, PageSkeleton } from '@careq/mfe-sdk/src/ui.js';
import { MFES, homeFor } from './mfe-registry';
import LoginScreen from './LoginScreen';

class Boundary extends React.Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  render() { return this.state.err ? <Text style={{ padding: 20, color: colors.bad }}>This section failed to load: {String(this.state.err.message)}</Text> : this.props.children; }
}

const LANG_ORDER = ['en', 'ml', 'hi'];
const ME = '{ me { id role name doctorId doctorIds } }';

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [notice, setNotice] = useState('');
  const [fontScale, setFontScale] = useState(1);
  const [lang, setLang] = useState(detectLang());
  const [voice, setVoice] = useState(false);
  const [tab, setTab] = useState('queue');
  const [toast, setToast] = useState(null);
  const [online, setOnline] = useState(false);
  const [prefsReady, setPrefsReady] = useState(false);
  const { isDesktop } = useBreakpoint();
  const theme = useTheme();
  const themeIcon = theme === 'dark' ? 'sunny' : 'moon';
  const themeLabel = theme === 'dark' ? 'Light mode' : 'Dark mode';
  const paint = Platform.OS === 'web' ? 'web' : theme;
  const t = useCallback((k, v) => translate(lang, k, v), [lang]);

  // ---- session ----
  const signOut = useCallback(async (message = '') => {
    await secureToken.clear();
    setAuthToken(null);
    clearAsyncCache(); // never show one person's cached data to the next person
    clearMedReminders();
    setUser(null); setToast(null); setNotice(message);
  }, []);

  useEffect(() => {
    (async () => {
      setFontScale(await store.get('fontScale', 1));
      setLang(await store.get('lang', detectLang()));
      setVoice(await store.get('voice', false));
      setPrefsReady(true);
      const saved = await secureToken.get();
      if (saved) {
        setAuthToken(saved);
        try { const { me } = await gql(ME); setUser(me); setTab(homeFor(me.role)); } catch { await secureToken.clear(); setAuthToken(null); }
      }
      setBooting(false);
    })();
  }, []);
  useEffect(() => { if (prefsReady) { store.set('fontScale', fontScale); store.set('lang', lang); store.set('voice', voice); } }, [prefsReady, fontScale, lang, voice]);
  useEffect(() => bus.on('auth:expired', () => signOut('Your session expired. Please sign in again.')), [signOut]);

  const signIn = async (type, id, secret) => {
    const { login } = await gql('mutation($t:String!,$i:String!,$s:String!){login(type:$t,id:$i,secret:$s){token user{id role name doctorId doctorIds}}}', { t: type, i: id, s: secret });
    await secureToken.set(login.token);
    clearAsyncCache();
    setAuthToken(login.token);
    setNotice('');
    setUser(login.user);
    setTab(homeFor(login.user.role));
  };

  // ---- live notifications (patients) ----
  useEffect(() => bus.on('push:status', (s) => setOnline(s === 'online')), []);
  const patientId = user?.role === 'patient' ? user.id : null;
  const isStaffUser = !!user && user.role !== 'patient';
  useEffect(() => bus.on('push', (m) => {
    if (isStaffUser && m.type === 'EMERGENCY_ALERT') {
      const alert = localize(m.message, lang);
      setToast({ text: alert, emergency: true }); setTimeout(() => setToast(null), 15000);
      if (voice) speak(alert, lang);
      haptic('warning'); notifyNow('CareQ', alert).catch(() => {});
      return;
    }
    if (!patientId || m.type === 'QUEUE_BOARD' || !m.message || m.patientId !== patientId) return;
    const text = describePush(m, lang);
    setToast({ text }); setTimeout(() => setToast(null), 9000);
    haptic(m.type === 'YOUR_TURN' || m.type === 'REPORT_READY' || m.type === 'DOCTOR_BACK' ? 'success' : 'warning');
    if (voice) speak(text, lang);
    if (['YOUR_TURN', 'NEAR_TURN', 'REPORT_READY', 'DOCTOR_DELAY', 'DOCTOR_BACK'].includes(m.type)) notifyNow('CareQ', text).catch(() => {});
  }), [patientId, isStaffUser, lang, voice]);

  // Warm up the other sections' code shortly after sign-in so tab switches are instant.
  useEffect(() => {
    if (!user) return undefined;
    const h = setTimeout(() => MFES.filter((m) => m.roles.includes(user.role)).forEach((m) => m.preload().catch(() => {})), 600);
    return () => clearTimeout(h);
  }, [user]);

  if (booting) return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator size="large" color={colors.primary} /></View>;
  if (!user) return <SafeAreaProvider key={paint}><StatusBar style={theme === 'dark' ? 'light' : 'dark'} /><LoginScreen onLogin={signIn} notice={notice} /></SafeAreaProvider>;

  const nav = MFES.filter((m) => m.roles.includes(user.role));
  const active = nav.find((m) => m.id === tab) ?? nav[0];
  const Active = active.Component;
  const firstName = user.name.replace(/^(Dr\.|Nurse)\s+/, '').split(' ')[0];
  const nextLang = () => setLang(LANG_ORDER[(LANG_ORDER.indexOf(lang) + 1) % LANG_ORDER.length]);
  const bumpFont = () => setFontScale((f) => (f >= 1.4 ? 1 : Math.round((f + 0.2) * 10) / 10));
  // Say so out loud (and on screen) so the button visibly does something on every screen.
  const toggleVoice = () => {
    stopSpeaking(); haptic();
    const on = !voice;
    setVoice(on);
    const text = localize(on ? 'Voice alerts on' : 'Voice alerts off', lang);
    const spoken = !on || speak(text, lang);
    setToast({ text: spoken ? text : localize('This browser has no voice for this language. Open CareQ in Microsoft Edge to hear it.', lang) });
    setTimeout(() => setToast(null), 5000);
  };
  const roleLabel = user.role === 'patient' ? 'Patient' : user.role === 'doctor' ? 'Doctor' : 'Nurse';
  const L = (v) => localize(v, lang);
  const subtitle = user.role === 'patient' ? t('hello', { name: firstName }) : `${L(roleLabel)} · ${user.name}`;

  const body = (
    <Boundary><Suspense fallback={<View style={{ padding: 24 }}><PageSkeleton /></View>}><PageTransition id={`${active.id}-${lang}`}><Active key={`${user.id}-${lang}`} /></PageTransition></Suspense></Boundary>
  );
  const toastEl = toast && (
    <SlideIn key={toast.text}>
      <Pressable onPress={() => setToast(null)} style={[s.toast, shadow, toast.emergency && { backgroundColor: colors.bad }]} accessibilityRole="alert">
        <Ionicons name={toast.emergency ? 'warning' : 'notifications'} size={20} color="#fff" /><Text style={s.toastTxt}>{toast.text}</Text>
      </Pressable>
    </SlideIn>
  );

  return (
    <SafeAreaProvider key={paint}>
      <SessionContext.Provider value={{ user, patientId, fontScale, lang }}>
        <StatusBar style={isDesktop && theme !== 'dark' ? 'dark' : 'light'} />
        {isDesktop ? (
          <View style={s.shell}>
            <View style={s.sidebar}>
              <View style={s.logoRow}>
                <View style={s.logoMark}><Ionicons name="heart" size={20} color="#fff" /></View>
                <Text style={s.logoTxt}>CareQ</Text>
              </View>
              <Text style={s.navGroup}>{L(user.role === 'patient' ? 'My care' : 'Clinic')}</Text>
              {nav.map((m) => {
                const on = active.id === m.id;
                return (
                  <Pressable key={m.id} onPress={() => setTab(m.id)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={({ hovered }) => [s.navItem, smooth, on && s.navItemOn, !on && hovered && { backgroundColor: colors.hover }]}>
                    <Ionicons name={on ? m.icon : `${m.icon}-outline`} size={20} color={on ? colors.primary : colors.muted} />
                    <Text style={[s.navTxt, { fontSize: size(15, fontScale) }, on && { color: colors.primary }]}>{t(m.tKey)}</Text>
                  </Pressable>
                );
              })}
              <View style={{ flex: 1 }} />
              <View style={s.prefRow}>
                <IconBtn icon="text" label="Text size" onPress={bumpFont} />
                <IconBtn icon="language" label={`Language: ${LANGS[lang].label}`} onPress={nextLang} text={LANGS[lang].label} />
                <IconBtn icon={voice ? 'volume-high' : 'volume-mute'} label="Voice alerts" onPress={toggleVoice} active={voice} />
                {canToggleTheme && <IconBtn icon={themeIcon} label={themeLabel} onPress={toggleTheme} />}
              </View>
              <View style={s.patientCard}>
                <Avatar name={user.name.replace(/^(Dr\.|Nurse)\s+/, '')} dim={38} tone={user.role === 'patient' ? colors.primary : colors.teal} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={s.patientName} numberOfLines={1}>{user.name}</Text>
                  <Text style={s.patientSub}>{L(roleLabel)}</Text>
                </View>
                <Pressable onPress={() => signOut()} accessibilityRole="button" accessibilityLabel="Sign out" style={s.signOut}>
                  <Ionicons name="log-out-outline" size={20} color={colors.muted} />
                </Pressable>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <View style={s.topbar}>
                <View>
                  <Text style={[s.pageTitle, { fontSize: size(24, fontScale) }]}>{t(active.tKey)}</Text>
                  <Text style={[s.pageSub, { fontSize: size(14, fontScale) }]}>{subtitle}</Text>
                </View>
                <View style={s.topRight}>
                  {user.role !== 'patient' && <Badge tone="info" icon="shield-checkmark" label="Access is logged" />}
                  <View style={[s.status, { backgroundColor: online ? colors.okSoft : colors.warnSoft }]}>
                    <View style={[s.dot, { backgroundColor: online ? colors.ok : colors.warn }]} />
                    <Text style={{ color: online ? colors.ok : colors.warn, fontWeight: '700', fontSize: 13 }}>{L(online ? 'Live updates on' : 'Connecting…')}</Text>
                  </View>
                </View>
              </View>
              {toastEl}
              <View style={{ flex: 1 }}>{body}</View>
            </View>
          </View>
        ) : (
          <SafeAreaView style={s.mobile} edges={['top', 'bottom']}>
            <LinearGradient colors={['#C2256B', '#4A1230']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.header}>
              <View style={s.brandRow}>
                <Ionicons name="heart-circle" size={size(30, fontScale)} color="#fff" />
                <Text style={[s.brand, { fontSize: size(24, fontScale) }]}>CareQ</Text>
                <View style={[s.dot, { backgroundColor: online ? '#4ADE80' : '#FBBF24', marginLeft: 12 }]} />
                <Text style={s.live}>{L(online ? 'live' : 'connecting')}</Text>
              </View>
              <View style={s.row}>
                <Pill onPress={() => signOut()} icon="log-out-outline" label={`${firstName} · ${L('sign out')}`} a11y="Sign out" />
                <Pill onPress={bumpFont} icon="text" label="A+" a11y="Increase text size" />
                <Pill onPress={nextLang} icon="language" label={LANGS[lang].label} a11y="Change language" />
                {canToggleTheme && <Pill onPress={toggleTheme} icon={themeIcon} label="" a11y={themeLabel} />}
                <Pill onPress={toggleVoice} icon={voice ? 'volume-high' : 'volume-mute'} label={voice ? t('voice_on') : t('voice_off')} a11y="Toggle voice alerts" />
              </View>
            </LinearGradient>
            {toastEl}
            <View style={{ flex: 1 }}>{body}</View>
            <View style={s.tabs}>
              {nav.map((m) => {
                const on = active.id === m.id;
                return (
                  <Pressable key={m.id} onPress={() => { haptic(); setTab(m.id); }} style={[s.tab, on && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                    <Ionicons name={on ? m.icon : `${m.icon}-outline`} size={size(22, fontScale)} color={on ? colors.primary : colors.muted} />
                    <Text numberOfLines={1} style={{ fontSize: size(12, fontScale), color: on ? colors.primary : colors.muted, fontWeight: '700' }}>{t(m.tKey)}</Text>
                  </Pressable>
                );
              })}
            </View>
          </SafeAreaView>
        )}
      </SessionContext.Provider>
    </SafeAreaProvider>
  );
}

function IconBtn({ icon, label, onPress, active, text }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[s.iconBtn, active && { backgroundColor: colors.soft, borderColor: colors.primary }]}>
      <Ionicons name={icon} size={18} color={active ? colors.primary : colors.muted} />
      {!!text && <Text style={{ marginLeft: 6, fontWeight: '700', fontSize: 12, color: colors.muted }}>{text}</Text>}
    </Pressable>
  );
}

function Pill({ onPress, icon, label, a11y }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y} style={s.pill}>
      <Ionicons name={icon} size={16} color="#fff" />
      <Text style={s.pillTxt} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const s = themedStyles(() => StyleSheet.create({
  shell: { flex: 1, flexDirection: 'row', backgroundColor: colors.bg },
  sidebar: { width: 264, backgroundColor: colors.surface, borderRightWidth: 1, borderColor: colors.line, padding: 20 },
  logoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 26 },
  logoMark: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  logoTxt: { fontSize: 22, fontWeight: '800', color: colors.ink, marginLeft: 10 },
  navGroup: { fontSize: 11, fontWeight: '700', letterSpacing: 0.8, color: colors.label, textTransform: 'uppercase', marginBottom: 8, marginLeft: 12 },
  navItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingHorizontal: 12, borderRadius: 10, marginBottom: 2 },
  navItemOn: { backgroundColor: colors.soft },
  navTxt: { marginLeft: 12, fontSize: 15, fontWeight: '600', color: colors.muted },
  prefRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  iconBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 38, minWidth: 38, paddingHorizontal: 9, borderRadius: 10, borderWidth: 1, borderColor: colors.line },
  patientCard: { flexDirection: 'row', alignItems: 'center', padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.subtle },
  patientName: { fontWeight: '700', color: colors.ink, fontSize: 14 },
  patientSub: { fontSize: 12, color: colors.muted },
  signOut: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 32, paddingVertical: 20, backgroundColor: colors.surface, borderBottomWidth: 1, borderColor: colors.line },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pageTitle: { fontSize: 24, fontWeight: '800', color: colors.ink },
  pageSub: { fontSize: 14, color: colors.muted, marginTop: 2 },
  status: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 12, borderRadius: 20 },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 7 },
  mobile: { flex: 1, backgroundColor: colors.bg },
  header: { padding: 14, paddingTop: Platform.OS === 'android' ? 14 : 12 },
  brandRow: { flexDirection: 'row', alignItems: 'center' },
  brand: { fontWeight: '900', color: '#fff', marginLeft: 6 },
  live: { color: '#FFD6E7', fontSize: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.18)', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, marginRight: 8, marginBottom: 6, minHeight: 36 },
  pillTxt: { color: '#fff', fontWeight: '700', marginLeft: 6, maxWidth: 170 },
  toast: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.toast, padding: 14, marginHorizontal: 16, marginTop: 12, borderRadius: 12 },
  toastTxt: { color: '#fff', fontSize: 15, fontWeight: '600', marginLeft: 10, flex: 1 },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 9, minHeight: 56 },
  tabOn: { backgroundColor: colors.soft },
}));
