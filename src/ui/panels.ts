import type { EditorOptions, MarkianInstance, Disposer, DestinationSuggestion, ProviderContext } from '../types';
import type { EditorView } from '../engines/prose';
import { closeHistory, TextSelection } from '../engines/prose';
import type { SourceEditor } from '../engines/source';
import { safeUrl } from '../render/markdown';
import { commandButton } from '../controls';

function field(document: Document, parent: HTMLElement, label: string, type = 'text'): HTMLInputElement {
  const wrapper = document.createElement('label');
  wrapper.textContent = label;
  const input = document.createElement('input');
  input.type = type;
  input.setAttribute('aria-label', label);
  wrapper.append(input);
  parent.append(wrapper);
  return input;
}

export function searchPanel(instance: MarkianInstance, close: () => void, initial = { query: '', caseSensitive: false, wholeWord: false }): HTMLElement {
  const t = (key: string) => instance.translate(key);
  const document = instance.element.ownerDocument;
  const panel = document.createElement('div');
  panel.className = 'markian-panel markian-search';
  panel.setAttribute('role', 'search');
  const findRow = document.createElement('div');
  const replaceRow = document.createElement('div');
  findRow.className = replaceRow.className = 'markian-search-row';
  panel.append(findRow, replaceRow);
  const query = field(document, findRow, t('SEARCH.FIND'));
  const replacement = field(document, replaceRow, t('SEARCH.REPLACE'));
  const sensitive = field(document, panel, t('SEARCH.CASE'), 'checkbox');
  const whole = field(document, panel, t('SEARCH.WORD'), 'checkbox');
  query.value = initial.query;
  sensitive.checked = initial.caseSensitive;
  whole.checked = initial.wholeWord;
  const count = document.createElement('output');
  count.setAttribute('aria-live', 'polite');
  let index = 0;
  const find = (move = 0) => {
    const matches = instance.search({ query: query.value, caseSensitive: sensitive.checked, wholeWord: whole.checked });
    index = matches.length ? (index + move + matches.length) % matches.length : 0;
    instance.selectSearch(index);
    count.textContent = `${matches.length ? index + 1 : 0} / ${matches.length}`;
  };
  for (const input of [query, sensitive, whole]) input.addEventListener('input', () => { index = 0; find(); });
  const replace = commandButton(document, t('SEARCH.REPLACE_MATCH'), 'replace', () => { instance.replaceSearch(replacement.value); find(); });
  const replaceAll = commandButton(document, t('SEARCH.REPLACE_ALL'), 'replaceAll', () => { instance.replaceSearch(replacement.value, true); find(); });
  findRow.append(commandButton(document, t('SEARCH.NEXT'), 'down', () => find(1)), commandButton(document, t('SEARCH.PREVIOUS'), 'up', () => find(-1)));
  replaceRow.append(replace, replaceAll);
  const permissions = () => {
    const supported = !instance.readOnly && !['help', 'preview'].includes(instance.activeView);
    replaceRow.hidden = !supported;
  };
  permissions();
  const observer = new MutationObserver(permissions);
  observer.observe(instance.element, { attributes: true, attributeFilter: ['data-readonly', 'data-view'] });
  const actions = document.createElement('div');
  actions.className = 'markian-panel-actions';
  actions.append(count, commandButton(document, t('SEARCH.CLOSE'), 'close', close));
  panel.append(actions);
  panel.addEventListener('pointerdown', () => {
    if (!panel.contains(document.activeElement)) query.focus({ preventScroll: true });
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.target === query || event.target === replacement)) { event.preventDefault(); find(event.shiftKey ? -1 : 1); }
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
  });
  const unlisten = instance.on('change', () => {
    if (!panel.isConnected) return;
    const matches = instance.search({ query: query.value, caseSensitive: sensitive.checked, wholeWord: whole.checked });
    count.textContent = `${matches.length ? Math.min(index + 1, matches.length) : 0} / ${matches.length}`;
  });
  const removal = new MutationObserver(() => { if (!panel.isConnected) { observer.disconnect(); removal.disconnect(); unlisten(); } });
  removal.observe(instance.element, { childList: true });
  queueMicrotask(() => query.focus());
  count.textContent = '0 / 0';
  return panel;
}

