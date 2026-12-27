# Science Room design system

Start with the research and the people behind it. Guests can discover
published work, open a publisher and browse public labs. Members can
continue work in one selected workspace. A public lab still has private
tasks. A visible package in the community library is a separate release.

## Visual language

The theme lives in [index.css](src/app/styles/index.css). Use Tailwind
classes backed by these variables. Both themes use the same roles.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| background | #f7f8fc | #0e1321 | Page |
| foreground | #141d36 | #f0f3ff | Body and headings |
| card | #ffffff | #171f33 | Reading and control surfaces |
| primary | #354dde | #a9baff | Main action, links, focus |
| muted-foreground | #56627a | #afbbd6 | Supporting facts |
| input | #79859f | #60718e | Form control borders |
| destructive | #b13632 | #ffa197 | Errors and destructive actions |
| sky | #e9efff | #1b2850 | Home and account illustrations |

- **Manrope** carries navigation, labels and headings. Use 14–16 px
  for controls, 20–22 px for sections and 36–44 px for page titles.
  **Literata** carries publication titles and reading text. Both are
  local variable fonts. The article column is at most 66ch wide.
- Use the 4 px spacing scale. Group related controls with 8–12 px gaps,
  separate sections by 24–40 px. The shell stops at 73rem.
  Panels have a thin border and small corners. Use a single list with
  dividers for publications and works. Summaries show a small topic
  illustration on the right. Compact keeps only text. Link titles and
  publishers separately.
- Home opens with Research in focus for guests. Members see their lab
  first. Give the newest work a large illustration and place up to three
  smaller stories beside it. With two works give each equal space.
  Use the same TopicCover on Home, in the feed, in the publishing
  preview and on the detail page.
- Use a visible label above each input. Put short hints below the field
  in 13 px text and connect them with `aria-describedby`.
- The full-height account layout pairs the form with an interactive
  Three.js desk. Drag the scene to orbit or move the pointer over a
  sheet to nudge it. Lighting follows local time and the active theme.
  Use the static WebP renders below 48rem or when WebGL is unavailable.
  Refresh both renders after scene changes. Capture the canvas at
  1200 by 800 with reduced motion, at noon in light mode and 22:00
  in dark mode.
- The [logo](public/science-room.svg) pairs an open book with a ringed
  planet. The lettering is drawn as paths. Keep the 352 by 56 ratio
  and give the image the localized app name. Use the simplified
  [mark](public/favicon.svg) for the browser tab. Both SVGs adapt to the
  color scheme.
- The home surface plot and topic covers are decorative SVGs. They
  encode no findings. Keep them hidden from assistive technology.
  Use TopicCover with title and description (summary for works).
  The matcher checks English and Russian keywords locally. For a new
  theme add a rule and examples in shared/lib/coverTopic, then a drawing
  and a tone in shared/ui/TopicCover. Use the shared 240 by 140 grid.
- Use motion for opening details, changing tabs and showing active work.
  Keep the text label with a status icon. Respect reduced motion.

## Particle drawings

The page and account layouts share [Dust](src/shared/ui/dust/Dust.tsx).
Each page visit has a 50% chance of no drawing, 35% of one and 15% of
two different drawings. A new path starts a new visit. Filters, tab
changes, theme changes and data refreshes keep the same figures.

Use the side margins on wide screens and the bottom padding on narrow
screens. Keep the account drawings beside the link below the form.
The canvases ignore clicks and stay out of the accessibility tree.
Particles drift slightly, scatter near the pointer and return when it
leaves. Offscreen drawings and hidden tabs pause. Reduced motion keeps
the drawing still.

To add a shape, add an entry in [figures.ts](src/shared/ui/dust/figures.ts).
Draw SVG paths on a 100 × 100 grid. Use `ink` for the outline, `accent`
for details and `spark` for highlights. Add closed paths under `sand`
with the same color names for shaded areas. Nested loops leave gaps.
The [renderer](src/shared/ui/dust/particles.ts) samples outlines by length
and varies grain density across each surface. Check that
the silhouette stays clear at 48 px in both themes.

## Illustration audit, December 2026

