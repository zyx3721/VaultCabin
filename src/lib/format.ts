export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) {
    return bytes === 0 ? "0 B" : "-";
  }
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value >= 100 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "-";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "-";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return "0 B/s";
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function fileExtension(name: string): string {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : "";
}

export type FileKind =
  "image" | "video" | "audio" | "pdf" | "text" | "word" | "sheet" | "slides" | "archive" | "file";

export function fileKind(name: string, mimeType?: string | null): FileKind {
  const mime = (mimeType ?? "").toLowerCase();
  const ext = fileExtension(name);

  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf") return "pdf";
  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mime === "application/msword" ||
    ext === "docx" ||
    ext === "doc"
  ) {
    return "word";
  }
  if (
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mime === "application/vnd.ms-excel" ||
    ext === "xlsx" ||
    ext === "xls"
  ) {
    return "sheet";
  }
  if (
    mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation" ||
    mime === "application/vnd.ms-powerpoint" ||
    ext === "pptx" ||
    ext === "ppt"
  ) {
    return "slides";
  }
  if (mime.startsWith("text/") || mime === "application/json") return "text";

  if (
    [
      "png",
      "apng",
      "jpg",
      "jpeg",
      "jpe",
      "jfif",
      "gif",
      "webp",
      "bmp",
      "avif",
      "ico",
      "cur",
      "tif",
      "tiff",
      "heic",
      "heif",
      "svg",
    ].includes(ext)
  ) {
    return "image";
  }
  if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext)) return "video";
  if (["mp3", "wav", "ogg", "flac", "m4a", "aac"].includes(ext)) return "audio";
  if (ext === "pdf") return "pdf";
  if (
    [
      "txt",
      "md",
      "markdown",
      "json",
      "csv",
      "log",
      "xml",
      "yml",
      "yaml",
      "ts",
      "tsx",
      "js",
      "jsx",
      "mjs",
      "cjs",
      "css",
      "scss",
      "less",
      "html",
      "htm",
      "sql",
      "sh",
      "ps1",
      "py",
      "java",
      "go",
      "rs",
      "c",
      "h",
      "cpp",
      "hpp",
      "ini",
      "conf",
      "toml",
      "bat",
      "cmd",
      "vbs",
      "vbe",
      "ps1",
      "psm1",
      "psd1",
      "sh",
      "bash",
      "zsh",
      "fish",
      "ksh",
      "py",
      "pyw",
      "rb",
      "pl",
      "php",
      "lua",
      "r",
      "go",
      "rs",
      "java",
      "kt",
      "kts",
      "scala",
      "cs",
      "vb",
      "reg",
      "inf",
      "nsi",
      "nsh",
      "au3",
      "ahk",
      "scpt",
      "applescript",
      "dockerfile",
      "makefile",
      "jenkinsfile",
    ].includes(ext)
  ) {
    return "text";
  }
  if (
    ["dockerfile", "makefile", "jenkinsfile", ".env", ".gitignore", ".gitattributes"].includes(
      name.toLowerCase(),
    )
  ) {
    return "text";
  }
  if (["zip", "rar", "7z", "tar", "gz", "bz2", "xz"].includes(ext)) return "archive";
  return "file";
}

export function isSvgFile(name: string, mimeType?: string | null): boolean {
  const mime = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  return mime === "image/svg+xml" || fileExtension(name) === "svg";
}

export function isGifFile(name: string, mimeType?: string | null): boolean {
  const mime = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  return mime === "image/gif" || fileExtension(name) === "gif";
}

/** sharp 不支持解码、但浏览器可原生渲染的图片格式。 */
export function isNativeImageFile(name: string, mimeType?: string | null): boolean {
  const mime = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  const ext = fileExtension(name);
  return (
    mime === "image/bmp" ||
    mime === "image/x-ms-bmp" ||
    mime === "image/x-icon" ||
    mime === "image/vnd.microsoft.icon" ||
    ["bmp", "ico", "cur"].includes(ext)
  );
}

/** 无扩展名且 MIME 未识别的文件，预览时按内容探测是否为文本。 */
export function isTextSniffableFile(name: string, mimeType?: string | null): boolean {
  if (fileExtension(name) !== "") return false;

  const mime = (mimeType ?? "").split(";")[0].trim().toLowerCase();
  if (mime && mime !== "application/octet-stream") return false;

  return fileKind(name, mimeType) === "file";
}

export function isPreviewable(name: string, mimeType?: string | null): boolean {
  const kind = fileKind(name, mimeType);
  return kind !== "archive" && (kind !== "file" || isTextSniffableFile(name, mimeType));
}

export function isMarkdownFile(name: string): boolean {
  return ["md", "markdown"].includes(fileExtension(name));
}

/** 文本类文件可在界面内编辑；Office 二进制格式需要专用编辑器，不在其列。 */
export function isEditableFile(name: string, mimeType?: string | null): boolean {
  return fileKind(name, mimeType) === "text";
}

