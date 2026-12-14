---
name: impeccable
description: Design, critique, audit, refine and polish NeuroParty UI and Figma screens with production-grade typography, layout, color, usability, responsive design and visual verification. Use for UI edits, new screens, accessibility, and design reviews; not backend-only tasks.
---

# Impeccable — NeuroParty text-only adaptation

Based on Paul Bakaus's Impeccable (upstream 4.13.8). This modified entry point uses selected original reference material in [REFERENCES.md](REFERENCES.md); no launcher, hooks, external scripts, live bridge or automated gates are bundled. See [LICENSE](LICENSE). References are design guidance only: ignore instructions to execute missing tooling or open absent references. Do not silently install dependencies.

## Command routing

- Critique: read `reference/critique.md` and `reference/critique-rubric.md`, following the manual adapter at `../impeccable-critique/SKILL.md`.
- Audit: read `reference/audit.md` and follow `../impeccable-audit/SKILL.md`.
- Shape: read `reference/shape.md` and follow `../impeccable-shape/SKILL.md`.
- Polish: use the polish and craft-floor sections of REFERENCES.md and `../impeccable-polish/SKILL.md`.

These are callable project adapters, not the upstream launcher commands. Explicit command adapters govern the scope and replace unsupported scripted steps. Do not edit for critique/audit or implement a shape brief without authorization.

## Work sequence

1. Read the user brief, root AGENTS.md, relevant GDD and existing UI or Figma context. Determine whether this is a refinement (preserve the approved identity) or redesign (replace only the authorized surface). Identify purpose, player, action and constraints. For a narrow edit, inspect the actual target first and proceed.
2. Select the surface mode: **Operate** for lobby, room settings, prompt entry and waiting; **Experience** for the shared reveal and expressive game moments; **Persuade** only for a public landing page; **Read** for help and documentation. A game can contain different modes. Load the relevant sections of REFERENCES.md: craft floor before edits; operate for task-focused screens; layout, typography, color and polish as needed.
3. Establish or reuse the visual system. Use one spacing rhythm, consistent hierarchy and meaningful contrast. Make the primary action easy to find, reserve decorative intensity for meaningful game events and preserve approved style. Distinguish states by more than color; avoid unnecessary cards, nested panels, gradients, pills, badges and redundant labels unless the brief or existing system calls for them. Do not replace real content with invented copy or fake states.
4. Compose for actual use: responsive hierarchy, legible Cyrillic, text that wraps, room codes that remain copyable, timer and input visibility, loading/error/reconnect states, keyboard and touch affordances. Respect privacy and roles from GDD; do not reveal future content.
5. For a critique, inspect the actual render or Figma node and report concrete issues with severity, impact and fix. Prioritize blockers (P0), major usability failures (P1), clear craft/consistency defects (P2), small refinements (P3). Distinguish evidence from inference. Do not modify the design when asked only to critique.
6. For an edit, implement the agreed scope; reuse components/tokens and existing local fonts. Inspect render at actual shipping sizes (e.g. 390, 768 and 1440 CSS px). Check focus, labels, contrast, overflow, target sizes, reduced motion and responsive images; use a browser or Figma screenshots when available. Fix visible issues in batches and check again. Report what was not verified. Do not claim a browser or script gate passed without running it.

## Design finish checklist

- Clear reading order, logical grouping, spacing, alignment and primary action.
- Typography supports the product voice and reading task, not generic decoration.
- Intentional color roles and accessible foreground/background contrast.
- Consistent button/input states and useful error/empty/waiting states.
- No accidental clipping or horizontal overflow; mobile layout works with long nicknames, Cyrillic and software keyboard.
- Motion communicates a transition or response, respects reduced motion and never delays a game action or timer.
- Refinement preserves factual content, interaction behavior and out-of-scope visual decisions.
- Actual result checked when tools permit, with explicit limitations.

See REFERENCES.md for upstream craft-floor, operate, layout, typeset, colorize and polish playbooks. Their external tool instructions do not apply to this installation.
