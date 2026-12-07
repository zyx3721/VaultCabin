export const SPACE_ROLE_LABEL: Record<"owner" | "admin" | "editor" | "viewer", string> = {
  owner: "拥有者",
  admin: "管理员",
  editor: "可编辑",
  viewer: "只读",
};

export type SpaceRole = keyof typeof SPACE_ROLE_LABEL;

export function isSpaceWriteRole(role: SpaceRole): boolean {
  return role !== "viewer";
}

export function isSpaceManageRole(role: SpaceRole): boolean {
  return role === "owner" || role === "admin";
}

export const SPACE_MEMBER_ROLE_OPTIONS: { value: "admin" | "editor" | "viewer"; label: string }[] =
  [
    { value: "admin", label: "管理员" },
    { value: "editor", label: "可编辑" },
    { value: "viewer", label: "只读" },
  ];
