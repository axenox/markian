import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanupMarkdownEscapes, equivalentMarkdown } from '../src/render/markdown';

test('escape cleanup removes unnecessary escapes across all ASCII punctuation', () => {
  const punctuation = Array.from({ length: 94 }, (_, index) => String.fromCharCode(index + 33)).filter(character => /[^a-z0-9]/i.test(character));
  const source = 'Text ' + punctuation.map(character => '\\' + character).join(' ') + ' end';
  const cleaned = cleanupMarkdownEscapes(source);
  assert.ok(equivalentMarkdown(source, cleaned));
  assert.equal(cleaned, 'Text ' + punctuation.join(' ') + ' end');
  assert.equal(cleanupMarkdownEscapes(String.raw`[#concept#] \[#\~input:UID#] a \~ b`), '[#concept#] [#~input:UID#] a ~ b');
  assert.equal(cleanupMarkdownEscapes(cleaned), cleaned);
});

test('escape cleanup preserves formatting, links, entities, block syntax and hard breaks', () => {
  for (const source of [
    String.raw`\# Heading`,
    String.raw`\- Item`,
    String.raw`1\. Item`,
    String.raw`\> Quote`,
    String.raw`\~~~`,
    String.raw`\*emphasis\* and \_other\_`,
    String.raw`\~\~strike\~\~`,
    String.raw`\[label](target)`,
    String.raw`\![alt](image.png)`,
    String.raw`\&amp;`,
    '\\`code\\`',
    'First\\\nsecond',
    'First  \nsecond',
    String.raw`Text \\* literal`,
    '| Header |\n| --- |\n| a\\|b |',
    '> \\[!NOTE]\n> Ordinary quote',
  ]) {
    const cleaned = cleanupMarkdownEscapes(source);
    assert.ok(equivalentMarkdown(source, cleaned), `${source} -> ${cleaned}`);
    assert.equal(cleanupMarkdownEscapes(cleaned), cleaned);
  }
  assert.equal(cleanupMarkdownEscapes(String.raw`\# Heading`), String.raw`\# Heading`);
});

test('escape cleanup checks reference definitions outside the cleaned block', () => {
  const source = String.raw`\[label] \[#\~input:UID#]` + '\n\n[label]: /target';
  const cleaned = cleanupMarkdownEscapes(source);
  assert.equal(cleaned, String.raw`\[label] [#~input:UID#]` + '\n\n[label]: /target');
  assert.ok(equivalentMarkdown(source, cleaned));
  const nested = String.raw`\[label] \[#\~input:UID#]` + '\n\n> [label]: /target\n>   "Title"';
  const nestedCleaned = cleanupMarkdownEscapes(nested);
  assert.equal(nestedCleaned, String.raw`\[label] [#~input:UID#]` + '\n\n> [label]: /target\n>   "Title"');
  assert.ok(equivalentMarkdown(nested, nestedCleaned));
  const entity = String.raw`\[a&copy;] \[#\~input:UID#]` + '\n\n[a&copy;]: /target';
  const entityCleaned = cleanupMarkdownEscapes(entity);
  assert.equal(entityCleaned, String.raw`\[a&copy;] [#~input:UID#]` + '\n\n[a&copy;]: /target');
  assert.ok(equivalentMarkdown(entity, entityCleaned));
});

test('escape cleanup treats backslash runs as one candidate without changing literal counts', () => {
  const source = '\\'.repeat(2048);
  const cleaned = cleanupMarkdownEscapes(source);
  assert.equal(cleaned, '\\'.repeat(2047));
  assert.ok(equivalentMarkdown(source, cleaned));
  assert.equal(cleanupMarkdownEscapes(cleaned), cleaned);
  for (const suffix of ['*', '\nNext', '!']) {
    const value = source + suffix;
    assert.ok(equivalentMarkdown(value, cleanupMarkdownEscapes(value)));
  }
});

test('escape cleanup leaves code, opaque content and link metadata unchanged', () => {
  const source = [
    '---', String.raw`value: \[#\~value#]`, '---', '',
    String.raw`Inline ` + '`\\[#\\~value#]`', '',
    '```text', String.raw`\[#\~value#]`, '```', '',
    String.raw`<div data-value="\[#\~value#]">raw</div>`, '',
    String.raw`[label](path\(part\) "title \[value]")`, '',
    String.raw`<kbd>\[#\~value#]</kbd>`,
  ].join('\n');
  const cleaned = cleanupMarkdownEscapes(source, ['kbd']);
  assert.ok(equivalentMarkdown(source, cleaned, ['kbd']));
  for (const literal of [
    String.raw`value: \[#\~value#]`,
    '`\\[#\\~value#]`',
    '```text\n\\[#\\~value#]\n```',
    String.raw`<div data-value="\[#\~value#]">raw</div>`,
    String.raw`(path\(part\) "title \[value]")`,
  ]) assert.ok(cleaned.includes(literal), literal);
  assert.ok(cleaned.includes('<kbd>[#~value#]</kbd>'));
});
