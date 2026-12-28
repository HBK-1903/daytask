import test from 'node:test'
import assert from 'node:assert/strict'
import { getElapsedSeconds, getHabitCalendarState, getHabitWeekMetrics, isHabitScheduledOnWeekday, getReminderSyncFailure, getSnoozeDate, getTaskCompletionStreak, isTaskCountableForAnalytics } from '../.test-dist/domain.js'
import { parseQuickTaskInput } from '../.test-dist/quickAdd.js'
import { getSessionExpiryMs, isSessionExpiredLocally } from '../.test-dist/session.js'
import { getNextOccurrenceDate, shiftDateByDays } from '../.test-dist/repeat.js'

test('habit calendar separates completed, planned-missed, today, upcoming, and off-schedule dates', () => {
  assert.equal(getHabitCalendarState('2026-10-26', '2026-10-30', true, 'selectedDays', [1, 3, 5]), 'completed')
  assert.equal(getHabitCalendarState('2026-10-28', '2026-10-30', false, 'selectedDays', [1, 3, 5]), 'missed')
  assert.equal(getHabitCalendarState('2026-10-30', '2026-10-30', false, 'selectedDays', [1, 3, 5]), 'today')
  assert.equal(getHabitCalendarState('2026-10-31', '2026-10-30', false, 'selectedDays', [1, 3, 5]), 'off')
  assert.equal(getHabitCalendarState('2026-11-02', '2026-10-30', false, 'selectedDays', [1, 3, 5]), 'upcoming')
  assert.equal(getHabitCalendarState('2026-10-28', '2026-10-30', false, 'weekly', undefined), 'flexible')
})

test('weekday-specific habits only count toward the selected weekdays while legacy weekly habits remain eligible', () => {
  assert.equal(isHabitScheduledOnWeekday('selectedDays', [1, 3, 5], 3), true)
  assert.equal(isHabitScheduledOnWeekday('selectedDays', [1, 3, 5], 4), false)
  assert.equal(isHabitScheduledOnWeekday(undefined, undefined, 4), true)
  assert.equal(isHabitScheduledOnWeekday('weekly', undefined, 4), true)
})

test('weekly habit progress is derived from unique check dates and its own target', () => {
  const result = getHabitWeekMetrics(['2026-10-26', '2026-10-26', '2026-10-28', '2026-10-20'], 4, ['2026-10-26', '2026-10-27', '2026-10-28'])
  assert.deepEqual(result, { checkCount: 2, target: 4, progress: 50 })
})

test('habit progress is capped and invalid targets use a safe default', () => {
  assert.deepEqual(getHabitWeekMetrics(['2026-10-26', '2026-10-27'], 1, ['2026-10-26', '2026-10-27']), { checkCount: 2, target: 1, progress: 100 })
  assert.deepEqual(getHabitWeekMetrics([], 0, []), { checkCount: 0, target: 7, progress: 0 })
})

test('recurring tasks create the next future occurrence without generating overdue missed instances', () => {
  const completeOn = new Date(2026, 9, 30, 14).getTime()
  assert.equal(getNextOccurrenceDate('2026-10-30', 'daily', completeOn), '2026-10-31')
  assert.equal(getNextOccurrenceDate('2026-10-26', 'weekly', completeOn), '2026-11-02')
  assert.equal(getNextOccurrenceDate('2026-10-01', 'weekly', completeOn), '2026-11-05')
})

test('monthly recurrence preserves its original day and clamps short months safely', () => {
  const completed = new Date(2026, 0, 31, 10).getTime()
  assert.equal(getNextOccurrenceDate('2026-01-31', 'monthly', completed, 31), '2026-02-28')
  assert.equal(getNextOccurrenceDate('2026-02-28', 'monthly', completed, 31), '2026-03-31')
})

test('deadline offset shifts with a recurring schedule across month and year boundaries', () => {
  assert.equal(shiftDateByDays('2026-12-29', 3), '2027-01-01')
  assert.equal(shiftDateByDays('2026-02-28', -2), '2026-02-26')
})

