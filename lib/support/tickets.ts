import {
  collection, doc, getDocsFromServer, limit, orderBy, query, runTransaction, serverTimestamp, type Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/config';

export const ticketCategories = {
  billing: 'Billing and subscriptions',
  data: 'Data and synchronization',
  feature: 'Feature request or feedback',
  technical: 'Technical issue',
  other: 'Other',
} as const;
export const maxTicketMessageLength = 3000;

type TicketCategory = keyof typeof ticketCategories;
export type TicketInput = { category: TicketCategory; message: string };
export type SupportTicket = TicketInput & { id: string; createdAt: Timestamp; status: 'open' | 'resolved' };

export function ticketInput(category: string, message: string): TicketInput {
  if (!Object.hasOwn(ticketCategories, category)) throw new Error('Choose a category.');
  const description = message.trim();
  if (!description || description.length > maxTicketMessageLength) {
    throw new Error(`Enter a description of up to ${maxTicketMessageLength} characters.`);
  }
  return { category: category as TicketCategory, message: description };
}

function tickets(businessId: string, userId: string) {
  return collection(db, 'businesses', businessId, 'supportRequesters', userId, 'supportTickets');
}

export async function submitSupportTicket(businessId: string, userId: string, id: string, input: TicketInput) {
  const reference = doc(tickets(businessId, userId), id);
  await runTransaction(db, async transaction => {
    const prior = await transaction.get(reference);
    if (prior.exists()) {
      // A retry after a lost response should return the original ticket.
      if (prior.get('category') !== input.category || prior.get('message') !== input.message) {
        throw new Error('This ticket reference already belongs to another request.');
      }
      return;
    }
    transaction.set(reference, { ...input, createdAt: serverTimestamp(), status: 'open' });
  });
  return id;
}

export async function recentSupportTickets(businessId: string, userId: string) {
  const entries = await getDocsFromServer(query(tickets(businessId, userId), orderBy('createdAt', 'desc'), limit(25)));
  return entries.docs.map(entry => ({ ...entry.data(), id: entry.id }) as SupportTicket);
}
