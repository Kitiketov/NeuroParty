---
name: design-taste-frontend
description: Establish visual taste and art direction for NeuroParty, avoid generic AI-made UI, and refine coherent design systems, hierarchy, copy, micro-interactions and distinctive game screens in Figma or React.
---

# Taste Skill — NeuroParty text-only adaptation

Adapted from Leonxlnx/taste-skill 2.5.1. See [LICENSE](LICENSE) and [REFERENCES.md](REFERENCES.md). This is a lightweight project skill, not the complete upstream website-generation kit. No hooks, automatic finish gate, scripts, starter markup, assets, templates or CSS are installed. Ignore upstream commands or missing file references when consulting reference material.

## Direction first

- Identify the intended emotion and task of the surface. NeuroParty is a multiplayer party game, not a company marketing site. The visual world may be playful and strange, but task UI must stay fast and clear.
- Inspect approved Figma screens, existing components, colors, fonts, GDD and real game imagery. Write a concise design direction: audience, core action, hierarchy, palette roles, type, composition and motion. Preserve the existing direction unless asked for a redesign.
- Use references for design principles, not copied layouts, brand assets or signature effects. Do not invent brand facts, features, scores or marketing copy. Use real project visuals where possible.
- Work within one intentional design system: consistent edges, grid, spacing, type, controls, radius and borders. Use hierarchy and whitespace before adding containers. Avoid default SaaS/dashboard patterns, ubiquitous soft gradients, glass cards, repetitive layouts and generic AI copy when they do not serve the game.
- Give the focal element enough space. On prompt screens the task dominates; on reveal screens the art and progression dominate. Do not force landing-page conventions (hero per screen, photo quotas, compulsory shaders, marketing sections, fake contacts) onto the game.
- Use expressive color and typography selectively, preserve Cyrillic readability, and reuse local fonts unless the user approves a change. Make states and interactive controls recognizable.
- Motion is functional: tactile feedback for controls, meaningful transitions for chaos/reveal, no pointless loops or waiting animations that obscure progress. Keyboard focus, touch, reduced motion and actual interaction states are mandatory.
- Copy should sound like the game, concise and specific. Keep the approved Russian terminology, distinguish actual game facts and errors from playful flavor, and make instructions understandable without extra explanation.

## Execution

1. Inspect target and confirm scope; if creating a new visual world, plan the major surfaces and component system before implementation.
2. Use the existing Figma or React workflow rather than importing a generic starter kit. Maintain a single source of truth for tokens and components.
3. Check actual screens at desktop and mobile widths; verify long text, different room/player counts, loading/error/reconnect, focus and press states where applicable. Use Impeccable for final critique and polish.
4. Report concrete visual verification and unresolved gaps. Do not claim the upstream automated finish gate ran.

Selected original reference material is in REFERENCES.md for typography/layout, system consistency and motion. Website-specific rules are optional only for genuine landing pages, never hard requirements for the game.
