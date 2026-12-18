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

let me: Promise<Me> | null = null;

/** The signed-in user, cached for the session (spec 02). */
export function getMe(): Promise<Me> {
  me ??= apiFetch("/me")
    .then(async (res) => {
      if (res.status === 403) throw new NoAccessError();
      if (!res.ok) throw new Error(`/me ${res.status}`);
      return (await res.json()) as Me;
    })
    .catch((e) => {
      me = null;
      throw e;
    });
  return me;
}

export async function signOut() {
  me = null;
  await authSignOut();
}
