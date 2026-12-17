"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { activeAccount, appOrigin, googleEnabled, issueLink, linkedAccount, setAccountPassword } from "@/lib/auth/account";
import { createSupabaseServerClient, publishLogin } from "@/lib/supabase/server";

const invalid = "Email o password errata, oppure accesso non abilitato.";
const expired = "Link scaduto o già utilizzato. Richiedi un nuovo link.";
const failed = "Operazione non riuscita. Riprova tra poco.";

async function startGoogle(token: string) {
  if (token) {
    const account = await linkedAccount(token);
    if (!account || account.method === "password") return null;
  }
  const client = await createSupabaseServerClient();
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${appOrigin()}/auth/callback`,
      queryParams: { prompt: "select_account" },
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) return null;
  (await cookies()).set("segidio-google", token || "login", {
    path: "/auth/callback", sameSite: "lax", httpOnly: true,
    secure: appOrigin().startsWith("https:"), maxAge: 600,
  });
  return data.url;
}

export async function loginAction(_state: string, form: FormData) {
  if (!(await headers()).get("origin")) return failed;
  const intent = form.get("intent");
  const token = String(form.get("token") ?? "");
  let email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  let destination = "/dashboard";
  try {
    if (intent === "request") {
      // Same response for unknown, inactive, Google-only and rate-limited accounts.
      try {
        if (email && email.length <= 254) {
          const account = await activeAccount("email", email);
          if (account) await issueLink(account);
        }
      } catch {
        console.error("Invio link account non confermato.");
      }
      destination = "/login?status=sent";
    } else if (intent === "google") {
      if (!await googleEnabled()) return "Accesso Google al momento non disponibile.";
      const url = await startGoogle(token);
      if (!url) return token ? expired : failed;
      destination = url;
    } else {
      if (intent === "setup") {
        if (password.length < 12 || Buffer.byteLength(password) > 72 || !password.trim()) {
          return "Usa almeno 12 caratteri e al massimo 72 byte. Le lettere accentate possono occupare più byte.";
        }
        if (password !== form.get("confirm")) return "Le password non coincidono.";
        const account = await setAccountPassword(token, password);
        if (!account) return expired;
        email = account.email;
      } else if (intent !== "login" || !email || !password || email.length > 254) {
        return invalid;
      }
      const client = await createSupabaseServerClient({ isolateLogin: true });
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) return intent === "setup" ? "Password salvata. Torna al login per accedere." : invalid;
      const account = await activeAccount("id", data.user.id);
      if (account?.method !== "password" || account.email !== email) return invalid;
      if (!await publishLogin(data.session)) return failed;
    }
  } catch {
    return intent === "setup" ? "Impossibile completare l’accesso. Richiedi un nuovo link e riprova." : failed;
  }
  redirect(destination);
}
