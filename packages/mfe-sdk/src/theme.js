// Light and dark palettes. Screens only use `colors.<name>`.
//  - Web: every colour is a CSS variable, so switching theme repaints instantly without rebuilding any screen.
//  - Phones: starts from the system setting; the switch updates `colors` and the app redraws (see App.js).
import { useEffect, useState } from 'react';
import { Appearance, Platform } from 'react-native';
import { store } from './platform.js';

//             name: [light, dark]
const PALETTE = {
  bg: ['#FFF4F8', '#1A0E15'], card: ['#FFFFFF', '#27161F'], ink: ['#3D1A2B', '#F8E8EF'], muted: ['#7A5A68', '#C9A9B8'],
  primary: ['#C2256B', '#E0488F'], primaryDark: ['#961A52', '#B93B78'], primaryInk: ['#FFFFFF', '#FFFFFF'],
  ok: ['#12805C', '#38C391'], okSoft: ['#E4F5EE', '#12332A'], warn: ['#B45309', '#EBA44E'], warnSoft: ['#FEF3E2', '#382913'],
  bad: ['#C0362C', '#E5645A'], badSoft: ['#FDECEA', '#3A1E1F'], line: ['#F3D9E4', '#47293A'], soft: ['#FCE4EE', '#45223A'],
  teal: ['#A8458F', '#C369B0'],
  surface: ['#FFFFFF', '#27161F'], field: ['#FFFFFF', '#1F1119'], hover: ['#FDF0F5', '#331D2A'], chip: ['#F8E9EF', '#39202F'],
  segOn: ['#FFFFFF', '#553146'], subtle: ['#FEF8FA', '#22131B'], label: ['#A78594', '#A98898'], placeholder: ['#B99AA8', '#866678'],
  skeleton: ['#F2DEE7', '#402535'], toast: ['#3D1A2B', '#4F2C3F'],
  badLine: ['#F3C6C1', '#6B2F2B'], warnLine: ['#F4D7A8', '#69491F'], okLine: ['#B7E3D0', '#1F5A47'], infoLine: ['#F2BCD3', '#72375A'],
  loginBg: ['#FDE6EF', '#170B12'], loginCard: ['#FFF7FA', '#27161F'], loginLine: ['#F2BFD4', '#60304A'],
  glass: ['rgba(255,255,255,0.75)', 'rgba(60,34,48,0.85)'],
};

const web = Platform.OS === 'web' && typeof document !== 'undefined';

function initialMode() {
  if (web) {
    try { const saved = window.localStorage.getItem('careq:theme'); if (saved === 'dark' || saved === 'light') return saved; } catch { /* private mode */ }
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
}

let mode = initialMode();
const listeners = new Set();

export const colors = Object.fromEntries(Object.entries(PALETTE).map(([name, [light, dark]]) => [name, web ? `var(--cq-${name})` : mode === 'dark' ? dark : light]));

if (web) {
  const vars = (i) => Object.entries(PALETTE).map(([name, pair]) => `--cq-${name}:${pair[i]}`).join(';');
  const style = document.createElement('style');
  style.textContent = `:root{${vars(0)};color-scheme:light}:root[data-theme="dark"]{${vars(1)};color-scheme:dark}body{background:var(--cq-bg)}`;
  document.head.appendChild(style);
  document.documentElement.dataset.theme = mode;
}

export const canToggleTheme = true;

function setMode(next) {
  mode = next;
  if (web) document.documentElement.dataset.theme = mode;
  else Object.entries(PALETTE).forEach(([name, [light, dark]]) => { colors[name] = mode === 'dark' ? dark : light; });
  listeners.forEach((fn) => fn(mode));
}

export function toggleTheme() {
  setMode(mode === 'dark' ? 'light' : 'dark');
  if (web) { try { window.localStorage.setItem('careq:theme', mode); } catch { /* ignore */ } } else store.set('theme', mode);
}

// phones keep the choice between launches
if (!web) store.get('theme', null).then((saved) => { if ((saved === 'dark' || saved === 'light') && saved !== mode) setMode(saved); });

/** Like StyleSheet.create, but rebuilt per theme on phones (web colours are CSS variables and repaint by themselves). */
export function themedStyles(make) {
  const made = {};
  return new Proxy({}, { get: (_t, name) => { const key = web ? 'web' : mode; made[key] = made[key] ?? make(); return made[key][name]; } });
}

/** Current mode, for the few things a colour variable cannot change (icons, artwork, status bar). */
export function useTheme() {
  const [current, set] = useState(mode);
  useEffect(() => { listeners.add(set); set(mode); return () => { listeners.delete(set); }; }, []);
  return current;
}
