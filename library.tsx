// app/(tabs)/library.tsx
import { Audio } from 'expo-av';
import { collection, deleteDoc, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { auth, db, ensureAuth, storage } from '../../firebase';

type Take = {
  id: string;
  downloadURL: string;
  storagePath: string;
  startedAt?: any; // Firestore Timestamp
  endedAt?: any;   // Firestore Timestamp
  durationMs?: number;
};

export default function LibraryScreen() {
  const [takes, setTakes] = useState<Take[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  useEffect(() => {
    let unsub: () => void;
    (async () => {
      await ensureAuth();
      const uid = auth.currentUser!.uid;
      const q = query(collection(db, 'users', uid, 'takes'), orderBy('startedAt', 'desc'));
      unsub = onSnapshot(q, snap => {
        const rows = snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Take, 'id'>) })) as Take[];
        setTakes(rows);
        setLoading(false);
        setRefreshing(false);
      });
    })();
    return () => {
      unsub && unsub();
      stopPlayback();
    };
  }, []);

  async function play(item: Take) {
    try {
      if (playingId === item.id) {
        await stopPlayback();
        return;
      }
      await stopPlayback();
      const { sound } = await Audio.Sound.createAsync({ uri: item.downloadURL });
      soundRef.current = sound;
      await sound.playAsync();
      setPlayingId(item.id);
      sound.setOnPlaybackStatusUpdate((st: any) => {
        if (st.didJustFinish) {
          stopPlayback();
        }
      });
    } catch (e) {
      console.error('play failed', e);
    }
  }

  async function stopPlayback() {
    try {
      if (soundRef.current) {
        await soundRef.current.stopAsync();
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }
    } finally {
      setPlayingId(null);
    }
  }

  async function confirmDelete(item: Take) {
    Alert.alert('Delete take?', 'This will remove the audio from cloud storage.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => del(item) },
    ]);
  }

  async function del(item: Take) {
    try {
      await ensureAuth();
      const uid = auth.currentUser!.uid;
      // delete from Storage
      if (item.storagePath) {
        await deleteObject(ref(storage, item.storagePath));
      }
      // delete Firestore doc
      await deleteDoc(doc(db, 'users', uid, 'takes', item.id));
      if (playingId === item.id) await stopPlayback();
    } catch (e) {
      console.error('delete failed', e);
      Alert.alert('Delete failed', 'Could not delete this take.');
    }
  }

  const onRefresh = () => {
    setRefreshing(true);
    // realtime listener will update; just flip the spinner for UX
    setTimeout(() => setRefreshing(false), 600);
  };

  const renderItem = ({ item }: { item: Take }) => {
    const started = item.startedAt?.toDate?.() ?? null;
    const dur = typeof item.durationMs === 'number' ? Math.round(item.durationMs / 1000) : null;
    const mm = dur != null ? Math.floor(dur / 60) : null;
    const ss = dur != null ? String(dur % 60).padStart(2, '0') : null;

    return (
      <View style={styles.card}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>
            {started ? started.toLocaleString() : 'Unknown start'}
          </Text>
          <Text style={styles.sub}>
            {mm != null ? `Duration: ${mm}:${ss}` : 'Duration: —'}
          </Text>
          <Text style={styles.path} numberOfLines={1}>{item.storagePath}</Text>
        </View>
        <View style={styles.actions}>
          <TouchableOpacity style={styles.btn} onPress={() => play(item)}>
            <Text style={styles.btnText}>{playingId === item.id ? 'Stop' : 'Play'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.btn, styles.delete]} onPress={() => confirmDelete(item)}>
            <Text style={[styles.btnText, { color: '#b00' }]}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {loading ? <Text>Loading…</Text> : (
        <FlatList
          data={takes}
          keyExtractor={(i) => i.id}
          renderItem={renderItem}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          contentContainerStyle={{ padding: 12, paddingBottom: 24 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={<Text style={{ textAlign: 'center', marginTop: 40 }}>No takes yet.</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  card: {
    backgroundColor: '#fff', borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: '#eee', flexDirection: 'row', gap: 12
  },
  title: { fontWeight: '600' },
  sub: { color: '#555', marginTop: 2 },
  path: { color: '#777', marginTop: 4, fontSize: 12 },
  actions: { justifyContent: 'center', gap: 8 },
  btn: { paddingVertical: 6, paddingHorizontal: 12, borderWidth: 1, borderRadius: 8, borderColor: '#ccc' },
  btnText: { fontWeight: '600' },
  delete: { borderColor: '#f2c4c4', backgroundColor: '#fff6f6' },
});
