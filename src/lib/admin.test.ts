import { describe, expect, it } from "vitest";
import { isAdminEmail } from "./admin";

describe("isAdminEmail", () => {
  const list = " albert@example.com, Chloe@Example.com ,";
  it("matches listed emails, ignoring case and spaces", () => {
    expect(isAdminEmail("albert@example.com", list)).toBe(true);
    expect(isAdminEmail("chloe@example.COM", list)).toBe(true);
  });
  it("rejects everyone else, empty values and an empty list", () => {
    expect(isAdminEmail("mallory@example.com", list)).toBe(false);
    expect(isAdminEmail("", list)).toBe(false);
    expect(isAdminEmail(null, list)).toBe(false);
    expect(isAdminEmail("albert@example.com", "")).toBe(false);
    expect(isAdminEmail("example.com", list)).toBe(false);
  });
});
