import type { Root } from 'mdast';
import { type InlineHtmlTag } from './inline-html';
export declare const documentLimit = 1000000;
export declare function quoteMarker(text: string): {
    kind: string;
    length: number;
} | null;
export declare function validateMarkdown(markdown: string): void;
export declare function parseMarkdown(markdown: string, allowedHtml?: readonly InlineHtmlTag[]): Root;
export declare function equivalentMarkdown(first: string, second: string, allowedHtml?: readonly InlineHtmlTag[]): boolean;
/**
 * Removes punctuation escapes from prose only when the parsed Markdown remains unchanged.
 * Code, HTML, front matter, destinations and titles are not text nodes and remain literal.
 */
export declare function cleanupMarkdownEscapes(markdown: string, allowedHtml?: readonly InlineHtmlTag[]): string;
export declare function markdownDifferences(first: string, second: string): string[];
export declare function safeUrl(destination: string, image?: boolean): boolean;
export interface Heading {
    id: string;
    label: string;
    depth: number;
    line: number;
}
export declare function headings(markdown: string): Heading[];
export declare function renderMarkdown(markdown: string, softbreaks?: boolean, allowTextColors?: boolean, allowedHtml?: readonly InlineHtmlTag[]): string;
