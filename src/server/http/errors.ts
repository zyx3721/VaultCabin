/** 业务错误：由 API 层统一转换为 JSON 响应，不向客户端暴露堆栈。 */
export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const Errors = {
  unauthenticated: () => new AppError("UNAUTHENTICATED", "登录状态已失效，请重新登录", 401),
  forbidden: (message = "没有权限执行该操作") => new AppError("FORBIDDEN", message, 403),
  notFound: (message = "资源不存在") => new AppError("NOT_FOUND", message, 404),
  conflict: (message: string) => new AppError("CONFLICT", message, 409),
  invalid: (message: string) => new AppError("INVALID_INPUT", message, 422),
  quota: (message = "存储配额不足") => new AppError("QUOTA_EXCEEDED", message, 413),
  tooLarge: (message: string) => new AppError("FILE_TOO_LARGE", message, 413),
};