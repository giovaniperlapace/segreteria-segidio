"use client";

import {
  Fragment,
  startTransition,
  useActionState,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { NewAccountFields } from "../new-account-fields";
import { INTERACTION_FINISHED_EVENT } from "@/app/pending-interaction-feedback";
import {
  createUserAction,
  resendInviteAction,
  updateUserAction,
  type UserActionState,
} from "./actions";

const INITIAL_STATE: UserActionState = { status: "idle", message: "" };

type ManagedUser = {
  id: string;
  method: "legacy" | "pending" | "setting_password" | "password" | "google";
  first_name: string;
  last_name: string;
  email: string;
  role: "manager" | "authorizer";
  active: boolean;
  receives_response_notifications: boolean;
};

type SortKey =
  | "first_name"
  | "last_name"
  | "email"
  | "role"
  | "active"
  | "receives_response_notifications";
type SortDirection = "asc" | "desc";

function ActionMessage({ state }: { state: UserActionState }) {
  useEffect(() => {
    if (state.status === "idle") return;
    window.dispatchEvent(new Event(INTERACTION_FINISHED_EVENT));
  }, [state.message, state.status]);

  if (state.status === "idle") return null;

  return (
    <p
      className={`rounded-xl border px-4 py-3 text-sm ${
        state.status === "error"
          ? "border-red-200 bg-red-50 text-red-700"
          : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {state.message}
    </p>
  );
}

function SubmitButton({
  pending,
  children,
  formId,
  iconOnly = false,
}: {
  pending: boolean;
  children: React.ReactNode;
  formId?: string;
  iconOnly?: boolean;
}) {
  if (iconOnly) {
    return (
      <button
        type="submit"
        form={formId}
        disabled={pending}
        aria-label={pending ? "Salvataggio in corso" : "Salva modifiche"}
        title={pending ? "Salvataggio in corso" : "Salva modifiche"}
        className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#1b3272] text-white transition hover:bg-[#263f86] disabled:cursor-wait disabled:opacity-60"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="h-5 w-5"
        >
          <path d="M5 3h12l2 2v16H5z" />
          <path d="M8 3v6h8V3M8 21v-7h8v7" />
        </svg>
      </button>
    );
  }

  return (
    <button
      type="submit"
      form={formId}
      disabled={pending}
      className="rounded-xl bg-[#1b3272] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#263f86] disabled:cursor-wait disabled:opacity-60"
    >
      {pending ? "Salvataggio..." : children}
    </button>
  );
}

function CreateUserForm() {
  const [role, setRole] = useState<ManagedUser["role"]>("authorizer");
  const [receivesResponseNotifications, setReceivesResponseNotifications] = useState(false);
  const [creation, setCreation] = useState(0);
  const [state, action, pending] = useActionState(async (previous: UserActionState, data: FormData) => {
    const result = await createUserAction(previous, data);
    if (result.status === "success") {
      setRole("authorizer");
      setReceivesResponseNotifications(false);
      setCreation(value => value + 1);
    }
    return result;
  }, INITIAL_STATE);

  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 md:grid-cols-4">
        <label className="block text-sm font-medium text-slate-700">
          Nome
          <input
            required
            name="firstName"
            autoComplete="given-name"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Cognome
          <input
            required
            name="lastName"
            autoComplete="family-name"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Email
          <input
            required
            name="email"
            type="email"
            autoComplete="email"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5"
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Ruolo
          <select
            name="role"
            value={role}
            onChange={(event) => {
              const nextRole = event.target.value as ManagedUser["role"];
              setRole(nextRole);
              if (nextRole !== "manager") setReceivesResponseNotifications(false);
            }}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5"
          >
            <option value="authorizer">Autorizzatore</option>
            <option value="manager">Manager</option>
          </select>
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          name="receivesResponseNotifications"
          type="checkbox"
          checked={receivesResponseNotifications}
          disabled={role !== "manager"}
          onChange={(event) => setReceivesResponseNotifications(event.target.checked)}
          className="mt-0.5 h-4 w-4 accent-[#1b3272] disabled:opacity-50"
        />
        <span>
          Riceve le notifiche delle risposte agli inviti
          {role !== "manager" ? " (disponibile solo per i manager)" : ""}
        </span>
      </label>
      <NewAccountFields key={creation} pending={pending} />
      <ActionMessage state={state} />
    </form>
  );
}

function UserEditor({
  user,
  isCurrentUser,
}: {
  user: ManagedUser;
  isCurrentUser: boolean;
}) {
  const [role, setRole] = useState(user.role);
  const [receivesResponseNotifications, setReceivesResponseNotifications] = useState(
    user.receives_response_notifications,
  );
  const [state, action, pending] = useActionState(updateUserAction, INITIAL_STATE);
  const [invitation, resend, sending] = useActionState(resendInviteAction, INITIAL_STATE);
  const formId = `user-${user.id}`;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    startTransition(() => {
      action(formData);
    });
  }

  return (
    <Fragment>
      <tr className="border-t border-slate-200 align-top">
        <td className="px-4 py-3">
          <form id={formId} onSubmit={handleSubmit}>
            <input type="hidden" name="profileId" value={user.id} />
          </form>
          <input
            required
            form={formId}
            name="firstName"
            defaultValue={user.first_name}
            aria-label={`Nome di ${user.first_name} ${user.last_name}`}
            className="min-w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:border-[#d43c2f] focus:outline-none focus:ring-2 focus:ring-[#d43c2f]/20"
          />
          {isCurrentUser ? (
            <span className="ml-2 text-xs font-semibold text-[#d43c2f]">Tu</span>
          ) : null}
        </td>
        <td className="px-4 py-3">
          <input
            required
            form={formId}
            name="lastName"
            defaultValue={user.last_name}
            aria-label={`Cognome di ${user.first_name} ${user.last_name}`}
            className="min-w-32 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:border-[#d43c2f] focus:outline-none focus:ring-2 focus:ring-[#d43c2f]/20"
          />
        </td>
        <td className="px-4 py-3 text-slate-600">
          {user.email}
          {user.method === "google" || user.method === "password" ? (
            <p className="mt-1 text-xs">{user.method === "google" ? "Solo Google" : "Password impostata"}</p>
          ) : user.active && (
            <form action={resend} className="mt-1">
              <input type="hidden" name="profileId" value={user.id} />
              <button disabled={sending} className="text-xs font-semibold text-[#1b3272] hover:underline disabled:opacity-60">
                {sending ? "Invio…" : user.method === "pending" ? "Reinvia invito" : "Invia invito"}
              </button>
              <ActionMessage state={invitation} />
            </form>
          )}
        </td>
        <td className="px-4 py-3">
          <select
            form={formId}
            name="role"
            value={role}
            onChange={(event) => {
              const nextRole = event.target.value as ManagedUser["role"];
              setRole(nextRole);
              if (nextRole !== "manager") setReceivesResponseNotifications(false);
            }}
            aria-label={`Ruolo di ${user.first_name} ${user.last_name}`}
            className="min-w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:border-[#d43c2f] focus:outline-none focus:ring-2 focus:ring-[#d43c2f]/20"
          >
            <option value="authorizer">Autorizzatore</option>
            <option value="manager">Manager</option>
          </select>
        </td>
        <td className="px-4 py-3">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              form={formId}
              name="receivesResponseNotifications"
              type="checkbox"
              checked={receivesResponseNotifications}
              disabled={role !== "manager"}
              onChange={(event) => setReceivesResponseNotifications(event.target.checked)}
              aria-label={`Notifiche risposte inviti per ${user.first_name} ${user.last_name}`}
              className="h-4 w-4 accent-[#1b3272] disabled:opacity-40"
            />
            <span className="sr-only">Riceve notifiche risposte inviti</span>
          </label>
        </td>
        <td className="px-4 py-3">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              form={formId}
              name="active"
              type="checkbox"
              defaultChecked={user.active}
              className="h-4 w-4 accent-[#1b3272]"
            />
            <span className="sr-only">Utente attivo</span>
          </label>
        </td>
        <td className="px-4 py-3">
          <SubmitButton pending={pending} formId={formId} iconOnly>
            Salva
          </SubmitButton>
        </td>
      </tr>
      {state.status !== "idle" ? (
        <tr className="border-t border-slate-100">
          <td colSpan={7} className="px-4 py-2">
            <ActionMessage state={state} />
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}

export function UserManagement({
  users,
  currentProfileId,
}: {
  users: ManagedUser[];
  currentProfileId: string;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey>("last_name");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const deferredSearchTerm = useDeferredValue(searchTerm);

  const filteredUsers = useMemo(() => {
    const term = deferredSearchTerm.trim().toLowerCase();
    const direction = sortDirection === "asc" ? 1 : -1;

    return users
      .filter((user) => {
        const matchesSearch =
          !term ||
          user.first_name.toLowerCase().includes(term) ||
          user.last_name.toLowerCase().includes(term) ||
          `${user.first_name} ${user.last_name}`.toLowerCase().includes(term) ||
          user.email.toLowerCase().includes(term) ||
          (user.role === "authorizer" ? "autorizzatore" : "manager").includes(term);
        const matchesRole = roleFilter === "all" || user.role === roleFilter;
        const matchesStatus =
          statusFilter === "all" ||
          (statusFilter === "active" ? user.active : !user.active);

        return matchesSearch && matchesRole && matchesStatus;
      })
      .sort((a, b) => {
        const aValue =
          sortKey === "active" || sortKey === "receives_response_notifications"
            ? Number(a[sortKey])
            : String(a[sortKey] ?? "").toLowerCase();
        const bValue =
          sortKey === "active" || sortKey === "receives_response_notifications"
            ? Number(b[sortKey])
            : String(b[sortKey] ?? "").toLowerCase();

        if (aValue < bValue) return -1 * direction;
        if (aValue > bValue) return direction;
        return 0;
      });
  }, [deferredSearchTerm, roleFilter, sortDirection, sortKey, statusFilter, users]);

  function toggleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(nextKey);
    setSortDirection("asc");
  }

  function sortLabel(key: SortKey) {
    if (sortKey !== key) return "";
    return sortDirection === "asc" ? " ↑" : " ↓";
  }

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-[#d9e1f2] bg-white px-5 py-4 shadow-sm">
        <h2 className="text-lg font-semibold text-[#1b3272]">Nuovo utente</h2>
        <div className="mt-3">
          <CreateUserForm />
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#d9e1f2] bg-white shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-xl font-semibold text-[#1b3272]">Utenti autorizzati</h2>
            <p className="mt-1 text-sm text-slate-600">
              {filteredUsers.length} di {users.length}{" "}
              {users.length === 1 ? "profilo" : "profili"}
            </p>
          </div>
          <div className="grid flex-1 gap-2 sm:grid-cols-3 lg:max-w-3xl">
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Cerca nome, email o ruolo"
              aria-label="Cerca utenti"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#d43c2f] focus:outline-none focus:ring-2 focus:ring-[#d43c2f]/20 sm:col-span-1"
            />
            <select
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              aria-label="Filtra per ruolo"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#d43c2f] focus:outline-none focus:ring-2 focus:ring-[#d43c2f]/20"
            >
              <option value="all">Tutti i ruoli</option>
              <option value="manager">Manager</option>
              <option value="authorizer">Autorizzatori</option>
            </select>
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filtra per stato"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-[#d43c2f] focus:outline-none focus:ring-2 focus:ring-[#d43c2f]/20"
            >
              <option value="all">Tutti gli stati</option>
              <option value="active">Attivi</option>
              <option value="inactive">Disattivati</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort("first_name")}>
                    Nome{sortLabel("first_name")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort("last_name")}>
                    Cognome{sortLabel("last_name")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort("email")}>
                    Email{sortLabel("email")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort("role")}>
                    Ruolo{sortLabel("role")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleSort("receives_response_notifications")}
                  >
                    Notifiche risposte{sortLabel("receives_response_notifications")}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button type="button" onClick={() => toggleSort("active")}>
                    Attivo{sortLabel("active")}
                  </button>
                </th>
                <th className="w-16 px-4 py-3">
                  <span className="sr-only">Azioni</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Nessun utente trovato con i filtri selezionati.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => (
                  <UserEditor
                    key={user.id}
                    user={user}
                    isCurrentUser={user.id === currentProfileId}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
