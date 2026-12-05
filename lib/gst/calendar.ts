import { gstStates } from '@/lib/reports/gstr1';
import { shiftMonth } from '@/lib/workspace/exportModel';

export const gstPeriod = /^(20\d{2})-(0[1-9]|1[0-2])$/;
const dueOn22 = new Set(['22', '23', '24', '25', '26', '27', '29', '30', '31', '32', '33', '34', '35', '36', '37']);

export function filingCalendar(period: string, frequency: 'monthly' | 'qrmp', state: string) {
  if (!gstPeriod.test(period) || (frequency === 'qrmp' && !gstStates.has(state))) return [];
  const next = shiftMonth(period, 1);
  if (frequency === 'monthly') return [
    { form: 'GSTR-1', due: `${next}-11`, detail: 'Monthly outward supplies' },
    { form: 'GSTR-3B', due: `${next}-20`, detail: 'Monthly summary return' },
  ];
  if (Number(period.slice(-2)) % 3 === 0) return [
    { form: 'GSTR-1', due: `${next}-13`, detail: 'Quarterly outward supplies' },
    { form: 'GSTR-3B', due: `${next}-${dueOn22.has(state) ? '22' : '24'}`, detail: 'Quarterly summary return' },
  ];
  return [
    { form: 'IFF', due: `${next}-13`, detail: 'Optional invoice furnishing' },
    { form: 'PMT-06', due: `${next}-25`, detail: 'Monthly payment when applicable' },
  ];
}