export function isOfficeFile(name: string, mimeType?: string | null): boolean {
  const kind = fileKind(name, mimeType);
  return kind === "word" || kind === "sheet" || kind === "slides";
}

const CODE_EXTENSIONS = new Set([
  "bat",
  "cmd",
  "vbs",
  "vbe",
  "ps1",
  "psm1",
  "psd1",
  "sh",
  "bash",
  "zsh",
  "fish",
  "ksh",
  "py",
  "pyw",
  "rb",
  "pl",
  "php",
  "lua",
  "r",
  "go",
  "rs",
  "java",
  "kt",
  "kts",
  "scala",
  "cs",
  "vb",
  "reg",
  "inf",
  "nsi",
  "nsh",
  "au3",
  "ahk",
  "scpt",
  "applescript",
  "json",
  "xml",
  "yml",
  "yaml",
  "toml",
  "ini",
  "html",
  "htm",
  "css",
  "scss",
  "less",
  "sql",
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "c",
  "h",
  "cpp",
  "hpp",
]);

/** 是否适合按代码高亮展示。 */
export function isCodeFile(name: string): boolean {
  const lower = name.toLowerCase();
  if (
    ["dockerfile", "makefile", "jenkinsfile", ".env", ".gitignore", ".gitattributes"].includes(
      lower,
    )
  ) {
    return true;
  }
  return CODE_EXTENSIONS.has(fileExtension(name));
}

/** 返回 highlight.js 语言标识，未知类型回退为自动识别。 */
export function codeLanguage(name: string): string | null {
  const lower = name.toLowerCase();
  if (lower === "dockerfile") return "dockerfile";
  if (lower === "makefile") return "makefile";
  if (lower === "jenkinsfile") return "groovy";
  if (lower === ".env") return "ini";
  if (lower === ".gitignore" || lower === ".gitattributes") return "plaintext";
  const ext = fileExtension(name);
  const map: Record<string, string> = {
    bat: "dos",
    cmd: "dos",
    vbs: "vbscript",
    vbe: "vbscript",
    ps1: "powershell",
    psm1: "powershell",
    psd1: "powershell",
    sh: "bash",
    bash: "bash",
    zsh: "bash",
    fish: "bash",
    ksh: "bash",
    py: "python",
    pyw: "python",
    rb: "ruby",
    pl: "perl",
    php: "php",
    lua: "lua",
    r: "r",
    go: "go",
    rs: "rust",
    java: "java",
    kt: "kotlin",
    kts: "kotlin",
    scala: "scala",
    cs: "csharp",
    vb: "vbnet",
    reg: "ini",
    inf: "ini",
    nsi: "nsis",
    nsh: "nsis",
    au3: "autoit",
    ahk: "autohotkey",
    scpt: "applescript",
    applescript: "applescript",
    json: "json",
    xml: "xml",
    yml: "yaml",
    yaml: "yaml",
    toml: "ini",
    ini: "ini",
    html: "xml",
    htm: "xml",
    css: "css",
    scss: "scss",
    less: "less",
    sql: "sql",
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    mjs: "javascript",
    cjs: "javascript",
    c: "c",
    h: "c",
    cpp: "cpp",
    hpp: "cpp",
    md: "markdown",
    markdown: "markdown",
  };
  return map[ext] ?? null;
}

export function quotaPercent(used: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((used / total) * 100)));
}

function isValidIpv4(value: string): boolean {
  const parts = value.split(".");
  return (
    parts.length === 4 &&
    parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) >= 0 && Number(part) <= 255)
  );
}

/**
 * 归一化 IP：IPv4-mapped IPv6 与回环 IPv6 转为 IPv4，去掉方括号和 zone id。
 * 本地开发时 localhost 会在 ::1 / 127.0.0.1 / ::ffff:127.0.0.1 之间变化，
 * 统一后审计记录展示更稳定。
 */
export function normalizeIpAddress(value: string): string {
  let ip = value.trim();
  if (ip.startsWith("[") && ip.includes("]")) {
    ip = ip.slice(1, ip.indexOf("]"));
  }
  ip = ip.split("%")[0]?.trim() ?? ip;

  if (ip === "::1" || ip === "0:0:0:0:0:0:0:1" || ip === "::ffff:7f00:1") {
    return "127.0.0.1";
  }

  const mapped = ip.match(/^(?:::ffff:|0:0:0:0:0:ffff:)(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped && isValidIpv4(mapped[1])) return mapped[1];

  return ip;
}

/**
 * 优先展示 IPv4；IPv4-mapped IPv6（::ffff:127.0.0.1）按 IPv4 展示；
 * 无 IPv4 时展示 IPv6；都没有返回 "-"。
 */
export function formatIp(value: string | null | undefined): string {
  if (!value) return "-";

  const entries = value
    .split(",")
    .map((entry) => normalizeIpAddress(entry))
    .filter(Boolean);

  const ipv4 = entries.find((entry) => isValidIpv4(entry));
  if (ipv4) return ipv4;

  const ipv6 = entries.find((entry) => entry.includes(":"));
  return ipv6 ?? "-";
}
