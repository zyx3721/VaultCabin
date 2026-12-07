import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import {
  listFolder,
  searchItems,
  type FileTypeFilter,
  type SortField,
  type SortOrder,
} from "@/server/services/files";
import { resolveScope } from "@/server/services/spaces";

const SORT_FIELDS: SortField[] = ["name", "size", "updatedAt"];
const ORDERS: SortOrder[] = ["asc", "desc"];
const TYPES: FileTypeFilter[] = ["image", "video", "audio", "document", "archive", "other"];

export const GET = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const query = url.searchParams.get("q");
  const scope = await resolveScope(user.id, url.searchParams.get("spaceId") || null);
  const typeParam = url.searchParams.get("type");
  const type = TYPES.includes(typeParam as FileTypeFilter)
    ? (typeParam as FileTypeFilter)
    : undefined;

  if (query) {
    return ok(await searchItems(scope, query, type));
  }

  const folderId = url.searchParams.get("folderId") || null;
  const sortParam = url.searchParams.get("sort");
  const orderParam = url.searchParams.get("order");
  const sort = SORT_FIELDS.includes(sortParam as SortField)
    ? (sortParam as SortField)
    : "name";
  const order = ORDERS.includes(orderParam as SortOrder)
    ? (orderParam as SortOrder)
    : "asc";
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);
  const limit = Math.min(500, Math.max(1, Number(url.searchParams.get("limit") ?? 100) || 100));

  return ok(await listFolder(scope, folderId, { sort, order, type, offset, limit }));
});