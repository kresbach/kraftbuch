// Schnelltest: node src/state/reducer.test.mjs
import assert from 'node:assert/strict';
import { idleSince, initialState, normalizeData, reducer } from './reducer.js';

const start = reducer({ ...initialState, plans: [] }, { type: 'workout/start', planId: null });
let s = reducer(start, { type: 'workout/addExercise', exerciseId: 'kniebeuge' }); // neue Übung: 3 leere Sätze
const type = (state, setIndex, key, text) => {
  // Zeichen für Zeichen tippen wie auf dem Handy
  for (let n = 1; n <= text.length; n++) state = reducer(state, { type: 'workout/updateSet', exIndex: 0, setIndex, patch: { [key]: text.slice(0, n) } });
  return state;
};
const sets = (state) => state.activeWorkout.exercises[0].sets.map((x) => `${x.kg}x${x.reps}`).join(' ');

s = type(s, 0, 'kg', '80');
s = type(s, 0, 'reps', '10');
assert.equal(sets(s), '80x10 80x10 80x10');

// Satz 2 bekommt einen eigenen Wert → Änderungen an Satz 1 lassen Satz 2 und 3 in Ruhe
s = type(s, 1, 'reps', '8');
assert.equal(sets(s), '80x10 80x8 80x8');
s = reducer(s, { type: 'workout/updateSet', exIndex: 0, setIndex: 0, patch: { reps: '12' } });
assert.equal(sets(s), '80x12 80x8 80x8');

// Abgehakte Sätze bleiben unverändert
s = reducer(s, { type: 'workout/updateSet', exIndex: 0, setIndex: 1, patch: { done: true } });
s = reducer(s, { type: 'workout/updateSet', exIndex: 0, setIndex: 0, patch: { kg: '90' } });
assert.equal(sets(s), '90x12 80x8 80x8');

// Löschen im ersten Satz leert die folgenden, die denselben Wert hatten
let t = type(reducer(start, { type: 'workout/addExercise', exerciseId: 'kniebeuge' }), 0, 'kg', '60');
t = reducer(t, { type: 'workout/updateSet', exIndex: 0, setIndex: 0, patch: { kg: '' } });
assert.equal(sets(t), 'x x x');

