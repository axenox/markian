# Style Guide

Markian is a focused writing tool: the document is dominant, controls are compact, and navigation stays predictable. This guide defines shared appearance and interaction patterns for integrators and contributors. See [configuration](Configuration.md) for options and [architecture](Architecture.md) for concepts.

For a framework-neutral integration approach and a checklist of host controls to compare, see [matching the host application](Host_application_styling.md).

## Layout

The editor has a toolbar, a bounded main work area, and a small status bar. The main work area contains the active view and, for document editing, an adjacent outline. Each scrollable surface owns its scrolling; navigation must not scroll the surrounding host page.

Substantial tasks replace the work area inside the same shell rather than opening large dialogs. Small menus and transient forms use shared popovers. Avoid decorative cards, nested panels, oversized tool headings, heavy shadows, and marketing elements inside the editor.

Give the host an explicit usable height. The editor fills it while retaining a usable minimum height. Keep pane tracks, controls, icons, and status regions stable so dynamic labels or loading states do not shift the layout. Exact dimensions, spacing, and breakpoints belong in the [visual editor component guide](Development/Components/Visual_editor.md).

## Shared Components

| Component | Purpose and shared pattern |
| --- | --- |
| Button | Executes one command. Use `.markian-button`, an accessible name, a tooltip, and an existing icon. Pressed and disabled states must be distinct. |
| Button group | Related inline commands. Toolbar `type: "group"` uses shared controls and generated separators, not a separately styled panel. |
| Menu | A disclosed option set using `.markian-menu` and `.markian-menu-items`. Use labels and icons, nested flyouts, and visible selection state. |
| Toolbar | The active view's commands. `.markian-toolbar` owns pinned controls; `.markian-floating` is used for contextual controls. |
| Transient panel | A compact form in `.markian-popup` with `.markian-panel`, labels, status output, and `.markian-panel-actions`. Search and destination forms share this pattern. |
| Suggestion list | `.markian-menu-items.markian-suggestions` with `.markian-button` rows, sharing regular dropdown surfaces, spacing, hover and focus. Keep keyboard/pointer selection and distinct loading, empty, failure, and selected states. |
| Outline | `.markian-outline`, parsed heading buttons, compact title, and `aria-current="location"`. |
| Status bar | `.markian-status` for view name and character count. Never put critical information only here; compact layouts hide it. |
| Diagnostic | Bounded readable text describing a failure without replacing editable source or rendering error text as HTML. |
| Color swatch | Compact labeled hex-color choice. Do not use text pills or an unrestricted CSS input. |
| Mention | A compact Material-style chip with a lightly tinted background and inherited prose/link text color. Keep it inline without extra line height; wrappers are never persisted. Keyboard focus and touch provide the same text details as hover. |

