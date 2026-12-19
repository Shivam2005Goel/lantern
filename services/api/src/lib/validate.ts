// Spec 08: checks on what a coordinator types in. Each returns the cleaned fields, or the name of the first bad one.
type Result<T> = { ok: T } | { bad: string };
type Raw = Record<string, unknown>;

// A box around Delhi, to catch swapped or mistyped coordinates.
const inDelhi = (lat: unknown, lng: unknown) => typeof lat === "number" && typeof lng === "number" && lat >= 28.4 && lat <= 28.9 && lng >= 76.8 && lng <= 77.4;
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);
const isPhone = (v: unknown): v is string => typeof v === "string" && /^\+91\d{10}$/.test(v);
const GROUPS = ["men", "women", "family"];
const ROLES = ["caretaker", "volunteer", "coordinator"] as const;

export interface ShelterInput {
  name: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
  serves: string[];
  capacity: number;
  caretakerPhone: string;
}
export function shelterInput(b: Raw): Result<ShelterInput> {
  const name = text(b.name, 80);
  const area = text(b.area, 60);
  const address = text(b.address, 200);
  if (!name) return { bad: "name" };
  if (!area) return { bad: "area" };
  if (!address) return { bad: "address" };
  if (!inDelhi(b.lat, b.lng)) return { bad: "position" };
  if (!Array.isArray(b.serves) || b.serves.length === 0 || b.serves.some((g) => !GROUPS.includes(g))) return { bad: "serves" };
  if (!Number.isInteger(b.capacity) || (b.capacity as number) < 1 || (b.capacity as number) > 2000) return { bad: "capacity" };
  if (!isPhone(b.caretakerPhone)) return { bad: "caretakerPhone" };
  return { ok: { name, area, address, lat: b.lat as number, lng: b.lng as number, serves: [...new Set(b.serves as string[])], capacity: b.capacity as number, caretakerPhone: b.caretakerPhone } };
}

export function hotspotInput(b: Raw): Result<{ name: string; lat: number; lng: number; active: boolean }> {
  const name = text(b.name, 120);
  if (!name) return { bad: "name" };
  if (!inDelhi(b.lat, b.lng)) return { bad: "position" };
  if (typeof b.active !== "boolean") return { bad: "active" };
  return { ok: { name, lat: b.lat as number, lng: b.lng as number, active: b.active } };
}

/** Name, phone (empty = none) and, for caretakers, the shelter. */
export function personInput(b: Raw, role: string): Result<{ name: string; phone: string | null; shelterId: string | null }> {
  const name = text(b.name, 80);
  if (!name) return { bad: "name" };
  const phone = b.phone === undefined || b.phone === null || b.phone === "" ? null : b.phone;
  if (phone !== null && !isPhone(phone)) return { bad: "phone" };
  const shelterId = role === "caretaker" ? text(b.shelterId, 64) : null;
  if (role === "caretaker" && !shelterId) return { bad: "shelterId" };
  return { ok: { name, phone, shelterId } };
}

export function newUserInput(b: Raw): Result<{ username: string; role: (typeof ROLES)[number]; name: string; phone: string | null; shelterId: string | null }> {
  const username = typeof b.username === "string" ? b.username.trim().toLowerCase() : "";
  if (!/^[a-z0-9][a-z0-9._-]{2,30}$/.test(username)) return { bad: "username" };
  const role = ROLES.find((r) => r === b.role);
  if (!role) return { bad: "role" };
  const person = personInput(b, role);
  return "bad" in person ? person : { ok: { username, role, ...person.ok } };
}
