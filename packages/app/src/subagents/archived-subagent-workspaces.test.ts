import { parentAddressLabels } from "@getpaseo/protocol/agent-labels";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionAgentIndex, updateSessionAgentIndex } from "@/stores/session-agent-index";
import type { Agent } from "@/stores/session-store";
import { createTestIdleAgent } from "@/test/agent";
import {
  createManagedSubagentArchiveBatch,
  useArchivedSubagentWorkspaces,
} from "./archived-subagent-workspaces";

const platform = vi.hoisted(() => ({ isIOS: true }));
vi.mock("@/constants/platform", () => platform);

const parent = { serverId: "host", agentId: "owner" };
const owner = createTestIdleAgent({
  id: parent.agentId,
  serverId: parent.serverId,
  title: "Main",
  workspaceId: "main",
});

function child(id: string, workspaceId: string): Agent {
  return {
    ...createTestIdleAgent({ id, workspaceId, serverId: parent.serverId, title: id }),
    parentAgentId: parent.agentId,
    labels: parentAddressLabels(parent),
  };
}

function batch(agents: Agent[], targets: Agent[]) {
  const members = new Map(agents.map((agent) => [agent.id, agent]));
  const agentIndex = updateSessionAgentIndex({
    serverId: parent.serverId,
    index: createSessionAgentIndex(),
    previous: new Map(),
    next: members,
  });
  const items = targets.map((agent) => ({
    address: { serverId: agent.serverId, agentId: agent.id },
    onError: vi.fn(),
  }));
  return createManagedSubagentArchiveBatch({
    parent,
    items,
    session: { agents: members, agentIndex },
  });
}

describe("archived subagent workspaces", () => {
  beforeEach(async () => {
    platform.isIOS = true;
    await useArchivedSubagentWorkspaces.persist.rehydrate();
    const state = useArchivedSubagentWorkspaces.getState();
    state.forget([...state.keys]);
  });

  it("remembers just the successful workspace when another archive fails", () => {
    const first = child("a", "one");
    const second = child("b", "two");
    const [success, failure] = batch([owner, first, second], [first, second]);
    expect(useArchivedSubagentWorkspaces.getState().keys.size).toBe(0);
    success.onConverged?.("archived");
    failure.onError?.(new Error("could not archive"));
    expect(useArchivedSubagentWorkspaces.getState().keys).toEqual(new Set(["host:one"]));
  });

  it("waits for all direct children sharing a workspace to converge", () => {
    const first = child("a", "shared");
    const second = child("b", "shared");
    const archived = { ...child("old", "shared"), archivedAt: new Date(0), labels: {} };
    const [a, b] = batch([owner, first, second, archived], [first, second]);
    b.onConverged?.("archived");
    expect(useArchivedSubagentWorkspaces.getState().keys.size).toBe(0);
    a.onConverged?.("archived");
    expect(useArchivedSubagentWorkspaces.getState().keys).toEqual(new Set(["host:shared"]));
  });

  it("keeps a shared workspace when one child fails, is restored or remains active", () => {
    const first = child("a", "shared");
    const second = child("b", "shared");
    const agents = [owner, first, second];
    const [a, b] = batch(agents, [first, second]);
    b.onError?.(new Error("still active"));
    a.onConverged?.("archived");
    expect(useArchivedSubagentWorkspaces.getState().keys.size).toBe(0);
    batch(agents, [first])[0].onConverged?.("archived");
    batch([owner, first], [first])[0].onConverged?.("active");
    expect(useArchivedSubagentWorkspaces.getState().keys.size).toBe(0);
  });

  it("protects the parent's own workspace and independent chats, including background agents", () => {
    const same = child("a", "main");
    const first = child("b", "shared");
    const second = child("c", "hidden");
    const peer = { ...owner, id: "peer", workspaceId: "shared" };
    const hidden = { ...owner, id: "service", workspaceId: "hidden", background: true };
    const targets = [same, first, second];
    for (const item of batch([owner, peer, hidden, ...targets], targets)) {
      item.onConverged?.("archived");
    }
    expect(useArchivedSubagentWorkspaces.getState().keys.size).toBe(0);
  });

  it("ignores missing, detached and remote parents even when agent IDs collide", () => {
    const local = child("a", "one");
    const remote = { ...local, serverId: "other" };
    const differentParent = {
      ...child("b", "two"),
      labels: parentAddressLabels({ ...parent, serverId: "other" }),
    };
    const detached = { ...child("c", "three"), parentAgentId: null, labels: {} };
    const entries = batch(
      [owner, local, differentParent, detached],
      [remote, differentParent, detached],
    );
    for (const item of entries) item.onConverged?.("archived");
    batch([local], [local])[0].onConverged?.("archived");
    expect(useArchivedSubagentWorkspaces.getState().keys.size).toBe(0);
  });

  it("persists host-scoped markers and preserves the same set for repeated updates", async () => {
    const store = useArchivedSubagentWorkspaces;
    store.getState().remember(["host:work", "other:work"]);
    const keys = store.getState().keys;
    store.getState().remember(["host:work"]);
    store.getState().forget(["host:unrelated"]);
    expect(store.getState().keys).toBe(keys);
    const restoring = store.persist.rehydrate();
    store.getState().forget(["host:work"]);
    store.getState().remember(["host:new"]);
    await restoring;
    await store.persist.rehydrate();
    expect(store.getState().keys).toEqual(new Set(["other:work", "host:new"]));
  });

  it("leaves other platforms' archive requests unchanged", () => {
    platform.isIOS = false;
    const target = child("a", "one");
    const [item] = batch([owner, target], [target]);
    expect(item).toEqual({
      serverId: "host",
      agentId: "a",
      desired: "archived",
      onError: expect.any(Function),
    });
    expect(useArchivedSubagentWorkspaces.getState().keys.size).toBe(0);
  });
});
