import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createSupabaseServerClient(options?: { isolateLogin: true }) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error("Missing Supabase URL or anon key");
  }

  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        const all = cookieStore.getAll();
        return options?.isolateLogin ? all.filter(({ name }) => name.endsWith("-code-verifier")) : all;
      },
      setAll(cookiesToSet) {
        // Only publish the session once the active profile and method are verified.
        if (options?.isolateLogin) return;
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot persist refreshed cookies; the proxy handles it.
        }
      },
    },
  });
}

export async function publishLogin(session: { access_token: string; refresh_token: string }) {
  const client = await createSupabaseServerClient();
  const { error } = await client.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  return !error;
}
