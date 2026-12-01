import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/text';
import { Alert } from '@/lib/alert';

import { Button, Chip, TextField } from '@/components/ui';
import { BadgePill } from '@/components/verification-badges';
import { useAuth } from '@/features/auth/context';
import { useMyIdentity } from '@/features/verification/queries';
import { PROFILE_BADGE_LABELS } from '@/features/verification/types';
import { useDeleteAccount } from '@/features/listings/extras';
import { LANGUAGES, LANGUAGE_LABELS, setLanguage, useLanguage, useT } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';
import { colors, fontFamily, radius, spacing, type } from '@/theme';

/**
 * Edit your profile, on its own screen.
 *
 * The name is the one thing other people see. The sign-in email or number
 * is shown so it is clear which account this is, and marked private because
 * it is.
 */
export default function EditProfileScreen() {
  const router = useRouter();
  const { session, profile, refreshProfile } = useAuth();
  const identity = useMyIdentity(session?.user.id ?? '');

  const [name, setName] = useState(profile?.full_name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const t = useT();
  const language = useLanguage();
  const deleteAccount = useDeleteAccount();
  const queryClient = useQueryClient();

  if (!session) return null;

  function confirmDelete() {
    Alert.alert(
      'Delete your account?',
      'Your profile, listings, photos, saved rentals, bookings and conversations are removed for good. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: () =>
            // The auth gate sends a signed-out user to sign-in by itself.
            deleteAccount.mutate(undefined, {
              onError: (e) => Alert.alert('Not deleted', e.message),
            }),
        },
      ],
    );
  }

  const signIn = session.user.email ?? session.user.phone ?? null;
  const initial = (name.trim().charAt(0) || '?').toUpperCase();
  const nameChanged = name.trim() !== (profile?.full_name ?? '');

  async function onSave() {
    if (name.trim().length < 2) {
      setError('Enter your name.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      if (nameChanged) {
        const { error: updateError } = await supabase
          .from('profiles')
          .update({ full_name: name.trim() })
          .eq('id', session!.user.id);
        if (updateError) throw updateError;
        await refreshProfile();
      }
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.avatarWrap}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
          {identity.data?.badge && (
            <BadgePill label={PROFILE_BADGE_LABELS.identity_checked.label} />
          )}
        </View>

        <TextField
          label="Full name"
          value={name}
          onChangeText={setName}
          error={error}
          autoCapitalize="words"
          hint="Landlords and tenants see this when you message them."
          returnKeyType="done"
          onSubmitEditing={() => void onSave()}
        />

        {!!signIn && (
          <View style={styles.readOnly}>
            <Text style={styles.label}>You sign in with</Text>
            <Text style={styles.value}>{signIn}</Text>
            <Text style={styles.caption}>Private. Nobody else on Hano Homes sees it.</Text>
          </View>
        )}

        <Button
          label="Save"
          onPress={() => void onSave()}
          loading={saving}
          disabled={!nameChanged}
        />

        <View style={styles.group}>
          <Text style={styles.label}>{t('Language')}</Text>
          <View style={styles.languages}>
            {LANGUAGES.map((l) => (
              <Chip
                key={l}
                label={LANGUAGE_LABELS[l]}
                selected={language === l}
                // Applies at once: a language you cannot read is not something
                // to confirm with a Save button in that language.
                onPress={() =>
                  void setLanguage(l)
                    .then(() => queryClient.invalidateQueries())
                    .catch((e: Error) => Alert.alert('Not changed', e.message))
                }
              />
            ))}
          </View>
          <Text style={styles.caption}>
            French covers the app. The text of notifications and a few details are
            still in English.
          </Text>
        </View>

        <View style={styles.danger}>
          <Text style={styles.label}>{t('Delete account')}</Text>
          <Text style={styles.caption}>
            Removes your profile, listings, photos, saved rentals, bookings and
            conversations permanently. It is refused while a booking is in progress.
          </Text>
          <Button
            label="Delete account"
            variant="danger"
            loading={deleteAccount.isPending}
            onPress={confirmDelete}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.white },
  content: { padding: spacing.lg, gap: spacing.lg },
  avatarWrap: { alignItems: 'center', gap: spacing.sm, marginVertical: spacing.md },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.softBlack,
  },
  avatarText: { fontFamily: fontFamily.bold, fontSize: 40, color: colors.white },
  group: { gap: spacing.sm },
  languages: { flexDirection: 'row', gap: spacing.sm },
  danger: {
    gap: spacing.sm,
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  readOnly: {
    gap: 2,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.lightGray,
  },
  label: type.label,
  value: type.body,
  caption: type.caption,
});
