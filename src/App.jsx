import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './state/store.jsx';
import TrainingView from './views/TrainingView.jsx';
import PlansView from './views/PlansView.jsx';
import ExercisesView from './views/ExercisesView.jsx';
import HistoryView from './views/HistoryView.jsx';
import SettingsView from './views/SettingsView.jsx';
import { Icon } from './components/Icon.jsx';
import { useI18n } from './i18n/index.jsx';
import { useBackClose } from './utils/useBackClose.js';
import { idleSince } from './state/reducer.js';
import { useUndo } from './components/Undo.jsx';
import { setBodyweightContext, setDumbbellContext, setUnit } from './utils/training.js';

const TABS = [
  { id: 'training', label: 'tab.training', icon: 'dumbbell', View: TrainingView, wide: true },
  { id: 'plans', label: 'tab.plans', icon: 'list', View: PlansView },
  { id: 'exercises', label: 'tab.exercises', icon: 'book', View: ExercisesView, wide: true },
  { id: 'history', label: 'tab.history', icon: 'chart', View: HistoryView, wide: true },
  { id: 'settings', label: 'tab.settings', icon: 'settings', View: SettingsView },
];

export default function App() {
  const [tab, setTabState] = useState('training');
  // Jeder Tab merkt sich seine Scrollposition; ein neu geöffneter Tab beginnt oben.
  const scrollPos = useRef({});
  const setTab = (next) => {
    if (next === tab) return window.scrollTo({ top: 0, behavior: 'smooth' });
    scrollPos.current[tab] = window.scrollY;
    setTabState(next);
  };
  useLayoutEffect(() => { window.scrollTo(0, scrollPos.current[tab] ?? 0); }, [tab]);
  const { state, exercises } = useStore();
  const { t } = useI18n();
  setUnit(state.settings.unit); // vor dem Rendern der Ansichten: Gewichte in kg oder lb anzeigen
  const bodyweightIds = useMemo(() => new Set([...exercises.values()].filter((e) => e.type === 'bodyweight' && !e.timed).map((e) => e.id)), [exercises]);
  setBodyweightContext(bodyweightIds, state.settings.bodyWeight); // Körpergewicht zählt bei Körpergewichtsübungen mit
  const dumbbellIds = useMemo(() => new Set([...exercises.values()].filter((e) => e.equipment === 'Kurzhantel').map((e) => e.id)), [exercises]);
  setDumbbellContext(dumbbellIds); // Kurzhantel: Gewicht je Hantel, zählt doppelt
  useAutoFinish();
  useSelectOnFocus();
  const { View, wide } = TABS.find((x) => x.id === tab);
  useHideTabbarWhileTyping();
  useBackClose(() => setTab('training'), tab !== 'training', { outer: true }); // Zurück führt von jedem Tab zum Training

  return (
    <div className="app">
      <main className={`content ${wide ? 'is-wide' : ''}`}>
        <View goTo={setTab} />
      </main>
      <nav className="tabbar" aria-label={t('tab.nav')}>
        {TABS.map((item) => (
          <button
            key={item.id}
            className={`tab ${tab === item.id ? 'is-active' : ''}`}
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => setTab(item.id)}
          >
            <span className="tab-icon">
              <Icon name={item.icon} />
              {item.id === 'training' && state.activeWorkout && <span className="tab-dot" aria-label={t('tab.running')} />}
            </span>
            {t(item.label)}
          </button>
        ))}
      </nav>
    </div>
  );
}

// iOS schiebt unten angeheftete Leisten über die Bildschirmtastatur. Wie in nativen Apps wird die
// Tab-Leiste deshalb ausgeblendet, solange auf einem Touch-Gerät in ein Textfeld getippt wird.
const NO_KEYBOARD = ['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color'];
const opensKeyboard = (el) =>
  el?.tagName === 'TEXTAREA' || (el?.tagName === 'INPUT' && !NO_KEYBOARD.includes(el.type)) || el?.isContentEditable;

function useHideTabbarWhileTyping() {
  useEffect(() => {
    if (!matchMedia('(pointer: coarse)').matches) return;
    const update = () => document.body.classList.toggle('keyboard-open', opensKeyboard(document.activeElement));
    const onFocusOut = () => setTimeout(update, 50); // Fokuswechsel zwischen Feldern abwarten
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', onFocusOut);
      document.body.classList.remove('keyboard-open');
    };
  }, []);
}

// Training automatisch beenden, wenn eine Weile nichts mehr eingetragen wurde (Einstellung, Standard 30 min).
// Als Endzeit zählt die letzte Eingabe; „Rückgängig“ holt das Training zurück.
function useAutoFinish() {
  const { state } = useStore();
  const { t } = useI18n();
  const withUndo = useUndo();
  const w = state.activeWorkout;
  const minutes = state.settings.autoFinishMin ?? 30;
  useEffect(() => {
    if (!w || !(minutes > 0)) return;
    const check = () => {
      const last = idleSince(w, minutes);
      if (last == null) return;
      withUndo(t('workout.autoFinished'), { type: 'workout/finish', finishedAt: new Date(last).toISOString() }, ['activeWorkout', 'workouts']);
    };
    check();
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [w, minutes, withUndo, t]);
}

// Zahlenfelder: beim Antippen den Inhalt markieren, damit Tippen ihn direkt überschreibt.
function useSelectOnFocus() {
  useEffect(() => {
    const onFocus = (e) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || !['decimal', 'numeric'].includes(el.inputMode)) return;
      // nach dem Antippen markieren – sonst setzt der Browser den Cursor wieder an die Tippstelle
      setTimeout(() => { if (document.activeElement === el) el.select(); }, 0);
      // mit der Maus würde das Loslassen der Taste die Markierung wieder aufheben
      const keep = (ev) => ev.preventDefault();
      el.addEventListener('mouseup', keep, { once: true });
      setTimeout(() => el.removeEventListener('mouseup', keep), 500);
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
}
