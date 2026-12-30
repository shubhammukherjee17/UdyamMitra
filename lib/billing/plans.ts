export const plans = {
  'starter-monthly': { name: 'Starter', period: 'monthly', amount: 14900, cycles: 12 },
  'starter-yearly': { name: 'Starter', period: 'yearly', amount: 89900, cycles: 3 },
  'professional-monthly': { name: 'Professional', period: 'monthly', amount: 29900, cycles: 12 },
  'professional-yearly': { name: 'Professional', period: 'yearly', amount: 109900, cycles: 3 },
} as const;
export type Plan = keyof typeof plans;
export function isPlan(value: unknown): value is Plan {
  return typeof value === 'string' && Object.hasOwn(plans, value);
}
export function checkoutPath(plan: Plan) { return '/subscribe?plan=' + plan; }
export const finished = ['cancelled', 'expired', 'completed'];
export type Subscription = { plan: Plan; id: string; status: string; paid: number; next: number | null; url?: string };
