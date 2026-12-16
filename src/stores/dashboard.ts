import { defineStore } from 'pinia';
import { useLocalSettings } from '../composables/useLocalSettings';
import { defaultDashboard, readDashboard } from '../today';

export const useDashboard = defineStore('dashboard', () =>
  useLocalSettings('dashboard.v1', defaultDashboard, readDashboard)
);
