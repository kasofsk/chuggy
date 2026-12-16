\set ON_ERROR_STOP on
\getenv owner_password CHUG_PG_OWNER_PASSWORD
\getenv ticket_service_password CHUG_PG_TICKET_SERVICE_PASSWORD
\getenv api_password CHUG_PG_API_PASSWORD
\getenv scheduler_password CHUG_PG_SCHEDULER_PASSWORD
\getenv finalizer_password CHUG_PG_FINALIZER_PASSWORD
\getenv worker_plane_password CHUG_PG_WORKER_PLANE_PASSWORD
\getenv configuration_importer_password CHUG_PG_CONFIGURATION_IMPORTER_PASSWORD
\getenv pool_plane_password CHUG_PG_POOL_PLANE_PASSWORD
\getenv access_plane_password CHUG_PG_ACCESS_PLANE_PASSWORD
\getenv metrics_plane_password CHUG_PG_METRICS_PLANE_PASSWORD
\getenv agreement_plane_password CHUG_PG_AGREEMENT_PLANE_PASSWORD
BEGIN;

SELECT format('REVOKE CONNECT ON DATABASE %I FROM %I; DROP ROLE %2$I',
              current_database(), role_name)
  FROM unnest(ARRAY['chuggy_selector_service_login']) AS role_name
 WHERE EXISTS (SELECT FROM pg_roles WHERE rolname = role_name)
\gexec

SELECT format('CREATE ROLE %I NOLOGIN', role_name)
  FROM unnest(ARRAY['chuggy_boundary_owner', 'chuggy_ticket_service', 'chuggy_api',
                    'chuggy_selector_service', 'chuggy_selector_control',
                    'chuggy_selector_review', 'chuggy_scheduler',
                    'chuggy_finalizer', 'chuggy_worker_plane', 'chuggy_pool_plane',
                    'chuggy_access_plane', 'chuggy_configuration_importer',
                    'chuggy_metrics_plane', 'chuggy_agreement_plane']) AS role_name
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name)
\gexec

SELECT format('CREATE ROLE %I LOGIN', role_name)
  FROM unnest(ARRAY['chuggy_owner', 'chuggy_ticket_service_login', 'chuggy_api_login',
                    'chuggy_scheduler_login', 'chuggy_finalizer_login',
                    'chuggy_worker_plane_login', 'chuggy_pool_plane_login',
                    'chuggy_access_plane_login',
                    'chuggy_configuration_importer_login',
                    'chuggy_metrics_plane_login',
                    'chuggy_agreement_plane_login']) AS role_name
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = role_name)
\gexec

ALTER ROLE chuggy_boundary_owner WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_ticket_service WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_api WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_selector_service WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_selector_control WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_selector_review WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_scheduler WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_finalizer WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_worker_plane WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_pool_plane WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_access_plane WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_configuration_importer WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_metrics_plane WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_agreement_plane WITH NOLOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 PASSWORD NULL VALID UNTIL 'infinity';
ALTER ROLE chuggy_owner WITH LOGIN INHERIT NOCREATEDB CREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_ticket_service_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_api_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_scheduler_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_finalizer_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_worker_plane_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_pool_plane_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_access_plane_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_configuration_importer_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_metrics_plane_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';
ALTER ROLE chuggy_agreement_plane_login WITH LOGIN INHERIT NOCREATEDB NOCREATEROLE
  CONNECTION LIMIT -1 VALID UNTIL 'infinity';

