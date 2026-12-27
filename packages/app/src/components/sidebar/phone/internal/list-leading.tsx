import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  PASEO_LOCKUP_HEIGHT,
  PASEO_LOCKUP_STROKE_WIDTH,
  PaseoLockup,
} from "@/components/icons/paseo-logo";

/** Matches the website's `SiteHeader` and `DocsSidebar` lockup height (`h-[22px]`). */
const LOCKUP_HEIGHT = 22;
/**
 * Visible left ink inset of the canonical 580×144 Paseo lockup (`minX 13.29` minus half-stroke
 * `12.49 / 2`), scaled to `LOCKUP_HEIGHT`, so the butterfly's visible ink aligns to the 16pt
 * project-tile rail below.
 */
const LOCKUP_INK_LEFT_OFFSET =
  ((13.29 - PASEO_LOCKUP_STROKE_WIDTH / 2) * LOCKUP_HEIGHT) / PASEO_LOCKUP_HEIGHT;

export function PhoneListLeading() {
  return (
    <View style={styles.logoSlot} aria-hidden testID="sidebar-phone-logo">
      <PaseoLockup height={LOCKUP_HEIGHT} />
    </View>
  );
}

const styles = StyleSheet.create({
  logoSlot: {
    // Optical: pulls the 22pt lockup left so the butterfly's visible ink sits on the 16pt rail.
    marginLeft: -LOCKUP_INK_LEFT_OFFSET,
    flexShrink: 1,
    minWidth: 0,
    overflow: "hidden",
  },
});
