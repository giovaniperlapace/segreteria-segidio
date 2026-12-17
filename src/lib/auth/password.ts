import "server-only";

export function passwordError(password: string, confirm: FormDataEntryValue | null) {
  if (password.length < 12 || Buffer.byteLength(password) > 72 || !password.trim()) {
    return "Usa almeno 12 caratteri e al massimo 72 byte. Le lettere accentate possono occupare più byte.";
  }
  if (password !== confirm) return "Le password non coincidono.";
  return null;
}

export type NewAccess = { mode: "invite" } | { mode: "password"; password: string };

export function parseNewAccess(form: FormData): NewAccess | { error: string } {
  const mode = form.get("accessMode");
  if (mode === "invite") return { mode };
  if (mode !== "password") return { error: "Scegli come attivare l’account." };
  const password = String(form.get("password") ?? "");
  const error = passwordError(password, form.get("confirm"));
  return error ? { error } : { mode, password };
}
