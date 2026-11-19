import { describe, expect, it } from "vitest";
import { directionsUrl, todaysHours } from "./place-section";
import { instagramPermalink, tiktokId } from "./post-embed";

describe("embed helpers", () => {
  it("finds the TikTok post id and the Instagram permalink", () => {
    expect(tiktokId("https://www.tiktok.com/@jk22er/video/7700338737384836366")).toBe("7700338737384836366");
    expect(tiktokId("https://vt.tiktok.com/ZSgKGwbQP/")).toBeNull();
    expect(instagramPermalink("https://www.instagram.com/reel/DfNFwgZqNn3/")).toBe("https://www.instagram.com/reel/DfNFwgZqNn3/");
    expect(instagramPermalink("https://www.instagram.com/sawtelle.eats/")).toBeNull();
  });
});

describe("place helpers", () => {
  it("picks today's line from Google's Monday-first weekday descriptions", () => {
    const week = ["Monday: 9 AM – 5 PM", "Tuesday: 9 AM – 5 PM", "Wednesday: Closed", "Thursday: x", "Friday: x", "Saturday: x", "Sunday: 10 AM – 2 PM"];
    expect(todaysHours(week, new Date("2026-11-18T12:00:00"))).toBe("Wednesday: Closed");
    expect(todaysHours(week, new Date("2026-11-22T12:00:00"))).toBe("Sunday: 10 AM – 2 PM");
    expect(todaysHours([], new Date())).toBeNull();
  });

  it("builds a Google Maps directions URL for the place ID", () => {
    expect(directionsUrl("Puff Theory", "ChIJabc")).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=Puff+Theory&destination_place_id=ChIJabc",
    );
  });
});
