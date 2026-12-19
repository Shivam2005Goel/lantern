import { randomInt } from "node:crypto";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import {
  AdminAddUserToGroupCommand,
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminSetUserPasswordCommand,
  AdminUserGlobalSignOutCommand,
  CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { bodyOf, json, type Role } from "./lib/auth";
import { newUserInput, personInput } from "./lib/validate";
import { coordinatorId, scanAll, type ApiEvent } from "./manage";
import type { Send } from "./shelters";

/** The few Cognito admin calls used here; tests pass a fake. */
export interface Accounts {
  create(username: string): Promise<string>; // returns the sub
  setPassword(username: string, password: string): Promise<unknown>;
  addToGroup(username: string, role: Role): Promise<unknown>;
  enable(username: string): Promise<unknown>;
  disable(username: string): Promise<unknown>;
  signOut(username: string): Promise<unknown>;
  remove(username: string): Promise<unknown>;
}

interface StoredUser {
  userId: string;
  username: string;
  name: string;
  role: Role | "disabled";
  formerRole?: Role;
  shelterId?: string;
  phone?: string;
  demo?: boolean;
}

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const idp = new CognitoIdentityProviderClient({});

function cognito(UserPoolId: string): Accounts {
  return {
    async create(Username) {
      const r = await idp.send(new AdminCreateUserCommand({ UserPoolId, Username, MessageAction: "SUPPRESS" }));
      return r.User!.Attributes!.find((a) => a.Name === "sub")!.Value!;
    },
    setPassword: (Username, Password) => idp.send(new AdminSetUserPasswordCommand({ UserPoolId, Username, Password, Permanent: true })),
    addToGroup: (Username, GroupName) => idp.send(new AdminAddUserToGroupCommand({ UserPoolId, Username, GroupName })),
    enable: (Username) => idp.send(new AdminEnableUserCommand({ UserPoolId, Username })),
    disable: (Username) => idp.send(new AdminDisableUserCommand({ UserPoolId, Username })),
    signOut: (Username) => idp.send(new AdminUserGlobalSignOutCommand({ UserPoolId, Username })),
    remove: (Username) => idp.send(new AdminDeleteUserCommand({ UserPoolId, Username })),
  };
}

export const handler = (event: APIGatewayProxyEventV2WithJWTAuthorizer) =>
  users(event, (cmd) => db.send(cmd as never) as ReturnType<Send>, cognito(process.env.USER_POOL_ID!), { users: process.env.USERS_TABLE!, shelters: process.env.SHELTERS_TABLE! });

/** 4 letters, 4 digits, 4 letters, with no look-alikes: easy to read out over the phone and type. Never stored or logged. */
export function newPassword(): string {
  const pick = (from: string) => Array.from({ length: 4 }, () => from[randomInt(from.length)]).join("");
  return `${pick("abcdefghjkmnpqrstuvwxyz")}-${pick("23456789")}-${pick("abcdefghjkmnpqrstuvwxyz")}`;
}

/** Spec 08 accounts, coordinators only: list, add, edit or switch on/off, reset password. */
export async function users(event: ApiEvent, send: Send, accounts: Accounts, tables: { users: string; shelters: string }) {
  const me = await coordinatorId(event, send, tables.users);
  if (!me) return json(403, { error: "coordinators_only" });

  if (event.routeKey === "GET /users") {
    const rows = (await scanAll(send, tables.users)) as unknown as StoredUser[];
    const list = rows.map((u) => ({
      userId: u.userId,
      username: u.username,
      name: u.name,
      role: u.role === "disabled" ? u.formerRole : u.role,
      active: u.role !== "disabled",
      shelterId: u.shelterId ?? null,
      phone: u.phone ?? null,
      demo: u.demo === true,
      me: u.userId === me,
    }));
    return json(200, { users: list.sort((a, b) => a.name.localeCompare(b.name)) });
  }

  const shelterExists = async (shelterId: string | null) => !shelterId || !!(await send(new GetCommand({ TableName: tables.shelters, Key: { shelterId } }))).Item;

  if (event.routeKey === "POST /users") {
    const body = bodyOf(event);
    const input = body ? newUserInput(body) : { bad: "json" };
    if ("bad" in input) return json(400, { error: "invalid", field: input.bad });
    const { username, role, name, phone, shelterId } = input.ok;
    if (!(await shelterExists(shelterId))) return json(400, { error: "invalid", field: "shelterId" });

    let userId: string;
    try {
      userId = await accounts.create(username);
    } catch (e) {
      if ((e as Error).name === "UsernameExistsException") return json(409, { error: "username_taken", field: "username" });
      throw e;
    }
    const password = newPassword();
    try {
      await accounts.setPassword(username, password);
      await accounts.addToGroup(username, role);
      await send(new PutCommand({ TableName: tables.users, Item: { userId, username, role, name, lang: "hi", ...(phone ? { phone } : {}), ...(shelterId ? { shelterId } : {}) } }));
    } catch (e) {
      await accounts.remove(username); // no half-made accounts
      throw e;
    }
    return json(201, { userId, username, password });
  }

  const userId = event.pathParameters?.userId;
  const user = userId ? ((await send(new GetCommand({ TableName: tables.users, Key: { userId } }))).Item as unknown as StoredUser | undefined) : undefined;
  if (!user) return json(404, { error: "unknown_user" });
  // Nobody can lock themselves (and so the network) out.
  if (user.userId === me) return json(409, { error: "own_account" });

  if (event.routeKey === "POST /users/{userId}/password") {
    const password = newPassword();
    await accounts.setPassword(user.username, password);
    await accounts.signOut(user.username);
    return json(200, { username: user.username, password });
  }

  // PUT /users/{userId}
  const role = user.role === "disabled" ? user.formerRole! : user.role;
  const body = bodyOf(event);
  const input = body ? personInput(body, role) : { bad: "json" };
  if ("bad" in input) return json(400, { error: "invalid", field: input.bad });
  const active = body!.active;
  if (typeof active !== "boolean") return json(400, { error: "invalid", field: "active" });
  const { name, phone, shelterId } = input.ok;
  if (!(await shelterExists(shelterId))) return json(400, { error: "invalid", field: "shelterId" });

  const save = () => {
    const set = ["#n = :n", "#r = :r", ...(active ? [] : ["formerRole = :f"]), ...(phone ? ["phone = :p"] : []), ...(shelterId ? ["shelterId = :s"] : [])];
    const remove = [...(active ? ["formerRole"] : []), ...(phone ? [] : ["phone"])];
    return send(
      new UpdateCommand({
        TableName: tables.users,
        Key: { userId },
        UpdateExpression: `SET ${set.join(", ")}${remove.length ? ` REMOVE ${remove.join(", ")}` : ""}`,
        ConditionExpression: "attribute_exists(userId)",
        ExpressionAttributeNames: { "#n": "name", "#r": "role" },
        ExpressionAttributeValues: { ":n": name, ":r": active ? role : "disabled", ...(active ? {} : { ":f": role }), ...(phone ? { ":p": phone } : {}), ...(shelterId ? { ":s": shelterId } : {}) },
      }),
    );
  };
  // Each order fails safe: the row blocks every write first when switching off, and opens last when switching on.
  if (active) {
    if (user.role === "disabled") await accounts.enable(user.username);
    await save();
  } else {
    await save();
    await accounts.disable(user.username);
    await accounts.signOut(user.username);
  }
  return json(200, { userId });
}
