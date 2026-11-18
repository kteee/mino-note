import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileStore } from "./scripts/file-store.mjs";

// GitHub Pages는 사이트를 저장소 이름 아래(/treelog/)에서 연다.
// 자동 배포에서는 BASE_PATH로 실제 저장소 이름을 넘기고, 로컬에서는 루트에서 연다.
// 개발 서버는 노트를 data 폴더에 파일로도 저장한다. 시험용(--mode test)은 파일을 건드리지 않는다.
export default defineConfig(({ mode }) => ({
  base: process.env.BASE_PATH ?? (mode === "public" ? "/treelog/" : "/"),
  plugins: [
    react(),
    ...(mode === "development" ? [fileStore(fileURLToPath(new URL("./data", import.meta.url)))] : []),
  ],
}));
