import type { CSSProperties } from "react";
import type { Cell, Worksheet } from "exceljs";

export const MAX_PREVIEW_ROWS = 300;
export const MAX_PREVIEW_COLUMNS = 60;

export type FormattedSheetCell = {
  text: string;
  colSpan?: number;
  rowSpan?: number;
  hidden?: boolean;
  style?: CSSProperties;
};

export type FormattedSheet = {
  name: string;
  rows: FormattedSheetCell[][];
  totalRows: number;
  totalColumns: number;
  widths: number[];
};

function argbColor(color?: { argb?: string; theme?: number; index?: number }): string | undefined {
  if (!color?.argb) return undefined;
  const value = color.argb.replace(/^#/, "");
  return value.length === 8 ? `#${value.slice(2)}` : `#${value}`;
}

const BORDER_STYLES: Record<string, string> = {
  thin: "1px solid",
  medium: "2px solid",
  thick: "3px solid",
  double: "3px double",
  dashed: "1px dashed",
  dotted: "1px dotted",
  hair: "1px solid",
  mediumDashed: "2px dashed",
  dashDot: "1px dashed",
  mediumDashDot: "2px dashed",
  dashDotDot: "1px dotted",
  mediumDashDotDot: "2px dotted",
  slantDashDot: "1px dashed",
};

function cellStyle(cell: Cell): CSSProperties {
  const style: CSSProperties & Record<string, string | number> = {};
  const font = cell.font;
  if (font) {
    if (font.bold) style.fontWeight = 600;
    if (font.italic) style.fontStyle = "italic";
    if (font.strike) style.textDecoration = "line-through";
    else if (font.underline) style.textDecoration = "underline";
    const color = argbColor(font.color);
    if (color) style.color = color;
    if (font.size) style.fontSize = `${Math.max(9, Math.min(28, font.size))}px`;
  }

  const fill = cell.fill;
  if (fill?.type === "pattern" && fill.pattern === "solid") {
    const background = argbColor(fill.fgColor);
    if (background) style.backgroundColor = background;
  }

  const alignment = cell.alignment;
  if (alignment) {
    if (alignment.horizontal) {
      const horizontal =
        alignment.horizontal === "centerContinuous" ? "center" : alignment.horizontal;
      if (["left", "center", "right", "justify"].includes(horizontal)) {
        style.textAlign = horizontal as CSSProperties["textAlign"];
      }
    }
    if (alignment.vertical) {
      style.verticalAlign =
        alignment.vertical === "middle"
          ? "middle"
          : alignment.vertical === "top"
            ? "top"
            : "bottom";
    }
    if (alignment.wrapText) style.whiteSpace = "pre-wrap";
  }

  const border = cell.border;
  if (border) {
    const sides = [
      ["Top", border.top],
      ["Right", border.right],
      ["Bottom", border.bottom],
      ["Left", border.left],
    ] as const;
    for (const [name, side] of sides) {
      if (!side?.style) continue;
      const width = BORDER_STYLES[side.style] ?? "1px solid";
      const color = argbColor(side.color) ?? "var(--border-strong)";
      style[`border${name}`] = `${width} ${color}`;
    }
  }

  return style;
}

function buildMerges(worksheet: Worksheet): Map<string, FormattedSheetCell> {
  const merges = new Map<string, FormattedSheetCell>();
  const ranges = (worksheet.model as { merges?: string[] }).merges ?? [];
  for (const range of ranges) {
    const [startAddress, endAddress] = range.split(":");
    if (!startAddress || !endAddress) continue;
    const start = worksheet.getCell(startAddress);
    const end = worksheet.getCell(endAddress);
    const startRow = start.fullAddress.row;
    const startCol = start.fullAddress.col;
    const endRow = Math.min(end.fullAddress.row, MAX_PREVIEW_ROWS);
    const endCol = Math.min(end.fullAddress.col, MAX_PREVIEW_COLUMNS);
    if (startRow > MAX_PREVIEW_ROWS || startCol > MAX_PREVIEW_COLUMNS) continue;

    for (let row = startRow; row <= endRow; row += 1) {
      for (let col = startCol; col <= endCol; col += 1) {
        const isMaster = row === startRow && col === startCol;
        merges.set(`${row}:${col}`, {
          text: isMaster ? start.text : "",
          hidden: !isMaster,
          rowSpan: isMaster ? endRow - startRow + 1 : undefined,
          colSpan: isMaster ? endCol - startCol + 1 : undefined,
        });
      }
    }
  }
  return merges;
}

async function parseXlsx(buffer: ArrayBuffer): Promise<FormattedSheet[]> {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    new Uint8Array(buffer) as unknown as Parameters<typeof workbook.xlsx.load>[0],
  );

  return workbook.worksheets.slice(0, 20).map((worksheet) => {
    const merges = buildMerges(worksheet);
    const totalRows = Math.min(worksheet.rowCount || 0, MAX_PREVIEW_ROWS);
    const totalColumns = Math.min(worksheet.columnCount || 0, MAX_PREVIEW_COLUMNS);
    const rows: FormattedSheetCell[][] = [];

    for (let rowIndex = 1; rowIndex <= totalRows; rowIndex += 1) {
      const row = worksheet.getRow(rowIndex);
      const cells: FormattedSheetCell[] = [];
      for (let colIndex = 1; colIndex <= totalColumns; colIndex += 1) {
        const merged = merges.get(`${rowIndex}:${colIndex}`);
        if (merged?.hidden) {
          cells.push(merged);
          continue;
        }
        const cell = row.getCell(colIndex);
        cells.push({
          text: cell.text ?? "",
          rowSpan: merged?.rowSpan,
          colSpan: merged?.colSpan,
          style: cellStyle(cell),
        });
      }
      rows.push(cells);
    }

    const widths = Array.from({ length: totalColumns }, (_, index) => {
      const width = worksheet.getColumn(index + 1).width ?? 12;
      return Math.max(56, Math.min(320, width * 8));
    });

    return {
      name: worksheet.name,
      rows,
      totalRows: worksheet.rowCount || 0,
      totalColumns: worksheet.columnCount || 0,
      widths,
    };
  });
}

async function parseLegacyWorkbook(buffer: ArrayBuffer): Promise<FormattedSheet[]> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "array" });
  return workbook.SheetNames.slice(0, 20).map((name) => {
    const sheet = workbook.Sheets[name];
    const raw = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
      raw: false,
    });
    const totalColumns = raw.reduce(
      (max, row) => Math.max(max, Array.isArray(row) ? row.length : 0),
      0,
    );
    const rows = raw
      .slice(0, MAX_PREVIEW_ROWS)
      .map((row) =>
        (Array.isArray(row) ? row : [])
          .slice(0, MAX_PREVIEW_COLUMNS)
          .map((cell) => ({ text: String(cell ?? "") })),
      );
    return {
      name,
      rows,
      totalRows: raw.length,
      totalColumns,
      widths: Array.from({ length: Math.min(totalColumns, MAX_PREVIEW_COLUMNS) }, () => 120),
    };
  });
}

export async function parseSpreadsheet(
  buffer: ArrayBuffer,
  extension: string,
): Promise<FormattedSheet[]> {
  if (extension === "xls") return parseLegacyWorkbook(buffer);
  try {
    return await parseXlsx(buffer);
  } catch {
    return parseLegacyWorkbook(buffer);
  }
}
