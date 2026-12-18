// Offline queue for caretaker updates (spec 03): absolute values, only the latest unsent update is kept.
const KEY = "lantern.queue";

export interface Pending {
  shelterId: string;
  userId: string;
  freeBeds: number;
  openState: "open" | "full" | "closed";
  tappedAt: string;
  clientUpdateId: string;
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
const defaultStore = (): Store => localStorage;

export function readPending(store: Store = defaultStore()): Pending | null {
  try {
    return JSON.parse(store.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

/** A new tap replaces whatever was queued. */
export function setPending(p: Pending, store: Store = defaultStore()) {
  store.setItem(KEY, JSON.stringify(p));
}

/** Removes the queued update only if it is still the same one (a newer tap may have replaced it while sending). */
export function clearPending(clientUpdateId?: string, store: Store = defaultStore()) {
  if (clientUpdateId === undefined || readPending(store)?.clientUpdateId === clientUpdateId) store.removeItem(KEY);
}

/** 2xx: done. 400/403/404: will never succeed, so drop it. Anything else (5xx, 401 after refresh): keep trying. */
export function isFinal(status: number) {
  return (status >= 200 && status < 300) || status === 400 || status === 403 || status === 404;
}

let inFlight: Promise<Response | null> | null = null;

/** Sends the queued update once. Returns the response, or null if nothing was queued or the network failed. */
export function flush(send: (p: Pending) => Promise<Response>, store: Store = defaultStore()): Promise<Response | null> {
  inFlight ??= (async () => {
    const p = readPending(store);
    if (!p) return null;
    try {
      const res = await send(p);
      if (isFinal(res.status)) clearPending(p.clientUpdateId, store);
      return res;
    } catch {
      return null; // offline or the request failed: stays queued
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
