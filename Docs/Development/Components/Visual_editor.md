# Visual Editor

This guide records layout dimensions, spacing, responsive thresholds, and fenced-block rules for contributors maintaining the visual editor. Shared controls and document styling also affect other editor views, Preview, and the viewer. For shared design and interaction principles, see the [style guide](../../Styleguide.md).

These are implementation values, not separate host configuration options. Keep them synchronized with the owning styles, including [base editor CSS](../../../src/style.css). Hosts should use the supported [stylesheet configuration](../../Configuration.md) rather than duplicate structural normalization in a theme.

## Editor Layout

| Element | Dimension or rule |
| --- | --- |
| Editor shell | Fills the host and has a 260px minimum height. The host supplies an explicit usable height. |
| Built-in fullscreen shell | Follows visual viewport size and offsets with 12px insets, or window dimensions when the Visual Viewport API is unavailable. The shared fullscreen selector has higher specificity than the base editor shell so fixed positioning, viewport height and zero minimum height win regardless of stylesheet order. This lets the on-screen keyboard reduce it below 260px. Viewport resize/scroll listeners are removed on restoration or destruction. |
| Pane tracks, controls, icons, and status regions | Keep their dimensions stable when labels, content, or loading states change. |
| Visual text area | The Milkdown wrapper is a flex column with a 100% minimum height; the editable document grows to fill it. Empty and short documents accept clicks throughout the pane, including padding. Long documents grow naturally and scroll inside the visual pane. |
| Shared desktop buttons | 32px targets; pinned toolbar controls retain their own compact dimensions. |
| Main and floating toolbars | Share `--markian-toolbar-height` (40px desktop, 50px in compact layouts), `--markian-toolbar-padding` (4px 6px), and toolbar button/icon overrides. Buttons default to 28px desktop and 40px compact; icons default to 18px. Floating controls stay on one horizontally scrollable row. |
| Destination fields | Shared 34px height in transient forms. |
| Search rows | Find and Replace each use a flexible input column followed by two shared buttons, with a 4px column gap. The popup uses 70% opacity when neither focused nor hovered, and full opacity while focused or hovered. |
| Mention suggestions | Up to 320px wide, with 8px viewport side clearance; height bounded by 240px and 40vh. Reuse regular dropdown 4px padding/radius, no row gaps, and shared menu-row sizing. |
| Mention details | Up to 320px wide, with 8px viewport side clearance; height bounded by 240px and 40vh, 12px padding, 6px row gaps and 6px radius. Text aligns at the start. |

Floating-control placement is described in the [toolbar component guide](Toolbars.md).

