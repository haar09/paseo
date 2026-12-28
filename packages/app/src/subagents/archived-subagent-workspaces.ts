import type { AgentAddress } from "@getpaseo/protocol/addresses";
import { getParentAddressFromLabels } from "@getpaseo/protocol/agent-labels";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { z } from "zod";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { isIOS } from "@/constants/platform";
import type { SetAgentArchiveDesiredBatchItem } from "@/runtime/agent-archive-reconciler";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { type IndexedAgents, selectWorkspaceBucket } from "@/stores/session-agent-index";
import type { Agent } from "@/stores/session-store";
import { normalizeWorkspaceOpaqueId } from "@/utils/workspace-identity";
import type { ArchiveFinishedManagedBatchItem } from "./archive-finished";

interface ArchivedSubagentWorkspaces {
  keys: ReadonlySet<string>;
  remember(keys: readonly string[]): void;
  forget(keys: readonly string[]): void;
}

const PersistedSchema = z.strictObject({ keys: z.array(z.string()) });

// Early history results can arrive while AsyncStorage is restoring an older set.
let restoring: Array<() => void> | null = null;

export const useArchivedSubagentWorkspaces = create<ArchivedSubagentWorkspaces>()(
  persist<ArchivedSubagentWorkspaces, [], [], z.infer<typeof PersistedSchema>>(
    (set, get) => {
      function update(keys: readonly string[], action: "add" | "delete") {
        if (!isIOS || !keys.length) return;
        if (restoring) {
          restoring.push(() => update(keys, action));
          return;
        }
        const current = get().keys;
        const next = new Set(current);
        for (const key of keys) next[action](key);
        if (next.size !== current.size) set({ keys: next });
      }
      return {
        keys: new Set<string>(),
        remember: (keys) => update(keys, "add"),
        forget: (keys) => update(keys, "delete"),
      };
    },
    {
      name: "archived-subagent-workspaces",
      skipHydration: !isIOS,
      storage: createValidatedPersistStorage(AsyncStorage, PersistedSchema),
      partialize: ({ keys }) => ({ keys: [...keys] }),
      merge: (saved, state) => {
        const parsed = PersistedSchema.safeParse(saved);
        if (!parsed.success) return state;
        return { ...state, keys: new Set(parsed.data.keys) };
      },
      onRehydrateStorage: () => {
        restoring ??= [];
        return () => {
          const actions = restoring;
          restoring = null;
          for (const apply of actions ?? []) apply();
        };
      },
    },
  ),
);

interface ManagedBatch {
  parent: AgentAddress;
  items: readonly ArchiveFinishedManagedBatchItem[];
  session: IndexedAgents | undefined;
}

function childWorkspaceId(agent: Agent | undefined, parent: AgentAddress): string | null {
  if (!agent || agent.background || agent.archivedAt || agent.serverId !== parent.serverId)
    return null;
  const address = getParentAddressFromLabels(agent.labels, agent.serverId);
  if (address?.serverId !== parent.serverId || address.agentId !== parent.agentId) return null;
  return normalizeWorkspaceOpaqueId(agent.workspaceId);
}

// The active directory can drop a child before its archive request resolves. Capture the
// workspace and all its live members before the optimistic batch changes the session.
export function createManagedSubagentArchiveBatch({
  parent,
  items,
  session,
}: ManagedBatch): SetAgentArchiveDesiredBatchItem[] {
  const batch: SetAgentArchiveDesiredBatchItem[] = items.map(({ address, onError }) => ({
    ...address,
    desired: "archived",
    onError,
  }));
  if (!isIOS || !session) return batch;
  const owner = session.agents.get(parent.agentId);
  const ownerWorkspace = normalizeWorkspaceOpaqueId(owner?.workspaceId);
  if (!ownerWorkspace || owner?.archivedAt || owner?.serverId !== parent.serverId) return batch;

  const byWorkspace = new Map<string, SetAgentArchiveDesiredBatchItem[]>();
  for (const item of batch) {
    if (item.serverId !== parent.serverId) continue;
    const workspaceId = childWorkspaceId(session.agents.get(item.agentId), parent);
    if (!workspaceId || workspaceId === ownerWorkspace) continue;
    const group = byWorkspace.get(workspaceId) ?? [];
    group.push(item);
    byWorkspace.set(workspaceId, group);
  }

  for (const [workspaceId, group] of byWorkspace) {
    const bucket = selectWorkspaceBucket(session.agentIndex, workspaceId);
    if (!bucket) continue;
    const pending = new Set(group.map((item) => item.agentId));
    const shared = [...bucket.values()].some(
      (agent) => !agent.archivedAt && !pending.has(agent.id),
    );
    if (shared) continue;
    const key = `${parent.serverId}:${workspaceId}`;
    for (const item of group) {
      const { agentId } = item;
      item.onConverged = (state) => {
        if (state !== "archived") return;
        pending.delete(agentId);
        if (!pending.size) useArchivedSubagentWorkspaces.getState().remember([key]);
      };
    }
  }
  return batch;
}
