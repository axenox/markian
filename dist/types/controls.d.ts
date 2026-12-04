export declare function commandButton(document: Document, label: string, icon: string | undefined, action: () => void): HTMLButtonElement;
/** Allows small entry points to bundle only the icon paths they use. */
export declare function iconButton(document: Document, label: string, icon: string | undefined, action: () => void, viewBox?: string): HTMLButtonElement;
