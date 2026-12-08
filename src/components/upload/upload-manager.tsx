"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api } from "@/lib/api";
import { loadUploadTasks, saveUploadTasks, type StoredUploadTask } from "@/lib/upload-store";
import { uploadFile } from "@/lib/upload";
import { UploadPanel } from "./upload-panel";

export type UploadTaskStatus =
  | "waiting"
  | "hashing"
  | "uploading"
  | "paused"
  | "done"
  | "error"
  | "canceled";

export type UploadTask = {
  id: string;
  file: File;
  folderId: string | null;
  replaceFileId?: string | null;
  spaceId?: string | null;
  status: UploadTaskStatus;
  progress: number;
  uploadedBytes: number;
  speed: number;
  error?: string;
  instant?: boolean;
  sha256?: string;
  uploadId?: string;
};

type UploadTarget = {
  file: File;
  folderId: string | null;
  replaceFileId?: string | null;
  spaceId?: string | null;
};

type UploadApi = {
  tasks: UploadTask[];
  addFiles: (files: File[], folderId: string | null, spaceId?: string | null) => void;
  addFilesToTargets: (targets: UploadTarget[]) => void;
  addVersion: (file: File, fileId: string, spaceId?: string | null) => void;
  pause: (id: string) => void;
  resume: (id: string) => void;
  cancel: (id: string) => void;
  retry: (id: string) => void;
  clearFinished: () => void;
  activeCount: number;
  totalProgress: number;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
};

const UploadContext = createContext<UploadApi | null>(null);
const MAX_CONCURRENT_UPLOADS = 2;