// Beschädigte Daten werden bereinigt statt die App abstürzen zu lassen
{
  const n = normalizeData({ workouts: 'x', plans: null, settings: 5, customExercises: [null, { id: 'c', name: 'Ok' }] });
  assert.deepEqual(n.workouts, []);
  assert.deepEqual(n.plans, []);
  assert.equal(n.settings.restSeconds, 90);
  assert.equal(n.customExercises.length, 1);
  const w = normalizeData({ workouts: [{ id: 'a', startedAt: '2026-10-01T10:00:00Z' }, null, { startedAt: 'kaputt', exercises: [{ exerciseId: 'kniebeuge', sets: [null, { kg: 50, reps: 5, done: true }] }, {}] }] }).workouts;
  assert.equal(w.length, 2);
  assert.deepEqual(w[0].exercises, []);
  assert.equal(w[0].finishedAt, '2026-10-01T10:00:00Z');
  assert.equal(w[1].exercises.length, 1);
  assert.equal(w[1].exercises[0].sets.length, 1);
  assert.ok(w[1].id && !Number.isNaN(Date.parse(w[1].startedAt)));
  assert.ok(!Number.isNaN(Date.parse(w[1].finishedAt))); // ungültiges Ende → Startzeit
  assert.deepEqual(normalizeData({ updatedAt: 5 }), {}); // nur vorhandene Teile
  assert.equal(normalizeData({ activeWorkout: 7 }).activeWorkout, null);
}
// Eigene Übung bearbeiten: ID bleibt, Name/Gruppe ändern sich, andere Übungen unberührt
{
  let st = reducer(initialState, { type: 'exercise/add', exercise: { name: 'Rudern X', group: 'Rücken', equipment: 'Maschine', type: 'weight' } });
  st = reducer(st, { type: 'exercise/add', exercise: { name: 'Andere', group: 'Beine', equipment: 'Maschine', type: 'weight' } });
  const id = st.customExercises[0].id;
  st = reducer(st, { type: 'exercise/update', exercise: { id, name: 'Rudern sitzend', group: 'Rücken', equipment: 'Kabelzug', type: 'weight' } });
  assert.equal(st.customExercises[0].id, id);
  assert.equal(st.customExercises[0].name, 'Rudern sitzend');
  assert.equal(st.customExercises[0].equipment, 'Kabelzug');
  assert.equal(st.customExercises[0].custom, true);
  assert.equal(st.customExercises[1].name, 'Andere');
}
// Training wiederholen, Plan duplizieren, Favoriten, Pause je Übung
{
  let st = { ...initialState, workouts: [{ id: 'w1', planId: 'plan-ganzkoerper-a', name: 'Ganzkörper A', startedAt: '2026-10-01T10:00:00Z', finishedAt: '2026-10-01T11:00:00Z', exercises: [{ exerciseId: 'kniebeuge', target: 5, sets: [{ kg: 100, reps: 5, done: true }, { kg: 100, reps: 5, done: true }] }] }] };
  st = reducer(st, { type: 'workout/repeat', workoutId: 'w1' });
  assert.equal(st.activeWorkout.planId, 'plan-ganzkoerper-a');
  assert.deepEqual(st.activeWorkout.exercises[0].sets, [{ kg: 100, reps: 5, done: false }, { kg: 100, reps: 5, done: false }]);
  assert.equal(st.activeWorkout.exercises[0].target, 5);
  st = reducer(st, { type: 'workout/applySuggestion', exIndex: 0, patch: { kg: 102.5 } });
  assert.equal(st.activeWorkout.exercises[0].sets[1].kg, 102.5);
  const n = initialState.plans.length;
  st = reducer(st, { type: 'plan/duplicate', id: initialState.plans[0].id, name: 'Kopie' });
  assert.equal(st.plans.length, n + 1);
  assert.equal(st.plans[1].name, 'Kopie');
  assert.notEqual(st.plans[1].id, st.plans[0].id);
  assert.deepEqual(st.plans[1].exercises, st.plans[0].exercises);
  st = reducer(st, { type: 'favorite/toggle', id: 'kniebeuge' });
  assert.deepEqual(st.settings.favorites, ['kniebeuge']);
  st = reducer(st, { type: 'favorite/toggle', id: 'kniebeuge' });
  assert.deepEqual(st.settings.favorites, []);
  st = reducer(st, { type: 'exercise/rest', id: 'kniebeuge', seconds: 180 });
  assert.equal(st.settings.restByExercise.kniebeuge, 180);
  st = reducer(st, { type: 'exercise/rest', id: 'kniebeuge', seconds: null });
  assert.equal('kniebeuge' in st.settings.restByExercise, false);
}
// Neues Training übernimmt die Werte des letzten Mals Satz für Satz
{
  const plan = { id: 'p', name: 'P', exercises: [{ exerciseId: 'kniebeuge', sets: 4, reps: 5 }, { exerciseId: 'bankdruecken', sets: 3, reps: 8 }] };
  const hist = { id: 'w', startedAt: '2026-10-01T10:00:00Z', finishedAt: '2026-10-01T11:00:00Z', exercises: [
    { exerciseId: 'kniebeuge', sets: [{ kg: 100, reps: 5, done: true }, { kg: 100, reps: 5, done: true }, { kg: 95, reps: 4, done: true }] },
  ] };
  let st = reducer({ ...initialState, plans: [plan], workouts: [hist] }, { type: 'workout/start', planId: 'p' });
  const sq = st.activeWorkout.exercises[0].sets.map((x) => `${x.kg}x${x.reps}`).join(' ');
  assert.equal(sq, '100x5 100x5 95x4 95x4'); // 4 Sätze laut Plan, Satz 4 wie der letzte von damals
  assert.equal(st.activeWorkout.exercises[0].target, 5);
  const bp = st.activeWorkout.exercises[1].sets.map((x) => `${x.kg}x${x.reps}`).join(' ');
  assert.equal(bp, 'x8 x8 x8'); // noch nie gemacht → Plan-Vorgabe
  // frei hinzugefügt: so viele Sätze wie letztes Mal
  st = reducer(st, { type: 'workout/addExercise', exerciseId: 'kniebeuge' });
  assert.equal(st.activeWorkout.exercises[2].sets.map((x) => `${x.kg}x${x.reps}`).join(' '), '100x5 100x5 95x4');
  st = reducer(st, { type: 'workout/addExercise', exerciseId: 'plank' });
  assert.equal(st.activeWorkout.exercises[3].sets.length, 3);
}
console.log('reducer.js: alle Tests bestanden');

// Automatisches Beenden: Eingaben merken sich ihre Zeit, Beenden übernimmt die Endzeit
{
  let st = reducer(initialState, { type: 'workout/start', planId: 'plan-ganzkoerper-a', at: 1000 });
  assert.equal(st.activeWorkout.lastActivityAt, 1000);
  st = reducer(st, { type: 'workout/rest', endsAt: 5000 });
  assert.equal(st.activeWorkout.lastActivityAt, 1000); // Pause zählt nicht als Eingabe
  assert.equal(idleSince(st.activeWorkout, 30, 1000 + 29 * 60_000), null);
  assert.equal(idleSince(st.activeWorkout, 30, 1000 + 30 * 60_000), 1000);
  assert.equal(idleSince(st.activeWorkout, 0, 1e12), null); // ausgeschaltet
  assert.equal(idleSince({ startedAt: new Date(0).toISOString() }, 30, 31 * 60_000), 0); // ältere Trainings ohne Zeitstempel
}
{
  let st = reducer(initialState, { type: 'workout/start', planId: 'plan-ganzkoerper-a' });
  st = reducer(st, { type: 'workout/updateSet', exIndex: 0, setIndex: 0, patch: { kg: 60, reps: 5, done: true } });
  st = reducer(st, { type: 'workout/finish', finishedAt: '2026-01-01T10:00:00.000Z' });
  assert.equal(st.workouts[0].finishedAt, '2026-01-01T10:00:00.000Z');
  assert.equal('lastActivityAt' in st.workouts[0], false);
}
{
  const old = { id: 'w', name: 'X', startedAt: new Date(0).toISOString(), lastActivityAt: 0, exercises: [] };
  const st = reducer({ ...initialState, activeWorkout: null }, { type: 'undo/restore', snapshot: { activeWorkout: old }, at: 5 });
  assert.equal(st.activeWorkout.lastActivityAt, 5); // zurückgeholtes Training gilt als gerade benutzt
}
