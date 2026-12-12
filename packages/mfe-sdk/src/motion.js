// Small, GPU-friendly motion helpers. Everything respects the user's "reduce motion" setting.
import { colors } from './theme.js';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, AccessibilityInfo, View } from 'react-native';

const native = Platform.OS !== 'web';
let reduce = false;
if (Platform.OS === 'web') {
  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduce = mq.matches;
    mq.addEventListener?.('change', (e) => { reduce = e.matches; });
  }
} else {
  AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { reduce = v; }).catch(() => {});
  AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => { reduce = v; });
}
export const motionOk = () => !reduce;

/** Fades and slides content up slightly when it first appears. `delay` staggers siblings. */
export function FadeIn({ children, delay = 0, y = 10, duration = 280, style }) {
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(1); return undefined; }
    const a = Animated.timing(v, { toValue: 1, duration, delay, easing: Easing.out(Easing.cubic), useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [v, delay, duration]);
  return (
    <Animated.View style={[{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [y, 0] }) }] }, style]}>
      {children}
    </Animated.View>
  );
}

/** Re-plays a short fade/slide whenever `id` changes (used for switching sections). */
export function PageTransition({ id, children }) {
  return <FadeIn key={id} y={8} duration={220} style={{ flex: 1 }}>{children}</FadeIn>;
}

/** Slides a banner/toast in from the top and out again. */
export function SlideIn({ children, style }) {
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return undefined;
    const a = Animated.spring(v, { toValue: 1, friction: 9, tension: 80, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [v]);
  return <Animated.View style={[{ opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-14, 0] }) }] }, style]}>{children}</Animated.View>;
}

/** Placeholder block that gently pulses while data loads (feels faster than a spinner). */
export function Skeleton({ w = '100%', h = 16, r = 8, style }) {
  const v = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    if (reduce) return undefined;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
      Animated.timing(v, { toValue: 0.55, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={[{ width: w, height: h, borderRadius: r, backgroundColor: colors.skeleton, opacity: v }, style]} />;
}

/** Web-only CSS transitions for hover/press polish (ignored on native). */
export const smooth = Platform.select({
  web: { transitionProperty: 'background-color, border-color, transform, box-shadow, opacity', transitionDuration: '160ms', transitionTimingFunction: 'ease-out' },
  default: {},
});

export const Spacer = ({ h = 8 }) => <View style={{ height: h }} />;
