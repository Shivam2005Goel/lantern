import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";

export type Role = "caretaker" | "volunteer" | "coordinator";
const ROLES: readonly string[] = ["caretaker", "volunteer", "coordinator"];

export interface UserRow {
  userId: string;
  role: Role;
  name: string;
  shelterId?: string;
  lang?: "hi" | "en";
}

type Event = Pick<APIGatewayProxyEventV2WithJWTAuthorizer, "requestContext">;

/** HTTP API passes `cognito:groups` to Lambda as a string like "[caretaker]", not an array. */
export function rolesFrom(event: Event): Role[] {
  const raw: unknown = event.requestContext.authorizer?.jwt?.claims?.["cognito:groups"];
  const list = Array.isArray(raw)
    ? raw.map(String)
    : typeof raw === "string"
      ? raw.replace(/^\[|\]$/g, "").split(/[\s,]+/)
      : [];
  return list.filter((g): g is Role => ROLES.includes(g));
}

/** Exactly one group per user (spec 02); anything else is treated as no role. */
export function roleOf(event: Event): Role | null {
  const roles = rolesFrom(event);
  return roles.length === 1 ? roles[0] : null;
}

export function subOf(event: Event): string | null {
  const sub = event.requestContext.authorizer?.jwt?.claims?.sub;
  return typeof sub === "string" && sub ? sub : null;
}

/** Coordinator: any shelter. Caretaker: only users.shelterId. Token role must match users.role. */
export function canWriteShelter(role: Role | null, user: UserRow | undefined, shelterId: string | undefined): boolean {
  if (!role || !user || !shelterId || user.role !== role) return false;
  if (role === "coordinator") return true;
  return role === "caretaker" && !!user.shelterId && user.shelterId === shelterId;
}

export function json(statusCode: number, body: unknown) {
  return { statusCode, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}
