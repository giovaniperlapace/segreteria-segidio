import "server-only";

import type { User } from "@supabase/supabase-js";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

const USERS_PER_PAGE = 1000;

export async function findAuthUserByEmail(email: string): Promise<User | null> {
  const service = createSupabaseServiceClient();

  for (let page = 1; ; page += 1) {
    const {
      data: { users },
      error,
    } = await service.auth.admin.listUsers({ page, perPage: USERS_PER_PAGE });

    if (error) {
      throw error;
    }

    const user = users.find(
      (candidate) => candidate.email?.toLowerCase() === email.toLowerCase(),
    );

    if (user) {
      return user;
    }

    if (users.length < USERS_PER_PAGE) {
      return null;
    }
  }
}

// Never grant a role to an unrelated self-registered Auth record with a pre-set password.
export async function provisionInvitedUser(email: string) {
  const existing = await findAuthUserByEmail(email);
  if (existing) {
    if (!existing.app_metadata.segidio_invited || existing.last_sign_in_at) {
      throw new Error("AUTH_USER_CONFLICT");
    }
    return existing;
  }
  const { data, error } = await createSupabaseServiceClient().auth.admin.createUser({
    email,
    email_confirm: true,
    app_metadata: { segidio_invited: true },
  });
  if (error) throw error;
  return data.user;
}
