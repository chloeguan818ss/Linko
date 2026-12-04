// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { addMonths, dayOptions, monthCells, monthTitle, plannableRange, shortLabel } from "./days";
import { PlanScreen, type PlanResponse } from "./plan-screen";

afterEach(cleanup);

// Sunday Nov 29 2026, 3 pm in Los Angeles.
const NOW = new Date("2026-11-29T23:00:00Z");

const ok: PlanResponse = {
  ok: true,
  considered: 4,
  without_location: 2,
  stops: [
    { id: "a", name: "Matcha Cafe", address: "1 Convoy St", subcategory: "cafe", summary: "Iced matcha", slot: "cafe", arrive: "10:06 AM", leave: "10:51 AM", travel_min: 6, hours_known: true },
    { id: "b", name: "Ramen Shop", address: null, subcategory: "food", summary: null, slot: "lunch", arrive: "11:47 AM", leave: "1:02 PM", travel_min: 5, hours_known: false },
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

    expect(requestPlan).toHaveBeenCalledWith({ date: "2026-11-30", start: { query: "UC San Diego" }, mode: "walking", from: "10:00", to: "21:00" });
    expect(await screen.findByText("Your day · 2 stops")).toBeTruthy();
    expect(screen.getByText("11:47 AM – 1:02 PM · Lunch")).toBeTruthy();
    expect(screen.getByText("5 min walk")).toBeTruthy();
    expect(screen.getByText("Opening hours unknown, check before you go.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open in Google Maps" }).getAttribute("href")).toBe(ok.maps_url);
    expect(screen.getByText("· Too far (52 min by car)")).toBeTruthy();
    expect(screen.getByText(/2 saved places could not be planned/)).toBeTruthy();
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

describe("calendar helpers", () => {
  it("labels, ranges and month grids in Los Angeles time", () => {
    expect(shortLabel("2026-12-16")).toBe("Wed 12/16");
    expect(plannableRange(NOW)).toEqual({ first: "2026-11-29", last: "2027-01-28" }); // today + 60 days
    expect(monthTitle("2026-12")).toBe("December 2026");
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    const dec = monthCells("2026-12"); // Dec 1 2026 is a Tuesday
    expect(dec.slice(0, 3)).toEqual([null, null, "2026-12-01"]);
    expect(dec.filter(Boolean)).toHaveLength(31);
    expect(monthCells("2027-02").filter(Boolean)).toHaveLength(28);
  });
});

describe("PlanScreen time boxes", () => {
  it("shows the value in its own centered box and still sends what the time input holds", async () => {
    const requestPlan = vi.fn(async () => ok);
    render(<PlanScreen requestPlan={requestPlan} now={NOW} />);
    const from = screen.getByLabelText("From") as HTMLInputElement;
    expect(from.type).toBe("time");
    expect(from.className).toContain("opacity-0"); // the native input lies on top, invisible
    expect(screen.getByTestId("From-shown").textContent).toBe("10:00");
    fireEvent.change(from, { target: { value: "12:30" } });
    fireEvent.change(screen.getByLabelText("Until"), { target: { value: "18:00" } });
    expect(screen.getByTestId("From-shown").textContent).toBe("12:30");
    await userEvent.type(screen.getByLabelText("Starting from"), "UCSD");
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect(requestPlan).toHaveBeenCalledWith(expect.objectContaining({ from: "12:30", to: "18:00" }));
  });
});

describe("PlanScreen calendar", () => {
  it("picks another day within 60 days and sends it", async () => {
    const requestPlan = vi.fn(async () => ok);
    render(<PlanScreen requestPlan={requestPlan} now={NOW} />);
    await userEvent.click(screen.getByRole("button", { name: "Other day" }));
    const sheet = screen.getByRole("dialog");
    expect(within(sheet).getByText("November 2026")).toBeTruthy();
    expect((within(sheet).getByRole("button", { name: "Previous month" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(sheet).getByRole("button", { name: "Sat 11/28" }) as HTMLButtonElement).disabled).toBe(true); // yesterday
    expect(within(sheet).getByRole("button", { name: "Sun 11/29, today" }).getAttribute("aria-pressed")).toBe("true");

    await userEvent.click(within(sheet).getByRole("button", { name: "Next month" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Wed 12/16" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Use this day" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    const chip = screen.getByRole("button", { name: "Other day: Wed 12/16" });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Today (Sun)" }).getAttribute("aria-pressed")).toBe("false");
    await userEvent.type(screen.getByLabelText("Starting from"), "UCSD");
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect(requestPlan).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-12-16" }));
  });

  it("stops at 60 days ahead", async () => {
    render(<PlanScreen requestPlan={vi.fn(async () => ok)} now={NOW} />);
    await userEvent.click(screen.getByRole("button", { name: "Other day" }));
    const sheet = screen.getByRole("dialog");
    await userEvent.click(within(sheet).getByRole("button", { name: "Next month" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Next month" }));
    expect(within(sheet).getByText("January 2027")).toBeTruthy();
    expect((within(sheet).getByRole("button", { name: "Next month" }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(sheet).getByRole("button", { name: "Thu 1/28" }) as HTMLButtonElement).disabled).toBe(false);
    expect((within(sheet).getByRole("button", { name: "Fri 1/29" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Cancel keeps the day; picking a quick-chip day selects that chip", async () => {
    render(<PlanScreen requestPlan={vi.fn(async () => ok)} now={NOW} />);
    await userEvent.click(screen.getByRole("button", { name: "Other day" }));
    await userEvent.click(screen.getByRole("button", { name: "Mon 11/30" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Today (Sun)" }).getAttribute("aria-pressed")).toBe("true");

    await userEvent.click(screen.getByRole("button", { name: "Other day" }));
    await userEvent.click(screen.getByRole("button", { name: "Mon 11/30" }));
    await userEvent.click(screen.getByRole("button", { name: "Use this day" }));
    expect(screen.getByRole("button", { name: "Tomorrow (Mon)" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Other day" }).getAttribute("aria-pressed")).toBe("false");
  });
});

describe("PlanScreen location", () => {
  it("shows My location in place of the text box and sends only the coordinates", async () => {
    const requestPlan = vi.fn(async () => ok);
    render(<PlanScreen requestPlan={requestPlan} locate={async () => ({ lat: 32.88, lng: -117.23, accuracy: 35 })} now={NOW} />);
    await userEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByText("My location")).toBeTruthy();
    expect(screen.getByText("· within 35 m")).toBeTruthy();
    expect(screen.queryByLabelText("Starting from")).toBeNull();
    expect(requestPlan).toHaveBeenCalledWith(expect.objectContaining({ start: { lat: 32.88, lng: -117.23 } }));

    // Make my plan again reuses the location.
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect(requestPlan).toHaveBeenLastCalledWith(expect.objectContaining({ start: { lat: 32.88, lng: -117.23 } }));

    await userEvent.click(screen.getByRole("button", { name: "Type a place instead" }));
    expect(screen.getByLabelText("Starting from")).toBeTruthy();
  });

  it("explains how to turn location on when the phone blocks it (code 1)", async () => {
    const requestPlan = vi.fn(async () => ok);
    const locate = vi.fn(async () => {
      throw { code: 1 };
    });
    render(<PlanScreen requestPlan={requestPlan} locate={locate} now={NOW} />);
    await userEvent.click(screen.getByRole("button", { name: "Use my location" }));
    const note = screen.getByRole("status");
    expect(note.textContent).toContain("Location is off for Linko");
    expect(note.textContent).toContain("Settings › Privacy & Security › Location Services › Safari Websites");
    expect(screen.queryByRole("alert")).toBeNull(); // no generic red error any more
    expect(requestPlan).not.toHaveBeenCalled();

    await userEvent.click(within(note).getByRole("button", { name: "Try again" }));
    expect(locate).toHaveBeenCalledTimes(2);

    await userEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "Type a place" }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByLabelText("Starting from")).toBeTruthy();
  });

  it("a timeout or no signal is not a settings problem", async () => {
    render(<PlanScreen requestPlan={vi.fn(async () => ok)} locate={async () => { throw { code: 3 }; }} now={NOW} />);
    await userEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getByRole("status").textContent).toContain("Couldn't find you right now");
    expect(screen.getByRole("status").textContent).not.toContain("Settings");
  });

  it("shows the settings note on open when location is already blocked", async () => {
    render(<PlanScreen requestPlan={vi.fn(async () => ok)} locationPermission={async () => "denied"} now={NOW} />);
    expect(await screen.findByText("Location is off for Linko")).toBeTruthy();
  });

  it("shows nothing on open when permission is allowed, not asked yet, or unknown", async () => {
    for (const state of ["granted", "prompt", "unknown"] as const) {
      render(<PlanScreen requestPlan={vi.fn(async () => ok)} locationPermission={async () => state} now={NOW} />);
      await Promise.resolve();
      expect(screen.queryByRole("status")).toBeNull();
      cleanup();
    }
  });
});
