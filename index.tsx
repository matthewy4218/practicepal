// app/(tabs)/index.tsx
import { Audio } from 'expo-av';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import React, { useEffect, useRef, useState } from 'react';
import { Button, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { auth, db, ensureAuth, storage } from '../../firebase';

// ✅ Notification handler with required fields
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function PracticeScreen() {
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [recordedURI, setRecordedURI] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [minutes, setMinutes] = useState('20');
  const [status, setStatus] = useState('Idle');

  const endAtRef = useRef<number | null>(null);
  const notifIdRef = useRef<string | null>(null);
  const startedAtRef = useRef<number | null>(null);

  // Android notification channel (needed for local notifications)
  useEffect(() => {
    (async () => {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Default',
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      }
    })();
  }, []);

  // Timer that updates “Recording… X:YY left”
  useEffect(() => {
    const interval = setInterval(() => {
      const endAt = endAtRef.current;
      if (!endAt) return;
      const ms = endAt - Date.now();

      if (ms <= 0 && isRecording) {
        setStatus('Time’s up! You can stop.');
      } else if (ms > 0 && isRecording) {
        const m = Math.floor(ms / 60000);
        const s = Math.floor((ms % 60000) / 1000);
        setStatus(`Recording… ${m}:${String(s).padStart(2, '0')} left`);
      }
    }, 500);

    return () => clearInterval(interval);
  }, [isRecording]);

  async function requestNotificationPermissions() {
    if (!Device.isDevice) return;
    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      await Notifications.requestPermissionsAsync();
    }
  }

  // ✅ Properly typed trigger (no TriggerType constant)
  async function scheduleCompletionNotification(ms: number) {
  const trigger: Notifications.TimeIntervalTriggerInput = {
    type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, // ✅ enum, not string
    seconds: Math.max(1, Math.round(ms / 1000)),
    repeats: false,
  };

  notifIdRef.current = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Practice complete!',
      body: 'Nice work — tap to review your take.',
    },
    trigger,
  });
}


  async function startRecording() {
    try {
      await ensureAuth();
      await requestNotificationPermissions();

      const goalMinutes = Math.max(1, parseInt(minutes || '1', 10));
      const durationMs = goalMinutes * 60_000;

      const permission = await Audio.requestPermissionsAsync();
      if (permission.status !== 'granted') {
        alert('Microphone permission required');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: true,
        shouldDuckAndroid: true,
      });

      const rec = new Audio.Recording();
      await rec.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      await rec.startAsync();

      startedAtRef.current = Date.now();

      setRecording(rec);
      setIsRecording(true);
      setRecordedURI(null);
      endAtRef.current = Date.now() + durationMs;
      setStatus('Recording started 🎙️');

      await scheduleCompletionNotification(durationMs);
    } catch (e) {
      console.error('Failed to start recording:', e);
      alert('Recording could not start.');
    }
  }

  async function stopRecording() {
    try {
      if (!recording) return;

      // Cancel the scheduled "time's up" notification if stopping early
      if (notifIdRef.current) {
        await Notifications.cancelScheduledNotificationAsync(notifIdRef.current);
        notifIdRef.current = null;
      }

      setStatus('Stopping recording…');
      await recording.stopAndUnloadAsync();
      const uri = recording.getURI();

      const durationMs = startedAtRef.current ? Date.now() - startedAtRef.current : 0;
      startedAtRef.current = null;

      setRecording(null);
      setIsRecording(false);
      endAtRef.current = null;
      setRecordedURI(uri);
      setStatus('Uploading to Firebase…');

      // Upload to Firebase Storage
      await ensureAuth();
      const uid = auth.currentUser?.uid;
      if (!uid || !uri) return;

      const takeId = `${Date.now()}`;
      const storagePath = `users/${uid}/takes/${takeId}.m4a`;
      const storageRef = ref(storage, storagePath);
      const response = await fetch(uri);
      const blob = await response.blob();

      const uploadTask = uploadBytesResumable(storageRef, blob, { contentType: 'audio/m4a' });
      await new Promise<void>((resolve, reject) => {
        uploadTask.on('state_changed', undefined, reject, resolve);
      });

      const downloadURL = await getDownloadURL(storageRef);
      await addDoc(collection(db, 'users', uid, 'takes'), {
        startedAt: new Date(Date.now() - durationMs),
        endedAt: serverTimestamp(),
        durationMs,
        storagePath,
        downloadURL,
      });
      
      setStatus('Uploaded ✅');
    } catch (e) {
      console.error('Error stopping recording:', e);
      alert('Upload failed');
      setStatus('Error ❌');
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.header}>🎵 Practice Pal</Text>

      <View style={styles.inputRow}>
        <Text>Minutes:</Text>
        <TextInput
          keyboardType="number-pad"
          value={minutes}
          onChangeText={setMinutes}
          style={styles.input}
        />
      </View>

      <Button
        title={isRecording ? 'Stop & Upload' : 'Start Recording'}
        onPress={isRecording ? stopRecording : startRecording}
        color={isRecording ? 'red' : 'green'}
      />

      <Text style={styles.status}>{status}</Text>
      {recordedURI && <Text style={styles.uri}>Saved locally: {recordedURI}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f5f5f5', padding: 16 },
  header: { fontSize: 24, marginBottom: 20, fontWeight: '600' },
  inputRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 10 },
  input: { borderWidth: 1, padding: 8, borderRadius: 8, minWidth: 80, backgroundColor: '#fff' },
  status: { marginTop: 14 },
  uri: { marginTop: 20, fontSize: 13, color: '#444', textAlign: 'center' },
});
