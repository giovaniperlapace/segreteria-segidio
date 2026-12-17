"use client";

import { ActionMessage, inputClass, SubmitButton, useArchiveAction } from "../archive-ui";
import { PasswordFields } from "../new-account-fields";
import { changePasswordAction } from "./actions";

export function PasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useArchiveAction(changePasswordAction);
  return (
    <form action={action} className="space-y-4">
      <h2 className="text-xl font-semibold text-[#1b3272]">Cambia password</h2>
      <input type="hidden" name="username" autoComplete="username" value={email} />
      <label className="block text-sm font-medium text-slate-700">
        Password attuale
        <input required type="password" autoComplete="current-password" name="currentPassword" className={inputClass} />
      </label>
      <PasswordFields key={state.status} />
      <SubmitButton pending={pending}>Cambia password</SubmitButton>
      <ActionMessage state={state} />
    </form>
  );
}
