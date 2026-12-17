import { NextResponse, type NextRequest } from "next/server";
import { acceptGoogle } from "@/lib/auth/account";
import { createSupabaseServerClient, publishLogin } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const intent = request.cookies.get("segidio-google")?.value;
  let path = "/login?error=google";
  if (code && intent) {
    try {
      const client = await createSupabaseServerClient({ isolateLogin: true });
      const { data, error } = await client.auth.exchangeCodeForSession(code);
      if (!error && data.session.provider_token) {
        const { data: { user } } = await client.auth.getUser(data.session.access_token);
        const accepted = user && await acceptGoogle(user, intent === "login" ? "" : intent);
        if (!accepted) path = "/login?error=access";
        else if (await publishLogin(data.session)) path = "/dashboard";
      }
    } catch {
      // Never log the callback URL, authorization code or tokens.
    }
  } else if (request.nextUrl.searchParams.has("token_hash")) {
    path = "/login?error=old";
  }
  const response = NextResponse.redirect(new URL(path, request.url), 303);
  response.cookies.set("segidio-google", "", { path: "/auth/callback", maxAge: 0 });
  for (const { name } of request.cookies.getAll()) {
    if (name.startsWith("sb-") && name.endsWith("-code-verifier")) response.cookies.delete(name);
  }
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
