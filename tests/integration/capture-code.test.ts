import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateCaptureCode, hashCaptureCode, normalizeCaptureCode } from "@/lib/capture-code";
import { findUserByCaptureCode } from "@/lib/capture-code-store";
import { adminClient, createSignedInUser, deleteUser, localSupabase } from "./local-supabase";

describe("findUserByCaptureCode (local Supabase)", () => {
  const pepper = `test-pepper-${crypto.randomUUID()}`;
  let userId: string;
  let code: string;

  beforeAll(async () => {
    const s = localSupabase();
    process.env.NEXT_PUBLIC_SUPABASE_URL = s.API_URL;
    process.env.SUPABASE_SERVICE_ROLE_KEY = s.SERVICE_ROLE_KEY;
    process.env.CAPTURE_CODE_PEPPER = pepper;

    userId = (await createSignedInUser("code")).id;
    code = generateCaptureCode();
    const { error } = await adminClient()
      .from("profiles")
      .update({
        capture_code_hash: hashCaptureCode(normalizeCaptureCode(code), pepper),
        capture_code_created_at: new Date().toISOString(),
      })
      .eq("id", userId);
    expect(error).toBeNull();
  });

  afterAll(async () => {
    if (userId) await deleteUser(userId);
  });

  it("returns the same user for the same code every time", async () => {
    expect(await findUserByCaptureCode(code)).toBe(userId);
    expect(await findUserByCaptureCode(` ${code.replaceAll("-", "")} `)).toBe(userId);
  });

  it("returns null for a wrong code", async () => {
    expect(await findUserByCaptureCode(generateCaptureCode())).toBeNull();
  });

  it("stores only the hash, never the plain code", async () => {
    const { data } = await adminClient().from("profiles").select("*").eq("id", userId).single();
    expect(JSON.stringify(data)).not.toContain(normalizeCaptureCode(code));
  });
});
