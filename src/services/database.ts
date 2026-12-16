import {
  collection,
  doc,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  getFirestore,
  onSnapshot,
  runTransaction,
  setDoc,
  writeBatch,
  terminate,
  clearIndexedDbPersistence,
  type Firestore,
} from 'firebase/firestore';
import type { FirebaseApp } from 'firebase/app';
import type { Entry } from '../model';
import { validateVersion, type Mutation } from './sync';

export function database(app: FirebaseApp, owner: string, persistent: boolean) {
  const db: Firestore = persistent
    ? initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      })
    : getFirestore(app);
  const records = collection(db, 'users', owner, 'entries');
  function listen(
    receive: (
      rows: Map<string, Entry>,
      cached: boolean,
      pending: boolean,
      changed: boolean
    ) => void,
    fail: () => void
  ) {
    const rows = new Map<string, Entry>();
    let first = true;
    return onSnapshot(
      records,
      { includeMetadataChanges: true },
      (snapshot) => {
        const changes = snapshot.docChanges();
        for (const change of changes) {
          const d = change.doc;
          if (change.type === 'removed') rows.delete(d.id);
          else rows.set(d.id, { ...d.data(), id: d.id } as Entry);
        }
        receive(
          rows,
          snapshot.metadata.fromCache,
          snapshot.metadata.hasPendingWrites,
          first || !!changes.length
        );
        first = false;
      },
      fail
    );
  }
  // Fresh UUIDs have no previous version to read. Restore and edits always check the server.
  function create({ record, extra }: Mutation) {
    if (!extra.length) return setDoc(doc(records, record.id), record, { merge: true });
    const batch = writeBatch(db);
    batch.set(doc(records, record.id), record);
    for (const next of extra) batch.set(doc(records, next.id), next);
    return batch.commit();
  }
  async function commit(changes: Mutation[]) {
    return runTransaction(db, async (tx) => {
      const targets = changes.map((x) => doc(records, x.record.id));
      const snapshots = await Promise.all(targets.map((target) => tx.get(target)));
      const previous = changes.map((change, i) => {
        const snapshot = snapshots[i];
        const current = snapshot.exists()
          ? ({ ...snapshot.data(), id: snapshot.id } as Entry)
          : null;
        validateVersion(change, current);
        return current;
      });
      changes.forEach(({ record, remove, extra }, i) => {
        if (remove) tx.delete(targets[i]);
        else tx.set(targets[i], record);
        for (const next of extra) tx.set(doc(records, next.id), next);
      });
      return previous;
    });
  }
  async function clear() {
    await terminate(db);
    await clearIndexedDbPersistence(db);
  }
  return { listen, commit, create, clear };
}
