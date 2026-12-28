import type { TFunction } from "i18next";
import Bot from "lucide-react-native/icons/bot";
import { useTranslation } from "react-i18next";
import type { ToolCallDetail } from "@getpaseo/protocol/agent-types";
import { ExpandableBadge } from "@/components/message";
import { useToolCallSheet } from "@/components/tool-call-sheet";
import { useSettings } from "@/hooks/use-settings";
import { providerSubagentTabLabel } from "@/panels/tab-labels";
import { useToolCallPresentation } from "@/tool-calls/use-tool-call-presentation";
import type { AgentToolCallData } from "@/types/stream";
import { openPreferredWorkspaceTarget } from "@/workspace-tabs/open-beside";
import { findProviderSubagentForCall } from "./provider-index";
import { useProviderSubagentStore } from "./provider-store";

interface SubagentLaunchRowProps {
  serverId: string;
  parentAgentId: string;
  workspaceKey?: string;
  call: AgentToolCallData;
  detail: Extract<ToolCallDetail, { type: "sub_agent" }>;
  isLastInSequence: boolean;
}

function statusLabel(t: TFunction, status: AgentToolCallData["status"], linked: boolean) {
  switch (status) {
    case "failed":
      return t("sidebar.statusBucket.failed");
    case "canceled":
      return t("workspace.git.pr.accessibility.checkStatus.cancelled");
    case "completed":
      return t("sidebar.statusBucket.done");
    default:
      // A launch alone cannot tell us whether the child is still working.
      return linked ? t("sidebar.statusBucket.working") : undefined;
  }
}

// A launch marks where the parent delegated work. Only the child transcript owns its progress.
export function SubagentLaunchRow({
  serverId,
  parentAgentId,
  workspaceKey,
  call,
  detail,
  isLastInSequence,
}: SubagentLaunchRowProps) {
  const { t } = useTranslation();
  const child = useProviderSubagentStore((state) =>
    findProviderSubagentForCall(state.descriptors, serverId, parentAgentId, call.callId),
  );
  const preferences = useSettings((settings) => settings.openInSidePane);
  const { openToolCall } = useToolCallSheet();
  const presentation = useToolCallPresentation({
    serverId,
    toolName: call.name,
    status: call.status,
    detail,
    error: call.error,
  });
  const title =
    child?.title?.trim() || detail.subAgentType?.trim() || providerSubagentTabLabel(null);
  const task = child?.description?.trim() || detail.description?.trim();
  // Older hosts can retain a running launch long after the child has exited.
  const status = child?.status ?? call.status;
  const state = statusLabel(t, status, Boolean(child));
  const open = () => {
    if (child && workspaceKey) {
      openPreferredWorkspaceTarget({
        workspaceKey,
        source: "subagents",
        preferences,
        target: { kind: "provider_subagent", parentAgentId, subagentId: child.id },
      });
      return;
    }
    openToolCall({
      toolName: call.name,
      displayName: title,
      icon: Bot,
      detail: task ? { type: "plain_text", text: task } : undefined,
      errorText: presentation.errorText,
    });
  };
  return (
    <ExpandableBadge
      testID="subagent-launch"
      label={title}
      secondaryLabel={[state, task !== title ? task : undefined].filter(Boolean).join(" · ")}
      icon={Bot}
      isExpanded={false}
      isError={status === "failed"}
      isLastInSequence={isLastInSequence}
      onToggle={(child && workspaceKey) || task || presentation.errorText ? open : undefined}
    />
  );
}
