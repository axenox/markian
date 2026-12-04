# Interoperability

Markian stores ordinary Markdown and exchanges clipboard content with other applications. This guide describes smart paste, copying, and compatibility limits for users and integrators. For editor options and host callbacks, see [configuration](Configuration.md); for reading and saving documents, see the [API](API.md).

## Clipboard Formats and Smart Paste

An application can put several representations of the same content on the clipboard, such as plain text, HTML, and an image. Markian uses the content and the paste destination to choose how to insert it.

| Content and destination | Behavior |
| --- | --- |
| Spreadsheet data in a Visual table | Fill cells from the current cell or the upper-left cell of a selected range. |
| Tab-separated spreadsheet data outside a Visual table | Create a Markdown table. |
| HTML table in Visual view | Import table values into Markdown cells rather than retain the source application's styling. |
| Spreadsheet values with an accompanying clipboard image | Paste the values without also inserting the image. |
| Image-only clipboard content | Use normal image insertion. |
| Plain-text Markdown in Visual view | Parse it as Markdown and insert formatted content at the selection. Existing spreadsheet handling takes precedence. |
| Text in a code block | Keep Markdown syntax and line breaks literal rather than create formatted content or a table; incoming tabs expand to space-based tab stops. |

Use Source view to paste literal Markdown rather than import rich-text formatting. Read-only and disabled editors do not accept document-changing pastes.

Visual code bodies and the expanded Code/Mermaid editors expand newly typed or pasted tabs to spaces using their configured `tabWidth` (4 by default), restarting tab stops on each line. This also converts tabs inside pasted string literals; use escapes such as `\t` when a literal tab is semantically required. Importing or opening existing code does not convert its tabs. Indenting or outdenting a line can normalize its leading tabs, but leaves tabs elsewhere in that line intact. Source view preserves pasted Markdown tabs rather than applying this code-only conversion.

