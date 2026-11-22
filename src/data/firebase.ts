import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { READ_ONLY } from "../config";

const env = import.meta.env;

/**
 * 파이어베이스 설정(.env.local)이 있으면 노트를 클라우드(Firestore)에 저장한다.
 * 어디서든 같은 노트를 보려고 쓴다. 공개 빌드와 시험용 모드(--mode test, vitest)는 쓰지 않는다.
 */
export const CLOUD = !READ_ONLY && env.MODE !== "test" && Boolean(env.VITE_FIREBASE_API_KEY);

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

/** 로그인한 사람의 id. 클라우드 저장은 로그인한 뒤에만 부른다. */
export function uid(): string {
  const user = auth().currentUser;
  if (!user) throw new Error("not signed in");
  return user.uid;
}

export const signIn = () => signInWithPopup(auth(), new GoogleAuthProvider());
export const signOut = () => firebaseSignOut(auth());
export const watchUser = (fn: (user: User | null) => void) => onAuthStateChanged(auth(), fn);
