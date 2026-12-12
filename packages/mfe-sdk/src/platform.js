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

// Browsers load their voice list in the background, so ask for it early.
const synth = !native && typeof window !== 'undefined' ? window.speechSynthesis : null;
synth?.getVoices();

/** The best voice the browser has for a language: the natural-sounding online ones first (Edge, Chrome). */
function webVoice(lang) {
  const matches = synth.getVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(lang));
  return matches.find((v) => /natural/i.test(v.name)) ?? matches.find((v) => v.lang.toLowerCase().endsWith('in')) ?? matches[0];
}

/**
 * Read text aloud. Returns false when there is no voice for the language (e.g. Chrome has none for Malayalam).
 * Note: "online" browser voices send the text to the browser vendor to be spoken.
 */
export function speak(text, lang = 'en') {
  if (!text) return true;
  const language = LANGS[lang]?.speech ?? 'en-IN';
  try {
    if (synth) {
      const voice = webVoice(lang);
      if (!voice && lang !== 'en' && synth.getVoices().length) return false;
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.lang = voice?.lang ?? language;
      if (voice) utterance.voice = voice;
      utterance.rate = 0.9;
      synth.cancel();
      synth.speak(utterance);
      return true;
    }
    Speech.stop();
    Speech.speak(text, { language, rate: 0.9 });
    return true;
  } catch { return false; }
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
const webTimers = [];
export const clearMedReminders = () => { webTimers.splice(0).forEach(clearTimeout); };
/** Web browsers cannot schedule notifications for later, so the reminders run while the page stays open. */
async function scheduleWebReminders(prescriptions, slotLabels, onDue) {
  clearMedReminders();
  const allowed = await ensureNotifyPermission().catch(() => false);
  let count = 0;
  for (const [slot, [hour, minute]] of Object.entries(SLOT_TIMES)) {
    const meds = prescriptions.filter((p) => p[slot]).map((p) => p.medicine).join(', ');
    if (!meds) continue;
    const arm = () => {
      const next = new Date();
      next.setHours(hour, minute, 0, 0);
      if (next <= new Date()) next.setDate(next.getDate() + 1);
      webTimers.push(setTimeout(() => { onDue?.(slotLabels[slot], meds); if (allowed) notifyNow(slotLabels[slot], meds).catch(() => {}); arm(); }, next - new Date()));
    };
    arm();
    count++;
  }
  return { supported: false, web: true, count };
}

/** Schedules daily reminders per medicine slot: system notifications on phones, in-page timers on the web. */
export async function scheduleMedReminders(prescriptions, slotLabels, onDue) {
  if (!native) return scheduleWebReminders(prescriptions, slotLabels, onDue);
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
