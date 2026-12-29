# Contributing to Markstone App

Read the root plan and the current evidence ledger. For code work, branch from the current default branch and use a short descriptive name such as `android/draft-retry`. Keep each change focused on an observable outcome. Describe the problem, affected requirement ID, user journey and recovery path.

## Review checklist

- Include a synthetic reproduction, expected result and observed result. Strip local paths, tokens, personal data and identifying maps from examples.
- Explain any changes to coordinate order, geometry validity, units, rounding, persistence, permissions and exported fields.
- Add migration and rollback tests when changing stored data. Update the schema, positive and negative fixtures, API examples and consumer compatibility notes together.
- For interface work include compact and expanded evidence, dark theme, accessibility and the no-network state. Use fictional data.
- Report exact tests, skips and hardware gaps. Mark what was tested on a phone, simulator, desktop browser or only in the domain layer.
- Update relevant documents and docs/STATUS.md. Confirm links, schema validation, examples, diagrams and documented commands. Do not add a licence on behalf of the owner.

Do not disclose personal data or vulnerabilities in a public issue. Use a private maintainer reporting route if one is configured. Release and store publication require an explicit decision by the maintainer.
