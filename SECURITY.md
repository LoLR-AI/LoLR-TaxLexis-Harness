# Security Policy

English | [中文](SECURITY.zh.md)

LoLR TaxLexis (Harness) is an agent workbench: it can run shell commands, operate browsers and desktop applications, and download models and plugins. Read the [safety notice](SAFETY.md) before running it, and keep approval prompts enabled for sensitive operations.

## Supported versions

The project is in developer preview; only the latest release line receives security fixes.

| Version | Supported |
|---|---|
| 0.3.x | Yes |
| < 0.3 | No |

## Reporting a vulnerability

Please do not open a public issue containing exploit details.

1. Report it privately through GitHub's [private vulnerability reporting](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/security/advisories/new) (the repository's **Security** tab, then **Report a vulnerability**).
2. Include a description of the issue, reproduction steps, affected versions, and the impact you observed.
3. We aim to acknowledge reports within 7 days and will coordinate a fix and disclosure timeline with you.

## Scope

In scope: sandbox or permission-policy escapes, unintended code execution, credential or session-data leakage, update and packaging integrity, and plugin-installation trust boundaries.

Out of scope: model output content, consequences of operations the user explicitly approved (see the [safety notice](SAFETY.md)), and vulnerabilities in third-party dependencies — report those to the respective upstream projects.