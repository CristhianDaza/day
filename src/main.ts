import { state } from './services/records';
import { createApp, watch } from 'vue';
import { createPinia } from 'pinia';
import { enableInstall, listenForInstall } from './services/install';
import App from './App.vue';
import { useNavigation } from './stores/navigation';
import { router, configureStartPage } from './router';
import { usePreferences } from './stores/preferences';
import './style.css';
listenForInstall();
const app = createApp(App);
app.use(createPinia());
usePreferences();
configureStartPage(router, useNavigation().settings.home);
app.use(router);
app.mount('#app');
// Precache the full offline workspace only after successful sign-in.
if (state.value === 'ready') enableInstall();
else {
  const stop = watch(state, (value) => {
    if (value === 'ready') {
      enableInstall();
      stop();
    }
  });
}