SELECT format('ALTER ROLE %I WITH%s%s%s', rolname,
              CASE WHEN rolsuper THEN ' NOSUPERUSER' END,
              CASE WHEN rolreplication THEN ' NOREPLICATION' END,
              CASE WHEN rolbypassrls THEN ' NOBYPASSRLS' END)
  FROM pg_roles
 WHERE rolname = ANY (ARRAY['chuggy_boundary_owner', 'chuggy_ticket_service', 'chuggy_api',
                            'chuggy_selector_service', 'chuggy_selector_control',
                            'chuggy_selector_review', 'chuggy_scheduler',
                            'chuggy_finalizer', 'chuggy_worker_plane', 'chuggy_pool_plane',
                            'chuggy_access_plane', 'chuggy_configuration_importer',
                            'chuggy_metrics_plane', 'chuggy_agreement_plane',
                            'chuggy_owner', 'chuggy_ticket_service_login', 'chuggy_api_login',
                            'chuggy_scheduler_login', 'chuggy_finalizer_login',
                            'chuggy_worker_plane_login', 'chuggy_pool_plane_login',
                            'chuggy_access_plane_login',
                            'chuggy_configuration_importer_login',
                            'chuggy_metrics_plane_login',
                            'chuggy_agreement_plane_login'])
   AND (rolsuper OR rolreplication OR rolbypassrls)
\gexec

ALTER ROLE chuggy_owner PASSWORD :'owner_password';
ALTER ROLE chuggy_ticket_service_login PASSWORD :'ticket_service_password';
ALTER ROLE chuggy_api_login PASSWORD :'api_password';
ALTER ROLE chuggy_scheduler_login PASSWORD :'scheduler_password';
ALTER ROLE chuggy_finalizer_login PASSWORD :'finalizer_password';
ALTER ROLE chuggy_worker_plane_login PASSWORD :'worker_plane_password';
ALTER ROLE chuggy_pool_plane_login PASSWORD :'pool_plane_password';
ALTER ROLE chuggy_access_plane_login PASSWORD :'access_plane_password';
ALTER ROLE chuggy_configuration_importer_login PASSWORD :'configuration_importer_password';
ALTER ROLE chuggy_metrics_plane_login PASSWORD :'metrics_plane_password';
ALTER ROLE chuggy_agreement_plane_login PASSWORD :'agreement_plane_password';

GRANT chuggy_ticket_service TO chuggy_ticket_service_login;
GRANT chuggy_api TO chuggy_api_login;
GRANT chuggy_scheduler TO chuggy_scheduler_login;
GRANT chuggy_finalizer TO chuggy_finalizer_login;
GRANT chuggy_worker_plane TO chuggy_worker_plane_login;
GRANT chuggy_pool_plane TO chuggy_pool_plane_login;
GRANT chuggy_access_plane TO chuggy_access_plane_login;
GRANT chuggy_configuration_importer TO chuggy_configuration_importer_login;
GRANT chuggy_metrics_plane TO chuggy_metrics_plane_login;
GRANT chuggy_agreement_plane TO chuggy_agreement_plane_login;
GRANT chuggy_boundary_owner, chuggy_ticket_service, chuggy_api, chuggy_selector_service,
      chuggy_selector_control, chuggy_selector_review, chuggy_scheduler,
      chuggy_finalizer, chuggy_worker_plane, chuggy_pool_plane,
      chuggy_access_plane, chuggy_configuration_importer, chuggy_metrics_plane,
      chuggy_agreement_plane TO chuggy_owner;

SELECT format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC', current_database())
\gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), role_name)
  FROM unnest(ARRAY['chuggy_owner', 'chuggy_ticket_service_login', 'chuggy_api_login',
                    'chuggy_scheduler_login', 'chuggy_finalizer_login',
                    'chuggy_worker_plane_login', 'chuggy_pool_plane_login',
                    'chuggy_access_plane_login',
                    'chuggy_configuration_importer_login',
                    'chuggy_metrics_plane_login',
                    'chuggy_agreement_plane_login']) AS role_name
\gexec

GRANT USAGE, CREATE ON SCHEMA public TO chuggy_owner;
GRANT CREATE ON SCHEMA public TO chuggy_boundary_owner;
GRANT USAGE ON SCHEMA public TO chuggy_boundary_owner, chuggy_ticket_service, chuggy_api,
                                chuggy_selector_service, chuggy_selector_control,
                                chuggy_selector_review, chuggy_scheduler, chuggy_finalizer,
                                chuggy_worker_plane, chuggy_pool_plane,
                                chuggy_access_plane, chuggy_configuration_importer,
                                chuggy_metrics_plane, chuggy_agreement_plane;

COMMIT;
