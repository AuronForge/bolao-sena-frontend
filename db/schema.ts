// Intentionally empty by default.
// Add Drizzle tables here when the site actually needs a database.
// See examples/d1/db/schema.ts for an opt-in example.
export {};
import { sqliteTable, text, integer, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const participations = sqliteTable('participations', {
  id: text('id').primaryKey(),
  submissionKey: text('submission_key').notNull(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  gamesJson: text('games_json').notNull(),
  gameCount: integer('game_count').notNull(),
  totalCents: integer('total_cents').notNull(),
  status: text('status').notNull().default('pending_payment'),
  createdAt: text('created_at').notNull(),
}, table => [uniqueIndex('participations_submission_key_unique').on(table.submissionKey)]);
