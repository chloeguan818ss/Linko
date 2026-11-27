// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WrongCategory } from "./wrong-category";

afterEach(cleanup);

describe("Wrong category", () => {
  it("saves the member's category and subcategory with category_confirmed, never ai_category", async () => {
    const save = vi.fn(async () => {});
    render(<WrongCategory category="place" subcategory="food" confirmed={false} save={save} />);
    await userEvent.click(screen.getByRole("button", { name: "Wrong category" }));
    await userEvent.click(screen.getByLabelText("Learn"));
    await userEvent.selectOptions(screen.getByLabelText("Subcategory"), "recipe");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ category: "learn", subcategory: "recipe", category_confirmed: true });
    expect(save.mock.calls[0]).not.toContainEqual(expect.objectContaining({ ai_category: expect.anything() }));
    expect(await screen.findByText("Confirmed")).toBeTruthy();
  });

  it("switching category offers only that category's subcategories (two layers)", async () => {
    render(<WrongCategory category="place" subcategory="cafe" confirmed={false} save={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Wrong category" }));
    await userEvent.click(screen.getByLabelText("Learn"));
    const select = screen.getByLabelText("Subcategory") as HTMLSelectElement;
    expect(select.value).toBe("recipe");
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["recipe", "tutorial", "tip", "book_show", "other"]);
    await userEvent.click(screen.getByLabelText("Other"));
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["inspiration", "other"]);
    expect(select.value).toBe("inspiration");
  });

  it('"Looks right" only confirms', async () => {
    const save = vi.fn(async () => {});
    render(<WrongCategory category="learn" subcategory="recipe" confirmed={false} save={save} />);
    await userEvent.click(screen.getByRole("button", { name: "Looks right" }));
    expect(save).toHaveBeenCalledWith({ category_confirmed: true });
    expect(screen.queryByRole("button", { name: "Looks right" })).toBeNull();
  });

  it("shows an error and keeps the form when saving fails", async () => {
    const save = vi.fn(async () => {
      throw new Error("offline");
    });
    render(<WrongCategory category="place" subcategory="food" confirmed save={save} />);
    await userEvent.click(screen.getByRole("button", { name: "Wrong category" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("Cancel closes the form without saving", async () => {
    const save = vi.fn();
    render(<WrongCategory category="place" subcategory="food" confirmed save={save} />);
    await userEvent.click(screen.getByRole("button", { name: "Wrong category" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Wrong category" })).toBeTruthy();
  });
});
