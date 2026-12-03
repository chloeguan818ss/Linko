import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { nameFromMapsUrl, oneLine, placeSearchText } from "./place-query";

describe("nameFromMapsUrl", () => {
  it("reads the place name from Google Maps URLs", () => {
    expect(nameFromMapsUrl("https://www.google.com/maps/place/Better+Buzz+Coffee/@32.7,-117.1,17z/data=!3m1")).toBe("Better Buzz Coffee");
    expect(nameFromMapsUrl("https://www.google.com/maps/place/Caf%C3%A9+Gratitude/@1,2,3z")).toBe("Café Gratitude");
    expect(nameFromMapsUrl("https://www.google.com/maps/search/tacos+north+park")).toBe("tacos north park");
    expect(nameFromMapsUrl("https://maps.google.com/maps?q=Balboa+Park")).toBe("Balboa Park");
    expect(nameFromMapsUrl("https://www.google.com/maps/search/?api=1&query=Ramen%20Nagi")).toBe("Ramen Nagi");
    expect(nameFromMapsUrl("https://consent.google.com/m?continue=https%3A%2F%2Fwww.google.com%2Fmaps%2Fplace%2FPuff%2BTheory%2F%4032.8%2C-117.1")).toBe("Puff Theory");
  });

  it("ignores coordinates-only and non-Google links", () => {
    expect(nameFromMapsUrl("https://www.google.com/maps/place/32.7157,-117.1611")).toBeNull();
    expect(nameFromMapsUrl("https://www.instagram.com/p/abc/")).toBeNull();
    expect(nameFromMapsUrl("not a url")).toBeNull();
  });
});

describe("placeSearchText", () => {
  const never = vi.fn(async () => null);

  it("keeps plain typed or pasted text, on one line", async () => {
    expect(await placeSearchText("Puff Theory", never)).toBe("Puff Theory");
    expect(await placeSearchText("Pho Ca Dao\n4717 El Cajon Blvd\nSan Diego, CA", never)).toBe("Pho Ca Dao 4717 El Cajon Blvd San Diego, CA");
  });

  it("uses the text around a Google Maps share link, not the link", async () => {
    expect(await placeSearchText("Pho Ca Dao · https://maps.app.goo.gl/AbC123", never)).toBe("Pho Ca Dao");
    expect(never).not.toHaveBeenCalled();
  });

  it("follows a short Maps link when the link is all there is", async () => {
    const resolve = vi.fn(async () => "https://www.google.com/maps/place/Sunset+Cliffs/@32.7,-117.2,15z");
    expect(await placeSearchText("https://maps.app.goo.gl/AbC123", resolve)).toBe("Sunset Cliffs");
    expect(resolve).toHaveBeenCalledWith("https://maps.app.goo.gl/AbC123");
  });

  it("reads a full Maps link without fetching it", async () => {
    const resolve = vi.fn(async () => null);
    expect(await placeSearchText("https://www.google.com/maps/place/Puff+Theory/@32.8,-117.1,17z", resolve)).toBe("Puff Theory");
    expect(resolve).not.toHaveBeenCalled();
  });

  it("never fetches other links and returns null when there is nothing to search", async () => {
    const resolve = vi.fn(async () => "https://www.google.com/maps/place/X");
    expect(await placeSearchText("https://www.instagram.com/p/abc/", resolve)).toBeNull();
    expect(await placeSearchText("https://maps.app.goo.gl/x", vi.fn(async () => null))).toBeNull();
    expect(resolve).not.toHaveBeenCalled();
    expect(oneLine("  a \n\t b ")).toBe("a b");
  });
});