export function UploadProvider({ children }: { children: React.ReactNode }) {
  const [tasks, setTasks] = useState<UploadTask[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [restored, setRestored] = useState(false);
  const tasksRef = useRef<UploadTask[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const activeStarts = useRef(new Set<string>());
  const restoredRef = useRef(false);

  const commit = useCallback((next: UploadTask[]) => {
    tasksRef.current = next;
    setTasks(next);
  }, []);

  const updateTask = useCallback(
    (id: string, patch: Partial<UploadTask>) => {
      commit(tasksRef.current.map((task) => (task.id === id ? { ...task, ...patch } : task)));
    },
    [commit],
  );

  const runTask = useCallback(
    async (id: string) => {
      const task = tasksRef.current.find((item) => item.id === id);
      if (!task || controllers.current.has(id)) return;

      const controller = new AbortController();
      controllers.current.set(id, controller);
      updateTask(id, { status: "hashing", progress: 0, error: undefined, speed: 0 });

      try {
        const result = await uploadFile({
          file: task.file,
          folderId: task.folderId,
          sha256: task.sha256,
          replaceFileId: task.replaceFileId,
          spaceId: task.spaceId,
          signal: controller.signal,
          onHashProgress: (ratio) =>
            updateTask(id, { progress: Math.min(10, Math.round(ratio * 10)) }),
          onHashComplete: (hash) => updateTask(id, { sha256: hash }),
          onInit: (init) => updateTask(id, { uploadId: init.uploadId }),
          onProgress: ({ uploadedBytes, speed }) => {
            const ratio = task.file.size === 0 ? 1 : uploadedBytes / task.file.size;
            updateTask(id, {
              status: "uploading",
              uploadedBytes,
              speed,
              progress: Math.round(ratio * 100),
            });
          },
        });

        updateTask(id, {
          status: "done",
          progress: 100,
          uploadedBytes: task.file.size,
          speed: 0,
          instant: result.instant,
          sha256: result.sha256,
          uploadId: undefined,
        });
        window.dispatchEvent(new Event("vaultcabin:uploaded"));
      } catch (error) {
        const aborted = error instanceof DOMException && error.name === "AbortError";
        const current = tasksRef.current.find((item) => item.id === id);
        if (aborted) {
          updateTask(id, {
            status: current?.status === "canceled" ? "canceled" : "paused",
            speed: 0,
          });
        } else {
          updateTask(id, {
            status: "error",
            error: error instanceof Error ? error.message : "上传失败",
            speed: 0,
          });
        }
      } finally {
        controllers.current.delete(id);
      }
    },
    [updateTask],
  );

  const runQueue = useCallback(() => {
    while (activeStarts.current.size < MAX_CONCURRENT_UPLOADS) {
      const next = tasksRef.current.find(
        (task) => task.status === "waiting" && !activeStarts.current.has(task.id),
      );
      if (!next) break;
      activeStarts.current.add(next.id);
      void runTask(next.id).finally(() => {
        activeStarts.current.delete(next.id);
      });
    }
  }, [runTask]);

  useEffect(() => {
    runQueue();
  }, [runQueue, tasks]);

  useEffect(() => {
    let cancelled = false;
    void loadUploadTasks()
      .then((stored) => {
        if (cancelled || restoredRef.current) return;
        restoredRef.current = true;
        const restorable = stored.filter((task) => task?.file instanceof File);
        if (restorable.length > 0) {
          const restoredTasks: UploadTask[] = restorable.map((task) => ({
            id: task.id,
            file: task.file,
            folderId: task.folderId,
            replaceFileId: task.replaceFileId,
            spaceId: task.spaceId,
            status: task.status === "error" ? "error" : "paused",
            progress: task.progress,
            uploadedBytes: task.uploadedBytes,
            speed: 0,
            error: task.error,
            instant: task.instant,
            sha256: task.sha256,
            uploadId: task.uploadId,
          }));
          commit([...tasksRef.current, ...restoredTasks]);
          setPanelOpen(true);
        }
        setRestored(true);
      })
      .catch((error) => {
        console.error("[upload] 恢复上传队列失败", error);
        if (!cancelled) setRestored(true);
      });
    return () => {
      cancelled = true;
    };
  }, [commit]);

  useEffect(() => {
    if (!restored) return;
    const timer = window.setTimeout(() => {
      const persistable: StoredUploadTask[] = tasks
        .filter((task) => !["done", "canceled"].includes(task.status))
        .map((task) => ({
          id: task.id,
          file: task.file,
          folderId: task.folderId,
          replaceFileId: task.replaceFileId ?? null,
          spaceId: task.spaceId ?? null,
          status: task.status,
          progress: task.progress,
          uploadedBytes: task.uploadedBytes,
          speed: task.speed,
          error: task.error,
          instant: task.instant,
          sha256: task.sha256,
          uploadId: task.uploadId,
        }));
      void saveUploadTasks(persistable);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [restored, tasks]);

  useEffect(() => {
    const hasActive = tasks.some((task) =>
      ["waiting", "hashing", "uploading"].includes(task.status),
    );
    if (!hasActive) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [tasks]);

  const addFilesToTargets = useCallback(
    (targets: UploadTarget[]) => {
      if (targets.length === 0) return;
      const now = Date.now();
      const newTasks: UploadTask[] = targets.map((target, index) => ({
        id: `${now}-${index}-${Math.random().toString(36).slice(2, 8)}`,
        file: target.file,
        folderId: target.folderId,
        replaceFileId: target.replaceFileId ?? null,
        spaceId: target.spaceId ?? null,
        status: "waiting",
        progress: 0,
        uploadedBytes: 0,
        speed: 0,
      }));
      commit([...tasksRef.current, ...newTasks]);
      setPanelOpen(true);
      void runQueue();
    },
    [commit, runQueue],
  );

  const addFiles = useCallback(
    (files: File[], folderId: string | null, spaceId: string | null = null) => {
      addFilesToTargets(files.map((file) => ({ file, folderId, spaceId })));
    },
    [addFilesToTargets],
  );

  const addVersion = useCallback(
    (file: File, fileId: string, spaceId: string | null = null) => {
      addFilesToTargets([{ file, folderId: null, replaceFileId: fileId, spaceId }]);
    },
    [addFilesToTargets],
  );

  const pause = useCallback(
    (id: string) => {
      updateTask(id, { status: "paused", speed: 0 });
      controllers.current.get(id)?.abort();
    },
    [updateTask],
  );

  const resume = useCallback(
    (id: string) => {
      updateTask(id, { status: "waiting", error: undefined });
      void runQueue();
    },
    [runQueue, updateTask],
  );

  const cancel = useCallback(
    (id: string) => {
      const task = tasksRef.current.find((item) => item.id === id);
      updateTask(id, { status: "canceled", speed: 0 });
      controllers.current.get(id)?.abort();
      if (task?.uploadId) {
        void api.delete(`/api/uploads/${task.uploadId}`).catch(() => undefined);
      }
    },
    [updateTask],
  );

  const retry = useCallback(
    (id: string) => {
      updateTask(id, {
        status: "waiting",
        progress: 0,
        uploadedBytes: 0,
        error: undefined,
        speed: 0,
      });
      void runQueue();
    },
    [runQueue, updateTask],
  );

  const clearFinished = useCallback(() => {
    commit(
      tasksRef.current.filter(
        (task) => !["done", "error", "canceled"].includes(task.status),
      ),
    );
  }, [commit]);

  const activeTasks = tasks.filter(
    (task) => !["done", "error", "canceled"].includes(task.status),
  );
  const totalBytes = activeTasks.reduce((sum, task) => sum + task.file.size, 0);
  const uploadedBytes = activeTasks.reduce((sum, task) => sum + task.uploadedBytes, 0);
  const totalProgress =
    totalBytes > 0 ? Math.round((uploadedBytes / totalBytes) * 100) : 0;

  const value = useMemo<UploadApi>(
    () => ({
      tasks,
      addFiles,
      addFilesToTargets,
      addVersion,
      pause,
      resume,
      cancel,
      retry,
      clearFinished,
      activeCount: activeTasks.length,
      totalProgress,
      panelOpen,
      setPanelOpen,
    }),
    [
      tasks,
      addFiles,
      addFilesToTargets,
      addVersion,
      pause,
      resume,
      cancel,
      retry,
      clearFinished,
      activeTasks.length,
      totalProgress,
      panelOpen,
    ],
  );

  return (
    <UploadContext.Provider value={value}>
      {children}
      <UploadPanel />
    </UploadContext.Provider>
  );
}

export function useUpload(): UploadApi {
  const context = useContext(UploadContext);
  if (!context) throw new Error("useUpload 必须在 UploadProvider 中使用");
  return context;
}