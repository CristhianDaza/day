import { createRouter, createWebHistory } from 'vue-router';
import { sections } from './navigation';
import Dashboard from './views/Dashboard.vue';
import Collection from './views/Collection.vue';
import Project from './views/Project.vue';
import Person from './views/Person.vue';
import Standup from './views/Standup.vue';
import Preferences from './views/Preferences.vue';
export const routes = [
  ...sections.map((s) => ({
    path: s.path,
    meta: { label: s.label, kind: s.kind },
    component:
      s.path === '/'
        ? Dashboard
        : s.path === '/preferencias'
          ? Preferences
          : s.path === '/daily'
            ? Standup
            : Collection,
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
