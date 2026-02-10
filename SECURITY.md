# Security Policy

## Reporting a Vulnerability

Please do not open public issues for suspected vulnerabilities.

Report vulnerabilities privately to:

- `security@agentgrade.dev`

Include:

- affected version
- reproduction steps
- impact assessment
- mitigation ideas (if available)

## Response Targets

- Acknowledgement: within 3 business days
- Initial triage: within 7 business days
- Remediation timeline: based on severity and exploitability

## Scope Priorities

- Hook configuration mutation safety
- Local artifact integrity (`.agentgrade/`)
- CLI command execution boundaries
- Any authentication/authorization in future network features