test('local session expiry check handles valid, expired, and malformed JWT payloads', () => {
  const now = 1_800_000_000_000
  const token = `header.${btoa(JSON.stringify({ exp: Math.floor(now / 1000) + 60 }))}.signature`
  assert.equal(getSessionExpiryMs(token), now + 60_000)
  assert.equal(isSessionExpiredLocally(token, now), false)
  assert.equal(isSessionExpiredLocally(`header.${btoa(JSON.stringify({ exp: Math.floor(now / 1000) }))}.signature`, now), true)
  assert.equal(getSessionExpiryMs('not-a-jwt'), null)
  assert.equal(isSessionExpiredLocally('not-a-jwt', now), true)
})

test('quick task capture parses Turkish relative dates and clock times without moving an unmentioned date', () => {
  const base = new Date(2026, 9, 30, 9, 0)
  assert.deepEqual(parseQuickTaskInput('Yarın saat 14:30 İngilizce tekrar', base), {
    title: 'İngilizce tekrar', date: '2026-10-31', time: '14:30', hasDate: true, hasTime: true,
  })
  assert.deepEqual(parseQuickTaskInput('Cumartesi 9:15 kısa yürüyüş', base), {
    title: 'kısa yürüyüş', date: '2026-10-31', time: '09:15', hasDate: true, hasTime: true,
  })
  assert.deepEqual(parseQuickTaskInput('Raporu hazırla', base), {
    title: 'Raporu hazırla', date: '2026-10-30', time: '18:00', hasDate: false, hasTime: false,
  })
  assert.equal(parseQuickTaskInput('31.02 25:80 bozuk tarih', base).title, '31.02 25:80 bozuk tarih')
})

test('snooze starts from the current time and crosses midnight correctly', () => {
  const now = new Date(2026, 9, 30, 23, 55, 0)
  const later = getSnoozeDate(now, 10)
  assert.equal(later.getDate(), 31)
  assert.equal(later.getHours(), 0)
  assert.equal(later.getMinutes(), 5)
})

test('elapsed timer time catches up after a delayed browser tick', () => {
  assert.equal(getElapsedSeconds(10_000, 702_000, 23), 715)
  assert.equal(getElapsedSeconds(20_000, 10_000, 0), 0)
})

test('reminder sync reports rejected and non-2xx requests but accepts a full success set', () => {
  assert.equal(getReminderSyncFailure([{ status: 'fulfilled', value: { ok: true, status: 200 } }]), null)
  assert.equal(getReminderSyncFailure([{ status: 'fulfilled', value: { ok: false, status: 503 } }]), 'Worker isteği başarısız (HTTP 503).')
  assert.equal(getReminderSyncFailure([{ status: 'rejected', reason: new Error('offline') }]), 'Bağlantı kurulamadı.')
})

test('task completion streak requires completed task dates, pauses through today, and records longest run', () => {
  assert.deepEqual(getTaskCompletionStreak(['2026-10-26', '2026-10-27', '2026-10-28'], '2026-10-28'), { current: 3, longest: 3, completedToday: true })
  assert.deepEqual(getTaskCompletionStreak(['2026-10-26', '2026-10-27'], '2026-10-28'), { current: 2, longest: 2, completedToday: false })
  assert.deepEqual(getTaskCompletionStreak(['2026-10-20', '2026-10-21', '2026-10-24'], '2026-10-25'), { current: 1, longest: 2, completedToday: false })
  assert.deepEqual(getTaskCompletionStreak([], '2026-10-28'), { current: 0, longest: 0, completedToday: false })
})

test('analytics completion excludes future tasks but includes completed early tasks', () => {
  const now = new Date(2026, 9, 30, 14, 0, 0)
  const dates = ['2026-10-30', '2026-10-31']
  assert.equal(isTaskCountableForAnalytics({ date: '2026-10-30', time: '13:00', done: false }, dates, '2026-10-30', now), true)
  assert.equal(isTaskCountableForAnalytics({ date: '2026-10-30', time: '15:00', done: false }, dates, '2026-10-30', now), false)
  assert.equal(isTaskCountableForAnalytics({ date: '2026-10-31', time: '10:00', done: true }, dates, '2026-10-30', now), true)
  assert.equal(isTaskCountableForAnalytics({ date: '2026-11-01', time: '10:00', done: true }, dates, '2026-10-30', now), false)
})
