import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mdiSitemapOutline, mdiFileEditOutline, mdiFormatText, mdiFormatHeader1, mdiFormatHeader2, mdiFormatHeader3, mdiFormatHeader4, mdiFormatHeader5, mdiFormatHeader6 } from '@mdi/js';
import { equivalentMarkdown } from '../src/render/markdown';

const browserErrors = new WeakMap();
const corpus = JSON.parse(readFileSync(new URL('./Fixtures/compatibility.json', import.meta.url), 'utf8'));

async function revealCommand(root, id) {
  const command = root.locator(`[data-command="${id}"]`).first();
  const menus = await command.evaluate(element => {
    const labels = [];
    for (let menu = element.closest('details'); menu; menu = menu.parentElement?.closest('details')) labels.unshift(menu.querySelector(':scope > summary').getAttribute('aria-label'));
    return labels;
  });
  for (const label of menus) {
    const summary = root.locator(`summary[aria-label=${JSON.stringify(label)}]`);
    if (await summary.locator('..').getAttribute('open') === null) await summary.click();
  }
  return command;
}

test.beforeEach(async ({ page }) => {
  const errors = [];
  browserErrors.set(page, errors);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.waitForURL('**/Examples/editor-workspace.html');
  await page.evaluate(async () => { await Promise.all([window.editor.ready, window.secondary.ready]); });
});

test('translations localize controls and dialogs with ordered overrides and instance isolation', async ({ page }) => {
  await page.route('**/app-translations.json', route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ 'TOOLBAR.BOLD': 'App bold', 'EXAMPLE.ACTION': 'Eigene Aktion' }),
  }));
  await page.evaluate(async () => {
    Markian.registerExtension('localized-example', () => ({
      init(instance) {
        const removeDefaults = instance.registerTranslations({ 'EXAMPLE.ACTION': 'Custom action', 'EXAMPLE.HELP': 'Custom help' });
        const removeCommand = instance.getCommands().insert({
          id: 'example:localized', label: instance.translate('EXAMPLE.ACTION'), views: ['visual'], run: () => {},
        });
        const removeButton = instance.getToolbar().insert({ id: 'example:localized' }, 'history', 'undo');
        return () => { removeButton(); removeCommand(); removeDefaults(); };
      },
    }));
    const host = document.createElement('div');
    host.style.height = '440px';
    document.querySelector('main').prepend(host);
    window.localizedEditor = Markian.create(host, {
      markdown: '# Notizen\n\nalpha alpha',
      translations: ['/Translations/de.json', '/app-translations.json', { 'TOOLBAR.BOLD': 'Kräftig' }],
      extensions: { 'localized-example': { enabled: true } },
    });
    localizedEditor.element.id = 'localized-editor';
    await localizedEditor.ready;
  });
  const root = page.locator('#localized-editor');
  await expect(root).toHaveAttribute('aria-label', 'Markdown-Editor');
  await expect(root.locator('[data-command="bold"]').first()).toHaveAttribute('aria-label', 'Kräftig');
  await expect(root.locator('[data-command="bold"]').first()).toHaveAttribute('title', 'Kräftig');
  await expect(root.locator('[data-command="example:localized"]').first()).toHaveAttribute('title', 'Eigene Aktion');
  expect(await page.evaluate(() => localizedEditor.translate('EXAMPLE.HELP'))).toBe('Custom help');
  expect(await page.evaluate(() => localizedEditor.translate('EXAMPLE.UNKNOWN'))).toBe('EXAMPLE.UNKNOWN');
  await expect(page.locator('.demo-secondary [data-command="bold"]')).toHaveAttribute('title', 'Bold');
  for (const [width, theme] of [[960, 'light'], [390, 'dark']]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(theme => localizedEditor.setTheme(theme), theme);
    await page.evaluate(() => localizedEditor.execute('search'));
    const search = root.getByRole('search');
    await search.getByRole('textbox', { name: 'Suchen', exact: true }).fill('alpha');
    await expect(search.locator('output')).toHaveText('1 / 2');
    await search.getByRole('button', { name: 'Nächster Treffer', exact: true }).click();
    await expect(search.locator('output')).toHaveText('2 / 2');
    expect(await search.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight;
    })).toBe(true);
    await search.getByRole('button', { name: 'Suche schließen', exact: true }).click();
    await expect(root.locator('.ProseMirror')).toBeFocused();
    await page.evaluate(() => localizedEditor.execute('link'));
    const dialog = root.getByRole('dialog', { name: 'Link', exact: true });
    await expect(dialog.getByRole('textbox', { name: 'Linkziel', exact: true })).toBeFocused();
    await dialog.getByRole('button', { name: 'Link übernehmen', exact: true }).click();
    await expect(dialog.locator('output')).toHaveText('Wählen Sie ein sicheres Ziel.');
    await dialog.getByRole('button', { name: 'Schließen', exact: true }).click();
    await page.evaluate(() => localizedEditor.setMode('raw'));
    await expect(root.locator('.cm-content')).toHaveAttribute('aria-label', 'Markdown-Quelltext');
    await expect(root.locator('.markian-status')).toContainText('Quelltext');
    await page.evaluate(() => localizedEditor.setMode('visual'));
  }
  await page.evaluate(() => localizedEditor.execute('help'));
  await expect(root.locator('.markian-view.markian-document h2').first()).toHaveText('Tastatur');
  expect(await page.evaluate(() => localizedEditor.get())).toBe('# Notizen\n\nalpha alpha');
  await page.evaluate(() => localizedEditor.destroy());
  expect(browserErrors.get(page)).toEqual([]);
});

test('translations localize bundled code and Mermaid workspaces without changing source examples', async ({ page }) => {
  await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
  await page.addStyleTag({ url: '/dist/extensions/mermaid.css' });
  await page.evaluate(async () => {
    Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
    const host = document.createElement('div');
    host.style.height = '500px';
    document.querySelector('main').prepend(host);
    window.localizedEditor = Markian.create(host, {
      markdown: '```text\nliteral code\n```',
      translations: ['/Translations/de.json'],
      extensions: {
        code: { enabled: true, config: { languages: [] } },
        mermaid: { enabled: true, config: { renderer: { render: () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><text x="10" y="50" font-size="14">Example</text></svg>' } } },
      },
    });
    localizedEditor.element.id = 'localized-editor';
    await localizedEditor.ready;
  });
  const root = page.locator('#localized-editor');
  await root.locator('.ProseMirror pre > code').click();
  await page.evaluate(() => localizedEditor.execute('code:expand'));
  await expect(root.locator('.cm-content')).toHaveAttribute('aria-label', 'Code-Quelltext. Drücken Sie Escape und dann Tab, um den Fokus zu verlassen.');
  await expect(root.getByRole('button', { name: 'Zurück', exact: true })).toBeVisible();
  await expect(root.locator('summary[aria-label="Codesprache"]')).toBeVisible();
  await page.evaluate(() => { localizedEditor.back(); return localizedEditor.execute('mermaid:insert'); });
  await page.evaluate(() => localizedEditor.openView('mermaid', localizedEditor.getCodeTarget()));
  await expect(root.locator('.markian-mermaid-snippets h2')).toHaveText('Fragmente: Flussdiagramm');
  await expect(root.locator('.cm-content')).toHaveAttribute('aria-label', 'Mermaid-Quelltext');
  await expect(root.locator('summary[aria-label="Diagrammtyp"]')).toBeVisible();
  await expect(root.locator('.markian-mermaid .markian-diagram')).toHaveAttribute('data-state', 'ready');
  await expect(root.locator('.markian-mermaid-snippet').first()).toHaveAttribute('aria-label', 'Rechteck einfügen');
  await root.locator('.markian-mermaid-snippet').first().click();
  expect(await page.evaluate(() => localizedEditor.get())).toContain('A[Label]');
  for (const type of ['class', 'flowchart', 'sequence', 'state', 'usecase', 'erd', 'git']) {
    await page.evaluate(type => localizedEditor.execute(`mermaid:type:${type}`), type);
    expect(await root.locator('.markian-mermaid-snippets').textContent()).not.toMatch(/MERMAID\.[A-Z_]+/);
  }
  await page.evaluate(() => localizedEditor.execute('help'));
  await expect(root.locator('.markian-view.markian-document')).toContainText('Codeblöcke');
  await expect(root.locator('.markian-view.markian-document')).toContainText('Mermaid-Diagramme');
  await page.evaluate(() => localizedEditor.destroy());
  expect(browserErrors.get(page)).toEqual([]);
});

test('translation initialization errors restore the host and destruction rejects late assets', async ({ page }) => {
  await page.route('**/invalid-translations.json', route => route.fulfill({
    contentType: 'application/json', body: '{"TOOLBAR.BOLD": {"nested": true}}',
  }));
  await page.route('**/late-translations.json', async route => {
    await new Promise(resolve => setTimeout(resolve, 100));
    await route.fulfill({ contentType: 'application/json', body: '{"TOOLBAR.BOLD": "Late"}' });
  });
  const result = await page.evaluate(async () => {
    const host = document.createElement('div');
    document.querySelector('main').prepend(host);
    const failed = Markian.create(host, { markdown: '', translations: ['/invalid-translations.json'] });
    let reported;
    failed.on('error', event => { reported = event.error.message; });
    const error = await failed.ready.then(() => null, error => error.message);
    const restored = !host.hidden && !failed.element.isConnected;
    const late = Markian.create(host, { markdown: '', translations: ['/late-translations.json'] });
    const rejected = late.ready.then(() => false, () => true);
    late.destroy();
    return { error, reported, restored, cancelled: await rejected, detached: !late.element.isConnected, hidden: host.hidden };
  });
  expect(result.error).toContain('Invalid translation asset');
  expect(result.reported).toBe(result.error);
  expect(result.restored).toBe(true);
  expect(result.cancelled).toBe(true);
  expect(result.detached).toBe(true);
  expect(result.hidden).toBe(false);
  expect(browserErrors.get(page)).toEqual([]);
});

test('configured CSS URLs replace content styles and overlay the editor theme', async ({ page }) => {
  await page.route('**/host-content.css', route => route.fulfill({ contentType: 'text/css', body: '.css-configured .markian-document p { color: rgb(18, 52, 86); font-size: 19px; }' }));
  await page.route('**/host-theme.css', route => route.fulfill({ contentType: 'text/css', body: '.css-configured.markian { --markian-accent: rgb(170, 20, 40); }' }));
  await page.evaluate(async () => {
    const host = document.createElement('div');
    host.style.height = '400px';
    document.querySelector('main').prepend(host);
    window.cssEditor = Markian.create(host, { markdown: 'Custom content', markdownCssUrls: ['/host-content.css'], themeCssUrls: ['/host-theme.css'] });
    cssEditor.element.classList.add('css-configured');
    await cssEditor.ready;
  });
  const root = page.locator('.css-configured');
  await expect(root.locator('.markian-document p')).toHaveCSS('color', 'rgb(18, 52, 86)');
  await expect(root.locator('.markian-document p')).toHaveCSS('font-size', '19px');
  await expect(root).toHaveCSS('--markian-accent', 'rgb(170, 20, 40)');
  expect(await root.locator('link[data-markian-stylesheet]').evaluateAll(links => links.map(link => new URL(link.href).pathname))).toEqual(['/host-content.css', '/host-theme.css']);
  expect(await page.evaluate(() => editor.element.hasAttribute('data-markian-markdown-default'))).toBe(true);
  expect(await root.getAttribute('data-markian-markdown-default')).toBeNull();
  expect(await page.evaluate(async () => {
    const links = [...cssEditor.element.querySelectorAll('link[data-markian-stylesheet]')];
    cssEditor.destroy();
    const host = document.createElement('div');
    document.querySelector('main').prepend(host);
    const bare = Markian.create(host, { markdown: 'Unstyled content', markdownCssUrls: [] });
    await bare.ready;
    const noLinks = bare.element.querySelectorAll('link[data-markian-stylesheet]').length === 0;
    bare.destroy();
    host.remove();
    return noLinks && links.every(link => !link.isConnected);
  })).toBe(true);
});

test('focus colors the editor border without a document bar and respects host themes', async ({ page }) => {
  await page.evaluate(async () => {
    const host = document.createElement('div');
    host.style.height = '400px';
    document.querySelector('main').prepend(host);
    window.focusEditor = Markian.create(host, { markdown: 'Focus document' });
    focusEditor.element.classList.add('focus-configured');
    await focusEditor.ready;
  });
  const root = page.locator('.focus-configured');
  const document = root.locator('.ProseMirror');
  for (const width of [960, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate(theme => focusEditor.setTheme(theme), theme);
      await root.evaluate(element => element.style.removeProperty('--markian-focus-color'));
      const colors = await root.evaluate(element => {
        const probe = document.createElement('span');
        probe.style.cssText = 'color: var(--markian-accent); background-color: var(--markian-line)';
        element.append(probe);
        const style = getComputedStyle(probe);
        const colors = { accent: style.color, line: style.backgroundColor };
        probe.remove();
        return colors;
      });
      const bounds = await root.boundingBox();
      await document.focus();
      await expect(root).toHaveCSS('border-top-color', colors.accent);
      await expect(document).toHaveCSS('box-shadow', 'none');
      await root.evaluate(element => element.style.setProperty('--markian-focus-color', 'rgb(98, 0, 238)'));
      for (const side of ['top', 'right', 'bottom', 'left']) {
        await expect(root).toHaveCSS(`border-${side}-color`, 'rgb(98, 0, 238)');
      }
      await page.evaluate(() => editor.element.querySelector('.ProseMirror').focus());
      await expect(root).toHaveCSS('border-top-color', colors.line);
      expect(await root.boundingBox()).toEqual(bounds);
      await page.evaluate(() => focusEditor.setMode('raw'));
      await root.locator('.cm-content').focus();
      await expect(root).toHaveCSS('border-top-color', 'rgb(98, 0, 238)');
      await page.evaluate(() => focusEditor.setMode('visual'));
    }
  }
  await page.evaluate(() => focusEditor.destroy());
});

test('blank visual text area focuses on clicks throughout the pane and keeps scrolling local', async ({ page }) => {
  await page.evaluate(async () => {
    const container = document.createElement('div');
    container.style.height = '400px';
    const host = document.createElement('div');
    container.append(host);
    document.querySelector('main').prepend(container);
    window.blankEditor = Markian.create(host, { markdown: '' });
    blankEditor.element.classList.add('blank-configured');
    await blankEditor.ready;
  });
  const root = page.locator('.blank-configured');
  const surface = root.locator('.markian-visual');
  const document = surface.locator('.ProseMirror');
  const secondaryValue = await page.evaluate(() => secondary.get());
  for (const [width, theme] of [[960, 'light'], [390, 'dark']]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(theme => blankEditor.setTheme(theme), theme);
    for (const value of ['', 'Short document']) {
      await page.evaluate(value => blankEditor.set(value), value);
      for (const [x, y] of [[0.5, 0.5], [0.5, 0.9], [0.02, 0.5], [0.98, 0.5]]) {
        await root.locator('[data-command="fullscreen"]').focus();
        const bounds = await surface.boundingBox();
        await surface.click({ position: { x: bounds.width * x, y: bounds.height * y } });
        await expect(document).toBeFocused();
        expect(await page.evaluate(() => blankEditor.get())).toBe(value);
      }
      await page.keyboard.type('Typed here');
      expect(await page.evaluate(() => blankEditor.get())).toContain('Typed here');
      await expect.poll(() => surface.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
    }
  }
  await page.evaluate(() => blankEditor.set(Array.from({ length: 60 }, (_, index) => `Paragraph ${index}`).join('\n\n')));
  const pageScroll = await page.evaluate(() => window.scrollY);
  const bounds = await root.boundingBox();
  await surface.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(document.locator('p').last()).toBeInViewport();
  expect(await surface.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
  expect(await root.boundingBox()).toEqual(bounds);
  expect(await page.evaluate(() => secondary.get())).toBe(secondaryValue);
  await page.evaluate(() => blankEditor.destroy());
});

test('base editor CSS normalizes list and table spacing with external content styles', async ({ page }) => {
  await page.route('**/spacing-content.css', route => route.fulfill({ contentType: 'text/css', body: '.markdown-body p { margin: 0 0 16px; } .markdown-body th, .markdown-body td { padding: 6px 13px; }' }));
  await page.evaluate(async () => {
    const host = document.createElement('div');
    host.style.height = '500px';
    document.querySelector('main').prepend(host);
    window.spacingEditor = Markian.create(host, {
      markdown: 'Outside table\n\n- First paragraph\n\n  Second paragraph\n\n| File | Responsibility |\n| --- | --- |\n| index.ts | Factory |',
      markdownCssUrls: ['/spacing-content.css'],
    });
    await spacingEditor.ready;
    spacingEditor.element.classList.add('spacing-configured');
    spacingEditor.element.querySelector('.markian-document').classList.add('markdown-body');
  });
  const root = page.locator('.spacing-configured');
  for (const tag of ['li', 'th', 'td']) {
    const paragraph = root.locator(`.markian-document ${tag} > p`).first();
    await expect(paragraph).toHaveCSS('margin-top', '0px');
    await expect(paragraph).toHaveCSS('margin-bottom', '0px');
  }
  await expect(root.locator('.markian-document li > p + p')).toHaveCSS('margin-top', '16px');
  await expect(root.locator('.markian-document > p').first()).toHaveCSS('margin-bottom', '16px');
  await expect(root.locator('.markian-document td').first()).toHaveCSS('padding', '6px 13px');
  await page.evaluate(() => spacingEditor.destroy());
});

test('CSS URL validation and load failure restore the host', async ({ page }) => {
  await page.route('**/missing-content.css', route => route.fulfill({ status: 404, contentType: 'text/css', body: '' }));
  const result = await page.evaluate(async () => {
    const host = document.createElement('div');
    document.querySelector('main').prepend(host);
    let validation = '';
    try { Markian.create(host, { markdown: 'Keep source', markdownCssUrls: ['javascript:alert(1)'] }); }
    catch (error) { validation = error.message; }
    const instance = Markian.create(host, { markdown: 'Keep source', markdownCssUrls: ['/missing-content.css'] });
    let failure = '';
    try { await instance.ready; } catch (error) { failure = error.message; }
    return { validation, failure, restored: !host.hidden, removed: !instance.element.isConnected };
  });
  expect(result.validation).toContain('HTTP(S)');
  expect(result.failure).toContain('Unable to load Markian stylesheet');
  expect(result.restored).toBe(true);
  expect(result.removed).toBe(true);
});

async function mermaidFixture(page, kind = 'supplied') {
  await page.addStyleTag({ url: '/dist/extensions/mermaid.css' });
  await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
  await page.evaluate(async kind => {
    Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
    const host = document.createElement('div');
    host.style.height = '560px';
    document.querySelector('main').prepend(host);
    window.diagramCalls = [];
    const renderer = { render: async ({ source, theme, signal }) => {
      diagramCalls.push({ source, theme, signal });
      if (kind === 'delayed') await new Promise(resolve => { (window.diagramResolves ??= []).push(resolve); });
      if (source.includes('invalid')) throw new Error('Invalid diagram syntax');
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 160"><defs><marker id="arrow"><path d="M0 0L5 5"/></marker></defs><g class="node"><rect id="node" width="180" height="80"/><text x="10" y="40">${theme}</text></g><path marker-end="url(#arrow)" d="M0 90L100 90"/><script>alert(1)</script><foreignObject><p>Unsafe</p></foreignObject><a href="javascript:alert(1)"><text>Link</text></a></svg>`;
    } };
    window.diagramEditor = Markian.create(host, {
      markdown: '# Diagrams\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\n```mermaid\nflowchart TD\n  C --> D\n```\n',
      extensions: { mermaid: { enabled: true, config: kind === 'missing' ? {} : kind === 'local' ? { source: '/node_modules/pele/dist/pele.global.js' } : { renderer } } },
    });
    await diagramEditor.ready;
  }, kind);
  const root = page.locator('[data-markian]').filter({ has: page.locator('.markian-diagram') }).first();
  await root.locator('.markian-diagram').first().hover();
  return root;
}

test('editing below Mermaid keeps scroll and rendered diagram stable', async ({ page }) => {
  await page.addStyleTag({ url: '/dist/extensions/mermaid.css' });
  await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
  await page.evaluate(async () => {
    Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
    editor.destroy();
    window.scrollDiagramRenders = 0;
    window.editor = Markian.create(document.getElementById('editor'), {
      markdown: '# Diagram\n\n```mermaid\nsequenceDiagram\n participant A\n participant B\n A->>B: Request\n B-->>A: Response\n```\n\n'
        + '## Below diagram\n\n'
        + Array.from({ length: 30 }, (_, index) => `Paragraph ${index}`).join('\n\n')
        + '\n\n| A | B |\n| --- | --- |\n| First | Value |\n| Last | End |\n\nAfter',
      extensions: { mermaid: { enabled: true, config: { renderer: { render: () => {
        scrollDiagramRenders++;
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 1200"><text x="20" y="40">Diagram</text></svg>';
      } } } } },
    });
    await editor.ready;
  });
  const root = page.locator('[data-markian]').first();
  await expect(root.locator('.markian-diagram')).toHaveAttribute('data-state', 'ready');
  await root.locator('.ProseMirror table td').first().click();
  const initial = await root.locator('.markian-visual').evaluate(element => {
    window.scrollDiagramNode = element.querySelector('.markian-diagram');
    window.scrollSamples = [];
    window.scrollingSample = true;
    const sample = () => {
      scrollSamples.push(element.scrollTop);
      if (scrollingSample) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    return element.scrollTop;
  });
  expect(initial).toBeGreaterThan(500);
  await root.locator('.markian-table-actions [data-command="table:row-after"]').click();
  await expect(root.locator('table tr')).toHaveCount(4);
  await root.locator('.ProseMirror > p').filter({ hasText: 'Paragraph 20' }).click();
  await root.locator('.markian-visual').evaluate(element => { scrollSamples = [element.scrollTop]; });
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('More');
  await page.keyboard.press('Enter');
  const result = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    scrollingSample = false;
    return {
      samples: scrollSamples,
      sameNode: scrollDiagramNode === editor.element.querySelector('.markian-diagram'),
      renders: scrollDiagramRenders,
    };
  });
  expect(Math.min(...result.samples)).toBeGreaterThan(500);
  expect(result.sameNode).toBe(true);
  expect(result.renders).toBe(1);
  const heading = root.locator('.ProseMirror h2');
  await expect(heading).toHaveAttribute('id', 'below-diagram');
  await heading.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' updated');
  await expect(heading).toHaveAttribute('id', 'below-diagram-updated');
  await expect.poll(() => page.evaluate(() => ({
    sameNode: scrollDiagramNode === editor.element.querySelector('.markian-diagram'),
    renders: scrollDiagramRenders,
  }))).toEqual({ sameNode: true, renders: 1 });
  await page.evaluate(() => editor.execute('undo'));
  await expect(heading).toHaveAttribute('id', 'below-diagram');
});

test('code and Mermaid refreshes keep document layout stable while typing', async ({ page }, testInfo) => {
  await page.addStyleTag({ url: '/dist/extensions/mermaid.css' });
  await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
  await page.evaluate(async () => {
    Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
    const container = document.createElement('div');
    container.style.height = '560px';
    const mount = document.createElement('div');
    container.append(mount);
    document.querySelector('main').prepend(container);
    window.refreshRequests = [];
    window.holdRefresh = false;
    const wait = () => holdRefresh ? new Promise((resolve, reject) => refreshRequests.push({ resolve, reject })) : Promise.resolve();
    window.refreshEditor = Markian.create(mount, {
      markdown: 'Type here\n\n```javascript\nconst value = 1;\n```\n\n```mermaid\nflowchart LR\n A --> B\n```',
      extensions: {
        code: { enabled: true, config: { languages: [{ id: 'javascript', label: 'JavaScript', highlighter: {
          apiVersion: 1, version: 'test', language: 'javascript',
          highlight: async () => { await wait(); return [{ from: 0, to: 5, className: 'tok-keyword' }]; },
        } }] } },
        mermaid: { enabled: true, config: { renderer: { render: async () => {
          await wait();
          return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><text x="20" y="40">Diagram</text></svg>';
        } } } },
      },
    });
    refreshEditor.element.classList.add('refresh-test');
    await refreshEditor.ready;
  });
  const root = page.locator('.refresh-test');
  const prose = root.locator('.ProseMirror');
  const codeStatus = root.locator('.markian-code-status');
  const diagramStatus = root.locator('.markian-diagram-status');
  const secondaryValue = await page.evaluate(() => secondary.get());
  for (const [width, theme] of [[960, 'light'], [390, 'dark']]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(theme => refreshEditor.setTheme(theme), theme);
    await expect(root.locator('.markian-diagram')).toHaveAttribute('data-state', 'ready');
    await expect(root.locator('.tok-keyword')).toHaveText('const');
    await prose.locator('p').first().click();
    await page.keyboard.press('End');
    const height = await prose.evaluate(element => element.scrollHeight);
    await page.evaluate(() => {
      holdRefresh = true;
      refreshEditor.element.querySelector('[aria-label="Retry highlighting"]').click();
      refreshEditor.element.querySelector('[aria-label="Retry diagram"]').click();
    });
    await expect.poll(() => page.evaluate(() => refreshRequests.length)).toBe(2);
    await expect(codeStatus).toBeHidden();
    await expect(diagramStatus).toBeHidden();
    await expect(root.locator('.markian-diagram-canvas > svg')).toBeVisible();
    await page.keyboard.type(' typing');
    expect(await prose.evaluate(element => element.scrollHeight)).toBe(height);
    await expect(codeStatus).toBeHidden();
    await expect(diagramStatus).toBeHidden();
    await page.evaluate(() => editor.element.querySelector('.ProseMirror').focus());
    await expect(codeStatus).toBeVisible();
    await expect(diagramStatus).toBeVisible();
    expect(await prose.evaluate(element => element.scrollHeight)).toBe(height);
    await prose.focus();
    await page.screenshot({ path: testInfo.outputPath(`refresh-${theme}-${width}.png`) });
    await page.evaluate(() => {
      holdRefresh = false;
      refreshRequests.splice(0).forEach(request => request.resolve());
    });
    await expect(root.locator('.markian-diagram')).toHaveAttribute('data-state', 'ready');
    await expect(root.locator('.tok-keyword')).toHaveText('const');
    expect(await prose.evaluate(element => element.scrollHeight)).toBe(height);
  }
  await page.evaluate(() => {
    holdRefresh = true;
    refreshEditor.element.querySelector('[aria-label="Retry highlighting"]').click();
    refreshEditor.element.querySelector('[aria-label="Retry diagram"]').click();
  });
  await expect.poll(() => page.evaluate(() => refreshRequests.length)).toBe(2);
  await page.evaluate(() => refreshRequests.splice(0).forEach(request => request.reject(new Error('Refresh failed'))));
  await expect(codeStatus).toBeVisible();
  await expect(codeStatus).toHaveText('Refresh failed');
  await expect(diagramStatus).toBeVisible();
  await expect(diagramStatus).toHaveText('Refresh failed');
  expect(await page.evaluate(() => secondary.get())).toBe(secondaryValue);
  expect(browserErrors.get(page)).toEqual([]);
  await page.evaluate(() => refreshEditor.destroy());
});

test('Mermaid optional core and disabled instances request no renderer assets', async ({ page }) => {
  const requests = [];
  page.on('request', request => { if (/mermaid/i.test(request.url())) requests.push(request.url()); });
  await page.evaluate(async () => {
    editor.set('```mermaid\nflowchart LR\n A-->B\n```');
    const host = document.createElement('div');
    document.body.append(host);
    window.disabledDiagram = Markian.create(host, { markdown: editor.get(), extensions: { mermaid: { enabled: false, config: { source: '/must-not-load.js' } } } });
    await disabledDiagram.ready;
    await editor.execute('preview');
  });
  await expect(page.locator('.markian-view code.language-mermaid')).toHaveCount(1);
  expect(requests).toEqual([]);
});

test('Mermaid supplied renderer scopes IDs, sanitizes SVG and keeps instance themes independent', async ({ page }) => {
  const root = await mermaidFixture(page);
  const commands = await root.locator('.markian-toolbar [data-command]').evaluateAll(elements => elements.map(element => element.dataset.command));
  expect(commands.indexOf('mermaid:insert')).toBeGreaterThan(commands.indexOf('image'));
  expect(commands.indexOf('mermaid:insert')).toBeGreaterThan(commands.indexOf('table:insert'));
  expect(commands.indexOf('mermaid:insert')).toBeLessThan(commands.indexOf('rule'));
  await expect(root.locator('.markian-diagram[data-state="ready"]')).toHaveCount(2);
  await expect(root.locator('.markian-diagram script, .markian-diagram foreignObject, .markian-diagram a')).toHaveCount(0);
  const ids = await root.locator('.markian-diagram [id]').evaluateAll(elements => elements.map(element => element.id));
  expect(new Set(ids).size).toBe(ids.length);
  await page.evaluate(() => diagramEditor.setTheme('dark'));
  await expect(root.locator('.markian-diagram text').first()).toHaveText('dark');
  expect(await page.evaluate(() => editor.element.dataset.theme)).toBe('light');
  const value = await page.evaluate(() => diagramEditor.get());
  await page.evaluate(() => diagramEditor.execute('preview'));
  await expect(root.locator('.markian-view .markian-diagram[data-state="ready"]')).toHaveCount(2);
  expect(await page.evaluate(() => diagramEditor.get())).toBe(value);
});

test('Mermaid Backspace after a rendered diagram deletes the entire fence and supports undo', async ({ page }) => {
  const root = await mermaidFixture(page);
  await page.evaluate(() => diagramEditor.set('Before\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\nAfter'));
  await expect(root.locator('.markian-diagram[data-state="ready"]')).toHaveCount(1);
  const initial = await page.evaluate(() => diagramEditor.get());
  const paragraph = root.locator('.markian-document > p').last();
  await paragraph.click();
  await page.keyboard.press('Home');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press('Backspace');
  await expect(root.locator('.markian-diagram')).toHaveCount(0);
  expect(await page.evaluate(() => diagramEditor.get())).toBe('Before\n\nAfter');
  await page.keyboard.type('Still editable ');
  expect(await page.evaluate(() => diagramEditor.get())).toBe('Before\n\nStill editable After');
  await page.evaluate(() => diagramEditor.execute('undo'));
  await page.evaluate(() => diagramEditor.execute('undo'));
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
  await expect(root.locator('.markian-diagram[data-state="ready"]')).toHaveCount(1);
});

test('workspace plain-text caret toolbar copies the body and deletes the whole block with undo', async ({ page }, testInfo) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const root = page.locator('[data-markian]').first();
  const initial = await page.evaluate(() => editor.get());
  const block = root.locator('.ProseMirror pre').first();
  await block.locator('code').click();
  const remove = root.locator('.markian-floating [data-command="code:delete"]');
  const copy = root.locator('.markian-floating [data-command="code:copy"]');
  await expect(remove).toBeVisible();
  await expect(copy).toBeVisible();
  await expect(root.locator('.markian-floating [data-command="code:expand"]')).toBeVisible();
  await expect(remove.locator('svg path')).toHaveCount(1);
  const selection = await page.evaluate(() => getSelection().toString());
  const revision = await page.evaluate(() => editor.revision);
  await copy.click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('hello, world');
  expect(await page.evaluate(() => getSelection().toString())).toBe(selection);
  expect(await page.evaluate(() => editor.revision)).toBe(revision);
  expect(await page.evaluate(() => editor.get())).toBe(initial);
  await testInfo.attach('workspace-plain-text-delete', { body: await root.screenshot({ path: testInfo.outputPath('workspace-plain-text-delete.png') }), contentType: 'image/png' });
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(remove).toHaveCount(0);
  expect(await page.evaluate(() => editor.execute('code:delete'))).toBe(false);
  await page.evaluate(() => editor.setReadOnly(false));
  await block.locator('code').click();
  await remove.click();
  await expect(root.locator('.ProseMirror pre')).toHaveCount(0);
  const deleted = await page.evaluate(() => editor.get());
  expect(deleted).not.toContain('hello, world');
  expect(deleted).toContain('Generated content stays readable.');
  expect(deleted).toContain('# Field notes');
  await expect(root.locator('.ProseMirror')).toBeFocused();
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe(initial);
  await page.evaluate(() => editor.execute('redo'));
  expect(await page.evaluate(() => editor.get())).toBe(deleted);
});

test('core-only caret copying and deletion support plain and unknown fences without removing adjacent text', async ({ page }) => {
  await page.evaluate(async () => {
    window.blockCopies = [];
    window.rejectBlockCopy = false;
    Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async value => {
      if (rejectBlockCopy) throw new Error('Clipboard permission denied');
      blockCopies.push(value);
    } });
    const host = document.createElement('div');
    host.style.height = '400px';
    document.querySelector('main').prepend(host);
    window.coreDelete = Markian.create(host, { markdown: 'Before' });
    coreDelete.element.classList.add('core-delete-test');
    await coreDelete.ready;
  });
  const root = page.locator('.core-delete-test');
  const remove = root.locator('.markian-floating [data-command="code:delete"]');
  const copy = root.locator('.markian-floating [data-command="code:copy"]');
  const secondaryValue = await page.evaluate(() => secondary.get());
  await page.setViewportSize({ width: 390, height: 1000 });
  await page.evaluate(() => coreDelete.setTheme('dark'));
  for (const language of ['', 'text', 'unlisted']) {
    const body = '  hello, world\n\tsecond line  \n';
    const initial = `Before\n\n\`\`\`${language}\n${body}\n\`\`\`\n\nAfter`;
    await page.evaluate(initial => coreDelete.set(initial), initial);
    expect(await page.evaluate(() => coreDelete.execute('code:delete'))).toBe(false);
    expect(await page.evaluate(() => coreDelete.execute('code:copy'))).toBe(false);
    await root.locator('.ProseMirror pre code').click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ArrowRight');
    await expect(remove).toBeVisible();
    await expect(copy).toBeVisible();
    const revision = await page.evaluate(() => coreDelete.revision);
    const selection = await page.evaluate(() => getSelection().toString());
    await copy.click();
    expect(await page.evaluate(() => blockCopies.at(-1))).toBe(body);
    expect(await page.evaluate(() => getSelection().toString())).toBe(selection);
    expect(await page.evaluate(() => coreDelete.get())).toBe(initial);
    expect(await page.evaluate(() => coreDelete.revision)).toBe(revision);
    await expect(root.locator('.markian-floating [data-command="code:expand"]')).toHaveCount(0);
    await page.evaluate(() => coreDelete.setDisabled(true));
    await expect(remove).toHaveCount(0);
    expect(await page.evaluate(() => coreDelete.execute('code:delete'))).toBe(false);
    await expect(copy).toBeVisible();
    await copy.click();
    expect(await page.evaluate(() => blockCopies.at(-1))).toBe(body);
    await page.evaluate(() => coreDelete.setDisabled(false));
    await remove.click();
    expect(await page.evaluate(() => coreDelete.get())).toBe('Before\n\nAfter');
    await expect(root.locator('.ProseMirror')).toBeFocused();
    await page.evaluate(() => coreDelete.execute('undo'));
    expect(await page.evaluate(() => coreDelete.get())).toBe(initial);
    await page.evaluate(() => coreDelete.execute('redo'));
    expect(await page.evaluate(() => coreDelete.get())).toBe('Before\n\nAfter');
    expect(await page.evaluate(() => secondary.get())).toBe(secondaryValue);
  }
  await page.evaluate(() => coreDelete.destroy());
});

for (const language of ['javascript', 'mermaid']) {
  test(`${language} hover copying and deletion target the whole fence with undo and permission guards`, async ({ page }, testInfo) => {
    await page.addStyleTag({ url: '/dist/extensions/mermaid.css' });
    await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
    await page.evaluate(async language => {
      window.blockCopies = [];
      window.rejectBlockCopy = false;
      Object.defineProperty(navigator.clipboard, 'writeText', { configurable: true, value: async value => {
        if (rejectBlockCopy) throw new Error('Clipboard permission denied');
        blockCopies.push(value);
      } });
      Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
      const host = document.createElement('div');
      host.style.height = '500px';
      document.querySelector('main').prepend(host);
      window.blockDeleteEditor = Markian.create(host, {
        markdown: `Before\n\n\`\`\`${language}\n${language === 'mermaid' ? 'flowchart LR\n A --> B' : 'const first = 1;'}\n\`\`\`\n\nBetween\n\n\`\`\`${language}\n${language === 'mermaid' ? 'flowchart LR\n C --> D' : 'const second = 2;'}\n\`\`\`\n\nAfter`,
        readOnly: true,
        extensions: {
          code: { enabled: true },
          mermaid: { enabled: true, config: { renderer: { render: ({ source }) => {
            if (source.includes('invalid')) throw new Error('Invalid diagram syntax');
            return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80"><text x="5" y="20">Diagram</text></svg>';
          } } } },
        },
      });
      blockDeleteEditor.element.classList.add('block-delete-test');
      window.blockDeleteErrors = [];
      blockDeleteEditor.on('error', event => blockDeleteErrors.push(event.error.message));
      await blockDeleteEditor.ready;
      window.blockDeleteInitial = blockDeleteEditor.get();
    }, language);
    const root = page.locator('.block-delete-test');
    const blocks = root.locator(language === 'mermaid' ? '.markian-document .markian-diagram' : '.markian-document .markian-code-preview');
    const secondaryValue = await page.evaluate(() => secondary.get());
    const remove = blocks.last().getByRole('button', { name: 'Delete code block', exact: true, includeHidden: true });
    const copy = blocks.last().getByRole('button', { name: 'Copy code', exact: true });
    await blocks.last().hover();
    await expect(remove).toBeHidden();
    await remove.evaluate(button => button.click());
    expect(await page.evaluate(() => blockDeleteErrors)).toEqual(['Code deletion requires an editable visual view.']);
    expect(await page.evaluate(() => blockDeleteEditor.get())).toBe(await page.evaluate(() => blockDeleteInitial));
    const body = language === 'mermaid' ? 'flowchart LR\n C --> D' : 'const second = 2;';
    await blocks.last().hover();
    await copy.click();
    expect(await page.evaluate(() => blockCopies)).toEqual([body]);
    expect(await page.evaluate(() => blockDeleteEditor.get())).toBe(await page.evaluate(() => blockDeleteInitial));
    await page.evaluate(() => { rejectBlockCopy = true; });
    await copy.click();
    await expect(root.getByRole('alert')).toContainText('Clipboard permission denied');
    expect(await page.evaluate(() => blockCopies)).toEqual([body]);
    await page.evaluate(() => { rejectBlockCopy = false; });

    for (const [width, theme] of [[960, 'light'], [390, 'dark']]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(theme => {
        blockDeleteEditor.setReadOnly(false);
        blockDeleteEditor.setTheme(theme);
        blockDeleteEditor.set(blockDeleteInitial);
      }, theme);
      await root.locator('.ProseMirror > p').first().click();
      await page.keyboard.press('Home');
      await page.keyboard.type('Moved ');
      const initial = await page.evaluate(() => blockDeleteEditor.get());
      const remaining = initial.replace(`\n\n\`\`\`${language}\n${language === 'mermaid' ? 'flowchart LR\n C --> D' : 'const second = 2;'}\n\`\`\``, '');
      await blocks.last().hover();
      await expect(remove).toBeVisible();
      await expect(copy).toBeVisible();
      await copy.focus();
      await expect(copy).toBeFocused();
      await page.keyboard.press('Enter');
      expect(await page.evaluate(() => blockCopies.at(-1))).toBe(body);
      expect(await page.evaluate(() => blockDeleteEditor.get())).toBe(initial);
      await expect(remove.locator('svg path')).toHaveCount(1);
      await remove.focus();
      await expect(remove).toBeFocused();
      expect(await blocks.last().locator('.markian-floating').evaluate(element => element.clientWidth <= element.parentElement.clientWidth)).toBe(true);
      await testInfo.attach(`${language}-${width}-${theme}-delete`, { body: await root.screenshot({ path: testInfo.outputPath(`${width}-${theme}-delete.png`) }), contentType: 'image/png' });
      await page.evaluate(() => blockDeleteEditor.setDisabled(true));
      await expect(remove).toBeHidden();
      await copy.click();
      expect(await page.evaluate(() => blockCopies.at(-1))).toBe(body);
      await page.evaluate(() => blockDeleteEditor.setDisabled(false));
      await blocks.last().hover();
      await remove.click();
      await expect(blocks).toHaveCount(1);
      expect(await page.evaluate(() => blockDeleteEditor.get())).toBe(remaining);
      await expect(root.locator('.ProseMirror')).toBeFocused();
      await page.evaluate(() => blockDeleteEditor.execute('undo'));
      expect(await page.evaluate(() => blockDeleteEditor.get())).toBe(initial);
      await page.evaluate(() => blockDeleteEditor.execute('redo'));
      expect(await page.evaluate(() => blockDeleteEditor.get())).toBe(remaining);
      await page.evaluate(() => blockDeleteEditor.execute('preview'));
      await expect(root.getByRole('button', { name: 'Delete code block', exact: true })).toHaveCount(0);
      await expect(root.getByRole('button', { name: 'Copy code', exact: true })).toHaveCount(0);
      await root.getByRole('button', { name: 'Back', exact: true }).click();
      expect(await page.evaluate(() => secondary.get())).toBe(secondaryValue);
    }

    await page.evaluate(language => blockDeleteEditor.set(`\`\`\`${language}\n${language === 'mermaid' ? 'invalid diagram' : 'const only = 1;'}\n\`\`\``), language);
    if (language === 'mermaid') await expect(blocks).toHaveAttribute('data-state', 'error');
    const only = await page.evaluate(() => blockDeleteEditor.get());
    await blocks.hover();
    await copy.click();
    expect(await page.evaluate(() => blockCopies.at(-1))).toBe(language === 'mermaid' ? 'invalid diagram' : 'const only = 1;');
    await remove.click();
    expect(await page.evaluate(() => blockDeleteEditor.get())).toBe('');
    await expect(root.locator('.ProseMirror')).toBeFocused();
    await page.keyboard.type('Still editable');
    expect(await page.evaluate(() => blockDeleteEditor.get())).toBe('Still editable');
    await page.evaluate(() => blockDeleteEditor.execute('undo'));
    await page.evaluate(() => blockDeleteEditor.execute('undo'));
    expect(await page.evaluate(() => blockDeleteEditor.get())).toBe(only);
    await page.evaluate(() => blockDeleteEditor.destroy());
  });
}

test('Mermaid Backspace from an empty following paragraph respects read-only state', async ({ page }) => {
  const root = await mermaidFixture(page);
  await page.evaluate(() => diagramEditor.set('Before\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\nAfter'));
  const paragraph = root.locator('.markian-document > p').last();
  await paragraph.click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press('Backspace');
  await expect(paragraph).toBeEmpty();
  const initial = await page.evaluate(() => diagramEditor.get());
  await page.evaluate(() => diagramEditor.setReadOnly(true));
  await page.keyboard.press('Backspace');
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
  await page.evaluate(() => diagramEditor.setReadOnly(false));
  await paragraph.click();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press('Backspace');
  expect(await page.evaluate(() => diagramEditor.get())).not.toContain('```');
  await page.evaluate(() => diagramEditor.execute('undo'));
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
});

test('Mermaid Delete before a rendered diagram removes the fence and respects read-only state', async ({ page }) => {
  const root = await mermaidFixture(page);
  await page.evaluate(() => diagramEditor.set('Before\n\n```mermaid\nflowchart LR\n  A --> B\n```\n\nAfter'));
  const initial = await page.evaluate(() => diagramEditor.get());
  const paragraph = root.locator('.markian-document > p').first();
  await paragraph.click();
  await page.keyboard.press('End');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => diagramEditor.setReadOnly(true));
  await page.keyboard.press('Delete');
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
  await page.evaluate(() => diagramEditor.setReadOnly(false));
  await paragraph.click();
  await page.keyboard.press('End');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press('Delete');
  expect(await page.evaluate(() => diagramEditor.get())).toBe('Before\n\nAfter');
  await page.keyboard.type(' still editable');
  expect(await page.evaluate(() => diagramEditor.get())).toBe('Before still editable\n\nAfter');
  await page.evaluate(() => diagramEditor.execute('undo'));
  await page.evaluate(() => diagramEditor.execute('undo'));
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
  await expect(root.locator('.markian-diagram[data-state="ready"]')).toHaveCount(1);
});

