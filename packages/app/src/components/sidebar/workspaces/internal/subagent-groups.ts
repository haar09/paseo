import {
  getParentAddressFromLabels,
  PARENT_AGENT_ID_LABEL,
  PARENT_SERVER_ID_LABEL,
} from "@getpaseo/protocol/agent-labels";
import type { GetProvidersSnapshotResponseMessage } from "@getpaseo/protocol/messages";
import type { QueryClient } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import { shallow } from "zustand/vanilla/shallow";
import { resolveAgentModelSelection, shortModelLabel } from "@/composer/agent-controls/utils";
import { providersSnapshotQueryKey } from "@/data/providers-snapshot";
import { queryClient as defaultQueryClient } from "@/data/query-client";
import type { SidebarWorkspacePlacement } from "@/hooks/use-sidebar-workspaces-list";
import { resolveProviderSnapshotEntry } from "@/provider-selection/model-catalog";
import {
  type IndexedAgents,
  listChangedAgents,
  selectWorkspaceBucket,
} from "@/stores/session-agent-index";
import { type Agent, useSessionStore } from "@/stores/session-store";
import { isWorkspaceRootAgent } from "@/subagents/workspace-root-policy";
import { normalizeWorkspaceOpaqueId } from "@/utils/workspace-identity";

export interface SidebarSubagentLink {
  parentKey: string;
  agentId: string;
  title: string | null;
  modelLabel: string | null;
}

type Sessions = Readonly<Record<string, IndexedAgents | undefined>>;
type Links = ReadonlyMap<string, SidebarSubagentLink>;
type Snapshot = GetProvidersSnapshotResponseMessage["payload"];
const EMPTY_LINKS: Links = new Map();

interface SelectorOptions {
  rows: readonly SidebarWorkspacePlacement[];
  queryClient?: QueryClient | null;
}

function modelLabel(
  agent: Agent,
  readCatalog: (serverId: string, cwd: string | null) => Snapshot | undefined,
): string | null {
  const runtimeModelId = agent.runtimeInfo?.model;
  const configuredModelId = agent.model;
  if (!runtimeModelId?.trim() && !configuredModelId?.trim()) return null;

  const snapshot = readCatalog(agent.serverId, agent.cwd) ?? readCatalog(agent.serverId, null);
  const entry = resolveProviderSnapshotEntry(snapshot?.entries, agent.provider);
  const selection = resolveAgentModelSelection({
    models: entry?.models ?? null,
    runtimeModelId,
    configuredModelId,
    runtimeThinkingOptionId: null,
    explicitThinkingOptionId: null,
  });
  if (selection.selectedModel) return selection.displayModel;
  const id = shortModelLabel(selection.displayModel);
  const match = /^gpt-(\d+(?:\.\d+)?)(?:-([a-z])([a-z]*))?$/i.exec(id);
  if (!match) return id;
  const [, version, initial, rest] = match;
  if (!initial) return `GPT-${version}`;
  return `GPT-${version} ${initial.toUpperCase()}${rest}`;
}

function singleRoot(session: IndexedAgents, workspaceId: string): Agent | null {
  const bucket = selectWorkspaceBucket(session.agentIndex, workspaceId);
  if (!bucket) return null;
  let root: Agent | null = null;
  for (const agent of bucket.values()) {
    if (agent.archivedAt || agent.background) continue;
    const parent = agent.parentAgentId ? session.agents.get(agent.parentAgentId) : undefined;
    // Until the parent arrives, this could be another workspace root.
    if (agent.parentAgentId && !parent?.workspaceId) return null;
    if (!isWorkspaceRootAgent(agent, parent)) continue;
    if (root) return null;
    root = agent;
  }
  return root;
}

function parentWorkspaceId(session: IndexedAgents, child: Agent): string | null {
  const address = getParentAddressFromLabels(child.labels, child.serverId);
  if (!address || address.serverId !== child.serverId) return null;
  const parent = session.agents.get(address.agentId);
  if (!parent || parent.archivedAt || parent.background) return null;
  return normalizeWorkspaceOpaqueId(parent.workspaceId);
}

function removeCycles(links: Map<string, SidebarSubagentLink>): void {
  const visited = new Set<string>();
  for (const start of links.keys()) {
    if (visited.has(start)) continue;
    const path = new Set<string>();
    let key = start;
    while (!visited.has(key)) {
      const link = links.get(key);
      if (!link) break;
      visited.add(key);
      path.add(key);
      key = link.parentKey;
    }
    // Keep an incoming chain intact if only its destination is in a cycle.
    while (path.has(key)) {
      const link = links.get(key);
      if (!link) break;
      links.delete(key);
      key = link.parentKey;
    }
  }
}

export function selectSidebarSubagentLinks(
  sessions: Sessions,
  rows: readonly SidebarWorkspacePlacement[],
): Links {
  return createSidebarSubagentLinksSelector({ rows })({ sessions });
}

