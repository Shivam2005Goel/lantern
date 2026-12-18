// Talks to Cognito directly with fetch (spec 02: no Amplify or SDK dependency).
const REGION = "ap-south-1";
const CLIENT_ID = process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID ?? "";
const KEY = "lantern.auth";
const REFRESH_EARLY_MS = 5 * 60 * 1000;

interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export class AuthError extends Error {
  constructor(public code: "wrong_credentials" | "offline" | "unknown") {
    super(code);
  }
}

async function cognito(target: string, body: object) {
  let res: Response;
  try {
    res = await fetch(`https://cognito-idp.${REGION}.amazonaws.com/`, {
      method: "POST",
      headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": `AWSCognitoIdentityProviderService.${target}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError("offline");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(data.__type === "NotAuthorizedException" ? "wrong_credentials" : "unknown");
  return data;
}

function read(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

function save(s: Session) {
  // localStorage (spec 02, decision 3) so the offline queue can send after a restart.
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function hasSession() {
  return read() !== null;
}

export function clearSession() {
  localStorage.removeItem(KEY);
}

export async function signIn(username: string, password: string) {
  const r = await cognito("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    ClientId: CLIENT_ID,
    AuthParameters: { USERNAME: username.trim(), PASSWORD: password },
  });
  // Accounts get permanent passwords, so a challenge (e.g. NEW_PASSWORD_REQUIRED) is unexpected.
  const a = r.AuthenticationResult;
  if (!a) throw new AuthError("unknown");
  save({ accessToken: a.AccessToken, refreshToken: a.RefreshToken, expiresAt: Date.now() + a.ExpiresIn * 1000 });
}

let refreshing: Promise<string | null> | null = null;

/** A valid access token, refreshed when it is within 5 minutes of expiry; null when signed out. */
export async function getAccessToken(force = false): Promise<string | null> {
  const s = read();
  if (!s) return null;
  if (!force && s.expiresAt - Date.now() > REFRESH_EARLY_MS) return s.accessToken;
  // .finally on the promise so it can't run before the assignment (see lib/queue.ts flush).
  refreshing ??= refresh(s).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function refresh(s: Session): Promise<string | null> {
  try {
    const r = await cognito("InitiateAuth", { AuthFlow: "REFRESH_TOKEN_AUTH", ClientId: CLIENT_ID, AuthParameters: { REFRESH_TOKEN: s.refreshToken } });
    const a = r.AuthenticationResult;
    save({ ...s, accessToken: a.AccessToken, expiresAt: Date.now() + a.ExpiresIn * 1000 });
    return a.AccessToken as string;
  } catch (e) {
    // Refresh token expired or revoked: signed out. Offline: keep the session and let the caller retry.
    if (e instanceof AuthError && e.code === "wrong_credentials") {
      clearSession();
      return null;
    }
    throw e;
  }
}

export async function signOut() {
  const s = read();
  clearSession();
  // Best effort: revoke the refresh token so a copied session stops working.
  if (s) await cognito("RevokeToken", { ClientId: CLIENT_ID, Token: s.refreshToken }).catch(() => {});
}