test('Mermaid drafts save before Back, suspend for Help, and commit once with local history', async ({ page }) => {
  const root = await mermaidFixture(page);
  const initial = await page.evaluate(() => diagramEditor.get());
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  await expect(root).toHaveAttribute('data-view', 'mermaid');
  await page.evaluate(() => { window.diagramChanges = 0; diagramEditor.on('change', () => diagramChanges++); });
  const input = root.locator('.markian-mermaid .cm-content');
  await input.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n  B --> C');
  const draft = await page.evaluate(() => diagramEditor.get());
  expect(draft).toContain('B --> C');
  expect(draft).toContain('# Diagrams');
  await page.evaluate(() => diagramEditor.on('save-request', () => { window.savedDiagramDraft = diagramEditor.get(); }));
  await page.keyboard.press('Control+s');
  expect(await page.evaluate(() => savedDiagramDraft)).toBe(draft);
  await page.evaluate(() => diagramEditor.execute('help'));
  await expect(root.locator('.markian-view:not([hidden])')).toContainText('Mermaid diagrams');
  expect(await page.evaluate(() => diagramEditor.get())).toBe(draft);
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(() => diagramEditor.execute('mermaid:undo'));
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
  await page.evaluate(() => diagramEditor.execute('mermaid:redo'));
  const before = await page.evaluate(() => diagramChanges);
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  expect(await page.evaluate(() => diagramChanges)).toBe(before);
  expect(await page.evaluate(() => diagramEditor.get())).toBe(draft);
  await page.evaluate(() => diagramEditor.execute('undo'));
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
});

test('Mermaid diagram templates replace only the active block and render with local history', async ({ page }) => {
  const root = await mermaidFixture(page, 'local');
  const initial = await page.evaluate(() => diagramEditor.get());
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  const workspace = root.locator('.markian-mermaid');
  for (const [id, label, declaration] of [
    ['class', 'Class', 'classDiagram'], ['flowchart', 'Flowchart', 'flowchart LR'],
    ['sequence', 'Sequence', 'sequenceDiagram'], ['state', 'State', 'stateDiagram-v2'],
    ['usecase', 'Use case', 'flowchart LR'], ['erd', 'ERD', 'erDiagram'], ['git', 'Git graph', 'gitGraph'],
  ]) {
    const before = await page.evaluate(() => diagramEditor.get());
    await (await revealCommand(root, `mermaid:type:${id}`)).click();
    await expect(workspace.getByRole('heading', { name: `${label} snippets`, exact: true })).toBeVisible();
    await expect(workspace.locator('.markian-diagram')).toHaveAttribute('data-state', 'ready');
    await expect(workspace.locator('svg.pele')).toHaveCount(1);
    await expect(workspace.locator('.cm-content .tok-keyword').first()).toHaveText(declaration.split(' ')[0]);
    const draft = await page.evaluate(() => diagramEditor.get());
    expect(draft).toContain(`\`\`\`mermaid\n${declaration}`);
    expect(draft).toContain('```mermaid\nflowchart TD\n  C --> D\n```');
    await page.evaluate(() => diagramEditor.execute('mermaid:undo'));
    expect(await page.evaluate(() => diagramEditor.get())).toBe(before);
    await page.evaluate(() => diagramEditor.execute('mermaid:redo'));
    expect(await page.evaluate(() => diagramEditor.get())).toBe(draft);
  }
  const draft = await page.evaluate(() => diagramEditor.get());
  await page.evaluate(() => diagramEditor.execute('help'));
  expect(await page.evaluate(() => diagramEditor.execute('mermaid:type:class'))).toBe(false);
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(workspace.getByRole('heading', { name: 'Git graph snippets' })).toBeVisible();
  expect(await page.evaluate(() => diagramEditor.get())).toBe(draft);
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(() => diagramEditor.execute('undo'));
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) test(`Mermaid snippet selection, permissions and bounded panes at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const root = await mermaidFixture(page);
  await page.evaluate(theme => diagramEditor.setTheme(theme), theme);
  const initial = await page.evaluate(() => diagramEditor.get());
  const other = await page.evaluate(() => secondary.get());
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  const workspace = root.locator('.markian-mermaid');
  const sidebar = workspace.getByRole('complementary', { name: 'Diagram snippets' });
  await expect(sidebar.getByRole('button', { name: 'Insert Rectangle', exact: true }).locator('code')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(sidebar.getByRole('button', { name: 'Insert Rectangle', exact: true }).locator('.tok-string')).toHaveText('[Label]');
  await expect(workspace.locator('.cm-content .tok-keyword').first()).toHaveText('flowchart');
  const syntaxColor = await workspace.locator('.cm-content .tok-keyword').first().evaluate(element => getComputedStyle(element).color);
  const plainColor = await workspace.locator('.cm-content').evaluate(element => getComputedStyle(element).color);
  expect(syntaxColor).not.toBe(plainColor);
  await page.evaluate(() => { diagramEditor.search({ query: 'A --> B' }); diagramEditor.selectSearch(0); });
  await sidebar.getByRole('button', { name: 'Insert Rectangle', exact: true }).click();
  await expect(workspace.locator('.cm-content')).toBeFocused();
  expect(await page.evaluate(() => diagramEditor.get())).toContain('flowchart LR\n  A[Label]');
  expect(await page.evaluate(() => secondary.get())).toBe(other);
  await page.evaluate(() => diagramEditor.execute('mermaid:undo'));
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
  await page.evaluate(() => diagramEditor.execute('mermaid:redo'));
  const snippetDraft = await page.evaluate(() => diagramEditor.get());
  await page.evaluate(() => diagramEditor.setReadOnly(true));
  await expect(sidebar.getByRole('button', { name: 'Insert Rectangle', exact: true })).toBeDisabled();
  expect(await page.evaluate(() => diagramEditor.execute('mermaid:snippet', 'no change'))).toBe(false);
  expect(await page.evaluate(() => diagramEditor.execute('mermaid:type:class'))).toBe(false);
  expect(await page.evaluate(() => diagramEditor.get())).toBe(snippetDraft);
  await page.evaluate(() => { diagramEditor.setReadOnly(false); diagramEditor.setDisabled(true); });
  await expect(sidebar.getByRole('button', { name: 'Insert Rectangle', exact: true })).toBeDisabled();
  await page.evaluate(() => diagramEditor.setDisabled(false));
  await workspace.locator('.cm-content').click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('sequenceDiagram\n  participant User\n  participant System\n');
  await expect(sidebar.getByRole('heading', { name: 'Sequence snippets' })).toBeVisible();
  const message = sidebar.getByRole('button', { name: 'Insert Message', exact: true });
  await message.focus();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => diagramEditor.get())).toContain('User->>System: Request');
  await expect(workspace.locator('.cm-content')).toBeFocused();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('unsupported source');
  await expect(sidebar.getByRole('heading', { name: 'Mermaid snippets' })).toBeVisible();
  await expect(sidebar.getByRole('button')).toHaveCount(1);
  await page.evaluate(() => diagramEditor.execute('mermaid:undo'));
  await expect(sidebar.getByRole('heading', { name: 'Sequence snippets' })).toBeVisible();
  const geometry = await workspace.evaluate(element => {
    const sidebar = element.querySelector('.markian-mermaid-snippets');
    const code = element.querySelector('.markian-mermaid-source');
    const preview = element.querySelector('.markian-diagram');
    return {
      width: element.clientWidth, scrollWidth: element.scrollWidth,
      sidebar: sidebar.getBoundingClientRect().toJSON(), code: code.getBoundingClientRect().toJSON(),
      preview: preview.getBoundingClientRect().toJSON(), sidebarOverflow: getComputedStyle(sidebar).overflowY,
    };
  });
  expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width);
  expect(geometry.sidebar.right).toBeLessThanOrEqual(geometry.code.left + 1);
  expect(geometry.code.width).toBeGreaterThan(100);
  expect(geometry.sidebarOverflow).toBe('auto');
  if (width === 390) expect(geometry.preview.top).toBeGreaterThanOrEqual(geometry.code.bottom - 1);
  else expect(geometry.preview.left).toBeGreaterThanOrEqual(geometry.code.right - 1);
  await workspace.locator('.cm-content').focus();
  await page.keyboard.press('Control+End');
  await page.evaluate(() => diagramEditor.execute('mermaid:snippet', '\r\n%% First\r\n%% Second'));
  await page.keyboard.type(' end');
  expect(await page.evaluate(() => diagramEditor.get())).toContain('\n%% First\n%% Second end\n```');
});

test('Mermaid highlighting works without Code or a renderer and preserves literal offsets and history', async ({ page }) => {
  await page.goto('/Examples/minimal-editor.html');
  const root = await mermaidFixture(page, 'missing');
  expect(await page.evaluate(() => typeof MarkianCode)).toBe('undefined');
  const initial = await page.evaluate(() => diagramEditor.get());
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  const workspace = root.locator('.markian-mermaid');
  const source = workspace.locator('.cm-content');
  await expect(source.locator('.tok-keyword').first()).toHaveText('flowchart');
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
  await source.click();
  await page.keyboard.press('Control+a');
  const literal = 'flowchart LR\n\n  %% note with accents: é\n  A["<img src=x onerror=alert(1)> & text"] --> B';
  await page.evaluate(value => diagramEditor.execute('mermaid:snippet', value), literal);
  await expect(source.locator('.tok-string').filter({ hasText: '<img' })).toContainText('<img src=x onerror=alert(1)> & text');
  await expect(source.locator('img')).toHaveCount(0);
  expect((await source.locator('.cm-line').allTextContents()).join('\n')).toBe(literal);
  expect(await page.evaluate(() => diagramEditor.getActiveSession().get())).toBe(literal);
  await page.evaluate(() => { diagramEditor.search({ query: 'A[' }); diagramEditor.selectSearch(0); });
  expect(await page.evaluate(() => getSelection().toString())).toBe('A[');
  await page.evaluate(() => diagramEditor.setReadOnly(true));
  const before = await page.evaluate(() => diagramEditor.get());
  const light = await source.locator('.tok-keyword').first().evaluate(element => getComputedStyle(element).color);
  await page.evaluate(() => diagramEditor.setTheme('dark'));
  await expect(source.locator('.tok-keyword').first()).not.toHaveCSS('color', light);
  expect(await page.evaluate(() => diagramEditor.get())).toBe(before);
  await page.evaluate(() => { diagramEditor.setReadOnly(false); diagramEditor.execute('mermaid:undo'); });
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
  await expect(source.locator('.tok-keyword').first()).toHaveText('flowchart');
  await source.click();
  await page.keyboard.press('Control+a');
  await page.evaluate(() => diagramEditor.execute('mermaid:snippet', 'flowchart LR\n' + 'x'.repeat(20000)));
  await expect(workspace.locator('.markian-mermaid-highlight-status')).toContainText('Highlighting limit exceeded');
  await expect(source.locator('[class^="tok-"]')).toHaveCount(0);
  await page.evaluate(() => diagramEditor.execute('mermaid:undo'));
  await expect(workspace.locator('.markian-mermaid-highlight-status')).toBeEmpty();
  await expect(source.locator('.tok-keyword').first()).toHaveText('flowchart');
  await source.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n%% pending');
  await page.evaluate(() => diagramEditor.destroy());
});

test('Mermaid no-op Back, conflicts, deleted targets and permission transitions retain drafts', async ({ page }) => {
  const root = await mermaidFixture(page);
  const initial = await page.evaluate(() => diagramEditor.get());
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  await page.evaluate(() => { window.oldDiagramTarget = diagramEditor.getActiveSession().target; });
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  expect(await page.evaluate(() => diagramEditor.get())).toBe(initial);
  await root.locator('.markian-diagram').first().hover();
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  await page.evaluate(() => diagramEditor.getActiveSession().set('flowchart LR\n A --> Changed'));
  const draft = await page.evaluate(() => diagramEditor.get());
  expect(await page.evaluate(() => { try { diagramEditor.set('New document'); return false; } catch { return true; } })).toBe(true);
  await page.evaluate(() => diagramEditor.setReadOnly(true));
  expect(await page.evaluate(() => diagramEditor.execute('mermaid:undo'))).toBe(false);
  expect(await page.evaluate(() => { try { diagramEditor.back(); return false; } catch { return true; } })).toBe(true);
  await root.locator('.markian-mermaid .cm-content').click();
  await page.keyboard.type('must not change');
  expect(await page.evaluate(() => diagramEditor.get())).toBe(draft);
  await root.locator('.markian-mermaid .markian-diagram').hover();
  await root.locator('.markian-mermaid').getByRole('button', { name: 'Zoom in', exact: true }).click();
  await page.evaluate(() => { diagramEditor.setReadOnly(false); diagramEditor.back(); diagramEditor.set('Replacement', { pending: 'discard' }); });
  expect(await page.evaluate(() => { try { diagramEditor.openView('mermaid', oldDiagramTarget); return false; } catch { return true; } })).toBe(true);
});

test('Mermaid invalid syntax, directives and complexity limits preserve ordinary fences', async ({ page }) => {
  const root = await mermaidFixture(page);
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  for (const [source, message] of [['invalid diagram', 'Invalid diagram syntax'], ['%%{init: {}}%%\nflowchart LR', 'configuration directives'], ['x'.repeat(20001), 'complexity limit']]) {
    await page.evaluate(source => diagramEditor.getActiveSession().set(source), source);
    await expect(root.locator('.markian-mermaid .markian-diagram-status')).toContainText(message);
    expect(await page.evaluate(() => diagramEditor.get())).toContain(source);
  }
  await page.evaluate(() => diagramEditor.getActiveSession().set('invalid diagram'));
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  expect(await page.evaluate(() => diagramEditor.get())).toContain('```mermaid\ninvalid diagram');
});

test('Mermaid late results are ignored after rapid drafts and teardown', async ({ page }) => {
  const root = await mermaidFixture(page, 'delayed');
  await expect.poll(() => page.evaluate(() => diagramCalls.length)).toBe(2);
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  await expect.poll(() => page.evaluate(() => diagramCalls.length)).toBe(3);
  await page.evaluate(() => diagramEditor.getActiveSession().set('flowchart LR\n New --> Draft'));
  await expect.poll(() => page.evaluate(() => diagramCalls.length)).toBe(4);
  expect(await page.evaluate(() => diagramCalls[2].signal.aborted)).toBe(true);
  await page.evaluate(() => { diagramResolves[3](); diagramResolves[2](); });
  await expect(root.locator('.markian-mermaid .markian-diagram')).toHaveAttribute('data-state', 'ready');
  await page.evaluate(() => { diagramEditor.destroy(); diagramResolves.forEach(resolve => resolve()); });
  await expect(root).toHaveCount(0);
  expect(await page.evaluate(() => diagramCalls.every(call => call.signal.aborted))).toBe(true);
});

test('Mermaid missing host URL shows an error instead of a diagram and retains editable source', async ({ page }) => {
  const root = await mermaidFixture(page, 'missing');
  expect(await page.evaluate(async () => {
    try { await MarkianMermaid.loadMermaid(document, ' '); return ''; }
    catch (error) { return error.message; }
  })).toContain('Mermaid URL is not configured');
  await expect(root.locator('.markian-diagram[data-state="error"]')).toHaveCount(2);
  await expect(root.locator('.markian-diagram-status').first()).toContainText('Mermaid URL is not configured');
  await expect(root.locator('.markian-diagram-canvas svg, .markian-diagram-canvas code')).toHaveCount(0);
  await expect(root.locator('.markian-diagram-viewport').first()).toBeHidden();
  expect(await page.evaluate(() => diagramEditor.get())).toContain('flowchart LR');
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  await page.evaluate(() => diagramEditor.getActiveSession().set('flowchart LR\n Saved --> Source'));
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  expect(await page.evaluate(() => diagramEditor.get())).toContain('Saved --> Source');
});

test('Mermaid nested fences render without offering unsupported block-session editing', async ({ page }) => {
  const root = await mermaidFixture(page);
  await page.evaluate(() => diagramEditor.set('> ```mermaid\n> flowchart LR\n> A --> B\n> ```'));
  await expect(root.locator('.markian-diagram[data-state="ready"]')).toHaveCount(1);
  await expect(root.getByRole('button', { name: 'Edit diagram', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => diagramEditor.get())).toContain('> A --> B');
});

test('Mermaid insertion, indentation and pointer pan use the active session only', async ({ page }) => {
  const root = await mermaidFixture(page);
  await expect((await revealCommand(root, 'mermaid:insert')).locator('svg path')).toHaveAttribute('d', mdiSitemapOutline);
  await page.evaluate(async () => { diagramEditor.set(''); await diagramEditor.execute('mermaid:insert'); });
  await expect(root.locator('.markian-diagram[data-state="ready"]')).toHaveCount(1);
  expect(await page.evaluate(() => diagramEditor.get())).toContain('A[Start] --> B[Finish]');
  await root.locator('.markian-diagram').hover();
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).click();
  const input = root.locator('.markian-mermaid .cm-content');
  await input.click();
  await page.keyboard.press('Control+Home');
  const original = await page.evaluate(() => diagramEditor.get());
  await page.evaluate(() => diagramEditor.execute('mermaid:indent'));
  expect(await page.evaluate(() => diagramEditor.get())).not.toBe(original);
  await page.evaluate(() => diagramEditor.execute('mermaid:undo'));
  expect(await page.evaluate(() => diagramEditor.get())).toBe(original);
  const viewport = root.locator('.markian-mermaid .markian-diagram-viewport');
  const bounds = await viewport.boundingBox();
  await page.mouse.move(bounds.x + 30, bounds.y + 30);
  await page.mouse.down();
  await page.mouse.move(bounds.x + 90, bounds.y + 60);
  await page.mouse.up();
  await expect(root.locator('.markian-mermaid .markian-diagram-canvas')).toHaveAttribute('style', /translate\(60px, 30px\)/);
  expect(await page.evaluate(() => diagramEditor.get())).toBe(original);
});

for (const width of [1440, 390]) test(`Mermaid host-configured example renders, centers labels and floats controls at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const assets = [];
  page.on('request', request => { if (request.url().includes('/host-assets/pele.global.js')) assets.push(request.url()); });
  await page.goto('/Examples/mermaid-diagrams.html');
  await page.evaluate(() => diagramEditor.ready);
  const root = page.locator('[data-markian]');
  await expect(root.locator('.markian-diagram[data-state="ready"]')).toHaveCount(2);
  expect(assets).toHaveLength(1);
  await expect(root.locator('.markian-diagram').first()).toContainText('Draft');
  await expect(root.locator('.markian-diagram').first()).toContainText('Publish');
  const firstDiagram = root.locator('.markian-diagram').first();
  await expect(firstDiagram.locator('.markian-diagram-controls')).toHaveCSS('position', 'absolute');
  await expect(firstDiagram.locator('.markian-diagram-controls')).toHaveCSS('opacity', '0');
  await firstDiagram.locator('.markian-diagram-viewport').focus();
  await expect(firstDiagram.locator('.markian-diagram-controls')).toHaveCSS('opacity', '1');
  await firstDiagram.locator('.markian-diagram-viewport').blur();
  const centers = await firstDiagram.locator('svg .pele-node').evaluateAll(nodes => nodes.map(node => {
    const shape = node.querySelector('rect');
    const label = node.querySelector('text');
    const box = shape.getBoundingClientRect();
    const text = label.getBoundingClientRect();
    return Math.abs(box.x + box.width / 2 - text.x - text.width / 2);
  }));
  expect(centers.length).toBeGreaterThan(0);
  expect(centers.every(offset => offset < 2)).toBe(true);
  await firstDiagram.hover();
  await expect(firstDiagram.locator('.markian-diagram-controls')).toHaveCSS('opacity', '1');
  await root.getByRole('button', { name: 'Edit diagram', exact: true }).first().click();
  const split = root.locator('.markian-mermaid');
  await expect(split.locator('.markian-diagram')).toHaveAttribute('data-state', 'ready');
  const code = await split.locator('.markian-mermaid-source').boundingBox();
  const preview = await split.locator('.markian-diagram').boundingBox();
  expect(width === 390 ? preview.y >= code.y + code.height - 1 : preview.x >= code.x + code.width - 1).toBe(true);
  expect(await root.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  const canvas = split.locator('.markian-diagram-canvas');
  await split.locator('.markian-diagram').hover();
  await split.getByRole('button', { name: 'Zoom in', exact: true }).click();
  await expect(canvas).toHaveAttribute('style', /scale\(1.25\)/);
  const viewport = split.locator('.markian-diagram-viewport');
  await viewport.focus();
  await page.keyboard.press('ArrowRight');
  await expect(canvas).toHaveAttribute('style', /translate\(30px/);
  await page.keyboard.press('Home');
  await expect(canvas).toHaveAttribute('style', /scale\(1\)/);
  await page.selectOption('#theme', 'dark');
  await expect(split.locator('.markian-diagram')).toHaveAttribute('data-state', 'ready');
  await page.screenshot({ path: `.test-results/mermaid-${width}-dark.png` });
});

test('Mermaid source loading retries failures and deduplicates instances by URL', async ({ page }) => {
  let failures = 0;
  await page.route('**/host-assets/pele.global.js', async route => {
    if (++failures !== 1) { await route.continue(); return; }
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await route.abort();
  });
  await page.goto('/Examples/mermaid-diagrams.html');
  await page.evaluate(() => diagramEditor.ready);
  const root = page.locator('[data-markian]');
  await expect(root.locator('.markian-diagram[data-state="error"]')).toHaveCount(2);
  await root.getByRole('button', { name: 'Retry diagram', exact: true }).first().click();
  await expect(root.locator('.markian-diagram[data-state="ready"]')).toHaveCount(1);
  await page.evaluate(async () => {
    const host = document.createElement('div');
    document.body.append(host);
    window.otherDiagram = Markian.create(host, { markdown: '```mermaid\nflowchart LR\n Other-->Instance\n```', extensions: { mermaid: { enabled: true, config: { source: '/host-assets/pele.global.js' } } } });
    await otherDiagram.ready;
  });
  await expect(page.locator('[data-markian] .markian-diagram[data-state="ready"]')).toHaveCount(2);
  expect(failures).toBe(2);
  expect(await page.evaluate(async () => {
    return await MarkianMermaid.loadMermaid(document, '/host-assets/pele.global.js') === await MarkianMermaid.loadMermaid(document, new URL('/host-assets/pele.global.js', document.baseURI).href);
  })).toBe(true);
  await page.evaluate(() => diagramEditor.destroy());
  await expect(page.locator('[data-markian] .markian-diagram[data-state="ready"]')).toHaveCount(1);
});

test('Mermaid source API failures retain Markdown and allow a corrected runtime retry', async ({ page }) => {
  let valid = false;
  await page.route('**/host-mermaid-api.js', route => route.fulfill({ contentType: 'text/javascript', body: valid
    ? 'window.pele = {render(){return {svg:\'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><text x="5" y="25">Ready</text></svg>\'};}};'
    : 'window.mermaid = {initialize(){},render(){throw new Error("Mermaid.js must not be used");}};' }));
  await page.addStyleTag({ url: '/dist/extensions/mermaid.css' });
  await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
  await page.evaluate(async () => {
    Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
    const host = document.createElement('div');
    host.style.height = '560px';
    document.querySelector('main').prepend(host);
    window.diagramEditor = Markian.create(host, { markdown: '```mermaid\nflowchart LR\n A-->B\n```', extensions: { mermaid: { enabled: true, config: { source: '/host-mermaid-api.js' } } } });
    await diagramEditor.ready;
  });
  const diagram = page.locator('.markian-diagram');
  await expect(diagram).toHaveAttribute('data-state', 'error');
  await expect(diagram.locator('.markian-diagram-status')).toContainText('Pele render()');
  await expect(page.locator('.markian-mermaid-runtime')).toHaveCount(0);
  expect(await page.evaluate(() => diagramEditor.get())).toContain('flowchart LR');
  valid = true;
  await diagram.hover();
  await diagram.getByRole('button', { name: 'Retry diagram', exact: true }).click();
  await expect(diagram).toHaveAttribute('data-state', 'ready');
  await expect(diagram.locator('.markian-diagram-canvas svg')).toContainText('Ready');
});

test('Pele diagram contrast and folded notes stay themed in editor and viewer', async ({ page }) => {
  await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
  await page.addScriptTag({ url: '/dist/markian-viewer.min.js' });
  await page.addScriptTag({ url: '/dist/extensions/viewer-mermaid.min.js' });
  await page.addStyleTag({ url: '/dist/extensions/mermaid.css' });
  await page.addStyleTag({ url: '/dist/markian-viewer.css' });
  await page.addStyleTag({ url: '/dist/extensions/viewer-mermaid.css' });
  await page.evaluate(async () => {
    Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
    const source = '/host-assets/pele.global.js';
    const markdown = '```mermaid\nsequenceDiagram\n participant Agent\n participant Service\n Agent->>Service: Run\n Note over Agent,Service: Tool loop\n```\n\n```mermaid\nflowchart LR\n A[Default] --> C[Custom]\n N@{shape: note, label: "Flow note"}\n style C fill:#ffddcc,stroke:#995500\n```\n\n```mermaid\nstateDiagram-v2\n state "Draft" as Draft\n note right of Draft: State note\n```';
    for (const theme of ['light', 'dark']) {
      for (const kind of ['editor', 'viewer']) {
        const host = document.createElement('div');
        host.style.height = '600px';
        document.body.append(host);
        const instance = kind === 'editor'
          ? Markian.create(host, { markdown, theme, extensions: { mermaid: { enabled: true, config: { source } } } })
          : MarkianViewer.create(host, { markdown, theme, mermaid: true, renderers: { mermaid: MarkianViewerMermaid.createRenderer(document, { source }) } });
        await instance.ready;
        instance.element.id = `contrast-${kind}-${theme}`;
      }
    }
  });
  for (const theme of ['light', 'dark']) for (const kind of ['editor', 'viewer']) {
    const root = page.locator(`#contrast-${kind}-${theme}`);
    await expect(root.locator('svg.pele')).toHaveCount(3);
    const shape = root.locator('.pele-shape-rect[data-id="A"] > rect');
    await expect(shape).toHaveCSS('fill', theme === 'light' ? 'rgb(241, 243, 244)' : kind === 'editor' ? 'rgb(43, 51, 48)' : 'rgb(43, 53, 48)');
    await expect(shape).toHaveCSS('stroke', theme === 'light' ? 'rgb(89, 100, 95)' : kind === 'editor' ? 'rgb(167, 181, 174)' : 'rgb(167, 181, 173)');
    await expect(root.locator('.pele-shape-rect[data-id="C"] > rect')).toHaveCSS('fill', 'rgb(255, 221, 204)');
    for (const selector of ['.pele-sequence .pele-note', '.pele-shape-note', '.pele-state .pele-note']) {
      const note = root.locator(selector);
      await expect(note.locator(':scope > rect')).toHaveCount(0);
      await expect(note.locator(':scope > path')).toHaveCount(2);
      await expect(note.locator(':scope > path').first()).toHaveCSS('fill', theme === 'light' ? 'rgb(255, 244, 204)' : 'rgb(73, 65, 35)');
      await expect(note.locator(':scope > path').last()).toHaveCSS('fill', theme === 'light' ? 'rgb(230, 207, 122)' : 'rgb(115, 99, 51)');
      await expect(note.locator('text')).toHaveText(selector.includes('sequence') ? 'Tool loop' : selector.includes('state') ? 'State note' : 'Flow note');
    }
  }
});

test('Mermaid editor and viewer reject obsolete asset configuration without fallback', async ({ page }) => {
  await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
  await page.addScriptTag({ url: '/dist/extensions/viewer-mermaid.min.js' });
  const errors = await page.evaluate(async () => {
    Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
    const errors = [];
    for (const config of [{ asset: { url: '/old.js' } }, { asset: { url: '/old.js' }, source: '/new.js' }]) {
      const host = document.createElement('div');
      document.body.append(host);
      try { await Markian.create(host, { markdown: '', extensions: { mermaid: { enabled: true, config } } }).ready; }
      catch (error) { errors.push(error.message); }
      finally { host.remove(); }
      try { MarkianViewerMermaid.createRenderer(document, config); }
      catch (error) { errors.push(error.message); }
    }
    return errors;
  });
  expect(errors).toHaveLength(4);
  for (const message of errors) expect(message).toContain('Use source: URL string');
});

for (const finalNewline of [false, true]) test(`CRLF visual serialization is stable ${finalNewline ? 'with' : 'without'} a final newline`, async ({ page }) => {
  const markdown = '# Notes\n\nFirst line\nsecond **line**.\n\n<!-- keep -->\n\n- [x] Reviewed\n\n| Item | Status |\n| --- | --- |\n| Guide | Ready |\n\n```text\none  \n  two\n```\n\nTail paragraph' + (finalNewline ? '\n' : '');
  const source = markdown.replace(/\n/g, '\r\n');
  await page.evaluate(async value => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: value });
    await editor.ready;
  }, source);
  const root = page.locator('[data-markian]').first();
  await expect(root).toHaveAttribute('data-view', 'visual');
  await expect(root.locator('[role="alert"]')).toBeHidden();
  await root.locator('.ProseMirror > p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  const serialized = await page.evaluate(() => editor.get());
  expect(serialized).not.toContain('\r');
  expect(serialized.endsWith('\n')).toBe(finalNewline);
  expect(equivalentMarkdown(serialized, markdown.replace('Tail paragraph', 'Tail paragraph!'))).toBe(true);
  for (let iteration = 0; iteration < 3; iteration++) {
    await page.evaluate(() => { editor.setMode('raw'); editor.setMode('visual'); editor.set(editor.get()); });
    expect(await page.evaluate(() => editor.get())).toBe(serialized);
    await expect(root).toHaveAttribute('data-view', 'visual');
    await expect(root.locator('[role="alert"]')).toBeHidden();
  }
});

for (const ending of ['', '\n']) test(`visual editing and undo preserve ${ending ? 'a final newline' : 'no final newline'}`, async ({ page }) => {
  const original = '# Heading\n\nParagraph' + ending;
  await page.evaluate(value => editor.set(value), original);
  const paragraph = page.locator('[data-markian] .ProseMirror p').first();
  await paragraph.click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  expect(await page.evaluate(() => editor.get())).toBe('# Heading\n\nParagraph!' + ending);
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe(original);
  await page.evaluate(() => editor.execute('redo'));
  expect(await page.evaluate(() => editor.get())).toBe('# Heading\n\nParagraph!' + ending);
  const replacementEnding = ending ? '' : '\n';
  const replacement = '# Replacement\n\nNew paragraph' + replacementEnding;
  await page.evaluate(value => editor.set(value), replacement);
  await paragraph.click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  expect(await page.evaluate(() => editor.get())).toBe('# Replacement\n\nNew paragraph!' + replacementEnding);
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe(replacement);
  await page.evaluate(() => editor.setMode('raw'));
  await page.locator('[data-markian] .cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press(replacementEnding ? 'Backspace' : 'Enter');
  expect(await page.evaluate(() => editor.get())).toBe('# Replacement\n\nNew paragraph' + ending);
  await page.evaluate(() => editor.setMode('visual'));
  await paragraph.click();
  await page.keyboard.press('End');
  await page.keyboard.type('!');
  expect(await page.evaluate(() => editor.get())).toBe('# Replacement\n\nNew paragraph!' + ending);
});

for (const ending of ['', '\n']) test(`visual editing and undo preserve ${ending ? 'a newline-only document' : 'an empty document'}`, async ({ page }) => {
  await page.evaluate(value => editor.set(value), ending);
  await page.locator('[data-markian] .ProseMirror').first().click();
  await page.keyboard.type('New document');
  expect(await page.evaluate(() => editor.get())).toBe('New document' + ending);
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe(ending);
});

test('visual escape cleanup defaults on, supports opt-out and preserves raw source', async ({ page }) => {
  const source = String.raw`\[#\~input:UID#] a \~ b \! end`;
  await page.evaluate(async source => {
    window.escapeEditors = [];
    for (const cleanupEscapes of [undefined, false]) {
      const host = document.createElement('div');
      host.style.height = '250px';
      document.querySelector('main').prepend(host);
      const instance = Markian.create(host, { markdown: source, cleanupEscapes });
      instance.element.id = `escape-editor-${escapeEditors.length}`;
      escapeEditors.push(instance);
    }
    await Promise.all(escapeEditors.map(instance => instance.ready));
  }, source);
  for (const index of [0, 1]) {
    const prose = page.locator(`#escape-editor-${index} .ProseMirror`);
    await prose.locator('p').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' edited');
  }
  const values = await page.evaluate(() => escapeEditors.map(instance => instance.get()));
  expect(values[0]).toBe('[#~input:UID#] a ~ b ! end edited');
  expect(values[1]).toContain(String.raw`\[#\~input:UID#]`);
  expect(values[1]).toContain(String.raw`\~`);
  expect(equivalentMarkdown(values[0], values[1])).toBe(true);
  await page.evaluate(source => {
    escapeEditors[0].setMode('raw');
    escapeEditors[0].set(source);
  }, source);
  expect(await page.evaluate(() => escapeEditors[0].get())).toBe(source);
  expect(await page.evaluate(() => {
    const host = document.createElement('div');
    try {
      Markian.create(host, { markdown: '', cleanupEscapes: 'yes' });
      return false;
    } catch (error) { return error instanceof TypeError && error.message.includes('cleanupEscapes'); }
  })).toBe(true);
  await page.evaluate(() => escapeEditors.forEach(instance => instance.destroy()));
  expect(browserErrors.get(page)).toEqual([]);
});

