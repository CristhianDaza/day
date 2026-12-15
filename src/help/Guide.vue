<script setup lang="ts">
import { computed } from 'vue';
import { ArrowUpRight, ChevronRight, BookOpen } from 'lucide-vue-next';
import { groups, byId, type Article } from './catalog';
import { helpLink } from './topics';
const props = defineProps<{ article: Article; compact?: boolean }>();
defineEmits<{ read: [id: string] }>();
const destination = computed(() => {
  const { destination: path, id } = props.article;
  if (!path || path === '/ayuda') return;
  if (path === '/integraciones' && id !== 'integraciones') return { path, query: { servicio: id } };
  return path;
});
const related = computed(() => props.article.related.map((id) => byId.get(id)!));
</script>
<template>
  <article class="manual">
    <div class="guide-kicker"><BookOpen />{{ groups[article.group] }}</div>
    <component :is="compact ? 'h2' : 'h1'" class="guide-title" tabindex="-1">{{
      article.title
    }}</component>
    <p class="guide-intro">{{ article.summary }}</p>
    <RouterLink v-if="!compact && destination" :to="destination" class="secondary guide-action"
      >Abrir en Daily <ArrowUpRight
    /></RouterLink>
    <template v-for="(block, i) in article.blocks" :key="i">
      <component v-if="block.kind === 'h2'" :is="compact ? 'h3' : 'h2'">{{
        block.lines[0]
      }}</component>
      <component v-else :is="block.kind">
        <template v-for="(line, j) in block.lines" :key="j">
          <component :is="block.kind === 'p' ? 'span' : 'li'">
            <template v-for="(chunk, k) in line.split('**')" :key="k"
              ><strong v-if="k % 2">{{ chunk }}</strong
              ><template v-else>{{ chunk }}</template></template
            >
          </component>
        </template>
      </component>
    </template>
    <div class="guide-more">
      <h3>También te puede servir</h3>
      <template v-for="item in related" :key="item.id">
        <button v-if="compact" type="button" @click="$emit('read', item.id)">
          {{ item.title }}<ChevronRight />
        </button>
        <RouterLink v-else :to="{ ...helpLink(item.id), query: { ...$route.query, guia: item.id } }"
          >{{ item.title }}<ChevronRight
        /></RouterLink>
      </template>
    </div>
  </article>
</template>
<style scoped>
.manual {
  font-size: 1rem;
  line-height: 1.72;
  overflow-wrap: anywhere;
  min-width: 0;
}
.guide-kicker {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  color: var(--accent);
  font-size: 13px;
  margin-bottom: 10px;
}
.manual .guide-title {
  font-size: clamp(24px, 2.4vw, 33px);
  margin: 0;
  display: block;
  letter-spacing: -0.6px;
  outline: none;
}
.manual p,
.manual ul,
.manual ol {
  margin: 12px 0;
  color: var(--text);
}
.manual .guide-intro {
  color: var(--muted);
  font-size: 1.07em;
}
.manual :is(h2, h3) {
  margin-top: 26px;
  display: block;
  font-size: 1.2em;
}
.manual :is(ul, ol) {
  padding-inline-start: 1.6em;
}
.manual li + li {
  margin-top: 9px;
}
.manual li::marker {
  font-weight: 700;
  color: var(--accent);
}
.manual .guide-action {
  margin-top: 6px;
  color: var(--accent);
}
.guide-more {
  border-top: 1px solid var(--line);
  margin-top: 28px;
}
.guide-more h3 {
  margin-bottom: 12px;
}
.guide-more :is(button, a) {
  display: flex;
  padding: 10px 12px;
  text-align: left;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  border-radius: 10px;
  gap: 12px;
  font-size: 14px;
  font-weight: 550;
  color: var(--accent);
  line-height: 1.5;
  min-height: 44px;
}
.guide-more :is(button, a):hover {
  background: var(--tint);
}
</style>
