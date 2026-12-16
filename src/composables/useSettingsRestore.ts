import { useSearches } from '../stores/searches';
import { usePreferences } from '../stores/preferences';
import { useDashboard } from '../stores/dashboard';
import { useNavigation } from '../stores/navigation';
import { useDayPlans } from '../stores/dayPlans';
import { useWeeklyReview } from '../stores/weeklyReview';
import { useTrends } from '../stores/trends';
import { useNoticePreferences } from '../stores/noticePreferences';
import { useNotificationCenter } from '../stores/notificationCenter';
import { useAutomations } from '../stores/automations';
import type { SettingsBackup } from '../settingsBackup';

export function useSettingsRestore() {
  const searches = useSearches(),
    prefs = usePreferences(),
    dashboard = useDashboard(),
    nav = useNavigation(),
    plans = useDayPlans(),
    weekly = useWeeklyReview(),
    trends = useTrends(),
    notices = useNoticePreferences(),
    center = useNotificationCenter(),
    rules = useAutomations();
  // Saved views are read on mount by the corresponding collection or calendar.
  function refresh(changes: SettingsBackup) {
    if (changes.buscar) searches.settings = changes.buscar;
    if (changes.appearance) prefs.settings = changes.appearance;
    if (changes.dashboard) dashboard.settings = changes.dashboard;
    if (changes.navigation) nav.settings = changes.navigation;
    if (changes.reviews) weekly.settings = changes.reviews;
    if (changes.plans) {
      plans.plans = changes.plans;
      plans.error = '';
    }
    if (changes.history) trends.reload();
    if (changes.notices) notices.reload();
    if (changes.reads) center.reload();
    if (changes.rules) {
      rules.error = '';
      rules.reload();
    }
  }
  return { rules, refresh };
}