test('visual list normalization uses hyphens without changing ordered lists or code', async ({ page }) => {
  await page.evaluate(() => editor.set('* First\n  * Nested\n* [ ] Task\n\n3. Ordered\n4. Next\n\n```text\n* literal\n```\n'));
  const root = page.locator('[data-markian]').first();
  await expect(root.locator('.ProseMirror')).toBeVisible();
  await root.locator('.ProseMirror p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' edited');
  const markdown = await page.evaluate(() => editor.get());
  expect(markdown).toMatch(/^- First edited$/m);
  expect(markdown).toMatch(/^ +- Nested$/m);
  expect(markdown).toMatch(/^- \[ \] Task$/m);
  expect(markdown).toMatch(/^3\. Ordered$/m);
  expect(markdown).toContain('```text\n* literal\n```');
  expect(equivalentMarkdown(markdown, '* First edited\n  * Nested\n* [ ] Task\n\n3. Ordered\n4. Next\n\n```text\n* literal\n```\n')).toBe(true);
});

for (const command of ['bullet', 'ordered', 'task']) test(`toolbar ${command} list continues on Enter and exits an empty item`, async ({ page }) => {
  await page.evaluate(() => editor.set('First item'));
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror p').click();
  await (await revealCommand(root, command)).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second item');
  await expect(root.locator('.ProseMirror li')).toHaveCount(2);
  await expect(root.locator('.ProseMirror li').last()).toContainText('Second item');
  if (command === 'task') await expect(root.locator('.ProseMirror li input[type="checkbox"]')).toHaveCount(2);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Outside');
  await expect(root.locator('.ProseMirror li')).toHaveCount(2);
  await expect(root.locator('.ProseMirror > p').last()).toHaveText('Outside');
});

for (const width of [1440, 390]) test(`popup labels, anchoring and outside dismissal work at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const root = page.locator('[data-markian]').first();
  if (await root.locator('.markian-overflow').count()) {
    await root.locator('.markian-overflow > summary').click();
    const overflow = root.locator('.markian-overflow > .markian-menu-items');
    for (const button of await overflow.locator(':scope > button').all()) {
      expect(await button.innerText()).toBe(await button.getAttribute('aria-label'));
    }
    const buttons = await overflow.locator(':scope > button').all();
    if (buttons.length > 1) {
      const bounds = await Promise.all(buttons.slice(0, 2).map(button => button.boundingBox()));
      expect(bounds[1].y).toBeGreaterThanOrEqual(bounds[0].y + bounds[0].height);
    }
    await page.getByRole('button', { name: 'Get Markdown', exact: true }).click();
    await expect(root.locator('.markian-overflow')).not.toHaveAttribute('open');
  }
  if (width === 1440) {
    const heading = root.locator('.markian-toolbar > .markian-menu').filter({ has: page.locator('summary[aria-label="Text style"]') });
    await heading.locator('summary').click();
    const anchor = await heading.locator('summary').boundingBox();
    const menu = await heading.locator('.markian-menu-items').boundingBox();
    expect(Math.abs(menu.x - anchor.x)).toBeLessThan(2);
    expect(Math.abs(menu.y - anchor.y - anchor.height)).toBeLessThan(2);
    await root.locator('.ProseMirror p').first().click();
    await expect(heading).not.toHaveAttribute('open');
  }
  await page.evaluate(() => editor.execute('link'));
  const dialog = root.getByRole('dialog', { name: 'Link', exact: true });
  const destination = await dialog.getByLabel('Link destination').boundingBox();
  const text = await dialog.getByLabel('Link text').boundingBox();
  expect(text.y).toBeGreaterThan(destination.y + destination.height);
  expect(Math.abs(text.x - destination.x)).toBeLessThan(2);
  await dialog.getByLabel('Link text').click();
  await expect(dialog).toBeVisible();
  await page.getByRole('button', { name: 'Get Markdown', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Get Markdown', exact: true })).toBeFocused();
  await page.evaluate(() => editor.execute('image'));
  const image = root.getByRole('dialog', { name: 'Image', exact: true });
  await expect(image.getByLabel('Upload new image')).toBeVisible();
  const fields = image.locator('input');
  expect(await fields.evaluateAll(inputs => inputs.map(input => input.getAttribute('aria-label')))).toEqual([
    'Image URL', 'Upload new image', 'Tooltip (alternative text)',
  ]);
  const layout = await fields.evaluateAll(inputs => inputs.map(input => ({
    height: input.getBoundingClientRect().height,
    top: input.parentElement.getBoundingClientRect().top,
    bottom: input.parentElement.getBoundingClientRect().bottom,
  })));
  expect(layout.map(field => field.height)).toEqual([34, 34, 34]);
  expect(layout[1].top - layout[0].bottom).toBeCloseTo(layout[2].top - layout[1].bottom, 1);
  await page.getByRole('heading', { name: 'Disabled instance', exact: true }).click();
  await expect(root.getByRole('dialog', { name: 'Image', exact: true })).toHaveCount(0);
  await page.evaluate(() => editor.execute('search'));
  await root.locator('.markian-search').getByLabel('Find', { exact: true }).fill('notes');
  await root.locator('.ProseMirror p').first().click();
  await page.mouse.move(0, 0);
  await expect(root.locator('.markian-search')).toBeVisible();
  await expect(root.locator('.markian-popup[data-anchor-command="search"]')).toHaveCSS('opacity', '0.7');
  await expect(root.locator('.ProseMirror')).toBeFocused();
  await page.getByRole('button', { name: 'Get Markdown', exact: true }).click();
  await expect(root.locator('.markian-search')).toHaveCount(0);
});

test('menu Home and End keep keyboard focus inside the active disclosure', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const root = page.locator('[data-markian]').first();
  const overflow = root.locator('.markian-overflow');
  const summary = overflow.locator(':scope > summary');
  await summary.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await expect(overflow.getByRole('button', { name: 'Help', exact: true })).toBeFocused();
  await root.evaluate(element => { element.style.height = '480px'; });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(overflow.getByRole('button', { name: 'Help', exact: true })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(summary).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(overflow).not.toHaveAttribute('open');
  await expect(summary).toBeFocused();
  await summary.press('Enter');
  const table = overflow.locator('details').filter({ has: page.locator('summary[aria-label="Table"]') });
  await table.locator('summary').focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('End');
  await expect(table.locator('button:not(:disabled)').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(table).not.toHaveAttribute('open');
  await expect(table.locator('summary')).toBeFocused();
  await expect(overflow).toHaveAttribute('open');
});

test('overflow commands close their disclosures before destination dialogs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const root = page.locator('[data-markian]').first();
  for (const command of ['link', 'image']) {
    await root.locator('.markian-overflow > summary').click();
    await root.locator(`[data-command="${command}"]`).click();
    await expect(root.getByRole('dialog')).toBeVisible();
    await expect(root.locator('details[open]')).toHaveCount(0);
    await root.getByRole('button', { name: 'Close', exact: true }).click();
  }
  await root.locator('.markian-overflow > summary').click();
  const headings = root.locator('summary[aria-label="Text style"]').locator('..');
  await headings.locator('summary').click();
  await headings.getByRole('button', { name: 'Heading 3', exact: true }).click();
  await expect(root.locator('details[open]')).toHaveCount(0);
  await expect(root.locator('.ProseMirror h3')).toBeVisible();
});

test('default toolbar groups formatting, lists and view toggles and keeps fixed controls outside More', async ({ page }) => {
  const root = page.locator('[data-markian]').first();
  const endCommands = () => root.locator('.markian-toolbar > [data-command]').evaluateAll(buttons => buttons.slice(-3).map(button => button.dataset.command));
  expect(await endCommands()).toEqual(['search', 'fullscreen', 'outline']);
  await expect(root.locator('.markian-toolbar > [data-command="bold"]')).toHaveCount(0);
  await expect(root.locator('[data-toolbar-item="formatting"] + [data-command="clear"]')).toHaveCount(1);
  for (const name of ['Formatting', 'Lists']) await expect(root.locator(`summary[aria-label="${name}"]`)).toHaveCount(1);
  await expect(root.locator('summary[aria-label="View mode"]')).toHaveCount(0);
  await (await revealCommand(root, 'source')).click();
  await expect(root).toHaveAttribute('data-view', 'raw');
  await expect(root.locator('[data-command="source"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(root.locator('[data-command="preview"]')).toHaveAttribute('aria-pressed', 'false');
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(root).toHaveAttribute('data-view', 'visual');
  await page.setViewportSize({ width: 390, height: 900 });
  await expect(root.locator('.markian-overflow')).toBeVisible();
  for (const id of ['fullscreen', 'search', 'outline']) {
    await expect(root.locator(`.markian-toolbar > [data-command="${id}"]`)).toBeVisible();
    await expect(root.locator(`.markian-overflow [data-command="${id}"]`)).toHaveCount(0);
  }
  expect(await endCommands()).toEqual(['search', 'fullscreen', 'outline']);
  await expect(root.locator('[data-toolbar-item="formatting"] + [data-command="clear"]')).toHaveCount(1);
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) test(`heading menu follows the caret and heading changes (${theme}, ${width})`, async ({ page }, testInfo) => {
  const markdown = [1, 2, 3, 4, 5, 6].map(level => `${'#'.repeat(level)} Level ${level}`).join('\n\n') + '\n\nPlain paragraph';
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(({ markdown, theme }) => {
    editor.set(markdown);
    editor.setTheme(theme);
  }, { markdown, theme });
  const root = page.locator('[data-markian]').first();
  const summary = root.locator('[data-toolbar-item="headings"] > summary');
  const icon = summary.locator('svg:not(.markian-menu-chevron) path');
  const paths = [mdiFormatHeader1, mdiFormatHeader2, mdiFormatHeader3, mdiFormatHeader4, mdiFormatHeader5, mdiFormatHeader6];
  const secondary = await page.evaluate(() => secondary.get());
  for (let level = 1; level <= 6; level++) {
    await root.locator(`.ProseMirror h${level}`).click();
    await expect(summary).toHaveAttribute('aria-pressed', 'true');
    await expect(icon).toHaveAttribute('d', paths[level - 1]);
  }
  await root.locator('.ProseMirror p').click();
  await expect(summary).toHaveAttribute('aria-pressed', 'false');
  await expect(icon).toHaveAttribute('d', mdiFormatText);
  await (await revealCommand(root, 'heading:4')).click();
  await expect(root.locator('details[open]')).toHaveCount(0);
  await expect(root.locator('.ProseMirror')).toBeFocused();
  await expect(summary).toHaveAttribute('aria-pressed', 'true');
  await expect(icon).toHaveAttribute('d', mdiFormatHeader4);
  if (width === 390) await root.locator('.markian-overflow > summary').click();
  expect(await summary.evaluate(element => {
    const style = getComputedStyle(element);
    const rootStyle = getComputedStyle(element.closest('[data-markian]'));
    const probe = document.createElement('span');
    probe.style.color = rootStyle.getPropertyValue('--markian-accent');
    element.append(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const bounds = element.getBoundingClientRect();
    return style.color === accent && bounds.left >= 0 && bounds.right <= innerWidth && bounds.bottom <= innerHeight;
  })).toBe(true);
  await root.screenshot({ path: testInfo.outputPath(`heading-menu-${theme}-${width}.png`) });
  if (width === 390) await root.locator('.markian-overflow > summary').click();
  await page.evaluate(() => editor.execute('undo'));
  await expect(summary).toHaveAttribute('aria-pressed', 'false');
  await expect(icon).toHaveAttribute('d', mdiFormatText);
  expect(await page.evaluate(() => editor.get())).toBe(markdown);
  expect(await page.evaluate(() => window.secondary.get())).toBe(secondary);
  expect(browserErrors.get(page)).toEqual([]);
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) test(`text style restores paragraphs and code buttons follow the caret (${theme}, ${width})`, async ({ page }, testInfo) => {
  const markdown = '## **Bold** and `inline` [link](https://example.com)\n\n```text\nblock body\n```\n\nPlain text';
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(({ markdown, theme }) => { editor.set(markdown); editor.setTheme(theme); }, { markdown, theme });
  const root = page.locator('[data-markian]').first();
  const prose = root.locator('.ProseMirror');
  const summary = root.locator('[data-toolbar-item="headings"] > summary');
  const inline = root.locator('.markian-toolbar [data-command="code"]');
  const block = root.locator('.markian-toolbar [data-command="codeblock"]');
  await prose.locator('h2 code').click();
  await expect(inline).toHaveAttribute('aria-pressed', 'true');
  await expect(block).toHaveAttribute('aria-pressed', 'false');
  await expect(summary.locator('svg:not(.markian-menu-chevron) path')).toHaveAttribute('d', mdiFormatHeader2);
  const normal = await revealCommand(root, 'paragraph');
  await expect(normal).toHaveText('Normal text');
  await expect(root.locator('[data-toolbar-item="headings"] > .markian-menu-items > :first-child')).toHaveAttribute('data-command', 'paragraph');
  await normal.click();
  await expect(prose.locator('h2')).toHaveCount(0);
  await expect(prose.locator('p strong')).toHaveText('Bold');
  await expect(prose.locator('p code')).toHaveText('inline');
  await expect(prose.locator('p a')).toHaveAttribute('href', 'https://example.com');
  await expect(summary).toHaveAttribute('aria-pressed', 'false');
  await expect(summary.locator('svg:not(.markian-menu-chevron) path')).toHaveAttribute('d', mdiFormatText);
  await expect(prose).toBeFocused();
  await page.evaluate(() => editor.execute('undo'));
  await expect(prose.locator('h2')).toBeVisible();
  await prose.locator('pre code').click();
  await expect(block).toHaveAttribute('aria-pressed', 'true');
  await expect(inline).toHaveAttribute('aria-pressed', 'false');
  await expect(summary).toHaveAttribute('aria-pressed', 'false');
  await expect(summary.locator('svg:not(.markian-menu-chevron) path')).toHaveAttribute('d', mdiFormatText);
  await revealCommand(root, 'codeblock');
  await root.screenshot({ path: testInfo.outputPath(`code-button-state-${theme}-${width}.png`) });
  await prose.locator('p').last().click();
  await expect(inline).toHaveAttribute('aria-pressed', 'false');
  await expect(block).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => editor.get())).toBe(markdown);
  expect(browserErrors.get(page)).toEqual([]);
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) test(`view toggles stay exclusive across source and preview (${theme}, ${width})`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(theme => editor.setTheme(theme), theme);
  const root = page.locator('[data-markian]').first();
  const source = root.locator('[data-command="source"]');
  const preview = root.locator('[data-command="preview"]');
  const original = await page.evaluate(() => editor.get());
  const secondary = await page.evaluate(() => ({ value: window.secondary.get(), view: window.secondary.activeView }));
  const checkToggles = async view => {
    await expect(source).toHaveAttribute('aria-pressed', String(view === 'raw'));
    await expect(preview).toHaveAttribute('aria-pressed', String(view === 'preview'));
    expect(await source.evaluate(element => {
      const previous = element.previousElementSibling;
      const following = [];
      for (let next = element.nextElementSibling; next && next.getAttribute('role') !== 'separator'; next = next.nextElementSibling) {
        if (next.hasAttribute('data-command')) following.push(next.getAttribute('data-command'));
      }
      return { startsGroup: !previous || previous.getAttribute('role') === 'separator', following };
    })).toEqual({ startsGroup: true, following: ['preview', 'copy', 'help'] });
    await revealCommand(root, 'source');
    await expect(source).toBeVisible();
    await source.focus();
    await expect(source).toBeFocused();
    await expect(root).toHaveJSProperty('scrollWidth', await root.evaluate(element => element.clientWidth));
  };
  await checkToggles('visual');
  for (const [command, view] of [['source', 'raw'], ['source', 'visual'], ['preview', 'preview'], ['source', 'raw'], ['preview', 'preview'], ['preview', 'visual'], ['preview', 'preview']]) {
    await (await revealCommand(root, command)).click();
    await expect(root).toHaveAttribute('data-view', view);
    await checkToggles(view);
    if (view === 'raw' || view === 'preview') await root.screenshot({ path: testInfo.outputPath(`view-toggle-${view}.png`) });
  }
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(root).toHaveAttribute('data-view', 'visual');
  await (await revealCommand(root, 'source')).click();
  await (await revealCommand(root, 'preview')).click();
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(root).toHaveAttribute('data-view', 'raw');
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(root).toHaveAttribute('data-view', 'visual');
  expect(await page.evaluate(() => editor.get())).toBe(original);
  expect(await page.evaluate(() => ({ value: window.secondary.get(), view: window.secondary.activeView }))).toEqual(secondary);
});

test('configured toolbar groups derive separators and align arbitrary controls outside overflow', async ({ page }, testInfo) => {
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: 'Grouped toolbar',
      toolbar: [
        { id: 'right', type: 'group', align: 'opposite', items: ['copy', 'help'] },
        { id: 'history', type: 'group', align: 'default', items: ['undo', 'redo'] },
        { id: 'empty', type: 'group', items: [] },
        { id: 'format', type: 'group', items: ['bold', 'italic', 'strike', 'code', 'indent', 'outdent', 'rule', 'image', 'link', 'clear'] },
        { id: 'menu', type: 'menu', align: 'opposite', label: 'Tools', icon: 'more', items: [
          { id: 'first', type: 'group', items: ['search'] },
          { id: 'second', type: 'group', items: ['fullscreen'] },
        ] },
      ],
    });
    await editor.ready;
  });
  const root = page.locator('[data-markian]').first();
  const toolbar = root.locator('.markian-toolbar');
  await expect(toolbar.locator(':scope > [role="separator"]:not([hidden])')).toHaveCount(3);
  await expect(toolbar.locator(':scope > :first-child')).toHaveAttribute('data-command', 'undo');
  for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(theme => editor.setTheme(theme), theme);
    if (width === 390) await expect(toolbar.locator('.markian-overflow')).toBeVisible();
    const copy = toolbar.locator(':scope > [data-command="copy"]');
    const help = toolbar.locator(':scope > [data-command="help"]');
    const tools = toolbar.locator(':scope > [data-toolbar-item="menu"]');
    await expect(copy).toBeVisible();
    await expect(help).toBeVisible();
    await expect(tools).toBeVisible();
    await expect(toolbar.locator('.markian-overflow [data-command="copy"], .markian-overflow [data-command="help"]')).toHaveCount(0);
    const bounds = await toolbar.boundingBox();
    const last = await tools.boundingBox();
    expect(bounds.x + bounds.width - last.x - last.width).toBeLessThan(16);
    expect((await help.boundingBox()).x).toBeGreaterThan((await copy.boundingBox()).x);
    await tools.locator('summary').click();
    await expect(tools.locator('[role="separator"]')).toHaveCount(1);
    await tools.locator('[data-command="search"]').focus();
    await page.keyboard.press('End');
    await expect(tools.locator('[data-command="fullscreen"]')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(tools.locator('summary')).toBeFocused();
    await root.screenshot({ path: testInfo.outputPath(`toolbar-groups-${width}.png`) });
  }
});

test('default-aligned groups let utility commands overflow without an opposite group', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: 'Default alignment',
      toolbar: [
        { id: 'format', type: 'group', items: ['bold', 'italic', 'strike', 'code', 'indent', 'outdent', 'rule', 'image', 'link'] },
        { id: 'utilities', type: 'group', items: ['search', 'fullscreen'] },
      ],
    });
    await editor.ready;
  });
  const toolbar = page.locator('[data-markian]').first().locator('.markian-toolbar');
  await expect(toolbar.locator(':scope > [data-command="search"], :scope > [data-command="fullscreen"]')).toHaveCount(0);
  await expect(toolbar.locator(':scope > .markian-overflow')).toBeVisible();
  await toolbar.locator('.markian-overflow > summary').click();
  for (const command of ['search', 'fullscreen']) await expect(toolbar.locator(`.markian-overflow [data-command="${command}"]`)).toBeVisible();
  await expect(toolbar.locator('.markian-overflow .markian-menu-items > :last-child')).toHaveAttribute('data-command', 'fullscreen');
});

test('toolbar insertion targets named groups with local ordering and removable ownership', async ({ page }) => {
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: 'Live toolbar placement',
      toolbar: [
        { id: 'first', type: 'group', items: ['bold', 'italic'] },
        { id: 'last', type: 'group', items: ['strike'] },
        { id: 'right', type: 'group', align: 'opposite', items: ['fullscreen'] },
      ],
    });
    await editor.ready;
    window.toolbarCleanup = [
      editor.getToolbar().insert({ id: 'custom:copy', command: 'copy', label: 'Group copy' }, 'first', 'italic'),
      editor.getToolbar().insert({ id: 'custom:help', command: 'help', label: 'Group help' }, 'first'),
      editor.getToolbar().insert({ id: 'custom:search', command: 'search', label: 'Default search' }),
      editor.getToolbar().insert({ id: 'custom:clear', command: 'clear', label: 'Default before' }, undefined, 'strike'),
    ];
  });
  const root = page.locator('[data-markian]').first();
  const labels = () => root.locator('.markian-toolbar > button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  expect(await labels()).toEqual(['Bold', 'Group copy', 'Italic', 'Group help', 'Default before', 'Strikethrough', 'Default search', 'Maximize']);
  await root.getByRole('button', { name: 'Group help', exact: true }).click();
  await expect(root).toHaveAttribute('data-view', 'help');
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(() => { window.toolbarCleanup.reverse().forEach(dispose => dispose()); });
  expect(await labels()).toEqual(['Bold', 'Italic', 'Strikethrough', 'Maximize']);
});

test('secondary toolbars share main control order and keep Back separate', async ({ page }) => {
  const root = page.locator('[data-markian]').first();
  const toolbar = root.locator('.markian-toolbar');
  for (const view of ['source', 'help', 'preview', 'code:expand']) {
    if (view === 'code:expand') {
      await root.locator('.ProseMirror pre code').first().click();
      await expect.poll(() => page.evaluate(() => editor.getCodeTarget() !== null)).toBe(true);
    }
    await page.evaluate(view => editor.execute(view), view);
    await expect(toolbar.locator(':scope > :first-child')).toHaveAttribute('aria-label', 'Back');
    await expect(toolbar.locator(':scope > :nth-child(2)')).toHaveAttribute('role', 'separator');
    for (const command of ['source', 'preview']) await expect(root.locator(`[data-command="${command}"]`)).toHaveCount(['source', 'preview'].includes(view) ? 1 : 0);
    const commands = await toolbar.locator(':scope > [data-command]').evaluateAll(buttons => buttons.map(button => button.dataset.command));
    const ending = view === 'source' ? ['search', 'fullscreen', 'outline'] : ['search', 'fullscreen'];
    expect(commands.slice(-ending.length)).toEqual(ending);
    if (view === 'code:expand') expect(commands.slice(0, 2)).toEqual(['code:undo', 'code:redo']);
    const search = await toolbar.locator('[data-command="search"]').boundingBox();
    const maximize = await toolbar.locator('[data-command="fullscreen"]').boundingBox();
    const outline = view === 'source' ? await toolbar.locator('[data-command="outline"]').boundingBox() : null;
    const bounds = await toolbar.boundingBox();
    expect(maximize.x).toBeGreaterThan(search.x);
    if (view === 'source') expect(outline.x).toBeGreaterThan(maximize.x);
    else await expect(toolbar.locator('[data-command="outline"]')).toHaveCount(0);
    const rightmost = outline ?? maximize;
    expect(bounds.x + bounds.width - rightmost.x - rightmost.width).toBeLessThan(16);
    await root.getByRole('button', { name: 'Back', exact: true }).click();
  }
});

test('selected list items change type together and task controls have readable spacing', async ({ page }, testInfo) => {
  await page.evaluate(() => editor.set('- Review the draft\n- Confirm the next steps\n- Publish the result'));
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror li p').first().click();
  await expect(root.locator('.ProseMirror li p').first()).toHaveCSS('margin-bottom', '0px');
  await expect(root.locator('.ProseMirror li').first()).toHaveCSS('margin-bottom', '2px');
  await page.keyboard.press('Control+a');
  await (await revealCommand(root, 'task')).click();
  await expect(root.locator('.ProseMirror input[type="checkbox"]')).toHaveCount(3);
  await (await revealCommand(root, 'ordered')).click();
  await expect(root.locator('.ProseMirror ol > li')).toHaveCount(3);
  await expect(root.locator('.ProseMirror input[type="checkbox"]')).toHaveCount(0);
  await (await revealCommand(root, 'bullet')).click();
  await expect(root.locator('.ProseMirror ul > li')).toHaveCount(3);
  await (await revealCommand(root, 'task')).click();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(width => editor.setTheme(width === 390 ? 'dark' : 'light'), width);
    const item = root.locator('.ProseMirror li[data-item-type="task"]').first();
    const checkbox = await item.locator('input').boundingBox();
    const text = await item.locator('p').boundingBox();
    expect(text.x - checkbox.x - checkbox.width).toBeGreaterThanOrEqual(8);
    expect(Math.abs(checkbox.y + checkbox.height / 2 - text.y - text.height / 2)).toBeLessThan(5);
    await root.screenshot({ path: testInfo.outputPath(`task-list-${width}.png`) });
  }
});

test('recursive configured menus use independent bounded flyouts without expanding the parent scroll area', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 900 });
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: 'Configurable',
      toolbar: [{ id: 'tools', type: 'menu', label: 'Tools', icon: 'more', items: [
        'image', { id: 'nested', type: 'menu', label: 'Nested', icon: 'table', items: ['table:insert', 'link', 'help'] },
      ] }, { id: 'utilities', type: 'group', align: 'opposite', items: ['fullscreen', 'search'] }],
    });
    await editor.ready;
  });
  const root = page.locator('[data-markian]').first();
  await root.locator('summary[aria-label="Tools"]').click();
  const parent = root.locator('[data-toolbar-item="tools"] > .markian-menu-items');
  const before = await parent.evaluate(element => element.scrollHeight);
  const nested = root.locator('[data-toolbar-item="nested"]');
  await nested.locator('summary').focus();
  await page.keyboard.press('ArrowRight');
  const flyout = nested.locator('.markian-menu-items');
  await expect(flyout).toBeVisible();
  expect(await flyout.evaluate(element => element.matches(':popover-open'))).toBe(true);
  expect(await parent.evaluate(element => element.scrollHeight)).toBe(before);
  const outer = await parent.boundingBox();
  const inner = await flyout.boundingBox();
  expect(inner.x >= outer.x + outer.width || inner.x + inner.width <= outer.x).toBe(true);
  expect(inner.x).toBeGreaterThanOrEqual(0);
  expect(inner.x + inner.width).toBeLessThanOrEqual(640);
  await page.keyboard.press('ArrowLeft');
  await expect(nested).not.toHaveAttribute('open');
  await expect(nested.locator('summary')).toBeFocused();
});

for (const modifier of ['Control', 'Meta']) test(`modified link clicks preserve selection and show a pointer (${modifier})`, async ({ page }) => {
  await page.evaluate(async () => {
    editor.destroy();
    window.linkOpenEvents = [];
    window.editor = Markian.create(document.getElementById('editor'), {
      markdown: 'Before [linked **text**](guide.md) after',
      onLinkOpen: context => window.linkOpenEvents.push({ destination: context.destination, selection: getSelection().toString() }),
    });
    await editor.ready;
  });
  const root = page.locator('[data-markian]').first();
  const prose = root.locator('.ProseMirror');
  const link = prose.locator('a').last();
  await prose.locator('p').evaluate(element => {
    element.closest('[contenteditable]').focus();
    const range = document.createRange();
    range.setStart(element.firstChild, 0);
    range.setEnd(element.firstChild, 6);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await expect(root.getByRole('toolbar', { name: 'Selection commands' })).toBeVisible();
  await link.hover();
  await expect(link).toHaveCSS('cursor', 'text');
  await page.keyboard.down(modifier);
  await expect(link).toHaveCSS('cursor', 'pointer');
  await link.click();
  await page.keyboard.up(modifier);
  await expect(link).toHaveCSS('cursor', 'text');
  expect(await page.evaluate(() => window.linkOpenEvents)).toEqual([{ destination: 'guide.md', selection: 'Before' }]);
  expect(await page.evaluate(() => getSelection().toString())).toBe('Before');
  await expect(prose.locator('.ProseMirror-selectednode')).toHaveCount(0);
  await link.click();
  expect(await page.evaluate(() => window.linkOpenEvents.length)).toBe(1);
  expect(await page.evaluate(() => getSelection().isCollapsed)).toBe(true);
  await page.keyboard.down(modifier);
  await expect(link).toHaveCSS('cursor', 'pointer');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(link).toHaveCSS('cursor', 'text');
  await page.keyboard.up(modifier);
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(link).toHaveCSS('cursor', 'pointer');
  await link.click();
  expect(await page.evaluate(() => window.linkOpenEvents.length)).toBe(2);
  expect(await page.evaluate(() => editor.get())).toBe('Before [linked **text**](guide.md) after');
  expect(browserErrors.get(page)).toEqual([]);
});

for (const compact of [false, true]) for (const width of [1440, 390]) test(`floating toolbars match main toolbar sizing (${compact ? 'compact host' : 'default'}, ${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.evaluate(async ({ compact, width }) => {
    editor.destroy();
    const commands = ['bold', 'italic', 'code', 'strike', 'link', 'clear'];
    window.editor = Markian.create(document.getElementById('editor'), {
      markdown: '**Formatted** text',
      theme: width === 390 ? 'dark' : 'light',
      floatingToolbar: width === 390 ? [...commands, ...commands] : commands,
    });
    await editor.ready;
    if (compact) {
      editor.element.style.setProperty('--markian-toolbar-height', '36px');
      editor.element.style.setProperty('--markian-toolbar-padding', '4px 2px');
      editor.element.style.setProperty('--markian-toolbar-button-height', '26px');
    }
  }, { compact, width });
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror strong').evaluate(element => {
    element.closest('[contenteditable]').focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  const main = root.getByRole('toolbar', { name: 'Editor commands' });
  const floating = root.getByRole('toolbar', { name: 'Selection commands' });
  await expect(floating).toBeVisible();
  const mainButton = main.locator(':scope > [data-command="search"]');
  const floatingButton = floating.locator(':scope > button').first();
  const bounds = await floating.boundingBox();
  expect(bounds.height).toBe(compact ? 36 : width === 390 ? 50 : 40);
  expect(bounds.height).toBe((await main.boundingBox()).height);
  expect((await floatingButton.boundingBox()).height).toBe((await mainButton.boundingBox()).height);
  expect((await floatingButton.boundingBox()).width).toBe((await mainButton.boundingBox()).width);
  expect((await floatingButton.locator('svg').boundingBox()).height).toBe((await mainButton.locator('svg').boundingBox()).height);
  for (const button of await floating.locator(':scope > button').all()) {
    const control = await button.boundingBox();
    expect(control.y).toBeGreaterThanOrEqual(bounds.y);
    expect(control.y + control.height).toBeLessThanOrEqual(bounds.y + bounds.height);
  }
  if (width === 390) {
    expect(await floating.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
    const last = floating.locator(':scope > button').last();
    await last.focus();
    await expect(last).toBeFocused();
    const control = await last.boundingBox();
    expect(control.x).toBeGreaterThanOrEqual(bounds.x);
    expect(control.x + control.width).toBeLessThanOrEqual(bounds.x + bounds.width);
  }
  expect(browserErrors.get(page)).toEqual([]);
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) test(`text floating toolbar clears selected formatting (${theme}, ${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.evaluate(theme => editor.setTheme(theme), theme);
  await page.evaluate(() => editor.set('**Formatted** text'));
  const root = page.locator('[data-markian]').first();
  await root.locator('.markian-document strong').evaluate(element => {
    element.closest('[contenteditable]').focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  const clear = root.locator('.markian-floating').getByRole('button', { name: 'Clear formatting', exact: true });
  await expect(clear).toBeVisible();
  const bounds = await clear.boundingBox();
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
  await root.screenshot({ path: `.test-results/floating-clear-${theme}-${width}.png` });
  await clear.click();
  expect(await page.evaluate(() => editor.get())).toBe('Formatted text');
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe('**Formatted** text');
});

for (const { name, markdown, destination } of [
  { name: 'selected link', markdown: '[Link text](guide.md#target)', destination: 'guide.md#target' },
  { name: 'formatted link', markdown: '[Linked **text**](guide.md#target)', destination: 'guide.md#target' },
  { name: 'mixed text', markdown: '[Link text](guide.md) after', destination: '' },
  { name: 'different links', markdown: '[First](first.md) [Second](second.md)', destination: '' },
]) test(`floating link properties resolve ${name}`, async ({ page }) => {
  await page.evaluate(markdown => editor.set(markdown), markdown);
  const before = await page.evaluate(() => editor.get());
  const root = page.locator('[data-markian]').first();
  const paragraph = root.locator('.ProseMirror p').first();
  const label = await paragraph.textContent();
  await paragraph.evaluate(element => {
    element.closest('[contenteditable]').focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  const link = root.locator('.markian-floating').getByRole('button', { name: 'Edit link', exact: true });
  await expect(link).toBeVisible();
  await link.click();
  const panel = root.getByRole('dialog', { name: 'Link', exact: true });
  await expect(panel.getByRole('textbox', { name: 'Link destination' })).toHaveValue(destination);
  await expect(panel.getByRole('textbox', { name: 'Link text' })).toHaveValue(label);
  if (destination) await panel.getByRole('button', { name: 'Apply link', exact: true }).click();
  else await page.keyboard.press('Escape');
  expect(await page.evaluate(() => editor.get())).toBe(before);
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`new empty table cells anchor edge actions locally (${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(theme => {
      editor.setTheme(theme);
      editor.set(Array.from({ length: 12 }, (_, index) => `Paragraph ${index}`).join('\n\n')
        + '\n\n| A | B |\n| --- | --- |\n'
        + Array.from({ length: 8 }, (_, index) => `| Row ${index} | Value |`).join('\n'));
    }, theme);
    if (width === 390) await page.evaluate(() => editor.execute('outline'));
    const root = page.locator('[data-markian]').first();
    const table = root.locator('.ProseMirror table');
    const floating = root.getByRole('toolbar', { name: 'Selection commands' });
    await table.locator('td').last().click();
    await root.locator('.markian-table-actions [data-command="table:row-after"]').click();
    await expect(table.locator('tr')).toHaveCount(10);
    for (const column of [0, 1]) {
      const cell = table.locator('tr').last().locator('td').nth(column);
      await cell.click({ position: { x: 6, y: 6 } });
      await expect(floating).toBeHidden();
      const actions = root.locator('[data-table-actions="row"]');
      await expect(actions).toBeVisible();
      await expect(actions.locator('button')).toHaveCount(2);
      await expect.poll(async () => {
        const toolbarBounds = await actions.boundingBox();
        const cellBounds = await cell.boundingBox();
        const paneBounds = await root.locator('.markian-visual').boundingBox();
        return Math.abs(toolbarBounds.y - Math.min(cellBounds.y + cellBounds.height - 1, paneBounds.y + paneBounds.height - toolbarBounds.height));
      }).toBeLessThanOrEqual(1);
      const bounds = await actions.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    }
    await expect(page.locator('[data-markian]').nth(1).locator('.markian-floating')).toBeHidden();
    expect(browserErrors.get(page)).toEqual([]);
  });

  test(`table text selection keeps only prose formatting tools (${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(theme => {
      editor.setTheme(theme);
      editor.set('Before\n\nMore room above\n\n| **Selected** | B |\n| --- | --- |\n| First | Value |\n| Other | End |');
    }, theme);
    const root = page.locator('[data-markian]').first();
    const floating = root.getByRole('toolbar', { name: 'Selection commands' });
    await root.locator('th strong').evaluate(element => {
      element.closest('[contenteditable]').focus();
      const range = document.createRange();
      range.selectNodeContents(element);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await expect(floating).toBeVisible();
    await expect(floating.locator('button')).toHaveCount(6);
    await expect(floating.getByRole('separator')).toHaveCount(0);
    await expect(floating.locator('[data-command="bold"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(floating.locator('[data-command^="table:move-"]')).toHaveCount(0);
    const bounds = await floating.boundingBox();
    const selected = await root.locator('th strong').boundingBox();
    expect(bounds.y + bounds.height <= selected.y || bounds.y >= selected.y + selected.height).toBe(true);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await expect.poll(() => root.evaluate(element => {
      const toolbar = element.querySelector('.markian-floating');
      const grip = element.querySelector('[data-table-grip="column"]');
      const a = toolbar.getBoundingClientRect();
      const b = grip.getBoundingClientRect();
      const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
      const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
      return right > left && bottom > top && toolbar.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2));
    })).toBe(true);
    await root.screenshot({ path: `.test-results/table-text-${theme}-${width}.png` });
    const clear = floating.locator('[data-command="clear"]');
    await clear.focus();
    await expect(clear).toBeFocused();
    await clear.click();
    expect(await page.evaluate(() => editor.get())).not.toContain('**Selected**');
    await root.locator('td').first().click();
    await expect(floating).toBeHidden();
    await expect(floating.getByRole('separator')).toHaveCount(0);
    await expect(page.locator('[data-markian]').nth(1).locator('.markian-floating')).toBeHidden();
    expect(browserErrors.get(page)).toEqual([]);
  });

  for (const axis of ['row', 'column']) test(`table ${axis} cell selection keeps edge actions without a floating toolbar (${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const markdown = 'Before\n\n| A | B | C | D |\n| --- | --- | --- | --- |\n| **One** | Two | Three | Four |\n| a2 | b2 | c2 | d2 |\n| a3 | b3 | c3 | d3 |\n| a4 | b4 | c4 | d4 |';
    await page.evaluate(({ theme, markdown }) => { editor.setTheme(theme); editor.set(markdown); }, { theme, markdown });
    if (width === 390) await page.evaluate(() => editor.execute('outline'));
    const root = page.locator('[data-markian]').first();
    const table = root.locator('.ProseMirror table');
    const floating = root.getByRole('toolbar', { name: 'Selection commands' });
    const row = axis === 'row';
    await (row ? table.locator('tr').nth(1).locator('td').first() : table.locator('th').nth(1)).click();
    await (row ? table.locator('tr').nth(1).locator('td').last() : table.locator('tr').last().locator('td').nth(1)).click({ modifiers: ['Shift'] });
    const count = row ? 4 : 5;
    await expect(table.locator('.selectedCell')).toHaveCount(count);
    await table.locator('.selectedCell').last().click({ button: 'right' });
    await expect(floating).toBeHidden();
    await expect(root.locator(`.markian-table-actions [data-command="table:delete-${axis}"]`)).toBeVisible();
    await expect(root.locator(`[data-table-grip="${axis}"]`)).toBeVisible();
    await expect(root.locator(`.markian-table-controls [data-command="table:${axis}-after"]`)).toBeHidden();
    await expect(root.locator(`[data-table-grip="${row ? 'column' : 'row'}"]`)).toBeHidden();
    await expect(root.locator(`[data-table-actions="${row ? 'column' : 'row'}"]`)).toBeHidden();
    await expect(root.locator('.markian-table-controls button:visible')).toHaveCount(2);
    await expect(floating.locator('[data-command="bold"]')).toHaveCount(0);
    await expect(floating.getByRole('separator')).toHaveCount(0);
    await expect(root.locator('[data-command^="table:move-"]')).toHaveCount(0);
    await root.screenshot({ path: `.test-results/table-cells-${axis}-${theme}-${width}.png` });
    expect(equivalentMarkdown(markdown, await page.evaluate(() => editor.get()))).toBe(true);
    await page.evaluate(() => editor.setReadOnly(true));
    await expect(floating).toBeHidden();
    expect(browserErrors.get(page)).toEqual([]);
  });

  test(`partial cell ranges and whole tables hide all table controls (${theme}, ${width})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(theme => {
      editor.setTheme(theme);
      editor.set('| A | B | C | D |\n| --- | --- | --- | --- |\n| One | Two | Three | Four |\n| a2 | b2 | c2 | d2 |\n| a3 | b3 | c3 | d3 |');
      if (editor.element.classList.contains('markian-outline-open')) editor.execute('outline');
    }, theme);
    const root = page.locator('[data-markian]').first();
    const table = root.locator('.ProseMirror table');
    const controls = root.locator('.markian-table-controls');
    await table.locator('tr').nth(1).locator('td').first().click();
    await table.locator('tr').nth(2).locator('td').nth(1).click({ modifiers: ['Shift'], position: { x: 5, y: 5 } });
    await expect(table.locator('.selectedCell')).toHaveCount(4);
    await expect(controls).toBeHidden();
    await expect(root.locator('.markian-floating')).toBeHidden();
    await table.locator('th').first().click();
    await expect(controls).toBeVisible();
    await table.locator('tr').last().locator('td').last().click({ modifiers: ['Shift'] });
    await expect(table.locator('.selectedCell')).toHaveCount(16);
    await expect(controls).toBeHidden();
    await table.locator('td').first().click();
    await expect(controls.locator('button:visible')).toHaveCount(6);
    expect(browserErrors.get(page)).toEqual([]);
  });
}

test('table edge actions have add/remove icons and code expansion is caret-contextual only', async ({ page }) => {
  const root = page.locator('[data-markian]').first();
  await page.evaluate(async () => { editor.set('Start'); await editor.execute('table:insert'); });
  await root.locator('.ProseMirror td').first().click();
  const paths = await root.locator('.markian-table-actions svg path').evaluateAll(elements => elements.map(element => element.getAttribute('d')));
  expect(paths).toHaveLength(4);
  expect(new Set(paths).size).toBe(2);
  await expect(root.locator('.markian-floating')).toBeHidden();
  await expect(root.locator('.markian-toolbar [data-command="code:expand"]')).toHaveCount(0);
  await page.evaluate(() => editor.set('```text\nhello\n```\n\nAfter'));
  await root.locator('.ProseMirror pre').click();
  const expand = root.locator('.markian-floating [data-command="code:expand"]');
  await expect(expand).toBeVisible();
  await expect(root.locator('.markian-floating [data-command="code:delete"]')).toBeVisible();
  await expect(expand.locator('svg path')).toHaveAttribute('d', mdiFileEditOutline);
  await expand.click();
  await expect(root).toHaveAttribute('data-view', 'code');
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await root.locator('.ProseMirror > p').last().click();
  await expect(expand).toHaveCount(0);
  await page.evaluate(() => editor.set('```javascript\nconst value = 1;\n```'));
  const preview = root.locator('.markian-code-preview');
  await preview.hover();
  const edit = preview.getByRole('button', { name: 'Expand code block', exact: true });
  await expect(edit.locator('svg path')).toHaveAttribute('d', mdiFileEditOutline);
  await edit.click();
  await expect(root).toHaveAttribute('data-view', 'code');
});

for (const width of [1440, 390]) for (const theme of ['light', 'dark']) test(`panels follow their configured buttons and bubble tips (${theme}, ${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(async theme => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: 'Panel anchors', theme,
      toolbar: [{ id: 'insert', type: 'group', items: ['image', 'link'] }, { id: 'utilities', type: 'group', align: 'opposite', items: ['fullscreen', 'search'] }],
    });
    await editor.ready;
  }, theme);
  const root = page.locator('[data-markian]').first();
  for (const command of ['image', 'link', 'search']) {
    const button = root.locator(`.markian-toolbar > [data-command="${command}"]`);
    await button.click();
    const popup = root.locator('.markian-popup');
    await expect(popup).toBeVisible();
    const anchor = await button.boundingBox();
    const panel = await popup.boundingBox();
    const tip = await popup.evaluate(element => ({
      left: parseFloat(element.style.getPropertyValue('--markian-tip-left')),
      content: getComputedStyle(element, '::before').content,
      side: element.dataset.side,
    }));
    expect(tip.content).not.toBe('none');
    expect(Math.abs(panel.x + tip.left - anchor.x - anchor.width / 2)).toBeLessThan(2);
    expect(tip.side).toBe(width === 390 ? 'above' : 'below');
    expect(Math.abs(tip.side === 'above' ? anchor.y - panel.y - panel.height - 10 : panel.y - anchor.y - anchor.height - 10)).toBeLessThan(2);
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width);
    expect(panel.y).toBeGreaterThanOrEqual(0);
    expect(panel.y + panel.height).toBeLessThanOrEqual(900);
    await page.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);
  }
});

test('overflow destination panels point to More after the command menu closes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const root = page.locator('[data-markian]').first();
  await (await revealCommand(root, 'image')).click();
  const popup = root.locator('.markian-popup');
  await expect(root.locator('details[open]')).toHaveCount(0);
  const anchor = await root.locator('.markian-overflow > summary').boundingBox();
  const panel = await popup.boundingBox();
  const tip = await popup.evaluate(element => parseFloat(element.style.getPropertyValue('--markian-tip-left')));
  expect(Math.abs(panel.x + tip - anchor.x - anchor.width / 2)).toBeLessThan(2);
});

test('classic-script startup is visual, independent, and free of optional dependencies', async ({ page }) => {
  await expect(page.locator('header .brand-symbol')).toHaveText('m.');
  await expect(page.locator('header .workspace-label')).toHaveText('Editor workspace');
  expect(await page.evaluate(async () => (await document.fonts.load('600 25px "Space Grotesk"')).length)).toBe(1);
  await expect(page.locator('[data-markian]').first()).toHaveAttribute('data-view', 'visual');
  await expect(page.locator('.ProseMirror').first()).toContainText('Field notes');
  await expect(page.getByRole('heading', { name: 'Disabled instance', exact: true })).toBeVisible();
  await expect(page.locator('.demo-secondary [data-command="bold"]')).toBeDisabled();
  await expect(page.locator('.demo-secondary [data-command="help"]')).toBeEnabled();
  const result = await page.evaluate(() => {
    const initial = secondary.get();
    editor.set('# Changed');
    editor.setTheme('dark');
    return { initial, after: secondary.get(), theme: secondary.element.dataset.theme, requests: performance.getEntriesByType('resource').map(entry => entry.name) };
  });
  expect(result.after).toBe(result.initial);
  expect(result.theme).toBe('dark');
  expect(result.requests.some(url => /mermaid|language-pack|googleapis|exface/.test(url))).toBe(false);
});

test('public heading inspection populates link destination headings', async ({ page }) => {
  const markdown = '# Guide\n\n## Shared\n\n## Shared\n\n```markdown\n# Not a heading\n```';
  expect(await page.evaluate(markdown => Markian.headings(markdown), markdown)).toEqual([
    { id: 'guide', label: 'Guide', depth: 1, line: 1 },
    { id: 'shared', label: 'Shared', depth: 2, line: 3 },
    { id: 'shared-1', label: 'Shared', depth: 2, line: 5 },
  ]);
  await page.evaluate(async markdown => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: 'Link text',
      onLinkInspect: () => ({ status: 'exists', headings: Markian.headings(markdown) }),
    });
    await editor.ready;
    await editor.execute('link');
  }, markdown);
  const panel = page.getByRole('dialog', { name: 'Link', exact: true });
  await panel.getByRole('textbox', { name: 'Link destination' }).fill('guide.md');
  await expect(panel.locator('output')).toHaveText('exists');
  await expect(panel.locator('select option')).toHaveText(['None', 'Guide', 'Shared', 'Shared']);
  await panel.getByRole('combobox', { name: 'Target heading' }).selectOption('shared-1');
  await expect(panel.getByRole('combobox', { name: 'Target heading' })).toHaveValue('shared-1');
});

