import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET,
  generateCaptureCode,
  hashCaptureCode,
  isWellFormedCaptureCode,
  normalizeCaptureCode,
} from "./capture-code";
import { findUserByCaptureCode } from "./capture-code-store";

const PEPPER = "test-pepper";

describe("generateCaptureCode", () => {
  it("is 12 characters shown as xxxx-xxxx-xxxx", () => {
    const code = generateCaptureCode();
    expect(code).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    expect(normalizeCaptureCode(code)).toHaveLength(12);
  });

  it("never uses ambiguous characters 0, O, 1, l, I", () => {
    for (const ch of "0O1lI") expect(CODE_ALPHABET).not.toContain(ch);
    const many = Array.from({ length: 500 }, generateCaptureCode).join("");
    expect(many).not.toMatch(/[0O1lI]/);
  });

  it("produces different codes", () => {
    const codes = new Set(Array.from({ length: 200 }, generateCaptureCode));
    expect(codes.size).toBe(200);
  });
});

describe("normalizeCaptureCode", () => {
  it("trims and removes dashes and spaces", () => {
    expect(normalizeCaptureCode("  AbCd-EfGh-2345 \n")).toBe("AbCdEfGh2345");
    expect(normalizeCaptureCode("AbCd EfGh 2345")).toBe("AbCdEfGh2345");
    expect(normalizeCaptureCode("AbCd–EfGh—2345")).toBe("AbCdEfGh2345"); // iOS smart dashes
  });

  it("keeps case", () => {
    expect(normalizeCaptureCode("abcd-efgh-2345")).toBe("abcdefgh2345");
  });

  it("rejects wrong length or characters", () => {
    expect(isWellFormedCaptureCode("AbCdEfGh2345")).toBe(true);
    expect(isWellFormedCaptureCode("AbCdEfGh234")).toBe(false);
    expect(isWellFormedCaptureCode("AbCdEfGh2340")).toBe(false);
  });
});

describe("hashCaptureCode", () => {
  it("is sha256(pepper + code) in hex", () => {
    // echo -n "test-pepperAbCdEfGh2345" | sha256sum
    expect(hashCaptureCode("AbCdEfGh2345", PEPPER)).toBe(
      "4db624660538073b9e7ed3ddf92d2cab16b1f4e5c4bea8940e959c91cb3392f0",
    );
    expect(hashCaptureCode("AbCdEfGh2345", PEPPER)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("depends on pepper and on case", () => {
    const h = hashCaptureCode("AbCdEfGh2345", PEPPER);
    expect(hashCaptureCode("AbCdEfGh2345", "other")).not.toBe(h);
    expect(hashCaptureCode("abcdefgh2345", PEPPER)).not.toBe(h);
  });

  it("refuses an empty pepper", () => {
    expect(() => hashCaptureCode("AbCdEfGh2345", "")).toThrow();
  });
});

describe("findUserByCaptureCode", () => {
  const code = generateCaptureCode();
  const store = new Map([[hashCaptureCode(normalizeCaptureCode(code), PEPPER), "user-1"]]);
  const deps = { pepper: PEPPER, lookup: async (h: string) => store.get(h) ?? null };

  it("finds the same user every time, however the code is typed", async () => {
    expect(await findUserByCaptureCode(code, deps)).toBe("user-1");
    expect(await findUserByCaptureCode(code, deps)).toBe("user-1");
    expect(await findUserByCaptureCode(`  ${code.replaceAll("-", " ")} `, deps)).toBe("user-1");
  });

  it("finds nobody for a wrong code", async () => {
    expect(await findUserByCaptureCode(generateCaptureCode(), deps)).toBeNull();
  });

  it("is case-sensitive", async () => {
    const flipped = [...code].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join("");
    if (flipped !== code) expect(await findUserByCaptureCode(flipped, deps)).toBeNull();
  });

  it("does not query for malformed input", async () => {
    let called = false;
    const spy = { pepper: PEPPER, lookup: async () => ((called = true), "x") };
    expect(await findUserByCaptureCode("", spy)).toBeNull();
    expect(await findUserByCaptureCode("not-a-code", spy)).toBeNull();
    expect(called).toBe(false);
  });
});