Use selected MDI icons for built-in controls; search replacement uses the existing Codicon outlines. Custom commands, toolbar items and templates can supply raw SVG through the shared sanitized icon renderer. Keep SVG in named variables rather than long configuration values. Use static geometry and `currentColor` where possible; shared sizing and the control label remain authoritative. Do not introduce a second icon system or duplicate similar-looking controls. Use text for clear actions where appropriate, not as a substitute for familiar formatting symbols. See the [icon policy](Configuration.md#icons).

Clear formatting uses the MDI eraser icon (`clear`) in both pinned and floating controls, keeping it visually distinct from Strikethrough.

Line wrap uses the MDI wrap icon (`wrap`) and a pressed state while enabled. Wrapping is presentation-only; turning it off allows local horizontal scrolling without changing saved text.

Built-in editor labels, tooltips, accessible names, dialog text, loading states and Help use the owning instance's translation lookup. Visible captions and accessible names must stay consistent. Keep uppercase dotted keys out of ordinary UI except as an intentional missing-translation signal. English remains the fallback; longer translations must use the same shared overflow, wrapping and scrolling behavior rather than smaller text or separate controls. See [translations](Configuration.md#translations). Do not translate document/provider content automatically.

## Toolbar and Menus

The default groups are History, Format, Insert, Document, and opposite-aligned Utilities. Utilities contains Search, Maximize, and Outline, with Outline last. Other groups can overflow into More. Alignment comes from top-level configuration, never a command's name. More precedes opposite-aligned controls.

Clear formatting follows the Bold/Italic Formatting menu in Format. In Visual view, the Text style menu button appears pressed while the caret is in a heading and shows that heading's level icon. Everywhere else it shows a neutral text icon and is unpressed. Normal text is the first menu choice in Visual view; it converts headings to paragraphs without removing inline formatting. This selection indicator is independent of whether the menu is open and also works inside More.

Inline code and Code block remain separate buttons. In Visual view, each appears pressed when the caret is inside its matching code context; moving out clears that state. Inline code inside a heading does not replace the Text style button's heading icon.

Groups generate separators only when they have visible content. Custom layouts and live contributions use the same recursive `group`/`menu` structure. Insertion targets explicit group IDs and optional direct-child ordering IDs. Missing groups are not created implicitly. See [toolbar configuration](Configuration.md#toolbar).

Pinned controls reflect active state at the caret or selection. Configured templates automatically add a compact Templates dropdown in Insert, before Horizontal rule when present. Use MDI format-textbox for Templates (`templates`), button-pointer for keyboard-key templates (`key`), and dock-right for the sidebar toggle (`outline`). Contextual controls follow the [caret toolbar](#caret-toolbar) rules below.

Table-specific controls and selection behavior are described in the [table editor guide](Development/Components/Table_editor.md).

An editable, focused table shows compact grips beside the active cell's row and above its column, not on hover. Drag to reorder, or focus a grip and use Alt+Arrow keys along its axis. Small plus/minus panels attach to the active cell's bottom edge for rows and right edge for columns. Plus inserts below/right; minus deletes the current row/column or highlighted range. Grips and panels use the table-border background and rounded outer corners to look attached, without changing document spacing or table dimensions. No table floating toolbar appears for a caret or cell range; selected text retains the regular prose toolbar without extra table commands.

The prose floating toolbar layers above table grips and panels. Partial multi-cell selections and whole-table selections hide all table controls. Complete row or column selections show only the matching drag grip and minus button, without plus or opposite-axis controls. Dragging or keyboard reordering moves the selected rows or columns together, preserving their order; minus removes the whole selected group.

Floating controls must not cover selected text. Position them relative to the selection, including highlighted cell ranges. All toolbar placements share the same height, control dimensions, icon sizes and padding, including compact host themes. Floating toolbars stay on one row and scroll horizontally if their controls do not fit.

Views with Back place it first, followed by a separator. Visual, Source, and Preview keep the Source and Preview toggle buttons in their configured positions, at the beginning of the Document group before Copy and Help by default. Only the active view's button is pressed (`aria-pressed="true"`); both are unpressed in Visual. Selecting the other button switches directly to that view. Turning off either active toggle returns to Visual, including Preview opened from Source. Back still returns from Preview to the previous view and from Source to Visual. Help and block workspaces omit these document view toggles. View-specific Undo/Redo stays in the history position. Unsupported actions are omitted or disabled rather than applied to a hidden session.

Menus use native details/summary disclosure and native popover surfaces. Pointer interaction preserves document selection. Flyouts open beside the parent, flip and clamp to the viewport, and have one scrollbar each. Bottom toolbars open first-level menus upward. Outside clicks and command activation dismiss menus.

Keyboard navigation follows these rules:

- Up/Down and Home/End move within the active menu, including its submenu headings.
- Right enters a submenu; Left leaves it.
- Escape closes the active menu and returns focus to its summary, retaining an open parent.

For technical details - see [toolbar component guide](Development/Components/Toolbars.md).

## Caret Toolbar

The caret toolbar is the compact contextual `.markian-floating` surface near the current caret, selected text, or active block. It shows commands for that context, not another pinned toolbar. This chapter owns its shared appearance and prose controls. Fenced-block controls and editing rules belong in the [visual editor guide](Development/Components/Visual_editor.md#fenced-blocks).

### Context and Default Buttons

| Context | Default controls |
| --- | --- |
| Selected prose in Visual or Source | Bold, Italic, Inline code, Strikethrough, Link, Clear formatting. Hosts can replace these through `floatingToolbar`. |

An ordinary prose caret does not show the toolbar unless contextual commands are requested. A table caret or cell range uses the separate [table controls](Development/Components/Table_editor.md), while selected text inside a cell retains the prose toolbar.

### Placement and Interaction

Position text/caret controls outside the selection without covering it. Whole-block actions attach to the block's top-right corner instead of following the caret. Rendered blocks show their own controls there on hover or focus, with visible touch controls; error states keep diagram controls visible. Do not show a second caret toolbar over a rendered block. Controls never reserve document space or enter saved Markdown.

Use the shared button dimensions, MDI icons, tooltips and visible keyboard focus. Pointer activation preserves the document selection. Keep the toolbar on one row and allow horizontal scrolling when it does not fit, so every action remains reachable in narrow editors.

### Extension Contributions

Extensions can change the contextual controls by registering commands or supplying a block renderer with its own toolbar. For example, Mermaid replaces ordinary fence controls with diagram-specific navigation and rendering actions while retaining shared block behavior. Use the editor's target-aware renderer context for document actions rather than editing renderer DOM as if it were the saved value.

The `floatingToolbar` option configures prose selection commands; it does not replace extension-owned block controls. See [configuration](Configuration.md#toolbar), [extension mechanisms](Extensibility.md#views-renderers-and-schema), and the [renderer API](API.md#contribution-types).

## Views and Permissions

Visual, Source, Preview, and Help share the editor shell. Extensions can add task-specific workspaces; their behavior and appearance belong in the [extension guides](Extensions/index.md). Display names such as Source are distinct from API IDs such as `raw`.

View navigation is not a document edit. Opening Help preserves the suspended draft, selection, and local history. Back from Help restores the prior task; Back from a block workspace applies that draft once. Copy Markdown always copies the complete projected document, not Help text or just one block.

Read-only/disabled editors retain selection, copying, search without replacement, safe links, outline navigation, Help, fullscreen, and diagram inspection. They block typing, paste/drop, task toggles, insertion, formatting, replacement, uploads, and undo/redo. Preserve pending drafts and history through permission changes. Preview is a nonediting view, not a mandatory mode switch when permissions change.

The standalone viewer has no editor toolbar or frame. Its root is `[data-markian-viewer].markian-viewer`, with instance-local theme and shared `.markian-document` typography. Tasks are always disabled. Long code and wide tables scroll locally, images fit the host, and links show keyboard focus.

Viewer fenced blocks use the shared top-right hover/focus toolbar for copying their literal source. Controls remain visible on touch devices and stay outside the block's scrolling content. Rendered diagrams retain a usable hover target even when their fitted image is very thin. Fullscreen inspection uses the editor's viewport-following window pattern, with controls still reachable and Escape restoring focus. Diagram-specific actions are described in the [Mermaid guide](Extensions/Mermaid.md#viewer-inspection).

In editable Visual view, ordinary link clicks place the caret for editing. Holding Ctrl or Cmd changes the link cursor to a hand pointer; clicking then opens the link without changing the existing selection or selecting its paragraph. Read-only links use a hand pointer and open without a modifier.

Clicking anywhere in the Visual text area focuses the document, including blank space below an empty or short document and its padding. Toolbar and outline controls keep their own interactions.

## Panels and Outline

Search, link, and image forms are anchored to their visible toolbar button with a small pointer. Commands from More point to More after it closes. Panels flip above bottom controls or when space is limited, clamp to the viewport, and scroll internally without clipping the pointer.

Stack full-width labeled inputs vertically; keep checkbox options together and actions below fields. Destination fields share consistent dimensions. The image form orders Image URL, Upload new image, and alternative text; an empty status occupies no row. Use focus containment, Escape/Close restoration, and outside dismissal that does not steal focus from the clicked destination or another editor.

Search places Next then Previous to the right of Find, and Replace match then Replace all to the right of Replace. Visual order and Tab order match: Find, Next, Previous, Replace, Replace match, Replace all, then case/word options and Close. The search popup stays open while working inside its editor and becomes slightly translucent when neither focused nor hovered. Focusing, clicking or hovering over it restores full opacity; hovering does not move editing focus. Clicking outside the owning editor still dismisses it; Close and Escape remain available.

Search offers previous/next, count, case/word options, and replacement only when permitted. Buttons and Enter/Shift+Enter reveal the selected match inside the active view without moving the host page or taking focus from the search controls. The current match uses system selection colors, including while the Find field has focus; other matches remain yellow. In editing views, it is the editor's actual text selection, retained when search closes. Help/Preview highlighting is disposable presentation. Destination suggestions and heading inspection show pending/error states rather than fabricated success. Dismissal aborts lookups but does not silently cancel an already-started upload. Pending images offer Cancel; failed insertions offer Retry and Remove.

The outline is visible by default and starts with a compact Outline title. It omits a document title starting on source line 1. Its button reflects visibility with `aria-pressed`. Heading navigation retains visibility and scrolls the active visual/source surface. Specialized views hide it temporarily without resetting the choice. Even in narrow layouts, document and outline remain adjacent independently scrolling areas, not an overlapping drawer.

Mention suggestions reuse the regular dropdown menu surface and full-width menu rows, without bordered pills or the form-panel pointer. They sit beside the active caret in a native popover, clamp to the viewport and scroll internally. Link/image suggestion lists use the same menu classes within their destination form. Up/Down highlights a mention choice and Enter accepts it; Escape dismisses. Details retain the separate text panel and remain available in read-only editors. Template choices use the ordinary toolbar menu, configured captions/icons and hint tooltips.

Rules can opt into `suggestOnClick`: pointer or keyboard activation then opens the same suggestion menu for the complete tag, rather than a partial body determined by the caret. Activation itself never changes the saved text. Read-only tags keep details without offering insertion.

Details are dismissed when suggestions open and remain suppressed during hover/focus while that menu is visible. Tooltips use equal padding on all four sides; title-only details omit the empty description and its gap.

## Document Presentation

Use consistent spacing in Visual, Preview, and viewer output. Code is monospaced and preserves meaningful whitespace. Hidden comments remain invisible without deleting source. Comment-only visual paragraphs occupy no space; mixed text/comment paragraphs remain visible.

Runnable examples place an initialization reference below the primary experience as an unframed full-width section. A standalone Markian viewer renders the page's actual inline initialization source as a highlighted code block, removing only the common outer script indentation while preserving nested indentation. Syntax spans reuse the Code stylesheet's token colors in both editors and opt-in viewers; changing the theme changes those colors without altering the source. Its code surface scrolls internally and follows the page theme. Shared demo assets stay outside the reusable library contract.

Keyboard keys use compact monospace text, a fine border, a raised lower edge and a subtle shadow rather than looking like ordinary prose. Keep this presentation shared across editable content, Preview and the viewer. Template-specific CSS belongs to trusted template configuration and is scoped to instance-local document content. Prefer theme variables and reuse the same definitions in editor and viewer; never persist presentation CSS or editor wrappers in Markdown. Exact key dimensions belong in the [visual editor component guide](Development/Components/Visual_editor.md).

Base editor CSS removes accidental outer paragraph margins inside lists and table cells. Content CSS can refine the fallback paragraph spacing. Packaged content styling keeps lists and tables compact, with clear indentation and separation between items and paragraphs. Hosts should not duplicate structural normalization in a theme.

Tasks use native checkboxes aligned to the first text line. Disabled viewer tasks retain the same dimensions and checked colors.

Clipboard formats, smart paste, and compatibility with other applications are described in [interoperability](Interoperability.md).

Quotes use a pale background instead of a left border, with compact padding around the body. Ordinary quotes have a neutral tint and no icon.

Alert quotes retain ordinary `> [!TYPE]` source markers on their own first line. Presentation hides the marker and places a filled MDI type icon to the left of the body, aligned with its first line, without a separate type heading. Use the same symbols as the quote menu: information, lightbulb, message alert, warning triangle and caution octagon. Short alerts stay one text line tall plus shared quote padding; wrapped lines and later blocks stay in the body column. Backgrounds use a pale tint of the icon color: Note blue, Tip green, Important magenta, Warning amber, Caution red, with corresponding dark colors. The type remains available as the icon's alternative text. Quote choices are mutually exclusive toggles; selecting the active type removes the wrapper, while changing type does not nest quotes. See [alert portability](Interoperability.md#alert-quotes) for the saved syntax and receiving-renderer limits.

Backtick inline-code typing should behave like ordinary Markdown editing, without invisible inserted characters. Enter in a heading starts a regular paragraph. Enter continues lists; Enter on an empty item exits or lifts it. For fenced-block typing and conversion rules, see the [visual editor guide](Development/Components/Visual_editor.md#fenced-blocks).

Active inline code shows backtick boundaries on the same background as its text. They remain visible when part or all of the code text is selected, alongside the regular caret toolbar. Deleting text from inside either boundary keeps the caret in code while code text remains. Arrow keys cross either boundary to leave or re-enter code, including at the end of a paragraph. Clicking the outer half of a boundary places the caret outside; its inner half keeps it inside. Boundaries disappear outside code and in read-only mode. These markers are presentation only: selecting, copying, saving, or undoing does not add extra backticks. A typed empty pair of backticks stays literal until text is entered between them; an empty code span has no ordinary Markdown representation.

## Code Workspace

Expanded code uses the same bounded shell and Back-first toolbar as other tasks. Keep Undo/Redo in History, indentation in Format, and language choices in the shared Code language menu. The source surface owns its scrolling and line-number gutter; a compact diagnostic/retry row stays outside it. Avoid a second editor frame or a programming-language sidebar.

Visual fence presentation, space-based indentation, and keyboard controls are described in the [visual editor guide](Development/Components/Visual_editor.md#fenced-blocks). Direct code editing and both expanded source workspaces use the same Tab/Shift+Tab behavior. Escape then Tab provides a keyboard exit from indentation handling.

Loading messages and other temporary elements of the editor UI must not cause changes to the text structure to avoid flickering while typing. Hide these transient messages while focus is inside their owning editor, including a source workspace. Keep failure diagnostics visible regardless of focus.

Mermaid workspace appearance and interaction are described in the [Mermaid guide](Extensions/Mermaid.md).

## Stylesheets and Themes

Load base `markian.css` explicitly. `markdownCssUrls` replaces content CSS, including `[]` for none; omission loads `markdown-github.css` beside the classic script. The viewer accepts the same replacement option; omission retains its built-in content styling. `markdownCssClasses` adds host classes only to document wrappers in Visual, Preview, Help and viewer output, including replacement renders. It does not theme controls or disable default typography by itself. `themeCssUrls` appends editor theme overrides. Readiness waits for these instance-owned links; destruction removes them.

These are ordinary page stylesheets. Scope document rules to `.markian-document` inside a host wrapper and chrome rules to that wrapper or `.markian`. Avoid Milkdown DOM selectors in integrations. The default content stylesheet uses a default-only instance marker so it does not restyle custom-content instances. Quote backgrounds, alert icons and hidden source markers are shared base styling in both editor and viewer, including with replacement content stylesheets or `markdownCssUrls: []`. Hosts can override quote presentation through scoped rules targeting `blockquote`, or `blockquote[data-alert-kind]` for alerts.

The current editor root exposes `[data-markian]`, `data-theme`, and `data-view`. Shared theme variables are:

| Token | Light | Dark | Purpose |
| --- | --- | --- | --- |
| `--markian-surface` | `#fff` | `#202524` | Tool surfaces. |
| `--markian-text` | `#262c2b` | `#e5ece8` | Text and icons. |
| `--markian-muted` | `#59645f` | `#a7b5ae` | Secondary labels. |
| `--markian-line` | `#dce3df` | `#414c46` | Borders and dividers. |
| `--markian-accent` | `#227761` | `#8bd7b7` | Links, focus, active controls. |
| `--markian-focus-color` | Falls back to `--markian-accent` | Falls back to `--markian-accent` | Focused editor border; hosts can match their input focus color. |
| `--markian-soft` | `#e8f3ee` | `#30483d` | Selected/hover surfaces. |
| `--markian-code` | `#f1f3f4` | `#2b3330` | Code surfaces. |
| `--markian-font` | `'Public Sans', 'Segoe UI', sans-serif` | Same | Local UI font stack. |
| `--markian-mono` | `'IBM Plex Mono', Consolas, monospace` | Same | Local code font stack. |

Viewer CSS provides its own scoped theme values. Neither library requests remote fonts. Use complete light/dark palettes, visible focus, and distinguishable loading/error/disabled states. A theme change must not restyle another instance or the host. Do not use viewport-scaled type or negative letter spacing.

Focus anywhere inside the editor highlights its existing outer border without changing its size. Visual editing has no inset focus bar. Set `--markian-focus-color` on the editor root in a host theme to match surrounding input controls; individual toolbar controls retain their keyboard-focus outlines.

## Responsive Layout and Accessibility

Respond to editor container width, not only viewport width. Compact layouts enlarge touch targets and hide status, but retain the configured toolbar placement. On smartphone-width viewports, only maximized editors automatically move the toolbar below the work area. Wider layouts use compact controls; pinned controls retain their own sizing. Menus and panels must remain reachable without overlapping text.

Fullscreen preserves the same root and task. The built-in overlay follows the visual viewport's size and position, keeping bottom controls above an on-screen keyboard without requiring page scrolling. Host-provided fullscreen callbacks retain ownership of their layout and keyboard handling. Use Maximize with outward arrows and Restore original size with inward arrows; pressed state follows actual expansion, including Escape restoration. Restore host layout and focus on exit. Simulated viewport checks do not establish real Android/Edge device conformance.

Provide meaningful names, visible keyboard focus, predictable traversal, and focus restoration. Do not rely on hover or color alone. Respect reduced motion. Current checks do not establish full accessibility, screen-reader, real-device, or cross-browser conformance.

## Examples and Verification

Example pages use [demo.css](../Examples/demo.css) for shared branding, headers, controls, page layouts, and output. Editor mount sizing and configuration stay inline in each named HTML file. The local Space Grotesk demo font and masthead are not library dependencies. The editor/viewer comparison uses shared `.demo-comparison` and `.demo-pane` equal columns that stack on narrow screens.

When changing UI, inspect the affected interactions in the smallest relevant theme/viewport selection: focus, overflow, scrolling, text fitting, and instance isolation where relevant. Use screenshots and actual interaction checks, not only DOM presence. Follow [focused validation rules](Development/index.md#validation); documentation-only changes do not require browser tests.
