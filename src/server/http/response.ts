import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError } from "./errors";

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, init);
}

export function fail(code: string, message: string, status = 400) {
  return NextResponse.json({ ok: false, error: { code, message } }, { status });
}

export function handleError(error: unknown): NextResponse {
  if (error instanceof AppError) {
    return fail(error.code, error.message, error.status);
  }
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    return fail("INVALID_INPUT", issue?.message ?? "参数校验失败", 422);
  }
  console.error("[api] 未处理异常", error);
  return fail("INTERNAL", "服务器内部错误", 500);
}

/** 统一捕获异常，避免每个路由重复 try/catch。 */
export function apiRoute<T extends unknown[]>(fn: (...args: T) => Promise<Response>) {
  return async (...args: T): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (error) {
      return handleError(error);
    }
  };
}