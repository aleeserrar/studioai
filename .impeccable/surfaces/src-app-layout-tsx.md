---
version: 1
slug: "src-app-layout-tsx"
primary_target: "src/app/layout.tsx"
related_targets: ["src/components/Assistant.tsx"]
---

# Surface brief: StudioAI app (all screens)

- Scope: whole platform UI (login, welcome, assistant, reports list and view, settings). Mode: Operate.
- Audience and job: designers who talk with their assistant all day and run a design review before each delivery (PRODUCT.md).
- Constraints: features, copy and behaviour unchanged; French chrome, Darija assistant; light and dark themes, following the system with a switch.
- Quality bar: Figma's app chrome and ChatGPT / Claude's chat (chosen by the user).

## Direction contract

THESIS: A familiar, precise workspace at the level of Figma and Claude: the tool disappears and the work (conversation, design, review) leads; it refuses the old warm beige "craft" look and the dark-violet AI-app cliché.

OWN-WORLD: Neutral greys tinted very slightly cool, one blue accent for actions, selection and focus only; semantic red, amber, green for states. Inter, one family, tight 1.15 scale, tabular numbers for scores and measures. 1px borders, 8–12px radii, soft offset shadows only on floating layers. Line icons, one stroke weight. Light and dark share every token.

STORY: The designer lands in the assistant, sees their avatar beside the conversation, types or speaks, drops or pastes a visual, gets the score and opens the full report; reports and settings sit one click away in the sidebar.

FIRST VIEWPORT: Left sidebar (logo, Assistant, Reports, Settings; account, theme switch and sign-out at the bottom). Main area: chat column (messages, then a composer card at the bottom with attach, voice, think-harder, design review and send) and, on wide screens, the avatar standing at the right of the composer. Primary action: the composer's send button.

FORM: The usual (canon, chosen by the user over two rolled hands); seed:9e818408bca8126f.

FINISH: "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
