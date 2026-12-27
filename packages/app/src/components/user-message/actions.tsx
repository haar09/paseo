import type { ReactNode } from "react";
import type { AgentCapabilityFlags } from "@getpaseo/protocol/agent-types";
import type { RewindMode } from "@/components/rewind";

export interface PromptActionsProps {
  message: string;
  capabilities?: AgentCapabilityFlags;
  busy: boolean;
  onRewind: (input: { mode: RewindMode; rewoundText: string }) => Promise<void>;
  children: ReactNode;
}

export function PromptActions({ children }: PromptActionsProps) {
  return children;
}
