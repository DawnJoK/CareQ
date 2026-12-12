// Device features via Expo modules: haptics, text-to-speech, local notifications, persistent storage.
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LANGS } from './i18n.js';

const native = Platform.OS !== 'web';

export const haptic = (kind = 'light') => {
  if (!native) return;
  const run = kind === 'success' ? () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    : kind === 'warning' ? () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
    : () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  run().catch(() => {});
};

/** Read text aloud (helps elderly / low-vision patients). Works on web (speechSynthesis) and native. */
export function speak(text, lang = 'en') {
  if (!text) return;
  try { Speech.stop(); Speech.speak(text, { language: LANGS[lang]?.speech ?? 'en-IN', rate: 0.9 }); } catch { /* speech unavailable */ }
}
export const stopSpeaking = () => { try { Speech.stop(); } catch { /* ignore */ } };

export const store = {
  async get(key, fallback) { try { const v = await AsyncStorage.getItem(`careq:${key}`); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { return AsyncStorage.setItem(`careq:${key}`, JSON.stringify(value)).catch(() => {}); },
};

if (native) {
  Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: false }) });
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('meds', { name: 'Medicine reminders', importance: Notifications.AndroidImportance.HIGH }).catch(() => {});
  }
}

export async function ensureNotifyPermission() {
  if (!native) {
    if (typeof Notification === 'undefined') return false;
    if (Notification.permission === 'granted') return true;
    return (await Notification.requestPermission()) === 'granted';
  }
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function notifyNow(title, body) {
  if (!(await ensureNotifyPermission())) return false;
  if (!native) { new Notification(title, { body }); return true; }
  await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  return true;
}

const SLOT_TIMES = { morning: [8, 0], afternoon: [14, 0], night: [21, 0] };
/** Schedules repeating daily local notifications per medicine slot. Native only (returns supported:false on web). */
export async function scheduleMedReminders(prescriptions, slotLabels) {
  if (!native) return { supported: false, count: 0 };
  if (!(await ensureNotifyPermission())) return { supported: true, count: 0, denied: true };
  await Notifications.cancelAllScheduledNotificationsAsync();
  let count = 0;
  for (const [slot, [hour, minute]] of Object.entries(SLOT_TIMES)) {
    const meds = prescriptions.filter((p) => p[slot]).map((p) => p.medicine);
    if (!meds.length) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: slotLabels[slot], body: meds.join(', ') },
      trigger: { hour, minute, repeats: true, channelId: 'meds' },
    });
    count++;
  }
  return { supported: true, count };
}

/** Session token storage: Keychain/Keystore on phones. On web it falls back to localStorage (visible to page scripts, so keep the CSP tight and tokens short-lived). */
export const secureToken = {
  async get() { try { return native ? await SecureStore.getItemAsync('careq_token') : await AsyncStorage.getItem('careq:token'); } catch { return null; } },
  async set(v) { try { if (native) await SecureStore.setItemAsync('careq_token', v); else await AsyncStorage.setItem('careq:token', v); } catch { /* ignore */ } },
  async clear() { try { if (native) await SecureStore.deleteItemAsync('careq_token'); else await AsyncStorage.removeItem('careq:token'); } catch { /* ignore */ } },
};
