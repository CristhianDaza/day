import { createRouter, createWebHistory } from 'vue-router';
import { sections } from './navigation';
import Dashboard from './views/Dashboard.vue';
import Collection from './views/Collection.vue';
import Project from './views/Project.vue';
import Person from './views/Person.vue';
import Standup from './views/Standup.vue';
import Preferences from './views/Preferences.vue';
import Calendar from './views/Calendar.vue';
import Reports from './views/Reports.vue';
import Sprints from './views/Sprints.vue';
import Leadership from './views/Leadership.vue';
import Focus from './views/Focus.vue';
import Inbox from './views/Inbox.vue';
import Templates from './views/Templates.vue';
const pages: Partial<Record<string, import('vue').Component>> = {
  '/': Dashboard,
  '/sprints': Sprints,
  '/liderazgo': Leadership,
  '/enfoque': Focus,
  '/bandeja': Inbox,
  '/plantillas': Templates,
  '/daily': Standup,
  '/preferencias': Preferences,
  '/calendario': Calendar,
  '/informes': Reports,
};
export const routes = [
  ...sections.map((s) => ({
    path: s.path,
    meta: { label: s.label, kind: s.kind },
    component: pages[s.path] ?? Collection,
  })),
  { path: '/equipo/:id', component: Person, meta: { label: 'Integrante' } },
  { path: '/proyectos/:id', component: Project, meta: { label: 'Proyecto' } },
  { path: '/buscar', component: Collection, meta: { label: 'Búsqueda' } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];
export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, position) {
    if (to.path !== from.path) return position ?? { top: 0 };
  },
});
router.afterEach((to) => {
  document.title = String(to.meta.label) + ' · Daily';
});
