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

export const BUSY_EVENT = "lantern:busy";
const isBusy = (status: number) => status === 429 || status >= 500;

/** Calls the API with the access token; on 401 refreshes once, then treats the user as signed out. A busy server (spec 12) gets one more try for reads, and a notice on screen. */
export async function apiFetch(path: string, init: { method?: string; body?: string } = {}) {
  for (const force of [false, true]) {
    const token = await getAccessToken(force);
    if (!token) throw new SignedOutError();
    const send = () => fetch(API + path, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" } });
    let res = await send();
    if (isBusy(res.status) && !init.method) {
      // Spread out, so many phones don't all come back at once.
      await new Promise((r) => setTimeout(r, 500 + Math.random() * 1500));
      res = await send();
    }
    window.dispatchEvent(new CustomEvent(BUSY_EVENT, { detail: isBusy(res.status) }));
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