test('link destination status uses document search labels', async ({ page }) => {
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: 'Link text',
      onLinkSuggest: () => new Promise(resolve => { window.finishDocumentSearch = resolve; }),
      onLinkInspect: () => ({ status: 'missing' }),
    });
    await editor.ready;
    await editor.execute('link');
  });
  const panel = page.getByRole('dialog', { name: 'Link', exact: true });
  await panel.getByRole('textbox', { name: 'Link destination' }).fill('guide.md');
  await expect(panel.locator('output')).toHaveText('Searching documents...');
  await page.evaluate(() => window.finishDocumentSearch([]));
  await expect(panel.locator('output')).toHaveText('No exact match');
});

test('visual typing, undo, and identical host echoes preserve content', async ({ page }) => {
  await page.evaluate(() => editor.set('Start'));
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' finish');
  const value = await page.evaluate(() => editor.get());
  expect(value).toContain('Start finish');
  await page.evaluate(() => editor.set(editor.get()));
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).not.toContain('finish');
});

test('legacy H2 toolbar configuration toggles paragraph headings and supports undo', async ({ page }) => {
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: 'Heading text', toolbar: ['heading'] });
    await editor.ready;
  });
  const root = page.locator('[data-markian]').first();
  const heading = root.locator('[data-command="heading"]');
  await root.locator('.ProseMirror p').click();
  await heading.click();
  await expect(root.locator('.ProseMirror h2')).toHaveText('Heading text');
  expect(await page.evaluate(() => editor.get())).toMatch(/^## Heading text/m);
  await heading.click();
  await expect(root.locator('.ProseMirror p')).toHaveText('Heading text');
  await expect(root.locator('.ProseMirror h2')).toHaveCount(0);
  await page.evaluate(() => editor.execute('undo'));
  await expect(root.locator('.ProseMirror h2')).toHaveText('Heading text');
  await page.evaluate(() => editor.execute('redo'));
  await expect(root.locator('.ProseMirror p')).toHaveText('Heading text');
});

test('raw draft is synchronous, returns as one visual edit, retains source history', async ({ page }) => {
  await page.evaluate(() => { editor.set('Before'); editor.setMode('raw'); });
  const source = page.locator('.markian-source .cm-content').first();
  await source.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' after');
  expect(await page.evaluate(() => editor.get())).toContain('Before after');
  await page.evaluate(() => { editor.setMode('visual'); editor.setMode('raw'); });
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe('Before');
});

for (const width of [1440, 390]) test(`source navigation uses Back instead of the Markdown toggle at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => editor.set('Before'));
  const root = page.locator('[data-markian]').first();
  const toggle = root.locator('[data-command="raw"]');
  const back = root.getByRole('button', { name: 'Back', exact: true });
  await expect(root.locator('.markian-status')).toHaveText(/^Visual · /);
  await expect(back).toHaveCount(0);
  await (await revealCommand(root, 'source')).click();
  await expect(root).toHaveAttribute('data-view', 'raw');
  await expect(root.locator('.markian-status')).toHaveText(/^Source · /);
  await expect(toggle).toHaveCount(0);
  await expect(back).toBeVisible();
  await root.locator('.markian-source .cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' after');
  const draft = await page.evaluate(() => editor.get());
  await page.evaluate(() => { window.navigationChanges = 0; editor.on('change', () => { window.navigationChanges++; }); });
  await back.click();
  await expect(root).toHaveAttribute('data-view', 'visual');
  await expect(back).toHaveCount(0);
  await expect(await revealCommand(root, 'source')).toBeVisible();
  expect(await page.evaluate(() => editor.get())).toBe(draft);
  expect(await page.evaluate(() => window.navigationChanges)).toBe(0);
  await page.evaluate(() => editor.execute('undo'));
  expect((await page.evaluate(() => editor.get())).trim()).toBe('Before');
});

test('unsupported input retains exact source and failed visual import retains draft', async ({ page }) => {
  const result = await page.evaluate(async () => {
    editor.destroy();
    const markdown = '---\nkey: value\n---\n\n# Notes\n\n<script>unsafe()</script>';
    window.editor = Markian.create(document.querySelector('#editor'), { markdown });
    await editor.ready;
    let error = '';
    try { editor.setMode('visual'); } catch (failure) { error = failure.message; }
    return { markdown, value: editor.get(), mode: editor.activeView, error };
  });
  expect(result.value).toBe(result.markdown);
  expect(result.mode).toBe('raw');
  expect(result.error).toContain('retained');
  expect(result.error).toContain('First round-trip differences:');
  expect(result.error).toMatch(/Lines 1-3: document\.children\[0\]\.type changed from "yaml"/);
  const root = page.locator('[data-markian]').first();
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(root).toHaveAttribute('data-view', 'raw');
  await expect(root.locator('[data-command="raw"]')).toHaveCount(0);
  await expect(root.locator('[role="alert"]')).toContainText('retained');
  await expect(root.locator('[role="alert"]')).toContainText('Lines 1-3:');
  expect(await page.evaluate(() => editor.get())).toBe(result.markdown);
});

test('comment payloads stay invisible and survive actual visual edits', async ({ page }) => {
  const initial = await page.evaluate(() => editor.get());
  expect(await page.locator('.ProseMirror').first().innerText()).not.toContain('BEGIN sample');
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Added');
  const value = await page.evaluate(() => editor.get());
  expect(value).toContain('<!-- BEGIN sample -->');
  expect(value).toContain('<!-- END sample -->');
  expect(initial).toContain('Generated content stays readable.');
  expect(value).toContain('Generated content stays readable.');
});

test('read-only blocks user mutation but permits source, Help, and copying values', async ({ page }) => {
  const before = await page.evaluate(() => editor.get());
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(page.locator('.ProseMirror').first()).toHaveAttribute('contenteditable', 'false');
  expect(await page.evaluate(() => editor.execute('bold'))).toBe(false);
  await page.evaluate(() => editor.setMode('raw'));
  await page.locator('.markian-source .cm-content').first().click();
  await page.keyboard.type('Blocked');
  await page.evaluate(() => editor.execute('help'));
  expect(await page.evaluate(() => editor.get())).toBe(before);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(() => editor.setReadOnly(false));
  expect(await page.evaluate(() => editor.activeView)).toBe('raw');
});

test('Code draft survives Help, applies once, and undo restores the parent', async ({ page }) => {
  await page.locator('.ProseMirror pre code').first().click();
  await page.evaluate(() => editor.execute('code:expand'));
  await expect(page.locator('[data-markian]').first()).toHaveAttribute('data-view', 'code');
  await expect(page.locator('[data-markian]').first().locator('.markian-status')).toHaveText(/^Code · /);
  await page.locator('.markian-code .cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' revised');
  const draft = await page.evaluate(() => editor.get());
  expect(draft).toContain('hello, world revised');
  expect(draft).toContain('# Field notes');
  await page.evaluate(() => editor.execute('preview'));
  await expect(page.locator('[data-markian]').first().locator('.markian-status')).toHaveText(/^Preview · /);
  expect(await page.evaluate(() => editor.get())).toBe(draft);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(() => editor.execute('help'));
  await expect(page.locator('[data-markian]').first().locator('.markian-status')).toHaveText(/^Help · /);
  expect(await page.evaluate(() => editor.get())).toBe(draft);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(() => editor.execute('code:undo'));
  expect(await page.evaluate(() => editor.get())).not.toContain('revised');
  await page.evaluate(() => editor.execute('code:redo'));
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  expect(await page.evaluate(() => editor.get())).toBe(draft);
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).not.toContain('revised');
});

test('W14 language metadata has local history, projected saves, Help suspension and one-step Back', async ({ page }) => {
  await page.locator('.ProseMirror pre code').first().click();
  await page.evaluate(() => editor.execute('code:expand'));
  const before = await page.evaluate(() => editor.get());
  await page.evaluate(() => { window.codeChanges = 0; editor.on('change', () => codeChanges++); });
  await page.evaluate(() => editor.execute('code:language:javascript'));
  const draft = await page.evaluate(async () => { await editor.whenIdle(); return editor.get(); });
  expect(draft).toContain('```javascript\nhello, world');
  expect(await page.evaluate(() => editor.getActiveSession().getLanguage())).toBe('javascript');
  await page.evaluate(() => editor.execute('code:undo'));
  expect(await page.evaluate(() => editor.get())).toBe(before);
  await page.evaluate(() => editor.execute('code:redo'));
  expect(await page.evaluate(() => editor.get())).toBe(draft);
  await page.evaluate(() => editor.execute('help'));
  expect(await page.evaluate(() => editor.execute('code:language:python'))).toBe(false);
  expect(await page.evaluate(() => editor.get())).toBe(draft);
  await page.evaluate(() => editor.back());
  await page.evaluate(() => editor.setDisabled(true));
  expect(await page.evaluate(() => editor.execute('code:language:python'))).toBe(false);
  expect(await page.evaluate(() => { try { editor.back(); return false; } catch { return true; } })).toBe(true);
  await page.evaluate(() => editor.setDisabled(false));
  const changes = await page.evaluate(() => codeChanges);
  await page.evaluate(() => editor.back());
  expect(await page.evaluate(() => codeChanges)).toBe(changes);
  expect(await page.evaluate(() => editor.get())).toBe(draft);
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe(before);
});

test('W14 selected offline language packs highlight literal source and deduplicate independent instances', async ({ page }) => {
  const requests = [];
  page.on('request', request => { if (request.url().includes('/extensions/languages/')) requests.push(new URL(request.url()).pathname); });
  const samples = { javascript: 'const value = "text";', typescript: 'const value: string = "text";', json: '{"value": true}', css: 'body { color: red; }', html: '<div title="safe">text</div>', xml: '<?xml version="1.0"?>\n<app:config xmlns:app="urn:test"><![CDATA[<literal>]]><!-- note --></app:config>', php: '<?php echo "text";', sql: 'SELECT name FROM items WHERE id = 1;', python: 'def value():\n    return "text"', yaml: 'value: true' };
  await page.evaluate(async samples => {
    window.codeEditors = Object.entries(samples).map(([language, value]) => {
      const mount = document.createElement('div');
      mount.style.height = '300px';
      document.querySelector('main').append(mount);
      const instance = Markian.create(mount, { markdown: '```' + language + '\n' + value + '\n```', extensions: { code: { enabled: true } } });
      instance.element.classList.add('code-pack-test');
      return instance;
    });
    await Promise.all(codeEditors.map(instance => instance.ready));
  }, samples);
  for (const [language, value] of Object.entries(samples)) {
    const code = page.locator(`.code-pack-test .ProseMirror code.language-${language}`);
    await expect(code.locator('[class^="tok-"]').first()).toBeAttached();
    await expect(code).toHaveText(value);
  }
  expect(requests).toHaveLength(Object.keys(samples).length);
  expect(new Set(requests).size).toBe(Object.keys(samples).length);
  await page.evaluate(async () => {
    const mount = document.createElement('div'); document.querySelector('main').append(mount);
    window.codeDuplicate = Markian.create(mount, { markdown: '```javascript\nconst second = 2;\n```', theme: 'dark', extensions: { code: { enabled: true } } });
    codeDuplicate.element.classList.add('code-duplicate'); await codeDuplicate.ready;
  });
  await expect(page.locator('.code-duplicate .tok-keyword')).toBeAttached();
  expect(requests).toHaveLength(Object.keys(samples).length);
  const original = await page.locator('.code-pack-test').first().locator('.tok-keyword').evaluate(element => getComputedStyle(element).color);
  const dark = await page.locator('.code-duplicate .tok-keyword').evaluate(element => getComputedStyle(element).color);
  expect(dark).not.toBe(original);
  await page.evaluate(() => { codeEditors.forEach(instance => { instance.destroy(); instance.destroy(); }); });
  await expect(page.locator('.code-duplicate .tok-keyword')).toBeAttached();
  expect(browserErrors.get(page)).toEqual([]);
});

for (const [width, theme] of [[960, 'light'], [390, 'dark']]) test(`code line wrapping is pressed by default and stays presentation-only (${theme}, ${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const body = 'const longValue = "' + 'abcdefghij'.repeat(80) + '";';
  const markdown = '```javascript\n' + body + '\n```\n\n```custom\n' + body + '\n```';
  await page.evaluate(async ({ markdown, theme }) => {
    const host = document.createElement('div');
    host.style.cssText = 'height:440px;width:340px;max-width:100%';
    document.querySelector('main').prepend(host);
    window.wrapEditor = Markian.create(host, { markdown, theme, sidebarVisible: false, extensions: { code: { enabled: true } } });
    wrapEditor.element.classList.add('wrap-editor');
    await wrapEditor.ready;
  }, { markdown, theme });
  const root = page.locator('.wrap-editor');
  const block = root.locator('.markian-fenced-code').first();
  const preview = block.locator('.markian-code-preview > code');
  await expect(preview.locator('.tok-keyword')).toBeAttached();
  await block.hover();
  const renderedWrap = block.getByRole('button', { name: 'Line wrap', exact: true });
  await expect(renderedWrap).toHaveAttribute('aria-pressed', 'true');
  const wrappedHeight = (await preview.boundingBox()).height;
  await renderedWrap.click();
  await expect(renderedWrap).toHaveAttribute('aria-pressed', 'false');
  expect((await preview.boundingBox()).height).toBeLessThan(wrappedHeight);
  await expect.poll(() => preview.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  await preview.click({ position: { x: 8, y: 8 } });
  const floating = root.locator(':scope > .markian-floating');
  const nativeWrap = floating.getByRole('button', { name: 'Line wrap', exact: true });
  await expect(nativeWrap).toHaveAttribute('aria-pressed', 'false');
  await nativeWrap.click();
  await expect(nativeWrap).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => block.locator(':scope > code').evaluate(element => getComputedStyle(element).whiteSpace)).toBe('pre-wrap');
  await page.evaluate(() => wrapEditor.execute('code:expand'));
  const workspaceWrap = await revealCommand(root, 'code:source-wrap');
  await expect(workspaceWrap).toHaveAttribute('aria-pressed', 'true');
  const line = root.locator('.markian-code .cm-line').first();
  const sourceHeight = (await line.boundingBox()).height;
  await workspaceWrap.click();
  await expect(workspaceWrap).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => (await line.boundingBox()).height).toBeLessThan(sourceHeight);
  await page.evaluate(async () => { await wrapEditor.openView('help'); await wrapEditor.back(); });
  await expect(workspaceWrap).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => wrapEditor.setReadOnly(true));
  await revealCommand(root, 'code:source-wrap');
  await workspaceWrap.click();
  await expect(workspaceWrap).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => wrapEditor.get())).toBe(markdown);
  await page.evaluate(() => wrapEditor.back());
  const other = root.locator('.markian-fenced-code').last().locator(':scope > code');
  await other.click({ position: { x: 8, y: 8 } });
  await expect(nativeWrap).toHaveAttribute('aria-pressed', 'true');
  await nativeWrap.click();
  await expect(nativeWrap).toHaveAttribute('aria-pressed', 'false');
  await expect(block).not.toHaveClass(/markian-code-nowrap/);
  expect(await page.evaluate(() => wrapEditor.get())).toBe(markdown);
  await expect(page.locator('[data-markian]').last().locator('.markian-code-nowrap')).toHaveCount(0);
  expect(browserErrors.get(page)).toEqual([]);
});

test('XML code blocks have a distinct language choice and preserve source through local history', async ({ page }) => {
  const xml = '<?xml version="1.0"?>\n<app:settings xmlns:app="urn:test" enabled="true"><![CDATA[<raw> & text]]><!-- note --></app:settings>';
  await page.evaluate(value => editor.set('```xml\n' + value + '\n```'), xml);
  const root = page.locator('[data-markian]').first();
  const code = root.locator('.ProseMirror code.language-xml');
  await expect(code.locator('.tok-tag').first()).toBeAttached();
  await expect(code).toHaveText(xml);
  await root.locator('.markian-code-preview').first().hover();
  await root.getByRole('button', { name: 'Expand code block', exact: true }).first().click();
  await expect(root.locator('.markian-code .cm-content .tok-tag').first()).toBeAttached();
  const choice = await revealCommand(root, 'code:language:xml');
  await expect(choice).toHaveAttribute('aria-pressed', 'true');
  await expect(choice).toHaveAccessibleName('XML');
  await root.locator('summary[aria-label="Code language"]').click();
  const initial = await page.evaluate(() => editor.get());
  await page.evaluate(() => editor.execute('code:language:html'));
  expect(await page.evaluate(() => editor.get())).toContain('```html');
  await page.evaluate(() => editor.execute('code:language:xml'));
  expect(await page.evaluate(() => editor.get())).toBe(initial);
  await page.evaluate(() => editor.execute('code:undo'));
  expect(await page.evaluate(() => editor.get())).toContain('```html');
  await page.evaluate(() => editor.execute('code:redo'));
  expect(await page.evaluate(() => editor.get())).toBe(initial);
  await page.evaluate(() => editor.back());
  expect(await page.evaluate(() => editor.get())).toBe(initial);
});

test('W14 Tab width, indent history, escape and source deletion remain literal', async ({ page }) => {
  await page.evaluate(async () => {
    const mount = document.createElement('div'); mount.style.height = '400px'; document.querySelector('main').prepend(mount);
    window.tabCode = Markian.create(mount, { markdown: '```text\nconst value = 1;\n```', extensions: { code: { enabled: true, config: { tabWidth: 4 } } } });
    tabCode.element.classList.add('tab-code'); await tabCode.ready;
  });
  const root = page.locator('.tab-code');
  await root.locator('.ProseMirror pre code').click();
  await expect.poll(() => page.evaluate(() => tabCode.getCodeTarget() !== null)).toBe(true);
  await page.evaluate(() => tabCode.execute('code:expand'));
  await page.evaluate(() => tabCode.execute('code:language:javascript'));
  await expect(root.locator('.cm-content .tok-keyword')).toBeAttached();
  await root.locator('.cm-content').click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => tabCode.getActiveSession().get())).toBe('    const value = 1;');
  await page.evaluate(() => tabCode.execute('code:undo'));
  expect(await page.evaluate(() => tabCode.getActiveSession().get())).toBe('const value = 1;');
  await page.evaluate(() => tabCode.execute('code:indent'));
  expect(await page.evaluate(() => tabCode.getActiveSession().get())).toBe('    const value = 1;');
  await page.evaluate(() => tabCode.execute('code:outdent'));
  expect(await page.evaluate(() => tabCode.getActiveSession().get())).toBe('const value = 1;');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  expect(await root.locator('.cm-content').evaluate(element => element.contains(document.activeElement))).toBe(false);
  await root.locator('.cm-content').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  expect(await page.evaluate(() => tabCode.getActiveSession().get())).toBe('');
  await page.keyboard.type('literal ``` *text*\n');
  const draft = await page.evaluate(() => tabCode.get());
  expect(draft).toContain('literal ``` *text*');
  await page.evaluate(() => tabCode.back());
  expect(await page.evaluate(() => tabCode.get())).toBe(draft);
  expect(browserErrors.get(page)).toEqual([]);
});

test('W14 failed and incompatible language assets retain source and retry', async ({ page }) => {
  let requests = 0;
  await page.route('**/retry-code.js', route => {
    requests++;
    return requests === 1 ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ contentType: 'application/javascript', body: readFileSync(new URL('../dist/extensions/languages/javascript.min.js', import.meta.url), 'utf8') });
  });
  await page.evaluate(async () => {
    const mount = document.createElement('div'); mount.style.height = '400px'; document.querySelector('main').prepend(mount);
    window.retryCode = Markian.create(mount, { markdown: '```javascript\nconst safe = "<img src=x onerror=alert(1)>";\n```', extensions: { code: { enabled: true, config: { languages: [{ id: 'javascript', label: 'JavaScript', source: '/retry-code.js' }] } } } });
    retryCode.element.classList.add('retry-code'); await retryCode.ready;
  });
  const root = page.locator('.retry-code');
  const before = await page.evaluate(() => retryCode.get());
  await expect(root.locator('.markian-code-status')).toContainText('Could not load');
  await root.locator('.markian-code-preview').hover();
  await root.getByRole('button', { name: 'Retry highlighting' }).click();
  await expect(root.locator('.tok-keyword')).toBeAttached();
  expect(await page.evaluate(() => retryCode.get())).toBe(before);
  expect(requests).toBe(2);
  await expect(root.locator('img')).toHaveCount(0);
  await page.route('**/wrong-code.js', route => route.fulfill({ contentType: 'application/javascript', body: 'window.MarkianCodeLanguage_javascript = { highlighter: { apiVersion: 1, version: "0.0.0", language: "javascript", highlight: () => [] } };' }));
  expect(await page.evaluate(async () => {
    try { await MarkianCode.loadCodeLanguage(document, { id: 'javascript', label: 'JavaScript', source: '/wrong-code.js' }); return ''; }
    catch (error) { return error.message; }
  })).toContain('Incompatible bundled highlighter version');
  expect(browserErrors.get(page)).toEqual([]);
});

test('W14 highlighting offsets preserve leading whitespace and reject stale asynchronous results', async ({ page }) => {
  const slices = await page.evaluate(async () => {
    const highlighter = await MarkianCode.loadCodeLanguage(document, { id: 'javascript', label: 'JavaScript', source: '/dist/extensions/languages/javascript.min.js' });
    const value = '\n    const value = "text";\n';
    return (await highlighter.highlight(value)).filter(token => token.className === 'tok-keyword').map(token => value.slice(token.from, token.to));
  });
  expect(slices).toEqual(['const']);
  await page.evaluate(async () => {
    window.tokenRequests = [];
    const mount = document.createElement('div'); mount.style.height = '400px'; document.querySelector('main').prepend(mount);
    window.asyncCode = Markian.create(mount, { markdown: '```javascript\nconst first = 1;\n```', extensions: { code: { enabled: true, config: { languages: [{ id: 'javascript', label: 'JavaScript', highlighter: {
      apiVersion: 1, version: 'host-1', language: 'javascript', highlight: value => new Promise(resolve => tokenRequests.push({ value, resolve })),
    } }] } } } });
    asyncCode.element.classList.add('async-code'); await asyncCode.ready;
  });
  await expect.poll(() => page.evaluate(() => tokenRequests.length)).toBe(1);
  await page.evaluate(() => asyncCode.set('```javascript\nconst next = 2;\n```', { pending: 'discard' }));
  await expect.poll(() => page.evaluate(() => tokenRequests.length)).toBe(2);
  await page.evaluate(() => tokenRequests[0].resolve([{ from: 6, to: 11, className: 'tok-keyword' }]));
  await expect(page.locator('.async-code .tok-keyword')).toHaveCount(0);
  await page.evaluate(() => { asyncCode.setReadOnly(true); tokenRequests[1].resolve([{ from: 0, to: 5, className: 'tok-keyword' }]); });
  await expect(page.locator('.async-code .tok-keyword')).toHaveText('const');
  expect(await page.evaluate(() => asyncCode.get())).toContain('const next = 2;');
  await page.evaluate(() => { asyncCode.setReadOnly(false); asyncCode.set('```javascript\nconst last = 3;\n```'); });
  await expect.poll(() => page.evaluate(() => tokenRequests.length)).toBe(3);
  await page.evaluate(() => { asyncCode.destroy(); tokenRequests[2].resolve([{ from: 0, to: 5, className: 'tok-keyword' }]); });
  await expect(page.locator('.async-code')).toHaveCount(0);
  expect(browserErrors.get(page)).toEqual([]);
});

test('W14 Codiware enables Code automatically and saves language drafts without Mermaid', async ({ page }) => {
  await page.route('**/codiware-markdown-adapter.js', route => route.fulfill({ contentType: 'application/javascript', body: readFileSync(new URL('../../../kabachello/codiware/public/js/editors/MarkdownEditor.js', import.meta.url), 'utf8') }));
  await page.route('**/test-codiware/css/markian-theme.css', route => route.fulfill({ contentType: 'text/css', body: readFileSync(new URL('../../../kabachello/codiware/public/css/markian-theme.css', import.meta.url), 'utf8') }));
  await page.evaluate(async () => {
    window.CODIWARE_BOOT = { extensions: { 'codiware.markdown': {
      'INCLUDES.MARKIAN_JS': '/dist/markian.min.js', 'INCLUDES.MARKIAN_CSS': '/dist/markian.css',
      'INCLUDES.THEME_CSS': [], 'MARKIAN.MERMAID': false,
    } } };
    window.CODIWARE_ASSET_BASE_APP = '/test-codiware';
    const mount = document.createElement('div'); mount.style.height = '400px'; document.querySelector('main').prepend(mount);
    const { MarkdownEditor } = await import('/codiware-markdown-adapter.js');
    window.codiwareCode = new MarkdownEditor(mount, { toasts: { error: message => { throw new Error(message); } } });
    await codiwareCode.load('```javascript\nconst file = 1;\n```', { path: 'notes.md' });
    codiwareCode.editor.element.classList.add('codiware-code-test');
  });
  const root = page.locator('.codiware-code-test');
  await expect(root.locator('.tok-keyword')).toHaveText('const');
  await root.locator('.markian-code-preview').hover();
  await root.getByRole('button', { name: 'Expand code block', exact: true }).first().click();
  await expect(root).toHaveAttribute('data-view', 'code');
  await page.evaluate(() => codiwareCode.editor.execute('code:language:python'));
  expect(await page.evaluate(async () => { await codiwareCode.beforeSave(); return codiwareCode.getContent(); })).toContain('```python');
  expect(await page.evaluate(() => codiwareCode.isDirty())).toBe(true);
  await page.evaluate(() => { codiwareCode.destroy(); codiwareCode.destroy(); });
  await expect(root).toHaveCount(0);
  expect(browserErrors.get(page)).toEqual([]);
});

test('W14 no-op Back and bounded highlighting preserve source and permissions', async ({ page }) => {
  const requests = [];
  page.on('request', request => { if (request.url().includes('/extensions/languages/')) requests.push(request.url()); });
  await page.evaluate(async () => {
    const mount = document.createElement('div'); mount.style.height = '400px'; document.querySelector('main').prepend(mount);
    window.boundedCode = Markian.create(mount, { markdown: '```javascript\nconst large = 123;\n```', extensions: { code: { enabled: true, config: { maxCharacters: 1 } } } });
    boundedCode.element.classList.add('bounded-code'); await boundedCode.ready;
    window.boundedChanges = 0; boundedCode.on('change', () => boundedChanges++);
  });
  const root = page.locator('.bounded-code');
  await expect(root.locator('.markian-code-status')).toContainText('limit exceeded');
  const before = await page.evaluate(() => boundedCode.get());
  await root.locator('.markian-code-preview').hover();
  await root.getByRole('button', { name: 'Expand code block', exact: true }).first().click();
  await page.evaluate(() => boundedCode.setReadOnly(true));
  await root.locator('.cm-content').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Backspace');
  expect(await page.evaluate(() => boundedCode.get())).toBe(before);
  await page.evaluate(() => boundedCode.back());
  expect(await page.evaluate(() => boundedChanges)).toBe(0);
  expect(await page.evaluate(() => boundedCode.get())).toBe(before);
  expect(requests).toEqual([]);
  const errors = await page.evaluate(async () => {
    const failures = [];
    for (const config of [{ tabWidth: 0 }, { languages: [{ id: 'javascript', label: 'JS' }, { id: 'javascript', label: 'Duplicate' }] }, { maxLines: 5001 }]) {
      const mount = document.createElement('div'); document.querySelector('main').append(mount);
      const instance = Markian.create(mount, { markdown: 'Retained', extensions: { code: { enabled: true, config } } });
      try { await instance.ready; } catch (error) { failures.push(error.message); }
      instance.destroy();
    }
    return failures;
  });
  expect(errors).toHaveLength(3);
  expect(browserErrors.get(page)).toEqual([]);
});

test('W14 disabled and core-only fences request no language assets', async ({ page }) => {
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.evaluate(async () => {
    window.noCode = [undefined, { code: { enabled: false, config: { languageBase: '/must-not-load/' } } }].map(extensions => {
      const mount = document.createElement('div'); document.querySelector('main').append(mount);
      return Markian.create(mount, { markdown: '```javascript\nconst normal = 1;\n```', extensions });
    });
    await Promise.all(noCode.map(instance => instance.ready));
  });
  expect(requests.filter(url => /extensions\/languages|must-not-load/.test(url))).toEqual([]);
  expect(await page.evaluate(() => noCode.every(instance => !instance.getCommands().items().some(command => command.id === 'code:expand')))).toBe(true);
});

test('pending block replacements are explicit and permissions preserve drafts', async ({ page }) => {
  await page.locator('.ProseMirror pre code').first().click();
  await page.evaluate(() => editor.execute('code:expand'));
  const result = await page.evaluate(() => {
    const before = editor.get();
    editor.setDisabled(true);
    let error = '';
    try { editor.set('Replacement'); } catch (failure) { error = failure.message; }
    const retained = editor.get() === before;
    editor.set('Replacement', { pending: 'discard' });
    return { error, retained, value: editor.get() };
  });
  expect(result.error).toContain('pending');
  expect(result.retained).toBe(true);
  expect(result.value).toBe('Replacement');
});

test('block drafts preserve trailing newlines and reject forged targets', async ({ page }) => {
  await page.locator('.ProseMirror pre code').first().click();
  expect(await page.evaluate(() => {
    const target = editor.getCodeTarget();
    try { editor.openView('code', { ...target, from: 0 }); return false; } catch { return true; }
  })).toBe(true);
  await page.evaluate(() => editor.execute('code:expand'));
  await page.locator('.markian-code .cm-content').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  const value = await page.evaluate(() => editor.get());
  expect(value).toContain('hello, world\n\n```');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  expect(await page.evaluate(() => editor.get())).toBe(value);
});

test('textarea submission, reset and idempotent destruction restore the host', async ({ page }) => {
  await page.goto('/Examples/minimal-editor.html');
  await page.evaluate(() => window.example.ready);
  const initial = await page.evaluate(() => example.get());
  await page.evaluate(() => { example.set('Updated'); example.setMode('raw'); });
  expect(await page.evaluate(() => new FormData(document.querySelector('form')).get('notes'))).toBe('Updated');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  expect(await page.evaluate(() => example.get())).toBe(initial);
  await page.evaluate(() => { example.destroy(); example.destroy(); });
  await expect(page.locator('#example')).toBeVisible();
  await expect(page.locator('[data-markian]')).toHaveCount(0);
});

test('extension initialization failure rolls back and permits remount', async ({ page }) => {
  const result = await page.evaluate(async () => {
    Markian.registerExtension('broken', () => ({ init(instance) {
      instance.getToolbar().insert({ id: 'temporary', command: 'help' });
      throw new Error('Expected failure');
    } }));
    editor.destroy();
    const host = document.querySelector('#editor');
    const failed = Markian.create(host, { markdown: '', extensions: { broken: { enabled: true } } });
    let error = '';
    try { await failed.ready; } catch (failure) { error = failure.message; }
    const visible = !host.hidden;
    const remount = Markian.create(host, { markdown: 'Recovered' });
    await remount.ready;
    return { error, visible, value: remount.get() };
  });
  expect(result).toEqual({ error: 'Expected failure', visible: true, value: 'Recovered' });
});

for (const theme of ['light', 'dark']) for (const width of [1440, 390]) {
  test(`fullscreen restore icon stays synchronized (${theme}, ${width})`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.locator('#theme').setChecked(theme === 'dark');
    const root = page.locator('[data-markian]').first();
    const button = root.locator('[data-command="fullscreen"]');
    await expect(button).toHaveAccessibleName('Maximize');
    const originalIcon = await button.locator('path').getAttribute('d');
    const originalBounds = await root.boundingBox();
    await button.click();
    await expect(root).toHaveClass(/markian-fullscreen/);
    await expect(root).toHaveCSS('position', 'fixed');
    await expect(root).toHaveCSS('min-height', '0px');
    expect(await root.boundingBox()).toEqual({ x: 12, y: 12, width: width - 24, height: 876 });
    await expect(button).toHaveAccessibleName('Restore original size');
    await expect(button).toHaveAttribute('title', 'Restore original size');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    const restoreIcon = await button.locator('path').getAttribute('d');
    expect(restoreIcon).not.toBe(originalIcon);
    await page.screenshot({ path: testInfo.outputPath('expanded.png') });
    await (await revealCommand(root, 'help')).click();
    await expect(button.locator('path')).toHaveAttribute('d', restoreIcon);
    await expect(button).toHaveAccessibleName('Restore original size');
    await button.click();
    await expect(root).not.toHaveClass(/markian-fullscreen/);
    expect(await root.boundingBox()).toEqual(originalBounds);
    await expect(button).toHaveAccessibleName('Maximize');
    await expect(button.locator('path')).toHaveAttribute('d', originalIcon);
    await button.click();
    await button.focus();
    await page.keyboard.press('Escape');
    await expect(button).toHaveAccessibleName('Maximize');
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(button.locator('path')).toHaveAttribute('d', originalIcon);
    await expect(page.locator('.demo-secondary [data-command="fullscreen"]')).toHaveAccessibleName('Maximize');
  });
}

