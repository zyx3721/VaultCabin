"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="zh-CN">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f8fafc",
          color: "#0f172a",
          fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
        }}
      >
        <div style={{ maxWidth: 420, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>应用暂时不可用</h1>
          <p style={{ color: "#64748b", fontSize: 14, marginBottom: 20 }}>
            {error.message || "初始化应用时发生异常，请刷新页面重试。"}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              height: 36,
              padding: "0 16px",
              borderRadius: 8,
              border: 0,
              background: "#2563eb",
              color: "#ffffff",
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            重试
          </button>
        </div>
      </body>
    </html>
  );
}
