<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { EditorContent, useEditor } from '@tiptap/vue-3';
import { StarterKit } from '@tiptap/starter-kit';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { Markdown } from '@tiptap/markdown';
import { addRowAfter, addColumnAfter, deleteTable } from '@tiptap/pm/tables';
import {
  Bold,
  Italic,
  Underline,
  Heading2,
  List,
  ListOrdered,
  ListChecks,
  Code2,
  Quote,
  Table2,
  Link2,
  Undo2,
  Redo2,
  AtSign,
  Download,
} from 'lucide-vue-next';
import { gridSchema, table, row, column, reference, grid } from './noteExtensions';
import { initialContent, restoreNote } from '../notes';
import { download } from '../planning';
import { useDaily } from '../stores/daily';
import type { Entry, NoteVersion } from '../model';

const note = defineModel<Entry>({ required: true });
const props = defineProps<{ locked: boolean }>();
const emit = defineEmits<{ open: [item: Entry] }>();
const store = useDaily();
const menu = ref(''),
  url = ref(''),
  markdown = ref(''),
  problem = ref('');
const options = computed(() =>
  store.current.filter(
    (x) =>
      x.id !== note.value.id &&
      !x.sprint &&
      !x.inbox &&
      !x.blueprint &&
      (x.kind === 'Nota' || x.kind === 'Persona')
  )
);
const editor = useEditor({
  content: initialContent(note.value),
  extensions: [
    StarterKit.configure({ link: { openOnClick: false, autolink: false } }),
    TaskList,
    TaskItem,
    reference,
    gridSchema,
    table,
    row,
    column,
    Markdown,
  ],
  editorProps: {
    attributes: { 'aria-label': 'Contenido de la nota', role: 'textbox', 'aria-multiline': 'true' },
    handleKeyDown(view, event) {
      if (event.key === 'Escape' && menu.value) {
        menu.value = '';
        event.preventDefault();
        return true;
      }
      if (
        (event.key === '/' || event.key === '@') &&
        !view.state.selection.$from.parent.textContent
      ) {
        menu.value = event.key === '/' ? 'blocks' : 'references';
        return true;
      }
      return false;
    },
  },
  onUpdate({ editor: instance }) {
    const ids = new Set<string>();
    instance.state.doc.descendants((node) => {
      if (node.type.name === 'reference') ids.add(node.attrs.id);
    });
    note.value.document = JSON.stringify(instance.getJSON());
    note.value.details = instance.getText({ blockSeparator: '\n' });
    note.value.references = [...ids];
  },
});
watch(
  () => props.locked,
  (v) => editor.value?.setEditable(!v, false)
);
function command(action: () => unknown) {
  menu.value = '';
  problem.value = '';
  action();
}
const tools = [
  {
    name: 'Título',
    icon: Heading2,
    mark: 'heading',
    action: () => editor.value?.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    name: 'Negrita',
    icon: Bold,
    mark: 'bold',
    action: () => editor.value?.chain().focus().toggleBold().run(),
  },
  {
    name: 'Cursiva',
    icon: Italic,
    mark: 'italic',
    action: () => editor.value?.chain().focus().toggleItalic().run(),
  },
  {
    name: 'Subrayado',
    icon: Underline,
    mark: 'underline',
    action: () => editor.value?.chain().focus().toggleUnderline().run(),
  },
  {
    name: 'Lista',
    icon: List,
    mark: 'bulletList',
    action: () => editor.value?.chain().focus().toggleBulletList().run(),
  },
  {
    name: 'Lista numerada',
    icon: ListOrdered,
    mark: 'orderedList',
    action: () => editor.value?.chain().focus().toggleOrderedList().run(),
  },
  {
    name: 'Lista de verificación',
    icon: ListChecks,
    mark: 'taskList',
    action: () => editor.value?.chain().focus().toggleTaskList().run(),
  },
  {
    name: 'Cita',
    icon: Quote,
    mark: 'blockquote',
    action: () => editor.value?.chain().focus().toggleBlockquote().run(),
  },
  {
    name: 'Código',
    icon: Code2,
    mark: 'codeBlock',
    action: () => editor.value?.chain().focus().toggleCodeBlock().run(),
  },
  {
    name: 'Tabla',
    icon: Table2,
    mark: 'table',
    action: () => editor.value?.chain().focus().insertContent(grid()).run(),
  },
  {
    name: 'Enlace',
    icon: Link2,
    mark: 'link',
    action: () => {
      url.value = editor.value?.getAttributes('link').href ?? '';
      menu.value = 'url';
    },
  },
  {
    name: 'Mencionar persona o nota',
    icon: AtSign,
    mark: 'reference',
    action: () => {
      menu.value = 'references';
    },
  },
  {
    name: 'Deshacer',
    icon: Undo2,
    mark: '',
    action: () => editor.value?.chain().focus().undo().run(),
  },
  {
    name: 'Rehacer',
    icon: Redo2,
    mark: '',
    action: () => editor.value?.chain().focus().redo().run(),
  },
];
function link() {
  const href = url.value.trim();
  if (!href) {
    editor.value?.chain().focus().extendMarkRange('link').unsetLink().run();
  } else {
    try {
      if (!['https:', 'http:', 'mailto:'].includes(new URL(href).protocol)) throw Error();
    } catch {
      problem.value = 'Usa un enlace https, http o mailto.';
      return;
    }
    const c = editor.value?.chain().focus().extendMarkRange('link');
    if (editor.value?.state.selection.empty && !editor.value.isActive('link'))
      c?.insertContent({
        type: 'text',
        text: href,
        marks: [{ type: 'link', attrs: { href } }],
      }).run();
    else c?.setLink({ href }).run();
  }
  menu.value = '';
  problem.value = '';
}
function mention(x: Entry) {
  const label = (x.kind === 'Persona' ? '@' : '↗ ') + x.title;
  editor.value
    ?.chain()
    .focus()
    .insertContent([
      { type: 'reference', attrs: { id: x.id, label } },
      { type: 'text', text: ' ' },
    ])
    .run();
  menu.value = '';
}
function restore(version: NoteVersion) {
  note.value = restoreNote(note.value, version);
  editor.value?.commands.setContent(initialContent(note.value), { emitUpdate: false });
  menu.value = '';
}
function insertMarkdown() {
  try {
    editor.value?.chain().focus().insertContent(markdown.value, { contentType: 'markdown' }).run();
    markdown.value = '';
    menu.value = '';
    problem.value = '';
  } catch {
    problem.value = 'No se pudo insertar este Markdown.';
  }
}
</script>
<template>
  <div class="writer">
    <div class="note-tools" role="group" aria-label="Formato">
      <button
        v-for="tool in tools"
        :key="tool.name"
        type="button"
        :class="{ chosen: tool.mark && editor?.isActive(tool.mark) }"
        :title="tool.name"
        :aria-label="tool.name"
        @mousedown.prevent
        @click="command(tool.action)"
      >
        <component :is="tool.icon" />
      </button>
      <button type="button" @click="menu = menu === 'markdown' ? '' : 'markdown'">Markdown</button>
      <button
        type="button"
        title="Descargar Markdown"
        aria-label="Descargar Markdown"
        @click="download('nota.md', editor?.getMarkdown() ?? note.details, 'text/markdown')"
      >
        <Download />
      </button>
    </div>
    <div class="note-tools" v-if="editor?.isActive('table')">
      <button
        type="button"
        @click="
          editor
            .chain()
            .focus()
            .command(({ state, dispatch }) => addRowAfter(state, dispatch))
            .run()
        "
      >
        + Fila
      </button>
      <button
        type="button"
        @click="
          editor
            .chain()
            .focus()
            .command(({ state, dispatch }) => addColumnAfter(state, dispatch))
            .run()
        "
      >
        + Columna
      </button>
      <button
        type="button"
        @click="
          editor
            .chain()
            .focus()
            .command(({ state, dispatch }) => deleteTable(state, dispatch))
            .run()
        "
      >
        Quitar tabla
      </button>
    </div>
    <div v-if="menu" class="note-menu">
      <template v-if="menu === 'blocks'"
        ><button
          v-for="tool in tools.slice(0, 12)"
          :key="tool.name"
          type="button"
          @click="command(tool.action)"
        >
          {{ tool.name }}
        </button></template
      >
      <template v-if="menu === 'references'"
        ><small v-if="!options.length">No hay otras notas o personas.</small>
        <button v-for="x in options" type="button" :key="x.id" @click="mention(x)">
          {{ x.kind }} · {{ x.title }}
        </button></template
      >
      <template v-if="menu === 'url'"
        ><input
          v-model="url"
          aria-label="URL"
          placeholder="https://"
          @keydown.enter.prevent="link"
        /><button type="button" @click="link">
          {{ url ? 'Aplicar enlace' : 'Quitar enlace' }}
        </button></template
      >
      <template v-if="menu === 'markdown'">
        <textarea v-model="markdown" rows="4" aria-label="Texto Markdown" /><button
          type="button"
          :disabled="!markdown.trim()"
          @click="insertMarkdown"
        >
          Insertar Markdown
        </button></template
      >
      <button
        type="button"
        @click="
          menu = '';
          problem = '';
        "
      >
        Cerrar menú
      </button>
      <p v-if="problem" role="alert">{{ problem }}</p>
    </div>
    <EditorContent :editor="editor" />
    <div class="writer-foot">
      <small>Usa / al iniciar un bloque o @ para mencionar.</small
      ><small>{{ note.details.trim().split(/\s+/).filter(Boolean).length }} palabras</small>
    </div>
  </div>
  <div v-if="note.references?.length" class="chips">
    <button
      v-for="x in options.filter((x) => note.references?.includes(x.id))"
      type="button"
      class="link"
      @click="emit('open', x)"
    >
      {{ x.title }}
    </button>
  </div>
  <details class="extra" v-if="note.versions?.length">
    <summary>Historial · {{ note.versions.length }} versiones</summary>
    <div v-for="v in note.versions" :key="v.at" class="version">
      <small
        >{{ new Date(v.at).toLocaleString('es-CO') }} · {{ v.title }} ·
        {{ v.details.slice(0, 80) }}</small
      ><button type="button" class="link" @click="restore(v)">Restaurar</button>
    </div>
  </details>
</template>
