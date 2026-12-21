import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { sentryVitePlugin } from "@sentry/vite-plugin";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
/** 빌드한 시각. 어느 배포에서 난 오류인지 구분하려는 것이다. */
const now = new Date();
const two = (n: number) => String(n).padStart(2, "0");
const builtAt = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
const release = `mino@${version}+${builtAt}`;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // 토큰이 있을 때만 소스맵을 만들어 Sentry에 올린다. 올린 뒤에는 지워서 사이트에 공개되지 않게 한다.
  const upload = Boolean(env.SENTRY_AUTH_TOKEN && env.SENTRY_ORG);
  return {
    define: { __RELEASE__: JSON.stringify(release) },
    build: { sourcemap: upload ? "hidden" : false },
    plugins: [
      react(),
      ...(upload
        ? [
            sentryVitePlugin({
              org: env.SENTRY_ORG,
              project: env.SENTRY_PROJECT || "mino-note",
              authToken: env.SENTRY_AUTH_TOKEN,
              telemetry: false,
              release: { name: release },
              sourcemaps: { filesToDeleteAfterUpload: ["dist/**/*.map"] },
            }),
          ]
        : []),
    ],
  };
});
