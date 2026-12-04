# Architecture

Markian has two independent browser entry points: an editor for writing Markdown and a lightweight viewer for displaying it. This page explains the concepts an integrator needs. Source organization is covered by the [code guide](Development/Code_guide.md).

## Documents, Sessions, and Views

The editor exposes one complete Markdown document. A view is the visible work area and its available tools; it does not own another document value.

- Visual view edits a structured document through Milkdown and ProseMirror.
- Source view edits literal Markdown through CodeMirror.
- Specialized editor views provided by extensions like Code or Mermaid extension edit a draft for one top-level fenced block.
- Preview renders the current document without editing it.
- Help displays guidance without replacing the document.

An editing session retains its draft and history independently of the visible view. Opening Help from a code workspace suspends that presentation. Back returns to the workspace without losing its draft. Back from the workspace applies the changed block as one parent-document undo step.

`get()` returns the complete document including pending drafts, not Help text, preview HTML, or only a block's source. Different host replacements during pending work require an explicit policy; see [document replacement](API.md#document-replacement).

## Editor and Viewer

A read-only or disabled editor keeps its nonmutating controls: selection, search, copying, source inspection, Help, navigation, and fullscreen. It blocks user document changes without discarding drafts or history. Trusted host replacement remains available.

The viewer does not construct an editor or load editing engines. It retains the exact Markdown supplied by its host and creates disposable sanitized output. Tasks are always disabled. Its value, theme, callbacks, DOM, and pending render work are instance-local.

Viewer fences own nonediting hover/focus controls for copying source and inspecting rendered diagrams. Shared buttons and viewport-following fullscreen sizing are engine-independent presentation primitives, not editor commands or sessions. The viewer owns its inspection overlays, focus, zoom, clipboard errors and teardown; render-only adapters still return sanitized presentation without owning controls.

Editor Preview and viewer share Markdown parsing, safe rendering, heading anchors, and content typography. They need not have identical DOM. An editor/viewer comparison page intentionally loads both bundles; display-only hosts need only viewer assets.

## Host Responsibilities

```mermaid
flowchart LR
  Host[Host application] -->|Options and callbacks| Editor[Editor instance]
  Host -->|Markdown| Viewer[Viewer instance]
  Editor -->|Current Markdown and events| Host
  Editor --> Shared[Shared Markdown and safety policies]
  Viewer --> Shared
  Extensions[Optional editor extensions] -->|Public API| Editor
```

Markian owns editing, presentation, validation, cancellation signals, and rejection of obsolete results. The host owns file access, storage, networking, credentials, authorization, application routing, and framework bindings. There is no built-in upload client, AJAX endpoint, or save transaction.

General host callbacks are flat options such as `onImageInsert` and `onLinkSuggest`. They are trusted functions supplied by application code, never strings evaluated from Markdown. The viewer has a separate callback contract. See [configuration](Configuration.md).

