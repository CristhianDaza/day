import test from 'node:test';
import assert from 'node:assert/strict';
import {
  defaultNotices,
  digestDue,
  isQuiet,
  noticeError,
  readNoticeSettings,
  pauseKey,
  splitNotices,
  summarizeNotices,
  tomorrowMorning,
  pauseLabel,
} from '../src/noticePreferences.ts';

const at = (hour) => Date.parse('2026-12-31T' + hour);
test('las preferencias son opcionales y rechazan horas y categorías inválidas', () => {
  const base = defaultNotices();
  assert.equal(isQuiet(base, at('23:00')), false);
  assert.equal(digestDue(base, at('18:00')), false);
  assert.ok(noticeError({ ...base, quiet: true, start: base.end }));
  assert.ok(noticeError({ ...base, digest: true, digestTime: '24:00' }));
  assert.deepEqual(
    readNoticeSettings({
      hidden: ['xyz', 'focus', 'focus', 'constructor'],
      quiet: true,
      start: '',
      digest: true,
      digestTime: '00:60',
    }),
    { ...base, hidden: ['focus'] }
  );
});
test('el silencio incluye el inicio y excluye el final en ambos sentidos', () => {
  const settings = readNoticeSettings({ ...defaultNotices(), quiet: true, digest: true });
  assert.equal(readNoticeSettings({ ...settings, end: settings.start }).quiet, false);
  for (const [time, expected] of [
    ['21:59', false],
    ['22:00', true],
    ['00:00', true],
    ['06:59', true],
    ['07:00', false],
  ])
    assert.equal(isQuiet(settings, at(time)), expected);
  const lunch = { ...settings, start: '12:30', end: '13:20' };
  for (const time of ['00:00', '12:29', '13:20', '23:00'])
    assert.equal(isQuiet(lunch, at(time)), false);
  assert.equal(isQuiet(lunch, at('12:30')), true);
  assert.equal(digestDue(settings, at('07:59')), false);
  assert.equal(digestDue(settings, at('08:00')), true);
});
test('aplazar un vencimiento atraviesa el cambio de año, pero no afecta una nueva fecha', () => {
  const deadline = { type: 'deadline', id: 'deadline:abc:2026-12-31:today' };
  const late = { ...deadline, id: deadline.id.replace('today', 'late') };
  const other = { ...deadline, id: 'deadline:abc:2027-01-01:today' };
  const resume = tomorrowMorning(at('23:30'));
  assert.equal(pauseLabel(resume, '2026-12-31'), '01/01/2027 · 09:00');
  const pauses = { [pauseKey(deadline)]: resume };
  assert.deepEqual(splitNotices([late, other], [], pauses, resume - 1), {
    visible: [other],
    later: [late],
  });
  assert.deepEqual(splitNotices([late], [], pauses, resume), { visible: [late], later: [] });
});
test('el resumen cuenta avisos vigentes y separa actividad, categorías ocultas y pausas', () => {
  const rows = [
    { type: 'reminder', id: 'reminder:a:1' },
    { type: 'reminder', id: 'reminder:a:2' },
    { type: 'automation', activity: true },
    { type: 'blocked', id: 'blocked:b' },
    { type: 'deadline', id: 'deadline:x' },
  ];
  const { visible, later } = splitNotices(
    rows,
    ['deadline'],
    { 'reminder:a:1': 80, 'blocked:b': 20 },
    10
  );
  assert.deepEqual(later, [rows[3], rows[0]]);
  assert.deepEqual(summarizeNotices(visible), {
    total: 1,
    groups: [{ type: 'reminder', label: 'Recordatorios', count: 1 }],
  });
});
