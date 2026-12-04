# Markian Viewer

This is the owning contributor guide for the standalone viewer: source responsibilities, rendering, lifecycle, fence controls, layout and distribution checks. Keep viewer implementation details here rather than repeating them in global or extension guides.

Public contracts remain in the [Viewer API](../../API.md#viewer-api), [configuration reference](../../Configuration.md#viewer-options) and [renderer integration guide](../../Extensibility.md#viewer-renderers). Mermaid setup and observable inspection behavior belong in the [Mermaid usage guide](../../Extensions/Mermaid.md#viewer-setup). Shared appearance and interaction rules remain in the [style guide](../../Styleguide.md).

## Source and Dependency Boundaries

| Source | Responsibility |
| --- | --- |
| [viewer.ts](../../../src/viewer.ts) | Factory, validation, exact Markdown value, revisions, safe resources, render cancellation, sanitized output and host restoration. |
| [viewer-controls.ts](../../../src/viewer-controls.ts) | Fence-copy controls and disposable diagram zoom/fullscreen inspection. |
| [viewer.css](../../../src/viewer.css) | Viewer theme tokens, structural layout, fence controls and inspection dimensions. |
| [viewer-mermaid.ts](../../../src/viewer-mermaid.ts) | Optional render-only adapter, source bounds and explicit host-runtime loading. |

The viewer never constructs an editor. It has no editing engines, sessions, history, editor commands or extension workspaces. Shared Markdown parsing, safety policies, heading anchors and content typography are reused without requiring identical DOM to editor Preview.

Presentation uses engine-independent [buttons](../../../src/controls.ts), [control CSS](../../../src/controls.css) and [fullscreen sizing](../../../src/fullscreen.ts). Viewer callers pass selected MDI paths to `iconButton` so the bundle does not retain the complete editor icon catalogue. Viewer controls use English labels and do not load editor translations or consume editor icon configuration.

The actual bundled module graph is checked by [build.mjs](../../../Scripts/build.mjs). Viewer bundles reject Milkdown, CodeMirror, ProseMirror, editor state/types, engines, editor UI and editor-extension imports. The render-only Mermaid adapter also remains independent of Highlight.js. Shared source is embedded independently in classic-script bundles, with no hidden runtime chunk.

## State and Render Lifecycle

Each instance owns its exact supplied Markdown, theme, revision, callbacks, DOM, pending render and cleanup. Sanitized DOM is disposable output, never the saved value. Tasks remain disabled.

Mounting retains the host's original child nodes and prevents a second mount on the same host. Initialization installs template styles and waits for initial rendering and configured stylesheet loading. Initialization failure destroys completed owned work and restores the host.

Rendering follows this order:

1. Validate Markdown, build a detached `.markian-document` and resolve its links/images through the shared URL policy and optional host callback.
2. Only after synchronous preparation succeeds, abort the previous render, advance the revision, retain the new exact Markdown and replace document DOM.
3. Wrap each `pre > code` with fence controls, capturing its literal body before any renderer replaces it.
4. Invoke matching optional renderers. Mermaid additionally requires `mermaid: true`; missing or disabled renderers retain plain code.
5. Race renderer work against cancellation, reject obsolete results, sanitize current output and replace the source presentation. Successful Mermaid rendering enables diagram inspection.

Synchronous validation or resource-resolution failures retain the previous document. Optional renderer failures report through `onError`, or the console when absent, and leave readable source. Cancellation lets the render promise settle even if a renderer ignores its signal; late output cannot replace a newer document.

An identical `set()` returns the current render promise without rebuilding. Theme changes rerender the retained Markdown, closing any old inspection through cancellation. Destruction is idempotent: abort render/style work, release owned styles and listeners, remove the root and restore the original host children.

## Resources, Sanitization and Styling

The viewer uses the shared Markdown renderer and URL policy. Resource resolution runs before committing the new document, checks callback results again and resolves safe relative destinations against the configured document base. Original link destinations remain available to host navigation callbacks. Host transport, storage and authorization stay outside Markian.

Optional output passes through instance-local DOMPurify with a 2,000,000-character limit. Active controls, embedded media, executable SVG content and direct external SVG references are removed. General renderer IDs are rewritten using instance/revision/block identifiers; supported local references are updated to match.

Mermaid is the explicit exception to general style/ID stripping: its original IDs, data attributes, style tags and inline CSS are retained. The host renderer must supply unique IDs. These trusted styles are not a CSS sandbox. Shared Pele runtime and SVG policies remain in the [Mermaid developer guide](../Extensions/Mermaid_extension.md#svg-styling-and-safety).

Base viewer CSS includes shared content, alerts and controls. Replacement prose styles do not remove structural controls or alerts. Configured document classes are reapplied on every render. Template CSS uses the shared instance-scoped document-style mechanism; it adds no editor commands. Preserve ordinary DOM ancestry so theme variables and owned styles keep applying during inspection.

## Fence Controls and Diagram Inspection

Every code fence gets a `.markian-viewer-fence` wrapper containing the source or rendered block and a sibling `.markian-floating` toolbar. Controls remain outside the content scroller, so horizontal scrolling cannot move them away. Hover or focus reveals them; touch devices keep them visible.

Copy captures the literal code body, not renderer DOM, highlighted HTML or Markdown fences. Clipboard failures use the instance error path while that render is current. No copy or inspection action changes the viewer value.

After a current Mermaid render succeeds, the wrapper gains zoom and fullscreen controls. The adapter only returns SVG; viewer core owns its controls and teardown. Zoom changes explicit SVG dimensions from its viewBox, or measured bounds when unavailable, rather than transforming a competing canvas model. Inline fitting uses available width; fullscreen also fits available height. A `ResizeObserver` reapplies the fitted scale when the inspection surface changes.

Fullscreen uses a manual top-layer popover to escape clipped or transformed host containers without reparenting the themed DOM. Shared fullscreen sizing follows the visual viewport, with window dimensions as fallback. The wrapper receives dialog semantics; focus enters the diagram, Tab cycles through its enabled controls, and Restore/Escape returns focus to Maximize without scrolling the host.

Controls stay visible in fullscreen. Zoomed content scrolls locally instead of using a separate drag-to-pan widget. On render abort, the observer disconnects and fullscreen closes without restoring focus to obsolete DOM. Shared viewport listeners are released by the paired restore function.

### Viewer-Specific Dimensions

Shared button/toolbar dimensions remain in the [visual editor component guide](Visual_editor.md#editor-layout); do not duplicate them here.

| Surface | Dimension or rule |
| --- | --- |
| Fence toolbar | 4px top/right inset; maximum width is the block width minus 8px. One horizontally scrolling row. |
| Diagram hover target | At least 48px high, or 58px at container widths of 480px or less, even when the fitted SVG is very thin. |
| Inline diagram scroller | Maximum height 480px with local overflow. |
| Zoom | Starts at 1; buttons multiply by 1.25 or 0.8, bounded to 0.2 through 16 times the fitted size. |
| Fullscreen | Removes the inline height cap; uses shared viewport sizing and insets. |

## Distribution and Focused Verification

The viewer ships as separate prebuilt JS, CSS and declarations. The Mermaid adapter has separate JS/CSS and an explicit host-supplied runtime. No editor assets, implicit runtime URL or consumer build step are needed. Editor and viewer runtime-loader caches are independent; hosts can supply a common renderer to share a runtime.

[artifacts.mjs](../../../Scripts/artifacts.mjs) measures raw, gzip and Brotli sizes, emits the [size report](../../../dist/sizes.json) and enforces these budgets:

| Budget | Raw bytes | Gzip bytes | Brotli bytes |
| --- | --- | --- | --- |
| Viewer JavaScript | 250,000 | 80,000 | 70,000 |
| Viewer CSS, including shared controls | 10,000 | 2,600 | 2,200 |

Viewer/editor baseline totals must also stay within 35% in each encoding. Use the generated report for current measurements rather than copying changing totals into other guides. Byte sizes are not rendering-speed measurements.

Follow the [development validation workflow](../index.md#validation): rebuild changed assets, run startup once, then select the smallest relevant tests in [viewer.spec.js](../../../Tests/viewer.spec.js). Existing coverage includes viewer-only requests, semantic/security parity with Preview, resource failures, stale rendering, lifecycle and instance isolation, explicit/lazy Mermaid, local overflow, literal copying and clipboard errors, and thin-diagram fullscreen inspection in focused theme/viewport cases. Changes to shared controls/fullscreen also need the affected editor checks in [library.spec.js](../../../Tests/library.spec.js).

The [archive fixture](../../../Scripts/package.mjs) checks prebuilt offline/subdirectory delivery with lifecycle scripts disabled. The [comparison page](../../../Examples/viewer.html) intentionally loads both bundles and is not viewer-only dependency evidence. Focused Chromium checks do not establish restrictive-CSP, screen-reader, real-device, cross-browser or host-adapter acceptance; remaining work belongs in the [plan](../../Requirements/Plan.md#w16-deliver-the-lightweight-viewer).