import type { RootContent } from 'mdast';
import type { Attrs, NodeSpec, Node as ProseNode } from 'prosemirror-model';
import type { InlineHtmlTag } from './render/inline-html';
export type { InlineHtmlTag } from './render/inline-html';
import type { TemplateStyle } from './render/template-styles';
export type { TemplateStyle } from './render/template-styles';
export type Mode = 'visual' | 'raw';
export type Theme = 'light' | 'dark';
export type Disposer = () => void;
export type TranslationDictionary = Readonly<Record<string, string>>;
export type TranslationParameters = Readonly<Record<string, string | number>>;
export type TranslationSource = string | TranslationDictionary;
export type EventName = 'change' | 'draft' | 'ready' | 'mode' | 'focus' | 'blur' | 'error' | 'save-request' | 'tag-click';
export interface EditorEvent {
    instance: MarkianInstance;
    origin: string;
    revision: number;
    view: string;
    error?: Error;
    tag?: {
        rule: TagRule;
        value: string;
        destination?: string;
    };
}
export interface SetOptions {
    origin?: string;
    resetHistory?: boolean;
    pending?: 'reject' | 'discard' | 'commit';
}
export interface CommandDefinition {
    id: string;
    label: string;
    hint?: string;
    icon?: string;
    swatch?: string;
    views: readonly string[];
    mutates?: boolean;
    enabled?(instance: MarkianInstance): boolean;
    active?(instance: MarkianInstance): boolean;
    run(instance: MarkianInstance, payload?: unknown): void | Promise<void>;
}
export type ToolbarEntry = string | ToolbarItem;
export interface ToolbarItem {
    id: string;
    command?: string;
    label?: string;
    icon?: string;
    type?: 'menu' | 'group';
    items?: readonly ToolbarEntry[];
    align?: 'default' | 'opposite';
}
export interface SearchOptions {
    query: string;
    caseSensitive?: boolean;
    wholeWord?: boolean;
}
export interface SearchMatch {
    from: number;
    to: number;
}
export interface Registry<T extends {
    id: string;
}> {
    insert(item: T, before?: string): Disposer;
    items(): readonly T[];
}
export interface ToolbarRegistry {
    insert(item: ToolbarItem, group?: string, beforeId?: string): Disposer;
    remove(id: string): Disposer;
    items(): readonly ToolbarItem[];
}
export interface StructuralNode {
    id: string;
    schema: NodeSpec;
    fromMarkdown(node: RootContent): Attrs | null;
    toMarkdown(node: ProseNode): RootContent;
}
export interface BlockTarget {
    from: number;
    to: number;
    language: string;
    value: string;
    revision: number;
}
export interface BlockSession {
    get(): string;
    set(value: string): void;
    getLanguage(): string;
    setLanguage(language: string): void;
    readonly target: BlockTarget;
}
export interface ViewContext {
    element: HTMLElement;
    signal: AbortSignal;
    session?: BlockSession;
}
export interface ViewDefinition {
    id: string;
    mount(context: ViewContext): Disposer;
    focus?(): void;
    resize?(): void;
    setReadOnly?(value: boolean): void;
}
export interface RendererContext {
    open(view: string): void;
    copy(): void;
    delete(): void;
}
export interface RendererDefinition {
    id: string;
    language: string;
    visual?: boolean;
    render(code: string, element: HTMLElement, context?: RendererContext): Disposer;
}
export interface SourceHandle {
    get(): string;
    getLanguage(): string;
    setLanguage(language: string): void;
    getLineWrapping(): boolean;
    setLineWrapping(value: boolean): void;
    setHighlights(tokens: readonly SourceToken[]): void;
    search(options: SearchOptions): readonly SearchMatch[];
    select(from: number, to?: number): void;
    replaceSelection(value: string): void;
    replaceSearch(replacement: string, all?: boolean): void;
    undo(): void;
    redo(): void;
    indent(outdent?: boolean): void;
    focus(): void;
    resize(): void;
    setReadOnly(value: boolean): void;
    destroy(): void;
}
export interface SourceToken {
    from: number;
    to: number;
    className: string;
}
export interface SourceOptions {
    tabWidth?: number;
    lineWrapping?: boolean;
    label?: string;
    language?: string;
    onLanguageChange?(language: string): void;
}
export interface Extension {
    init(instance: MarkianInstance, config: unknown, signal: AbortSignal): Disposer | Promise<Disposer>;
}
export type ExtensionFactory = () => Extension;
export interface ProviderContext {
    instance: MarkianInstance;
    query: string;
    documentBase?: string;
    revision: number;
    signal: AbortSignal;
}
export interface DestinationSuggestion {
    label: string;
    destination: string;
}
export interface LinkInspection {
    status: 'exists' | 'missing' | 'unknown';
    headings?: readonly {
        id: string;
        label: string;
    }[];
}
export interface ImageResult {
    destination: string;
    alt?: string;
}
export interface TemplateDefinition extends TemplateStyle {
    id: string;
    label: string;
    markdown: string;
    hint?: string;
    icon?: string;
}
export interface TagSuggestion {
    label: string;
    value: string;
    destination?: string;
}
export interface TagDetails {
    title: string;
    description?: string;
}
export interface TagContext extends ProviderContext {
    rule: TagRule;
    value: string;
    destination?: string;
}
export interface TagRule {
    id: string;
    prefix: string;
    textRegex?: string;
    priority?: number;
    maxLength?: number;
    storage?: 'plain' | 'link';
    legacyLinks?: boolean;
    suggestOnClick?: boolean;
    color?: string;
    onSuggest?(context: TagContext): readonly TagSuggestion[] | Promise<readonly TagSuggestion[]>;
    onHover?(context: TagContext): TagDetails | Promise<TagDetails>;
    onClick?(context: TagContext): void | Promise<void>;
}
export interface EditorOptions {
    markdown: string;
    translations?: readonly TranslationSource[];
    templates?: readonly TemplateDefinition[];
    allowedHtml?: readonly InlineHtmlTag[];
    tags?: readonly TagRule[];
    initialMode?: Mode;
    sidebarVisible?: boolean;
    theme?: Theme;
    markdownCssUrls?: readonly string[];
    markdownCssClasses?: readonly string[];
    themeCssUrls?: readonly string[];
    readOnly?: boolean;
    disabled?: boolean;
    softbreaks?: boolean;
    cleanupEscapes?: boolean;
    tabWidth?: number;
    label?: string;
    toolbar?: readonly ToolbarEntry[];
    floatingToolbar?: readonly string[];
    toolbarPlacement?: 'top' | 'bottom';
    documentBase?: string;
    allowTextColors?: boolean;
    textColors?: readonly string[];
    onLinkOpen?(context: ProviderContext & {
        destination: string;
    }): void | Promise<void>;
    onLinkSuggest?(context: ProviderContext): readonly DestinationSuggestion[] | Promise<readonly DestinationSuggestion[]>;
    onImageSuggest?(context: ProviderContext): readonly DestinationSuggestion[] | Promise<readonly DestinationSuggestion[]>;
    onLinkInspect?(context: ProviderContext & {
        destination: string;
    }): LinkInspection | Promise<LinkInspection>;
    onImageInsert?(context: ProviderContext & {
        blob: Blob;
    }): ImageResult | Promise<ImageResult>;
    onFullscreenEnter?(context: {
        instance: MarkianInstance;
        element: HTMLElement;
        signal: AbortSignal;
    }): Disposer | Promise<Disposer>;
    extensions?: Record<string, {
        enabled?: boolean;
        config?: unknown;
    }>;
}
export interface MarkianInstance {
    readonly ready: Promise<void>;
    readonly element: HTMLElement;
    readonly revision: number;
    readonly activeView: string;
    readonly readOnly: boolean;
    translate(key: string, parameters?: TranslationParameters): string;
    registerTranslations(defaults: TranslationDictionary): Disposer;
    get(): string;
    set(markdown: string, options?: SetOptions): void;
    execute(id: string, payload?: unknown): Promise<boolean>;
    setMode(mode: Mode): void;
    setTheme(theme: Theme): void;
    setReadOnly(value: boolean): void;
    setDisabled(value: boolean): void;
    on(event: EventName, callback: (event: EditorEvent) => void): Disposer;
    getCommands(): Registry<CommandDefinition>;
    getToolbar(): ToolbarRegistry;
    getViews(): Registry<ViewDefinition>;
    getRenderers(): Registry<RendererDefinition>;
    getSchema(): Registry<StructuralNode>;
    getHelp(): Registry<{
        id: string;
        markdown: string;
    }>;
    insertCodeBlock(value: string, language: string): void;
    createSourceEditor(element: HTMLElement, value: string, changed: (value: string) => void, options?: SourceOptions): SourceHandle;
    getCodeTarget(): BlockTarget | null;
    getActiveSession(): BlockSession | null;
    openView(id: string, target?: BlockTarget): void;
    back(): void;
    search(options: SearchOptions): readonly SearchMatch[];
    selectSearch(index: number): void;
    replaceSearch(replacement: string, all?: boolean): void;
    insertImage(blob: Blob): Promise<void>;
    whenIdle(): Promise<void>;
    focus(): void;
    resize(): void;
    destroy(): void;
}
