"use server";

import { activeAccount } from "@/lib/auth/account";
import { passwordError } from "@/lib/auth/password";
import { requireProfile } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

type Result = { status: "idle" | "error" | "success"; message: string };

export async function changePasswordAction(_state: Result, form: FormData): Promise<Result> {
  const profile = await requireProfile();
  const current = String(form.get("currentPassword") ?? "");
  const password = String(form.get("password") ?? "");
  const validation = passwordError(password, form.get("confirm"));
  if (validation) return { status: "error", message: validation };
  if (!current) return { status: "error", message: "Inserisci la password attuale." };
  if (current === password) return { status: "error", message: "Scegli una password diversa da quella attuale." };

  const failed: Result = { status: "error", message: "Cambio password non confermato. Riprova tra poco." };
  try {
    const account = await activeAccount("id", profile.id);
    if (account?.method !== "password" || account.email !== profile.email?.toLowerCase()) {
      return { status: "error", message: "Cambio password non disponibile per questo account." };
    }

    // Verify the current password without replacing the browser's session.
    const verifier = await createSupabaseServerClient({ isolateLogin: true });
    const { data, error } = await verifier.auth.signInWithPassword({ email: account.email, password: current });
    if (error) return error.code === "invalid_credentials"
      ? { status: "error", message: "La password attuale non è corretta." } : failed;
    const service = createSupabaseServiceClient();
    const logout = await service.auth.admin.signOut(data.session.access_token, "local");
    if (logout.error || data.user.id !== profile.id) return failed;

    // Discard outstanding recovery links before updating this session's own user.
    const cleared = await service.from("account_access")
      .update({ link_digest: null, expires_at: null, sent_at: "-infinity" })
      .eq("profile_id", profile.id).eq("method", "password").select("profile_id").single();
    if (cleared.error) return failed;
    const client = await createSupabaseServerClient();
    const updated = await client.auth.updateUser({ password, current_password: current });
    if (updated.error) return failed;
    return { status: "success", message: "Password aggiornata. Al prossimo accesso usa la nuova password." };
  } catch {
    return failed;
  }
}
