// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SaveCardData, SavesSource } from "@/lib/saves";
import { PasteLink } from "./paste-link";
import { SavesScreen } from "./saves-screen";

afterEach(cleanup);

const LINK = "https://www.instagram.com/reel/DfNFwgZqNn3/";

describe("PasteLink", () => {
  it("saves a pasted link, clears the box and tells the list to reload", async () => {
    const save = vi.fn(async () => ({ ok: true, message: "Saved to Linko" }));
    const onSaved = vi.fn();
    render(<PasteLink onSaved={onSaved} save={save} />);
    const box = screen.getByLabelText("Add a post") as HTMLInputElement;
    await userEvent.type(box, LINK);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(save).toHaveBeenCalledWith(LINK);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(box.value).toBe("");
    expect(await screen.findByText("Saved. Linko is sorting it now.")).toBeTruthy();
  });

  it("says when the post is already saved", async () => {
    render(<PasteLink onSaved={vi.fn()} save={async () => ({ ok: true, duplicate: true, message: "Already in Linko" })} />);
    await userEvent.type(screen.getByLabelText("Add a post"), LINK);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Already in Linko.")).toBeTruthy();
  });

  it("shows the server's error, keeps the link and does not reload", async () => {
    const onSaved = vi.fn();
    render(<PasteLink onSaved={onSaved} save={async () => ({ ok: false, error: "No link found in what was shared" })} />);
    const box = screen.getByLabelText("Add a post") as HTMLInputElement;
    await userEvent.type(box, "not a link");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("No link found in what was shared")).toBeTruthy();
    expect(box.value).toBe("not a link");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("cannot be sent empty", () => {
    render(<PasteLink onSaved={vi.fn()} save={vi.fn()} />);
    expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("SavesScreen with the paste box", () => {
  it("reloads the list after a save so the new post shows up", async () => {
    let rows: SaveCardData[] = [];
    const source: SavesSource = { list: vi.fn(async () => rows), search: vi.fn(async () => []) };
    render(<SavesScreen source={source} saveLink={async () => ({ ok: true })} />);
    expect(await screen.findByText("No saves yet")).toBeTruthy();
    rows = [{ id: "1", saved_at: new Date().toISOString(), source_app: "instagram", source_url: LINK, title: null, summary: "Christmas market in Denver", image_url: null, category: "place", subcategory: "event", topic: null, place_name: null, effective_status: "ready", plan_status: "saved", location_confirmed: false, needs_location: true, latitude: null, longitude: null, google_place_id: null }];
    await userEvent.type(screen.getByLabelText("Add a post"), LINK);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Christmas market in Denver")).toBeTruthy();
    expect(source.list).toHaveBeenCalledTimes(2);
  });
});
