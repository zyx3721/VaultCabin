import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 本项目所有页面都依赖登录态（Cookie）与实时文件数据，
  // 关闭 Cache Components 预渲染，避免运行时数据与静态预览冲突。
  devIndicators: false,
  // 允许通过 localhost / 127.0.0.1 访问 dev 资源（HMR、字体等），
  // 否则 Next.js 16 会按跨源请求拦截，导致客户端无法 hydration。
  allowedDevOrigins: ["localhost", "127.0.0.1"],
  // 产出 .next/standalone，发布包无需在部署机安装依赖即可运行。
  output: "standalone",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
