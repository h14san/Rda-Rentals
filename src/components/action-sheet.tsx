import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { Text } from '@/components/text';

import { Sheet } from '@/components/sheet';
import { useT } from '@/lib/i18n';
import { colors, spacing, type } from '@/theme';

export type SheetAction = {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  /** Marks the current choice when the sheet is a picker (the feed's sort). */
  selected?: boolean;
};

/**
 * A bottom sheet of actions, or of choices.
 *
 * Exists because Alert.alert shows at most three buttons on Android, and a
 * conversation menu, a listing's manage menu and the sort picker all have more.
 */
export function ActionSheet({
  visible,
  onClose,
  actions,
  title,
}: {
  visible: boolean;
  onClose: () => void;
  actions: SheetAction[];
  title?: string;
}) {
  const t = useT();

  return (
    <Sheet visible={visible} onClose={onClose}>
      {(close) => (
        <ScrollView bounces={false}>
          {!!title && <Text style={styles.title}>{t(title)}</Text>}
          {actions.map((action) => (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              accessibilityState={{ selected: !!action.selected }}
              onPress={() => close(action.onPress)}
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
            >
              <Text
                style={[
                  styles.label,
                  action.selected && styles.selected,
                  action.destructive && styles.destructive,
                ]}
              >
                {t(action.label)}
              </Text>
              {action.selected && (
                <Ionicons name="checkmark" size={20} color={colors.softBlack} />
              )}
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={() => close()}
            style={({ pressed }) => [styles.row, styles.last, pressed && { opacity: 0.6 }]}
          >
            <Text style={[styles.label, styles.cancel]}>{t('Cancel')}</Text>
          </Pressable>
        </ScrollView>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  title: { ...type.h2, paddingVertical: spacing.sm },
  row: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  last: { borderBottomWidth: 0 },
  label: type.body,
  selected: type.bodyStrong,
  destructive: { color: colors.danger },
  cancel: { color: colors.muted },
});