Editor UI translations are static presentation assets, not host data providers. Core embeds English from a flat JSON dictionary; each instance can load ordered additional JSON URLs or inline dictionaries. The instance owns merged overrides, lookup and cancellation. A narrow static-asset loader is the only library module allowed to use browser fetch; it has no credentials, headers, endpoints or application transport options. Hosts still own all application networking. See [translation configuration](Configuration.md#translations).

Extensions use the same public translation lookup as hosts. Third-party extensions register owned English defaults below host overrides in unique namespaces. Core ships bundled-extension text in its base dictionary, without loading those extensions or their runtimes. Translation data changes presentation only, never Markdown or histories.

Mention rules may opt into `suggestOnClick` to request their existing suggestion provider with the complete activated tag value. Markian owns that menu and its cancellation/permission handling; hosts still own lookup filtering and transport.

Before saving, hosts await `whenIdle()` and then read `get()`. They must also serialize or recheck edits during their own asynchronous storage operation. Failed current-document image insertions block the save gate until retried or explicitly removed.

## Extensions and Dependencies

Register trusted editor extension factories once, then enable them separately for each instance. Registration alone does not activate a feature or load its optional dependencies. Unknown enabled IDs are configuration errors. Applications and extensions use the same commands, registries, views, and source handles.

Core source handles provide selection, indentation, local history, undoable fence-language metadata and literal selection replacement. Core Visual editing owns literal code-block text, active fence boundaries, language metadata, and navigation before/after a block. Direct code editing and core CodeMirror workspaces share space-based tab stops and selected-line indentation, configured by the owning editor. Incoming code tabs expand to spaces without rewriting imported content. Extensions can reuse these editing capabilities without owning another authoritative document. Renderers provide presentation, not saved document values.

The bundled Mermaid extension provides diagrams and a source/preview workspace. A newly typed Mermaid fence remains directly editable until the caret leaves it; afterward it uses the diagram workspace, like imported diagrams. Core owns that temporary editing lifecycle, while the extension owns rendering. A separate viewer-Mermaid adapter only renders diagrams. All retain ordinary fenced Markdown; no renderer output becomes the saved value.

Top-level visual fence renderers receive target-aware actions from the editor, which owns permission checks, target resolution, clipboard access and document transactions. Renderers own a disposable presentation surface inside the core-owned fence, not its editable text or boundary controls. Extensions own their visible controls; ordinary editable fences use core contextual controls independently of optional highlighting. Preview renderers receive no block-action context. See the [visual editor guide](Development/Components/Visual_editor.md#fenced-blocks) for interaction rules and defaults.

Hosts supply Pele to render Mermaid syntax. See [Mermaid configuration](Configuration.md#mermaid) for integration and the [Mermaid extension guide](Development/Extensions/Mermaid_extension.md) for implementation details.

See the [extension guides](Extensions/index.md) for extension setup, usage and public helpers. Extension internals belong in their separate developer guides, not this architectural overview.

| Dependency | Role |
| --- | --- |
| Milkdown and ProseMirror | Visual document structure, transactions, selection, and history. |
| Papa Parse | Quoted tab-separated spreadsheet clipboard values and spreadsheet-compatible table copying. |
| CodeMirror | Source and block editing, selection, and local history. |
| remark/mdast and rehype | CommonMark/GFM parsing, Markdown comparison, and safe HTML generation. |
| rehype-sanitize and DOMPurify | Display sanitization, including optional renderer output. |
| Selected MDI icons | Compact controls without a remote icon font. |

## Markdown and Safety

Markdown is the public content format. Rendered HTML and engine documents are internal representations, not persistence formats.

- Accepted visual output uses LF line endings and `-` for unordered/task markers. It preserves whether the accepted document ended with a newline; meaningful spaces and hard breaks are not trimmed.
- Visual serialization removes unnecessary punctuation escapes by default (`cleanupEscapes: true`). The shared Markdown policy compares parsed content before accepting prose changes; code and opaque content are excluded. Hosts can retain defensive serializer escapes with `false`. Raw editing and viewer input stay literal.
- Visual import compares semantic Markdown trees. On initial incompatibility, exact source remains available in Source view with a diagnostic. Failed later imports retain the previous value or pending source. Diagnostics show up to five bounded structural differences and original node line locations.
- Visual plain-text Markdown paste uses the same safety and compatibility checks before inserting document structure in one undoable edit. Code destinations retain literal text. Clipboard precedence and limits are described in [interoperability](Interoperability.md).
- Raw editing retains literal source, including unfinished syntax. The viewer always retains exact supplied source.
- Unknown comments remain in Markdown but are invisible in normal rendering. Generated bodies stay readable without running providers. Loading a document never executes a placeholder provider.
- Configured attribute-free `kbd`, `sub`, `sup` and `mark` tags become editable inline formatting in Visual and safe output in Preview/viewer. Other raw HTML stays inert/opaque. Templates insert fixed or literal-selection Markdown through ordinary commands. Mention decorations and rule-local callbacks retain plain text or ordinary links; editor-only wrappers never enter saved Markdown. Opt-in bounded hex text color is a separate feature.
- Front matter and resolved-reference differences may require Source view. Unsupported content must not silently disappear merely to fit the visual schema.
- Extension-rendered blocks retain ordinary fenced Markdown, including source that cannot be rendered.

Treat documents and provider output as untrusted. Shared URL checks reject unsafe schemes and destinations. Optional HTML/SVG output is bounded and sanitized again; local SVG references are scoped to avoid collisions, subject to the rendering policies documented in the [extension guides](Extensions/index.md). These safeguards do not establish complete CSP, accessibility, or cross-browser acceptance.

## Lifecycle and Styling

Each editor owns its document, revision, selection, histories, callbacks, pending work, and DOM. Shared dependencies do not imply shared document state. Destroying an instance cancels its work, releases its owned resources, and restores the host. Destruction is idempotent.

Visual table grips and cell-edge action panels are instance-owned presentation overlays, not document nodes. Their visual-engine plugin owns selection-aware visibility, focus tracking, measurement, drag cancellation and undoable row/column reordering, including contiguous selected groups. Panel actions route through the editor's registered commands rather than duplicating insertion/deletion logic. They never enter saved Markdown or reserve document space.

Editor initialization waits for translation assets, enabled extension initialization, configured stylesheets, engine construction, and initial import. Schema registration closes before engine construction. A rejected initialization restores the host. Preservation fallback to Source view instead resolves readiness and reports the incompatibility.

Hosts load base editor/viewer CSS explicitly. Both entry points support replacement content stylesheets and additional document-wrapper classes; the editor also accepts theme stylesheets. Shared alert presentation belongs to the base editor/viewer CSS, so replacing prose styles does not remove alert labels or colors. Markian preserves configured wrapper classes as views and rendered documents change. These are ordinary page styles, not shadow-DOM isolation, so hosts must scope them. See the [style guide](Styleguide.md).

Templates may add trusted CSS independently of their saved Markdown. Editor and viewer share the style parser and instance-owned CSS scopes, limited to document surfaces. Destroying an instance removes its template stylesheet. Hosts pass the same templates and bounded HTML policy to the viewer; the viewer uses only their styling and gains no editor dependency or commands. Keyboard-key defaults are shared content styling. CSS scoping is presentation isolation, not a sandbox for untrusted CSS.

UI icon properties accept built-in names or bounded raw SVG strings. A shared control renderer sanitizes SVG to static shapes without scripts, embedded content, styles, links or resource references, while retaining ordinary button/menu accessibility and sizing. These icons never enter saved Markdown. Standalone viewers consume no editor icon configuration.

## Distribution and Status

Consumers use prebuilt classic scripts, CSS, declarations, a manifest, size reports, and the root [bundle registry](../includes.json). The registry records bundled third-party packages, exact versions and license texts or links in the Power UI `includes.json` format consumed by PackageManager's `GenerateLicenseBOM`. It includes transitive browser dependencies, not development tools or host-provided dependencies. No consumer build, import map, remote font, or host-framework dependency is required. Optional features ship separately rather than as one mandatory all-features bundle.

Each build replaces the bundle registry from its current browser inputs. Entries are unique by package name and version, even when the same package is installed in several locations; different versions remain separate. Packages no longer bundled disappear on regeneration.

When an upstream package omits its license file, registry generation can use reviewed, version-specific license text maintained with the build scripts. This keeps the distributed terms available offline without adding a network dependency to the build.

The package names are `axenox/markian` for Composer and `markian` for npm. Asset Packagist delivery as `npm-asset/markian`, external publication, and host adoption have separate acceptance gates. Distribution sizes are recorded in [the generated report](../dist/sizes.json); byte sizes are not speed measurements.

Current capabilities are described in [configuration](Configuration.md), [API](API.md), and [extensibility](Extensibility.md). Work-package history and unfinished acceptance criteria remain in the [requirements and plan](index.md#requirements-and-decisions), not in the library contract.
