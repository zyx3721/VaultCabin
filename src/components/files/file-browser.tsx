"use client";

import {
  ArrowUpDown,
  ChevronRight,
  Copy,
  Download,
  FolderInput,
  FolderOpen,
  FolderPlus,
  FolderUp,
  Grid3X3,
  List,
  Search,
  SearchX,
  Star,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import useSWR from "swr";
import { FileIcon } from "./file-icon";
import { FileThumb } from "./file-thumb";
import { DocumentEditor } from "./document-editor";
import { ItemMenuButton, ItemMenuContent, type ItemMenuActions } from "./item-menu";
import { MoveDialog, type MoveTarget } from "./move-dialog";
import { OnlyOfficeEditor } from "./onlyoffice-editor";
import { PreviewModal } from "./preview-modal";
import { ShareDialog } from "./share-dialog";
import { VersionDialog } from "./version-dialog";
import { Badge, Button, EmptyState, IconButton, Input, Modal, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { SelectMenu } from "@/components/ui/select-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import { useUpload } from "@/components/upload/upload-manager";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatBytes, formatDate, isOfficeFile } from "@/lib/format";
import { isSpaceWriteRole, SPACE_ROLE_LABEL } from "@/lib/spaces";
import type {
  FileTypeFilter,
  FileView,
  FolderChild,
  FolderView,
  ItemView,
  ListResponse,
  SearchResponse,
  SortField,
  SortOrder,
  SpacesResponse,
} from "@/lib/types";

type ViewMode = "list" | "grid";

const VIEW_STORAGE_KEY = "vaultcabin:view";
const VIEW_CHANGED_EVENT = "vaultcabin:view-changed";
const DRAG_ITEM_TYPE = "application/x-vaultcabin-item";

type DroppedFile = { file: File; relativePath: string };

/** 递归读取拖拽进来的文件与文件夹，保留相对路径。 */
async function collectDroppedFiles(items: DataTransferItemList): Promise<DroppedFile[]> {
  const entries: FileSystemEntry[] = [];
  for (const item of Array.from(items)) {
    const entry = item.webkitGetAsEntry?.();
    if (entry) entries.push(entry);
  }
  if (entries.length === 0) return [];

  const result: DroppedFile[] = [];
  const walk = async (entry: FileSystemEntry, path: string): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => {
        (entry as FileSystemFileEntry).file(resolve, reject);
      });
      result.push({ file, relativePath: `${path}${entry.name}` });
      return;
    }
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const readBatch = () =>
        new Promise<FileSystemEntry[]>((resolve, reject) => {
          reader.readEntries(resolve, reject);
        });
      const dirPath = `${path}${entry.name}/`;
      let batch = await readBatch();
      while (batch.length > 0) {
        for (const child of batch) {
          await walk(child, dirPath);
        }
        batch = await readBatch();
      }
    }
  };

  for (const entry of entries) {
    await walk(entry, "");
  }
  return result;
}

/** 通过 File System Access API 递归读取目录；该方式不会触发浏览器原生上传确认。 */
async function collectDirectoryHandleFiles(
  dir: FileSystemDirectoryHandle,
  path = "",
): Promise<DroppedFile[]> {
  const files: DroppedFile[] = [];
  const entries = (dir as unknown as {
    values(): AsyncIterable<FileSystemHandle>;
  }).values();

  for await (const entry of entries) {
    if (entry.kind === "file") {
      const file = await (entry as FileSystemFileHandle).getFile();
      files.push({ file, relativePath: `${path}${entry.name}` });
    } else if (entry.kind === "directory") {
      files.push(
        ...(await collectDirectoryHandleFiles(
          entry as FileSystemDirectoryHandle,
          `${path}${entry.name}/`,
        )),
      );
    }
  }
  return files;
}

const TYPE_OPTIONS: { value: FileTypeFilter | ""; label: string }[] = [
  { value: "", label: "全部类型" },
  { value: "image", label: "图片" },
  { value: "video", label: "视频" },
  { value: "audio", label: "音频" },
  { value: "document", label: "文档" },
  { value: "archive", label: "压缩包" },
  { value: "other", label: "其他" },
];

const SORT_OPTIONS: { value: SortField; label: string }[] = [
  { value: "name", label: "名称" },
  { value: "size", label: "大小" },
  { value: "updatedAt", label: "修改时间" },
];

