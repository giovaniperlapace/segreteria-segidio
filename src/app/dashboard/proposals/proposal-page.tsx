import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandLogo } from "@/app/brand-logo";
import { requireProfile } from "@/lib/auth/profile";
import { LogoutButton } from "../logout-button";

export async function requireAuthorizer() {
  const profile = await requireProfile();
  if (profile.role !== "authorizer") redirect("/dashboard");
  return profile;
}

export function eventDate(value: string) {
  return new Date(value).toLocaleString("it-IT", {
    dateStyle: "full", timeStyle: "short", timeZone: "Europe/Rome",
  });
}

export function ProposalPage({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f5f7fb] font-sans text-[#1b3272]">
      <header className="border-b border-[#d9e1f2] bg-white">
        <div className="mx-auto flex max-w-4xl items-center gap-4 px-4 py-3 sm:px-6">
          <BrandLogo />
          <Link href="/dashboard/profile" aria-label={`Il mio profilo, ${name}`}
            className="ml-auto min-w-0 text-right text-sm font-semibold hover:underline">
            <span className="block truncate">{name}</span>
            <span className="block text-xs font-normal text-slate-600">Autorizzatore</span>
          </Link>
          <LogoutButton />
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-7 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}