for (const mode of ['visual', 'raw']) test(`mobile fullscreen follows keyboard viewport (${mode})`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(mode => {
    editor.setMode(mode);
    const viewport = new EventTarget();
    Object.assign(viewport, { width: 390, height: 844, offsetTop: 0, offsetLeft: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
    window.keyboardViewport = viewport;
  }, mode);
  const root = page.locator('[data-markian]').first();
  const toolbar = root.locator('.markian-toolbar');
  await expect(toolbar).toHaveCSS('order', '0');
  expect(await toolbar.evaluate(element => element.getBoundingClientRect().bottom <= element.parentElement.querySelector('.markian-work').getBoundingClientRect().top)).toBe(true);
  await page.evaluate(async () => { await editor.execute('fullscreen'); editor.focus(); });
  await expect(toolbar).toHaveCSS('order', '3');
  await expect(root).toHaveCSS('height', '820px');
  const focused = await page.evaluate(() => { window.keyboardFocus = document.activeElement; return editor.get(); });
  await page.evaluate(() => {
    keyboardViewport.height = 230;
    keyboardViewport.dispatchEvent(new Event('resize'));
    keyboardViewport.offsetTop = 80;
    keyboardViewport.dispatchEvent(new Event('scroll'));
  });
  await expect(root).toHaveCSS('height', '206px');
  await expect(root).toHaveCSS('top', '92px');
  const bounds = await toolbar.boundingBox();
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(298);
  expect(await page.evaluate(() => document.activeElement === keyboardFocus)).toBe(true);
  expect(await page.evaluate(() => editor.get())).toBe(focused);
  await page.screenshot({ path: testInfo.outputPath('keyboard-open.png') });
  await page.evaluate(() => { keyboardViewport.height = 844; keyboardViewport.offsetTop = 0; keyboardViewport.dispatchEvent(new Event('resize')); });
  await expect(root).toHaveCSS('height', '820px');
  await page.keyboard.press('Escape');
  await expect(toolbar).toHaveCSS('order', '0');
  expect(await root.evaluate(element => element.style.getPropertyValue('--markian-viewport-height'))).toBe('');
  await page.evaluate(() => { keyboardViewport.height = 300; keyboardViewport.dispatchEvent(new Event('resize')); });
  expect(await root.evaluate(element => element.style.getPropertyValue('--markian-viewport-height'))).toBe('');
  await page.evaluate(async () => {
    await editor.execute('fullscreen');
    const element = editor.element;
    editor.destroy();
    keyboardViewport.dispatchEvent(new Event('scroll'));
    window.fullscreenCleanup = !element.classList.contains('markian-fullscreen') && !element.style.getPropertyValue('--markian-viewport-height');
  });
  expect(await page.evaluate(() => fullscreenCleanup)).toBe(true);
});

test('compact light/dark layout has bounded scroll areas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#theme').check();
  await expect(page.locator('header .brand-symbol')).toBeVisible();
  await expect(page.locator('header .workspace-label')).toBeVisible();
  await expect(page.locator('#snapshot')).toBeInViewport();
  expect(await page.locator('.demo-secondary h2').evaluate(element => getComputedStyle(element).color)).toBe('rgb(229, 236, 232)');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '.test-results/mobile-dark.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('#theme').uncheck();
  await page.screenshot({ path: '.test-results/desktop-light.png', fullPage: true });
});

test.afterEach(async ({ page }) => { expect(browserErrors.get(page)).toEqual([]); });

test('visual search crosses inline formatting and replace-all is one undo step', async ({ page }) => {
  const result = await page.evaluate(async () => {
    editor.set('one **two** three\n\none two three\n\n<!-- one two -->');
    let changes = 0;
    const unsubscribe = editor.on('change', () => changes++);
    const matches = editor.search({ query: 'one two', wholeWord: true });
    editor.selectSearch(0);
    editor.replaceSearch('replaced', true);
    const value = editor.get();
    const events = changes;
    await editor.execute('undo');
    unsubscribe();
    return { matches: matches.length, value, events, restored: editor.get() };
  });
  expect(result.matches).toBe(2);
  expect(result.value).toContain('<!-- one two -->');
  expect(result.value.match(/replaced/g)).toHaveLength(2);
  expect(result.events).toBe(1);
  expect(result.restored).toContain('**two**');
});

test('search stays in code draft, never replaces suspended sessions, and respects permissions', async ({ page }) => {
  await page.locator('.ProseMirror pre code').first().click();
  const result = await page.evaluate(async () => {
    await editor.execute('code:expand');
    editor.search({ query: 'hello' });
    editor.selectSearch(0);
    editor.replaceSearch('goodbye');
    const draft = editor.get();
    await editor.execute('help');
    editor.search({ query: 'goodbye' });
    editor.replaceSearch('wrong', true);
    const suspended = editor.get();
    editor.back();
    editor.setReadOnly(true);
    editor.search({ query: 'goodbye' });
    editor.replaceSearch('blocked', true);
    return { draft, suspended, readonly: editor.get() };
  });
  expect(result.draft).toContain('goodbye, world');
  expect(result.suspended).toBe(result.draft);
  expect(result.readonly).toBe(result.draft);
});

