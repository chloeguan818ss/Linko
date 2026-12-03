// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dayOptions } from "./days";
import { PlanScreen, type PlanResponse } from "./plan-screen";

afterEach(cleanup);
beforeEach(() => window.localStorage.clear());

// Sunday Nov 29 2026, 3 pm in Los Angeles.
const NOW = new Date("2026-11-29T23:00:00Z");

const ok: PlanResponse = {
  ok: true,
  considered: 4,
  without_location: 2,
  stops: [
    { id: "a", name: "Matcha Cafe", address: "1 Convoy St", subcategory: "cafe", summary: "Iced matcha", slot: "cafe", arrive: "10:06 AM", leave: "10:51 AM", travel_min: 6, hours_known: true },
    { id: "b", name: "Ramen Shop", address: null, subcategory: "food", summary: null, price_level: 2, slot: "lunch", arrive: "11:47 AM", leave: "1:02 PM", travel_min: 5, hours_known: false },
  ],
  skipped: [{ id: "c", name: "Far Beach", reason: "Too far (52 min by car)" }],
  maps_url: "https://www.google.com/maps/dir/?api=1",
};

describe("dayOptions", () => {
  it("offers today, tomorrow and the coming weekend in Los Angeles time", () => {
    expect(dayOptions(NOW)).toEqual([
      { date: "2026-11-29", label: "Today (Sun)" },
      { date: "2026-11-30", label: "Tomorrow (Mon)" },
      { date: "2026-12-05", label: "Saturday 12/5" },
    ]);
  });
});

describe("PlanScreen", () => {
  it("sends the choices and shows the timed plan, the route and what was left out", async () => {
    const requestPlan = vi.fn(async () => ok);
    render(<PlanScreen requestPlan={requestPlan} now={NOW} />);
    await userEvent.click(screen.getByRole("button", { name: "Tomorrow (Mon)" }));
    await userEvent.click(screen.getByRole("button", { name: "Walk" }));
    await userEvent.type(screen.getByLabelText("Starting from"), "UC San Diego");
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));

    expect(requestPlan).toHaveBeenCalledWith({
      date: "2026-11-30",
      start: { query: "UC San Diego" },
      mode: "walking",
      from: "10:00",
      to: "21:00",
      max_travel_min: 30, // follows the way of getting around until the member picks one
      budget: null,
      pace: "balanced",
    });
    expect(await screen.findByText("Your day · 2 stops")).toBeTruthy();
    expect(screen.getByText("11:47 AM – 1:02 PM · Lunch")).toBeTruthy();
    expect(screen.getByText("5 min walk")).toBeTruthy();
    expect(screen.getByText("Opening hours unknown, check before you go.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Ramen Shop\s*\$\$$/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open in Google Maps" }).getAttribute("href")).toBe(ok.maps_url);
    expect(screen.getByText("· Too far (52 min by car)")).toBeTruthy();
    expect(screen.getByText(/2 saved places could not be planned/)).toBeTruthy();
  });

  it("sends the longest trip, budget and pace the member picks, and remembers them", async () => {
    const requestPlan = vi.fn(async () => ok);
    render(<PlanScreen requestPlan={requestPlan} now={NOW} />);
    expect(screen.getByRole("button", { name: "45 min" }).getAttribute("aria-pressed")).toBe("true"); // car default
    await userEvent.click(screen.getByRole("button", { name: "Transit" }));
    expect(screen.getByRole("button", { name: "60 min" }).getAttribute("aria-pressed")).toBe("true"); // follows the mode
    await userEvent.click(screen.getByRole("button", { name: "15 min" }));
    await userEvent.click(screen.getByRole("button", { name: "Up to $$" }));
    await userEvent.click(screen.getByRole("button", { name: "Packed, up to 5 stops" }));
    await userEvent.type(screen.getByLabelText("Starting from"), "Convoy St");
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect(requestPlan).toHaveBeenCalledWith(expect.objectContaining({ mode: "transit", max_travel_min: 15, budget: 2, pace: "packed" }));

    // Next visit on this phone starts from the same choices.
    cleanup();
    render(<PlanScreen requestPlan={requestPlan} now={NOW} />);
    expect(screen.getByRole("button", { name: "Transit" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "15 min" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Up to $$" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Packed, up to 5 stops" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("can start from the member's location", async () => {
    const requestPlan = vi.fn(async () => ok);
    render(<PlanScreen requestPlan={requestPlan} locate={async () => ({ lat: 32.88, lng: -117.23 })} now={NOW} />);
    await userEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(requestPlan).toHaveBeenCalledWith(expect.objectContaining({ start: { lat: 32.88, lng: -117.23 }, date: "2026-11-29" }));
  });

  it("asks for a starting point and shows server errors", async () => {
    const requestPlan = vi.fn(async () => ({ ok: false, error: "Couldn't find that starting point." }));
    render(<PlanScreen requestPlan={requestPlan} now={NOW} />);
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect(screen.getByRole("alert").textContent).toMatch(/starting area/);
    expect(requestPlan).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Starting from"), "nowhere");
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't find that starting point.");
  });

  it("explains an empty plan when nothing has a location yet", async () => {
    render(<PlanScreen requestPlan={async () => ({ ok: true, considered: 0, without_location: 3, stops: [], skipped: [], maps_url: null })} now={NOW} />);
    await userEvent.type(screen.getByLabelText("Starting from"), "UCSD");
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect(await screen.findByText(/No saved places with a map location yet/)).toBeTruthy();
  });
});
