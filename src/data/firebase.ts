import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  deleteUser,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const env = import.meta.env;

/**
 * 파이어베이스 설정(.env.local)이 있으면 노트를 클라우드(Firestore)에 저장한다.
 * 어디서든 같은 노트를 보려고 쓴다. 시험용 모드(--mode test, vitest)는 쓰지 않는다.
 */
export const CLOUD = env.MODE !== "test" && Boolean(env.VITE_FIREBASE_API_KEY);

function app() {
  if (getApps().length) return getApp();
  return initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  });
}

export const auth = () => getAuth(app());
export const firestore = () => getFirestore(app());

let account: string | null = null;

/**
 * 이 창에서 쓸 계정을 정한다. 다른 탭에서 다른 계정으로 로그인해도 이 창의 노트가
 * 그 계정에 저장되지 않게, 한 번 정하면 바꾸지 않는다.
 */
export function pinAccount(id: string) {
  account = id;
}

/** 이 창의 계정 id. 클라우드 저장은 로그인한 뒤에만 부른다. */
export function uid(): string {
  if (!account) throw new Error("not signed in");
  return account;
}

export const signIn = () => signInWithPopup(auth(), new GoogleAuthProvider());
export const signOut = () => firebaseSignOut(auth());
/** 이 창에서 연 계정. 다른 탭에서 계정을 바꿨으면 엉뚱한 계정을 건드리지 않게 막는다. */
function currentUser(): User {
  const user = auth().currentUser;
  if (!user || user.uid !== uid()) throw new Error("account changed");
  return user;
}

/** 사이드바에 보여 줄 로그인한 계정의 이메일 */
export const accountEmail = () => auth().currentUser?.email ?? "";

/** 계정을 만든 때(가입일). 계정 메뉴에 보여 준다. */
export const accountCreated = () => auth().currentUser?.metadata.creationTime ?? "";

/** 탈퇴하기 전에 본인인지 다시 확인한다. 다른 구글 계정을 고르면 실패한다. */
export async function confirmIdentity() {
  await reauthenticateWithPopup(currentUser(), new GoogleAuthProvider());
}

/** 로그인 계정 정보(이메일, 이름, 사진)를 지운다. 성공하면 로그아웃된다. */
export const deleteLogin = () => deleteUser(currentUser());

export const watchUser = (fn: (user: User | null) => void) => onAuthStateChanged(auth(), fn);
