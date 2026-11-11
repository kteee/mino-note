import { useCallback, useEffect, useRef, useState } from "react";
import { clearBackupDir, createBackup, loadBackupDir, saveBackupDir } from "./db";
import type { Workspace } from "../model/workspace";
import { READ_ONLY } from "../config";

/** 고친 뒤 이만큼 조용하면 백업 파일을 쓴다. */
const BACKUP_DELAY = 4000;
export const LATEST_FILE = "treelog-backup.json";

// 폴더 고르기·권한 묻기는 크롬 계열에만 있어 기본 타입에 없다.
type PermissionState = "granted" | "denied" | "prompt";
type DirHandle = FileSystemDirectoryHandle & {
  queryPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (o: { mode: "readwrite" }) => Promise<PermissionState>;
};
type PickerWindow = Window & {
  showDirectoryPicker?: (o: {
    id?: string;
    mode: "readwrite";
  }) => Promise<FileSystemDirectoryHandle>;
};

export const backupSupported = () =>
  !READ_ONLY && typeof (window as PickerWindow).showDirectoryPicker === "function";

/** 날짜별 백업 파일 이름. 하루에 하나씩 남아서 며칠 전 상태로도 돌아갈 수 있다. */
export function dailyFileName(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `treelog-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

async function writeFile(dir: FileSystemDirectoryHandle, name: string, text: string) {
  const file = await dir.getFileHandle(name, { create: true });
  const out = await file.createWritable();
  await out.write(text);
  await out.close();
}

/** 최신 파일과 오늘 날짜 파일을 함께 쓴다. */
export async function writeBackup(dir: FileSystemDirectoryHandle, workspace: Workspace) {
  const text = JSON.stringify(await createBackup(workspace));
  await writeFile(dir, LATEST_FILE, text);
  await writeFile(dir, dailyFileName(new Date()), text);
}

export type BackupStatus =
  | { kind: "unsupported" }
  | { kind: "off" }
  /** 브라우저를 다시 열면 권한을 다시 받아야 할 때가 있다 */
  | { kind: "reconnect"; folder: string }
  | { kind: "on"; folder: string; savedAt: number | null }
  | { kind: "error"; folder: string };

/**
 * 고른 폴더에 노트 백업을 자동으로 쓴다. 워크스페이스가 바뀔 때마다(문서를 저장해도 고친 시각이
 * 남아 워크스페이스가 바뀐다) 잠시 기다렸다가 쓴다.
 */
export function useAutoBackup(workspace: Workspace | null) {
  const [dir, setDir] = useState<DirHandle | null>(null);
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(workspace);
  latest.current = workspace;
  const supported = backupSupported();

  useEffect(() => {
    if (!supported) return;
    let alive = true;
    loadBackupDir()
      .then(async (saved) => {
        if (!alive || !saved) return;
        const handle = saved as DirHandle;
        setDir(handle);
        setPermission((await handle.queryPermission?.({ mode: "readwrite" })) ?? "granted");
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [supported]);

  const save = useCallback(async (target: DirHandle) => {
    if (!latest.current) return;
    try {
      await writeBackup(target, latest.current);
      setSavedAt(Date.now());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!dir || permission !== "granted" || !workspace) return;
    const timer = window.setTimeout(() => void save(dir), BACKUP_DELAY);
    return () => window.clearTimeout(timer);
  }, [dir, permission, workspace, save]);

  const choose = useCallback(async () => {
    try {
      const picked = (await (window as PickerWindow).showDirectoryPicker!({
        id: "treelog-backup",
        mode: "readwrite",
      })) as DirHandle;
      await saveBackupDir(picked);
      setDir(picked);
      setPermission("granted");
      await save(picked);
    } catch {
      // 고르기를 취소하면 그대로 둔다.
    }
  }, [save]);

  const reconnect = useCallback(async () => {
    if (!dir) return;
    const state = (await dir.requestPermission?.({ mode: "readwrite" })) ?? "granted";
    setPermission(state);
    if (state === "granted") await save(dir);
  }, [dir, save]);

  const turnOff = useCallback(async () => {
    await clearBackupDir();
    setDir(null);
    setPermission(null);
    setSavedAt(null);
    setFailed(false);
  }, []);

  let status: BackupStatus;
  if (!supported) status = { kind: "unsupported" };
  else if (!dir) status = { kind: "off" };
  else if (permission !== "granted") status = { kind: "reconnect", folder: dir.name };
  else if (failed) status = { kind: "error", folder: dir.name };
  else status = { kind: "on", folder: dir.name, savedAt };

  return { status, choose, reconnect, turnOff };
}

export type AutoBackup = ReturnType<typeof useAutoBackup>;
