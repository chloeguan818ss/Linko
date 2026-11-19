import { GoogleSignInButton } from "./google-sign-in-button";

export const metadata = { title: "Sign in · Linko" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4">
      <h1 className="text-4xl font-bold tracking-tight">Linko</h1>
      <p className="mt-2 text-neutral-500">Find the places and ideas you saved, when you have free time.</p>
      {error ? (
        <p role="alert" className="mt-6 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          Sign-in did not work. Please try again.
        </p>
      ) : null}
      <div className="mt-8">
        <GoogleSignInButton />
      </div>
      <p className="mt-4 text-xs text-neutral-500">Linko is invite-only for the team and its testers.</p>
    </main>
  );
}
