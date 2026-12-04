import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followingDate, recurringRequest, scheduleDay, scheduleDueAt } from '../lib/recurring/schedule.ts';

test('monthly schedules recover their original day after short months and weekly schedules cross years', () => {
  assert.equal(followingDate('2027-01-31', '2027-01-31', 'monthly'), '2027-02-28');
  assert.equal(followingDate('2027-02-28', '2027-01-31', 'monthly'), '2027-03-31');
  assert.equal(followingDate('2028-01-31', '2028-01-31', 'monthly'), '2028-02-29');
  assert.equal(followingDate('2027-12-29', '2027-12-29', 'weekly'), '2028-01-05');
});

test('due times follow local midnight, including changes in UTC offset', () => {
  assert.equal(new Date(scheduleDueAt('2027-01-31', 'Asia/Kolkata')).toISOString(), '2027-01-30T18:30:00.000Z');
  assert.equal(new Date(scheduleDueAt('2027-03-14', 'America/New_York')).toISOString(), '2027-03-14T05:00:00.000Z');
  assert.equal(new Date(scheduleDueAt('2027-03-15', 'America/New_York')).toISOString(), '2027-03-15T04:00:00.000Z');
  const at = scheduleDueAt('2027-06-01', 'Pacific/Auckland');
  assert.equal(scheduleDay(at - 1, 'Pacific/Auckland'), '2027-05-31');
  assert.equal(scheduleDay(at, 'Pacific/Auckland'), '2027-06-01');
  const create = { action: 'create', businessId: 'workspace', scheduleId: '399e3801-5c9d-4c4e-8aba-80fea1640d6c',
    kind: 'sales', sourceId: 'invoice', label: 'Monthly rent', frequency: 'monthly', startDate: '2027-01-31' };
  assert.equal(recurringRequest.safeParse({ ...create, timeZone: 'Not/A/Zone' }).success, false);
  assert.equal(recurringRequest.safeParse({ ...create, timeZone: '+05:30' }).success, false);
});
