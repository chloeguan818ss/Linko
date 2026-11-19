import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Fails if any "use client" module imports the service-role admin client,
// directly or through other modules in src/. A "use server" file is a boundary:
// the client only receives a reference that calls it over the network, so its
// own imports never reach the browser bundle.
const SRC = path.resolve(__dirname, "../..");
const ADMIN = path.join(SRC, "lib/supabase/admin.ts");

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return listFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = path.join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function importsOf(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const specs = [...text.matchAll(/(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)].map(
    (m) => m[1] ?? m[2],
  );
  return specs.map((s) => resolveImport(file, s)).filter((f): f is string => f !== null);
}

function reachesAdmin(file: string, seen = new Set<string>()): string[] | null {
  if (file === ADMIN) return [file];
  if (seen.has(file)) return null;
  seen.add(file);
  if (/^\s*["']use server["']/.test(readFileSync(file, "utf8"))) return null;
  for (const dep of importsOf(file)) {
    const chain = reachesAdmin(dep, seen);
    if (chain) return [file, ...chain];
  }
  return null;
}

describe("admin client stays on the server", () => {
  it("is not imported from any client component", () => {
    const clientFiles = listFiles(SRC).filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8")));
    expect(clientFiles.length).toBeGreaterThan(0);
    const offenders = clientFiles
      .map((f) => reachesAdmin(f))
      .filter((chain): chain is string[] => chain !== null)
      .map((chain) => chain.map((f) => path.relative(SRC, f)).join(" -> "));
    expect(offenders).toEqual([]);
  });
});