export function destinationPanel(instance: MarkianInstance, options: EditorOptions, image: boolean, visual: EditorView, raw: SourceEditor | undefined, close: () => void): { element: HTMLElement; dispose: Disposer } {
  const t = (key: string) => instance.translate(key);
  const document = instance.element.ownerDocument;
  const panel = document.createElement('form');
  panel.className = 'markian-panel markian-destination';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', t(image ? 'DIALOG.IMAGE' : 'DIALOG.LINK'));
  const destination = field(document, panel, t(image ? 'DIALOG.IMAGE_URL' : 'DIALOG.DESTINATION'));
  const file = image ? field(document, panel, t('DIALOG.UPLOAD'), 'file') : undefined;
  const label = field(document, panel, t(image ? 'DIALOG.ALT' : 'DIALOG.LINK_TEXT'));
  const headingLabel = document.createElement('label');
  headingLabel.textContent = t('DIALOG.HEADING');
  const heading = document.createElement('select');
  heading.setAttribute('aria-label', t('DIALOG.HEADING'));
  headingLabel.append(heading);
  headingLabel.hidden = image;
  panel.append(headingLabel);
  const suggestions = document.createElement('div');
  suggestions.className = 'markian-menu-items markian-suggestions';
  const status = document.createElement('output');
  status.setAttribute('aria-live', 'polite');
  panel.append(status, suggestions);
  const revision = instance.revision;
  const viewId = instance.activeView;
  const selected = raw ? raw.view.state.selection.main : visual.state.selection;
  let from = selected.from;
  let to = selected.to;
  const visualSelection = visual.state.selection;
  const marks = visualSelection.empty ? visualSelection.$from.marks() : visualSelection.$from.nodeAfter?.marks ?? [];
  let link = !raw ? marks.find(mark => mark.type.name === 'link') : undefined;
  if (link && !visualSelection.empty) {
    const candidate = link;
    if (!visualSelection.$from.sameParent(visualSelection.$to)) link = undefined;
    else visual.state.doc.nodesBetween(from, to, node => {
      if (node.isInline && !candidate.isInSet(node.marks)) link = undefined;
    });
  }
  if (link) {
    if (visualSelection.empty) {
      const parent = visualSelection.$from;
      parent.parent.forEach((node, offset) => {
        if (link!.isInSet(node.marks)) { from = Math.min(from, parent.start() + offset); to = Math.max(to, parent.start() + offset + node.nodeSize); }
      });
    }
    destination.value = String(link.attrs.href);
  }
  label.value = raw ? raw.view.state.sliceDoc(from, to) : visual.state.doc.textBetween(from, to);
  let pending: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const current = () => !disposed && instance.revision === revision && instance.activeView === viewId && !instance.readOnly;
  const context = (signal: AbortSignal): ProviderContext => ({ instance, query: destination.value, documentBase: options.documentBase, revision, signal });
  const showError = (error: unknown) => { status.textContent = error instanceof Error ? error.message : String(error); };
  const lookup = async () => {
    pending?.abort();
    const request = new AbortController();
    pending = request;
    suggestions.replaceChildren();
    heading.replaceChildren(new Option(t('DIALOG.NONE'), ''));
    const provider = image ? options.onImageSuggest : options.onLinkSuggest;
    if (!provider && (image || !options.onLinkInspect)) return;
    status.textContent = t('DIALOG.SEARCHING');
    try {
      const results = provider ? await provider(context(request.signal)) : [];
      if (request.signal.aborted || !current()) return;
      if (!Array.isArray(results) || results.length > 100) throw new TypeError('Suggestions must be an array of at most 100 destinations.');
      for (const result of results as readonly DestinationSuggestion[]) {
        if (typeof result.label !== 'string' || typeof result.destination !== 'string' || !safeUrl(result.destination, image)) throw new TypeError('Invalid destination suggestion.');
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = result.label;
        button.className = 'markian-button';
        button.addEventListener('click', () => { destination.value = result.destination; void inspect(request); });
        suggestions.append(button);
      }
      status.textContent = provider ? (results.length ? instance.translate('DIALOG.SUGGESTIONS', { count: results.length }) : t('DIALOG.NO_SUGGESTIONS')) : '';
      await inspect(request);
    } catch (error) { if (!request.signal.aborted && current()) showError(error); }
  };
  const inspect = async (request: AbortController) => {
    if (image || !options.onLinkInspect) return;
    try {
      const result = await options.onLinkInspect({ ...context(request.signal), destination: destination.value });
      if (request.signal.aborted || !current()) return;
      if (!result || !['exists', 'missing', 'unknown'].includes(result.status) || (result.headings && (!Array.isArray(result.headings) || result.headings.length > 500))) throw new TypeError('Invalid link inspection result.');
      heading.replaceChildren(new Option(t('DIALOG.NONE'), ''));
      for (const item of result.headings ?? []) {
        if (typeof item.id !== 'string' || typeof item.label !== 'string') throw new TypeError('Invalid target heading.');
        heading.append(new Option(item.label, item.id));
      }
      status.textContent = t(result.status === 'missing' ? 'DIALOG.NO_MATCH' : `DIALOG.${result.status.toUpperCase()}`);
    } catch (error) { if (!request.signal.aborted && current()) showError(error); }
  };
  destination.addEventListener('input', () => { pending?.abort(); clearTimeout(timer); timer = setTimeout(() => { void lookup(); }, 180); });
  const apply = document.createElement('button');
  apply.type = 'submit';
  apply.textContent = t(image ? 'TOOLBAR.IMAGE' : 'DIALOG.APPLY_LINK');
  const actions = document.createElement('div');
  actions.className = 'markian-panel-actions';
  actions.append(apply, commandButton(document, t('DIALOG.CLOSE'), 'close', close));
  panel.addEventListener('submit', event => {
    event.preventDefault();
    try {
      if (!current()) throw new Error(t('DIALOG.PERMISSIONS_CHANGED'));
      let url = destination.value;
      if (heading.value) url = url.split('#')[0] + '#' + encodeURIComponent(heading.value);
      if (!url || !safeUrl(url, image)) throw new Error(t('DIALOG.UNSAFE'));
      if (raw) {
        const text = label.value.replace(/[\\\[\]]/g, '\\$&');
        const escaped = url.replace(/[<>\s]/g, character => encodeURIComponent(character));
        raw.view.dispatch({ changes: { from, to, insert: `${image ? '!' : ''}[${text}](<${escaped}>)` } });
      } else if (image) visual.dispatch(closeHistory(visual.state.tr.replaceRangeWith(from, to, visual.state.schema.nodes.image.create({ src: url, alt: label.value }))));
      else {
        const text = label.value || url;
        const mark = visual.state.schema.marks.link.create({ href: url });
        const transaction = closeHistory(text === visual.state.doc.textBetween(from, to)
          ? visual.state.tr.addMark(from, to, mark)
          : visual.state.tr.replaceWith(from, to, visual.state.schema.text(text, [mark])));
        visual.dispatch(transaction.setSelection(TextSelection.near(transaction.doc.resolve(from + text.length))));
      }
      close();
    } catch (error) { showError(error); }
  });
  if (file) {
    file.accept = 'image/png,image/jpeg,image/gif,image/webp';
    file.addEventListener('change', () => { const blob = file.files?.[0]; if (blob) { close(); void instance.insertImage(blob).catch(() => {}); } });
  }
  panel.append(actions);
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    if (event.key === 'Tab') {
      const controls = [...panel.querySelectorAll<HTMLElement>('input, select, button')].filter(element => !element.closest('[hidden]'));
      const next = controls.indexOf(document.activeElement as HTMLElement) + (event.shiftKey ? -1 : 1);
      if (next < 0 || next >= controls.length) { event.preventDefault(); controls[(next + controls.length) % controls.length]?.focus(); }
    }
  });
  const unsubscribe = instance.on('change', () => { pending?.abort(); apply.disabled = true; status.textContent = t('DIALOG.CHANGED'); });
  const permissions = new MutationObserver(() => { if (!current()) { pending?.abort(); apply.disabled = true; } });
  permissions.observe(instance.element, { attributes: true, attributeFilter: ['data-readonly', 'data-view'] });
  queueMicrotask(() => destination.focus());
  return { element: panel, dispose: () => { disposed = true; pending?.abort(); clearTimeout(timer); unsubscribe(); permissions.disconnect(); } };
}