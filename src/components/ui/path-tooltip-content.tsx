/**
 * 路径 Tooltip 内容：目录段可在分隔符后换行，文件名作为整体优先换到下一行。
 */
export function PathTooltipContent({ path }: { path: string }) {
  const separatorIndex = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  const prefix = separatorIndex >= 0 ? path.slice(0, separatorIndex + 1) : "";
  const name = separatorIndex >= 0 ? path.slice(separatorIndex + 1) : path;

  if (!prefix || !name) return path;

  return (
    <>
      {prefix.replace(/([\\/])/g, "$1\u200B")}
      <wbr />
      <span className="inline-block max-w-full break-words">{name}</span>
    </>
  );
}