export const metadata = { title: "Invite-only · Linko" };

export default function InviteOnlyPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4">
      <h1 className="text-3xl font-bold tracking-tight">Linko is invite-only</h1>
      <p className="mt-3 text-neutral-700">
        This Google account is not on the list of testers, so you have been signed out. If you should have access, ask the
        team to add the email address you signed in with.
      </p>
      <a href="/login" className="mt-6 flex min-h-11 items-center justify-center rounded-xl border border-neutral-300 font-medium">
        Sign in with another account
      </a>
    </main>
  );
}
