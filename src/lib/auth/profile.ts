import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// The stored value remains compatible with existing accounts and older clients.
export const AUTHORIZER_DB_ROLE = "reference";
export const APP_ROLES = ["manager", "authorizer"] as const;

export function appRoleFromDatabase(value: unknown): AppRole | null {
  if (value === AUTHORIZER_DB_ROLE) return "authorizer";
  return value === "manager" ? "manager" : null;
}

export type AppRole = (typeof APP_ROLES)[number];

export type AppProfile = {
  id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string | null;
  role: AppRole;
  active: boolean;
};

export function isAppRole(value: unknown): value is AppRole {
  return APP_ROLES.includes(value as AppRole);
}

export async function requireProfile(): Promise<AppProfile> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id,first_name,last_name,full_name,email,role,active")
    .eq("id", user.id)
    .maybeSingle();

  const role = appRoleFromDatabase(profile?.role);
  if (!profile || !profile.active || !role ||
      !user.email || profile.email?.toLowerCase() !== user.email.toLowerCase()) {
    redirect("/login?error=access");
  }

  return { ...profile, role } as AppProfile;
}

export async function requireManager(): Promise<AppProfile> {
  const profile = await requireProfile();

  if (profile.role !== "manager") {
    redirect("/dashboard");
  }

  return profile;
}
