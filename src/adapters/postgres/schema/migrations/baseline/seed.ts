/** The rows a fresh installation starts with, its identity drawn and its times stamped by the column defaults. */
export const baselineSeed: readonly string[] = [
  `INSERT INTO public.execution_cluster VALUES ('default', 64, 1);`,
  `INSERT INTO public.installation_authority DEFAULT VALUES;`,
  `INSERT INTO public.thread_wake_cursor VALUES (true, 0);`,
  `INSERT INTO public.execution_routing (singleton, work_route, evaluation_route, project_routes) VALUES (1, 'InCluster', 'InCluster', '{}'::jsonb);`,
];
