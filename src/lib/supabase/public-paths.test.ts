import { describe, expect, it } from "vitest";
import { isPublicPath } from "./public-paths";

describe("isPublicPath", () => {
  it("allows login, callback, capture and health", () => {
    for (const p of ["/login", "/auth/callback", "/api/capture", "/api/health", "/api/cron/places", "/manifest.webmanifest", "/invite-only"]) {
      expect(isPublicPath(p)).toBe(true);
    }
  });

  it("protects everything else", () => {
    for (const p of ["/", "/setup", "/map", "/api/items/1/reprocess", "/loginx", "/api/capturex", "/api/cronx"]) {
      expect(isPublicPath(p)).toBe(false);
    }
  });
});
