import { clearSession, getAccessToken, signOut as authSignOut } from "./auth";

const API = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "";

export type Role = "caretaker" | "volunteer" | "coordinator";
export interface Me {
  userId: string;
  role: Role;
  name: string;
  shelterId: string | null;
  lang: "hi" | "en";
}

export class SignedOutError extends Error {}
export class NoAccessError extends Error {}

/** Calls the API with the access token; on 401 refreshes once, then treats the user as signed out. */
export async function apiFetch(path: string, init: { method?: string; body?: string } = {}) {
  for (const force of [false, true]) {
    const token = await getAccessToken(force);
    if (!token) throw new SignedOutError();
    const res = await fetch(API + path, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
    if (res.status !== 401) return res;
  }
  clearSession();
  throw new SignedOutError();
}

const ME_KEY = "lantern.me";
let me: Promise<Me> | null = null;

/** The signed-in user, cached for the session (spec 02). Offline, the last copy kept on the phone (spec 03). */
export function getMe(): Promise<Me> {
  me ??= apiFetch("/me")
    .then(async (res) => {
      if (res.status === 403) throw new NoAccessError();
      if (!res.ok) throw new Error(`/me ${res.status}`);
      const m = (await res.json()) as Me;
      localStorage.setItem(ME_KEY, JSON.stringify(m));
      return m;
    })
    .catch((e) => {
      me = null;
      if (e instanceof SignedOutError || e instanceof NoAccessError) throw e;
      const cached = localStorage.getItem(ME_KEY);
      if (cached) return JSON.parse(cached) as Me;
      throw e;
    });
  return me;
}

export async function signOut() {
  me = null;
  localStorage.removeItem(ME_KEY);
  await authSignOut();
}
