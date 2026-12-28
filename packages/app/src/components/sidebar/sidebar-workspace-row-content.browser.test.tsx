import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { afterEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { APP_SETTINGS_QUERY_KEY, DEFAULT_APP_SETTINGS } from "@/hooks/use-settings/storage";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import { i18n } from "@/i18n/i18next";
import { CompactViewportContext } from "@/shell-layout/viewport-context";
import { getSidebarRowBackdrop } from "./sidebar-row-backdrop";
import {
  SidebarSubagentDisclosure,
  SidebarWorkspaceRowContent,
  SidebarWorkspaceRowFrame,
  type SidebarSubagentLabel,
} from "./sidebar-workspace-row-content";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const container = document.createElement("div");
document.body.appendChild(container);
const root = createRoot(container);

afterEach(() => {
  act(() => {
    root.render(null);
  });
});

function makeWorkspace(): SidebarWorkspaceEntry {
  return {
    workspaceKey: "srv-1:ws-1",
    serverId: "srv-1",
    workspaceId: "ws-1",
    projectViewKey: "prj-1",
    projectName: "Project 1",
    projectRootPath: "/repo/prj-1",
    workspaceDirectory: "/repo/prj-1/ws-1",
    workspaceDirectoryLabel: "ws-1",
    projectKind: "git",
    workspaceKind: "worktree",
    name: "ws-1",
    title: null,
    currentBranch: null,
    statusBucket: "done",
    statusEnteredAt: null,
    waitingOn: 0,
    heartbeatCount: 0,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    prHint: null,
    archiveHasUncommittedChanges: null,
    archiveUnpushedCommitCount: null,
    scripts: [],
    hasRunningScripts: false,
  };
}

const rowStyle = { width: 280 };

describe("subagent sidebar rows", () => {
  function renderRow(input: {
    subagent?: SidebarSubagentLabel;
    waitingCount?: boolean;
    onToggle?: () => void;
  }) {
    const workspace = makeWorkspace();
    workspace.waitingOn = input.onToggle ? 4 : 0;
    const client = new QueryClient();
    client.setQueryData(APP_SETTINGS_QUERY_KEY, {
      ...DEFAULT_APP_SETTINGS,
      sidebarRowItems: {
        ...DEFAULT_APP_SETTINGS.sidebarRowItems,
        waitingCount: input.waitingCount ?? true,
      },
    });
    act(() => {
      root.render(
        <QueryClientProvider client={client}>
          <I18nextProvider i18n={i18n}>
            <View style={rowStyle}>
              <SidebarWorkspaceRowContent
                workspace={workspace}
                backdrop={getSidebarRowBackdrop({})}
                isHovered={false}
                isLoading={false}
                subagent={input.subagent}
              />
              {input.onToggle && (
                <SidebarSubagentDisclosure
                  workspaceKey={workspace.workspaceKey}
                  count={5}
                  expanded={false}
                  attention={null}
                  onToggle={input.onToggle}
                />
              )}
            </View>
          </I18nextProvider>
        </QueryClientProvider>,
      );
    });
  }

  it.each([true, false])(
    "keeps the group size independent of the waiting count (visible: %s)",
    (waitingCount) => {
      const onToggle = vi.fn();
      renderRow({ waitingCount, onToggle });
      const badge = container.querySelector(
        '[data-testid="sidebar-workspace-waiting-count-srv-1:ws-1"]',
      );
      expect(badge?.textContent).toBe(waitingCount ? "4" : undefined);
      const disclosure = container.querySelector<HTMLElement>('[aria-label="5 subagents"]');
      act(() => disclosure!.click());
      expect(onToggle).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["fix/study-actions", "GPT-6.2 Sol", "fix/study-actions · GPT-6.2 Sol"],
    ["fix/study-tree", "Sonnet", "fix/study-tree · Sonnet"],
    ["fix/study-actions", null, "fix/study-actions"],
    [null, "GPT-6.2 Sol", "GPT-6.2 Sol"],
    [null, null, ""],
  ] as const)(
    "shows only available branch and model values (%s, %s)",
    (branch, modelLabel, expected) => {
      renderRow({ subagent: { title: "Study actions", branch, modelLabel } });
      expect(container.textContent).toBe(`Study actions${expected}`);
    },
  );

  it("keeps the model readable beside a truncated branch on one line", () => {
    const branch = "fix/ios-study/restore-exam-check-after-reopening-study-actions";
    const title = "Study actions after restoring the exam and reopening the study menu";
    renderRow({ subagent: { title, branch, modelLabel: "GPT-6.2 Sol" } });
    const titleNode = page.getByText(title).element();
    const branchNode = page.getByText(branch).element();
    const modelNode = page.getByText("GPT-6.2 Sol").element();
    expect(titleNode.scrollWidth).toBeGreaterThan(titleNode.clientWidth);
    expect(branchNode.scrollWidth).toBeGreaterThan(branchNode.clientWidth);
    expect(modelNode.scrollWidth).toBe(modelNode.clientWidth);
    expect(branchNode.getBoundingClientRect().top).toBe(modelNode.getBoundingClientRect().top);
    expect(branchNode.getBoundingClientRect().right).toBeLessThanOrEqual(
      modelNode.getBoundingClientRect().left,
    );
  });
});

describe("SidebarWorkspaceRowFrame", () => {
  it("ignores touch pointerenter/pointerleave events and bypasses WorkspaceHoverCard when compact", async () => {
    const workspace = makeWorkspace();
    const states: boolean[] = [];

    await act(async () => {
      root.render(
        <I18nextProvider i18n={i18n}>
          <SafeAreaProvider>
            <CompactViewportContext.Provider value={true}>
              <View testID="frame-host">
                <SidebarWorkspaceRowFrame workspace={workspace}>
                  {({ isHovered, hoverHandlers }) => {
                    states.push(isHovered);
                    return (
                      <View
                        testID="row-hover-target"
                        data-hovered={isHovered ? "true" : "false"}
                        {...hoverHandlers}
                      />
                    );
                  }}
                </SidebarWorkspaceRowFrame>
              </View>
            </CompactViewportContext.Provider>
          </SafeAreaProvider>
        </I18nextProvider>,
      );
    });

    const host = document.querySelector<HTMLElement>('[data-testid="frame-host"]');
    const target = document.querySelector<HTMLElement>('[data-testid="row-hover-target"]');
    expect(host).not.toBeNull();
    expect(target).not.toBeNull();
    // WorkspaceHoverCard bypassed when revealsWithoutHover is true: row-hover-target is direct child of frame-host.
    expect(target?.parentElement).toBe(host);
    expect(states[states.length - 1]).toBe(false);

    await act(async () => {
      target?.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerType: "touch" }),
      );
    });
    expect(states[states.length - 1]).toBe(false);

    await act(async () => {
      target?.dispatchEvent(
        new PointerEvent("pointerover", { bubbles: true, pointerType: "mouse" }),
      );
    });
    expect(states[states.length - 1]).toBe(true);

    // Touch leave must not clear an active mouse hover.
    await act(async () => {
      target?.dispatchEvent(
        new PointerEvent("pointerout", { bubbles: true, pointerType: "touch" }),
      );
    });
    expect(states[states.length - 1]).toBe(true);

    await act(async () => {
      target?.dispatchEvent(
        new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }),
      );
    });
    expect(states[states.length - 1]).toBe(false);
  });
});
