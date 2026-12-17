import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { NewAccess } from "./password";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { sendAccountLink } from "@/lib/email/account-link";

export function appOrigin() {
  const origin = process.env.APP_URL?.trim() ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "");
  const url = new URL(origin);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("Invalid APP_URL");
  }
  return url.origin;
}

type Method = "legacy" | "pending" | "setting_password" | "password" | "google";
type Account = { id: string; email: string; method: Method };

export async function activeAccount(field: "email" | "id", value: string): Promise<Account | null> {
  const service = createSupabaseServiceClient();
  const { data, error } = await service.from("profiles")
    .select("id,email,account_access(method)")
    .eq(field, value).eq("active", true).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const access = Array.isArray(data.account_access) ? data.account_access[0] : data.account_access;
  return { id: data.id, email: data.email.toLowerCase(), method: access?.method ?? "legacy" };
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

async function ensureLegacyRow(account: Account) {
  if (account.method !== "legacy") return;
  const { error } = await createSupabaseServiceClient().from("account_access")
    .upsert({ profile_id: account.id, method: "legacy" }, { ignoreDuplicates: true });
  if (error) throw error;
}

export async function issueLink(account: Account, managerInvite = false) {
  const recovery = account.method === "password";
  if (account.method === "google" || (managerInvite && recovery)) return false;
  await ensureLegacyRow(account);
  const token = randomBytes(32).toString("base64url");
  // The fragment never reaches HTTP access logs or a mail scanner's GET request.
  const url = new URL(recovery ? "/login?mode=reset" : "/login?mode=activate", appOrigin());
  url.hash = token;
  const now = Date.now();
  const { data, error } = await createSupabaseServiceClient().from("account_access")
    .update({
      // An interrupted first setup can be retried after the cooldown.
      method: account.method === "setting_password" ? "pending" : account.method,
      link_digest: digest(token),
      expires_at: new Date(now + (recovery ? 1 : 24) * 3600000).toISOString(),
      sent_at: new Date(now).toISOString(),
    })
    .eq("profile_id", account.id).eq("method", account.method)
    .lt("sent_at", new Date(now - 60000).toISOString())
    .select("profile_id").maybeSingle();
  if (error) throw error;
  if (!data) return false;
  await sendAccountLink(account.email, url.href, recovery);
  return true;
}

export async function inviteUser(profileId: string) {
  try {
    const account = await activeAccount("id", profileId);
    if (account && await issueLink(account, true)) {
      return { status: "success" as const, message: `Invito inviato a ${account.email}.` };
    }
    return { status: "error" as const, message: "Invito non disponibile. Controlla lo stato dell’account o riprova tra un minuto." };
  } catch {
    return { status: "error" as const, message: "Invio non confermato. Puoi riprovare tra un minuto da Utenti e ruoli." };
  }
}

export async function linkedAccount(token: string) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const { data, error } = await createSupabaseServiceClient().from("account_access")
    .select("profile_id,method").eq("link_digest", digest(token))
    .gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error) throw error;
  if (!data || data.method === "google") return null;
  const account = await activeAccount("id", data.profile_id);
  return account?.method === data.method ? account : null;
}

// A conditional write serializes password setup, Google activation and resends.
async function claim(account: Account, method: "password" | "google", token: string) {
  await ensureLegacyRow(account);
  const setting = method === "password" && account.method !== "password";
  let query = createSupabaseServiceClient().from("account_access")
    .update({
      method: setting ? "setting_password" : method,
      link_digest: null,
      expires_at: null,
      sent_at: setting ? new Date().toISOString() : "-infinity",
    })
    .eq("profile_id", account.id).eq("method", account.method);
  if (token) {
    query = query.eq("link_digest", digest(token)).gt("expires_at", new Date().toISOString());
  } else if (method === "password") {
    // Admin setup is only for a newly created account with no invitation in flight.
    if (account.method !== "pending") return false;
    query = query.is("link_digest", null);
  }
  const { data, error } = await query.select("profile_id").maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function setAccountPassword(token: string, password: string) {
  const account = await linkedAccount(token);
  return account && writePassword(account, password, token);
}

export async function initializeAccess(profileId: string, email: string, access: NewAccess) {
  if (access.mode === "invite") return inviteUser(profileId);
  try {
    const account = await activeAccount("id", profileId);
    if (account?.method === "pending" && account.email === email &&
        await writePassword(account, access.password, "")) {
      return { status: "success" as const, message: "Password impostata. Comunicala direttamente all’utente. Nessuna email inviata." };
    }
  } catch {
    // Never log credentials or automatically switch to email on failure.
  }
  return { status: "error" as const, message: "Impostazione della password non confermata. Controlla lo stato in Utenti e ruoli. Se necessario, puoi inviare un invito tra un minuto." };
}

async function writePassword(account: Account, password: string, token: string) {
  const { admin } = createSupabaseServiceClient().auth;
  const { data: { user }, error } = await admin.getUserById(account.id);
  if (error || user?.email?.toLowerCase() !== account.email) return null;
  if (!await claim(account, "password", token)) return null;
  const result = await admin.updateUserById(account.id, { password });
  if (result.error) throw result.error;
  if (account.method !== "password") {
    const { error } = await createSupabaseServiceClient().from("account_access")
      .update({ method: "password", sent_at: "-infinity" })
      .eq("profile_id", account.id).eq("method", "setting_password")
      .select("profile_id").single();
    if (error) throw error;
  }
  return account;
}

export async function acceptGoogle(user: User, token: string) {
  const email = user.email?.toLowerCase();
  if (!email || !user.identities?.some(identity =>
    identity.provider === "google" && identity.identity_data?.email_verified === true &&
    identity.identity_data.email?.toLowerCase() === email
  )) return false;
  const account = token ? await linkedAccount(token) : await activeAccount("id", user.id);
  if (!account || account.id !== user.id || account.email !== email) return false;
  if (account.method === "setting_password") return false;
  if (account.method === "password" || account.method === "google") return !token;
  return claim(account, "google", token);
}

export async function googleEnabled() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  try {
    const response = await fetch(new URL("/auth/v1/settings", url), {
      headers: { apikey: key }, next: { revalidate: 60 }, signal: AbortSignal.timeout(3000),
    });
    return response.ok && (await response.json()).external?.google === true;
  } catch {
    return false;
  }
}