test('focus-bound search panel navigates and hides replace when locked', async ({ page }, testInfo) => {
  await page.evaluate(() => editor.set('Alpha alpha alphabet'));
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.press('Control+f');
  const panel = page.locator('.markian-search');
  await expect(panel.getByLabel('Find', { exact: true })).toBeFocused();
  for (const name of ['Replace match', 'Replace all']) {
    await expect(panel.getByRole('button', { name, exact: true }).locator('svg')).toHaveAttribute('viewBox', '0 0 16 16');
  }
  const paths = await panel.locator('button[aria-label^="Replace"] svg path').evaluateAll(elements => elements.map(element => element.getAttribute('d')));
  expect(new Set(paths).size).toBe(2);
  await panel.screenshot({ path: testInfo.outputPath('replace-codicons.png') });
  await panel.getByLabel('Find', { exact: true }).fill('alpha');
  await panel.getByLabel('Whole word').check();
  await expect(panel.locator('output')).toHaveText('1 / 2');
  await panel.getByRole('button', { name: 'Next match', exact: true }).click();
  await expect(panel.locator('output')).toHaveText('2 / 2');
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(panel.getByLabel('Replace', { exact: true })).toBeHidden();
  await panel.getByLabel('Find', { exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

for (const { view, width } of [{ view: 'visual', width: 1440 }, { view: 'raw', width: 390 }]) test(`search rows follow tab order and fade during editing (${view}, ${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(async ({ view, width }) => {
    editor.set('alpha beta alpha beta alpha\n\n' + Array(12).fill('Editing text.').join('\n\n'));
    editor.setTheme(width === 390 ? 'dark' : 'light');
    if (view === 'raw') editor.setMode('raw');
    await editor.execute('search');
  }, { view, width });
  const root = page.locator('[data-markian]').first();
  const panel = root.locator('.markian-search');
  const popup = root.locator('.markian-popup[data-anchor-command="search"]');
  const query = panel.getByLabel('Find', { exact: true });
  const replacement = panel.getByLabel('Replace', { exact: true });
  const next = panel.getByRole('button', { name: 'Next match', exact: true });
  const previous = panel.getByRole('button', { name: 'Previous match', exact: true });
  const replace = panel.getByRole('button', { name: 'Replace match', exact: true });
  const replaceAll = panel.getByRole('button', { name: 'Replace all', exact: true });
  await query.fill('alpha');
  await expect(popup).toHaveCSS('opacity', '1');
  for (const row of [[query, next, previous], [replacement, replace, replaceAll]]) {
    const [input, first, second] = await Promise.all(row.map(control => control.boundingBox()));
    expect(first.x).toBeGreaterThanOrEqual(input.x + input.width);
    expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
    expect(Math.abs(first.y + first.height - input.y - input.height)).toBeLessThan(2);
    expect(Math.abs(second.y + second.height - input.y - input.height)).toBeLessThan(2);
  }
  expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await query.press('Tab');
  await expect(next).toBeFocused();
  await next.press('Enter');
  await expect(panel.locator('output')).toHaveText('2 / 3');
  await next.press('Tab');
  await expect(previous).toBeFocused();
  await previous.press('Enter');
  await expect(panel.locator('output')).toHaveText('1 / 3');
  await previous.press('Tab');
  await expect(replacement).toBeFocused();
  await replacement.fill('gamma');
  await replacement.press('Tab');
  await expect(replace).toBeFocused();
  await replace.press('Enter');
  expect((await page.evaluate(() => editor.get())).match(/gamma/g)).toHaveLength(1);
  await replace.press('Tab');
  await expect(replaceAll).toBeFocused();
  await replaceAll.press('Enter');
  expect((await page.evaluate(() => editor.get())).match(/gamma/g)).toHaveLength(3);
  expect(await page.evaluate(() => editor.get())).not.toContain('alpha');
  for (const control of [panel.getByLabel('Match case'), panel.getByLabel('Whole word'), panel.getByRole('button', { name: 'Close search', exact: true })]) {
    await page.keyboard.press('Tab');
    await expect(control).toBeFocused();
    await expect(popup).toHaveCSS('opacity', '1');
  }
  const lastLine = root.locator(view === 'raw' ? '.cm-line' : '.ProseMirror p').last();
  await lastLine.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' edited');
  await page.mouse.move(0, 0);
  await expect(panel).toBeVisible();
  await expect(popup).toHaveCSS('opacity', '0.7');
  expect(await page.evaluate(() => editor.get())).toContain('Editing text. edited');
  await next.hover();
  await expect(popup).toHaveCSS('opacity', '1');
  await expect(root.locator(view === 'raw' ? '.cm-content' : '.ProseMirror')).toBeFocused();
  await page.mouse.move(0, 0);
  await expect(popup).toHaveCSS('opacity', '0.7');
  await query.focus();
  await expect(popup).toHaveCSS('opacity', '1');
  await lastLine.click();
  await page.mouse.move(0, 0);
  await expect(popup).toHaveCSS('opacity', '0.7');
  await next.click();
  await expect(query).toBeFocused();
  await page.mouse.move(0, 0);
  await expect(popup).toHaveCSS('opacity', '1');
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(replacement).toBeHidden();
  await expect(replace).toBeHidden();
  await expect(replaceAll).toBeHidden();
  await query.press('Tab');
  await expect(next).toBeFocused();
  await next.press('Tab');
  await expect(previous).toBeFocused();
  await previous.press('Tab');
  await expect(panel.getByLabel('Match case')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  expect(browserErrors.get(page)).toEqual([]);
});

for (const view of ['visual', 'raw', 'preview']) for (const theme of ['light', 'dark']) test(`search selects the current visible hit (${view}, ${theme})`, async ({ page }) => {
  await page.evaluate(async ({ view, theme }) => {
    editor.set(view === 'raw' ? 'one two here, one two there, one two end.' : 'one **two** here, one two there, one two end.');
    editor.setTheme(theme);
    if (view === 'raw') editor.setMode('raw');
    if (view === 'preview') await editor.execute('preview');
    if (theme === 'dark') editor.setReadOnly(true);
    window.searchChanges = 0;
    editor.on('change', () => window.searchChanges++);
    await editor.execute('search');
  }, { view, theme });
  const root = page.locator('[data-markian]').first();
  const panel = root.locator('.markian-search');
  const query = panel.getByLabel('Find', { exact: true });
  const matches = root.locator('.markian-match');
  const current = root.locator('.markian-match-current');
  const surface = root.locator(view === 'raw' ? '.markian-source .cm-scroller' : view === 'preview' ? '.markian-view' : '.markian-visual');
  const original = await page.evaluate(() => editor.get());
  const selectionColors = await root.evaluate(element => {
    const probe = element.ownerDocument.createElement('span');
    probe.style.cssText = 'background: Highlight; color: HighlightText';
    element.append(probe);
    const style = getComputedStyle(probe);
    const colors = { background: style.backgroundColor, text: style.color };
    probe.remove();
    return colors;
  });
  const assertCurrent = async index => {
    await expect(panel.locator('output')).toHaveText(`${index + 1} / 3`);
    const expected = [0, 1, 2].flatMap(match => Array(view !== 'raw' && match === 0 ? 2 : 1).fill(match === index));
    await expect.poll(() => matches.evaluateAll(elements => elements.map(element => element.matches('.markian-match-current')))).toEqual(expected);
    expect(await current.allTextContents()).toEqual(view !== 'raw' && index === 0 ? ['one ', 'two'] : ['one two']);
    await expect(current.first()).toHaveCSS('background-color', selectionColors.background);
    await expect(current.first()).toHaveCSS('color', selectionColors.text);
    const other = root.locator('.markian-match:not(.markian-match-current)');
    await expect(other.first()).toHaveCSS('background-color', 'rgb(255, 226, 149)');
    await expect(query).toBeFocused();
  };
  await query.fill('one two');
  await assertCurrent(0);
  const scroll = await surface.evaluate(element => ({ page: scrollY, top: element.scrollTop }));
  await panel.getByRole('button', { name: 'Next match', exact: true }).click();
  await assertCurrent(1);
  await panel.getByRole('button', { name: 'Next match', exact: true }).click();
  await assertCurrent(2);
  await query.press('Enter');
  await assertCurrent(0);
  await query.press('Shift+Enter');
  await assertCurrent(2);
  await panel.getByRole('button', { name: 'Previous match', exact: true }).click();
  await assertCurrent(1);
  expect(await surface.evaluate(element => ({ page: scrollY, top: element.scrollTop }))).toEqual(scroll);
  await query.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(matches).toHaveCount(0);
  if (view !== 'preview' && !(await page.evaluate(() => editor.readOnly))) {
    expect(await page.evaluate(() => getSelection().toString())).toBe('one two');
  }
  await page.evaluate(() => editor.execute('search'));
  await query.fill('not present');
  await expect(panel.locator('output')).toHaveText('0 / 0');
  await expect(current).toHaveCount(0);
  await query.fill('one two');
  await assertCurrent(0);
  await query.fill('');
  await expect(matches).toHaveCount(0);
  expect(await page.evaluate(() => editor.get())).toBe(original);
  expect(await page.evaluate(() => window.searchChanges)).toBe(0);
  await expect(page.locator('[data-markian]').nth(1).locator('.markian-match-current')).toHaveCount(0);
  expect(browserErrors.get(page)).toEqual([]);
});

for (const { view, readOnly, width } of [
  { view: 'visual', readOnly: false, width: 1440 },
  { view: 'visual', readOnly: true, width: 390 },
  { view: 'raw', readOnly: false, width: 1440 },
  { view: 'preview', readOnly: false, width: 390 },
]) test(`search navigation scrolls the active surface (${view}, ${readOnly ? 'locked' : 'editable'}, ${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  await page.evaluate(async ({ view, readOnly }) => {
    document.querySelector('.demo-main').style.height = '400px';
    editor.set('Needle start\n\n' + Array(60).fill('Filler paragraph.').join('\n\n') + '\n\nNeedle end');
    editor.setTheme('dark');
    if (view === 'raw') editor.setMode('raw');
    if (view === 'preview') await editor.execute('preview');
    editor.setReadOnly(readOnly);
    await editor.execute('search');
  }, { view, readOnly });
  const root = page.locator('[data-markian]').first();
  const panel = root.locator('.markian-search');
  const query = panel.getByLabel('Find', { exact: true });
  const surface = root.locator(view === 'raw' ? '.markian-source .cm-scroller' : view === 'preview' ? '.markian-view' : '.markian-visual');
  await query.fill('Needle');
  await expect(panel.locator('output')).toHaveText('1 / 2');
  const hostScroll = await page.evaluate(() => ({ x: scrollX, y: scrollY }));
  const secondaryScroll = await page.locator('[data-markian]').nth(1).locator('.markian-visual').evaluate(element => element.scrollTop);
  const visibleMatch = async end => {
    const target = view === 'raw'
      ? surface.locator('.cm-line').filter({ hasText: end ? 'Needle end' : 'Needle start' })
      : surface.locator('.markian-match').nth(end ? 1 : 0);
    await expect.poll(async () => {
      const bounds = await surface.boundingBox();
      const match = await target.boundingBox();
      return !!bounds && !!match && match.y >= bounds.y && match.y + match.height <= bounds.y + bounds.height;
    }).toBe(true);
  };
  await panel.getByRole('button', { name: 'Next match', exact: true }).click();
  await expect(panel.locator('output')).toHaveText('2 / 2');
  await expect.poll(() => surface.evaluate(element => element.scrollTop)).toBeGreaterThan(500);
  await visibleMatch(true);
  await panel.getByRole('button', { name: 'Previous match', exact: true }).click();
  await expect(panel.locator('output')).toHaveText('1 / 2');
  await visibleMatch(false);
  await query.focus();
  await query.press('Shift+Enter');
  await expect(panel.locator('output')).toHaveText('2 / 2');
  await visibleMatch(true);
  await expect(query).toBeFocused();
  await query.press('Enter');
  await expect(panel.locator('output')).toHaveText('1 / 2');
  await visibleMatch(false);
  await expect(query).toBeFocused();
  expect(await page.evaluate(() => ({ x: scrollX, y: scrollY }))).toEqual(hostScroll);
  expect(await page.locator('[data-markian]').nth(1).locator('.markian-visual').evaluate(element => element.scrollTop)).toBe(secondaryScroll);
  expect(browserErrors.get(page)).toEqual([]);
});

for (const command of ['table:row-after', 'table:row-before']) test(`table row insertion preserves scrolled content (${command})`, async ({ page }) => {
  await page.evaluate(() => editor.set(Array.from({ length: 60 }, (_, index) => `Paragraph ${index}`).join('\n\n')
    + '\n\n| A | B |\n| --- | --- |\n'
    + Array.from({ length: 80 }, (_, index) => `| Row ${index} | Value |`).join('\n') + '\n\nAfter'));
  const root = page.locator('[data-markian]').first();
  const table = root.locator('.ProseMirror table');
  await table.locator('tr').nth(60).locator('td').first().click();
  const scroller = root.locator('.markian-visual');
  let before = await scroller.evaluate(element => {
    window.tableScrollSamples = [element.scrollTop];
    const scrollTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    Object.defineProperty(element, 'scrollTop', {
      configurable: true,
      get() { return scrollTop.get.call(this); },
      set(value) {
        window.tableScrollSamples.push(scrollTop.get.call(this), value);
        scrollTop.set.call(this, value);
      },
    });
    element.addEventListener('scroll', () => window.tableScrollSamples.push(element.scrollTop));
    window.tableScrollFrames = [];
    window.sampleTableScroll = true;
    const sample = () => {
      window.tableScrollFrames.push(element.scrollTop);
      if (window.sampleTableScroll) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    return element.scrollTop;
  });
  expect(before).toBeGreaterThan(500);
  if (command === 'table:row-after') await root.locator('.markian-table-actions [data-command="table:row-after"]').click();
  else await (await revealCommand(root, command)).click();
  await expect(table.locator('tr')).toHaveCount(82);
  expect(await scroller.evaluate(element => element.scrollTop)).toBeCloseTo(before, 0);
  expect(await page.evaluate(() => Math.min(...window.tableScrollSamples, ...window.tableScrollFrames))).toBeGreaterThanOrEqual(before - 1);
  await root.locator('.ProseMirror > p').nth(30).click();
  before = await scroller.evaluate(element => {
    window.tableScrollSamples = [element.scrollTop];
    window.tableScrollFrames = [];
    return element.scrollTop;
  });
  await page.keyboard.press('Enter');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const samples = await page.evaluate(() => {
    window.sampleTableScroll = false;
    delete editor.element.querySelector('.markian-visual').scrollTop;
    return [...window.tableScrollSamples, ...window.tableScrollFrames];
  });
  expect(Math.min(...samples)).toBeGreaterThanOrEqual(before - 1);
  expect(await scroller.evaluate(element => element.scrollTop)).toBeCloseTo(before, 0);
  await expect(table.getByText('Row 59', { exact: true })).toHaveCount(1);
  await page.evaluate(() => editor.execute('undo'));
  await page.evaluate(() => editor.execute('undo'));
  await expect(table.locator('tr')).toHaveCount(81);
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) test(`focused table grips reorder without layout jumps (${theme}, ${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  const markdown = 'Before\n\n| A | B | C |\n| :--- | :---: | ---: |\n| One | Two | Three |\n| Four | Five | Six |\n\nAfter';
  await page.evaluate(({ theme, markdown }) => {
    editor.setTheme(theme);
    editor.set(markdown);
    if (editor.element.classList.contains('markian-outline-open')) editor.execute('outline');
  }, { theme, markdown });
  const root = page.locator('[data-markian]').first();
  const table = root.locator('.ProseMirror table');
  const rowGrip = root.locator('[data-table-grip="row"]');
  const columnGrip = root.locator('[data-table-grip="column"]');
  await root.locator('.ProseMirror > p').first().click();
  await table.hover();
  await expect(rowGrip).toBeHidden();
  const before = await table.boundingBox();
  const scroll = await root.locator('.markian-visual').evaluate(element => ({ top: element.scrollTop, left: element.scrollLeft, height: element.scrollHeight, width: element.scrollWidth }));
  await table.locator('td').first().click();
  await expect(rowGrip).toBeVisible();
  await expect(columnGrip).toBeVisible();
  await root.screenshot({ path: `.test-results/table-grips-${theme}-${width}.png` });
  expect(await table.boundingBox()).toEqual(before);
  expect(await root.locator('.markian-visual').evaluate(element => ({ top: element.scrollTop, left: element.scrollLeft, height: element.scrollHeight, width: element.scrollWidth }))).toEqual(scroll);
  await expect(page.locator('[data-markian]').nth(1).locator('.markian-table-controls')).toBeHidden();
  await rowGrip.click();
  await expect(table.locator('.selectedCell')).toHaveCount(3);

  const drag = async (grip, target, axis, after) => {
    const handle = await grip.boundingBox();
    const cell = await target.boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(axis === 'row' ? cell.x + cell.width / 2 : cell.x + (after ? cell.width - 2 : 2),
      axis === 'row' ? cell.y + (after ? cell.height - 2 : 2) : cell.y + cell.height / 2, { steps: 8 });
    await expect(root.locator('.markian-table-drop')).toBeVisible();
    await page.mouse.up();
    await expect(root.locator('.markian-table-drop')).toBeHidden();
  };
  await table.locator('td').first().click();
  await drag(rowGrip, table.locator('tr').last().locator('td').first(), 'row', true);
  expect(await table.locator('tr').last().locator('td').allTextContents()).toEqual(['One', 'Two', 'Three']);
  await page.evaluate(() => editor.execute('undo'));
  expect(equivalentMarkdown(await page.evaluate(() => editor.get()), markdown)).toBe(true);
  await table.locator('td').first().click();
  await drag(columnGrip, table.locator('th').last(), 'column', true);
  expect(await table.locator('th').allTextContents()).toEqual(['B', 'C', 'A']);
  expect(await table.locator('tr').nth(1).locator('td').allTextContents()).toEqual(['Two', 'Three', 'One']);
  expect(equivalentMarkdown(await page.evaluate(() => editor.get()),
    'Before\n\n| B | C | A |\n| :---: | ---: | :--- |\n| Two | Three | One |\n| Five | Six | Four |\n\nAfter')).toBe(true);
  await page.evaluate(() => editor.execute('undo'));
  expect(equivalentMarkdown(await page.evaluate(() => editor.get()), markdown)).toBe(true);
  await table.locator('td').first().click();
  await rowGrip.focus();
  await page.keyboard.press('Alt+ArrowUp');
  expect(await table.locator('th').allTextContents()).toEqual(['One', 'Two', 'Three']);
  await page.evaluate(() => editor.execute('undo'));
  expect(equivalentMarkdown(await page.evaluate(() => editor.get()), markdown)).toBe(true);
  await root.locator('.ProseMirror > p').last().click();
  await expect(rowGrip).toBeHidden();
  await table.locator('td').first().click();
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(rowGrip).toBeHidden();
  await page.evaluate(() => { editor.setReadOnly(false); editor.setDisabled(true); });
  await expect(columnGrip).toBeHidden();
  await page.evaluate(() => editor.setDisabled(false));
  await table.locator('td').first().click();
  await page.locator('[data-markian]').nth(1).locator('.ProseMirror').click();
  await expect(rowGrip).toBeHidden();
  expect(browserErrors.get(page)).toEqual([]);
});

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) test(`table cell edge panels attach, edit and undo (${theme}, ${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  const markdown = 'Before\n\n| A | B | C |\n| --- | --- | --- |\n| One | Two | Three |\n| Four | Five | Six |\n\nAfter';
  await page.evaluate(({ theme, markdown }) => {
    editor.setTheme(theme);
    editor.set(markdown);
    if (editor.element.classList.contains('markian-outline-open')) editor.execute('outline');
  }, { theme, markdown });
  const root = page.locator('[data-markian]').first();
  const table = root.locator('.ProseMirror table');
  const cell = table.locator('td').first();
  const rows = root.locator('[data-table-actions="row"]');
  const columns = root.locator('[data-table-actions="column"]');
  await root.locator('.ProseMirror > p').first().click();
  await cell.hover();
  await expect(rows).toBeHidden();
  const before = await table.boundingBox();
  await cell.click();
  await expect(rows).toBeVisible();
  await expect(columns).toBeVisible();
  const borderColor = await cell.evaluate(element => getComputedStyle(element).borderLeftColor);
  for (const control of [rows, columns, root.locator('[data-table-grip="row"]'), root.locator('[data-table-grip="column"]')]) {
    await expect(control).toHaveCSS('background-color', borderColor);
  }
  const bounds = await cell.boundingBox();
  const bottom = await rows.boundingBox();
  const right = await columns.boundingBox();
  expect(bottom.y).toBeCloseTo(bounds.y + bounds.height - 1, 0);
  expect(bottom.x + bottom.width / 2).toBeCloseTo(bounds.x + bounds.width / 2, 0);
  expect(right.x).toBeCloseTo(bounds.x + bounds.width - 1, 0);
  expect(right.y + right.height / 2).toBeCloseTo(bounds.y + bounds.height / 2, 0);
  expect(await table.boundingBox()).toEqual(before);
  await expect(root.locator('.markian-floating')).toBeHidden();
  await expect(page.locator('[data-markian]').nth(1).locator('.markian-table-controls')).toBeHidden();
  await root.screenshot({ path: `.test-results/table-edge-panels-${theme}-${width}.png` });
  const undo = async () => {
    await page.evaluate(() => editor.execute('undo'));
    expect(equivalentMarkdown(await page.evaluate(() => editor.get()), markdown)).toBe(true);
    await cell.click();
  };
  await rows.getByRole('button', { name: 'Insert row below', exact: true }).click();
  await expect(table.locator('tr')).toHaveCount(4);
  expect(await table.locator('tr').nth(2).locator('td').allTextContents()).toEqual(['', '', '']);
  await undo();
  await columns.getByRole('button', { name: 'Insert column right', exact: true }).click();
  expect(await table.locator('tr').nth(1).locator('td').allTextContents()).toEqual(['One', '', 'Two', 'Three']);
  await undo();
  await rows.getByRole('button', { name: 'Delete row', exact: true }).focus();
  await page.keyboard.press('Enter');
  expect(await table.locator('tr').nth(1).locator('td').allTextContents()).toEqual(['Four', 'Five', 'Six']);
  await undo();
  await columns.getByRole('button', { name: 'Delete column', exact: true }).click();
  expect(await table.locator('th').allTextContents()).toEqual(['B', 'C']);
  await undo();
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(rows).toBeHidden();
  await expect(columns).toBeHidden();
  expect(browserErrors.get(page)).toEqual([]);
});

for (const axis of ['row', 'column']) for (const backward of [false, true]) test(`table ${axis} groups drag and delete together (${backward ? 'backward' : 'forward'} selection)`, async ({ page }) => {
  if (backward) await page.setViewportSize({ width: 390, height: 1000 });
  const markdown = '| H0 | H1 | H2 | H3 |\n| :--- | ---: | :---: | --- |\n'
    + Array.from({ length: 4 }, (_, row) => `| **R${row + 1}C0** | R${row + 1}C1 | R${row + 1}C2 | R${row + 1}C3 |`).join('\n');
  await page.evaluate(({ markdown, backward }) => {
    editor.setTheme(backward ? 'dark' : 'light');
    editor.set(markdown);
    if (editor.element.classList.contains('markian-outline-open')) editor.execute('outline');
  }, { markdown, backward });
  const root = page.locator('[data-markian]').first();
  const table = root.locator('.ProseMirror table');
  const grip = root.locator(`[data-table-grip="${axis}"]`);
  const row = axis === 'row';
  const first = row ? table.locator('tr').nth(1).locator('td').first() : table.locator('th').nth(1);
  const last = row ? table.locator('tr').nth(2).locator('td').last() : table.locator('tr').last().locator('td').nth(2);
  await (backward ? last : first).click();
  await (backward ? first : last).click({ modifiers: ['Shift'] });
  const count = row ? 8 : 10;
  await expect(table.locator('.selectedCell')).toHaveCount(count);
  await expect(root.locator('.markian-table-controls button:visible')).toHaveCount(2);
  await grip.click();
  await expect(table.locator('.selectedCell')).toHaveCount(count);
  const initialBounds = await table.boundingBox();
  const drag = async (target, after) => {
    const handle = await grip.boundingBox();
    const cell = await target.boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(row ? cell.x + cell.width / 2 : cell.x + (after ? cell.width - 2 : 2),
      row ? cell.y + (after ? cell.height - 2 : 2) : cell.y + cell.height / 2, { steps: 6 });
    await expect(root.locator('.markian-table-drop')).toBeVisible();
    await page.mouse.up();
    await expect(table.locator('.selectedCell')).toHaveCount(count);
  };
  await drag(row ? table.locator('tr').nth(1).locator('td').first() : table.locator('th').nth(1), true);
  expect(await page.evaluate(() => editor.get())).toBe(markdown);
  await drag(table.locator('th').first(), false);
  const values = () => row ? table.locator('tr').locator('th:first-child, td:first-child').allTextContents() : table.locator('th').allTextContents();
  expect(await values()).toEqual(row ? ['R1C0', 'R2C0', 'H0', 'R3C0', 'R4C0'] : ['H1', 'H2', 'H0', 'H3']);
  expect(await table.boundingBox()).toEqual(initialBounds);
  await drag(row ? table.locator('tr').last().locator('td').first() : table.locator('th').last(), true);
  expect(await values()).toEqual(row ? ['H0', 'R3C0', 'R4C0', 'R1C0', 'R2C0'] : ['H0', 'H3', 'H1', 'H2']);
  await root.locator(`.markian-table-actions [data-command="table:delete-${axis}"]`).click();
  await expect(table.locator('tr')).toHaveCount(row ? 3 : 5);
  await expect(table.locator('th')).toHaveCount(row ? 4 : 2);
  await page.evaluate(() => editor.execute('undo'));
  await expect(table.locator('.selectedCell')).toHaveCount(count);
  await page.evaluate(() => editor.execute('undo'));
  expect(await values()).toEqual(row ? ['R1C0', 'R2C0', 'H0', 'R3C0', 'R4C0'] : ['H1', 'H2', 'H0', 'H3']);
  await page.evaluate(() => editor.execute('undo'));
  expect(equivalentMarkdown(await page.evaluate(() => editor.get()), markdown)).toBe(true);
  await grip.focus();
  await page.keyboard.press(row ? 'Alt+ArrowUp' : 'Alt+ArrowLeft');
  expect(await values()).toEqual(row ? ['R1C0', 'R2C0', 'H0', 'R3C0', 'R4C0'] : ['H1', 'H2', 'H0', 'H3']);
  await expect(table.locator('.selectedCell')).toHaveCount(count);
  await page.evaluate(() => editor.execute('undo'));
  expect(equivalentMarkdown(await page.evaluate(() => editor.get()), markdown)).toBe(true);
  expect(browserErrors.get(page)).toEqual([]);
});

test('table grips track scrolling and cancel obsolete drags', async ({ page }) => {
  await page.evaluate(() => {
    editor.set('| A | B | C |\n| --- | --- | --- |\n' + Array.from({ length: 60 }, (_, row) => `| Row ${row} | Value | End |`).join('\n'));
  });
  const root = page.locator('[data-markian]').first();
  const table = root.locator('.ProseMirror table');
  const pane = root.locator('.markian-visual');
  const rowGrip = root.locator('[data-table-grip="row"]');
  const columnGrip = root.locator('[data-table-grip="column"]');
  const cell = table.locator('tr').nth(30).locator('td').first();
  await cell.click();
  await expect(rowGrip).toBeVisible();
  const scroll = await pane.evaluate(element => element.scrollTop);
  const box = await cell.boundingBox();
  const handle = await rowGrip.boundingBox();
  expect(Math.abs(handle.y + handle.height / 2 - box.y - box.height / 2)).toBeLessThan(1);
  const column = await columnGrip.boundingBox();
  const viewport = await pane.boundingBox();
  expect(column.y).toBeGreaterThanOrEqual(viewport.y);
  expect(column.y).toBeLessThan(viewport.y + 4);
  const original = await page.evaluate(() => editor.get());
  const startDrag = async () => {
    const handle = await rowGrip.boundingBox();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
    await page.mouse.down();
    await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height + 35, { steps: 5 });
    await expect(root.locator('.markian-table-drop')).toBeVisible();
  };
  await startDrag();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await page.evaluate(() => editor.get())).toBe(original);
  expect(await pane.evaluate(element => element.scrollTop)).toBe(scroll);
  await startDrag();
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(root.locator('.markian-table-drop')).toBeHidden();
  await page.mouse.up();
  expect(await page.evaluate(() => editor.get())).toBe(original);
  await page.evaluate(() => editor.setReadOnly(false));
  await cell.click();
  await startDrag();
  await page.evaluate(() => editor.set('Replacement'));
  await page.mouse.up();
  await expect(rowGrip).toBeHidden();
  expect(await page.evaluate(() => editor.get())).toBe('Replacement');
  await page.evaluate(() => { editor.set('| A | B |\n| --- | --- |\n| One | Two |'); });
  await table.locator('th').first().click();
  await expect(columnGrip).toBeVisible();
  await page.evaluate(() => editor.setMode('raw'));
  await expect(columnGrip).toBeHidden();
  expect(browserErrors.get(page)).toEqual([]);
});

test('table row and column commands preserve GFM and undo', async ({ page }) => {
  await page.evaluate(async () => { editor.set('Start'); await editor.execute('table:insert', { rows: 3, columns: 2 }); });
  const table = page.locator('.ProseMirror table').first();
  await expect(table.locator('tr')).toHaveCount(3);
  await expect(table.locator('td').first()).toHaveCSS('padding-top', '4px');
  await expect(table.locator('td').first()).toHaveCSS('padding-left', '8px');
  await expect(table.locator('td p').first()).toHaveCSS('margin-bottom', '0px');
  await table.locator('td').first().click();
  await page.evaluate(() => editor.execute('table:row-after'));
  await expect(table.locator('tr')).toHaveCount(4);
  await page.evaluate(() => editor.execute('table:column-after'));
  await expect(table.locator('tr').first().locator('th')).toHaveCount(3);
  const markdown = await page.evaluate(() => { editor.setMode('raw'); return editor.get(); });
  await page.evaluate(() => editor.setMode('visual'));
  expect(equivalentMarkdown(markdown, await page.evaluate(() => editor.get()))).toBe(true);
  await page.evaluate(() => editor.execute('undo'));
  await expect(table.locator('tr').first().locator('th')).toHaveCount(2);
});

test('Markdown paste integrates inline formatting at the selection with one change and undo', async ({ page }) => {
  await page.evaluate(() => {
    editor.set('Before replace after');
    window.pasteChanges = 0;
    editor.on('change', () => { window.pasteChanges++; });
  });
  const prose = page.locator('.ProseMirror').first();
  await prose.locator('p').evaluate(element => {
    element.closest('[contenteditable]').focus();
    window.getSelection().setBaseAndExtent(element.firstChild, 7, element.firstChild, 14);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await prose.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', '**bold** and *italic* with `code`');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(prose.locator(':scope > p')).toHaveCount(1);
  await expect(prose.locator('strong')).toHaveText('bold');
  await expect(prose.locator('em')).toHaveText('italic');
  await expect(prose.locator('code')).toHaveText('code');
  expect(equivalentMarkdown(await page.evaluate(() => editor.get()), 'Before **bold** and *italic* with `code` after')).toBe(true);
  expect(await page.evaluate(() => window.pasteChanges)).toBe(1);
  expect(await page.evaluate(() => secondary.get())).not.toContain('bold');
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe('Before replace after');
  await page.evaluate(() => editor.execute('redo'));
  await expect(prose.locator('strong')).toHaveText('bold');
  expect(browserErrors.get(page)).toEqual([]);
});

test('Markdown paste inserts document blocks without escaping and preserves surrounding content', async ({ page }) => {
  const markdown = '# Pasted heading\r\n\r\n- first\r\n- **second**\r\n\r\n> quoted\r\n\r\n```text\r\n*literal*\r\n```\r\n\r\n| A | B |\r\n| --- | --- |\r\n| one | two |';
  await page.evaluate(() => editor.set('Before\n\nreplace\n\nAfter'));
  const prose = page.locator('.ProseMirror').first();
  await prose.locator(':scope > p').nth(1).evaluate(element => {
    element.closest('[contenteditable]').focus();
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await prose.evaluate((element, markdown) => {
    const data = new DataTransfer();
    data.setData('text/plain', markdown);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, markdown);
  await expect(prose.locator('h1')).toHaveText('Pasted heading');
  await expect(prose.locator('li')).toHaveCount(2);
  await expect(prose.locator('blockquote')).toHaveText('quoted');
  await expect(prose.locator('pre code')).toHaveText('*literal*');
  await expect(prose.locator('table tr')).toHaveCount(2);
  expect(equivalentMarkdown(await page.evaluate(() => editor.get()), `Before\n\n${markdown}\n\nAfter`)).toBe(true);
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe('Before\n\nreplace\n\nAfter');
});

test('Markdown paste stays literal in code blocks and is blocked by editor permissions', async ({ page }) => {
  const markdown = '# Heading\n\n**bold**\n- item\nliteral\ttab';
  await page.evaluate(() => editor.set('```text\nprefix\n```'));
  const prose = page.locator('.ProseMirror').first();
  await prose.locator('pre code').evaluate(element => {
    element.closest('[contenteditable]').focus();
    window.getSelection().collapse(element.firstChild, element.textContent.length);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const paste = () => prose.evaluate((element, markdown) => {
    const data = new DataTransfer();
    data.setData('text/plain', markdown);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, markdown);
  await paste();
  expect(await prose.locator('pre code').textContent()).toBe('prefix# Heading\n\n**bold**\n- item\nliteral tab');
  await expect(prose.locator('h1, strong, li, table')).toHaveCount(0);
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toBe('```text\nprefix\n```');
  for (const permission of ['setReadOnly', 'setDisabled']) {
    await page.evaluate(permission => { editor.set('Unchanged'); editor[permission](true); }, permission);
    await paste();
    expect(await page.evaluate(() => editor.get())).toBe('Unchanged');
    await page.evaluate(permission => editor[permission](false), permission);
  }
});

test('Markdown paste rejects unsupported or unsafe content without changing the selection', async ({ page }) => {
  await page.evaluate(() => {
    editor.set('Keep this');
    window.pasteErrors = [];
    editor.on('error', event => pasteErrors.push(event.error.message));
  });
  const prose = page.locator('.ProseMirror').first();
  await prose.click();
  await page.keyboard.press('ControlOrMeta+a');
  for (const markdown of ['---\ntitle: metadata\n---\n\nBody', '[unsafe](javascript:alert%281%29)']) {
    await prose.evaluate((element, markdown) => {
      const data = new DataTransfer();
      data.setData('text/plain', markdown);
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    }, markdown);
    expect(await page.evaluate(() => editor.get())).toBe('Keep this');
  }
  expect(await page.evaluate(() => pasteErrors)).toHaveLength(2);
  expect(browserErrors.get(page)).toEqual([]);
});

test('Markdown paste does not reinterpret rich HTML clipboard text', async ({ page }) => {
  await page.evaluate(() => editor.set(''));
  const prose = page.locator('.ProseMirror').first();
  await prose.click();
  await prose.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', '**literal** and formatted');
    data.setData('text/html', '<p>**literal** and <em>formatted</em></p>');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(prose.locator('strong')).toHaveCount(0);
  await expect(prose.locator('em')).toHaveText('formatted');
  await expect(prose.locator('p')).toHaveText('**literal** and formatted');
  await page.evaluate(() => editor.set(''));
  await prose.click();
  await page.keyboard.down('Shift');
  await prose.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', '**literal**');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await page.keyboard.up('Shift');
  await expect(prose.locator('strong')).toHaveCount(0);
  await expect(prose.locator('p')).toHaveText('**literal**');
});

test('spreadsheet text fills and grows a table from the selected cell with undo', async ({ page }) => {
  await page.evaluate(() => editor.set('| A | B |\n| --- | --- |\n| old | keep |'));
  const table = page.locator('.ProseMirror table').first();
  const initial = await page.evaluate(() => editor.get());
  await table.locator('td p').first().evaluate(element => {
    element.closest('[contenteditable]').focus();
    window.getSelection().collapse(element, 0);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await table.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', '001\t"two\tparts"\t"say ""hi"""\r\nnext\t\tend\r\n');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(table.locator('tr')).toHaveCount(3);
  await expect(table.locator('tr').first().locator('th')).toHaveCount(3);
  expect(await table.locator('tr').nth(1).locator('td').allTextContents()).toEqual(['001', 'two\tparts', 'say "hi"']);
  expect(await table.locator('tr').nth(2).locator('td').allTextContents()).toEqual(['next', '', 'end']);
  const markdown = await page.evaluate(() => editor.get());
  await page.evaluate(() => editor.setMode('raw'));
  await page.evaluate(() => editor.setMode('visual'));
  expect(equivalentMarkdown(markdown, await page.evaluate(() => editor.get()))).toBe(true);
  await page.evaluate(() => editor.execute('undo'));
  expect(equivalentMarkdown(initial, await page.evaluate(() => editor.get()))).toBe(true);
});

for (const direction of ['forward', 'backward', 'diagonal']) test(`spreadsheet paste replaces a selected body range ${direction} without changing neighboring cells`, async ({ page }) => {
  await page.evaluate(() => {
    const rows = ['| Keep | A | B | C | D |', '| --- | --- | --- | --- | --- |'];
    for (let row = 1; row <= 5; row++) rows.push(`| Keep ${row} | old A${row} | old B${row} | old C${row} | old D${row} |`);
    editor.set('Before\n\n' + rows.join('\n') + '\n\nAfter');
  });
  const table = page.locator('.ProseMirror table').first();
  const initial = await page.evaluate(() => editor.get());
  const first = table.locator('tr').nth(direction === 'backward' ? 4 : 1).locator('td').nth(direction === 'forward' ? 1 : 4);
  const last = table.locator('tr').nth(direction === 'backward' ? 1 : 4).locator('td').nth(direction === 'forward' ? 4 : 1);
  await first.click({ position: { x: 8, y: 8 } });
  await last.click({ modifiers: ['Shift'], position: { x: 8, y: 8 } });
  await expect(table.locator('.selectedCell')).toHaveCount(16);
  for (const prefix of ['New', 'Again']) {
    await table.evaluate(async (element, { prefix, direction }) => {
      const rows = Array.from({ length: 4 }, (_, row) => ['A', 'B', 'C', 'D'].map(column => `${prefix} ${column}${row + 1}`));
      const data = new DataTransfer();
      if (direction !== 'backward') data.setData('text/plain', rows.map(row => row.join('\t')).join('\r\n'));
      if (direction !== 'forward') data.setData('text/html', `<table>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table>`);
      element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      await editor.whenIdle();
    }, { prefix, direction });
    await expect(table.locator('tr')).toHaveCount(6);
    await expect(table.locator('.selectedCell')).toHaveCount(16);
    expect(await table.locator('th').allTextContents()).toEqual(['Keep', 'A', 'B', 'C', 'D']);
    for (let row = 1; row <= 4; row++) {
      expect(await table.locator('tr').nth(row).locator('td').allTextContents()).toEqual([`Keep ${row}`, `${prefix} A${row}`, `${prefix} B${row}`, `${prefix} C${row}`, `${prefix} D${row}`]);
    }
    expect(await table.locator('tr').last().locator('td').allTextContents()).toEqual(['Keep 5', 'old A5', 'old B5', 'old C5', 'old D5']);
  }
  await page.evaluate(() => editor.execute('undo'));
  await expect(table.locator('tr').nth(1).locator('td').nth(1)).toHaveText('New A1');
  await page.evaluate(() => editor.execute('undo'));
  expect(equivalentMarkdown(initial, await page.evaluate(() => editor.get()))).toBe(true);
});

test('spreadsheet HTML fills the top-left cell and table copying retains spreadsheet HTML', async ({ page }) => {
  await page.evaluate(() => editor.set('| A | B |\n| --- | --- |\n| C | D |'));
  const table = page.locator('.ProseMirror table').first();
  await table.locator('th').first().click();
  await table.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', 'Name\tCount\r\nApples\t12\r\nPears\t7');
    data.setData('text/html', '<html><body><!--StartFragment--><table><tr><td>Name</td><td>Count</td></tr><tr><td>Apples</td><td>12</td></tr><tr><td>Pears</td><td>7</td></tr></table><!--EndFragment--></body></html>');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(table.locator('tr')).toHaveCount(3);
  expect(await table.locator('tr').first().locator('th').allTextContents()).toEqual(['Name', 'Count']);
  expect(await table.locator('tr').nth(2).locator('td').allTextContents()).toEqual(['Pears', '7']);
  const copied = await table.evaluate(element => {
    const range = document.createRange();
    range.selectNode(element);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
      const data = new DataTransfer();
      element.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
      resolve({ html: data.getData('text/html'), text: data.getData('text/plain') });
    })));
  });
  expect(copied.html).toContain('<table');
  expect(copied.html).toContain('Pears');
  expect(copied.text).toBe('Name\tCount\r\nApples\t12\r\nPears\t7');
  await page.evaluate(() => editor.set('| X | Y |\n| --- | --- |\n| | |'));
  await table.locator('th').first().click();
  await table.evaluate((element, copied) => {
    const data = new DataTransfer();
    data.setData('text/html', copied.html);
    data.setData('text/plain', copied.text);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, copied);
  await expect(table.locator('tr')).toHaveCount(3);
  expect(await table.locator('tr').nth(1).locator('td').allTextContents()).toEqual(['Apples', '12']);
});

for (const format of ['text', 'html', 'both']) test(`spreadsheet ${format} values take precedence over the accompanying clipboard image`, async ({ page }) => {
  await page.evaluate(() => editor.set('| A | B | C | D |\n| --- | --- | --- | --- |\n| old | old | old | old |\n| old | old | old | old |\n| old | old | old | old |'));
  const table = page.locator('.ProseMirror table').first();
  await table.locator('th p').first().evaluate(element => {
    element.closest('[contenteditable]').focus();
    window.getSelection().collapse(element, 0);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await table.evaluate(async (element, format) => {
    const rows = Array.from({ length: 4 }, (_, row) => ['A', 'B', 'C', 'D'].map(column => `${column}${row + 1}`));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const data = new DataTransfer();
    data.items.add(new File([blob], 'Excel.png', { type: 'image/png' }));
    if (format !== 'html') data.setData('text/plain', rows.map(row => row.join('\t')).join('\r\n'));
    if (format !== 'text') data.setData('text/html', `<table>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</table>`);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    await editor.whenIdle();
  }, format);
  await expect(page.locator('.ProseMirror').first().locator('img')).toHaveCount(0);
  await expect(table.locator('tr')).toHaveCount(4);
  expect(await table.locator('th').allTextContents()).toEqual(['A1', 'B1', 'C1', 'D1']);
  expect(await table.locator('td').allTextContents()).toEqual(['A2', 'B2', 'C2', 'D2', 'A3', 'B3', 'C3', 'D3', 'A4', 'B4', 'C4', 'D4']);
});

test('image-only clipboard pastes still insert an image', async ({ page }) => {
  await page.evaluate(() => editor.set('Before'));
  const prose = page.locator('.ProseMirror').first();
  await prose.click();
  await prose.evaluate(async element => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const data = new DataTransfer();
    data.items.add(new File([blob], 'Screenshot.png', { type: 'image/png' }));
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    await editor.whenIdle();
  });
  const image = prose.locator('img[src^="data:image/png"]');
  await expect(image).toHaveCount(1);
  expect(await image.evaluate(async image => { await image.decode(); return image.naturalWidth; })).toBe(1);
  expect((await page.evaluate(() => editor.get())).match(/!\[/g)).toHaveLength(1);
});

test('spreadsheet single columns and HTML-only cells preserve untouched table values', async ({ page }) => {
  await page.evaluate(() => editor.set('| A | B |\n| --- | --- |\n| C | D |\n| E | F |'));
  const table = page.locator('.ProseMirror table').first();
  await table.locator('td p').first().evaluate(element => {
    element.closest('[contenteditable]').focus();
    window.getSelection().collapse(element, 0);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await table.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', '001\r\n002\r\n');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  expect(await table.locator('td').allTextContents()).toEqual(['001', 'D', '002', 'F']);
  await table.locator('th').first().click();
  await table.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/html', '<table><tr><th>Title</th><th>Value</th></tr><tr><td>*literal* | [text]</td><td>12</td></tr></table>');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  expect(await table.locator('th').allTextContents()).toEqual(['Title', 'Value']);
  expect(await table.locator('td').allTextContents()).toEqual(['*literal* | [text]', '12', '002', 'F']);
  const markdown = await page.evaluate(() => editor.get());
  await page.evaluate(() => editor.setMode('raw'));
  await page.evaluate(() => editor.setMode('visual'));
  expect(equivalentMarkdown(markdown, await page.evaluate(() => editor.get()))).toBe(true);
});

test('spreadsheet quoted line breaks normalize to portable single-row Markdown tables', async ({ page }) => {
  await page.evaluate(() => editor.set(''));
  const prose = page.locator('.ProseMirror').first();
  await prose.click();
  await prose.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', 'Name\t"first line\nsecond line"');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(prose.locator('table tr')).toHaveCount(2);
  await expect(prose.locator('th').nth(1)).toHaveText('first line second line');
  await expect(prose.locator('th br')).toHaveCount(0);
  const markdown = await page.evaluate(() => editor.get());
  await page.evaluate(markdown => { editor.set('Reset'); editor.set(markdown); }, markdown);
  await expect(page.locator('[data-markian]').first()).toHaveAttribute('data-view', 'visual');
  await expect(prose.locator('th').nth(1)).toHaveText('first line second line');
  expect(equivalentMarkdown(markdown, await page.evaluate(() => editor.get()))).toBe(true);
});

test('spreadsheet pasting creates a table outside cells but keeps code literal and read-only content unchanged', async ({ page }) => {
  const prose = page.locator('.ProseMirror').first();
  const paste = text => prose.evaluate((element, text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
  await page.evaluate(() => editor.set(''));
  await prose.click();
  await paste('Name\tCount\nApples\t12\n');
  await expect(prose.locator('table tr')).toHaveCount(2);
  await expect(prose.locator('th').first()).toHaveText('Name');
  const initial = await page.evaluate(() => editor.get());
  await page.evaluate(() => editor.setReadOnly(true));
  await paste('Changed\tValue');
  expect(await page.evaluate(() => editor.get())).toBe(initial);
  await page.evaluate(() => { editor.setReadOnly(false); editor.set('```text\ncode\n```'); });
  await prose.locator('pre').click();
  await paste('literal\ttabs');
  await expect(prose.locator('table')).toHaveCount(0);
  expect(await page.evaluate(() => editor.get())).toContain('literal tabs');
});

for (const [key, side] of [['Delete', 'before'], ['Backspace', 'after']]) test(`table ${key} from ${side} removes the whole table and is undoable`, async ({ page }) => {
  await page.evaluate(() => editor.set('Before\n\n| A | B |\n| --- | --- |\n| C | D |\n\nAfter'));
  const prose = page.locator('.ProseMirror').first();
  const initial = await page.evaluate(() => editor.get());
  const paragraph = side === 'before' ? prose.locator(':scope > p').first() : prose.locator(':scope > p').last();
  await paragraph.click();
  await page.keyboard.press(side === 'before' ? 'End' : 'Home');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => editor.setReadOnly(true));
  await page.keyboard.press(key);
  expect(await page.evaluate(() => editor.get())).toBe(initial);
  await page.evaluate(() => editor.setReadOnly(false));
  await paragraph.click();
  await page.keyboard.press(side === 'before' ? 'End' : 'Home');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press(key);
  await expect(prose.locator('table')).toHaveCount(0);
  expect(await page.evaluate(() => editor.get())).toBe('Before\n\nAfter');
  await page.evaluate(() => editor.execute('undo'));
  expect(equivalentMarkdown(initial, await page.evaluate(() => editor.get()))).toBe(true);
});

test('heading levels and word-at-caret formatting serialize ordinary Markdown', async ({ page }) => {
  await page.evaluate(() => editor.set('alpha beta'));
  await page.locator('.ProseMirror p').first().click();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => editor.execute('bold'));
  expect(await page.evaluate(() => editor.get())).toContain('**alpha** beta');
  await page.evaluate(() => editor.execute('heading:6'));
  await expect(page.locator('.ProseMirror h6').first()).toHaveText('alpha beta');
  await page.keyboard.type('X');
  expect(await page.evaluate(() => editor.get())).toContain('aXlpha');
});

test('Enter after every heading level starts regular text and supports undo', async ({ page }) => {
  const root = page.locator('[data-markian]').first();
  for (let level = 1; level <= 6; level++) {
    const markdown = '#'.repeat(level) + ' Heading';
    await page.evaluate(value => editor.set(value), markdown);
    await root.locator(`.ProseMirror h${level}`).click();
    await page.keyboard.press('End');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.keyboard.press('Enter');
    await expect(root.locator('.ProseMirror')).toBeFocused();
    await page.keyboard.type('Regular text');
    await expect(root.locator('.ProseMirror > p')).toHaveText('Regular text');
    expect(await page.evaluate(() => editor.get())).toBe(markdown + '\n\nRegular text');
    await page.evaluate(() => editor.execute('undo'));
    expect(await page.evaluate(() => editor.get())).toBe(markdown);
  }
});

test('Enter within a heading puts the remaining text in a paragraph', async ({ page }) => {
  await page.evaluate(() => editor.set('## Heading text'));
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror h2').click();
  await root.locator('.ProseMirror h2').evaluate(element => {
    const selection = window.getSelection();
    selection.collapse(element.firstChild, 7);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press('Enter');
  await expect(root.locator('.ProseMirror h2')).toHaveText('Heading');
  await expect(root.locator('.ProseMirror > p')).toHaveText(' text');
});

test('code block toolbar merges selected paragraphs into one undoable fence', async ({ page }) => {
  const root = page.locator('[data-markian]').first();
  const secondary = await page.evaluate(() => window.secondary.get());
  for (const markdown of ['First line\nSecond line', 'First line  \nSecond line', 'First line\n\nSecond line\n\nThird line', 'First line\n\n\n\nSecond line']) {
    await page.evaluate(value => editor.set(value), markdown);
    await root.locator('.ProseMirror').click();
    await page.keyboard.press('Control+a');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await (await revealCommand(root, 'codeblock')).click();
    await expect(root.locator('.ProseMirror pre')).toHaveCount(1);
    const expected = markdown.replace(/ {2}\n/g, '\n').replace(/\n{3,}/g, '\n\n');
    await expect(root.locator('.ProseMirror pre code')).toHaveText(expected);
    expect(await page.evaluate(() => editor.get())).toBe('```\n' + expected + '\n```');
    await page.evaluate(() => editor.execute('undo'));
    expect(equivalentMarkdown(await page.evaluate(() => editor.get()), markdown)).toBe(true);
    await page.evaluate(() => editor.execute('redo'));
    await expect(root.locator('.ProseMirror pre')).toHaveCount(1);
    await (await revealCommand(root, 'codeblock')).click();
    await expect(root.locator('.ProseMirror pre')).toHaveCount(0);
    await page.evaluate(() => editor.execute('undo'));
    expect(await page.evaluate(() => editor.get())).toBe('```\n' + expected + '\n```');
    expect(await page.evaluate(() => window.secondary.get())).toBe(secondary);
  }
});

test('code block conversion keeps surrounding blocks outside a partial selection', async ({ page }) => {
  await page.evaluate(() => editor.set('Before\n\nFirst line\n\nSecond line\n\nAfter\n\n```\nExisting code\n```'));
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror').focus();
  await root.locator('.ProseMirror').evaluate(element => {
    const paragraphs = element.querySelectorAll('p');
    const selection = window.getSelection();
    selection.setBaseAndExtent(paragraphs[1].firstChild, 3, paragraphs[2].firstChild, 4);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await (await revealCommand(root, 'codeblock')).click();
  await expect(root.locator('.ProseMirror pre')).toHaveCount(2);
  expect(await page.evaluate(() => editor.get())).toBe('Before\n\n```\nFirst line\n\nSecond line\n```\n\nAfter\n\n```\nExisting code\n```');
});

test('grouped menu pointer commands preserve the word-at-caret selection', async ({ page }) => {
  await page.evaluate(() => editor.set('alpha beta'));
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror p').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await (await revealCommand(root, 'bold')).click();
  expect(await page.evaluate(() => editor.get())).toContain('**alpha** beta');
  await (await revealCommand(root, 'heading:6')).click();
  await expect(root.locator('.ProseMirror h6')).toHaveText('alpha beta');
  await page.keyboard.type('X');
  expect(await page.evaluate(() => editor.get())).toContain('aXlpha');
});

test('quote toggles and variants preserve toolbar text selections without nesting', async ({ page }) => {
  await page.evaluate(() => editor.set('alpha beta gamma'));
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror p').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Control+Shift+ArrowRight');
  const selected = await page.evaluate(() => window.getSelection().toString());
  expect(selected.trim()).toBe('alpha');
  await revealCommand(root, 'quote');
  expect(await page.evaluate(() => window.getSelection().toString())).toBe(selected);
  await root.locator('[data-command="quote"]').click();
  await expect(root.locator('.ProseMirror blockquote')).toHaveCount(1);
  const quote = await revealCommand(root, 'quote');
  await expect(quote).toHaveAttribute('aria-pressed', 'true');
  await quote.click();
  await expect(root.locator('.ProseMirror blockquote')).toHaveCount(0);
  expect((await page.evaluate(() => editor.get())).trim()).toBe('alpha beta gamma');
  await (await revealCommand(root, 'quote:note')).click();
  await expect(root.locator('.ProseMirror blockquote')).toHaveCount(1);
  await (await revealCommand(root, 'quote:tip')).click();
  await expect(root.locator('.ProseMirror blockquote')).toHaveCount(1);
  expect(await page.evaluate(() => editor.get())).toContain('[!TIP]');
  expect(await page.evaluate(() => editor.get())).not.toContain('[!NOTE]');
  const icons = await root.locator('[data-command^="quote:"] svg path').evaluateAll(paths => paths.map(path => path.getAttribute('d')));
  expect(new Set(icons).size).toBe(5);
  await expect(root.locator('[data-command="quote:remove"]')).toHaveCount(0);
  await revealCommand(root, 'visual');
  await expect(root.locator('[data-command="visual"] svg path')).toHaveAttribute('d', /^M10 20H6V4H13V9H18V12/);
});

test('loaded alert quotes render their type and select only the matching menu choice', async ({ page }, testInfo) => {
  const root = page.locator('[data-markian]').first();
  for (const kind of ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION']) {
    await page.evaluate(kind => editor.set(`> [!${kind}]\n> Read **carefully**`), kind);
    const alert = root.locator('.ProseMirror blockquote');
    await expect(alert).toHaveAttribute('data-alert-kind', kind.toLowerCase());
    expect(await alert.innerText()).not.toContain(`[!${kind}]`);
    await alert.locator('strong').click();
    const active = await revealCommand(root, `quote:${kind.toLowerCase()}`);
    await expect(active).toHaveAttribute('aria-pressed', 'true');
    await expect(root.locator('[data-command="quote"]')).toHaveAttribute('aria-pressed', 'false');
    await page.evaluate(() => editor.execute('preview'));
    const preview = root.locator('blockquote:visible');
    await expect(preview).toHaveAttribute('data-alert-kind', kind.toLowerCase());
    await expect(preview).toContainText('Read carefully');
    expect(await preview.innerText()).not.toContain(`[!${kind}]`);
    await root.getByRole('button', { name: 'Back', exact: true }).click();
    await page.evaluate(() => editor.setMode('raw'));
    expect(await page.evaluate(() => editor.get())).toContain(`[!${kind}]`);
    await root.getByRole('button', { name: 'Back', exact: true }).click();
  }
  await root.screenshot({ path: testInfo.outputPath('alert-quote.png') });
});

test('toolbar alert quotes enforce a line break and survive a source round trip', async ({ page }) => {
  await page.evaluate(() => editor.set('Read **carefully**'));
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror p').click();
  await (await revealCommand(root, 'quote:note')).click();
  const alert = root.locator('.ProseMirror blockquote');
  await expect(alert).toHaveAttribute('data-alert-kind', 'note');
  const markdown = await page.evaluate(() => editor.get());
  expect(markdown).toBe('> [!NOTE]\n> Read **carefully**');
  await page.evaluate(() => editor.execute('preview'));
  await expect(root.locator('blockquote:visible')).toHaveAttribute('data-alert-kind', 'note');
  await expect(root.locator('blockquote:visible')).toContainText('Read carefully');
  await root.getByRole('button', { name: 'Back', exact: true }).click();
  await page.evaluate(() => { editor.setMode('raw'); editor.setMode('visual'); });
  await expect(alert).toHaveAttribute('data-alert-kind', 'note');
  expect(await alert.innerText()).not.toContain('[!NOTE]');
  await alert.locator('strong').click();
  const note = await revealCommand(root, 'quote:note');
  await expect(note).toHaveAttribute('aria-pressed', 'true');
  await expect(root.locator('[data-command="quote"]')).toHaveAttribute('aria-pressed', 'false');
  await (await revealCommand(root, 'quote:tip')).click();
  await expect(alert).toHaveAttribute('data-alert-kind', 'tip');
  await (await revealCommand(root, 'quote:tip')).click();
  await expect(alert).toHaveCount(0);
  expect((await page.evaluate(() => editor.get())).trim()).toBe('Read **carefully**');
});

test('quote backgrounds and alert icons survive replacement content styles in editor and viewer', async ({ page }, testInfo) => {
  await page.route('**/alert-content.css', route => route.fulfill({
    contentType: 'text/css',
    body: '.markdown-body blockquote { border-left: 4px solid #ddd; color: #777; } .markdown-body p { font-size: 17px; }',
  }));
  await page.goto('/Examples/viewer.html');
  await page.evaluate(() => comparisonReady);
  const kinds = ['note', 'tip', 'important', 'warning', 'caution'];
  const background = quote => quote.evaluate(element => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    context.fillStyle = getComputedStyle(element).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  });
  for (const markdownCssUrls of [undefined, [], ['/alert-content.css']]) {
    await page.evaluate(async markdownCssUrls => {
      editor.destroy();
      viewer.destroy();
      const options = {
        markdown: '> Ordinary quote\n\n' + ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'].map(kind => `> [!${kind}]\n> Body`).join('\n\n'),
        markdownCssUrls,
        markdownCssClasses: ['markdown-body'],
        sidebarVisible: false,
      };
      window.editor = Markian.create(document.querySelector('#editor'), options);
      window.viewer = MarkianViewer.create(document.querySelector('#viewer'), options);
      await Promise.all([editor.ready, viewer.ready]);
    }, markdownCssUrls);
    for (const theme of ['light', 'dark']) {
      await page.setViewportSize({ width: theme === 'light' ? 1440 : 390, height: 1000 });
      await page.evaluate(theme => { editor.setTheme(theme); viewer.setTheme(theme); }, theme);
      const colors = theme === 'light'
        ? ['rgb(38, 114, 189)', 'rgb(34, 131, 79)', 'rgb(166, 74, 148)', 'rgb(153, 108, 0)', 'rgb(195, 63, 69)']
        : ['rgb(124, 184, 245)', 'rgb(117, 214, 160)', 'rgb(228, 157, 214)', 'rgb(232, 193, 90)', 'rgb(255, 154, 159)'];
      for (const mode of ['visual', 'preview']) {
        await page.evaluate(mode => editor.execute(mode), mode);
        for (const root of [page.locator('[data-markian]'), page.locator('#viewer')]) {
          const ordinary = root.locator('blockquote:not([data-alert-kind]):visible');
          await expect(ordinary).toHaveCSS('border-left-width', '0px');
          const neutral = await background(ordinary);
          expect(neutral[3]).toBe(26);
          expect(Math.max(...neutral.slice(0, 3)) - Math.min(...neutral.slice(0, 3))).toBeLessThan(25);
          expect(await ordinary.evaluate(element => getComputedStyle(element, '::before').content)).toBe('none');
          const icons = new Set();
          for (const [index, kind] of kinds.entries()) {
            const quote = root.locator(`blockquote[data-alert-kind="${kind}"]:visible`);
            await expect(quote).toHaveCSS('border-left-width', '0px');
            const tint = await background(quote);
            expect(tint[3]).toBe(26);
            for (const [channel, value] of colors[index].match(/\d+/g).map(Number).entries()) expect(Math.abs(tint[channel] - value)).toBeLessThanOrEqual(5);
            const layout = await quote.evaluate(element => {
              const icon = getComputedStyle(element, '::before');
              const bounds = element.getBoundingClientRect();
              const paragraph = element.querySelector('p');
              const body = paragraph.getBoundingClientRect();
              return {
                content: icon.content, path: icon.clipPath, color: icon.backgroundColor,
                position: icon.position, iconRight: bounds.left + element.clientLeft + parseFloat(icon.left) + parseFloat(icon.width),
                bodyLeft: body.left, bodyTop: body.top, quoteTop: bounds.top,
                height: bounds.height, bodyHeight: body.height, lineHeight: parseFloat(getComputedStyle(paragraph).lineHeight),
              };
            });
            expect(layout.content).toBe(`"" / "${kind[0].toUpperCase() + kind.slice(1)}"`);
            expect(layout.position).toBe('absolute');
            expect(layout.path).toMatch(/^path\(/);
            icons.add(layout.path);
            expect(layout.color).toBe(colors[index]);
            expect(layout.iconRight).toBeLessThan(layout.bodyLeft);
            expect(layout.bodyTop - layout.quoteTop).toBeCloseTo(4, 0);
            expect(layout.height).toBeLessThanOrEqual(layout.bodyHeight + 9);
            if (markdownCssUrls === undefined) expect(layout.height).toBeLessThanOrEqual(layout.lineHeight + 9);
            await expect(quote).toHaveText('Body', { useInnerText: true });
          }
          expect(icons.size).toBe(5);
          const document = root.locator('.markian-document:visible');
          expect(await document.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
          if (markdownCssUrls?.length) await expect(document.locator('p').first()).toHaveCSS('font-size', '17px');
        }
      }
    }
  }
  await page.screenshot({ path: testInfo.outputPath('custom-content-alerts.png') });
});

test('compact alert bodies wrap in their own column and remain editable', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const markdown = '> [!TIP]\n> A longer tip with **formatted text** that wraps across several lines in a narrow editor without overlapping its icon.\n>\n> Another paragraph.';
  await page.goto('/Examples/viewer.html');
  await page.evaluate(() => comparisonReady);
  await page.evaluate(async markdown => {
    editor.setTheme('dark');
    viewer.setTheme('dark');
    editor.set(markdown);
    await viewer.set(markdown);
  }, markdown);
  for (const mode of ['visual', 'preview']) {
    await page.evaluate(mode => editor.execute(mode), mode);
    for (const root of [page.locator('[data-markian]'), page.locator('#viewer')]) {
      const quote = root.locator('blockquote:visible');
      const layout = await quote.evaluate(element => {
        const [first, second] = element.querySelectorAll('p');
        const firstBounds = first.getBoundingClientRect();
        const secondBounds = second.getBoundingClientRect();
        return {
          lines: firstBounds.height / parseFloat(getComputedStyle(first).lineHeight),
          firstLeft: firstBounds.left, secondLeft: secondBounds.left,
          firstBottom: firstBounds.bottom, secondTop: secondBounds.top,
          overflows: element.scrollWidth > element.clientWidth,
        };
      });
      expect(layout.lines).toBeGreaterThan(1);
      expect(layout.firstLeft).toBe(layout.secondLeft);
      expect(layout.secondTop).toBeGreaterThan(layout.firstBottom);
      expect(layout.overflows).toBe(false);
    }
  }
  await page.evaluate(() => editor.execute('visual'));
  expect(await page.evaluate(() => editor.get())).toBe(markdown);
  const body = page.locator('[data-markian] .ProseMirror blockquote p').first();
  await body.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Added.');
  await expect(page.locator('[data-markian] .ProseMirror')).toBeFocused();
  expect(await page.evaluate(() => editor.get())).toContain('Added.');
  await page.screenshot({ path: testInfo.outputPath('wrapped-alert.png') });
});

test('empty toolbar alerts retain portable markers and accept body text', async ({ page }) => {
  const root = page.locator('[data-markian]').first();
  for (const kind of ['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION']) {
    await page.evaluate(() => editor.set(''));
    await root.locator('.ProseMirror p').click();
    await (await revealCommand(root, `quote:${kind.toLowerCase()}`)).click();
    expect(await page.evaluate(() => editor.get())).toBe(`> [!${kind}]`);
    await page.keyboard.type('Body');
    expect(await page.evaluate(() => editor.get())).toBe(`> [!${kind}]\n> Body`);
    await page.evaluate(() => { editor.setMode('raw'); editor.setMode('visual'); });
    const alert = root.locator('.ProseMirror blockquote');
    await expect(alert).toHaveAttribute('data-alert-kind', kind.toLowerCase());
    await expect(alert).toContainText('Body');
    expect(await alert.innerText()).not.toContain(`[!${kind}]`);
    expect(await alert.evaluate(element => getComputedStyle(element, '::before').backgroundColor)).toBe({
      NOTE: 'rgb(38, 114, 189)', TIP: 'rgb(34, 131, 79)', IMPORTANT: 'rgb(166, 74, 148)',
      WARNING: 'rgb(153, 108, 0)', CAUTION: 'rgb(195, 63, 69)',
    }[kind]);
  }
});

test('all quote choices toggle off and switch types in visual and source views', async ({ page }) => {
  await page.evaluate(() => editor.set('Readable **content**'));
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror p').click();
  const choices = ['quote', 'quote:note', 'quote:tip', 'quote:important', 'quote:warning', 'quote:caution'];
  for (const id of choices) {
    await (await revealCommand(root, id)).click();
    await expect(root.locator('.ProseMirror blockquote')).toHaveCount(1);
    const active = await revealCommand(root, id);
    await expect(active).toHaveAttribute('aria-pressed', 'true');
    await active.click();
    await expect(root.locator('.ProseMirror blockquote')).toHaveCount(0);
    expect((await page.evaluate(() => editor.get())).trim()).toBe('Readable **content**');
  }
  await page.evaluate(async () => { await editor.execute('quote:warning'); await editor.execute('quote'); });
  await expect(root.locator('.ProseMirror blockquote')).toHaveCount(1);
  expect(await page.evaluate(() => editor.get())).not.toContain('[!WARNING]');
  await page.evaluate(() => editor.execute('quote'));
  await page.evaluate(() => editor.setMode('raw'));
  await root.locator('.cm-content').click();
  await page.keyboard.press('Control+Home');
  for (const id of choices) {
    await page.evaluate(id => editor.execute(id), id);
    const active = await revealCommand(root, id);
    await expect(active).toHaveAttribute('aria-pressed', 'true');
    await active.click();
    expect((await page.evaluate(() => editor.get())).trim()).toBe('Readable **content**');
  }
  await page.evaluate(async () => { await editor.execute('quote:note'); await editor.execute('quote:tip'); });
  expect((await page.evaluate(() => editor.get())).trim()).toBe('> [!TIP]\n> Readable **content**');
  await page.evaluate(() => editor.execute('quote:tip'));
  expect((await page.evaluate(() => editor.get())).trim()).toBe('Readable **content**');
});

test('custom fullscreen is paired and late cancelled entry restores once', async ({ page }) => {
  const result = await page.evaluate(async () => {
    editor.destroy();
    let restores = 0;
    let finish;
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: 'Full', onFullscreenEnter: () => new Promise(resolve => { finish = resolve; }) });
    await editor.ready;
    const pending = editor.execute('fullscreen');
    await editor.execute('fullscreen');
    finish(() => restores++);
    await pending;
    const cancelled = editor.element.dataset.fullscreen;
    const next = editor.execute('fullscreen');
    finish(() => restores++);
    await next;
    const entered = editor.element.dataset.fullscreen;
    const builtIn = editor.element.classList.contains('markian-fullscreen');
    editor.destroy();
    editor.destroy();
    return { restores, cancelled, entered, builtIn };
  });
  expect(result).toEqual({ restores: 2, cancelled: 'false', entered: 'true', builtIn: false });
});

test('local link providers insert relative destinations and separate target headings', async ({ page }) => {
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: 'Read this', documentBase: 'https://example.test/docs/',
      onLinkSuggest: ({ query }) => [{ label: 'Guide', destination: 'guide.md' }].filter(item => item.label.toLowerCase().includes(query.toLowerCase())),
      onLinkInspect: () => ({ status: 'exists', headings: [{ id: 'details', label: 'Details' }] }),
    });
    await editor.ready;
    await editor.execute('link');
  });
  const panel = page.getByRole('dialog', { name: 'Link', exact: true });
  await panel.getByLabel('Link destination').fill('gui');
  await panel.getByRole('button', { name: 'Guide', exact: true }).click();
  await expect(panel.getByLabel('Target heading')).toContainText('Details');
  await panel.getByLabel('Target heading').selectOption('details');
  await panel.getByLabel('Link text').fill('Guide');
  await panel.getByRole('button', { name: 'Apply link', exact: true }).click();
  expect(await page.evaluate(() => editor.get())).toContain('[Guide](guide.md#details)');
});

test('image callbacks block saving until completion and reject stale results', async ({ page }) => {
  const result = await page.evaluate(async () => {
    editor.destroy();
    let finish;
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: 'Image', onImageInsert: () => new Promise(resolve => { finish = resolve; }) });
    await editor.ready;
    const operation = editor.insertImage(new Blob(['raster'], { type: 'image/png' }));
    let idle = false;
    const saving = editor.whenIdle().then(() => { idle = true; });
    const blocked = !idle;
    finish({ destination: 'images/photo.png', alt: 'Photo' });
    await operation;
    await saving;
    const saved = editor.get();
    const stale = editor.insertImage(new Blob(['raster'], { type: 'image/png' })).catch(error => error.message);
    editor.set('New document');
    finish({ destination: 'images/stale.png' });
    return { blocked, saved, error: await stale, current: editor.get() };
  });
  expect(result.blocked).toBe(true);
  expect(result.saved).toContain('![Photo](images/photo.png)');
  expect(result.saved).not.toContain('data:');
  expect(result.error).toContain('stale');
  expect(result.current).toBe('New document');
});

for (const width of [1440, 390]) test(`outline sidebar defaults visible and its toggle tracks visibility at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const root = page.locator('[data-markian]').first();
  const outline = root.getByRole('navigation', { name: 'Document outline' });
  const toggle = root.getByRole('button', { name: 'Document outline', exact: true });
  const before = await page.evaluate(() => editor.get());
  await expect(outline).toBeVisible();
  await expect(outline.getByRole('heading', { name: 'Outline', exact: true })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const document = await root.locator('.markian-visual').boundingBox();
  const sidebar = await outline.boundingBox();
  expect(document.x + document.width).toBeLessThanOrEqual(sidebar.x + 1);
  await outline.getByRole('button').first().click();
  await expect(outline).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(outline).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(outline).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => editor.get())).toBe(before);
});

test('visual outline scrolls live headings after DOM replacement inside positioned content', async ({ page }) => {
  const markdown = '# Title\n\n## First\n\n' + Array(80).fill('Paragraph').join('\n\n') + '\n\n## Target\n\n' + Array(30).fill('Following paragraph').join('\n\n');
  await page.evaluate(value => editor.set(value), markdown);
  const root = page.locator('[data-markian]').first();
  await root.locator('.ProseMirror').evaluate(element => {
    element.style.position = 'relative';
    const heading = [...element.querySelectorAll('h2')].find(node => node.textContent === 'Target');
    heading.replaceWith(heading.cloneNode(true));
  });
  await root.getByRole('navigation', { name: 'Document outline' }).getByRole('button', { name: 'Target', exact: true }).click();
  await expect.poll(() => root.locator('.markian-visual').evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  const distance = await root.locator('.markian-visual').evaluate(element => {
    const heading = [...element.querySelectorAll('h2')].find(node => node.textContent === 'Target');
    return heading.getBoundingClientRect().top - element.getBoundingClientRect().top;
  });
  expect(Math.abs(distance)).toBeLessThan(2);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  expect(await page.evaluate(() => editor.get())).toBe(markdown);
});

test('outline sidebar honors hidden startup and validates its configuration', async ({ page }) => {
  await page.evaluate(async () => {
    const host = document.createElement('div');
    host.style.height = '400px';
    document.querySelector('main').prepend(host);
    window.outlineEditor = Markian.create(host, { markdown: '# Title\n\n## Section', sidebarVisible: false });
    outlineEditor.element.classList.add('outline-configured');
    await outlineEditor.ready;
  });
  const root = page.locator('.outline-configured');
  const outline = root.getByRole('navigation', { name: 'Document outline' });
  const toggle = root.getByRole('button', { name: 'Document outline', exact: true });
  await expect(outline).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(outline).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => {
    const host = document.createElement('div');
    outlineEditor.destroy();
    try { Markian.create(host, { markdown: '', sidebarVisible: 'yes' }); }
    catch (error) { return error.message; }
  })).toContain('sidebarVisible must be a boolean');
});

test('raw outline uses parsed Setext/ATX headings and its own scroller', async ({ page }) => {
  await page.evaluate(() => { editor.set('# Title\n\n' + Array(100).fill('paragraph\n').join('\n') + '\nSection\n-------\n\n## Last'); editor.setMode('raw'); });
  const root = page.locator('[data-markian]').first();
  const outline = root.getByRole('navigation', { name: 'Document outline' });
  await expect(outline).toBeVisible();
  await expect(outline.getByRole('button')).toHaveCount(2);
  await outline.getByRole('button', { name: 'Last', exact: true }).click();
  await expect(outline).toBeVisible();
  await expect(root.getByRole('button', { name: 'Document outline', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(await root.locator('.markian-source .cm-scroller').evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('Preview search highlights its presentation without replacing document content', async ({ page }) => {
  await page.evaluate(async () => { editor.set('hello **world** and hello world'); await editor.execute('preview'); });
  const result = await page.evaluate(() => {
    const before = editor.get();
    const count = editor.search({ query: 'hello world' }).length;
    editor.selectSearch(1);
    editor.replaceSearch('wrong', true);
    return { before, after: editor.get(), count };
  });
  expect(result.count).toBe(2);
  expect(result.after).toBe(result.before);
  await expect(page.locator('.markian-view mark')).toHaveCount(3);
  await page.evaluate(() => editor.back());
  expect(await page.evaluate(() => editor.get())).toBe(result.before);
});

test('dirty raw replacement requires a policy and rejection retains history', async ({ page }) => {
  await page.evaluate(() => { editor.set('Original'); editor.setMode('raw'); });
  await page.locator('.markian-source .cm-content').first().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type(' draft');
  const result = await page.evaluate(() => {
    const before = editor.get();
    let error = '';
    try { editor.set('Replacement'); } catch (failure) { error = failure.message; }
    const retained = editor.get();
    editor.set('Replacement', { pending: 'discard' });
    return { before, retained, error, after: editor.get() };
  });
  expect(result.error).toContain('pending');
  expect(result.retained).toBe(result.before);
  expect(result.after).toBe('Replacement');
});

for (const { name, command, anchor, head, expected } of [
  {
    name: 'body rows in reverse order', command: 'delete-row', anchor: [2, 3], head: [1, 0],
    expected: '| A | B | C | D |\n| :--- | ---: | :---: | --- |\n| a3 | b3 | c3 | d3 |\n| a4 | b4 | c4 | d4 |',
  },
  {
    name: 'header and body rows', command: 'delete-row', anchor: [0, 0], head: [1, 3],
    expected: '| **a2** | b2 | c2 | d2 |\n| :--- | ---: | :---: | --- |\n| a3 | b3 | c3 | d3 |\n| a4 | b4 | c4 | d4 |',
  },
  {
    name: 'all body rows', command: 'delete-row', anchor: [1, 0], head: [4, 3], expected: '',
  },
  {
    name: 'all rows', command: 'delete-row', anchor: [0, 0], head: [4, 3], expected: '',
  },
  {
    name: 'middle columns in reverse order', command: 'delete-column', anchor: [2, 2], head: [1, 1],
    expected: '| A | D |\n| :--- | --- |\n| a1 | d1 |\n| **a2** | d2 |\n| a3 | d3 |\n| a4 | d4 |',
  },
  {
    name: 'all columns', command: 'delete-column', anchor: [1, 0], head: [2, 3], expected: '',
  },
]) test(`table deletion removes selected ${name} and supports undo`, async ({ page }) => {
  const markdown = 'Before\n\n| A | B | C | D |\n| :--- | ---: | :---: | --- |\n'
    + '| a1 | b1 | c1 | d1 |\n| **a2** | b2 | c2 | d2 |\n| a3 | b3 | c3 | d3 |\n| a4 | b4 | c4 | d4 |\n\nAfter';
  await page.evaluate(markdown => editor.set(markdown), markdown);
  const before = await page.evaluate(() => editor.get());
  const root = page.locator('[data-markian]').first();
  const table = root.locator('.ProseMirror table');
  await table.locator('tr').nth(anchor[0]).locator('th, td').nth(anchor[1]).click();
  await table.locator('tr').nth(head[0]).locator('th, td').nth(head[1]).click({ modifiers: ['Shift'] });
  await expect(table.locator('.selectedCell')).toHaveCount((Math.abs(anchor[0] - head[0]) + 1) * (Math.abs(anchor[1] - head[1]) + 1));
  await (await revealCommand(root, `table:${command}`)).click();
  const after = expected ? `Before\n\n${expected}\n\nAfter` : 'Before\n\nAfter';
  expect(equivalentMarkdown(after, await page.evaluate(() => editor.get()))).toBe(true);
  await page.evaluate(() => { editor.setMode('raw'); editor.setMode('visual'); });
  await expect(table).toHaveCount(expected ? 1 : 0);
  await page.evaluate(() => editor.execute('undo'));
  expect(equivalentMarkdown(before, await page.evaluate(() => editor.get()))).toBe(true);
  expect(browserErrors.get(page)).toEqual([]);
});

test('table header operations and deleting final cells remain valid and undoable', async ({ page }) => {
  await page.evaluate(() => editor.set('| Head |\n| --- |\n| Body |'));
  const table = page.locator('.ProseMirror table').first();
  await table.locator('th').first().click();
  await page.evaluate(() => editor.execute('table:row-before'));
  await page.evaluate(() => { editor.setMode('raw'); editor.setMode('visual'); });
  await expect(table.locator('tr')).toHaveCount(3);
  await table.locator('td').first().click();
  await page.evaluate(() => editor.execute('table:delete-row'));
  await expect(table.locator('tr')).toHaveCount(2);
  await table.locator('td').first().click();
  await page.evaluate(() => editor.execute('table:delete-row'));
  await expect(table).toHaveCount(0);
  await page.evaluate(() => editor.execute('undo'));
  await expect(table.locator('tr')).toHaveCount(2);
  await table.locator('td').first().click();
  await page.evaluate(() => editor.execute('table:delete-column'));
  await expect(table).toHaveCount(0);
  await page.evaluate(() => editor.execute('undo'));
  await expect(table.locator('th')).toHaveCount(1);
});

test('opt-in text colors preserve nested Markdown and portable instances have no swatches', async ({ page }) => {
  await expect(page.locator('.demo-secondary [aria-label="Text color"]')).toHaveCount(0);
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: 'A **bold** word', allowTextColors: true });
    await editor.ready;
  });
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Control+Shift+End');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => editor.execute('color:#a82736'));
  const markdown = await page.evaluate(() => editor.get());
  expect(markdown).toContain('color:#a82736');
  expect(markdown).toContain('**bold**');
  await page.evaluate(() => { editor.setMode('raw'); editor.setMode('visual'); });
  await expect(page.locator('.ProseMirror span[style]').first()).toHaveCSS('color', 'rgb(168, 39, 54)');
  await page.evaluate(() => editor.execute('preview'));
  await expect(page.locator('.markian-view span[style]').first()).toHaveCSS('color', 'rgb(168, 39, 54)');
  expect(equivalentMarkdown(markdown, await page.evaluate(() => editor.get()))).toBe(true);
});

test('typed backticks create inline code and leave following text unformatted', async ({ page }) => {
  await page.evaluate(() => editor.set(''));
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.type('`code` normal');
  await expect(page.locator('.ProseMirror p code').first()).toHaveText('code');
  expect((await page.evaluate(() => editor.get())).trim()).toBe('`code` normal');
});

test('inline code exposes boundaries with keyboard exits and re-entry at both ends', async ({ page }) => {
  await page.evaluate(() => editor.set('`code`'));
  const document = page.locator('.ProseMirror').first();
  const markers = document.locator('.markian-inline-code-marker');
  await document.locator('code').click();
  await expect(markers).toHaveText(['`', '`']);
  expect(await page.evaluate(() => editor.get())).toBe('`code`');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  for (let index = 0; index < 4; index++) await page.keyboard.press('ArrowRight');
  await expect(markers).toHaveCount(2);
  await page.keyboard.press('ArrowRight');
  await expect(markers).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');
  await expect(markers).toHaveCount(2);
  await page.keyboard.type('X');
  expect(await page.evaluate(() => editor.get())).toBe('`codeX`');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await expect(markers).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(markers).toHaveCount(2);
  await page.keyboard.type('Y');
  expect(await page.evaluate(() => editor.get())).toBe('`YcodeX`');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('Outside ');
  expect(await page.evaluate(() => editor.get())).toBe('Outside `YcodeX`');
  await expect(markers).toHaveCount(0);
});

for (const edge of ['start', 'end']) test(`inline code retains its ${edge} boundary while deleting inside it`, async ({ page }) => {
  await page.evaluate(() => editor.set('Before `code` after'));
  const document = page.locator('.ProseMirror').first();
  const markers = document.locator('.markian-inline-code-marker');
  await document.locator('code').click();
  const marker = document.locator(`.markian-inline-code-marker[data-edge="${edge}"]`);
  const bounds = await marker.boundingBox();
  await marker.click({ position: { x: bounds.width * (edge === 'start' ? 0.75 : 0.25), y: bounds.height / 2 } });
  const key = edge === 'start' ? 'Delete' : 'Backspace';
  for (const remaining of edge === 'start' ? ['ode', 'de', 'e'] : ['cod', 'co', 'c']) {
    await page.keyboard.press(key);
    await expect(document.locator('code')).toHaveText(remaining);
    await expect(markers).toHaveText(['`', '`']);
    expect(await page.evaluate(() => editor.get())).toBe(`Before \`${remaining}\` after`);
  }
  await page.keyboard.type('X');
  expect(await page.evaluate(() => editor.get())).toBe(edge === 'start' ? 'Before `Xe` after' : 'Before `cX` after');
  await page.keyboard.press(edge === 'start' ? 'ArrowLeft' : 'ArrowRight');
  if (edge === 'start') await page.keyboard.press('ArrowLeft');
  await expect(markers).toHaveCount(0);
  await page.keyboard.press(key);
  await expect(markers).toHaveCount(0);
  await page.keyboard.type(' outside ');
  expect(await page.evaluate(() => editor.get())).toContain(edge === 'start' ? ' outside `e`' : '`c` outside ');
});

test('deleting selected code at either boundary keeps subsequent typing inside', async ({ page }) => {
  const document = page.locator('.ProseMirror').first();
  const markers = document.locator('.markian-inline-code-marker');
  for (const edge of ['start', 'end']) {
    await page.evaluate(() => editor.set('Before `code` after'));
    await document.locator('code').click();
    await document.locator('code').evaluate((element, edge) => {
      const text = element.firstChild;
      window.getSelection().setBaseAndExtent(text, 2, text, edge === 'start' ? 0 : text.length);
    }, edge);
    await expect.poll(() => page.evaluate(() => window.getSelection().toString())).toBe(edge === 'start' ? 'co' : 'de');
    await page.keyboard.press('Backspace');
    await expect(markers).toHaveText(['`', '`']);
    await page.keyboard.type('X');
    expect(await page.evaluate(() => editor.get())).toBe(edge === 'start' ? 'Before `Xde` after' : 'Before `coX` after');
  }
});

test('inline code selections retain backticks and the caret toolbar', async ({ page }) => {
  const markdown = 'Before `first second` after';
  await page.evaluate(markdown => editor.set(markdown), markdown);
  const root = page.locator('[data-markian]').first();
  const document = root.locator('.ProseMirror');
  const markers = document.locator('.markian-inline-code-marker');
  const toolbar = root.getByRole('toolbar', { name: 'Selection commands' });
  await document.locator('code').dblclick();
  await expect(toolbar).toBeVisible();
  await expect(markers).toHaveText(['`', '`']);
  for (const backward of [false, true]) {
    await document.locator('code').evaluate((element, backward) => {
      const text = element.firstChild;
      window.getSelection().setBaseAndExtent(text, backward ? text.length : 0, text, backward ? 0 : text.length);
    }, backward);
    await expect.poll(() => page.evaluate(() => window.getSelection().toString())).toBe('first second');
    await expect(toolbar).toBeVisible();
    await expect(markers).toHaveText(['`', '`']);
  }
  await toolbar.getByRole('button', { name: 'Inline code', exact: true }).hover();
  await expect(markers).toHaveCount(2);
  expect(await page.evaluate(() => editor.get())).toBe(markdown);
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(markers).toHaveCount(0);
  await expect(toolbar).toBeVisible();
});

test('inline code marker pointer exits preserve Markdown, clipboard, and instance isolation', async ({ page }) => {
  await page.evaluate(() => editor.set('`code`'));
  const document = page.locator('.ProseMirror').first();
  const markers = document.locator('.markian-inline-code-marker');
  const secondaryValue = await page.evaluate(() => secondary.get());
  for (const [width, theme] of [[960, 'light'], [390, 'dark']]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(theme => editor.setTheme(theme), theme);
    await document.locator('code').click();
    await expect(markers).toHaveText(['`', '`']);
    const background = await document.locator('code').evaluate(element => getComputedStyle(element).backgroundColor);
    await expect(markers.first()).toHaveCSS('background-color', background);
    const start = markers.first();
    const startBounds = await start.boundingBox();
    await start.click({ position: { x: startBounds.width * 0.75, y: startBounds.height / 2 } });
    await page.keyboard.type('X');
    expect(await page.evaluate(() => editor.get())).toBe('`Xcode`');
    await page.evaluate(() => editor.execute('undo'));
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    await start.click({ position: { x: 1, y: startBounds.height / 2 } });
    await expect(markers).toHaveCount(0);
    await page.keyboard.type('Before ');
    expect(await page.evaluate(() => editor.get())).toBe('Before `code`');
    await page.evaluate(() => editor.execute('undo'));
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowRight');
    const end = markers.last();
    const bounds = await end.boundingBox();
    await end.click({ position: { x: bounds.width * 0.75, y: bounds.height / 2 } });
    await expect(markers).toHaveCount(0);
    expect(await page.evaluate(() => editor.get())).toBe('`code`');
    await page.keyboard.type(' outside');
    expect(await page.evaluate(() => editor.get())).toBe('`code` outside');
    await page.evaluate(() => editor.execute('undo'));
    expect(await page.evaluate(() => editor.get())).toBe('`code`');
    await document.locator('code').click();
    await page.keyboard.press('Home');
    await page.keyboard.down('Shift');
    await page.keyboard.press('End');
    await page.keyboard.up('Shift');
    const copied = await document.evaluate(element => {
      const data = new DataTransfer();
      element.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
      return { text: data.getData('text/plain'), html: data.getData('text/html') };
    });
    expect(copied.text).toBe('code');
    expect(copied.html).not.toContain('markian-inline-code-marker');
    expect(await document.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.evaluate(() => editor.setReadOnly(true));
    await expect(markers).toHaveCount(0);
    await page.evaluate(() => editor.setReadOnly(false));
    expect(await page.evaluate(() => secondary.get())).toBe(secondaryValue);
    await expect(page.locator('.demo-secondary .markian-inline-code-marker')).toHaveCount(0);
  }
});

test('inline code boundaries activate for single characters and accommodate literal backticks', async ({ page }) => {
  const document = page.locator('.ProseMirror').first();
  await page.evaluate(() => editor.set('`x`'));
  await document.locator('code').click();
  await expect(document.locator('.markian-inline-code-marker')).toHaveText(['`', '`']);
  expect(await page.evaluate(() => editor.get())).toBe('`x`');
  await page.evaluate(() => editor.set('`` a`b ``'));
  await document.locator('code').click({ position: { x: 18, y: 7 } });
  await expect(document.locator('.markian-inline-code-marker')).toHaveText(['``', '``']);
  expect(equivalentMarkdown('`` a`b ``', await page.evaluate(() => editor.get()))).toBe(true);
  await page.evaluate(() => { editor.setMode('raw'); editor.setMode('visual'); });
  await expect(document.locator('code')).toHaveText('a`b');
});

for (const exit of ['ArrowRight', 'backtick']) test(`paired backticks create inline code with ${exit} exit and undo`, async ({ page }) => {
  await page.evaluate(() => editor.set(''));
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.type('``');
  await expect(page.locator('.ProseMirror p').first()).toHaveText('``');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.type('code');
  await expect(page.locator('.ProseMirror p code').first()).toHaveText('code');
  await expect(page.locator('.ProseMirror').first().locator('.markian-inline-code-marker')).toHaveText(['`', '`']);
  if (exit === 'backtick') await page.keyboard.type('`');
  else await page.keyboard.press(exit);
  await expect(page.locator('.ProseMirror').first().locator('.markian-inline-code-marker')).toHaveCount(0);
  await page.keyboard.type(' normal');
  const value = await page.evaluate(() => editor.get());
  expect(value.trim()).toBe('`code` normal');
  expect(value).not.toMatch(/[\u200b\u2060\ufeff]/u);
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).not.toBe(value);
  await page.evaluate(() => editor.execute('redo'));
  expect(await page.evaluate(() => editor.get())).toBe(value);
});

for (const contentStyle of ['default', 'host']) test(`code block menu focuses an empty editable line between the fences (${contentStyle} styles)`, async ({ page }, testInfo) => {
  if (contentStyle === 'host') {
    await page.route('**/host-fence-content.css', route => route.fulfill({
      contentType: 'text/css',
      body: '.markdown-body pre { padding: 16px; line-height: 1.45; } .markdown-body pre code { display: inline; white-space: pre; line-height: inherit; }',
    }));
    await page.evaluate(async () => {
      editor.destroy();
      window.editor = Markian.create(document.querySelector('#editor'), {
        markdown: '',
        markdownCssUrls: ['/host-fence-content.css'],
        markdownCssClasses: ['markdown-body'],
        extensions: { code: { enabled: true } },
      });
      await editor.ready;
    });
  }
  const secondary = await page.evaluate(() => window.secondary.get());
  for (const [width, theme] of [[960, 'light'], [390, 'dark']]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(theme => { editor.setTheme(theme); editor.set(''); }, theme);
    const root = page.locator('[data-markian]').first();
    const prose = root.locator('.ProseMirror');
    await prose.click();
    await (await revealCommand(root, 'codeblock')).click();
    const block = prose.locator('.markian-fenced-code');
    const code = block.locator(':scope > code');
    await expect(prose).toBeFocused();
    await expect(block.locator('.markian-code-fence-opening')).toBeVisible();
    await expect(code).toHaveCSS('display', 'block');
    await expect.poll(() => code.evaluate(element => {
      const selection = getSelection();
      const range = selection.getRangeAt(0);
      const body = element.getBoundingClientRect();
      const opening = element.previousElementSibling.getBoundingClientRect();
      const closing = element.parentElement.querySelector('.markian-code-fence-closing').getBoundingClientRect();
      const caret = range.getBoundingClientRect();
      return selection.isCollapsed && element.contains(selection.anchorNode) && body.height > 0
        && body.top >= opening.bottom && closing.top >= body.bottom
        && (caret.height === 0 || (caret.top >= body.top && caret.bottom <= body.bottom));
    })).toBe(true);
    await root.screenshot({ path: testInfo.outputPath(`empty-code-${theme}.png`), caret: 'initial' });
    await page.locator('.demo-secondary .ProseMirror').click();
    await expect(code).toHaveCSS('display', 'block');
    expect(await code.evaluate(element => element.getBoundingClientRect().width)).toBeGreaterThan(20);
    await code.click({ position: { x: 8, y: 8 } });
    await expect.poll(() => code.evaluate(element => element.contains(getSelection().anchorNode))).toBe(true);
    await expect(prose).toBeFocused();
    await page.keyboard.type('typed');
    await expect(code).toHaveText('typed');
    expect(await page.evaluate(() => editor.get())).toBe('```\ntyped\n```');
    expect(await page.evaluate(() => window.secondary.get())).toBe(secondary);
  }
});

for (const [key, backward] of [['ArrowRight', false], ['ArrowDown', false], ['ArrowLeft', true], ['ArrowUp', true]]) {
  for (const language of ['unknown', 'javascript']) test(`${key} activates adjacent ${language} code at the body boundary`, async ({ page }) => {
    const markdown = `Before\n\n\`\`\`${language}\nconst first = 1;\nconst last = 2;\n\`\`\`\n\nAfter`;
    await page.evaluate(markdown => editor.set(markdown), markdown);
    const root = page.locator('[data-markian]').first();
    const prose = root.locator('.ProseMirror');
    const paragraph = prose.locator(':scope > p').nth(backward ? 1 : 0);
    const block = prose.locator('.markian-fenced-code');
    if (language === 'javascript') await expect(block.locator('.tok-keyword').first()).toHaveText('const');
    await paragraph.click();
    await page.keyboard.press(backward ? 'Home' : 'End');
    await page.keyboard.press(key);
    await expect(prose).toBeFocused();
    await expect(block.locator('.markian-code-fence-opening')).toBeVisible();
    const code = block.locator(':scope > code');
    await expect.poll(() => code.evaluate((element, backward) => {
      const selection = getSelection();
      if (!selection.isCollapsed || !element.contains(selection.anchorNode)) return false;
      const prefix = document.createRange();
      prefix.setStart(element, 0);
      prefix.setEnd(selection.anchorNode, selection.anchorOffset);
      return prefix.toString().length === (backward ? element.textContent.length : 0);
    }, backward)).toBe(true);
    await page.keyboard.type('X');
    await expect(code).toHaveText(backward ? 'const first = 1;\nconst last = 2;X' : 'Xconst first = 1;\nconst last = 2;');
    expect(await page.evaluate(() => editor.get())).toContain(backward ? 'const last = 2;X' : 'Xconst first = 1;');
  });
}

for (const language of ['unknown', 'javascript']) test(`clicking ${language} code keeps the clicked source offset when fences appear`, async ({ page }) => {
  const body = 'const first = 1;\nconst second = "text";';
  const markdown = '```' + language + '\n' + body + '\n```';
  await page.evaluate(markdown => editor.set(markdown), markdown);
  const block = page.locator('[data-markian]').first().locator('.ProseMirror .markian-fenced-code');
  for (const offset of [9, 25]) {
    const preview = block.locator(language === 'javascript' ? '.markian-code-preview > code' : ':scope > code');
    if (language === 'javascript') await expect(preview.locator('.tok-keyword').first()).toHaveText('const');
    const point = await preview.evaluate((element, offset) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let text = walker.nextNode();
      while (text && offset >= text.textContent.length) {
        offset -= text.textContent.length;
        text = walker.nextNode();
      }
      const range = document.createRange();
      range.setStart(text, offset);
      range.setEnd(text, offset + 1);
      const rect = range.getBoundingClientRect();
      return { x: rect.left + rect.width * 0.1, y: rect.top + rect.height / 2 };
    }, offset);
    await page.mouse.click(point.x, point.y);
    await expect(block.locator('.markian-code-fence-opening')).toBeVisible();
    await page.keyboard.type('X');
    await expect(block.locator(':scope > code')).toHaveText(body.slice(0, offset) + 'X' + body.slice(offset));
    await page.evaluate(markdown => editor.set(markdown), markdown);
    await page.locator('.demo-secondary .ProseMirror').click();
  }
});

test('active code fences expose language editing and a keyboard exit at document end', async ({ page }) => {
  await page.evaluate(() => editor.set(''));
  const root = page.locator('[data-markian]').first();
  const prose = root.locator('.ProseMirror');
  await prose.click();
  await page.keyboard.type('```php');
  await page.keyboard.press('Enter');
  const block = prose.locator('.markian-fenced-code');
  await expect(block.locator('.markian-code-fence-opening')).toBeVisible();
  await expect(block.locator('.markian-code-fence-closing')).toHaveText('```');
  await expect(block.getByRole('textbox', { name: 'Code block language' })).toHaveValue('php');
  await page.keyboard.type('echo 1;');
  const language = block.getByRole('textbox', { name: 'Code block language' });
  await language.fill('custom-language');
  await page.keyboard.press('Control+z');
  await expect(language).toHaveValue('php');
  await page.keyboard.press('Control+Shift+z');
  await expect(language).toHaveValue('custom-language');
  await page.keyboard.press('Enter');
  await expect(prose).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await expect(block.locator(':scope > code')).toHaveText('echo 1');
  await expect(block.locator('.markian-code-fence-closing')).toBeVisible();
  await page.keyboard.type(';');
  await page.keyboard.press('ArrowDown');
  await expect(block.locator('.markian-code-fence-closing')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.type('Outside');
  expect(await page.evaluate(() => editor.get())).toBe('```custom-language\necho 1;\n```\n\nOutside');
  await expect(block.locator('.markian-code-fence-opening')).toBeHidden();
  await expect(prose.locator('p').last()).toHaveText('Outside');
});

for (const [name, body, following] of [
  ['document end', 'value', ''],
  ['existing prose', 'value', '\n\nFollowing'],
  ['empty code', '', ''],
]) test(`Right Arrow leaves code with a prose caret at ${name}`, async ({ page }) => {
  await page.evaluate(markdown => editor.set(markdown), '```unknown\n' + body + '\n```' + following);
  const prose = page.locator('.ProseMirror').first();
  const block = prose.locator('.markian-fenced-code');
  await prose.focus();
  await block.locator('.markian-code-language').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowRight');
  const paragraph = prose.locator(':scope > p').last();
  await expect(prose).toBeFocused();
  await expect(paragraph).toBeVisible();
  await expect.poll(() => paragraph.evaluate(element => {
    const selection = getSelection();
    return selection.isCollapsed && selection.anchorOffset === 0 && element.contains(selection.anchorNode);
  })).toBe(true);
  await expect(block.locator('.markian-code-fence-closing')).toBeHidden();
  expect(await block.locator(':scope > code').textContent()).toBe(body);
  await page.keyboard.type('Outside');
  expect(await paragraph.textContent()).toBe('Outside' + (following ? 'Following' : ''));
  expect(await block.locator(':scope > code').textContent()).toBe(body);
});

test('code fence pointer boundaries preserve source and permit editing before and after the block', async ({ page }) => {
  await page.evaluate(() => editor.set('```unknown\nvalue\n```'));
  const prose = page.locator('.ProseMirror').first();
  const block = prose.locator('.markian-fenced-code');
  await block.locator(':scope > code').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Delete');
  await expect(block.locator(':scope > code')).toHaveText('alue');
  await expect(block.locator('.markian-code-fence-opening')).toBeVisible();
  await block.locator('.markian-code-fence-closing').click();
  await page.keyboard.type('After');
  await block.locator(':scope > code').click();
  const ticks = block.locator('.markian-code-fence-opening > span');
  const bounds = await ticks.boundingBox();
  await ticks.click({ position: { x: bounds.width * 0.25, y: bounds.height / 2 } });
  await page.keyboard.type('Before');
  expect(await page.evaluate(() => editor.get())).toBe('Before\n\n```unknown\nalue\n```\n\nAfter');
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).not.toContain('Before');
});

test('highlighted code switches to native fence editing and can hide the expanded editor button', async ({ page }) => {
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: 'Before\n\n```javascript\nconst value = 1;\n```\n\nAfter',
      extensions: { code: { enabled: true, config: { showExpandButton: false } } },
    });
    await editor.ready;
  });
  const root = page.locator('[data-markian]').first();
  const block = root.locator('.ProseMirror .markian-fenced-code');
  await expect(block.locator('.tok-keyword')).toHaveText('const');
  await expect(root.getByRole('button', { name: 'Expand code block' })).toHaveCount(0);
  await block.locator('.markian-code-preview > code').click();
  await expect(block.locator('.markian-code-fence-opening')).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.type(' // edited');
  expect(await page.evaluate(() => editor.get())).toContain('const value = 1; // edited');
  const value = await page.evaluate(() => editor.get());
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(block.locator('.markian-code-fence-opening')).toBeHidden();
  await expect(block.getByRole('textbox', { name: 'Code block language', includeHidden: true })).toBeDisabled();
  expect(await page.evaluate(() => editor.get())).toBe(value);
  await page.evaluate(() => editor.setReadOnly(false));
});

test('native code Enter copies leading indentation and preserves selection replacement and history', async ({ page }) => {
  const prose = page.locator('[data-markian]').first().locator('.ProseMirror');
  for (const [body, from, to, expected] of [
    ['    first', 9, 9, '    first\n    X'],
    ['  if (ready) {', 14, 14, '  if (ready) {\n  X'],
    ['  first\n    second', 18, 18, '  first\n    second\n    X'],
    ['    ', 4, 4, '    \n    X'],
    ['    first', 2, 2, '  \n  X  first'],
    ['  first\n    second', 4, 14, '  fi\n  Xcond'],
    ['\tfirst', 6, 6, '\tfirst\n    X'],
    ['first', 5, 5, 'first\nX'],
  ]) {
    await page.evaluate(body => editor.set('```unknown\n' + body + '\n```'), body);
    const code = prose.locator('.markian-fenced-code > code');
    await code.click();
    await code.evaluate((element, { from, to }) => {
      getSelection().setBaseAndExtent(element.firstChild, from, element.firstChild, to);
      document.dispatchEvent(new Event('selectionchange'));
    }, { from, to });
    await expect.poll(() => page.evaluate(() => getSelection().anchorOffset)).toBe(from);
    await page.keyboard.press('Enter');
    await expect(prose).toBeFocused();
    await expect(code).toHaveText(expected.replace('X', ''));
    await page.evaluate(() => editor.execute('undo'));
    await expect(code).toHaveText(body);
    await page.evaluate(() => editor.execute('redo'));
    await page.keyboard.type('X');
    await expect(code).toHaveText(expected);
    expect(await page.evaluate(() => editor.get())).toBe('```unknown\n' + expected + '\n```');
  }
  const value = await page.evaluate(() => editor.get());
  await page.evaluate(() => editor.setReadOnly(true));
  await prose.focus();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => editor.get())).toBe(value);
});

for (const tabWidth of [undefined, 2]) test(`native code Tab and Shift-Tab use space tab stops (${tabWidth ?? 'default'})`, async ({ page }) => {
  await page.evaluate(async tabWidth => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: '```text\nab\n  cd\nlast\tkeep\n```', tabWidth });
    await editor.ready;
  }, tabWidth);
  const width = tabWidth ?? 4;
  const root = page.locator('[data-markian]').first();
  const prose = root.locator('.ProseMirror');
  const code = prose.locator('pre > code');
  const body = () => code.textContent();
  await code.click({ position: { x: 8, y: 8 } });
  await code.evaluate(element => {
    getSelection().setBaseAndExtent(element.firstChild, 1, element.firstChild, 1);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await expect.poll(() => page.evaluate(() => getSelection().anchorOffset)).toBe(1);
  await page.keyboard.press('Tab');
  expect(await body()).toBe('a' + ' '.repeat(width - 1) + 'b\n  cd\nlast\tkeep');
  await expect(prose).toBeFocused();
  await page.evaluate(() => editor.execute('undo'));
  expect(await body()).toBe('ab\n  cd\nlast\tkeep');
  await code.evaluate(element => {
    getSelection().setBaseAndExtent(element.firstChild, 8, element.firstChild, 0);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await expect.poll(() => page.evaluate(() => getSelection().toString())).toBe('ab\n  cd\n');
  await page.keyboard.press('Tab');
  expect(await body()).toBe(' '.repeat(width) + 'ab\n    cd\nlast\tkeep');
  expect(await page.evaluate(() => getSelection().anchorOffset > getSelection().focusOffset)).toBe(true);
  await page.keyboard.press('Shift+Tab');
  expect(await body()).toBe('ab\n' + ' '.repeat(width === 4 ? 0 : 2) + 'cd\nlast\tkeep');
  expect(await page.evaluate(() => getSelection().anchorOffset > getSelection().focusOffset)).toBe(true);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Home');
  await prose.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', '\tX\tY\n\tZ');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  expect(await body()).toContain(' '.repeat(width) + 'X' + ' '.repeat(width - 1) + 'Y\n' + ' '.repeat(width) + 'Z');
  expect(await body()).toContain('last\tkeep');
  await page.evaluate(() => editor.setReadOnly(true));
  const unchanged = await body();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  expect(await body()).toBe(unchanged);
  await page.evaluate(() => editor.setReadOnly(false));
  await code.click({ position: { x: 8, y: 8 } });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(prose).not.toBeFocused();
});

for (const extension of ['code', 'mermaid']) test(`${extension} workspace shares space indentation and pasted-tab conversion`, async ({ page }) => {
  if (extension === 'mermaid') {
    await page.addStyleTag({ url: '/dist/extensions/mermaid.css' });
    await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
  }
  await page.evaluate(async extension => {
    editor.destroy();
    if (extension === 'mermaid') Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: '```' + (extension === 'mermaid' ? 'mermaid' : 'text') + '\nab\n  cd\nlast\tkeep\n```',
      tabWidth: 2,
      extensions: { [extension]: { enabled: true, config: extension === 'mermaid' ? { renderer: { render: () => '<svg xmlns="http://www.w3.org/2000/svg"><text>Diagram</text></svg>' } } : {} } },
    });
    await editor.ready;
    editor.openView(extension, editor.getCodeTarget());
  }, extension);
  const source = page.locator('[data-markian]').first().locator('.cm-content');
  await source.click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Tab');
  await expect(source).toBeFocused();
  expect(await page.evaluate(() => editor.getActiveSession().get())).toBe('a b\n  cd\nlast\tkeep');
  await page.evaluate(extension => editor.execute(extension + ':undo'), extension);
  expect(await page.evaluate(() => editor.getActiveSession().get())).toBe('ab\n  cd\nlast\tkeep');
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => editor.getActiveSession().get())).toBe('  ab\n    cd\n  last\tkeep');
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => editor.getActiveSession().get())).toBe('ab\n  cd\nlast\tkeep');
  await page.keyboard.press('Control+Home');
  await source.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', '\tX\tY\n\tZ');
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  expect(await page.evaluate(() => editor.getActiveSession().get())).toBe('  X Y\n  Zab\n  cd\nlast\tkeep');
  await page.evaluate(extension => editor.execute(extension + ':undo'), extension);
  expect(await page.evaluate(() => editor.getActiveSession().get())).toBe('ab\n  cd\nlast\tkeep');
  await page.evaluate(() => editor.setReadOnly(true));
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => editor.getActiveSession().get())).toBe('ab\n  cd\nlast\tkeep');
});

