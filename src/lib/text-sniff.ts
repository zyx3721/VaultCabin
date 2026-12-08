/**
 * 预览前的文本探测：读取文件开头若干字节，判断是否适合按文本展示。
 * 仅用于无扩展名且 MIME 未识别的文件，避免把二进制内容当作文本渲染。
 */
export const TEXT_PROBE_BYTES = 8192;

const MAX_CONTROL_RATIO = 0.05;
const MAX_REPLACEMENT_RATIO = 0.1;

function hasBinaryControlBytes(bytes: Uint8Array): boolean {
  let suspicious = 0;
  for (const byte of bytes) {
    if (byte === 0) return true;
    if (byte < 0x09 || (byte > 0x0d && byte < 0x20)) suspicious += 1;
  }
  return suspicious / bytes.length > MAX_CONTROL_RATIO;
}

/** 字节可解码为 UTF-8，或非 UTF-8 文本替换字符比例极低时视为文本。 */
export function isLikelyTextBytes(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true;
  if (hasBinaryControlBytes(bytes)) return false;

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    const text = new TextDecoder("utf-8").decode(bytes);
    let replacements = 0;
    for (const char of text) {
      if (char === "\uFFFD") replacements += 1;
    }
    // 短文件的个别非 UTF-8 字节（如 Latin-1）仍按文本处理。
    return (
      text.length > 0 && (replacements <= 2 || replacements / text.length < MAX_REPLACEMENT_RATIO)
    );
  }
}
