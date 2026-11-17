import { describe, expect, it } from "vitest";
import { isAllowedEmail } from "./access";

describe("isAllowedEmail (invite-only)", () => {
  const env = { allowed: "amy@example.com, Ben@Example.com,@linko.test", admins: "albert@example.com", nodeEnv: "production" };

  it("allows listed emails (any case), listed domains and admins", () => {
    expect(isAllowedEmail("amy@example.com", env)).toBe(true);
    expect(isAllowedEmail("BEN@example.com", env)).toBe(true);
    expect(isAllowedEmail("dev@linko.test", env)).toBe(true);
    expect(isAllowedEmail("albert@example.com", env)).toBe(true);
  });

  it("refuses everyone else", () => {
    expect(isAllowedEmail("mallory@example.com", env)).toBe(false);
    expect(isAllowedEmail("amy@example.com.evil.test", env)).toBe(false);
    expect(isAllowedEmail("linko.test@evil.com", env)).toBe(false);
    expect(isAllowedEmail(null, env)).toBe(false);
  });

  it("an empty list fails closed in production (admins only) and is open in development", () => {
    expect(isAllowedEmail("amy@example.com", { allowed: "", admins: "albert@example.com", nodeEnv: "production" })).toBe(false);
    expect(isAllowedEmail("albert@example.com", { allowed: "", admins: "albert@example.com", nodeEnv: "production" })).toBe(true);
    expect(isAllowedEmail("amy@example.com", { allowed: "", admins: "", nodeEnv: "development" })).toBe(true);
  });
});