| Area | Finding | Treatment |
| --- | --- | --- |
| Login and signup | The desk is already the focus. | Keep the 3D scene here. Other routes use local SVGs. |
| Home, feed, publisher | Covers already distinguish stories. | Keep the illustrated lead and the quiet Compact view. Give an empty catalogue a stack of journals. |
| Workspaces, public labs, library | The page headings looked alike. | Put an observatory or reference books in the right margin. On phones keep the description below both. |
| Workspace tabs | The old dashed boxes made missing files look like drop targets. | Use a tray, a checklist or loose reports. Keep existing actions and permission checks. |
| Searches | A filter could hide everything, including when there were more pages. | Offer Clear filters, restore search focus and keep Load more reachable. Preserve sort and reading mode. |
| New task and draft editor | A long form mixed required input with optional guidance. | Open Task tip on request. The advice follows the current fields and the server's input preview. It never submits a request. |
| Task details | The current step was buried in a separate log on phones. | Put status, the active attempt and completed step count together. Link to the actual row, review or result. |
| Missing links | A single error line could leave readers stranded. | Pair a paper plane with a route back. Keep private and unknown records indistinguishable. |
| Article body, quotes, call details, members, activity and admin | People need to compare exact text or make consequential changes. | Keep these surfaces free of moving backgrounds. Use ordinary inline errors and retry for a failed read. |

The robot represents the existing worker. Never infer a completion time
or a model call from a planned step. A running sheet gets a short scan.
Changes to the step, active call or task state move the page once. Stable
polls do not replay the animation. All new motion respects reduced motion.
Keep drawings hidden from screen readers. Announce status in text.

Design references include the [GitHub Actions graph](https://docs.github.com/en/actions/how-tos/monitor-workflows/use-the-visualization-graph)
for step navigation, Carbon on [progress](https://carbondesignsystem.com/components/progress-bar/usage/)
and [empty states](https://carbondesignsystem.com/patterns/empty-states-pattern/),
[Atlassian illustrations](https://atlassian.design/foundations/illustrations/)
for scale and placement, [GOV.UK details](https://design-system.service.gov.uk/components/details/)
for optional help and W3C on [status updates](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html)
and [motion](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide.html).

## Components and states

| Component | Use | Behavior |
| --- | --- | --- |
| PageHeader | Page title and optional description | Wrap the main action below the title on narrow screens. |
| SearchBox, LoadMore | Browse a list | Give search a visible placeholder and an accessible name. Local filters cover loaded records. Keep Load more reachable even with zero matches. |
| EmptyState, FormError | Empty and failed requests | Give a next action when the user has permission. Retry a read without resubmitting a write. |
| Button | Main, outline, ghost and destructive actions | Use the default style for the main action. Name icon buttons. Disable pending submissions. |
| Tabs | Workspace, library, admin and guide | Keep the active tab visible. Use arrow keys. Page tabs keep their selection in the URL. |
| Dialog, AlertDialog | Edit or confirm | Keep a title, an accessible cancel action and a scrollable body. Ask before a destructive action. |
| ResourceKind | Library items | Show type as text and icon. Show version separately. Never make a copy public on install. |
| TaskStatusBadge, TaskList | Home and workspace | Show the status in words. Refresh active lists and task details every three seconds. |
| WorkView | Review, work and publication | Keep exact quotes with their sources. Large text changes only the reader. Outline links use rendered headings. |

Keep UI strings in [en.json](src/shared/i18n/en.json). Use generated API
types. The input preview is available to task editors. Display direct
step access for Format 2 and let the server validate the final selection.
Changing the pipeline clears selected resources. Never attach a resource
just because it matches a name.

## Manual regression pass

1. Open Home without an account. Browse labs, toggle publication summaries,
   search and open a publisher. Return with Back and check the filter.
2. Open an article. Follow a heading and a source link. Return to the
   text and enlarge it. Check a work with code and no sources.
3. Sign in. Switch workspaces. Confirm the active task list changes and
   a member without edit rights has no New task button.
4. Choose a community skill. Match a pipeline input, check the copy
   name, install it, open the workspace and select it in a new draft.
   Check the step names. Check that a second revision is disabled.
5. Edit and queue a draft. Check progress, review a prepared result,
   publish as its owner and read it in a fresh guest session.
6. Repeat at 320, 390, 800 and 1366 CSS px. Check both themes, keyboard
   focus, the skip link, Escape in dialogs and reduced motion.
