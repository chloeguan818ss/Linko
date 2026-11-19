/** Reads a required environment variable. The error names the variable, never its value. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. See .env.example and MISSING.md.`);
  }
  return value;
}
