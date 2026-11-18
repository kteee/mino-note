// 개발 서버(localhost:5184)가 노트를 C:\dev\logic-note\data 폴더에 파일로 저장한다.
// 브라우저 저장소(IndexedDB)는 지워질 수 있어서, 여기를 진짜 저장소로 삼는다.
//
//   data/workspace.json       트리·주제 전체
//   data/docs/<항목 id>.json   항목마다 문서
//   data/meta.json            마지막 저장 시각
//   data/history/<날짜>/        그날 처음 저장하기 직전의 모습(30일 보관)
//   data/history/replaced-*/  통째로 바뀌기 직전의 모습(백업 가져오기 등)
//   data/history/archive-*.json  브라우저에만 있던 것을 파일 쪽으로 덮기 전에 남긴 것
import fs from "node:fs";
import path from "node:path";

const KEEP_DAYS = 30;
const ID = /^[\w-]+$/;

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fileStore(dataDir) {
  const workspaceFile = path.join(dataDir, "workspace.json");
  const metaFile = path.join(dataDir, "meta.json");
  const docsDir = path.join(dataDir, "docs");
  const historyDir = path.join(dataDir, "history");

  /** 지금 모습을 history 아래 폴더로 복사한다. */
  function copyCurrent(target) {
    if (!fs.existsSync(workspaceFile)) return;
    fs.mkdirSync(target, { recursive: true });
    fs.copyFileSync(workspaceFile, path.join(target, "workspace.json"));
    if (fs.existsSync(metaFile)) fs.copyFileSync(metaFile, path.join(target, "meta.json"));
    if (fs.existsSync(docsDir)) fs.cpSync(docsDir, path.join(target, "docs"), { recursive: true });
  }

  /** 그날 처음 쓰기 전에 하루치 모습을 남기고, 오래된 날짜 폴더는 지운다. */
  function snapshotDaily() {
    const target = path.join(historyDir, today());
    if (fs.existsSync(target)) return;
    copyCurrent(target);
    if (!fs.existsSync(historyDir)) return;
    const days = fs
      .readdirSync(historyDir)
      .filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n))
      .sort();
    for (const old of days.slice(0, Math.max(0, days.length - KEEP_DAYS))) {
      fs.rmSync(path.join(historyDir, old), { recursive: true, force: true });
    }
  }

  function writeMeta(savedAt) {
    writeAtomic(metaFile, JSON.stringify({ savedAt }));
  }

  function readAll() {
    if (!fs.existsSync(workspaceFile)) return null;
    const docs = {};
    if (fs.existsSync(docsDir)) {
      for (const name of fs.readdirSync(docsDir)) {
        if (!name.endsWith(".json")) continue;
        docs[name.slice(0, -5)] = readJson(path.join(docsDir, name));
      }
    }
    const meta = fs.existsSync(metaFile) ? readJson(metaFile) : { savedAt: 0 };
    return { workspace: readJson(workspaceFile), docs, savedAt: meta.savedAt ?? 0 };
  }

  async function readBody(req) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  }

  function send(res, status, body) {
    res.statusCode = status;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(body === undefined ? "{}" : JSON.stringify(body));
  }

  async function handle(req, res) {
    const url = (req.url ?? "/").split("?")[0];
    const method = req.method ?? "GET";

    if (method === "GET" && url === "/all") {
      const all = readAll();
      return all ? send(res, 200, all) : send(res, 404, { error: "empty" });
    }
    if (method === "PUT" && url === "/workspace") {
      const { workspace, savedAt } = await readBody(req);
      if (!workspace?.topics) return send(res, 400, { error: "bad workspace" });
      snapshotDaily();
      writeAtomic(workspaceFile, JSON.stringify(workspace));
      writeMeta(savedAt);
      return send(res, 200);
    }
    const doc = url.match(/^\/doc\/([^/]+)$/);
    if (method === "PUT" && doc) {
      const id = decodeURIComponent(doc[1]);
      if (!ID.test(id)) return send(res, 400, { error: "bad id" });
      const body = await readBody(req);
      snapshotDaily();
      writeAtomic(path.join(docsDir, `${id}.json`), JSON.stringify(body.doc));
      writeMeta(body.savedAt);
      return send(res, 200);
    }
    if (method === "PUT" && url === "/all") {
      const { workspace, docs, savedAt } = await readBody(req);
      if (!workspace?.topics || typeof docs !== "object") return send(res, 400, { error: "bad backup" });
      snapshotDaily();
      // 통째로 바꾸기 전 모습을 따로 남긴다.
      copyCurrent(path.join(historyDir, `replaced-${stamp()}`));
      fs.rmSync(docsDir, { recursive: true, force: true });
      for (const [id, blocks] of Object.entries(docs)) {
        if (ID.test(id)) writeAtomic(path.join(docsDir, `${id}.json`), JSON.stringify(blocks));
      }
      writeAtomic(workspaceFile, JSON.stringify(workspace));
      writeMeta(savedAt);
      return send(res, 200);
    }
    if (method === "POST" && url === "/archive") {
      const body = await readBody(req);
      writeAtomic(path.join(historyDir, `archive-${stamp()}.json`), JSON.stringify(body));
      return send(res, 200);
    }
    return send(res, 404, { error: "not found" });
  }

  return {
    name: "treelog-file-store",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__store", (req, res) => {
        handle(req, res).catch((e) => {
          console.error("[file-store]", e);
          send(res, 500, { error: String(e) });
        });
      });
    },
  };
}
