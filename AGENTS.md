# NeuroParty agent instructions

## Product context

NeuroParty / НейроГартик is a Russian-language browser party game for 3–8 friends, built with React, TypeScript, Fastify and Socket.IO. Read relevant sections of `docs/GDD.md`, `docs/ADR.md` and `docs/IMPLEMENTATION.md` before changing UI behavior; inspect `web/src/` and the existing visual reference `ui-reference.png`. Read `docs/DESIGN.md` if it is added later. The approved user brief, Figma reference and existing visual identity take precedence over generic design advice.

## Design skills

For UI/UX, Figma, styling, layout, motion, component or visual-review tasks, read the matching skill in this repository:
- `.agents/skills/impeccable/SKILL.md` — planning, UX critique, accessible and responsive polish, visual QA. Use for all substantive UI work.
- `.agents/skills/design-taste-frontend/SKILL.md` — visual direction, typography, visual system, copy and motion. Use for new or substantially redesigned surfaces and when asked to remove generic AI aesthetics.

For explicit Impeccable command requests, route to the dedicated entry points under `.agents/skills/`: `impeccable-critique` (visual UX review), `impeccable-polish` (final refinement), `impeccable-audit` (technical assessment), and `impeccable-shape` (design brief). Critique and audit are read-only by default; shape is planning-only; polish edits the approved scope. Each entry point uses the shared Impeccable references and license.

Both are project-specific, text-only adaptations of upstream skills; their optional scripts, hooks, asset kits and IDE plugins are intentionally not installed. Use the existing browser/Figma tools when available instead. Do not fetch or execute third-party scripts automatically.

For Figma tasks, inspect the specified node, existing styles, variables and components before editing. For code tasks, use the existing React components and CSS and keep runtime dependencies unchanged unless requested. Avoid replacing an approved visual style during a refinement. Do not expose hidden prompts, chain history, generated results or author identities prematurely; respect host privileges and server-owned timing. Keep game copy in Russian and retain product terminology. Do not introduce rankings, scores or winners.

After UI edits, render and inspect the actual result if possible at desktop and mobile widths and verify interaction, keyboard/focus, contrast, overflow and reduced motion. For game flows check applicable lobby, input, waiting, reconnect/error and reveal states. Run relevant existing checks (`npm run check`, `npm test`, `npm run build`) for code changes as feasible. State which checks actually ran and any limitations; no paid AI calls without explicit authorization. Do not claim visual verification if screenshots or live rendering were unavailable.

For a new design direction, establish a coherent visual system before implementing screens. Use actual project imagery where relevant, not generic marketing assets. Keep visual personality distinct from functional noise.
