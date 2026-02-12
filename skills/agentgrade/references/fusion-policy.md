# Fusion Policy (Deterministic + Semantic)

Use this policy to combine deterministic telemetry scoring and semantic scoring.

## Lane Weights

- Deterministic lane base weight: `0.60`
- Semantic lane base weight: `0.40`

## Confidence Gate

Semantic confidence controls semantic influence:

- high (`>= 0.70`): apply full semantic weight (`0.40`)
- medium (`0.55-0.69`): interpolate semantic weight between `0.10` and `0.40`
- low (`< 0.55`): apply floor semantic weight (`0.10`)

Deterministic applied weight is `1 - semanticWeightApplied`.

## Final Score

`fusedScore = deterministicScore * deterministicWeightApplied + semanticScore * semanticWeightApplied`

`numericScore` should map to `fusedScore`.

## Confidence

Blend confidence using applied weights:

`finalConfidence = deterministicConfidence * deterministicWeightApplied + semanticConfidence * semanticWeightApplied`

Clamp to `[0.35, 0.95]`.

## Explainability Contract

Always emit:
- deterministic score and letter
- semantic score and confidence
- applied lane weights
- delta from deterministic baseline
- citations and key findings for semantic dimensions

## Fallback Behavior

If embedded semantic output is missing or invalid:
- keep deterministic baseline intact
- use heuristic semantic fallback
- emit explicit risk flags
