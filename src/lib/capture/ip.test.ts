import { describe, expect, it } from "vitest";
import { isBlockedAddress } from "./ip";

describe("isBlockedAddress", () => {
  it.each([
    "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254",
    "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fd00::1", "fc00::1",
    "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:169.254.169.254", "64:ff9b::10.0.0.1", "not-an-ip",
  ])("blocks %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(true);
  });

  it.each(["157.240.22.174", "8.8.8.8", "172.32.0.1", "2a03:2880:f12f:83:face:b00c:0:25de"])("allows %s", (ip) => {
    expect(isBlockedAddress(ip)).toBe(false);
  });
});
