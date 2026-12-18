// 정책 문서에 문의 이메일이 빠진 채로 배포되지 않게 막는다.
import { readFileSync } from "node:fs";

const config = readFileSync(new URL("../src/config.ts", import.meta.url), "utf8");
if (!/CONTACT_EMAIL = "[^"@\s]+@[^"@\s]+"/.test(config)) {
  console.error("src/config.ts의 CONTACT_EMAIL에 문의 이메일을 적어야 배포할 수 있습니다.");
  process.exit(1);
}