Block copying in the editor and standalone viewer supplies the complete literal body as plain text, preserving indentation and line breaks but omitting fence markers and renderer output. It does not copy a diagram image or syntax-highlighted HTML. The operating system may convert clipboard line endings. For control availability and interaction, see the [caret toolbar](Styleguide.md#caret-toolbar) and [viewer inspection](Extensions/Mermaid.md#viewer-inspection). Clipboard access depends on browser permissions and a secure context; failures are reported rather than silently falling back to another format, through `onError` or the console in the viewer.

## Excel and Other Spreadsheets

### Pasting Into a Table

Copy a rectangular range in Excel, place the caret in the destination cell in Markian's Visual view, and paste. The clipboard's rows and columns replace destination values starting at that cell. Markian grows the table if the incoming rectangle extends beyond its current size. Cells outside that rectangle remain unchanged.

You can also select a range of destination cells before pasting. A matching-size paste replaces that range, regardless of the direction in which it was selected. Selecting only body rows leaves the header unchanged. The pasted cells remain selected so that you can paste another set of values into the same range. Undo restores the previous values.

Tab-separated text supports quoted cells, including values containing tabs or quotation marks. Multirow single-column text fills a column when pasted inside an existing table. HTML table clipboard content is also accepted.

### Creating a Table

Pasting tab-separated spreadsheet data outside an existing table creates a Markdown table. The first copied row becomes the header. Markian keeps at least one body row, adding an empty one when only a single row was copied.

### Copying Back to a Spreadsheet

Select the table cells in Visual view and copy them normally. Markian supplies both HTML and quoted tab-separated values so that spreadsheet applications can retain the rows and columns.

The **Copy Markdown** command has a different purpose: it copies the complete document as Markdown, not the selected cells as spreadsheet data.

Excel may include an image of the copied range alongside its text and HTML values. Once Markian has handled the cell paste, it ignores that accompanying image rather than inserting it below the table.

### Limits

- The exchange preserves table structure and cell text, not spreadsheet styling, formulas, or workbook features.
- Line breaks inside cells become spaces because portable Markdown table rows are single-line.
- Values such as `001` remain text in Markian. A destination spreadsheet may apply its own number or date conversion when receiving pasted content.
- Clipboard formats vary by application, browser, and operating system. Other spreadsheets can use the same text and HTML formats, but this is not a claim that every application has been tested.

Browser regression tests cover table creation and growth, selected-range replacement, text and HTML clipboard formats, copying table data, and mixed spreadsheet/image payloads. These checks do not certify a round trip through desktop Excel or every spreadsheet version.

## Images

Image-only clipboard pastes use Markian's image insertion workflow. Without an `onImageInsert` callback, supported raster images are embedded as data URIs in the Markdown. A host can supply that callback to store the image elsewhere and return its saved destination instead.

The host owns storage and transport; Markian has no built-in upload endpoint. Before saving, integrators should await `whenIdle()` and then read `get()` so that pending image insertion has completed. See [configuration](Configuration.md) and the [API](API.md) for callback and save behavior.

An image that accompanies a handled spreadsheet paste does not start a separate image insertion or upload.

## Markdown and Rich-Text Editors

Plain-text Markdown pasted into Visual view becomes formatted document content, not escaped Markdown text. Inline formatting joins the surrounding paragraph; headings, lists, quotes, tables, and fences become document blocks. The paste replaces the current selection and can be undone in one step. Clipboard HTML continues to use rich-text handling rather than parsing its plain-text representation as Markdown. The browser's paste-as-plain-text shortcut keeps ordinary text literal; spreadsheet handling still takes precedence.

Inside a code block, and in Source or a block workspace, pasted Markdown remains literal code or source. Source view is also the appropriate place to paste syntax that Visual view cannot represent. An unsafe or unsupported Markdown paste into Visual view is rejected with a diagnostic and leaves the document unchanged; use Source view to retain that source. Visual import checks Markdown round-trip compatibility. See [Markdown and safety](Architecture.md#markdown-and-safety).

Rich HTML from other editors can only retain formatting supported by Markian's Markdown model. Fonts, page layout, and application-specific document features are not a portable Markdown contract. Clipboard support is not a full document importer for Word, Google Docs, or their native file formats.

Rendering also depends on the receiving Markdown implementation. For example, tables and task lists require compatible Markdown extensions, and a Mermaid fence requires a renderer. Markian does not save generated preview HTML in place of Markdown.

Visual editing normally saves prose with unnecessary punctuation escapes removed. For example, `\[#\~input:UID#]` can become `[#~input:UID#]`, while escapes required to keep literal formatting or links remain. Cleanup preserves Markian's CommonMark/GFM parse, including document-wide link references; it does not promise the same interpretation in every Markdown dialect. Code, HTML, front matter, link destinations and titles are not cleaned. Source view retains literal source. Set [`cleanupEscapes`](Configuration.md#editor-options) to `false` to keep the standard serializer's defensive escapes. Opening a document alone does not rewrite its stored source.

### Alert Quotes

The Quote menu offers Note, Tip, Important, Warning and Caution using GitHub-style markers. Toolbar insertion saves an unescaped marker on its own line, followed by the quoted body, without an extra Markdown hard-break marker:

```markdown
> [!TIP]
> Keep a copy of the original.
```

Visual view, Preview and the Markian viewer recognize these types. Their base stylesheets hide the marker and add a colored label and border, including when a host replaces or disables the default prose stylesheet. A receiving renderer without alert support may show an ordinary quote with the marker visible. This syntax does not establish compatibility with every GitHub-style renderer.

## Templates and Mentions

Templates save their ordinary Markdown body. Selection wrappers substitute literal text rather than recursively expanding syntax. Configured `kbd`, `sub`, `sup` and `mark` stencils save those HTML elements and escaped content, never toolbar or editor wrappers. Receiving renderers may strip HTML or style it differently; enable the same bounded `allowedHtml` setting in a Markian viewer to display it. Pass the same trusted template definitions to the viewer to apply their CSS; CSS and template IDs are never saved in the document. Keyboard keys retain their shared default appearance with the viewer base stylesheet, while other renderers choose their own styling. Arbitrary attributes, embedded CSS and script execution are not supported stencil formats.

Mention highlighting and details are presentation only. Plain-text rules retain values such as `#123`; explicitly linked suggestions save ordinary Markdown links. With `legacyLinks: true`, configured rules recognize existing `[@label]()` and linked mentions without rewriting them to private widget syntax. Other renderers display the text/links without needing Markian or its callbacks. Empty links remain empty links; Markian does not invent a destination.

Source mode preserves these values literally but offers no mention autocomplete. Browser fixtures cover editing, undo, Visual/Source round trips, plain/link exports and local providers; they do not establish host adapter or independent GitHub/GitLab conformance.