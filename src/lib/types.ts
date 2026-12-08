export type SessionUser = {
  id: string;
  username: string | null;
  email: string;
  name: string;
  role: string;
  quotaBytes: number;
  usedBytes: number;
  status: string;
};

export type FolderView = {
  kind: "folder";
  id: string;
  name: string;
  parentId: string | null;
  spaceId: string | null;
  spaceName?: string | null;
  creatorName?: string | null;
  lastModifierName?: string | null;
  path?: string;
  size?: number;
  updatedAt: string;
  starred: boolean;
};

export type FileView = {
  kind: "file";
  id: string;
  name: string;
  folderId: string | null;
  size: number;
  mimeType: string;
  sha256: string;
  updatedAt: string;
  starred: boolean;
  spaceName?: string | null;
  creatorName?: string | null;
  lastModifierName?: string | null;
  path?: string;
  lastAccessedAt?: string | null;
};

export type ItemView = FolderView | FileView;

export type BreadcrumbItem = { id: string; name: string };

export type SortField = "name" | "size" | "updatedAt";
export type SortOrder = "asc" | "desc";
export type FileTypeFilter = "image" | "video" | "audio" | "document" | "archive" | "other";

export type ListResponse = {
  folderId: string | null;
  breadcrumb: BreadcrumbItem[];
  folders: FolderView[];
  files: FileView[];
  totalFiles: number;
  hasMore: boolean;
  sort: SortField;
  order: SortOrder;
  type: FileTypeFilter | null;
};

export type SearchResponse = {
  folders: FolderView[];
  files: FileView[];
};

export type FolderChild = {
  id: string;
  name: string;
  parentId: string | null;
  hasChildren: boolean;
};

export type ShareView = {
  id: string;
  token: string;
  kind: "file" | "folder";
  name: string;
  path: string;
  size: number | null;
  spaceId: string | null;
  spaceName: string | null;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  isOwner: boolean;
  hasPassword: boolean;
  accessCode: string | null;
  expiresAt: string | null;
  maxDownloads: number | null;
  downloadCount: number;
  viewCount: number;
  lastAccessedAt: string | null;
  createdAt: string;
  status: "active" | "expired" | "exhausted" | "invalid";
};

export type CreatedShare = {
  id: string;
  token: string;
  code: string;
  expiresAt: string | null;
  maxDownloads: number | null;
  fileName: string;
  kind: "file" | "folder";
};

export type PublicShare = {
  token: string;
  kind: "file" | "folder";
  fileId: string | null;
  name: string;
  size: number | null;
  mimeType: string | null;
  ownerName: string;
  needPassword: boolean;
  expiresAt: string | null;
  maxDownloads: number | null;
  downloadCount: number;
};

export type TrashItem = {
  kind: "file" | "folder";
  id: string;
  name: string;
  size: number | null;
  mimeType: string | null;
  deletedAt: string;
  originalParentId: string | null;
  originalPath: string;
  purgeAt: string;
};

export type UploadInitResponse = {
  instant: boolean;
  fileId?: string;
  name: string;
  uploadId?: string;
  chunkSize: number;
  receivedChunks: number[];
  totalChunks: number;
};

export type PublicAuthMethods = {
  local: { enabled: boolean; name: string };
  ldap: { enabled: boolean; name: string };
  wecom: { enabled: boolean; name: string; mode: "direct" | "sso" };
  passwordReset: { enabled: boolean };
};

export type AdminAuthSettings = {
  ldap: {
    enabled: boolean;
    name: string;
    host: string;
    port: number;
    baseDN: string;
    bindDN: string;
    userFilter: string;
    groupFilter: string;
    useTLS: boolean;
    startTLS: boolean;
    insecureSkipVerify: boolean;
    timeoutSeconds: number;
    hasBindPassword: boolean;
  };
  wecom: {
    enabled: boolean;
    name: string;
    authMode: "direct" | "sso";
    corpid: string;
    agentid: string;
    redirectUri: string;
    ssoBaseUrl: string;
    ssoAppID: string;
    hasSecret: boolean;
    hasSsoAppSecret: boolean;
  };
  smtp: {
    enabled: boolean;
    name: string;
    host: string;
    port: number;
    secure: boolean;
    startTLS: boolean;
    allowInsecureAuth: boolean;
    insecureSkipVerify: boolean;
    user: string;
    fromEmail: string;
    fromName: string;
    publicBaseUrl: string;
    resetTtlMinutes: number;
    hasPassword: boolean;
  };
};

export type AdminUser = {
  id: string;
  username: string | null;
  email: string;
  name: string;
  role: string;
  quotaBytes: number;
  usedBytes: number;
  status: string;
  createdAt: string;
  authProviders: string[];
};

export type AdminSpace = {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  memberCount: number;
  folderCount: number;
  fileCount: number;
  quotaBytes: number;
  usedBytes: number;
  createdAt: string;
};

export type AuditLogRow = {
  id: string;
  userId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  ip: string | null;
  userAgent: string | null;
  metadata: string | null;
  createdAt: string;
  user: { email: string; name: string } | null;
};

export type ShareTrendPoint = {
  date: string;
  label: string;
  visits: number;
  downloads: number;
};

export type Overview = {
  userCount: number;
  fileCount: number;
  folderCount: number;
  physicalBytes: number;
  blobCount: number;
  shareCount: number;
  shareTrend: ShareTrendPoint[];
  shareVisits7d: number;
  shareDownloads7d: number;
};

export type FolderNode = FolderChild;

export type FavoriteItem = ItemView & { favoritedAt: string };

export type FileVersionItem = {
  id: string | null;
  version: number;
  size: number;
  sha256: string;
  createdAt: string;
  isCurrent: boolean;
};

export type FileVersionsResponse = {
  fileId: string;
  name: string;
  current: FileVersionItem;
  history: FileVersionItem[];
  maxVersions: number;
};

export type SpaceView = {
  id: string;
  name: string;
  role: "owner" | "admin" | "editor" | "viewer";
  ownerId: string;
  quotaBytes: number;
  usedBytes: number;
};

export type SpacesResponse = {
  spaces: SpaceView[];
  defaultSpaceId: string | null;
};

export type SpaceMemberView = {
  id: string;
  userId: string;
  email: string;
  name: string;
  role: string;
};

export type SpaceMemberCandidateView = {
  id: string;
  email: string;
  name: string;
};

export type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
};
