import type { ArtifactRef } from "../event/envelopeV1.js";

export type KernelAction = string;

export type PdpDecideRequestV1 = {
  principal_id: string;
  action: KernelAction;
  org_id: string;
  workspace_id: string;
  artifact_ref: ArtifactRef;
  correlation_id?: string;
  causation_id?: string;
  context?: Record<string, string | number | boolean | null>;
};

export type PdpDecideResponseV1 = {
  allowed: boolean;
  decision_id: string;
  policy_ids: string[];
  reason?: string;
  obligations?: Record<string, string | number | boolean | null>;
};
