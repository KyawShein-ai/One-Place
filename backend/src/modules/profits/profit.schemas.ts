import { z } from 'zod';

export const profitSummaryQuerySchema = z.object({
  body: z.object({}).strict(),
  params: z.object({}).strict(),
  query: z
    .object({
      range: z.enum(['last7Days', 'thisMonth', 'last30Days', 'allTime']).default('thisMonth'),
    })
    .strict(),
});
