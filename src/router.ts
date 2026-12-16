import { createRouter, createWebHistory, START_LOCATION, type Router } from 'vue-router';
import { sections, isSection } from './navigation';
const Dashboard = () => import('./views/Dashboard.vue');
const Collection = () => import('./views/Collection.vue');
const Project = () => import('./views/Project.vue');
const Person = () => import('./views/Person.vue');
const Standup = () => import('./views/Standup.vue');
const Preferences = () => import('./views/Preferences.vue');
const Calendar = () => import('./views/Calendar.vue');
const Reports = () => import('./views/Reports.vue');
const Sprints = () => import('./views/Sprints.vue');
const Leadership = () => import('./views/Leadership.vue');
const Focus = () => import('./views/Focus.vue');
const Inbox = () => import('./views/Inbox.vue');
const Templates = () => import('./views/Templates.vue');
const pages: Partial<Record<string, import('vue').Component>> = {
  '/': Dashboard,
  '/ayuda': () => import('./views/Help.vue'),
  '/actividad': () => import('./views/Activity.vue'),
  '/notificaciones': () => import('./views/NotificationCenter.vue'),
  '/automatizaciones': () => import('./views/Automations.vue'),
  '/integraciones': () => import('./views/Integrations.vue'),
  '/sprints': Sprints,
  '/liderazgo': Leadership,
  '/planificar': () => import('./views/DayPlanner.vue'),
  '/enfoque': Focus,
  '/bandeja': Inbox,
  '/plantillas': Templates,
  '/daily': Standup,
  '/preferencias': Preferences,
  '/calendario': Calendar,
  '/informes': Reports,
  '/tendencias': () => import('./views/Trends.vue'),
  '/revision-semanal': () => import('./views/WeeklyReview.vue'),
};
export const routes = [
  ...sections.map((s) => ({
    path: s.path,
    meta: { label: s.label, kind: s.kind },
    component: pages[s.path] ?? Collection,
  })),
  { path: '/equipo/:id', component: Person, meta: { label: 'Integrante' } },
  { path: '/proyectos/:id', component: Project, meta: { label: 'Proyecto' } },
  { path: '/buscar', component: () => import('./views/Search.vue'), meta: { label: 'Búsqueda' } },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];
export function configureStartPage(target: Router, home: string) {
  return target.beforeEach((to, from) => {
    if (
      from === START_LOCATION &&
      to.fullPath === '/' &&
      !to.redirectedFrom &&
      home !== '/' &&
      isSection(home)
    )
      return { path: home, replace: true };
  });
}
export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, position) {
    if (to.path === '/tendencias' && to.hash === '#historial') return { el: '#historial', top: 96 };
    if (to.path === '/preferencias' && to.hash === '#avisos') return { el: '#avisos', top: 96 };
    if (to.path !== from.path || (to.path === '/ayuda' && to.query.guia !== from.query.guia))
      return position ?? { top: 0 };
  },
});
router.afterEach((to) => {
  document.title = String(to.meta.label) + ' · Daily';
});
