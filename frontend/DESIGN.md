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
