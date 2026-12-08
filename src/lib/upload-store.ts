"use client";

export type StoredUploadTask = {
  id: string;
  file: File;
  folderId: string | null;
  replaceFileId: string | null;
  spaceId: string | null;
  status: "waiting" | "hashing" | "uploading" | "paused" | "done" | "error" | "canceled";
  progress: number;
  uploadedBytes: number;
  speed: number;
  error?: string;
  instant?: boolean;
  sha256?: string;
  uploadId?: string;
};

const DB_NAME = "vaultcabin-upload";
const STORE_NAME = "tasks";
const TASK_KEY = "queue";

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

export async function loadUploadTasks(): Promise<StoredUploadTask[]> {
  const db = await openDatabase();
  if (!db) return [];
  try {
    return await new Promise((resolve) => {
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(TASK_KEY);
      request.onsuccess = () => {
        const value = request.result as StoredUploadTask[] | undefined;
        resolve(Array.isArray(value) ? value : []);
      };
      request.onerror = () => resolve([]);
    });
  } finally {
    db.close();
  }
}

export async function saveUploadTasks(tasks: StoredUploadTask[]): Promise<void> {
  const db = await openDatabase();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).put(tasks, TASK_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => resolve();
      transaction.onabort = () => resolve();
    });
  } catch (error) {
    console.error("[upload] 保存上传队列失败", error);
  } finally {
    db.close();
  }
}
