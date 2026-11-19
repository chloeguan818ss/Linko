export function SignOutButton() {
  return (
    <form action="/auth/signout" method="post">
      <button type="submit" className="text-sm text-neutral-500 underline underline-offset-2">
        Sign out
      </button>
    </form>
  );
}
