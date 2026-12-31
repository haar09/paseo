import * as Clipboard from "expo-clipboard";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Text } from "react-native";
import { within } from "@testing-library/dom";
import { userEvent } from "vitest/browser";
import { expect, it, vi } from "vitest";
import { ToastApiProvider } from "@/contexts/toast-api-context";
import { i18n } from "@/i18n/i18next";
import { PreviewLine, PreviewLines } from "./preview-lines.ios";

const toast = { show: () => () => {}, copied: () => {}, error: vi.fn() };

it("selects visible rows on a long press, extends, copies and clears on a new document", async () => {
  await i18n.changeLanguage("en");
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await Clipboard.setStringAsync("");
  const dom = within(host);
  function render(rows: string[]) {
    flushSync(() =>
      root.render(
        <ToastApiProvider api={toast}>
          <PreviewLines rows={rows} text={String} firstNumber={27}>
            {rows.map((row, index) => (
              <PreviewLine key={row} index={index}>
                <Text>{row}</Text>
              </PreviewLine>
            ))}
          </PreviewLines>
        </ToastApiProvider>,
      ),
    );
  }
  try {
    render(["outside", "first", "middle", "last"]);
    await userEvent.click(dom.getByText("last"), { delay: 700 });
    expect(dom.getByTestId("preview-selection").textContent).toContain("30");
    await userEvent.click(dom.getByText("first"));
    expect(dom.getByTestId("preview-selection").textContent).toContain("28–30");
    await userEvent.click(dom.getByTestId("preview-selection-copy"));
    await expect.poll(() => Clipboard.getStringAsync()).toBe("first\nmiddle\nlast");
    expect(toast.error).not.toHaveBeenCalled();
    await userEvent.click(dom.getByRole("button", { name: "Close" }));
    expect(dom.queryByTestId("preview-selection")).toBeNull();
    await userEvent.click(dom.getByText("middle"), { delay: 700 });
    await userEvent.click(dom.getByTestId("preview-selection-copy"));
    await expect.poll(() => Clipboard.getStringAsync()).toBe("middle");
    render(["another file"]);
    expect(dom.queryByTestId("preview-selection")).toBeNull();
  } finally {
    await Clipboard.setStringAsync("");
    flushSync(() => root.unmount());
    host.remove();
  }
});
