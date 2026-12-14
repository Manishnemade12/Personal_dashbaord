import React, { useState } from 'react';
import { Alert, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StudyDao } from '../../db/dao/StudyDao';
import { syncEngine } from '../../services/syncEngine';

export default function ManageChaptersScreen({ subjects, chunks, onRefresh }) {
  const [selected, setSelected] = useState({});
  const [deleting, setDeleting] = useState(false);
  const count = Object.values(selected).filter(Boolean).length;
  const toggle = (id) => setSelected((old) => ({ ...old, [id]: !old[id] }));
  const remove = async () => {
    setDeleting(true);
    try {
      // Selected descendants are already covered by their selected ancestor.
      const selectedIds = new Set(Object.keys(selected).filter((id) => selected[id]));
      const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]));
      const roots = [...selectedIds].filter((id) => {
        const seen = new Set([id]);
        let parent = byId.get(id)?.parentChunkId;
        while (parent && !seen.has(parent)) {
          if (selectedIds.has(parent)) return false;
          seen.add(parent);
          parent = byId.get(parent)?.parentChunkId;
        }
        return true;
      });
      for (const id of roots) await StudyDao.deleteChunk(id);
      setSelected({});
      await onRefresh();
      syncEngine.scheduleSync();
    } catch (err) {
      if (Platform.OS === 'web') window.alert(err.message || 'Could not delete chapters.');
      else Alert.alert('Could not delete chapters', err.message);
      await onRefresh();
    } finally { setDeleting(false); }
  };
  const confirm = () => {
    const message = `Delete ${count} selected chapter(s) and all their sub-chunks? This will sync across devices.`;
    if (Platform.OS === 'web') { if (window.confirm(message)) remove(); }
    else Alert.alert('Delete chapters?', message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: remove }]);
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 80, gap: 14 }}>
      <Text style={{ color: '#f1f5f9', fontSize: 22, fontWeight: '800' }}>Manage chapters</Text>
      <Text style={{ color: '#94a3b8', lineHeight: 20 }}>Select chapters to delete. Selecting a chapter also deletes its sub-chunks.</Text>
      <TouchableOpacity disabled={!count || deleting} onPress={confirm} style={{ backgroundColor: count ? '#b91c1c' : '#334155', borderRadius: 10, padding: 12, alignItems: 'center' }}>
        <Text style={{ color: '#fff', fontWeight: '700' }}>{deleting ? 'Deleting…' : `Delete selected (${count})`}</Text>
      </TouchableOpacity>
      {subjects.map((subject) => {
        const items = chunks.filter((chunk) => chunk.subjectId === subject.id);
        return <View key={subject.id} style={{ backgroundColor: '#111c2d', borderRadius: 12, padding: 12, gap: 4 }}>
          <Text style={{ color: '#a5b4fc', fontWeight: '800', marginBottom: 5 }}>{subject.name}</Text>
          {items.length === 0 ? <Text style={{ color: '#94a3b8' }}>No chapters</Text> : items.map((item) => (
            <TouchableOpacity key={item.id} onPress={() => toggle(item.id)} disabled={deleting} accessibilityRole="checkbox" accessibilityState={{ checked: !!selected[item.id] }}
              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingLeft: item.parentChunkId ? 20 : 0, gap: 10 }}>
              <Ionicons name={selected[item.id] ? 'checkbox' : 'square-outline'} size={20} color={selected[item.id] ? '#818cf8' : '#94a3b8'} />
              <Text style={{ color: '#e2e8f0', flex: 1 }}>{item.title}</Text>
            </TouchableOpacity>
          ))}
        </View>;
      })}
    </ScrollView>
  );
}
