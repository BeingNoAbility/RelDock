import {
  TrustSignalsSchema,
  type CrossRegistryCheck,
  type TrustLabel,
  type TrustSignals,
  type TrustTier,
} from '@reldock/schema';

export interface TrustInputs {
  repoPinned: boolean;
  hasDigest: boolean;
  immutableRelease: boolean;
  hasAttestation: boolean;
  flathubVerified: boolean;
  fdroidListed: boolean;
  crossRegistry: readonly CrossRegistryCheck[];
  frozen: boolean;
  freezeReasons: readonly string[];
}

function resolveTierAndLabel(inputs: TrustInputs): { tier: TrustTier; label: TrustLabel } {
  if (inputs.frozen) {
    return { tier: 'C', label: 'direct-from-source' };
  }
  const hasMismatch = inputs.crossRegistry.some((c) => c.status === 'mismatch');
  const hasVerified = inputs.crossRegistry.some((c) => c.status === 'verified');
  if (hasVerified && !hasMismatch) {
    return { tier: 'A', label: 'cross-registry-verified' };
  }
  const hasProvenance =
    inputs.immutableRelease ||
    inputs.hasAttestation ||
    inputs.flathubVerified ||
    inputs.fdroidListed;
  if (hasProvenance) {
    return { tier: 'B', label: 'provenance-verified' };
  }
  return { tier: 'C', label: 'direct-from-source' };
}

export function computeTrustSignals(inputs: TrustInputs): TrustSignals {
  const { tier, label } = resolveTierAndLabel(inputs);
  return TrustSignalsSchema.parse({
    tier,
    label,
    repoPinned: inputs.repoPinned,
    hasDigest: inputs.hasDigest,
    immutableRelease: inputs.immutableRelease,
    hasAttestation: inputs.hasAttestation,
    flathubVerified: inputs.flathubVerified,
    fdroidListed: inputs.fdroidListed,
    crossRegistry: [...inputs.crossRegistry],
    frozen: inputs.frozen,
    freezeReasons: [...inputs.freezeReasons],
  });
}
