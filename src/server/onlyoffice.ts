import { SignJWT, jwtVerify } from "jose";
import { fileExtension, fileKind } from "@/lib/format";
import type { SessionUser } from "@/server/auth/session";

export type OnlyOfficeMode = "view" | "edit";

export function isOnlyOfficeEnabled(): boolean {
  return Boolean(
    process.env.ONLYOFFICE_URL &&
    process.env.ONLYOFFICE_INTERNAL_URL &&
    process.env.ONLYOFFICE_JWT_SECRET,
  );
}

export function onlyOfficePublicUrl(): string {
  return (process.env.ONLYOFFICE_URL ?? "").replace(/\/+$/, "");
}

function onlyOfficeInternalUrl(): string {
  return (process.env.ONLYOFFICE_INTERNAL_URL ?? process.env.ONLYOFFICE_URL ?? "").replace(
    /\/+$/,
    "",
  );
}

function secret(): Uint8Array {
  const value = process.env.ONLYOFFICE_JWT_SECRET;
  if (!value) throw new Error("ONLYOFFICE_JWT_SECRET 未配置");
  return new TextEncoder().encode(value);
}

export function onlyOfficeDocumentType(name: string): "word" | "cell" | "slide" | null {
  const kind = fileKind(name);
  if (kind === "word") return "word";
  if (kind === "sheet") return "cell";
  if (kind === "slides") return "slide";
  return null;
}

export function isOnlyOfficeFile(name: string): boolean {
  return onlyOfficeDocumentType(name) !== null;
}

async function signDownloadToken(fileId: string): Promise<string> {
  return new SignJWT({ scope: "onlyoffice-download", fileId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(secret());
}

async function signCallbackToken(input: {
  fileId: string;
  userId: string;
  openedVersion: number;
}): Promise<string> {
  return new SignJWT({
    scope: "onlyoffice-callback",
    fileId: input.fileId,
    userId: input.userId,
    openedVersion: input.openedVersion,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(secret());
}

export async function verifyOnlyOfficeToken(
  token: string,
  scope: "onlyoffice-download" | "onlyoffice-callback",
): Promise<Record<string, unknown> | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.scope !== scope) return null;
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function buildOnlyOfficeConfig(input: {
  user: SessionUser;
  file: {
    id: string;
    name: string;
    mimeType: string;
    currentVersion: number;
  };
  mode: OnlyOfficeMode;
}): Promise<{ documentServerUrl: string; config: Record<string, unknown> }> {
  const documentType = onlyOfficeDocumentType(input.file.name);
  if (!documentType) throw new Error("该文件类型不支持 OnlyOffice");

  const publicUrl = onlyOfficePublicUrl();
  const internalUrl = onlyOfficeInternalUrl();
  const downloadToken = await signDownloadToken(input.file.id);
  const callbackToken =
    input.mode === "edit"
      ? await signCallbackToken({
          fileId: input.file.id,
          userId: input.user.id,
          openedVersion: input.file.currentVersion,
        })
      : null;

  const fileType = fileExtension(input.file.name) || "docx";
  const document = {
    fileType,
    key: `${input.file.id}-${input.file.currentVersion}`,
    title: input.file.name,
    url: `${internalUrl}/api/onlyoffice/file/${downloadToken}`,
    permissions: {
      edit: input.mode === "edit",
      download: true,
      print: true,
      review: false,
    },
  };

  const editorConfig: Record<string, unknown> = {
    mode: input.mode,
    lang: "zh-CN",
    user: {
      id: input.user.id,
      name: input.user.name || input.user.email,
    },
    customization: {
      autosave: input.mode === "edit",
      forcesave: input.mode === "edit",
      compactHeader: false,
      help: false,
      about: false,
      feedback: false,
      chat: false,
      comments: false,
      hideRightMenu: input.mode === "view",
    },
  };

  if (input.mode === "edit" && callbackToken) {
    editorConfig.callbackUrl = `${internalUrl}/api/onlyoffice/callback/${callbackToken}`;
  }

  const config: Record<string, unknown> = {
    documentType,
    document,
    editorConfig,
    width: "100%",
    height: "100%",
  };
  config.token = await new SignJWT(config)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret());

  return { documentServerUrl: publicUrl, config };
}
