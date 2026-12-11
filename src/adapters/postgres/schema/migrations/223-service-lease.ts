/**
 * The lease one copy of the scheduler, and one of the finalizer, acts under,
 * so that a second copy of either waits rather than acting beside it.
 *
 * ONE ROW PER SERVICE, AND EACH ROLE REACHES ITS OWN ROW ALONE. The scheduler
 * and the finalizer are granted the same columns, and a row-level policy for
 * each holds it to the row its service names, so neither can take or end the
 * other's lease.
 *
 * THE EXPIRY IS THE DATABASE'S. A lease is granted as a duration added to
 * `now()`, and lapses when `now()` passes it; no row carries an instant a
 * process chose.
 */

import { finalizerRole, schedulerRole, type Migration } from "../shared.ts";

/** The longest holder, which is `serviceLeaseHolderCharsMax` at 223. */
const holderCharsMaxAt223 = 128;

export const migration223: Migration = {
  version: 223,
  name: "one copy of the scheduler, and one of the finalizer, acts at a time",
  statements: [
    `CREATE TABLE public.service_lease (
       service text PRIMARY KEY
         CONSTRAINT service_lease_service_is_known
         CHECK (service = ANY (ARRAY['Scheduler'::text, 'Finalizer'::text])),
       holder text NOT NULL
         CONSTRAINT service_lease_holder_is_bounded
         CHECK (length(holder) BETWEEN 1 AND ${String(holderCharsMaxAt223)}),
       expires_at timestamptz NOT NULL
     )`,
    "ALTER TABLE public.service_lease ENABLE ROW LEVEL SECURITY",
    `CREATE POLICY service_lease_scheduler_holds_its_own ON public.service_lease
       TO ${schedulerRole}
       USING (service = 'Scheduler') WITH CHECK (service = 'Scheduler')`,
    `CREATE POLICY service_lease_finalizer_holds_its_own ON public.service_lease
       TO ${finalizerRole}
       USING (service = 'Finalizer') WITH CHECK (service = 'Finalizer')`,
    `GRANT SELECT, INSERT ON TABLE public.service_lease
       TO ${schedulerRole}, ${finalizerRole}`,
    `GRANT UPDATE (holder, expires_at) ON TABLE public.service_lease
       TO ${schedulerRole}, ${finalizerRole}`,
  ],
};