function subscribeViewMode(callback: () => void) {
  window.addEventListener(VIEW_CHANGED_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(VIEW_CHANGED_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function getViewModeSnapshot(): ViewMode {
  return window.localStorage.getItem(VIEW_STORAGE_KEY) === "grid" ? "grid" : "list";
}

function toTarget(item: ItemView): MoveTarget {
  return { id: item.id, kind: item.kind, name: item.name };
}

export function FileBrowser() {
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { addFiles, addFilesToTargets } = useUpload();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const directoryInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  const folderId = searchParams.get("folder");
  const spaceId = searchParams.get("space");
  const { data: spacesData, mutate: mutateSpaces } = useSWR<SpacesResponse>("/api/spaces", api.get);
  const spaces = spacesData?.spaces ?? [];
  const defaultSpaceId = spacesData?.defaultSpaceId ?? null;
  const currentSpace = spaceId ? spaces.find((space) => space.id === spaceId) : null;
  const isDefaultSpace = Boolean(spaceId && defaultSpaceId === spaceId);
  const canWrite = !spaceId || (currentSpace ? isSpaceWriteRole(currentSpace.role) : false);
  const spaceQuery = spaceId ? `&spaceId=${encodeURIComponent(spaceId)}` : "";
  const viewMode = useSyncExternalStore(
    subscribeViewMode,
    getViewModeSnapshot,
    () => "list" as ViewMode,
  );

  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [sort, setSort] = useState<SortField>("name");
  const [order, setOrder] = useState<SortOrder>("asc");
  const [typeFilter, setTypeFilter] = useState<FileTypeFilter | "">("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [extra, setExtra] = useState<{
    key: string;
    files: FileView[];
    hasMore: boolean;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [suppressDefault, setSuppressDefault] = useState(false);
  const [defaultSpaceSaving, setDefaultSpaceSaving] = useState(false);

  const [previewItem, setPreviewItem] = useState<FileView | null>(null);
  const [editItem, setEditItem] = useState<FileView | null>(null);
  const [officeEditItem, setOfficeEditItem] = useState<FileView | null>(null);
  const [shareItem, setShareItem] = useState<ItemView | null>(null);
  const [versionItem, setVersionItem] = useState<FileView | null>(null);
  const [renameItem, setRenameItem] = useState<ItemView | null>(null);
  const [deleteTargets, setDeleteTargets] = useState<MoveTarget[] | null>(null);
  const [moveTargets, setMoveTargets] = useState<MoveTarget[] | null>(null);
  const [copyTargets, setCopyTargets] = useState<MoveTarget[] | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    item: ItemView;
    x: number;
    y: number;
  } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [renameValue, setRenameValue] = useState("");
  const [folderName, setFolderName] = useState("");
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const isSearching = Boolean(debouncedQuery);
  // 进入根路径且未指定空间时才应用默认空间；用户手动选择个人空间时抑制一次。
  const pendingDefaultSpaceId =
    spacesData && !spaceId && !suppressDefault && defaultSpaceId
      ? spaces.some((space) => space.id === defaultSpaceId)
        ? defaultSpaceId
        : null
      : null;
  const spaceReady =
    Boolean(spacesData) &&
    pendingDefaultSpaceId === null &&
    (spaceId ? spaces.some((space) => space.id === spaceId) : true);
  const listKey =
    !spaceReady || isSearching
      ? null
      : `/api/files?folderId=${folderId ?? ""}&sort=${sort}&order=${order}${
          typeFilter ? `&type=${typeFilter}` : ""
        }${spaceQuery}`;
  const searchKey =
    spaceReady && isSearching
      ? `/api/files?q=${encodeURIComponent(debouncedQuery)}${
          typeFilter ? `&type=${typeFilter}` : ""
        }${spaceQuery}`
      : null;

  const {
    data: listData,
    isLoading: listLoading,
    error: listError,
    mutate: mutateList,
  } = useSWR<ListResponse>(listKey, api.get);
  const {
    data: searchData,
    isLoading: searchLoading,
    error: searchError,
    mutate: mutateSearch,
  } = useSWR<SearchResponse>(searchKey, api.get);

  const currentExtra = extra && extra.key === listKey ? extra : null;
  const folders = useMemo(
    () => (isSearching ? (searchData?.folders ?? []) : (listData?.folders ?? [])),
    [isSearching, searchData, listData],
  );
  const files = useMemo(
    () =>
      isSearching
        ? (searchData?.files ?? [])
        : [...(listData?.files ?? []), ...(currentExtra?.files ?? [])],
    [isSearching, searchData, listData, currentExtra],
  );
  const hasMore = isSearching
    ? false
    : currentExtra
      ? currentExtra.hasMore
      : (listData?.hasMore ?? false);
  const totalFiles = isSearching ? files.length : (listData?.totalFiles ?? files.length);
  const breadcrumb = isSearching ? [] : (listData?.breadcrumb ?? []);
  const isLoading = !spaceReady || (isSearching ? searchLoading : listLoading);
  const loadError = isSearching ? searchError : listError;
  const items = useMemo(() => [...folders, ...files], [folders, files]);
  const selectedItems = useMemo(
    () => items.filter((item) => selected.has(item.id)),
    [items, selected],
  );
  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));

  const refresh = () => {
    if (isSearching) void mutateSearch();
    else void mutateList();
  };

  useEffect(() => {
    if (!spacesData) return;
    if (spaceId) {
      if (!spacesData.spaces.some((space) => space.id === spaceId)) {
        // 空间已删除或当前用户已失去访问权限，回到默认空间/个人空间。
        router.replace("/");
      }
      return;
    }
    if (pendingDefaultSpaceId) {
      router.replace(`/?space=${encodeURIComponent(pendingDefaultSpaceId)}`);
    }
  }, [router, spaceId, spacesData, pendingDefaultSpaceId]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const handler = () => {
      if (isSearching) void mutateSearch();
      else void mutateList();
    };
    window.addEventListener("vaultcabin:uploaded", handler);
    return () => window.removeEventListener("vaultcabin:uploaded", handler);
  }, [isSearching, mutateList, mutateSearch]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    document.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [contextMenu]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "Escape") {
        setSelected(new Set());
        setContextMenu(null);
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setSelected(new Set(items.map((item) => item.id)));
        return;
      }

      if ((event.key === "Delete" || event.key === "Backspace") && selected.size > 0) {
        event.preventDefault();
        setDeleteTargets(selectedItems.map(toTarget));
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [items, selected, selectedItems]);

  const folderUrl = (nextFolderId: string | null, nextSpaceId = spaceId) => {
    const params = new URLSearchParams();
    if (nextSpaceId) params.set("space", nextSpaceId);
    if (nextFolderId) params.set("folder", nextFolderId);
    return params.toString() ? `/?${params.toString()}` : "/";
  };

  const openFolder = (id: string | null) => {
    router.push(folderUrl(id));
    setQuery("");
    setDebouncedQuery("");
    setSelected(new Set());
    setExtra(null);
    setContextMenu(null);
  };

  const changeSpace = (next: string) => {
    const id = next || null;
    if (id === spaceId) return;
    setSuppressDefault(!id);
    router.replace(folderUrl(null, id));
    setQuery("");
    setDebouncedQuery("");
    setSelected(new Set());
    setExtra(null);
    setContextMenu(null);
  };

  const toggleDefaultSpace = async () => {
    if (!spaceId) return;
    const next = isDefaultSpace ? null : spaceId;
    setDefaultSpaceSaving(true);
    try {
      await api.patch("/api/spaces/default", { spaceId: next });
      await mutateSpaces();
      toast.success(next ? "已设为默认空间" : "已取消默认空间");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "设置默认空间失败");
    } finally {
      setDefaultSpaceSaving(false);
    }
  };

  const changeSort = (next: SortField) => {
    setSort(next);
    setSelected(new Set());
    setExtra(null);
  };

  const toggleOrder = () => {
    setOrder((previous) => (previous === "asc" ? "desc" : "asc"));
    setSelected(new Set());
    setExtra(null);
  };

  const changeType = (next: FileTypeFilter | "") => {
    setTypeFilter(next);
    setSelected(new Set());
    setExtra(null);
  };

  const changeView = (mode: ViewMode) => {
    window.localStorage.setItem(VIEW_STORAGE_KEY, mode);
    window.dispatchEvent(new Event(VIEW_CHANGED_EVENT));
  };

  const handleOpen = (item: ItemView) => {
    if (item.kind === "folder") openFolder(item.id);
    else setPreviewItem(item);
  };

  const triggerDownload = (item: ItemView) => {
    const link = document.createElement("a");
    link.href =
      item.kind === "folder"
        ? `/api/folders/${item.id}/download`
        : `/api/files/${item.id}/download`;
    if (item.kind === "file") link.download = item.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const toggleSelect = (id: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(items.map((item) => item.id)));
  };

  const loadMore = async () => {
    if (!listData || loadingMore) return;
    setLoadingMore(true);
    try {
      const offset = (listData.files?.length ?? 0) + (currentExtra?.files.length ?? 0);
      const next = await api.get<ListResponse>(
        `/api/files?folderId=${folderId ?? ""}&sort=${sort}&order=${order}&offset=${offset}&limit=100${
          typeFilter ? `&type=${typeFilter}` : ""
        }${spaceQuery}`,
      );
      setExtra({
        key: listKey as string,
        files: [...(currentExtra?.files ?? []), ...next.files],
        hasMore: next.hasMore,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "加载更多失败");
    } finally {
      setLoadingMore(false);
    }
  };

  const toggleStar = async (item: ItemView) => {
    try {
      await api.post("/api/favorites", {
        ...(item.kind === "file" ? { fileId: item.id } : { folderId: item.id }),
        favorite: !item.starred,
      });
      toast.success(item.starred ? "已取消收藏" : "已收藏");
      window.dispatchEvent(new Event("vaultcabin:favorites-changed"));
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败");
    }
  };

  const startRename = (item: ItemView) => {
    setRenameItem(item);
    setRenameValue(item.name);
    setModalError(null);
  };

  const submitRename = async () => {
    if (!renameItem) return;
    setBusy(true);
    setModalError(null);
    try {
      const suffix = spaceId ? `?spaceId=${encodeURIComponent(spaceId)}` : "";
      if (renameItem.kind === "file") {
        await api.patch(`/api/files/${renameItem.id}${suffix}`, { name: renameValue });
      } else {
        await api.patch(`/api/folders/${renameItem.id}${suffix}`, { name: renameValue });
      }
      toast.success("已重命名");
      setRenameItem(null);
      refresh();
    } catch (error) {
      setModalError(error instanceof Error ? error.message : "重命名失败");
    } finally {
      setBusy(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTargets) return;
    setBusy(true);
    try {
      const suffix = spaceId ? `?spaceId=${encodeURIComponent(spaceId)}` : "";
      if (deleteTargets.length === 1) {
        const target = deleteTargets[0];
        await api.delete(
          target.kind === "file"
            ? `/api/files/${target.id}${suffix}`
            : `/api/folders/${target.id}${suffix}`,
        );
      } else {
        await api.post("/api/files/batch", {
          action: "delete",
          fileIds: deleteTargets.filter((target) => target.kind === "file").map((target) => target.id),
          folderIds: deleteTargets
            .filter((target) => target.kind === "folder")
            .map((target) => target.id),
          spaceId,
        });
      }
      toast.success(
        deleteTargets.length === 1
          ? `「${deleteTargets[0].name}」已移入回收站`
          : `已删除 ${deleteTargets.length} 项`,
      );
      setDeleteTargets(null);
      setSelected(new Set());
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setBusy(false);
    }
  };

  const downloadSelected = () => {
    const fileIds = selectedItems.filter((item) => item.kind === "file").map((item) => item.id);
    const folderIds = selectedItems
      .filter((item) => item.kind === "folder")
      .map((item) => item.id);
    if (fileIds.length === 0 && folderIds.length === 0) return;

    const params = new URLSearchParams();
    if (fileIds.length > 0) params.set("fileIds", fileIds.join(","));
    if (folderIds.length > 0) params.set("folderIds", folderIds.join(","));
    if (spaceId) params.set("spaceId", spaceId);

    const link = document.createElement("a");
    link.href = `/api/files/download?${params.toString()}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const submitCreate = async () => {
    setBusy(true);
    setModalError(null);
    try {
      await api.post("/api/folders", { name: folderName, parentId: folderId, spaceId });
      toast.success("文件夹已创建");
      setCreateOpen(false);
      setFolderName("");
      refresh();
    } catch (error) {
      setModalError(error instanceof Error ? error.message : "创建失败");
    } finally {
      setBusy(false);
    }
  };

  const openCreate = () => {
    setFolderName("");
    setModalError(null);
    setCreateOpen(true);
  };

  const importDroppedFiles = async (dropped: DroppedFile[]) => {
    if (!canWrite || dropped.length === 0) return;

    setBusy(true);
    try {
      const dirPaths = new Set<string>();
      for (const item of dropped) {
        const parts = item.relativePath.split("/").slice(0, -1);
        let accumulated = "";
        for (const part of parts) {
          accumulated = accumulated ? `${accumulated}/${part}` : part;
          dirPaths.add(accumulated);
        }
      }

      const sorted = [...dirPaths].sort(
        (a, b) => a.split("/").length - b.split("/").length,
      );
      const folderMap = new Map<string, string>();
      const childCache = new Map<string, FolderChild[]>();

      for (const dirPath of sorted) {
        const parts = dirPath.split("/");
        const name = parts[parts.length - 1];
        const parentPath = parts.slice(0, -1).join("/");
        const parentId = parentPath ? (folderMap.get(parentPath) ?? null) : folderId;
        const cacheKey = parentId ?? "root";

        if (!childCache.has(cacheKey)) {
          const treeParams = new URLSearchParams();
          if (parentId) treeParams.set("parentId", parentId);
          if (spaceId) treeParams.set("spaceId", spaceId);
          const treeQueryString = treeParams.toString();
          const data = await api.get<{ folders: FolderChild[] }>(
            `/api/folders/tree${treeQueryString ? `?${treeQueryString}` : ""}`,
          );
          childCache.set(cacheKey, data.folders);
        }

        const existing = childCache.get(cacheKey)!.find((folder) => folder.name === name);
        if (existing) {
          folderMap.set(dirPath, existing.id);
        } else {
          const created = await api.post<FolderView>("/api/folders", { name, parentId, spaceId });
          folderMap.set(dirPath, created.id);
          childCache.get(cacheKey)!.push({
            id: created.id,
            name: created.name,
            parentId,
            hasChildren: false,
          });
        }
      }

      addFilesToTargets(
        dropped.map((item) => {
          const dirPath = item.relativePath.split("/").slice(0, -1).join("/");
          return {
            file: item.file,
            folderId: dirPath ? (folderMap.get(dirPath) ?? folderId) : folderId,
            spaceId,
          };
        }),
      );

      toast.success(`已加入 ${dropped.length} 个文件的上传任务`);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导入文件夹失败");
    } finally {
      setBusy(false);
    }
  };

  const handleDrop = async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (!canWrite) return;

    const dropped = await collectDroppedFiles(event.dataTransfer.items);
    if (dropped.length > 0) {
      await importDroppedFiles(dropped);
      return;
    }

    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) addFiles(files, folderId, spaceId);
  };

  const pickDirectory = async () => {
    if (!canWrite) return;

    const picker = (
      window as Window & {
        showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    if (!picker) {
      directoryInputRef.current?.click();
      return;
    }

    try {
      const handle = await picker();
      const dropped = await collectDirectoryHandleFiles(handle);
      if (dropped.length === 0) {
        toast.error("文件夹中没有可上传的文件");
        return;
      }
      await importDroppedFiles(dropped);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "读取文件夹失败");
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (canWrite && event.dataTransfer.types.includes("Files")) {
      event.preventDefault();
      setDragging(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    const related = event.relatedTarget as Node | null;
    if (related && dropRef.current?.contains(related)) return;
    setDragging(false);
  };

  const handleItemDragStart = (event: React.DragEvent, item: ItemView) => {
    event.dataTransfer.setData(DRAG_ITEM_TYPE, `${item.kind}:${item.id}`);
    event.dataTransfer.effectAllowed = "move";
  };

  const handleFolderDrop = async (event: React.DragEvent, folder: FolderView) => {
    event.preventDefault();
    event.stopPropagation();
    const raw = event.dataTransfer.getData(DRAG_ITEM_TYPE);
    if (!raw) return;

    const [kind, id] = raw.split(":");
    if (!id || id === folder.id) return;

    const suffix = spaceId ? `?spaceId=${encodeURIComponent(spaceId)}` : "";
    try {
      if (kind === "file") {
        await api.patch(`/api/files/${id}${suffix}`, { folderId: folder.id });
      } else {
        await api.patch(`/api/folders/${id}${suffix}`, { parentId: folder.id });
      }
      toast.success(`已移动到「${folder.name}」`);
      refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "移动失败");
    }
  };

  const openContextMenu = (event: React.MouseEvent, item: ItemView) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({
      item,
      x: Math.min(event.clientX, window.innerWidth - 190),
      y: Math.min(event.clientY, window.innerHeight - 300),
    });
  };

  const menuActions = (item: ItemView, close?: () => void): ItemMenuActions => {
    const wrap = (action: () => void) => () => {
      close?.();
      action();
    };
    return {
      onPreview: wrap(() => {
        if (item.kind === "file") setPreviewItem(item);
      }),
      onEdit: wrap(() => {
        if (item.kind !== "file") return;
        if (isOfficeFile(item.name, item.mimeType)) setOfficeEditItem(item);
        else setEditItem(item);
      }),
      onVersions: wrap(() => {
        if (item.kind === "file") setVersionItem(item);
      }),
      onDownload: wrap(() => triggerDownload(item)),
      onShare: wrap(() => setShareItem(item)),
      onRename: wrap(() => startRename(item)),
      onCopy: wrap(() => setCopyTargets([toTarget(item)])),
      onMove: wrap(() => setMoveTargets([toTarget(item)])),
      onDelete: wrap(() => setDeleteTargets([toTarget(item)])),
      onToggleStar: wrap(() => void toggleStar(item)),
    };
  };

  return (
    <div
      ref={dropRef}
      className="relative min-h-[calc(100dvh-3.5rem)]"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {dragging ? (
        <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-primary-soft/95">
          <div className="text-center">
            <UploadCloud className="mx-auto size-9 text-primary" />
            <p className="mt-2 text-sm font-medium text-primary">松开以上传到当前文件夹</p>
            <p className="mt-1 text-xs text-muted">支持多文件与文件夹拖拽</p>
          </div>
        </div>
      ) : null}

      <div className="space-y-4 p-4 lg:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <SelectMenu
            ariaLabel="切换空间"
            value={spaceId ?? ""}
            onChange={changeSpace}
            options={[
              { value: "", label: "个人空间" },
              ...spaces.map((space) => ({
                value: space.id,
                label: `${space.name}（${SPACE_ROLE_LABEL[space.role]}）`,
              })),
            ]}
            className="h-9 min-w-40"
          />
          {currentSpace ? (
            <>
              <Badge tone="primary">{SPACE_ROLE_LABEL[currentSpace.role]}</Badge>
              <IconButton
                label={isDefaultSpace ? "取消默认空间" : "设为默认空间"}
                aria-pressed={isDefaultSpace}
                disabled={defaultSpaceSaving}
                onClick={() => void toggleDefaultSpace()}
                className={isDefaultSpace ? "text-primary" : undefined}
              >
                <Star className={cn("size-4", isDefaultSpace && "fill-current")} />
              </IconButton>
            </>
          ) : null}
        </div>

        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 items-center gap-1 overflow-x-auto text-sm xl:max-w-[32rem]">
            <button
              type="button"
              onClick={() => openFolder(null)}
              className={cn(
                "shrink-0 rounded-md px-1.5 py-1 font-medium transition-colors",
                folderId === null && !isSearching
                  ? "text-foreground"
                  : "text-muted hover:text-foreground",
              )}
            >
              我的文件
            </button>
            {breadcrumb.map((crumb, index) => (
              <span key={crumb.id} className="flex shrink-0 items-center gap-1">
                <ChevronRight className="size-3.5 text-muted" />
                <button
                  type="button"
                  onClick={() => openFolder(crumb.id)}
                  className={cn(
                    "rounded-md px-1.5 py-1 font-medium transition-colors",
                    index === breadcrumb.length - 1
                      ? "text-foreground"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  {crumb.name}
                </button>
              </span>
            ))}
            {isSearching ? (
              <span className="flex shrink-0 items-center gap-1 text-muted">
                <ChevronRight className="size-3.5" />
                搜索结果
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">
            <div className="relative w-full sm:w-44">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setSelected(new Set());
                  setExtra(null);
                }}
                placeholder="搜索全部文件"
                aria-label="搜索文件"
                className="h-9 w-full rounded-lg border border-border bg-surface pl-8 pr-3 text-sm text-foreground placeholder:text-muted/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
              />
            </div>

            <SelectMenu
              ariaLabel="排序字段"
              value={sort}
              onChange={(value) => changeSort(value as SortField)}
              options={SORT_OPTIONS}
              className="h-9 w-32 shrink-0"
            />

            <Tooltip content={order === "asc" ? "升序，点击切换为降序" : "降序，点击切换为升序"}>
              <button
                type="button"
                onClick={toggleOrder}
                aria-label={order === "asc" ? "当前升序，点击切换降序" : "当前降序，点击切换升序"}
                className="flex h-9 size-9 items-center justify-center rounded-lg border border-border bg-surface text-muted transition-colors hover:text-foreground"
              >
                <ArrowUpDown className="size-4" />
              </button>
            </Tooltip>

            <SelectMenu
              ariaLabel="类型筛选"
              value={typeFilter}
              onChange={(value) => changeType(value as FileTypeFilter | "")}
              options={TYPE_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              }))}
              className="h-9 w-32 shrink-0"
            />

            <Button variant="secondary" size="sm" onClick={openCreate} disabled={!canWrite}>
              <FolderPlus className="size-4" />
              <span className="hidden sm:inline">新建文件夹</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => void pickDirectory()}
              disabled={!canWrite}
            >
              <FolderUp className="size-4" />
              <span className="hidden sm:inline">上传文件夹</span>
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={!canWrite}
            >
              <UploadCloud className="size-4" />
              上传
            </Button>

            <div className="flex rounded-lg border border-border p-0.5">
              <Tooltip content="列表视图">
                <button
                  type="button"
                  aria-label="列表视图"
                  aria-pressed={viewMode === "list"}
                  onClick={() => changeView("list")}
                  className={cn(
                    "rounded-md p-1.5 transition-colors",
                    viewMode === "list"
                      ? "bg-surface-muted text-foreground"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  <List className="size-4" />
                </button>
              </Tooltip>
              <Tooltip content="网格视图">
                <button
                  type="button"
                  aria-label="网格视图"
                  aria-pressed={viewMode === "grid"}
                  onClick={() => changeView("grid")}
                  className={cn(
                    "rounded-md p-1.5 transition-colors",
                    viewMode === "grid"
                      ? "bg-surface-muted text-foreground"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  <Grid3X3 className="size-4" />
                </button>
              </Tooltip>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>
            {isSearching
              ? files.length > 0 || folders.length > 0
                ? `找到 ${items.length} 个结果`
                : "没有匹配的文件"
              : `${folders.length} 个文件夹 · ${totalFiles} 个文件`}
          </span>
          <div className="flex items-center gap-3">
            {!isSearching ? (
              <span className="hidden items-center gap-1 sm:flex">
                <UploadCloud className="size-3.5" />
                支持拖拽文件或文件夹到此处上传
              </span>
            ) : null}
            {!isSearching && hasMore ? (
              <span>已加载 {files.length} 个文件</span>
            ) : null}
            {isSearching ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="text-primary hover:underline"
              >
                清除搜索
              </button>
            ) : null}
          </div>
        </div>

        {selected.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft px-3 py-2 text-sm">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="text-primary hover:underline"
            >
              {allSelected ? "取消全选" : "全选"}
            </button>
            <span className="text-primary">已选 {selected.size} 项</span>
            <Button variant="secondary" size="sm" onClick={downloadSelected}>
              <Download className="size-3.5" />
              下载
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setMoveTargets(selectedItems.map(toTarget))}
              disabled={!canWrite}
            >
              <FolderInput className="size-3.5" />
              移动
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCopyTargets(selectedItems.map(toTarget))}
              disabled={!canWrite}
            >
              <Copy className="size-3.5" />
              复制
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-danger-soft"
              onClick={() => setDeleteTargets(selectedItems.map(toTarget))}
              disabled={!canWrite}
            >
              <Trash2 className="size-3.5" />
              删除
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              <X className="size-3.5" />
              取消选择
            </Button>
            <span className="ml-auto hidden text-xs text-muted sm:block">
              Ctrl/Cmd+A 全选 · Delete 删除
            </span>
          </div>
        ) : null}

        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : loadError ? (
          <ErrorState
            title="文件列表加载失败"
            description={loadError instanceof Error ? loadError.message : "请检查网络后重试"}
            onRetry={() => void (isSearching ? mutateSearch() : mutateList())}
          />
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface">
            {isSearching ? (
              <EmptyState
                icon={<SearchX className="size-6" />}
                title="没有找到匹配的文件"
                description="尝试更换关键词或筛选条件"
                action={
                  <Button variant="secondary" size="sm" onClick={() => setQuery("")}>
                    清除搜索
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={<FolderOpen className="size-6" />}
                title="此文件夹为空"
                description="拖拽文件或文件夹到页面任意位置，或点击上传按钮"
                action={
                  <Button variant="primary" size="sm" onClick={() => fileInputRef.current?.click()}>
                    <UploadCloud className="size-4" />
                    上传文件
                  </Button>
                }
              />
            )}
          </div>
        ) : viewMode === "list" ? (
          <div className="overflow-hidden rounded-xl border border-border bg-surface">
            <table className="w-full table-fixed text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="w-10 px-2 py-2.5 text-center align-middle">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      aria-label="全选"
                      className="accent-[var(--primary)]"
                    />
                  </th>
                  <th className="px-3 py-2.5 text-left font-medium align-middle">名称</th>
                  {spaceId ? (
                    <th className="hidden w-28 px-4 py-2.5 text-center font-medium sm:table-cell align-middle">
                      创建者
                    </th>
                  ) : null}
                  {spaceId ? (
                    <th className="hidden w-28 px-4 py-2.5 text-center font-medium sm:table-cell align-middle">
                      最后修改者
                    </th>
                  ) : null}
                  <th className="hidden w-24 px-4 py-2.5 text-center font-medium sm:table-cell align-middle">
                    大小
                  </th>
                  <th className="hidden w-40 px-4 py-2.5 text-center font-medium md:table-cell align-middle">
                    修改时间
                  </th>
                  <th className="w-12 px-2 py-2.5 text-center align-middle">
                    <span className="sr-only">操作</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => (
                  <tr
                    key={`${item.kind}-${item.id}`}
                    draggable
                    onDragStart={(event) => handleItemDragStart(event, item)}
                    onDragOver={
                      item.kind === "folder" ? (event) => event.preventDefault() : undefined
                    }
                    onDrop={
                      item.kind === "folder"
                        ? (event) => void handleFolderDrop(event, item)
                        : undefined
                    }
                    onContextMenu={(event) => openContextMenu(event, item)}
                    className={cn(
                      "group hover:bg-surface-muted/50",
                      selected.has(item.id) ? "bg-primary-soft/60" : "",
                    )}
                  >
                    <td className="px-2 py-2.5 text-center align-middle">
                      <input
                        type="checkbox"
                        checked={selected.has(item.id)}
                        onChange={() => toggleSelect(item.id)}
                        aria-label={`选择 ${item.name}`}
                        className="accent-[var(--primary)]"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-left align-middle">
                      <div className="flex min-w-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpen(item)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          {item.kind === "file" ? (
                            <FileThumb file={item} className="size-8" />
                          ) : (
                            <FileIcon name={item.name} kind="folder" className="size-5 shrink-0" />
                          )}
                          <Tooltip
                            content={isSearching ? (item.path ?? item.name) : item.name}
                            multiline
                            align="left"
                            matchWidth
                            className="min-w-0 w-full"
                          >
                            <span className="truncate text-foreground">{item.name}</span>
                          </Tooltip>
                        </button>
                        <Tooltip content={item.starred ? "取消收藏" : "收藏"}>
                          <button
                            type="button"
                            aria-label={item.starred ? `取消收藏 ${item.name}` : `收藏 ${item.name}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              void toggleStar(item);
                            }}
                            className="shrink-0 rounded-md p-1 transition-colors hover:bg-surface-muted"
                          >
                            <Star
                              className={cn(
                                "size-4 transition-colors",
                                item.starred
                                  ? "fill-amber-400 text-amber-400"
                                  : "text-muted/50 hover:text-amber-500",
                              )}
                            />
                          </button>
                        </Tooltip>
                      </div>
                    </td>
                    {spaceId ? (
                      <td className="hidden px-4 py-2.5 text-center text-xs text-muted sm:table-cell align-middle">
                        {item.creatorName ?? "-"}
                      </td>
                    ) : null}
                    {spaceId ? (
                      <td className="hidden px-4 py-2.5 text-center text-xs text-muted sm:table-cell align-middle">
                        {item.lastModifierName ?? "-"}
                      </td>
                    ) : null}
                    <td className="hidden px-4 py-2.5 text-center text-xs tabular-nums text-muted sm:table-cell align-middle">
                      {item.size !== undefined ? formatBytes(item.size) : "-"}
                    </td>
                    <td className="hidden px-4 py-2.5 text-center text-xs text-muted md:table-cell align-middle">
                      {formatDate(item.updatedAt)}
                    </td>
                    <td className="px-2 py-1 text-center align-middle">
                      <ItemMenuButton item={item} actions={menuActions(item)} readOnly={!canWrite} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
            {items.map((item) => (
              <div
                key={`${item.kind}-${item.id}`}
                draggable
                onDragStart={(event) => handleItemDragStart(event, item)}
                onDragOver={
                  item.kind === "folder" ? (event) => event.preventDefault() : undefined
                }
                onDrop={
                  item.kind === "folder"
                    ? (event) => void handleFolderDrop(event, item)
                    : undefined
                }
                onContextMenu={(event) => openContextMenu(event, item)}
                className={cn(
                  "group relative rounded-xl border bg-surface p-4 transition-colors",
                  selected.has(item.id)
                    ? "border-primary ring-1 ring-primary"
                    : "border-border hover:border-primary/40 hover:shadow-sm",
                )}
              >
                <input
                  type="checkbox"
                  checked={selected.has(item.id)}
                  onChange={() => toggleSelect(item.id)}
                  aria-label={`选择 ${item.name}`}
                  className="absolute left-2 top-2 z-10 accent-[var(--primary)]"
                />
                <div className="absolute right-1.5 top-1.5 flex items-center gap-0.5">
                  <Tooltip content={item.starred ? "取消收藏" : "收藏"}>
                    <button
                      type="button"
                      aria-label={item.starred ? `取消收藏 ${item.name}` : `收藏 ${item.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        void toggleStar(item);
                      }}
                      className="inline-flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
                    >
                      <Star
                        className={cn(
                          "size-4 transition-colors",
                          item.starred
                            ? "fill-amber-400 text-amber-400"
                            : "text-muted/50 hover:text-amber-500",
                        )}
                      />
                    </button>
                  </Tooltip>
                  <ItemMenuButton item={item} actions={menuActions(item)} readOnly={!canWrite} />
                </div>
                <div className="flex w-full flex-col items-center gap-2.5 text-center">
                  <button
                    type="button"
                    onClick={() => handleOpen(item)}
                    className="flex w-full items-center justify-center"
                  >
                    {item.kind === "file" ? (
                      <FileThumb file={item} className="size-16" />
                    ) : (
                      <FileIcon name={item.name} kind="folder" className="size-12" />
                    )}
                  </button>
                  <Tooltip
                    content={isSearching ? (item.path ?? item.name) : item.name}
                    multiline
                    align="left"
                    matchWidth
                    className="min-w-0 w-full"
                  >
                    <button
                      type="button"
                      onClick={() => handleOpen(item)}
                      className="line-clamp-2 min-h-[2.5rem] w-full break-all text-sm leading-snug text-foreground"
                    >
                      {item.name}
                    </button>
                  </Tooltip>
                  <button
                    type="button"
                    onClick={() => handleOpen(item)}
                    className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-xs text-muted"
                  >
                    <span className="tabular-nums">
                      {item.size !== undefined ? formatBytes(item.size) : "文件夹"}
                    </span>
                    <span aria-hidden="true" className="text-muted/60">
                      ·
                    </span>
                    <span className="tabular-nums">{formatDate(item.updatedAt)}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {!isSearching && hasMore ? (
          <div className="flex justify-center pb-2">
            <Button variant="secondary" size="sm" onClick={loadMore} loading={loadingMore}>
              加载更多文件（{files.length} / {totalFiles}）
            </Button>
          </div>
        ) : null}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (canWrite) addFiles(picked, folderId, spaceId);
        }}
      />
      <input
        ref={directoryInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (picked.length === 0) return;
          const dropped = picked.map((file) => ({
            file,
            relativePath:
              (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
          }));
          void importDroppedFiles(dropped);
        }}
        {...({ webkitdirectory: "true", directory: "true" } as Record<string, string>)}
      />

      {previewItem ? (
        <PreviewModal
          key={previewItem.id}
          item={previewItem}
          onClose={() => setPreviewItem(null)}
        />
      ) : null}
      {editItem ? (
        <DocumentEditor
          key={editItem.id}
          item={editItem}
          onClose={() => setEditItem(null)}
          onSaved={() => refresh()}
        />
      ) : null}
      {officeEditItem ? (
        <OnlyOfficeEditor
          key={officeEditItem.id}
          item={officeEditItem}
          onClose={() => setOfficeEditItem(null)}
          onSaved={() => refresh()}
        />
      ) : null}
      {shareItem ? (
        <ShareDialog
          key={shareItem.id}
          item={shareItem}
          onClose={() => setShareItem(null)}
        />
      ) : null}
      {versionItem ? (
        <VersionDialog
          key={versionItem.id}
          file={versionItem}
          spaceId={spaceId}
          onClose={() => setVersionItem(null)}
          onChanged={() => refresh()}
        />
      ) : null}
      {moveTargets ? (
        <MoveDialog
          targets={moveTargets}
          spaceId={spaceId}
          onClose={() => setMoveTargets(null)}
          onMoved={() => refresh()}
        />
      ) : null}
      {copyTargets ? (
        <MoveDialog
          targets={copyTargets}
          spaceId={spaceId}
          mode="copy"
          onClose={() => setCopyTargets(null)}
          onMoved={() => {
            setSelected(new Set());
            refresh();
          }}
        />
      ) : null}

      {contextMenu
        ? createPortal(
            <div
              style={{
                position: "fixed",
                top: contextMenu.y,
                left: contextMenu.x,
                zIndex: 80,
              }}
              onMouseDown={(event) => event.stopPropagation()}
            >
              <ItemMenuContent
                item={contextMenu.item}
                actions={menuActions(contextMenu.item, () => setContextMenu(null))}
                readOnly={!canWrite}
              />
            </div>,
            document.body,
          )
        : null}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新建文件夹"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={submitCreate}
              disabled={!folderName.trim()}
            >
              创建
            </Button>
          </>
        }
      >
        <Input
          label="文件夹名称"
          requiredMark
          value={folderName}
          onChange={(event) => setFolderName(event.target.value)}
          placeholder="例如：项目资料 或 项目/资料"
          hint="支持使用 / 或 \ 创建多级文件夹，已存在的目录会复用"
          autoFocus
          maxLength={255}
          onKeyDown={(event) => {
            if (event.key === "Enter" && folderName.trim()) void submitCreate();
          }}
          error={modalError ?? undefined}
        />
      </Modal>

      <Modal
        open={Boolean(renameItem)}
        onClose={() => setRenameItem(null)}
        title={renameItem?.kind === "file" ? "重命名文件" : "重命名文件夹"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenameItem(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={submitRename}
              disabled={!renameValue.trim()}
            >
              保存
            </Button>
          </>
        }
      >
        <Input
          label="名称"
          requiredMark
          value={renameValue}
          onChange={(event) => setRenameValue(event.target.value)}
          autoFocus
          maxLength={255}
          onKeyDown={(event) => {
            if (event.key === "Enter" && renameValue.trim()) void submitRename();
          }}
          error={modalError ?? undefined}
        />
      </Modal>

      <Modal
        open={Boolean(deleteTargets)}
        onClose={() => setDeleteTargets(null)}
        title="移入回收站"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTargets(null)}>
              取消
            </Button>
            <Button variant="danger" loading={busy} onClick={submitDelete}>
              移入回收站
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          {deleteTargets?.length === 1
            ? `确定要将「${deleteTargets[0].name}」移入回收站吗？`
            : `确定要将选中的 ${deleteTargets?.length ?? 0} 项移入回收站吗？`}
        </p>
        <p className="mt-2 text-xs text-muted">
          文件夹内的全部内容会一并移入回收站，可稍后在回收站中恢复。
        </p>
      </Modal>
    </div>
  );
}