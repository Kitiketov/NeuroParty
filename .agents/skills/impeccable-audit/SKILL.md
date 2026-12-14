---
name: impeccable-audit
description: Technically audit a NeuroParty web interface for accessibility, performance, theming, responsiveness and implementation integrity without editing.
---

# Impeccable audit — NeuroParty command adapter

This is a project-specific text-only command adapter for Paul Bakaus's Impeccable, not an upstream standalone skill. Shared license and references are in `../impeccable/`. Read root `AGENTS.md` before work. Do not execute absent upstream scripts or install dependencies automatically.

Read `../impeccable/SKILL.md` and `../impeccable/reference/audit.md`. Inspect implementation and browser evidence where available. Assess the five upstream dimensions (accessibility, performance, theming, responsive design, implementation integrity) using the upstream 0–4 scale only when enough evidence exists. Test keyboard, focus, contrast, reduced motion, overflow and relevant game states; report actual measurements and findings with P0–P3 severity, locations and fixes. Mark untested items and tool limits. Figma-only audits cannot establish code or runtime performance. No automatic upstream detector or report scripts are installed. Do not edit the UI unless requested separately.
