// A separate daily schedule shares the same authenticated handler and recovery lock.
export { GET } from '../catch-up/route';

export const runtime = 'nodejs';
export const maxDuration = 60;
