import { Node, Extension, type JSONContent } from '@tiptap/core';
import { tableEditing } from '@tiptap/pm/tables';

export const reference = Node.create({
  name: 'reference',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return { id: { default: '' }, label: { default: '' } };
  },
  renderHTML({ node }) {
    return [
      'span',
      { 'data-reference': node.attrs.id, class: 'note-ref' },
      String(node.attrs.label),
    ];
  },
  renderText({ node }) {
    return String(node.attrs.label);
  },
  renderMarkdown(node) {
    return String(node.attrs?.label ?? '');
  },
});

export const gridSchema = Extension.create({
  name: 'gridSchema',
  extendNodeSchema(extension) {
    const roles: Record<string, string> = { table: 'table', tableRow: 'row', tableCell: 'cell' };
    return roles[extension.name] ? { tableRole: roles[extension.name] } : {};
  },
  addProseMirrorPlugins() {
    return [tableEditing()];
  },
});
function cell(content: string): JSONContent {
  return {
    type: 'tableCell',
    content: [{ type: 'paragraph', content: content ? [{ type: 'text', text: content }] : [] }],
  };
}
export function grid(
  rows: string[][] = [
    ['Columna 1', 'Columna 2'],
    ['', ''],
    ['', ''],
  ]
): JSONContent {
  return {
    type: 'table',
    content: rows.map((row) => ({ type: 'tableRow', content: row.map(cell) })),
  };
}
export const table = Node.create({
  name: 'table',
  group: 'block',
  content: 'tableRow+',
  isolating: true,
  parseHTML: () => [{ tag: 'table' }],
  renderHTML: () => ['table', ['tbody', 0]],
  parseMarkdown(token) {
    const cells = (row: { text?: string }[]) => row.map((x) => x.text ?? '');
    return grid([cells(token.header), ...token.rows.map(cells)]);
  },
  renderMarkdown(node, helpers) {
    const lines = (node.content ?? []).map(
      (row) =>
        '| ' +
        (row.content ?? [])
          .map((col) =>
            helpers
              .renderChildren(col.content ?? [])
              .trim()
              .replaceAll('|', '\\|')
              .replaceAll('\n', ' ')
          )
          .join(' | ') +
        ' |'
    );
    lines.splice(
      1,
      0,
      '| ' + (node.content?.[0]?.content ?? []).map(() => '---').join(' | ') + ' |'
    );
    return lines.join('\n');
  },
});
export const row = Node.create({
  name: 'tableRow',
  content: 'tableCell+',
  parseHTML: () => [{ tag: 'tr' }],
  renderHTML: () => ['tr', 0],
});
export const column = Node.create({
  name: 'tableCell',
  content: 'block+',
  isolating: true,
  addAttributes() {
    return { colspan: { default: 1 }, rowspan: { default: 1 }, colwidth: { default: null } };
  },
  parseHTML: () => [{ tag: 'td' }, { tag: 'th' }],
  renderHTML: () => ['td', 0],
});
