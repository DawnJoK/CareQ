// Gentle motion for the sign-in screen: medical icons drifting upward and a beating heart.
// Decorative only (it never takes clicks). Plays continuously, including on devices set to reduce motion.
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@careq/mfe-sdk';

const native = Platform.OS !== 'web';

// [icon, left edge as a fraction of the width, size, seconds to cross the screen, starting height 0..1, colour]
// Kept mostly towards the sides so they are not hidden behind the sign-in card.
const ITEMS = [
  ['add', 0.04, 34, 17, 0.10, colors.primary], ['heart', 0.12, 22, 13, 0.55, colors.teal], ['pulse', 0.20, 40, 19, 0.80, colors.primary],
  ['medkit', 0.28, 24, 15, 0.30, colors.teal], ['fitness', 0.66, 26, 16, 0.70, colors.primary], ['add', 0.74, 22, 12, 0.20, colors.teal],
  ['heart', 0.83, 36, 18, 0.45, colors.primary], ['medical', 0.91, 28, 14, 0.90, colors.teal], ['pulse', 0.95, 24, 20, 0.05, colors.teal],
  ['add', 0.45, 18, 21, 0.65, colors.primary],
];

function Floater({ icon, x, size, seconds, phase, color }) {
  const { width, height } = useWindowDimensions();
  const v = useRef(new Animated.Value(phase)).current;
  useEffect(() => {
    let loop;
    const step = (from, duration) => Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: native, isInteraction: false });
    const first = step(phase, seconds * 1000 * (1 - phase)); // finish the current climb, then repeat from the bottom
    first.start(({ finished }) => {
      if (!finished) return;
      v.setValue(0);
      loop = Animated.loop(step(0, seconds * 1000));
      loop.start();
    });
    return () => { first.stop(); loop?.stop(); };
  }, [v, phase, seconds]);

  const bubble = size * 1.8;
  return (
    <Animated.View
      style={[s.bubble, { left: x * (width - bubble), width: bubble, height: bubble, borderRadius: bubble / 2,
        opacity: v.interpolate({ inputRange: [0, 0.12, 0.85, 1], outputRange: [0, 0.75, 0.75, 0] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [height, -bubble] }) },
          { translateX: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 18, 0, -18, 0] }) },
          { rotate: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-10deg', '10deg', '-10deg'] }) },
        ] }]}>
      <Ionicons name={icon} size={size} color={color} />
    </Animated.View>
  );
}

export function FloatingIcons() {
  return (
    <View style={s.layer} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {ITEMS.map(([icon, x, size, seconds, phase, color], i) => <Floater key={i} icon={icon} x={x} size={size} seconds={seconds} phase={phase} color={color} />)}
    </View>
  );
}

/** Two quick beats and a rest, like a heart. */
export function Heartbeat({ children }) {
  const v = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const to = (toValue, duration) => Animated.timing(v, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: native, isInteraction: false });
    const loop = Animated.loop(Animated.sequence([to(1.16, 140), to(1, 160), to(1.11, 130), to(1, 170), Animated.delay(900)]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={{ transform: [{ scale: v }] }}>{children}</Animated.View>;
}

const s = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  bubble: { position: 'absolute', top: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glass },
});
