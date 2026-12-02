// 写真の保存（要件 P-5。20章）。IndexedDB に触るのはこのファイルだけ。
// 決まりごと：DB 名はアプリ名の yaruzo-list（同じオリジンのほかのアプリの DB には触らない）。localStorage には写真のIDだけを置く。
export const PHOTO_DB = 'yaruzo-list';
const STORE = 'photos';

/** 写真を付けるときに渡すもの */
export interface PhotoInput {
  id: string;
  /** 本体（JPEG・長辺1280px以下） */
  full: Blob;
  /** サムネイル（JPEG・長辺240px以下） */
  thumb: Blob;
  createdAt: string;
}

/**
 * IndexedDB に入れる形。本体・サムネイルは ArrayBuffer で持つ
 * （Safari のプライベートブラウズなどでは Blob を保存できないため。2026-12-01 承認の案1）
 */
interface PhotoRecord {
  id: string;
  full: ArrayBuffer;
  thumb: ArrayBuffer;
  /** full・thumb の形式（いまは常に image/jpeg） */
  type: string;
  /** full と thumb の合計バイト数 */
  bytes: number;
  createdAt: string;
}

export interface PhotoStore {
  put(photo: PhotoInput): Promise<void>;
  getFull(id: string): Promise<Blob | undefined>;
  getThumb(id: string): Promise<Blob | undefined>;
  ids(): Promise<string[]>;
  remove(ids: string[]): Promise<void>;
  usage(): Promise<{ count: number; bytes: number }>;
  /** 全部の写真（バックアップの書き出し用。24章） */
  all(): Promise<PhotoInput[]>;
  /**
   * 写真を丸ごと置き換える（バックアップから戻す。1つの取引で全部消してから入れる）。
   * keepExisting なら消さずに足す（読めなかったデータの控えが使う写真を守るため。レビューの指摘）
   */
  replaceAll(photos: PhotoInput[], opts?: { keepExisting?: boolean }): Promise<void>;
  /** このアプリの写真の DB を消す（「データをすべて削除」用。ほかのアプリの DB には触らない） */
  deleteAll(): Promise<void>;
}

/** DB の削除を待つ。ほかのタブが接続を閉じずに止まっているとき（blocked）は失敗として返す（全削除のお知らせが出ないままにしないため） */
const deleted = (req: IDBOpenDBRequest): Promise<void> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('ほかのタブが写真の DB を使っているため、まだ消せていません'));
  });

export function createPhotoStore(idb: IDBFactory | undefined = globalThis.indexedDB): PhotoStore {
  let opening: Promise<IDBDatabase> | null = null;

  const open = (): Promise<IDBDatabase> => {
    if (!idb) return Promise.reject(new Error('この端末では写真を保存できません'));
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = idb.open(PHOTO_DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        // ほかのタブで DB を消すとき（全削除）に止めないよう、閉じて次に使うときに開き直す
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        opening = null;
        reject(req.error);
      };
    });
    return opening;
  };

  /** 1つの取引で読み書きし、取引が終わってから結果を返す（書き込みが確定してから次へ進むため） */
  const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> => {
    const db = await open();
    return new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let result: T | undefined;
      const req = fn(tx.objectStore(STORE));
      if (req) req.onsuccess = () => (result = req.result);
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  };

  const get = async (id: string): Promise<PhotoRecord | undefined> => run<PhotoRecord>('readonly', (s) => s.get(id) as IDBRequest<PhotoRecord>);

  /** 保存した形から Blob に戻す（変な形なら undefined） */
  const toBlob = (rec: PhotoRecord | undefined, part: 'full' | 'thumb'): Blob | undefined => {
    const data = rec?.[part];
    return data instanceof ArrayBuffer ? new Blob([data], { type: typeof rec?.type === 'string' ? rec.type : 'image/jpeg' }) : undefined;
  };

  return {
    async put(photo) {
      // 取引の外で読み終えてから書く（取引の中で待つと、取引が先に閉じてしまうため）
      const [full, thumb] = await Promise.all([photo.full.arrayBuffer(), photo.thumb.arrayBuffer()]);
      const record: PhotoRecord = { id: photo.id, full, thumb, type: photo.full.type || 'image/jpeg', bytes: full.byteLength + thumb.byteLength, createdAt: photo.createdAt };
      await run('readwrite', (s) => s.put(record));
    },
    getFull: async (id) => toBlob(await get(id), 'full'),
    getThumb: async (id) => toBlob(await get(id), 'thumb'),
    async ids() {
      const keys = await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
      return (keys ?? []).filter((k): k is string => typeof k === 'string');
    },
    async remove(ids) {
      if (ids.length === 0) return;
      await run('readwrite', (s) => {
        for (const id of ids) s.delete(id);
      });
    },
    async all() {
      const recs = (await run<PhotoRecord[]>('readonly', (s) => s.getAll() as IDBRequest<PhotoRecord[]>)) ?? [];
      return recs.flatMap((r) => {
        const full = toBlob(r, 'full');
        const thumb = toBlob(r, 'thumb');
        return full && thumb ? [{ id: r.id, full, thumb, createdAt: r.createdAt }] : [];
      });
    },
    async replaceAll(photos, opts = {}) {
      // 取引の外で読み終えてから書く（取引の中で待つと、取引が先に閉じてしまうため）
      const records: PhotoRecord[] = await Promise.all(
        photos.map(async (p) => {
          const [full, thumb] = await Promise.all([p.full.arrayBuffer(), p.thumb.arrayBuffer()]);
          return { id: p.id, full, thumb, type: p.full.type || 'image/jpeg', bytes: full.byteLength + thumb.byteLength, createdAt: p.createdAt };
        }),
      );
      await run('readwrite', (s) => {
        if (!opts.keepExisting) s.clear();
        for (const r of records) s.put(r);
      });
    },
    async usage() {
      const all = (await run<PhotoRecord[]>('readonly', (s) => s.getAll() as IDBRequest<PhotoRecord[]>)) ?? [];
      return { count: all.length, bytes: all.reduce((n, r) => n + (typeof r.bytes === 'number' ? r.bytes : 0), 0) };
    },
    async deleteAll() {
      if (!idb) return;
      if (opening) {
        const db = await opening.catch(() => null);
        db?.close();
        opening = null;
      }
      await deleted(idb.deleteDatabase(PHOTO_DB));
    },
  };
}