for (const [width, theme] of [[960, 'light'], [390, 'dark']]) test(`code block toolbar stays at the block top right (${theme}, ${width})`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(theme => {
    editor.setTheme(theme);
    editor.set('```custom\n' + Array.from({ length: 40 }, (_, index) => `Line ${index}`).join('\n') + '\n```\n\nAfter');
  }, theme);
  const root = page.locator('[data-markian]').first();
  const block = root.locator('.ProseMirror pre').first();
  const toolbar = root.getByRole('toolbar', { name: 'Selection commands' });
  await block.locator(':scope > code').click({ position: { x: 10, y: 10 } });
  await root.evaluate(element => element.scrollIntoView({ block: 'start' }));
  await root.locator('.markian-visual').evaluate(element => { element.scrollTop = 0; });
  const expectCorner = async () => {
    await expect(toolbar).toBeVisible();
    const bounds = await block.boundingBox();
    const controls = await toolbar.boundingBox();
    expect(Math.abs(controls.y - bounds.y - 4)).toBeLessThan(1);
    expect(Math.abs(controls.x + controls.width - bounds.x - bounds.width + 4)).toBeLessThan(1);
    expect(controls.x).toBeGreaterThanOrEqual(bounds.x);
  };
  await expectCorner();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+End');
  await expect.poll(() => page.evaluate(() => getSelection().toString())).not.toBe('');
  await expectCorner();
  await block.locator('.markian-code-language').focus();
  await expectCorner();
  const surface = root.locator('.markian-visual');
  await surface.evaluate(element => { element.scrollTop = 16; });
  await expect.poll(() => surface.evaluate(element => element.scrollTop)).toBe(16);
  await expect.poll(async () => {
    const bounds = await block.boundingBox();
    const controls = await toolbar.boundingBox();
    return Math.abs(controls.y - bounds.y - 4);
  }).toBeLessThan(1);
  await surface.evaluate(element => { element.scrollTop = 150; });
  await expect(toolbar).toBeHidden();
  await surface.evaluate(element => { element.scrollTop = 0; });
  await expectCorner();
  await expect(page.locator('[data-markian]').nth(1).locator('.markian-floating')).toBeHidden();
  await testInfo.attach('code-block-toolbar', { body: await root.screenshot(), contentType: 'image/png' });
});

test('active fences keep selection, empty code, clipboard and layout local in light and dark editors', async ({ page }, testInfo) => {
  const prose = page.locator('.ProseMirror').first();
  const secondaryValue = await page.evaluate(() => secondary.get());
  for (const [width, theme] of [[960, 'light'], [390, 'dark']]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(theme => { editor.setTheme(theme); editor.set('`````custom\nfirst\n````\nlast\n`````'); }, theme);
    const block = prose.locator('.markian-fenced-code');
    const code = block.locator(':scope > code');
    await code.click();
    await expect(block.locator('.markian-code-fence-closing')).toHaveText('`````');
    await code.evaluate(element => {
      const text = element.firstChild;
      window.getSelection().setBaseAndExtent(text, 0, text, text.length);
    });
    await expect(block.locator('.markian-code-fence-opening')).toBeVisible();
    const copied = await prose.evaluate(element => {
      const data = new DataTransfer();
      element.dispatchEvent(new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true }));
      return { text: data.getData('text/plain'), html: data.getData('text/html') };
    });
    expect(copied.text).toBe('first\n````\nlast');
    expect(copied.html).not.toContain('markian-code-fence');
    await page.keyboard.press('Backspace');
    await expect(code).toHaveText('');
    await expect(block.locator('.markian-code-fence-closing')).toBeVisible();
    await page.keyboard.type('New code');
    expect(await page.evaluate(() => editor.get())).toBe('```custom\nNew code\n```');
    await expect.poll(() => prose.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath(`fence-${theme}-${width}.png`) });
    expect(await page.evaluate(() => secondary.get())).toBe(secondaryValue);
    await expect(page.locator('.demo-secondary .markian-code-fence:visible')).toHaveCount(0);
  }
});

test('new Mermaid fence stays editable until exit and then requires the diagram editor', async ({ page }) => {
  await page.addStyleTag({ url: '/dist/extensions/mermaid.css' });
  await page.addScriptTag({ url: '/dist/extensions/mermaid.min.js' });
  await page.evaluate(async () => {
    Markian.registerExtension('mermaid', MarkianMermaid.mermaidExtension);
    editor.destroy();
    window.draftDiagramRenders = 0;
    window.editor = Markian.create(document.querySelector('#editor'), {
      markdown: '',
      extensions: { mermaid: { enabled: true, config: { renderer: { render: () => {
        draftDiagramRenders++;
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><text x="10" y="20">Diagram</text></svg>';
      } } } } },
    });
    await editor.ready;
  });
  const root = page.locator('[data-markian]').first();
  const prose = root.locator('.ProseMirror');
  await prose.click();
  await page.keyboard.type('```mermaid');
  await page.keyboard.press('Enter');
  await page.keyboard.type('flowchart LR');
  await page.keyboard.press('Enter');
  await page.keyboard.type('A --> B');
  await expect(prose.locator('.markian-diagram')).toHaveCount(0);
  expect(await page.evaluate(() => draftDiagramRenders)).toBe(0);
  await prose.locator('.markian-code-fence-closing').click();
  await page.keyboard.type('After');
  await expect(prose.locator('.markian-diagram')).toHaveAttribute('data-state', 'ready');
  await page.evaluate(() => { editor.setReadOnly(true); editor.setReadOnly(false); });
  await prose.locator('.markian-diagram-viewport').click();
  await expect(prose.locator('.markian-code-fence-opening')).toBeHidden();
  await prose.getByRole('button', { name: 'Edit diagram', exact: true }).click();
  await expect(root).toHaveAttribute('data-view', 'mermaid');
  expect(await page.evaluate(() => editor.get())).toContain('```mermaid\nflowchart LR\nA --> B\n```');
});

for (const fence of ['```', '````', '```javascript', '````c++', '~~~', '~~~~c++']) {
  for (const submit of ['Enter', 'Space']) test(`typed fence ${fence} converts on ${submit}`, async ({ page }) => {
    await page.evaluate(() => editor.set(''));
    await page.locator('.ProseMirror').first().click();
    await page.keyboard.type(fence);
    await expect(page.locator('.ProseMirror pre').first()).toHaveCount(0);
    await page.keyboard.press(submit);
    const code = page.locator('.ProseMirror pre code').first();
    await expect(code).toHaveCount(1);
    await page.keyboard.type('literal `code` *text*');
    await expect(code).toHaveText('literal `code` *text*');
    await expect(code).toHaveClass(`language-${fence.replace(/^[`~]+/, '')}`);
    await expect(code.locator('code')).toHaveCount(0);
    expect(await page.evaluate(() => editor.get())).toContain('literal `code` *text*');
  });
}

for (const marker of ['```', '~~~']) test(`typing ${marker} creates a code fence without source damage`, async ({ page }) => {
  await page.evaluate(() => editor.set(''));
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.type(marker + 'text ');
  await page.keyboard.type('literal *code*');
  await expect(page.locator('.ProseMirror pre code').first()).toContainText('literal *code*');
  expect(await page.evaluate(() => editor.get())).toContain('literal *code*');
});

