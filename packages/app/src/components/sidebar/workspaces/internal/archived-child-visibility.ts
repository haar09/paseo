import { getParentAddressFromLabels } from "@getpaseo/protocol/agent-labels";
import { useEffect, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { isIOS } from "@/constants/platform";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { selectWorkspaceBucket } from "@/stores/session-agent-index";
import { useSessionStore, type Agent, type SessionState } from "@/stores/session-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { useArchivedSubagentWorkspaces } from "@/subagents/archived-subagent-workspaces";

type Entries = ReadonlyMap<string, SidebarWorkspaceEntry>;
interface HistoryAgent {
  workspaceId?: string | null;
  labels?: Record<string, string>;
  archivedAt?: string | null;
}

// A workspace archive can remove the checkout. Archiving finished agents only affects
// their visibility here. Any surviving or newly opened chat cancels the suppression.
export function archivedChildDisposition(
  row: SidebarWorkspaceEntry,
  session: Pick<SessionState, "agentIndex" | "hasHydratedAgents"> | undefined,
) {
  if (!session?.hasHydratedAgents) return "keep";
  const bucket = selectWorkspaceBucket(session.agentIndex, row.workspaceId);
  if (bucket) {
    for (const agent of bucket.values()) if (!agent.archivedAt) return "forget";
  }
  if (
    row.pinnedAt ||
    row.hasRunningScripts ||
    row.heartbeatCount ||
    row.waitingOn ||
    row.statusBucket === "running" ||
    row.statusBucket === "needs_input"
  )
    return "keep";
  return "hide";
}

export function confirmedArchivedChildren(
  row: SidebarWorkspaceEntry,
  parentWorkspaceId: string,
  agents: ReadonlyMap<string, Agent>,
  history: readonly HistoryAgent[],
  hasMore: boolean,
): boolean {
  if (hasMore || !history.length || parentWorkspaceId === row.workspaceId) return false;
  return history.every((child) => {
    if (!child.archivedAt || child.workspaceId !== row.workspaceId || !child.labels) return false;
    const owner = getParentAddressFromLabels(child.labels, row.serverId);
    return (
      owner?.serverId === row.serverId &&
      agents.get(owner.agentId)?.workspaceId === parentWorkspaceId
    );
  });
}

// Earlier clients archived the chats without recording which rows to hide. Only
// investigate empty derived workspaces. Never infer ownership from a name or branch.
const checked = new WeakMap<object, Set<string>>();
async function recoverHistory(serverId: string, rows: readonly SidebarWorkspaceEntry[]) {
  const client = getHostRuntimeStore().getClient(serverId);
  if (!client?.fetchAgentHistory) return;
  const seen = checked.get(client) ?? new Set<string>();
  checked.set(client, seen);
  for (const row of rows) {
    if (
      seen.has(row.workspaceId) ||
      useArchivedSubagentWorkspaces.getState().keys.has(row.workspaceKey)
    )
      continue;
    const session = useSessionStore.getState().sessions[serverId];
    const parentId = session?.workspaces.get(row.workspaceId)?.parentWorkspaceId;
    if (!parentId || archivedChildDisposition(row, session) !== "hide") continue;
    seen.add(row.workspaceId);
    try {
      const reply = await client.fetchAgentHistory({
        filter: { workspaceId: row.workspaceId, includeArchived: true, includeBackground: true },
        page: { limit: 32 },
      });
      const latest = useSessionStore.getState().sessions[serverId];
      if (
        !latest ||
        latest.workspaces.get(row.workspaceId)?.parentWorkspaceId !== parentId ||
        archivedChildDisposition(row, latest) !== "hide"
      )
        continue;
      if (
        confirmedArchivedChildren(
          row,
          parentId,
          latest.agents,
          reply.entries.map(({ agent }) => agent),
          reply.pageInfo.hasMore,
        )
      ) {
        useArchivedSubagentWorkspaces.getState().remember([row.workspaceKey]);
      }
    } catch {
      // Hosts without history and disconnected hosts leave the original row visible.
      seen.delete(row.workspaceId);
      return;
    }
  }
}

export function useHiddenArchivedChildren(entries: Entries): ReadonlySet<string> {
  const markers = useArchivedSubagentWorkspaces((s) => s.keys);
  const candidates = useMemo(() => {
    const byHost = new Map<string, SidebarWorkspaceEntry[]>();
    if (isIOS)
      for (const row of entries.values()) {
        const rows = byHost.get(row.serverId);
        if (rows) rows.push(row);
        else byHost.set(row.serverId, [row]);
      }
    return byHost;
  }, [entries]);
  const ready = useSessionStore(
    useShallow((s) =>
      Array.from(candidates.keys()).filter((id) => s.sessions[id]?.hasHydratedAgents),
    ),
  );
  useEffect(() => {
    for (const id of ready) void recoverHistory(id, candidates.get(id) ?? []);
  }, [candidates, ready]);

  const marked = useMemo(() => {
    const rows: SidebarWorkspaceEntry[] = [];
    if (isIOS)
      for (const key of markers) {
        const row = entries.get(key);
        if (row) rows.push(row);
      }
    return rows;
  }, [entries, markers]);
  const states = useSessionStore(
    useShallow((s) => marked.map((row) => archivedChildDisposition(row, s.sessions[row.serverId]))),
  );
  const terminals = useWorkspaceLayoutStore(
    useShallow((s) =>
      marked.map((row) =>
        s.getWorkspaceTabs(row.workspaceKey).some((tab) => tab.target.kind === "terminal"),
      ),
    ),
  );
  useEffect(() => {
    const reused = marked.filter((_, i) => states[i] === "forget");
    if (reused.length)
      useArchivedSubagentWorkspaces.getState().forget(reused.map((row) => row.workspaceKey));
  }, [marked, states]);

  return useMemo(
    () =>
      new Set(
        marked
          .filter((_, i) => states[i] === "hide" && !terminals[i])
          .map((row) => row.workspaceKey),
      ),
    [marked, states, terminals],
  );
}
