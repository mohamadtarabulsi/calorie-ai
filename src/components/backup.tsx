import { useState } from 'react';
import { View } from 'react-native';

import { backupName, readBackup, writeBackup } from '@/core/backup';
import { dayKey } from '@/core/dates';
import { pickJson, saveJson } from '@/lib/files';
import { plural } from '@/lib/format';
import { useStore } from '@/lib/store';
import { space, useColors } from '@/lib/theme';

import { Button, T } from './ui';

/** Saves the whole log to one file, and adds one back. */
export function Backup() {
  const { state, dispatch } = useStore();
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const c = useColors();

  const save = async () => {
    setMessage(null);
    try {
      await saveJson(backupName(dayKey()), writeBackup(state));
    } catch {
      setMessage({ text: "Couldn't save the file.", bad: true });
    }
  };

  const restore = async () => {
    setMessage(null);
    try {
      const text = await pickJson();
      if (text === null) return;
      const backup = readBackup(text);
      const have = new Set(state.meals.map((m) => m.id));
      const added = backup.meals.filter((m) => !have.has(m.id)).length;
      dispatch({ type: 'restore', backup });
      setMessage({ text: added ? `Added ${plural(added, 'meal')} from the backup.` : 'Everything in that backup is already here.' });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "Couldn't read that file.", bad: true });
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      <T v="small" muted>
        Your log lives only on this device. A backup is one file with your profile, meals, exercise and weigh-ins. Restoring adds what's missing
        and removes nothing.
      </T>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button title="Save a backup" kind="secondary" onPress={save} style={{ flex: 1 }} />
        <Button title="Restore" kind="secondary" onPress={restore} style={{ flex: 1 }} />
      </View>
      {message ? (
        <T v="small" style={{ color: message.bad ? c.over : c.primaryText }} accessibilityLiveRegion="polite">
          {message.text}
        </T>
      ) : null}
    </View>
  );
}