// Agent updates include token usage and timestamps. Only membership, parentage and displayed
// child facts can affect the map. The index skips every unchanged workspace bucket.
function needsGrouping(
  current: IndexedAgents,
  previous: IndexedAgents,
  links: Links,
  rows: ReadonlyMap<string, SidebarWorkspacePlacement>,
): boolean {
  if (current.agentIndex.ownership !== previous.agentIndex.ownership) return true;
  for (const { agent, previous: old } of listChangedAgents(current, previous)) {
    const row = rows.get(`${agent.serverId}:${agent.workspaceId}`);
    if (!row) continue;
    if (!old || old.archivedAt !== agent.archivedAt || old.background !== agent.background)
      return true;
    if (
      old.parentAgentId !== agent.parentAgentId ||
      old.labels[PARENT_AGENT_ID_LABEL] !== agent.labels[PARENT_AGENT_ID_LABEL] ||
      old.labels[PARENT_SERVER_ID_LABEL] !== agent.labels[PARENT_SERVER_ID_LABEL]
    )
      return true;
    if (links.get(row.workspaceKey)?.agentId !== agent.id) continue;
    if (
      old.title !== agent.title ||
      old.provider !== agent.provider ||
      old.cwd !== agent.cwd ||
      old.model !== agent.model ||
      old.runtimeInfo?.model !== agent.runtimeInfo?.model
    )
      return true;
  }
  return false;
}

function createLinkSource({ rows, queryClient }: SelectorOptions) {
  const visible = rows.filter((row) => row.projectViewKey && !row.background);
  const byKey = new Map(visible.map((row) => [`${row.serverId}:${row.workspaceId}`, row]));
  const serverIds = new Set(visible.map((row) => row.serverId));
  const indexes = new Map<string, IndexedAgents>();
  let previous: Links = EMPTY_LINKS;
  const client = queryClient ?? defaultQueryClient;
  const cache = client.getQueryCache();
  const catalogs = new Map<string, Snapshot | undefined>();

  // Remember misses too. A directory catalog arriving after the host fallback must take over.
  function readCatalog(serverId: string, cwd: string | null): Snapshot | undefined {
    const queryKey = providersSnapshotQueryKey(serverId, cwd);
    const { queryHash } = client.defaultQueryOptions({ queryKey });
    if (!catalogs.has(queryHash))
      catalogs.set(queryHash, cache.get<Snapshot>(queryHash)?.state.data);
    return catalogs.get(queryHash);
  }

  function catalogsChanged(): boolean {
    for (const [hash, data] of catalogs) {
      if (cache.get(hash)?.state.data !== data) return true;
    }
    return false;
  }

  function agentsChanged(sessions: Sessions): boolean {
    let changed = false;
    for (const id of serverIds) {
      const current = sessions[id];
      const last = indexes.get(id);
      if (last?.agentIndex === current?.agentIndex) continue;
      if (!current) {
        indexes.delete(id);
        changed = true;
        continue;
      }
      indexes.set(id, { agents: current.agents, agentIndex: current.agentIndex });
      changed ||= !last || needsGrouping(current, last, previous, byKey);
    }
    return changed;
  }

  function select({ sessions }: { sessions: Sessions }): Links {
    if (!agentsChanged(sessions) && !catalogsChanged()) return previous;
    catalogs.clear();
    const links = new Map<string, SidebarSubagentLink>();
    for (const row of visible) {
      const session = sessions[row.serverId];
      if (!session) continue;
      const child = singleRoot(session, row.workspaceId);
      if (!child) continue;
      const parentId = parentWorkspaceId(session, child);
      if (!parentId || parentId === row.workspaceId) continue;
      const parentRow = byKey.get(`${row.serverId}:${parentId}`);
      if (!parentRow || parentRow.projectViewKey !== row.projectViewKey) continue;
      const old = previous.get(row.workspaceKey);
      const link = {
        parentKey: parentRow.workspaceKey,
        agentId: child.id,
        title: child.title?.trim() || null,
        modelLabel: modelLabel(child, readCatalog),
      };
      links.set(row.workspaceKey, old && shallow(link, old) ? old : link);
    }
    removeCycles(links);
    if (!shallow(previous, links)) previous = links.size ? links : EMPTY_LINKS;
    return previous;
  }

  function subscribe(notify: () => void) {
    if (!visible.length) return () => {};
    const unsubscribe = useSessionStore.subscribe(notify);
    const unwatch = cache.subscribe(({ query }) => {
      if (catalogs.has(query.queryHash)) notify();
    });
    return () => {
      unsubscribe();
      unwatch();
    };
  }

  return { select, subscribe, getSnapshot: () => select(useSessionStore.getState()) };
}

export function createSidebarSubagentLinksSelector(options: SelectorOptions) {
  return createLinkSource(options).select;
}

export function useSidebarSubagentLinks({ rows, queryClient }: SelectorOptions): Links {
  const source = useMemo(() => createLinkSource({ rows, queryClient }), [rows, queryClient]);
  return useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
}
