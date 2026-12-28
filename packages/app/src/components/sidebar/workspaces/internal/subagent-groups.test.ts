import { QueryClient } from "@tanstack/react-query";
import { PARENT_AGENT_ID_LABEL, PARENT_SERVER_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { describe, expect, it } from "vitest";
import { providersSnapshotQueryKey } from "@/data/providers-snapshot";
import type { SidebarWorkspacePlacement } from "@/hooks/use-sidebar-workspaces-list";
import {
  createSessionAgentIndex,
  updateSessionAgentIndex,
  type IndexedAgents,
} from "@/stores/session-agent-index";
import type { Agent } from "@/stores/session-store";
import { createTestIdleAgent } from "@/test/agent";
import { countFieldReads } from "@/test/count-field-reads";
import { createSidebarSubagentLinksSelector, selectSidebarSubagentLinks } from "./subagent-groups";

function row(workspaceId: string): SidebarWorkspacePlacement {
  return {
    workspaceKey: `srv:${workspaceId}`,
    serverId: "srv",
    workspaceId,
    projectViewKey: "project",
    projectKind: "git",
    projectName: "Project",
    workspaceKind: "worktree",
    name: workspaceId,
  };
}

function agent(id: string, parentAgentId: string | null = null): Agent {
  return {
    ...createTestIdleAgent({ id, workspaceId: id, title: `Task ${id}`, serverId: "srv" }),
    parentAgentId,
    labels: parentAgentId ? { [PARENT_AGENT_ID_LABEL]: parentAgentId } : {},
  };
}

function session(list: Agent[], previous?: IndexedAgents): IndexedAgents {
  const agents = new Map(list.map((item) => [item.id, item]));
  const agentIndex = updateSessionAgentIndex({
    serverId: "srv",
    index: previous?.agentIndex ?? createSessionAgentIndex(),
    previous: previous?.agents ?? new Map(),
    next: agents,
  });
  return { agents, agentIndex };
}

describe("selectSidebarSubagentLinks", () => {
  it("links five separate child workspaces to the parent even after its work completes", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const rows = [...ids, "parent"].map(row);
    const parent = { ...agent("parent"), waitingOn: 0 };
    const children = ids.map((id) => agent(id, parent.id));
    const links = selectSidebarSubagentLinks({ srv: session([parent, ...children]) }, rows);
    expect(links.size).toBe(5);
    for (const id of ids) {
      expect(links.get(`srv:${id}`)).toEqual({
        parentKey: "srv:parent",
        agentId: id,
        title: `Task ${id}`,
        modelLabel: null,
      });
    }
  });

  const rows = [row("parent"), row("child")];
  const parent = agent("parent");
  const child = agent("child", "parent");

  it("uses the exact parent agent in a multi-chat workspace and ignores in-workspace helpers", () => {
    const owner = { ...agent("owner"), workspaceId: "parent" };
    const task = { ...agent("task", "owner"), workspaceId: "child" };
    const helper = { ...agent("helper", "task"), workspaceId: "child" };
    const archived = { ...agent("old"), workspaceId: "child", archivedAt: new Date(0) };
    const background = { ...agent("service"), workspaceId: "child", background: true };
    const srv = session([owner, parent, task, helper, archived, background]);
    expect(selectSidebarSubagentLinks({ srv }, rows)).toEqual(
      new Map([
        [
          "srv:child",
          { parentKey: "srv:parent", agentId: "task", title: "Task task", modelLabel: null },
        ],
      ]),
    );
  });

  it("keeps a workspace with multiple roots independent, including while ownership is unresolved", () => {
    for (const other of [agent("peer"), agent("peer", "parent"), agent("peer", "missing")]) {
      const srv = session([parent, child, { ...other, workspaceId: "child" }]);
      expect(selectSidebarSubagentLinks({ srv }, rows).size).toBe(0);
    }
  });

  it("keeps rows independent until the parent record and visible row are both present", () => {
    const srv = session([parent, child]);
    expect(selectSidebarSubagentLinks({}, rows).size).toBe(0);
    expect(selectSidebarSubagentLinks({ srv: session([child]) }, rows).size).toBe(0);
    expect(selectSidebarSubagentLinks({ srv }, [row("child")]).size).toBe(0);
    expect(
      selectSidebarSubagentLinks({ srv }, [row("child"), { ...row("parent"), background: true }])
        .size,
    ).toBe(0);
    expect(
      selectSidebarSubagentLinks({ srv }, [
        row("child"),
        { ...row("parent"), projectViewKey: "other" },
      ]).size,
    ).toBe(0);
    const unowned = rows.map((item) => ({ ...item, projectViewKey: null }));
    expect(selectSidebarSubagentLinks({ srv }, unowned).size).toBe(0);
  });

  it("ignores archived or background agents on either side", () => {
    for (const hidden of [{ archivedAt: new Date(0) }, { background: true }]) {
      const hiddenParent = session([{ ...parent, ...hidden }, child]);
      const hiddenChild = session([parent, { ...child, ...hidden }]);
      expect(selectSidebarSubagentLinks({ srv: hiddenParent }, rows).size).toBe(0);
      expect(selectSidebarSubagentLinks({ srv: hiddenChild }, rows).size).toBe(0);
    }
  });

  it("never resolves a remote parent to a local agent with the same id", () => {
    const labels = { ...child.labels, [PARENT_SERVER_ID_LABEL]: "remote" };
    const srv = session([parent, { ...child, labels }]);
    expect(selectSidebarSubagentLinks({ srv }, rows).size).toBe(0);
  });

  it("keeps valid direct links through several levels and drops cycles independently of row order", () => {
    const cycle = [agent("a", "b"), agent("b", "c"), agent("c", "a")];
    const chain = [parent, child, agent("leaf", "child")];
    const list = [...cycle, ...chain];
    const srv = session(list);
    const placements = list.map((item) => row(item.id));
    for (const order of [placements, placements.toReversed()]) {
      const links = selectSidebarSubagentLinks({ srv }, order);
      expect(links.size).toBe(2);
      expect(links.get("srv:child")?.parentKey).toBe("srv:parent");
      expect(links.get("srv:leaf")?.parentKey).toBe("srv:child");
    }
  });

  it("uses each child's own model or hides a missing model without borrowing the parent's", () => {
    const srv = session([
      { ...parent, model: "parent-model" },
      { ...child, title: " ", model: "   " },
      { ...agent("configured", parent.id), model: "openai/gpt-6.2-sol" },
      {
        ...agent("runtime", parent.id),
        runtimeInfo: { provider: "claude", sessionId: null, model: " Opus 5 " },
      },
    ]);
    const links = selectSidebarSubagentLinks({ srv }, [...rows, row("configured"), row("runtime")]);
    expect(links.get("srv:child")).toEqual({
      parentKey: "srv:parent",
      agentId: "child",
      title: null,
      modelLabel: null,
    });
    expect(links.get("srv:configured")?.modelLabel).toBe("GPT-6.2 Sol");
    expect(links.get("srv:runtime")?.modelLabel).toBe("Opus 5");
  });

  it("reads a cached runtime alias for the child's directory and otherwise shares the host catalog", () => {
    const queryClient = new QueryClient();
    const model = { provider: "claude", id: "opus", label: "Opus 5", aliases: ["latest"] };
    queryClient.setQueryData(providersSnapshotQueryKey("srv"), {
      entries: [{ provider: "claude", models: [model] }],
    });
    queryClient.setQueryData(providersSnapshotQueryKey("srv", child.cwd), {
      entries: [{ provider: "claude", models: [{ ...model, label: "Workspace Opus" }] }],
    });
    const runtimeInfo = { provider: "claude", sessionId: null, model: "latest" };
    const srv = session([
      parent,
      { ...child, model: "configured", runtimeInfo },
      { ...agent("other", parent.id), cwd: "/other", model: "opus" },
    ]);
    const select = createSidebarSubagentLinksSelector({
      rows: [...rows, row("other")],
      queryClient,
    });
    const links = select({ sessions: { srv } });
    expect(links.get("srv:child")?.modelLabel).toBe("Workspace Opus");
    expect(links.get("srv:other")?.modelLabel).toBe("Opus 5");
    expect(queryClient.getQueryCache().getAll()).toHaveLength(2);
    queryClient.clear();
  });

  it("refreshes model labels when catalogs arrive after the agents without fetching", () => {
    const queryClient = new QueryClient();
    const select = createSidebarSubagentLinksSelector({ rows, queryClient });
    const state = { sessions: { srv: session([parent, { ...child, model: "opus" }]) } };
    const first = select(state);
    expect(first.get("srv:child")?.modelLabel).toBe("opus");
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);

    function catalog(label: string) {
      return {
        entries: [{ provider: "claude", models: [{ provider: "claude", id: "opus", label }] }],
      };
    }

    queryClient.setQueryData(providersSnapshotQueryKey("other-host"), catalog("Unrelated"));
    expect(select(state)).toBe(first);
    queryClient.setQueryData(providersSnapshotQueryKey("srv"), catalog("Shared Opus"));
    expect(select(state).get("srv:child")?.modelLabel).toBe("Shared Opus");
    const queryKey = providersSnapshotQueryKey("srv", child.cwd);
    queryClient.setQueryData(queryKey, catalog("Local Opus"));
    expect(select(state).get("srv:child")?.modelLabel).toBe("Local Opus");
    queryClient.removeQueries({ queryKey });
    expect(select(state).get("srv:child")?.modelLabel).toBe("Shared Opus");
    queryClient.clear();
  });

  it("skips unchanged workspaces and catalog models while a child streams tokens", () => {
    const queryClient = new QueryClient();
    const key = providersSnapshotQueryKey("srv", child.cwd);
    const model = { provider: "claude", id: "opus", label: "Opus" };
    queryClient.setQueryData(key, { entries: [{ provider: "claude", models: [model] }] });
    const owner = agent("parent");
    const worker = { ...child, model: "opus" };
    const sibling = { ...agent("other", parent.id), model: "opus" };
    const select = createSidebarSubagentLinksSelector({
      rows: [...rows, row("other")],
      queryClient,
    });
    const initial = session([owner, worker, sibling]);
    const links = select({ sessions: { srv: initial } });
    const updated = { ...worker, lastUsage: { outputTokens: 52 }, updatedAt: new Date(5000) };
    const streamed = session([owner, updated, sibling], initial);
    const reads = countFieldReads([owner, sibling, model]);
    expect(select({ sessions: { srv: streamed } })).toBe(links);
    expect(reads()).toBe(0);
    queryClient.clear();
  });

  it("preserves links during token updates and replaces only the changed task when details change", () => {
    const sibling = agent("other", parent.id);
    const select = createSidebarSubagentLinksSelector({ rows: [...rows, row("other")] });
    const initial = session([parent, child, sibling]);
    const links = select({ sessions: { srv: initial } });
    expect(select({ sessions: { srv: { ...initial } } })).toBe(links);

    const streamed = session([parent, { ...child, updatedAt: new Date(5000) }, sibling], initial);
    expect(select({ sessions: { srv: streamed } })).toBe(links);

    const renamed = session([parent, { ...child, title: " New task " }, sibling], streamed);
    const changed = select({ sessions: { srv: renamed } });
    expect(changed.get("srv:child")?.title).toBe("New task");
    expect(changed.get("srv:other")).toBe(links.get("srv:other"));
    const switched = session(
      [parent, { ...child, title: "New task", model: "Fable 5" }, sibling],
      renamed,
    );
    expect(select({ sessions: { srv: switched } }).get("srv:child")?.modelLabel).toBe("Fable 5");

    const moved = session([parent, agent("child", "other"), sibling], switched);
    expect(select({ sessions: { srv: moved } }).get("srv:child")?.parentKey).toBe("srv:other");
    const detached = session([parent, agent("child"), sibling], moved);
    expect(select({ sessions: { srv: detached } }).has("srv:child")).toBe(false);
  });
});
