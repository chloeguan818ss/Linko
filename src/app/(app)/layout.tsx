import Link from "next/link";
import { BottomTabs } from "@/components/bottom-tabs";
import { HeaderMenu } from "@/components/header-menu";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between px-4">
          <Link href="/" className="text-xl font-bold tracking-tight">
            Linko
          </Link>
          <HeaderMenu />
        </div>
      </header>
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-28 pt-4">{children}</main>
      <BottomTabs />
    </div>
  );
}
