// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DataPreview } from "./index";

afterEach(cleanup);

const json = { path: "response.JSON" };
const csv = { path: "summary.csv" };

describe("file data preview", () => {
  it("expands JSON branches and updates after a source edit", () => {
    const view = render(<DataPreview params={json} text='{"user":{"name":"Ana"}}' />);
    expect(view.queryByText('"Ana"')).toBeNull();
    fireEvent.click(view.getByText('"user"'));
    expect(view.getByText('"Ana"').textContent).toContain('"name"');
    view.rerender(<DataPreview params={json} text="{" />);
    expect(view.getByText("panels.file.dataInvalid")).toBeDefined();
    view.rerender(<DataPreview params={json} text='{"name":"Sam"}' />);
    expect(view.getByText('"Sam"').textContent).toContain('"name"');
  });

  it("sorts table rows and filters records", async () => {
    const view = render(<DataPreview params={csv} text={"name,score\nAna,10\nSam,2"} />);
    fireEvent.click(view.getByText("score"));
    expect(view.getAllByText(/^(Ana|Sam)$/).map((cell) => cell.textContent)).toEqual([
      "Sam",
      "Ana",
    ]);
    fireEvent.change(view.getByPlaceholderText("common.placeholders.search"), {
      target: { value: "zzz" },
    });
    expect(await view.findByText("common.empty.noResults")).toBeDefined();
    expect(view.queryByText("Ana")).toBeNull();
  });
});