Viewer-specific controls and dimensions belong in the [viewer developer guide](Viewer.md#viewer-specific-dimensions).

## Document Spacing

Base editor CSS removes accidental outer paragraph margins inside lists and table cells. Content CSS can refine the fallback spacing. The packaged content styling uses these values:

| Element | Value |
| --- | --- |
| Consecutive paragraphs | 16px fallback gap. |
| List indentation | 24px. |
| List outer margins | 8px. |
| List item spacing | 2px. |
| Table cell padding | 4px vertically and 8px horizontally. |
| Table cell minimum width | 72px. |
| Table cell line height | 1.5. |
| Focused table grips | Row target 20px wide by 28px high; column target 28px wide by 20px high, with 18px icons. Absolutely overlaid outside the active row/column without reserving space. Clipped to the visual pane; the column grip stays at its top edge when the table header scrolls out of view. |
| Active table-cell panels | Bottom row panel 40px wide by 20px high; right column panel 20px wide by 40px high. Each contains two 20px buttons with 16px plus/minus icons. Centered on its cell edge with a 1px border overlap; clamped inward at pane edges, without reserving space or scrolling. Grips and panels use `--markian-line` backgrounds and 4px outer corner radii. |
| Selected row/column group controls | Only the matching grip and a 20px square minus panel remain. The grip centers on the selected group's visible row bounds or column bounds. Partial cell ranges and whole tables have no controls. Table overlays use stacking level 2, below the prose floating toolbar at level 3. |
| Additional paragraphs inside list items or table cells | 4px gap. |
| Task checkboxes | 16px, aligned to the first text line. Disabled viewer tasks retain the same dimensions and checked colors. |
| Mention chips | Inline with inherited font/line height, zero vertical and 0.35em horizontal padding, no border, and a 999px pill radius. Background mixes the configured color (or theme accent) at 18% with transparency; text color is inherited. Wrapped fragments clone their decoration without raising line boxes. |
| Active inline-code boundaries | Selection-local backtick widgets use the shared code background and monospace font at 13px, with muted text. They add no document characters; each marker's inner/outer half selects inside/outside the mark. |
| Keyboard keys | Inline-block, 1px vertical/5px horizontal padding; monospace at 0.85em and 1.5 line height. 1px border with a 2px lower edge, 3px radius and a 1px lower shadow. Template CSS may override this shared default. |
| Quotes | Shared base styling uses no border, zero left margin, 4px vertical and 12px horizontal padding, and a background mixing the type color (theme-muted color for ordinary quotes) at 10% with transparency. Minimum height is one inherited line plus 8px padding; first/last child outer margins are removed. Nested ordinary quotes reset to the neutral tint. These values also apply with replacement prose stylesheets. |
| Alert quote icons | Alerts reserve 42px left padding for an 18px MDI icon positioned 12px from the quote edge and centered on the first body line below the top padding. Its CSS clipping path uses a 24px box scaled to 75%, outside document flow, with the type as CSS alternative text. |
| Example initialization references | Full-width track below the primary experience, 24px top margin and a code block bounded to 480px height with internal scrolling. No extra document-wrapper padding. Demo-only styling, not an editor option. |

Keep document presentation consistent across Visual, Preview, and viewer output. Shared structural resets belong in base styling, not look-alike host overrides.

## Fenced Blocks

### Typing and Presentation

Submitted backtick/tilde fences behave like ordinary Markdown editing, without invisible inserted characters. Code-block typing stays literal. Converting consecutive selected paragraphs to code creates one block, with blank lines between the original paragraphs; separate list items, table cells, and quote containers remain separate.

Typing three or more backticks or tildes, optionally followed by a language, and pressing Enter creates an empty code block with both boundaries visible. Space submission remains supported. The displayed backtick fences grow when necessary to avoid collisions with literal backticks in the body; they are controls, not extra saved text. Saving always uses the ordinary Markdown serializer.

The Code block menu command also focuses the code body. Empty bodies occupy one editable line between the fences (`display: block` with a `1lh` minimum height), without inserting a newline into the saved body. Base styling keeps visible editable bodies block-level even under content styles such as GitHub Markdown's `.markdown-body pre code` inline rule. Hidden source bodies remain hidden while a renderer is active. The empty line stays clickable after focus leaves the block.

Active editable blocks show an opening fence, a borderless language field beside it, literal code, and a closing fence. The language field inherits the code font and colors, sizes to its text up to 80% of the block width, and accepts up to 80 characters without whitespace, backticks, or tildes. Its changes participate in document undo/redo; Ctrl/Cmd+Z and redo shortcuts work while it is focused. Enter or Down from the language field returns to the start of the code. Up from the first code line opens language editing.

Right at the end of the body moves the caret directly to the start of the following paragraph, ready for ordinary typing. Down from the last code line focuses the closing fence. Enter, Down, or Right from that fence continues after the block; clicking it also continues after the block. A missing following paragraph is inserted as an undoable edit, including at the document end and after an empty code block. Left/Up/Backspace from the focused closing fence returns to the body. Left at the beginning of the body, Left at the beginning of the language field, or clicking the outer half of the opening fence continues before the block, inserting a paragraph if needed.

Backspace at the start of the body and Delete at its end do not merge neighboring prose into code or remove boundary controls. Deleting body text, including the final character, keeps the empty block editable. Text selection inside a block keeps its boundaries visible. Fence controls and language fields are excluded from copied code and document serialization.

Tab in the code body inserts spaces to the next configured tab stop, replacing a single-line selection when present. A multiline selection indents its lines, excluding a final line whose start is the selection endpoint. Shift+Tab removes leading indentation to the previous tab stop. Both preserve selection direction and undo history. This behavior is shared with the Code and Mermaid source workspaces; `tabWidth` defaults to 4. Escape then Tab leaves indentation handling so keyboard users can move focus out. Read-only editors do not indent. Incoming code tabs expand to spaces; existing content is not normalized on import. See [clipboard limits](../../Interoperability.md#clipboard-formats-and-smart-paste).

Enter in the code body copies the current line's leading indentation before the selection onto the new line, including on whitespace-only lines. It replaces selected code and places the caret after the copied indentation in one undoable edit. Copied tabs expand at the configured tab stops without changing the existing line. This is language-independent: opening braces do not add another indentation level.

Highlighted visual fences retain literal text and use the shared [caret toolbar appearance and placement](../../Styleguide.md#placement-and-interaction). Clicking highlighted code switches to native editing at the clicked source offset; leaving it restores highlighting. Right at the end of preceding prose, or Down from its last visual line, activates ordinary code at its beginning. Left at the beginning of following prose, or Up from its first visual line, activates code at its end. Rendered Mermaid diagrams keep their separate workspace interaction. Opening a dedicated block view uses the shared edit icon. Plain-text and unknown-language fences keep native visual caret editing. Syntax tokens use scoped light/dark colors independent of document value. Source remains available when highlighting fails; diagnostics must never replace it.

With Mermaid enabled, a newly typed fence stays in direct editing until the selection leaves the block. It then renders and uses Edit diagram for later edits, just like an imported diagram. Permission changes may also end direct editing; making a rendered diagram editable again does not expose its source. Without a matching renderer, the fence remains ordinary editable code.

### Contextual Controls

| Context | Default controls |
| --- | --- |
| Ordinary editable code fence in Visual | Line wrap, Copy code, Delete code block. These core actions work for plain-text and unknown-language fences without an extension. |
| Code extension | Adds workspace navigation and highlighted-block controls; see the [Code guide](../../Extensions/Code.md). |
| Mermaid extension | Replaces the fence presentation with a diagram and its own toolbar: Edit diagram, Zoom in, Zoom out, Reset diagram view, Retry diagram, Copy code, Delete code block. Target-aware block actions are available for top-level diagrams only. |

Inside an editable fence, a caret or partial text selection offers whole-block actions instead of prose formatting; native inline typing stays available. Anchor this toolbar inside the block's top-right corner, with a 4px inset, rather than beside the caret. Keep it attached while the caret moves or the document scrolls; hide it when that corner is outside the visible editing surface. Constrain its width to the visible block area and retain horizontal scrolling for narrow blocks.

Copy code copies the complete literal block body, including indentation and line breaks, without Markdown fence markers or rendered HTML/SVG. It does not change the document, selection, or undo history. It remains available when read-only or disabled. Clipboard access requires browser permission and a secure context; failures are reported through the editor.

Line wrap starts pressed and toggles `markian-code-nowrap` on the owning fence DOM. Wrapped code uses `pre-wrap` with arbitrary long-token breaks; unwrapped code uses `pre` and local horizontal scrolling. Each node view retains its own setting across presentation refreshes, without transactions, selection changes or history. Read-only/disabled state still allows this display control.

Delete code block removes the entire fence as one undoable edit and returns focus to the document. Hide mutating block actions when read-only or disabled, while retaining inspection and copying. Keep Copy immediately before Delete when both are present. Block actions are not added to Preview or a dedicated block workspace.

Backspace/Delete at the adjacent visual paragraph boundary removes a rendered diagram as one object rather than merging text into its hidden source. Undo restores it; read-only state blocks removal. Ordinary unrendered fences retain regular code editing.

## Responsive Thresholds

Use editor container width rather than only viewport width.

| Surface | Threshold | Behavior |
| --- | --- | --- |
| Editor shell | 480px or less | Controls grow to 40px and status is hidden; configured toolbar placement is retained. |
| Editor shell | Above 480px | Use the desktop control layout. |
| Maximized editor | Viewport width at 480px or less | Toolbar moves below the work area, including when a host callback owns fullscreen sizing. |

Extension-specific dimensions and responsive rules belong in their developer guides; see the [extension index](../../Extensions/index.md).

At every size, menus and panels must stay reachable, text must fit, and each scrollable surface must own its scrolling. Follow the [focused validation guidance](../index.md#validation) when changing these values.