test('host-created block views retain draft history through Help and get shared controls', async ({ page }) => {
  const result = await page.evaluate(async () => {
    let handle;
    editor.getViews().insert({ id: 'host-code', mount({ element, session }) {
      handle = editor.createSourceEditor(element, session.get(), value => session.set(value));
      return () => handle.destroy();
    } });
    const root = editor.element.querySelector('.ProseMirror pre code');
    root.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    return { registered: true };
  });
  expect(result.registered).toBe(true);
  await page.locator('.ProseMirror pre code').first().click();
  await page.evaluate(() => { editor.openView('host-code', editor.getCodeTarget()); editor.getActiveSession().set('new draft'); });
  await expect(page.locator('[data-markian]').first().locator('[data-command="search"]')).toBeEnabled();
  await page.evaluate(() => editor.execute('help'));
  expect(await page.evaluate(() => {
    try { editor.getActiveSession().set('wrong'); return false; } catch { return true; }
  })).toBe(true);
  expect(await page.evaluate(() => editor.get())).toContain('new draft');
  await page.evaluate(() => { editor.back(); editor.back(); });
  expect(await page.evaluate(() => editor.get())).toContain('new draft');
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toContain('hello, world');
});

test('cancelled image insertion settles even when the host ignores its signal', async ({ page }) => {
  await page.evaluate(async () => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: 'Before', onImageInsert: () => new Promise(() => {}) });
    await editor.ready;
    window.imageOperation = editor.insertImage(new Blob(['raster'], { type: 'image/png' })).catch(error => error.message);
  });
  await page.getByRole('button', { name: 'Cancel image insertion', exact: true }).click();
  expect(await page.evaluate(() => window.imageOperation)).toContain('cancelled');
  await expect(page.getByRole('button', { name: 'Retry image', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove pending image', exact: true }).click();
  await page.evaluate(() => editor.whenIdle());
  expect(await page.evaluate(() => editor.get())).toBe('Before');
});

test('right arrow leaves inline code without invisible content', async ({ page }) => {
  await page.evaluate(() => editor.set('`code`'));
  await page.locator('.ProseMirror code').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type(' outside');
  const value = await page.evaluate(() => editor.get());
  expect(value.trim()).toBe('`code` outside');
  expect(value).not.toMatch(/[\u200b\u2060\ufeff]/u);
});

test('double-tilde strikethrough typing remains available beside fence input', async ({ page }) => {
  await page.evaluate(() => editor.set(''));
  await page.locator('.ProseMirror').first().click();
  await page.keyboard.type('~~removed~~');
  await expect(page.locator('.ProseMirror del').first()).toHaveText('removed');
});

test('task checkboxes toggle as one edit and permissions block pointer mutation', async ({ page }) => {
  await page.evaluate(() => editor.set('- [ ] Pending'));
  const task = page.locator('.ProseMirror input[type="checkbox"]').first();
  await expect(task).not.toBeChecked();
  await task.click();
  expect(await page.evaluate(() => editor.get())).toContain('[x] Pending');
  await page.evaluate(() => editor.execute('undo'));
  expect(await page.evaluate(() => editor.get())).toContain('[ ] Pending');
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(task).toBeDisabled();
  await page.evaluate(() => editor.setReadOnly(false));
  await expect(task).toBeEnabled();
});

test('alignment from a body cell updates its GFM column and survives both modes', async ({ page }) => {
  await page.evaluate(() => editor.set('| A | B |\n| --- | --- |\n| C | D |'));
  const table = page.locator('.ProseMirror table').first();
  await table.locator('td').first().click();
  await page.evaluate(() => editor.execute('table:right'));
  const markdown = await page.evaluate(() => editor.get());
  expect(markdown).toMatch(/-+:/);
  await page.evaluate(() => { editor.setMode('raw'); editor.setMode('visual'); });
  await expect(table.locator('th').first()).toHaveCSS('text-align', 'right');
  await expect(table.locator('td').first()).toHaveCSS('text-align', 'right');
  await table.locator('td').first().click();
  await page.evaluate(() => editor.execute('table:header'));
  await expect(table.locator('th').first()).toHaveText('C');
  await page.evaluate(() => editor.execute('undo'));
  await expect(table.locator('th').first()).toHaveText('A');
});

test('late link suggestions cannot replace a newer query or survive permission changes', async ({ page }) => {
  await page.evaluate(async () => {
    editor.destroy();
    window.resolveSuggestions = {};
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: 'Links', onLinkSuggest: ({ query }) => new Promise(resolve => { window.resolveSuggestions[query] = resolve; }) });
    await editor.ready;
    await editor.execute('link');
  });
  const destination = page.getByLabel('Link destination', { exact: true });
  await destination.fill('old');
  await expect.poll(() => page.evaluate(() => Boolean(window.resolveSuggestions.old))).toBe(true);
  await destination.fill('new');
  await expect.poll(() => page.evaluate(() => Boolean(window.resolveSuggestions.new))).toBe(true);
  await page.evaluate(() => { window.resolveSuggestions.new([{ label: 'New result', destination: 'new.md' }]); window.resolveSuggestions.old([{ label: 'Obsolete result', destination: 'old.md' }]); });
  await expect(page.getByRole('button', { name: 'New result', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Obsolete result', exact: true })).toHaveCount(0);
  await page.evaluate(() => editor.setReadOnly(true));
  await expect(page.getByRole('dialog', { name: 'Link', exact: true })).toHaveCount(0);
});

test('pending image results are cancelled on permission changes and cannot mutate afterward', async ({ page }) => {
  const result = await page.evaluate(async () => {
    editor.destroy();
    let finish;
    let signal;
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: 'Before', onImageInsert: context => { signal = context.signal; return new Promise(resolve => { finish = resolve; }); } });
    await editor.ready;
    const operation = editor.insertImage(new Blob(['raster'], { type: 'image/png' })).catch(error => error.message);
    editor.setDisabled(true);
    finish({ destination: 'images/late.png' });
    return { error: await operation, aborted: signal.aborted, value: editor.get() };
  });
  expect(result.aborted).toBe(true);
  expect(result.error).toContain('stale');
  expect(result.value).toBe('Before');
});

test('native forms cannot submit a pending image and recover after explicit removal', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const form = document.createElement('form');
    const textarea = document.createElement('textarea');
    form.append(textarea);
    document.body.append(form);
    const instance = Markian.create(textarea, { markdown: 'Before', onImageInsert: () => new Promise(() => {}) });
    await instance.ready;
    const insertion = instance.insertImage(new Blob(['image'], { type: 'image/png' })).catch(() => undefined);
    const pending = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(pending);
    instance.element.querySelector('[aria-label="Cancel image insertion"]').click();
    await insertion;
    instance.element.querySelector('[aria-label="Remove pending image"]').click();
    const removed = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(removed);
    await instance.whenIdle();
    const value = textarea.value;
    instance.destroy();
    form.remove();
    return { pending: pending.defaultPrevented, removed: removed.defaultPrevented, value };
  });
  expect(result).toEqual({ pending: true, removed: false, value: 'Before' });
});

for (const theme of ['light', 'dark']) for (const width of [1440, 390]) test(`search and destination controls fit (${theme}, ${width})`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(async theme => { editor.setTheme(theme); await editor.execute('search'); }, theme);
  const root = page.locator('[data-markian]').first();
  const panel = root.locator('.markian-search');
  await panel.getByLabel('Find', { exact: true }).fill('notes');
  expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('search.png') });
  await panel.getByRole('button', { name: 'Close search', exact: true }).click();
  await page.evaluate(() => editor.execute('link'));
  const link = root.getByRole('dialog', { name: 'Link', exact: true });
  await expect(link.getByLabel('Link destination')).toBeFocused();
  expect(await link.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('link.png') });
});

test('touch table controls insert rows without a context-menu gesture', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.goto(baseURL);
  await page.evaluate(async () => { await editor.ready; editor.set('| A | B |\n| --- | --- |\n| C | D |'); });
  const root = page.locator('[data-markian]').first();
  await root.locator('td').first().tap();
  await root.locator('.markian-floating').getByRole('button', { name: 'Insert row below', exact: true }).tap();
  await expect(root.locator('table tr')).toHaveCount(3);
  await context.close();
});

test('construction-time schema mappings round trip and reject late registration', async ({ page }) => {
  const result = await page.evaluate(async () => {
    Markian.registerExtension('schema-fixture', () => ({ init(instance) {
      return instance.getSchema().insert({
        id: 'fixture_rule',
        schema: { group: 'block', atom: true, toDOM: () => ['hr', { 'data-fixture': 'mapped' }] },
        fromMarkdown: node => node.type === 'thematicBreak' ? {} : null,
        toMarkdown: () => ({ type: 'thematicBreak' }),
      });
    } }));
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), { markdown: '***\n\nText', extensions: { 'schema-fixture': { enabled: true } } });
    await editor.ready;
    let error = '';
    try { editor.getSchema().insert({ id: 'late' }); } catch (failure) { error = failure.message; }
    return { mapped: !!editor.element.querySelector('[data-fixture="mapped"]'), value: editor.get(), error, mode: editor.activeView };
  });
  expect(result.mapped).toBe(true);
  expect(result.mode).toBe('visual');
  expect(result.value).toContain('***');
  expect(result.error).toContain('closed');
});

test('destruction during asynchronous initialization disposes late contributions', async ({ page }) => {
  const result = await page.evaluate(async () => {
    let release;
    let cleaned = 0;
    Markian.registerExtension('delayed', () => ({ async init() {
      await new Promise(resolve => { release = resolve; });
      return () => { cleaned++; };
    } }));
    editor.destroy();
    const host = document.querySelector('#editor');
    const pending = Markian.create(host, { markdown: 'Retained', extensions: { delayed: { enabled: true } } });
    pending.destroy();
    release();
    let rejected = false;
    try { await pending.ready; } catch { rejected = true; }
    return { cleaned, rejected, restored: !host.hidden };
  });
  expect(result).toEqual({ cleaned: 1, rejected: true, restored: true });
});

for (const fixture of corpus) test(`preservation corpus: ${fixture.name}`, async ({ page }) => {
  const initial = await page.evaluate(async markdown => {
    editor.destroy();
    window.editor = Markian.create(document.querySelector('#editor'), { markdown });
    await editor.ready;
    return { value: editor.get(), mode: editor.activeView };
  }, fixture.markdown);
  expect(initial.value).toBe(fixture.markdown);
  if (initial.mode === 'visual') {
    await page.locator('.ProseMirror').first().click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('x');
    await page.evaluate(() => editor.execute('undo'));
    expect(equivalentMarkdown(fixture.markdown, await page.evaluate(() => editor.get()))).toBe(true);
  } else {
    await page.evaluate(() => editor.execute('preview'));
    expect(await page.evaluate(() => editor.get())).toBe(fixture.markdown);
    expect(await page.evaluate(() => window.compromised)).toBeUndefined();
  }
});

async function createW8Editor(page, options) {
  await page.evaluate(async options => {
    const host = document.createElement('div'); host.style.height = '450px';
    document.querySelector('main').prepend(host);
    window.w8Editor = Markian.create(host, options);
    w8Editor.element.classList.add('w8-editor');
    await w8Editor.ready;
  }, options);
  return page.locator('.w8-editor');
}

test('raw SVG icons sanitize templates, commands and nested menus', async ({ page }) => {
  const requests = [];
  page.on('request', request => { if (request.url().includes('icons.invalid')) requests.push(request.url()); });
  const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 0 20 20" width="900" height="900" onload="window.svgExecuted=true"><title>Untrusted title</title><style>body{display:none}</style><script>window.svgExecuted=true</script><image href="https://icons.invalid/image.svg"/><use href="https://icons.invalid/use.svg#shape"/><foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><img src="https://icons.invalid/image.png"/></div></foreignObject><a href="https://icons.invalid/link"><g id="shared-icon"><path d="M5 1h18v18H5Z" fill="url(https://icons.invalid/paint.svg#color)"/><circle cx="10" cy="10" r="2" fill="currentColor"/></g></a></svg>';
  const root = await createW8Editor(page, { markdown: 'Start', templates: [{ id: 'svg', label: 'SVG template', icon, markdown: 'Inserted' }] });
  await page.evaluate(icon => {
    window.svgCalls = 0;
    w8Editor.getCommands().insert({ id: 'svg-command', label: 'SVG command', icon, views: ['visual'], run: () => { window.svgCalls++; } });
    w8Editor.getToolbar().insert({ id: 'svg-command', command: 'svg-command' }, 'insert');
    w8Editor.getToolbar().insert({ id: 'svg-menu', type: 'menu', label: 'SVG menu', icon, items: ['svg-command'] }, 'insert');
  }, icon);
  const icons = root.locator('svg[focusable="false"]');
  expect(await icons.count()).toBeGreaterThanOrEqual(4);
  for (const svg of await icons.all()) {
    await expect(svg).toHaveAttribute('viewBox', '4 0 20 20');
    await expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(await svg.getAttribute('width')).toBeNull();
    expect(await svg.getAttribute('height')).toBeNull();
    await expect(svg.locator('script, style, image, use, foreignObject, a, title, [id], [onload], [href]')).toHaveCount(0);
    expect(await svg.locator('path').getAttribute('fill')).toBeNull();
    await expect(svg.locator('circle')).toHaveAttribute('fill', 'currentColor');
  }
  const command = await revealCommand(root, 'svg-command');
  await command.click();
  expect(await page.evaluate(() => window.svgCalls)).toBe(1);
  await (await revealCommand(root, 'template:svg')).click();
  expect(await page.evaluate(() => w8Editor.get())).toContain('Inserted');
  expect(await page.evaluate(() => window.svgExecuted)).toBeUndefined();
  expect(requests).toEqual([]);
  expect(browserErrors.get(page)).toEqual([]);
});

test('raw SVG icons reject malformed and oversized configuration', async ({ page }) => {
  const failures = await page.evaluate(async () => {
    const failures = [];
    for (const icon of ['<svg>', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 0 24"><path d="M0 0h1"/></svg>', '<svg xmlns="http://www.w3.org/2000/svg">' + ' '.repeat(20000) + '</svg>']) {
      const host = document.createElement('div'); document.querySelector('main').append(host);
      let instance;
      try { instance = Markian.create(host, { markdown: 'Text', templates: [{ id: 'bad', label: 'Bad', icon, markdown: 'Text' }] }); await instance.ready; failures.push(false); }
      catch (error) { failures.push(/SVG|viewBox/.test(error.message)); }
      finally { instance?.destroy(); host.remove(); }
    }
    return failures;
  });
  expect(failures).toEqual([true, true, true]);
});

test('W8 templates automatically join the regular toolbar with a distinct icon', async ({ page }) => {
  await expect(page.locator('[data-markian] summary').filter({ hasText: /^Templates$/ })).toHaveCount(0);
  const root = await createW8Editor(page, { markdown: 'Start', templates: [{ id: 'fixed', label: 'Fixed note', markdown: 'Fixed note' }] });
  const summary = root.locator('summary').filter({ hasText: /^Templates$/ });
  await expect(summary).toHaveCount(1);
  const icon = await summary.locator('svg path').first().getAttribute('d');
  expect(icon).toBeTruthy();
  expect(icon).not.toBe(await root.locator('[data-command="code"] svg path').first().getAttribute('d'));
  await (await revealCommand(root, 'template:fixed')).click();
  expect(await page.evaluate(() => w8Editor.get())).toContain('Fixed note');
});

test('W8 template CSS stays scoped and survives preview and viewer updates', async ({ page }) => {
  await page.addStyleTag({ url: '/dist/markian-viewer.css' });
  await page.addScriptTag({ url: '/dist/markian-viewer.min.js' });
  const markdown = 'Press <kbd>Enter</kbd> now';
  const templates = [{ id: 'key', label: 'Key', markdown: '<kbd>{{selection}}</kbd>', css: 'kbd { border-radius: 7px; background-color: rgb(10, 90, 100); } button { outline: 7px solid red; }' }];
  const baseline = await page.locator('style[data-markian-template-styles]').count();
  const root = await createW8Editor(page, { markdown, allowedHtml: ['kbd'], templates });
  await page.evaluate(async ({ markdown, templates }) => {
    const styled = document.createElement('div'); styled.id = 'styled-viewer';
    const plain = document.createElement('div'); plain.id = 'plain-viewer';
    document.querySelector('main').append(styled, plain);
    window.styledViewer = MarkianViewer.create(styled, { markdown, allowedHtml: ['kbd'], templates });
    window.plainViewer = MarkianViewer.create(plain, { markdown, allowedHtml: ['kbd'] });
    await Promise.all([styledViewer.ready, plainViewer.ready]);
  }, { markdown, templates });
  const appearance = element => {
    const css = getComputedStyle(element);
    return [css.borderRadius, css.backgroundColor, css.borderTopWidth, css.borderBottomWidth, css.display];
  };
  const key = root.locator('.ProseMirror kbd');
  expect(await key.evaluate(appearance)).toEqual(['7px', 'rgb(10, 90, 100)', '1px', '2px', 'inline-block']);
  expect(await page.locator('#styled-viewer kbd').evaluate(appearance)).toEqual(await key.evaluate(appearance));
  expect(await page.locator('#plain-viewer kbd').evaluate(appearance)).not.toEqual(await key.evaluate(appearance));
  expect(await root.locator('button').first().evaluate(element => getComputedStyle(element).outlineWidth)).not.toBe('7px');
  await page.evaluate(async () => { await w8Editor.execute('preview'); await styledViewer.set('Press <kbd>Esc</kbd> now'); await styledViewer.setTheme('dark'); });
  expect(await root.locator('.markian-view kbd').evaluate(appearance)).toEqual(['7px', 'rgb(10, 90, 100)', '1px', '2px', 'inline-block']);
  await expect(page.locator('#styled-viewer kbd')).toHaveText('Esc');
  expect(await page.locator('#styled-viewer kbd').evaluate(appearance)).toEqual(['7px', 'rgb(10, 90, 100)', '1px', '2px', 'inline-block']);
  expect(await page.evaluate(() => w8Editor.get())).toBe(markdown);
  const rejected = await page.evaluate(() => {
    try { MarkianViewer.create(document.createElement('div'), { templates: [{ css: '@media print { kbd { color: red; } }' }] }); return false; }
    catch (error) { return error.message.includes('flat style rules'); }
  });
  expect(rejected).toBe(true);
  await page.evaluate(() => { w8Editor.destroy(); styledViewer.destroy(); plainViewer.destroy(); });
  await expect(page.locator('style[data-markian-template-styles]')).toHaveCount(baseline);
  expect(browserErrors.get(page)).toEqual([]);
});

test('W8 templates wrap literal selection with safe HTML and single-step undo', async ({ page }) => {
  const root = await createW8Editor(page, { markdown: 'Press Enter now', allowedHtml: ['kbd'], toolbar: [{ id: 'insert', type: 'group', items: ['templates', 'link'] }], templates: [
    { id: 'key', label: 'Key', hint: 'Keyboard key', markdown: '<kbd>{{selection}}</kbd>' },
    { id: 'bold', label: 'Strong', markdown: '**{{selection}}**' },
    { id: 'fixed', label: 'Fixed note', markdown: 'Fixed note' },
  ] });
  await expect(root.locator('summary').filter({ hasText: /^Templates$/ })).toHaveCount(1);
  await page.evaluate(() => { w8Editor.search({ query: 'Enter' }); w8Editor.selectSearch(0); });
  await (await revealCommand(root, 'template:key')).click();
  await expect(root.locator('.ProseMirror kbd')).toHaveText('Enter');
  expect(await page.evaluate(() => w8Editor.get())).toBe('Press <kbd>Enter</kbd> now');
  await page.evaluate(() => w8Editor.execute('undo'));
  expect(await page.evaluate(() => w8Editor.get())).toBe('Press Enter now');
  await page.evaluate(async () => {
    await w8Editor.execute('redo');
    w8Editor.setMode('raw'); w8Editor.setMode('visual');
  });
  await expect(root.locator('.ProseMirror kbd')).toHaveText('Enter');
  await page.evaluate(() => w8Editor.execute('preview'));
  await expect(root.locator('.markian-view kbd')).toHaveText('Enter');
  expect(browserErrors.get(page)).toEqual([]);
});

test('W8 empty HTML and Markdown templates keep typing at their placeholder', async ({ page }) => {
  const root = await createW8Editor(page, { markdown: 'Start', allowedHtml: ['kbd'], templates: [
    { id: 'key', label: 'Key', markdown: '<kbd>{{selection}}</kbd>' },
    { id: 'sentence', label: 'Sentence', markdown: 'Before {{selection}} after' },
  ] });
  const prose = root.locator('.ProseMirror');
  await prose.click(); await page.keyboard.press('End');
  await page.evaluate(() => w8Editor.execute('template:key'));
  await page.keyboard.type('Tab');
  await expect(prose.locator('kbd')).toHaveText('Tab');
  await page.evaluate(() => w8Editor.set('Start', { resetHistory: true }));
  await prose.click(); await page.keyboard.press('End');
  await page.evaluate(() => w8Editor.execute('template:sentence'));
  await page.keyboard.type('middle');
  expect(await page.evaluate(() => w8Editor.get())).toContain('Before middle after');
});

test('W8 source templates escape literal text, position caret and block read-only insertion', async ({ page }) => {
  const root = await createW8Editor(page, { markdown: '<literal> {{selection}}', initialMode: 'raw', allowedHtml: ['kbd'], templates: [
    { id: 'bold', label: 'Strong', markdown: '**{{selection}}**' },
    { id: 'key', label: 'Key', markdown: '<kbd>{{selection}}</kbd>' },
  ] });
  await root.locator('.cm-content').focus(); await page.keyboard.press('Control+Home'); await page.keyboard.press('Control+Shift+End');
  await page.evaluate(() => w8Editor.execute('template:bold'));
  expect(await page.evaluate(() => w8Editor.get())).toBe('**&lt;literal&gt; \\{\\{selection\\}\\}**');
  await page.evaluate(() => { w8Editor.set('', { pending: 'discard', resetHistory: true }); });
  await root.locator('.cm-content').focus();
  await page.evaluate(() => w8Editor.execute('template:key'));
  await page.keyboard.type('Esc');
  expect(await page.evaluate(() => w8Editor.get())).toBe('<kbd>Esc</kbd>');
  expect(await page.evaluate(async () => { w8Editor.setReadOnly(true); return w8Editor.execute('template:key'); })).toBe(false);
});

test('W8 mentions preserve plain and legacy link source and dispatch separate accessible handlers', async ({ page }) => {
  await page.evaluate(async () => {
    const host = document.createElement('div'); host.style.height = '450px'; document.querySelector('main').prepend(host);
    window.tagCalls = []; window.tagEvents = [];
    window.w8Editor = Markian.create(host, { markdown: 'Ticket #123 and @alex. Legacy [@casey]() and [@robin](people/robin).\n\n`@code #999` and https://example.test/#url', tags: [
      { id: 'ticket', prefix: '#', color: '#16669a', onClick: context => tagCalls.push(['ticket', context.value]), onHover: context => ({ title: 'Ticket ' + context.query, description: '<b>Literal details</b>' }) },
      { id: 'user', prefix: '@', legacyLinks: true, onClick: context => tagCalls.push(['user', context.value]), onHover: context => ({ title: 'User ' + context.query }) },
    ] });
    w8Editor.element.classList.add('w8-editor'); w8Editor.on('tag-click', event => tagEvents.push(event.tag.value)); await w8Editor.ready;
  });
  const root = page.locator('.w8-editor');
  await expect(root.locator('[data-markian-tag]')).toHaveCount(4);
  const ticket = root.locator('[data-markian-tag="ticket"]');
  for (const theme of ['light', 'dark']) {
    await page.evaluate(theme => w8Editor.setTheme(theme), theme);
    const chips = await root.evaluate(root => {
      const tags = [...root.querySelectorAll('[data-markian-tag]')];
      const styles = tags.map(tag => {
        const style = getComputedStyle(tag);
        const parent = getComputedStyle(tag.parentElement);
        return {
          color: style.color, regularColor: parent.color,
          background: style.backgroundColor, display: style.display,
          lineHeight: style.lineHeight, regularLineHeight: parent.lineHeight,
          verticalPadding: [style.paddingTop, style.paddingBottom],
          border: style.borderBottomWidth,
          tint: tag.style.getPropertyValue('--markian-tag-color'),
        };
      });
      const paragraph = tags[0].closest('p');
      const surface = paragraph.parentElement.cloneNode(false);
      surface.removeAttribute('contenteditable');
      surface.style.cssText = 'position:fixed;visibility:hidden;width:1000px;white-space:nowrap';
      const probe = paragraph.cloneNode(true);
      surface.append(probe); root.append(surface);
      const chipHeight = probe.getBoundingClientRect().height;
      probe.querySelectorAll('.markian-tag').forEach(tag => tag.classList.remove('markian-tag'));
      const plainHeight = probe.getBoundingClientRect().height;
      surface.remove();
      return { styles, chipHeight, plainHeight };
    });
    for (const style of chips.styles) {
      expect(style.color).toBe(style.regularColor);
      expect(style.background).not.toBe('rgba(0, 0, 0, 0)');
      expect(style.display).toBe('inline');
      expect(style.lineHeight).toBe(style.regularLineHeight);
      expect(style.verticalPadding).toEqual(['0px', '0px']);
      expect(style.border).toBe('0px');
    }
    expect(chips.styles[0].tint).toBe('#16669a');
    expect(chips.styles[1].tint).toBe('');
    expect(chips.styles[0].background).not.toBe(chips.styles[1].background);
    expect(chips.chipHeight).toBe(chips.plainHeight);
  }
  await ticket.focus();
  await expect(root.locator('.markian-tag-details')).toContainText('Ticket 123');
  await expect(root.locator('.markian-tag-details b')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await root.locator('[data-markian-tag="user"]').first().click();
  await expect.poll(() => page.evaluate(() => tagCalls)).toEqual([['ticket', '#123'], ['user', '@alex']]);
  expect(await page.evaluate(() => tagEvents)).toEqual(['#123', '@alex']);
  const value = await page.evaluate(() => w8Editor.get());
  expect(value).toContain('[@casey]()'); expect(value).toContain('[@robin](people/robin)');
  await page.evaluate(() => { w8Editor.setReadOnly(true); w8Editor.setMode('raw'); w8Editor.setMode('visual'); });
  await expect(root.locator('[data-markian-tag]')).toHaveCount(4);
  expect(await page.evaluate(() => w8Editor.get())).toBe(value);
});

test('W8 mention details have equal padding and stay closed over click suggestions', async ({ page }) => {
  await page.evaluate(async () => {
    const host = document.createElement('div');
    host.id = 'mention-tooltip-host'; host.style.height = '400px';
    document.querySelector('main').prepend(host);
    window.tooltipEditor = Markian.create(host, { markdown: 'Review #123 ', tags: [{
      id: 'ticket', prefix: '#', suggestOnClick: true,
      onHover: () => ({ title: 'Ticket: #123' }),
      onSuggest: () => [{ label: 'Review record', value: '#123' }]
    }] });
    tooltipEditor.element.classList.add('mention-tooltip-editor');
    await tooltipEditor.ready;
  });
  const root = page.locator('.mention-tooltip-editor');
  const chip = root.locator('[data-markian-tag]');
  const details = root.locator('.markian-tag-details');
  const original = await page.evaluate(() => tooltipEditor.get());
  for (const width of [960, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(0, 0); await chip.hover();
    await expect(details.locator('strong')).toHaveText('Ticket: #123');
    for (const side of ['top', 'right', 'bottom', 'left']) await expect(details).toHaveCSS(`padding-${side}`, '12px');
    await expect(details.locator(':scope > *')).toHaveCount(1);
    const spacing = await details.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      const title = element.firstElementChild.getBoundingClientRect();
      return { top: title.top - bounds.top, bottom: bounds.bottom - title.bottom };
    });
    expect(spacing.top).toBeCloseTo(spacing.bottom, 1);
    await chip.click();
    await expect(root.locator('.markian-tag-suggestions button')).toHaveText(['Review record']);
    await page.mouse.move(0, 0); await chip.hover(); await chip.focus();
    await expect(details).toHaveCount(0);
    expect(await page.evaluate(() => tooltipEditor.get())).toBe(original);
    await root.locator('.markian-tag-suggestions').screenshot({ path: test.info().outputPath(`mention-menu-${width}.png`) });
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => tooltipEditor.setReadOnly(true));
  await page.mouse.move(0, 0); await chip.hover();
  await expect(details.locator('strong')).toHaveText('Ticket: #123');
  await chip.click();
  await expect(root.locator('.markian-tag-suggestions')).toHaveCount(0);
  await expect(details).toBeVisible();
});

test('W8 mention suggestions use keyboard selection, plain or link storage and undo', async ({ page }) => {
  await page.evaluate(async () => {
    const host = document.createElement('div'); host.style.height = '450px'; document.querySelector('main').prepend(host);
    window.w8Editor = Markian.create(host, { markdown: 'Start ', tags: [
      { id: 'ticket', prefix: '#', onSuggest: () => [{ label: 'Ticket 123', value: '#123' }, { label: 'Ticket 456', value: '#456' }] },
      { id: 'user', prefix: '@', storage: 'link', legacyLinks: true, onSuggest: () => [{ label: 'Alex', value: '@alex', destination: 'people/alex' }] },
    ] });
    w8Editor.element.classList.add('w8-editor'); await w8Editor.ready;
  });
  const root = page.locator('.w8-editor'); const prose = root.locator('.ProseMirror');
  await prose.click(); await page.keyboard.press('End'); await page.keyboard.type(' #');
  await expect(root.locator('.markian-tag-suggestions button')).toHaveCount(2);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  expect(await page.evaluate(() => w8Editor.get())).toContain('#456');
  await page.evaluate(() => w8Editor.execute('undo'));
  expect(await page.evaluate(() => w8Editor.get())).not.toContain('#456');
  await page.evaluate(() => w8Editor.set('Start', { resetHistory: true }));
  await prose.click(); await page.keyboard.press('End'); await page.keyboard.type(' @');
  await expect(root.locator('.markian-tag-suggestions button')).toHaveCount(1);
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => w8Editor.get())).toContain('[@alex](people/alex)');
  await expect(root.locator('[data-markian-tag="user"]')).toHaveCount(1);
});

test('W8 stale mention suggestions and details cannot cross rules, permissions or destroyed instances', async ({ page }) => {
  await page.evaluate(async () => {
    const host = document.createElement('div'); host.style.height = '450px'; document.querySelector('main').prepend(host);
    window.tagSignals = []; window.resolveOld = undefined;
    window.w8Editor = Markian.create(host, { markdown: 'Start', tags: [
      { id: 'ticket', prefix: '#', onSuggest: context => { tagSignals.push(context.signal); return new Promise(resolve => { window.resolveOld = resolve; }); } },
      { id: 'user', prefix: '@', onSuggest: () => [{ label: 'Current user', value: '@current' }], onHover: () => new Promise(resolve => { window.resolveDetails = resolve; }) },
    ] }); w8Editor.element.classList.add('w8-editor'); await w8Editor.ready;
  });
  const root = page.locator('.w8-editor'); const prose = root.locator('.ProseMirror');
  await prose.click(); await page.keyboard.press('End'); await page.keyboard.type(' #');
  await expect.poll(() => page.evaluate(() => typeof resolveOld)).toBe('function');
  await page.keyboard.press('Backspace'); await page.keyboard.type('@');
  await expect(root.locator('.markian-tag-suggestions')).toContainText('Current user');
  await page.evaluate(() => resolveOld([{ label: 'Obsolete ticket', value: '#123' }]));
  await expect(root.locator('.markian-tag-suggestions')).not.toContainText('Obsolete ticket');
  expect(await page.evaluate(() => tagSignals[0].aborted)).toBe(true);
  await page.evaluate(() => w8Editor.setReadOnly(true));
  await expect(root.locator('.markian-tag-suggestions')).toHaveCount(0);
  await page.evaluate(() => w8Editor.set('Mention @current', { resetHistory: true }));
  await root.locator('[data-markian-tag]').focus();
  await expect.poll(() => page.evaluate(() => typeof window.resolveDetails)).toBe('function');
  await page.evaluate(() => { w8Editor.destroy(); resolveDetails({ title: 'Too late' }); });
  await expect(page.locator('.markian-tag-details')).toHaveCount(0);
});

test('W8 mention provider failures stay visible without changing source', async ({ page }) => {
  await page.evaluate(async () => {
    const host = document.createElement('div'); host.style.height = '450px'; document.querySelector('main').prepend(host);
    window.w8Editor = Markian.create(host, { markdown: 'Start', tags: [{ id: 'user', prefix: '@', onSuggest: () => { throw new Error('Local lookup failed'); } }] });
    w8Editor.element.classList.add('w8-editor'); await w8Editor.ready;
  });
  const root = page.locator('.w8-editor');
  await root.locator('.ProseMirror').click(); await page.keyboard.press('End'); await page.keyboard.type(' @');
  await expect(root.locator('.markian-tag-suggestions')).toContainText('Local lookup failed');
  expect(await page.evaluate(() => w8Editor.get())).toContain('Start @');
  expect(browserErrors.get(page)).toEqual([]);
});

test('W8 viewer shares bounded HTML policy without editor wrappers', async ({ page }) => {
  await page.addScriptTag({ url: '/dist/markian-viewer.min.js' });
  await page.evaluate(async () => {
    const host = document.createElement('article'); document.querySelector('main').prepend(host);
    window.w8Viewer = MarkianViewer.create(host, { markdown: 'Press <kbd>&lt;Enter&gt;</kbd> and <mark>review</mark>.', allowedHtml: ['kbd', 'mark'] });
    await w8Viewer.ready;
  });
  await expect(page.locator('[data-markian-viewer] kbd')).toHaveText('<Enter>');
  await expect(page.locator('[data-markian-viewer] mark')).toHaveText('review');
  expect(await page.evaluate(() => w8Viewer.get())).toBe('Press <kbd>&lt;Enter&gt;</kbd> and <mark>review</mark>.');
  await page.evaluate(() => w8Viewer.destroy());
});

for (const width of [1100, 390]) {
  test(`example initialization viewers render highlighted live source at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    for (const filename of ['minimal-editor', 'editor-workspace', 'code-blocks', 'mermaid-diagrams', 'mentions', 'templates', 'viewer']) {
      await page.goto(`/Examples/${filename}.html`);
      await page.evaluate(() => window.demoInitViewer.ready);
      const source = await page.locator('script[data-editor-init]').textContent();
      await expect(page.locator('[data-demo-init] [data-markian-viewer] pre > code')).toHaveText(source.trim());
      await expect(page.locator('[data-demo-init] [data-markian-viewer] pre > code')).toContainText('Markian.create(');
      const displayed = await page.locator('[data-demo-init] [data-markian-viewer] pre > code').textContent();
      expect(displayed).toMatch(/^(?:const |Markian\.registerExtension\()/);
      expect(displayed).toMatch(/\nwindow\.(?:example|editor|diagramEditor|viewer) =/);
      expect(displayed).toMatch(/\n {2}markdown[,:]/);
      const indent = source.split('\n').find(line => line.trim()).match(/^[\t ]*/)[0];
      expect(displayed.trimEnd()).toBe(source.split('\n').map(line => line.startsWith(indent) ? line.slice(indent.length) : line).join('\n').trim());
      const viewer = page.locator('[data-demo-init] [data-markian-viewer]');
      const keyword = viewer.locator('.tok-keyword').first();
      await expect(keyword).toHaveText('const');
      await expect(keyword).toHaveCSS('color', 'rgb(146, 80, 155)');
      await expect(viewer.locator('.markian-toolbar, .cm-editor')).toHaveCount(0);
      await expect(viewer.locator('pre')).toHaveCSS('max-height', '480px');
      await expect(viewer.locator('pre')).toHaveCSS('overflow', 'auto');
      await page.evaluate(() => demoInitViewer.setTheme('dark'));
      await expect(keyword).toHaveCSS('color', 'rgb(221, 160, 221)');
      if (filename === 'minimal-editor') {
        await viewer.scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath(`configuration-${width}.png`), fullPage: true });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(browserErrors.get(page)).toEqual([]);
    }
  });
}

for (const width of [1100, 390]) {
  test(`W8 examples run primary interactions at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    await page.goto('/Examples/templates.html');
    await page.evaluate(async () => { await example.ready; example.search({ query: 'wording' }); example.selectSearch(0); });
    const templateRoot = page.locator('[data-markian]');
    await (await revealCommand(templateRoot, 'template:key')).click();
    await expect(templateRoot.locator('kbd').filter({ hasText: 'wording' })).toBeVisible();
    await page.locator('#theme').selectOption('dark');
    await expect(templateRoot).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: testInfo.outputPath('templates.png'), fullPage: true });
    await page.locator('#read-only').check();
    expect(await page.evaluate(() => example.execute('template:review'))).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto('/Examples/mentions.html');
    await page.evaluate(async () => { await example.ready; });
    const mentionRoot = page.locator('[data-markian]');
    await mentionRoot.locator('[data-markian-tag="ticket"]').first().click();
    await expect(page.locator('#activity')).toHaveText('Ticket opened: #123');
    await mentionRoot.locator('[data-markian-tag="user"]').first().focus();
    await expect(mentionRoot.locator('.markian-tag-details')).toContainText('Team member');
    await page.screenshot({ path: testInfo.outputPath('mentions.png'), fullPage: true });
    await page.locator('#theme').selectOption('dark');
    await expect(mentionRoot).toHaveAttribute('data-theme', 'dark');
    await page.screenshot({ path: testInfo.outputPath('mentions-dark.png'), fullPage: true });
    await mentionRoot.locator('.ProseMirror p').last().click(); await page.keyboard.press('End'); await page.keyboard.type(' @');
    await expect(mentionRoot.locator('.markian-tag-suggestions button')).toHaveCount(2);
    const menuStyles = await mentionRoot.evaluate(root => {
      const regular = root.querySelector('.markian-menu-items:not(.markian-suggestions)');
      const suggestions = root.querySelector('.markian-tag-suggestions');
      const pick = (element, properties) => {
        const styles = getComputedStyle(element);
        return properties.map(property => styles.getPropertyValue(property));
      };
      const surface = ['padding', 'border-radius', 'border-top-width', 'box-shadow', 'background-color'];
      const row = ['padding', 'border-radius', 'border-top-width', 'min-height', 'font-size', 'background-color'];
      return {
        regular: pick(regular, surface), suggestions: pick(suggestions, surface),
        regularRow: pick(regular.querySelector('.markian-button'), row), suggestionRow: pick(suggestions.querySelector('button:last-child'), row),
      };
    });
    expect(menuStyles.suggestions).toEqual(menuStyles.regular);
    expect(menuStyles.suggestionRow).toEqual(menuStyles.regularRow);
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => example.get())).toContain('[@alex](#alex)');
    await page.keyboard.type(' #12');
    await expect(mentionRoot.locator('.markian-tag-suggestions button')).toHaveText(['Ticket 123: Review']);
    await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.type('tc');
    await expect(mentionRoot.locator('.markian-tag-suggestions button')).toHaveText(['Test case 123: Mention routing', 'Test case 456: Keyboard selection']);
    await page.keyboard.type('12');
    await expect(mentionRoot.locator('.markian-tag-suggestions button')).toHaveText(['Test case 123: Mention routing']);
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => example.get())).toContain('#tc123');
    await page.keyboard.type(' #TC');
    await expect(mentionRoot.locator('.markian-tag-suggestions button')).toHaveText(['Test case 123: Mention routing', 'Test case 456: Keyboard selection']);
    await page.keyboard.press('Enter');
    await mentionRoot.locator('[data-markian-tag="test-case-TC"]').last().click();
    await expect(page.locator('#activity')).toHaveText('Test case opened: #TC123');
    await page.locator('#failure').check();
    await mentionRoot.locator('.ProseMirror p').last().click(); await page.keyboard.press('End'); await page.keyboard.type(' #');
    await expect(mentionRoot.locator('.markian-tag-suggestions')).toContainText('Local lookup failed');
    await page.locator('#read-only').check();
    await expect(mentionRoot.locator('.markian-tag-suggestions')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(requests.filter(url => /host-assets|extensions\//.test(url))).toEqual([]);
    expect(browserErrors.get(page)).toEqual([]);
  });
}