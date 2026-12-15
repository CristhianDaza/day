<script setup lang="ts">
import { ref } from 'vue';
import { CalendarDays, GitPullRequest, Sparkles } from 'lucide-vue-next';
import GoogleCalendar from '../components/GoogleCalendar.vue';
import GitHubTracker from '../components/GitHubTracker.vue';
import MeetingSummary from '../components/MeetingSummary.vue';
import { demo } from '../services/records';
const sections = [
  { name: 'Google Calendar', icon: CalendarDays },
  { name: 'GitHub', icon: GitPullRequest },
  { name: 'Resumen con IA', icon: Sparkles },
];
const tab = ref(0);
</script>
<template>
  <div class="heading"><h1>Integraciones</h1></div>
  <div class="connections">
    <div class="connection-tabs">
      <button v-for="(s, i) in sections" :key="s.name" :aria-pressed="tab === i" @click="tab = i">
        <component :is="s.icon" />{{ s.name }}
      </button>
    </div>
    <p v-if="demo" class="reminder">
      La demo local no envía datos a servicios externos. Para conectar, usa tu cuenta de Daily.
    </p>
    <KeepAlive><component :is="[GoogleCalendar, GitHubTracker, MeetingSummary][tab]" /></KeepAlive>
  </div>
</template>
