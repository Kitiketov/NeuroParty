---
name: impeccable-critique
description: Evaluate the visual quality and UX of an existing NeuroParty screen or Figma design; report prioritized design issues and recommendations without editing.
---

# Impeccable critique — NeuroParty command adapter

This is a project-specific text-only command adapter for Paul Bakaus's Impeccable, not an upstream standalone skill. Shared license and references are in `../impeccable/`. Read root `AGENTS.md` before work. Do not execute absent upstream scripts or install dependencies automatically.

Read `../impeccable/SKILL.md`, then `../impeccable/reference/critique.md` and `../impeccable/reference/critique-rubric.md`. Inspect the requested screen or node and relevant states at real viewport sizes. Evaluate visual specificity, hierarchy, cognitive load, Nielsen heuristics and relevant player personas. Keep independent design judgment separate from available technical evidence; use separate assessment agents if available. The upstream detector and automatic snapshot tool are not installed; explicitly mark the run as manual/limited and do not claim their results. Report strengths, evidence-based P0–P3 findings, user impact, suggested fixes and limitations. Score only dimensions you can actually assess. Do not edit the UI or persist reports unless requested.
