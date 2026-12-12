// Light and dark palettes. Screens only use `colors.<name>`.
//  - Web: every colour is a CSS variable, so switching theme repaints instantly without rebuilding any screen.
//  - Phones: the palette follows the system setting when the app starts.
import { useEffect, useState } from 'react';
import { Appearance, Platform } from 'react-native';

//             name: [light, dark]
const PALETTE = {
  bg: ['#F5F7FA', '#0E1621'], card: ['#FFFFFF', '#172231'], ink: ['#0F1F33', '#E8EFF7'], muted: ['#5B6B7F', '#9FB0C5'],
  primary: ['#0A6EBD', '#2F8FE0'], primaryDark: ['#084F87', '#1B6FB3'], primaryInk: ['#FFFFFF', '#FFFFFF'],
  ok: ['#12805C', '#38C391'], okSoft: ['#E4F5EE', '#12332A'], warn: ['#B45309', '#EBA44E'], warnSoft: ['#FEF3E2', '#382913'],
  bad: ['#C0362C', '#E5645A'], badSoft: ['#FDECEA', '#3A1E1F'], line: ['#E3E9F0', '#2A3A4F'], soft: ['#EAF3FB', '#18324C'],
  teal: ['#0E9F8E', '#14AE9B'],
  surface: ['#FFFFFF', '#172231'], field: ['#FFFFFF', '#101A27'], hover: ['#F3F6FA', '#1E2C3F'], chip: ['#EEF1F5', '#223044'],
  segOn: ['#FFFFFF', '#31445F'], subtle: ['#FAFBFD', '#141F2E'], label: ['#8A98A9', '#7F91A8'], placeholder: ['#9AA9BA', '#66788F'],
  skeleton: ['#E1E8F0', '#26354A'], toast: ['#0F1F33', '#2C405D'],
  badLine: ['#F3C6C1', '#6B2F2B'], warnLine: ['#F4D7A8', '#69491F'], okLine: ['#B7E3D0', '#1F5A47'], infoLine: ['#C5DDF0', '#24496D'],
  loginBg: ['#E0F0FA', '#0C1522'], loginCard: ['#F0F9FB', '#152334'], loginLine: ['#B9E0E6', '#27495B'],
  glass: ['rgba(255,255,255,0.75)', 'rgba(30,44,63,0.85)'],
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

/** Switching at run time is a web feature; phones follow their system setting. */
export const canToggleTheme = web;

export function toggleTheme() {
  if (!web) return;
  mode = mode === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = mode;
  try { window.localStorage.setItem('careq:theme', mode); } catch { /* ignore */ }
  listeners.forEach((fn) => fn(mode));
}

/** Current mode, for the few things a colour variable cannot change (icons, artwork, status bar). */
export function useTheme() {
  const [current, set] = useState(mode);
  useEffect(() => { listeners.add(set); set(mode); return () => { listeners.delete(set); }; }, []);
  return current;
}
