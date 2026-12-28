import { PARENT_AGENT_ID_LABEL, PARENT_SERVER_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { describe, expect, it } from "vitest";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import { createSessionAgentIndex, updateSessionAgentIndex } from "@/stores/session-agent-index";
import { createTestIdleAgent } from "@/test/agent";
import { archivedChildDisposition, confirmedArchivedChildren } from "./archived-child-visibility";

const entry = {
  serverId: "srv",
  workspaceId: "child",
  workspaceKey: "srv:child",
  statusBucket: "done",
} as SidebarWorkspaceEntry;
const child = createTestIdleAgent({
  title: "Test",
  id: "task",
  workspaceId: "child",
  serverId: "srv",
});
const owner = createTestIdleAgent({
  title: "Parent",
  id: "owner",
  workspaceId: "parent",
  serverId: "srv",
});
const history = {
  workspaceId: "child",
  archivedAt: "2026-12-28T15:00:00Z",
  labels: { [PARENT_AGENT_ID_LABEL]: "owner" },
};
function session(chats = [owner]) {
  const agents = new Map(chats.map((agent) => [agent.id, agent]));
  return {
    hasHydratedAgents: true,
    agents,
    agentIndex: updateSessionAgentIndex({
      serverId: "srv",
      index: createSessionAgentIndex(),
      previous: new Map(),
      next: agents,
    }),
  };
}

describe("archived child visibility", () => {
  it("hides only after confirmation and hydration, including when the server removes an archived chat", () => {
    expect(archivedChildDisposition(entry, undefined)).toBe("keep");
    expect(archivedChildDisposition(entry, { ...session(), hasHydratedAgents: false })).toBe(
      "keep",
    );
    expect(
      archivedChildDisposition(entry, session([owner, { ...child, archivedAt: new Date() }])),
    ).toBe("hide");
    expect(archivedChildDisposition(entry, session())).toBe("hide");
  });
  it("forgets the marker if any chat returns, including an independent or background chat", () => {
    for (const live of [child, { ...child, id: "other" }, { ...child, background: true }]) {
      expect(archivedChildDisposition(entry, session([owner, live]))).toBe("forget");
    }
  });
  it("keeps pinned workspaces and work in progress available", () => {
    for (const extra of [
      { pinnedAt: "2026-12-28" },
      { hasRunningScripts: true },
      { waitingOn: 1 },
      { heartbeatCount: 1 },
      { statusBucket: "running" as const },
      { statusBucket: "needs_input" as const },
    ]) {
      expect(archivedChildDisposition({ ...entry, ...extra }, session())).toBe("keep");
    }
  });
  it("requires complete, same-host ownership evidence to recover a prior archive", () => {
    const matches = (rows: (typeof history)[], more = false) =>
      confirmedArchivedChildren(entry, "parent", session().agents, rows, more);
    expect(matches([history])).toBe(true);
    expect(matches([])).toBe(false);
    expect(matches([history], true)).toBe(false);
    expect(matches([{ ...history, archivedAt: "" }])).toBe(false);
    expect(matches([{ ...history, workspaceId: "different" }])).toBe(false);
    expect(matches([history, { ...history, labels: { [PARENT_AGENT_ID_LABEL]: "" } }])).toBe(false);
    const remote = {
      ...history,
      labels: { ...history.labels, [PARENT_SERVER_ID_LABEL]: "remote" },
    };
    expect(matches([remote])).toBe(false);
    expect(confirmedArchivedChildren(entry, "parent", new Map(), [history], false)).toBe(false);
    expect(confirmedArchivedChildren(entry, "child", session().agents, [history], false)).toBe(
      false,
    );
  });
});
