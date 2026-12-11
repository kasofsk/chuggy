import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import {
  acceptanceFunction,
  accessPlaneRole,
  agreementPlaneRole,
  agentAccountCredentialOffFunction,
  agentAccountCredentialOnFunction,
  agentAccountCredentialRetireFunction,
  agentAccountCredentialStandingFunction,
  agentAccountNamedCredentialPausesFunction,
  agentAccountNamedPauseFunction,
  agentAccountPauseFunction,
  agentAccountPressFunction,
  agentAccountSettingWriteFunction,
  agentAccountStandingFunction,
  accountIdentityFunction,
  apiRole,
  boundaryOwnerRole,
  cancellationFunction,
  configurationFollowingCandidatesFunction,
  configurationFollowingMoveFunction,
  configurationImporterRole,
  finalizerRole,
  metricsPlaneRole,
  notificationPublishFunction,
  poolPlaneRole,
  projectChangeAppendFunction,
  projectChangeRetainedFunction,
  projectChangeSweepFunction,
  repositoryBindingReadFunction,
  repositoryBindingListAllFunction,
  repositoryBindingListFunction,
  repositoryBindingWriteFunction,
  repositoryLandingReadFunction,
  repositoryLandingWriteFunction,
  repositoryRetirementWriteFunction,
  rateLimitedTicketsFunction,
  rateLimitResumeFunction,
  runnerLossResumeFunction,
  runnerLostTicketsFunction,
  schedulerRole,
  selectorControlRole,
  selectorReviewRole,
  selectorServiceRole,
  ticketUpdatedDependenciesFunction,
  ticketRateLimitResumableFunction,
  ticketUsageResumeFunction,
  ticketRunnerLossFunction,
  ticketRunStepFailureFunction,
  ticketServiceRole,
  workerPlaneRole,
  workerRunBindingFunction,
  workerRunConfigurationFunction,
  workerRunLimitFunction,
  workerRunContextFunction,
  workerRunTotalFunction,
  workerRunUsageFunction,
  workerRunTranscriptFunction,
  workerRunTurnsFunction,
} from "../../src/adapters/postgres/schema.ts";
import {
  postgresHarnessDenial,
  postgresHarnessOpen,
  postgresHarnessProject,
  type PostgresHarness,
} from "./harness.ts";

const sourceInsertColumns =
  "base,commit,expected_base,manifest,project,ref,repository,tenant";
const schedulerSourceInsertPrivilege = {
  table_name: "execution_result_source",
  privilege_type: "INSERT",
  columns: sourceInsertColumns,
};
const admittedWorkerColumns = "image,name,published_at,version";
/** What a scheduler publishes of its routing and its session launch at boot, and all of it. */
const executionRoutingColumns =
  "evaluation_route,project_routes,published_at,singleton,work_route";
const sessionRoutingColumns =
  "project_routes,published_at,singleton,thread_route";
const sessionLaunchColumns =
  "authority,backoff_secs,bounds,deadline_secs,image,mirrors,model,published_at,singleton";
/** The relations one run's evidence lives in, named once for every case. */
const runEvidenceRelations = [
  "execution_run",
  "execution_run_transcript_batch",
  "execution_run_turn",
  "execution_run_total",
  "execution_run_model_usage",
  "execution_run_context",
];
const schedulerReportInsertPrivilege = {
  table_name: "execution_result_report",
  privilege_type: "INSERT",
  columns: "manifest,project,report,tenant",
};

let harness: PostgresHarness;
before(async () => {
  harness = await postgresHarnessOpen();
});
after(async () => {
  await harness.close();
});

test("every runtime role may read only the migration ledger contract", async () => {
  for (const role of [
    accessPlaneRole,
    metricsPlaneRole,
    agreementPlaneRole,
    apiRole,
    ticketServiceRole,
    schedulerRole,
    finalizerRole,
  ]) {
    assert.equal(
      await harness.attemptAs(
        role,
        "SELECT version,name FROM schema_migration ORDER BY version",
      ),
      undefined,
    );
  }
});

test("the retired selector's roles hold no grant on a table, a column, a routine or any other object", async () => {
  assert.deepEqual(
    await harness.query(
      `SELECT grantee, 'table' AS kind, table_name AS object
         FROM information_schema.role_table_grants WHERE grantee = ANY($1::text[])
       UNION ALL
       SELECT grantee, 'column', table_name || '.' || column_name
         FROM information_schema.role_column_grants WHERE grantee = ANY($1::text[])
       UNION ALL
       SELECT grantee, 'routine', specific_name
         FROM information_schema.role_routine_grants WHERE grantee = ANY($1::text[])
       UNION ALL
       SELECT grantee, 'usage', object_name
         FROM information_schema.role_usage_grants WHERE grantee = ANY($1::text[])`,
      [[selectorServiceRole, selectorControlRole, selectorReviewRole]],
    ),
    [],
  );
});

test("no runtime role but the API and the scheduler reads a project's bindings through the door", async () => {
  for (const role of [
    ticketServiceRole,
    selectorServiceRole,
    finalizerRole,
    workerPlaneRole,
    poolPlaneRole,
    configurationImporterRole,
  ])
    assert.match(
      (await harness.attemptAs(
        role,
        `SELECT repository FROM ${repositoryBindingListFunction}('tenant','project',NULL)`,
      )) ?? "",
      postgresHarnessDenial(repositoryBindingListFunction),
      role,
    );
  for (const [role, why] of [
    [apiRole, "the role whose route answers the listing still holds the door"],
    [schedulerRole, "the scheduler holds it beside the API"],
  ] as const)
    assert.equal(
      await harness.attemptAs(
        role,
        `SELECT repository FROM ${repositoryBindingListFunction}('tenant','project',NULL)`,
      ),
      undefined,
      why,
    );
});

/**
 * `list_repository_bindings` crosses partitions where the per-project listing
 * does not, so it is held apart from every role but the one whose job is every
 * partition's. The API is refused it by name: an API caller is always asking on
 * behalf of one project, and it already holds the per-project door that answers
 * that question.
 */
test("only the importer lists every binding there is", async () => {
  const listing = `SELECT tenant,project,repository FROM ${repositoryBindingListAllFunction}(NULL)`;
  assert.equal(
    await harness.attemptAs(configurationImporterRole, listing),
    undefined,
    "the role that imports for every partition holds the door",
  );
  for (const role of [
    apiRole,
    ticketServiceRole,
    selectorServiceRole,
    schedulerRole,
    finalizerRole,
    workerPlaneRole,
    poolPlaneRole,
  ])
    assert.match(
      (await harness.attemptAs(role, listing)) ?? "",
      postgresHarnessDenial(repositoryBindingListAllFunction),
      role,
    );
});

test("the importer lists bindings and still cannot read the relation behind them", async () => {
  for (const statement of [
    "SELECT * FROM project_repository",
    "INSERT INTO project_repository DEFAULT VALUES",
    "UPDATE project_repository SET repository=repository",
  ])
    assert.match(
      (await harness.attemptAs(configurationImporterRole, statement)) ?? "",
      postgresHarnessDenial("project_repository"),
      statement,
    );
});

test("no runtime role but the API binds a repository, and none records one", async () => {
  for (const role of [
    ticketServiceRole,
    selectorServiceRole,
    schedulerRole,
    finalizerRole,
    workerPlaneRole,
    poolPlaneRole,
    configurationImporterRole,
  ]) {
    assert.match(
      (await harness.attemptAs(
        role,
        `SELECT ${repositoryBindingWriteFunction}('tenant','project','new','epoch','operation','kind','subject')`,
      )) ?? "",
      postgresHarnessDenial(repositoryBindingWriteFunction),
    );
    assert.match(
      (await harness.attemptAs(
        role,
        "INSERT INTO project_repository_bind_operation DEFAULT VALUES",
      )) ?? "",
      postgresHarnessDenial("project_repository_bind_operation"),
    );
    assert.match(
      (await harness.attemptAs(
        role,
        "SELECT * FROM project_repository_bind_operation",
      )) ?? "",
      postgresHarnessDenial("project_repository_bind_operation"),
    );
  }
});

test("the access plane's role reaches its invite links and tenants' display names, and is refused every relation that is not its own", async () => {
  assert.equal(
    await harness.attemptAs(
      accessPlaneRole,
      "UPDATE tenant SET display_name=display_name WHERE false",
    ),
    undefined,
  );
  assert.equal(
    await harness.attemptAs(
      accessPlaneRole,
      "SELECT link,token_digest,used_by,used_at,revoked_at,workspace,note,create_accounts FROM invite_link",
    ),
    undefined,
  );
  assert.equal(
    await harness.attemptAs(
      accessPlaneRole,
      "UPDATE invite_link SET used_by=NULL,used_at=NULL,workspace=NULL WHERE false",
    ),
    undefined,
  );
  for (const [statement, relation] of [
    ["SELECT * FROM project", "project"],
    ["UPDATE tenant SET tenant=tenant", "tenant"],
    ["DELETE FROM tenant", "tenant"],
    ["SELECT * FROM access_token", "access_token"],
    ["UPDATE invite_link SET role=role", "invite_link"],
    ["UPDATE invite_link SET token_digest=token_digest", "invite_link"],
    ["UPDATE invite_link SET tenant=tenant", "invite_link"],
    ["UPDATE invite_link SET create_accounts=create_accounts", "invite_link"],
    ["UPDATE invite_link SET note=note", "invite_link"],
  ] as const)
    assert.match(
      (await harness.attemptAs(accessPlaneRole, statement)) ?? "",
      postgresHarnessDenial(relation),
      statement,
    );
});

test("the metrics plane's role reads the columns its scrape names and nothing else", async () => {
  for (const statement of [
    `SELECT tenant,project,execution,ticket,task,source_request,owner,placement,configuration_revision FROM execution`,
    "SELECT tenant,project,request,task,kind,stage,evaluator FROM execution_request_task",
    "SELECT tenant,project,ticket,selection,overrides,repository FROM ticket_definition",
    "SELECT tenant,project,execution,attempt,state,personal,opened_at,ended_at FROM execution_attempt",
    "SELECT tenant,project,execution,attempt,turns,duration_ms,duration_api_ms FROM execution_run_total",
    "SELECT model,tokens_input,tokens_output,tokens_cache_creation,tokens_cache_read,cost_usd_micros FROM execution_run_model_usage",
    "SELECT tenant,project,revision,canonical FROM configuration_revision",
    "SELECT tenant,project,session,state,model,tokens,cost_micros,duration_ms,ended_at FROM session_turn",
    "SELECT tenant,project,session,kind,principal,scope FROM agent_session",
    "SELECT tenant,project,ticket,phase,escalation FROM ticket_projection",
    "SELECT tenant,project,seq,entry,committed_at,cause_kind,cause_id,configuration_revision FROM journal_entry",
    "SELECT tenant,project,ticket,authoring_version,authority_kind,authority_subject FROM draft_revision",
    "SELECT tenant,project,operation,authority_kind FROM operation",
    "SELECT principal,agent FROM agent_account_usage",
    "SELECT principal,agent FROM agent_account_limit",
    "SELECT reasons FROM agent_account_pause('principal','Claude')",
  ])
    assert.equal(
      await harness.attemptAs(metricsPlaneRole, statement),
      undefined,
      statement,
    );
  for (const [statement, relation] of [
    ["SELECT pool FROM execution_attempt", "execution_attempt"],
    ["SELECT workload FROM execution_attempt", "execution_attempt"],
    ["SELECT capability FROM execution_attempt", "execution_attempt"],
    ["SELECT requirement_value FROM execution", "execution"],
    ["SELECT definition FROM ticket_definition", "ticket_definition"],
    ["SELECT input FROM session_turn", "session_turn"],
    ["SELECT result FROM session_turn", "session_turn"],
    ["SELECT system_prompt FROM agent_session", "agent_session"],
    ["SELECT project_ref FROM agent_session", "agent_session"],
    [
      "SELECT authority_subject FROM configuration_revision",
      "configuration_revision",
    ],
    ["SELECT * FROM project", "project"],
    ["SELECT * FROM journal_entry", "journal_entry"],
    ["SELECT owner FROM journal_entry", "journal_entry"],
    ["SELECT authoring FROM draft_revision", "draft_revision"],
    ["SELECT brief FROM ticket_definition", "ticket_definition"],
    ["SELECT * FROM ticket_definition", "ticket_definition"],
    ["SELECT repository FROM draft_brief", "draft_brief"],
    ["SELECT authority_subject FROM operation", "operation"],
    ["SELECT command FROM operation", "operation"],
    ["SELECT escalation_evidence FROM ticket_projection", "ticket_projection"],
    ["UPDATE ticket_projection SET phase=phase", "ticket_projection"],
    ["SELECT credential FROM execution_run_total", "execution_run_total"],
    ["SELECT utilization FROM agent_account_usage", "agent_account_usage"],
    ["SELECT attempt FROM agent_account_limit", "agent_account_limit"],
    ["SELECT * FROM agent_account_setting", "agent_account_setting"],
    ["SELECT * FROM agent_account_press", "agent_account_press"],
    [
      "SELECT * FROM agent_account_credential_off",
      "agent_account_credential_off",
    ],
  ] as const)
    assert.match(
      (await harness.attemptAs(metricsPlaneRole, statement)) ?? "",
      postgresHarnessDenial(relation),
      statement,
    );
});

/**
 * The API holds the bind door, which is what its route drives. The door is
 * still the only way in: the operation ledger behind it stays unreadable and
 * unwritable to this role, so a bind identity cannot be spent twice by any path
 * but the one that decides the outcome.
 */
test("the API drives the bind door and still cannot reach the rows behind it", async () => {
  const raised =
    (await harness.attemptAs(
      apiRole,
      `SELECT ${repositoryBindingWriteFunction}('tenant','project','new','epoch','operation','kind','subject')`,
    )) ?? "";
  assert.doesNotMatch(
    raised,
    postgresHarnessDenial(repositoryBindingWriteFunction),
  );
  assert.match(raised, /repository binding project is absent/u);
  for (const statement of [
    "INSERT INTO project_repository_bind_operation DEFAULT VALUES",
    "SELECT * FROM project_repository_bind_operation",
  ]) {
    assert.match(
      (await harness.attemptAs(apiRole, statement)) ?? "",
      postgresHarnessDenial("project_repository_bind_operation"),
    );
  }
});

test("the API reads but cannot replace the installation authority", async () => {
  assert.equal(
    await harness.attemptAs(
      apiRole,
      "SELECT installation_id FROM installation_authority",
    ),
    undefined,
  );
  assert.match(
    (await harness.attemptAs(
      apiRole,
      "UPDATE installation_authority SET installation_id=installation_id",
    )) ?? "",
    postgresHarnessDenial("installation_authority"),
  );
});

test("only ingress and the writer may name a project's capacity account", async () => {
  const naming = `SELECT ${accountIdentityFunction}('tenant','project')`;
  assert.equal(await harness.attemptAs(ticketServiceRole, naming), undefined);
  assert.equal(await harness.attemptAs(apiRole, naming), undefined);
  for (const role of [schedulerRole, selectorServiceRole]) {
    assert.match(
      (await harness.attemptAs(role, naming)) ?? "",
      postgresHarnessDenial(accountIdentityFunction),
    );
  }
});

test("runtime roles cannot construct decision inputs directly", async () => {
  for (const role of [apiRole, ticketServiceRole]) {
    const refusal = await harness.attemptAs(
      role,
      `INSERT INTO decision_input
       (tenant,project,ordinal,input_kind,input_id,base_priority,lifecycle_generation)
       VALUES ('tenant','project',1,'Operation','input','Ordinary',1)`,
    );
    assert.match(refusal ?? "", postgresHarnessDenial("decision_input"));
  }
});

test("the API cannot construct any part of an accepted operation directly", async () => {
  const statements: readonly (readonly [string, string])[] = [
    [
      `INSERT INTO operation
       (tenant,project,operation,authority_kind,authority_subject,admission,
        key_version,key_digest,payload_digest,command,command_tag)
     VALUES ('tenant','project','operation','kind','subject','Ordinary',
       'v1','key','payload','command','Dispatch')`,
      "operation",
    ],
    [
      `UPDATE project SET ingress_next=ingress_next+1
      WHERE tenant='tenant' AND project='project'`,
      "project",
    ],
    [
      `INSERT INTO project_readiness (tenant,project,ready,generation)
     VALUES ('tenant','project',true,1)`,
      "project_readiness",
    ],
    [
      `UPDATE project_readiness SET ready=true, generation=generation+1
      WHERE tenant='tenant' AND project='project'`,
      "project_readiness",
    ],
  ];
  for (const [statement, object] of statements) {
    const refusal = await harness.attemptAs(apiRole, statement);
    assert.match(refusal ?? "", postgresHarnessDenial(object));
  }
  assert.deepEqual(
    await harness.query(
      `SELECT table_name, privilege_type FROM information_schema.role_column_grants
       WHERE grantee=$1 AND table_schema='public'
         AND table_name IN ('operation','project','project_readiness')
         AND privilege_type IN ('INSERT','UPDATE')
       ORDER BY table_name, privilege_type`,
      [apiRole],
    ),
    [],
  );
});

test("the API acceptance boundary rejects malformed command bytes", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "privilege-malformed-command",
  );
  for (const [operation, command] of [
    ["non-json", "garbage"],
    [
      "missing-value",
      '{"version":1,"command":"Decide","ticketCommand":{"type":"DispatchTicket"}}',
    ],
    [
      "missing-enum",
      '{"version":1,"command":"Decide","ticketCommand":{"type":"ReportTaskTerminal","value":{"type":"TerminalFailureReport","value":{"ticket":1,"failure":{"task":{"type":"WorkTask","value":{"ticket":1,"cycle":1}},"evidence":1},"kind":"NoSuchFailure"}}}}',
    ],
  ]) {
    const failure = await harness.attemptAs(
      apiRole,
      `SELECT * FROM ${acceptanceFunction}(
        '${partition.tenant}', '${partition.project}', '${operation}', 'User', 'subject',
        'v1', 'key-${operation}', 'payload', ARRAY['key-${operation}'], ARRAY['payload'],
        '${command}', 10, 20, NULL)`,
    );
    assert.equal(failure, undefined);
  }
  assert.deepEqual(
    await harness.query(
      `SELECT count(*)::text AS count FROM operation
       WHERE tenant=$1 AND project=$2`,
      [partition.tenant, partition.project],
    ),
    [{ count: "0" }],
  );
});

test("a well-formed completion is refused whatever authority it claims", async () => {
  const partition = await postgresHarnessProject(
    harness.store,
    "privilege-forged-completion",
  );
  /**
   * THE COMPLETION IS THE ONE THIS SCHEMA ADMITS, because a shape the
   * validator refuses is refused before a tag is derived at all: the arm this
   * case is about is the one that reads the tag, and a stale literal would
   * pass the case without ever reaching it.
   */
  const command = `{"version":1,"command":"Decide","ticketCommand":{"type":"ReportTaskTerminal","value":{"type":"TerminalFailureReport","value":{"ticket":1,"failure":{"task":{"type":"WorkTask","value":{"ticket":1,"cycle":1}},"evidence":1},"kind":"ProcessFailure"}}}}`;
  /**
   * The claimed kind is the caller's own text and acceptance compares it to
   * nothing, so the boundary's own kind has to be refused exactly as a
   * principal's is: a rule that only caught `User` would cost a forger one
   * string.
   */
  const kinds = ["User", "ExecutionScheduler", "Finalizer"];
  for (const kind of kinds) {
    const operation = `forged-${kind}`;
    const failure = await harness.attemptAs(
      apiRole,
      `SELECT * FROM ${acceptanceFunction}(
        '${partition.tenant}', '${partition.project}', '${operation}', '${kind}', 'subject',
        'v1', 'key-${operation}', 'payload', ARRAY['key-${operation}'], ARRAY['payload'],
        '${command}', 10, 20, NULL)`,
    );
    assert.equal(failure, undefined);
  }
  assert.deepEqual(
    await harness.query(
      `SELECT count(*)::text AS count FROM operation
       WHERE tenant=$1 AND project=$2`,
      [partition.tenant, partition.project],
    ),
    [{ count: "0" }],
  );
});

test("the API cannot append history or create focused work", async () => {
  for (const relation of [
    "journal_entry",
    "execution_request",
    "finalization_request",
  ]) {
    const refusal = await harness.attemptAs(
      apiRole,
      `INSERT INTO ${relation} DEFAULT VALUES`,
    );
    assert.match(refusal ?? "", postgresHarnessDenial(relation));
  }
});

test("the API cannot bypass versioned authoring functions", async () => {
  for (const [statement, object] of [
    [
      "INSERT INTO configuration_revision DEFAULT VALUES",
      "configuration_revision",
    ],
    ["INSERT INTO draft DEFAULT VALUES", "draft"],
    ["INSERT INTO draft_revision DEFAULT VALUES", "draft_revision"],
    ["INSERT INTO draft_brief DEFAULT VALUES", "draft_brief"],
    ["INSERT INTO draft_brief_link DEFAULT VALUES", "draft_brief_link"],
    ["INSERT INTO draft_brief_check DEFAULT VALUES", "draft_brief_check"],
    ["UPDATE draft_brief SET intent='forged'", "draft_brief"],
    [
      "INSERT INTO repository_configuration_provenance DEFAULT VALUES",
      "repository_configuration_provenance",
    ],
    [
      "UPDATE repository_configuration_provenance SET name='changed'",
      "repository_configuration_provenance",
    ],
    [
      "DELETE FROM repository_configuration_provenance",
      "repository_configuration_provenance",
    ],
    [
      "INSERT INTO repository_configuration_workload_path DEFAULT VALUES",
      "repository_configuration_workload_path",
    ],
    [
      "UPDATE repository_configuration_workload_path SET path='.chug/workloads/ci.json'",
      "repository_configuration_workload_path",
    ],
    [
      "DELETE FROM repository_configuration_workload_path",
      "repository_configuration_workload_path",
    ],
    ["UPDATE draft SET state='Released'", "draft"],
    ["UPDATE project SET ticket_next=ticket_next+1", "project"],
  ] as readonly (readonly [string, string])[]) {
    const refusal = await harness.attemptAs(apiRole, statement);
    assert.match(refusal ?? "", postgresHarnessDenial(object));
  }
});

test("the API reads one repository binding only through its boundary", async () => {
  assert.equal(
    await harness.attemptAs(
      apiRole,
      `SELECT * FROM ${repositoryBindingReadFunction}('tenant','project',NULL)`,
    ),
    undefined,
  );
  assert.match(
    (await harness.attemptAs(apiRole, "SELECT * FROM project_repository")) ??
      "",
    postgresHarnessDenial("project_repository"),
  );
});

/**
 * The worker plane holds a repository a pod names to its project's live
 * bindings before it mints anything for it, so it reads the binding through the
 * door that answers its retirement and holds nothing on the table.
 */
test("the worker plane reads one repository binding only through its boundary", async () => {
  assert.equal(
    await harness.attemptAs(
      workerPlaneRole,
      `SELECT * FROM ${repositoryLandingReadFunction}('tenant','project','repository')`,
    ),
    undefined,
  );
  assert.match(
    (await harness.attemptAs(
      workerPlaneRole,
      "SELECT * FROM project_repository",
    )) ?? "",
    postgresHarnessDenial("project_repository"),
  );
});

test("the ticket service reads one repository binding only through its boundary", async () => {
  assert.equal(
    await harness.attemptAs(
      ticketServiceRole,
      `SELECT * FROM ${repositoryBindingReadFunction}('tenant','project',NULL)`,
    ),
    undefined,
  );
  assert.match(
    (await harness.attemptAs(
      ticketServiceRole,
      "SELECT * FROM project_repository",
    )) ?? "",
    postgresHarnessDenial("project_repository"),
  );
});

/**
 * A release reads the repository its configuration was imported from inside
 * the decision transaction, so the writer's own role reads the provenance
 * table directly. Writing one is still the import function's alone: a writer
 * that could would be saying a configuration came from a repository nobody
 * imported it from.
 */
test("the ticket service reads configuration provenance and writes none", async () => {
  assert.equal(
    await harness.attemptAs(
      ticketServiceRole,
      "SELECT repository FROM repository_configuration_provenance",
    ),
    undefined,
  );
  for (const statement of [
    "INSERT INTO repository_configuration_provenance DEFAULT VALUES",
    "UPDATE repository_configuration_provenance SET name='changed'",
    "DELETE FROM repository_configuration_provenance",
  ]) {
    const refusal = await harness.attemptAs(ticketServiceRole, statement);
    assert.match(
      refusal ?? "",
      postgresHarnessDenial("repository_configuration_provenance"),
      statement,
    );
  }
});

test("runtime roles cannot write notification rows directly", async () => {
  for (const role of [apiRole, ticketServiceRole]) {
    for (const [statement, object] of [
      [
        "INSERT INTO project_notification DEFAULT VALUES",
        "project_notification",
      ],
      ["DELETE FROM project_notification", "project_notification"],
      ["UPDATE project SET notification_next=notification_next+1", "project"],
    ] as readonly (readonly [string, string])[]) {
      const refusal = await harness.attemptAs(role, statement);
      assert.match(refusal ?? "", postgresHarnessDenial(object));
    }
  }
  const refusal = await harness.attemptAs(
    apiRole,
    `SELECT ${notificationPublishFunction}('t','p','Draft','1',NULL,1)`,
  );
  assert.match(
    refusal ?? "",
    postgresHarnessDenial(notificationPublishFunction),
  );
});

test("the change log is written through its own boundary and read by the API alone", async () => {
  for (const role of [
    apiRole,
    ticketServiceRole,
    schedulerRole,
    finalizerRole,
  ]) {
    for (const statement of [
      `INSERT INTO project_change (tenant,project,kind,resource)
       VALUES ('tenant','project','Ticket','1')`,
      "UPDATE project_change SET resource=resource",
      "DELETE FROM project_change",
    ]) {
      assert.match(
        (await harness.attemptAs(role, statement)) ?? "",
        postgresHarnessDenial("project_change"),
      );
    }
    assert.match(
      (await harness.attemptAs(
        role,
        "INSERT INTO project_notification DEFAULT VALUES",
      )) ?? "",
      postgresHarnessDenial("project_notification"),
    );
  }
  for (const permitted of [
    "SELECT sequence,tenant,project,kind,resource,created_at FROM project_change",
    `SELECT ${projectChangeSweepFunction}(1)`,
    `SELECT ${projectChangeRetainedFunction}(1)`,
  ]) {
    assert.equal(await harness.attemptAs(apiRole, permitted), undefined);
  }
  assert.match(
    (await harness.attemptAs(
      apiRole,
      `SELECT ${projectChangeAppendFunction}('tenant','project','Ticket','1')`,
    )) ?? "",
    postgresHarnessDenial(projectChangeAppendFunction),
  );
  for (const role of [ticketServiceRole, schedulerRole, finalizerRole]) {
    assert.match(
      (await harness.attemptAs(
        role,
        `SELECT ${projectChangeSweepFunction}(1)`,
      )) ?? "",
      postgresHarnessDenial(projectChangeSweepFunction),
    );
  }
  assert.equal(
    await harness.attemptAs(
      ticketServiceRole,
      `SELECT ${projectChangeAppendFunction}('tenant','project','NativeAction','1')`,
    ),
    undefined,
  );
  assert.match(
    (await harness.attemptAs(
      finalizerRole,
      `SELECT ${projectChangeAppendFunction}('tenant','project','Ticket','1')`,
    )) ?? "",
    postgresHarnessDenial(projectChangeAppendFunction),
  );
});

/** Every runtime credential this installation deploys, none of which owns the boundary. */
const changeLogRuntimeRoles = [
  apiRole,
  schedulerRole,
  workerPlaneRole,
  ticketServiceRole,
  finalizerRole,
  selectorServiceRole,
  configurationImporterRole,
];

/** Which of those roles may execute one door, read off the catalogue by signature. */
async function changeLogExecutors(
  signature: string,
): Promise<readonly string[]> {
  const held = (await harness.query(
    `SELECT r.rolname FROM unnest($1::text[]) AS r(rolname)
      WHERE has_function_privilege(r.rolname,$2,'EXECUTE')
      ORDER BY r.rolname`,
    [changeLogRuntimeRoles, signature],
  )) as readonly { rolname: string }[];
  return held.map((row) => row.rolname);
}

/**
 * The append is split in two so that what a change row SAYS is the boundary's
 * to decide: the reading door names a reason the resource's own state supports,
 * and the reasoned door would let its caller wake a member's thread with a
 * sentence no state supports at all. `has_function_privilege` answers for a
 * grant to PUBLIC as well as to the role, so both ways of widening it are read
 * here.
 */
test("no runtime role may name the reason a change row wakes a thread with", async () => {
  assert.deepEqual(
    await changeLogExecutors(
      `${projectChangeAppendFunction}(text,text,text,text,text)`,
    ),
    [],
    "a runtime credential may write a wake reason of its own choosing",
  );
  assert.deepEqual(
    await changeLogExecutors(
      `${projectChangeAppendFunction}(text,text,text,text)`,
    ),
    [schedulerRole, ticketServiceRole],
    "the sweep disagrees with the reading door's own grants, so an empty roster would have read as a clean negative space",
  );
});

test("the API read credential cannot inspect private operation columns", async () => {
  for (const column of [
    "command",
    "authority_subject",
    "key_digest",
    "payload_digest",
  ]) {
    const refusal = await harness.attemptAs(
      apiRole,
      `SELECT ${column} FROM operation LIMIT 1`,
    );
    assert.match(refusal ?? "", postgresHarnessDenial("operation"));
  }
  assert.equal(
    await harness.attemptAs(
      apiRole,
      "SELECT operation,accepted_at FROM operation LIMIT 1",
    ),
    undefined,
  );
  assert.equal(
    await harness.attemptAs(
      apiRole,
      "SELECT ticket,phase,seq FROM ticket_projection LIMIT 1",
    ),
    undefined,
  );
});

test("the security-definer owner is non-login and non-escalating", async () => {
  assert.deepEqual(
    await harness.query(
      `SELECT rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls
       FROM pg_roles WHERE rolname=$1`,
      [boundaryOwnerRole],
    ),
    [
      {
        rolcanlogin: false,
        rolsuper: false,
        rolcreaterole: false,
        rolcreatedb: false,
        rolbypassrls: false,
      },
    ],
  );
});

/**
 * A `SECURITY DEFINER` body runs with the privileges of the function's owner,
 * so who owns one is the whole of what it is allowed to be. The migration hands
 * every one of them to the boundary owner, and this asks the server rather than
 * the chain whether any was left behind: the identity that applied the chain is
 * whatever a deployment ran it as, and `deploy/rig/postgres/postgres-roles.sql`
 * argues from none of them being owned by it.
 */
test("every security-definer function is owned by the boundary owner and none by whoever migrated", async () => {
  assert.deepEqual(
    await harness.query(
      `SELECT DISTINCT r.rolname AS owner
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         JOIN pg_roles r ON r.oid = p.proowner
        WHERE n.nspname='public' AND p.prosecdef
        ORDER BY r.rolname`,
    ),
    [{ owner: boundaryOwnerRole }],
  );
});

/**
 * The other side of the same handover, which decides whether a later GRANT
 * needs the membership `deploy/rig/postgres/postgres-roles.sql` gives: the
 * migrating identity is left every relation and no function but a trigger
 * body. A CHECK helper or a `SECURITY DEFINER` body left behind turns this red
 * where the ownership case above would still pass.
 */
test("whoever migrated keeps every relation and no body but a trigger function", async () => {
  assert.deepEqual(
    await harness.query(
      `SELECT count(DISTINCT c.relowner)::text AS owners,
              bool_or(r.rolname = $1) AS boundary
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
         JOIN pg_roles r ON r.oid = c.relowner
        WHERE n.nspname='public'`,
      [boundaryOwnerRole],
    ),
    [{ owners: "1", boundary: false }],
  );
  assert.deepEqual(
    await harness.query(
      `SELECT DISTINCT pg_get_function_result(p.oid) AS returns, p.prosecdef
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         JOIN pg_roles r ON r.oid = p.proowner
        WHERE n.nspname='public' AND r.rolname <> $1
        ORDER BY 1`,
      [boundaryOwnerRole],
    ),
    [{ returns: "trigger", prosecdef: false }],
  );
});

/**
 * Ownership rather than `SECURITY DEFINER` is what decides whether a GRANT by
 * the migrating identity lands, and this is the case that separates them: the
 * boundary owner holds an ordinary body too, and granting EXECUTE on it is the
 * whole of a migration this chain carries.
 */
test("the function a migration grants execute on is the boundary owner's and is no security definer", async () => {
  assert.deepEqual(
    await harness.query(
      `SELECT r.rolname AS owner, p.prosecdef
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         JOIN pg_roles r ON r.oid = p.proowner
        WHERE n.nspname='public' AND p.proname = $1`,
      [accountIdentityFunction],
    ),
    [{ owner: boundaryOwnerRole, prosecdef: false }],
  );
});

test("the API reads a ticket's questions, how each was answered and by whom, and no more of the desk", async () => {
  assert.equal(
    await harness.attemptAs(
      apiRole,
      `SELECT a.action,a.kind,a.authorizing_seq,a.state,r.resolution
         FROM native_action a
         JOIN native_action_resolution r USING (tenant, project, action)
        WHERE a.ticket=1`,
    ),
    undefined,
  );
  assert.equal(
    await harness.attemptAs(
      apiRole,
      `SELECT action,state,resolution,execution,answered_by,answered_at
         FROM native_action WHERE ticket=1`,
    ),
    undefined,
  );
  for (const column of [
    "effect_position",
    "action_version",
    "required_capability",
    "escalation",
  ]) {
    const refusal = await harness.attemptAs(
      apiRole,
      `SELECT ${column} FROM native_action`,
    );
    assert.match(refusal ?? "", postgresHarnessDenial("native_action"));
  }
  assert.deepEqual(
    await harness.query(
      `SELECT table_name, privilege_type,
              string_agg(column_name, ',' ORDER BY column_name) AS columns
         FROM information_schema.role_column_grants
        WHERE grantee=$1 AND table_schema='public'
          AND table_name IN ('native_action','native_action_resolution')
        GROUP BY table_name, privilege_type
        ORDER BY table_name, privilege_type`,
      [apiRole],
    ),
    [
      {
        table_name: "native_action",
        privilege_type: "SELECT",
        columns:
          "action,answered_at,answered_by,authorizing_seq,execution,feedback,kind,project,resolution,state,tenant,ticket",
      },
      {
        table_name: "native_action_resolution",
        privilege_type: "SELECT",
        columns: "action,project,resolution,tenant",
      },
    ],
  );
});

test("the scheduler cannot write ticket state or append history", async () => {
  for (const [statement, object] of [
    ["INSERT INTO journal_entry DEFAULT VALUES", "journal_entry"],
    ["UPDATE journal_entry SET entry='rewritten'", "journal_entry"],
    ["DELETE FROM journal_entry", "journal_entry"],
    ["INSERT INTO ticket_projection DEFAULT VALUES", "ticket_projection"],
    ["UPDATE ticket_projection SET phase='Done'", "ticket_projection"],
    ["UPDATE project SET head=1", "project"],
    ["UPDATE project SET lifecycle='Suspended'", "project"],
    ["INSERT INTO execution_request DEFAULT VALUES", "execution_request"],
    ["INSERT INTO finalization_request DEFAULT VALUES", "finalization_request"],
    ["UPDATE native_action SET state='Resolved'", "native_action"],
    ["INSERT INTO ticket_source DEFAULT VALUES", "ticket_source"],
    ["INSERT INTO ticket_definition DEFAULT VALUES", "ticket_definition"],
  ] as readonly (readonly [string, string])[]) {
    const refusal = await harness.attemptAs(schedulerRole, statement);
    assert.match(refusal ?? "", postgresHarnessDenial(object));
  }
});

test("the scheduler reaches the decision mailbox only through the doors built for it", async () => {
  for (const [statement, object] of [
    [
      `INSERT INTO decision_input
       (tenant,project,ordinal,input_kind,input_id,base_priority,lifecycle_generation)
     VALUES ('tenant','project',1,'Operation','input','Completion',1)`,
      "decision_input",
    ],
    ["UPDATE decision_input SET state='Cancelled'", "decision_input"],
    ["INSERT INTO operation DEFAULT VALUES", "operation"],
    ["UPDATE operation SET command='{}'", "operation"],
    ["UPDATE project SET ingress_next=1", "project"],
    [
      "INSERT INTO project_readiness (tenant,project,ready,generation) VALUES ('t','p',true,1)",
      "project_readiness",
    ],
    ["UPDATE project_readiness SET ready=true", "project_readiness"],
    [
      `SELECT ${acceptanceFunction}('t','p','o','User','s','v1','k','p',
       ARRAY['k'],ARRAY['p'],'{}',10,20,NULL)`,
      acceptanceFunction,
    ],
    [
      `SELECT ${cancellationFunction}('t','p','o','User','s')`,
      cancellationFunction,
    ],
    [
      `SELECT ${notificationPublishFunction}('t','p','Draft','1',NULL,1)`,
      notificationPublishFunction,
    ],
  ] as readonly (readonly [string, string])[]) {
    const refusal = await harness.attemptAs(schedulerRole, statement);
    assert.match(refusal ?? "", postgresHarnessDenial(object));
  }
});

test("only the API reads the failed run step an escalated ticket stopped at", async () => {
  assert.deepEqual(
    await changeLogExecutors(
      `${ticketRunStepFailureFunction}(text,text,bigint)`,
    ),
    [apiRole],
  );
});

test("only the API reads the dependencies a ticket's last update named", async () => {
  assert.deepEqual(
    await changeLogExecutors(
      `${ticketUpdatedDependenciesFunction}(text,text,bigint)`,
    ),
    [apiRole],
  );
});

test("only the scheduler finds and resumes a job lost on its runner, and only the API reads the loss", async () => {
  assert.deepEqual(
    await changeLogExecutors(`${ticketRunnerLossFunction}(text,text,bigint)`),
    [apiRole],
  );
  assert.deepEqual(
    await changeLogExecutors(`${runnerLostTicketsFunction}(bigint,integer)`),
    [schedulerRole],
  );
  assert.deepEqual(
    await changeLogExecutors(
      `${runnerLossResumeFunction}(text,text,bigint,bigint,text,text,bigint,bigint)`,
    ),
    [schedulerRole],
  );
});

test("only the scheduler finds and resumes a job a usage limit stopped on its runner, and no runtime role asks the rule itself", async () => {
  assert.deepEqual(
    await changeLogExecutors(
      `${ticketRateLimitResumableFunction}(text,text,bigint,bigint,bigint)`,
    ),
    [],
  );
  assert.deepEqual(
    await changeLogExecutors(
      `${rateLimitedTicketsFunction}(bigint,bigint,integer)`,
    ),
    [schedulerRole],
  );
  assert.deepEqual(
    await changeLogExecutors(
      `${rateLimitResumeFunction}(text,text,bigint,bigint,bigint,text,text,bigint,bigint)`,
    ),
    [schedulerRole],
  );
});

test("only the API reads, sets, presses, retires and turns off and on a credential of a person's own agent account and reads an escalation's usage resume, through doors alone", async () => {
  for (const signature of [
    `${agentAccountStandingFunction}(text)`,
    `${agentAccountCredentialStandingFunction}(text)`,
    `${agentAccountSettingWriteFunction}(text,text,smallint,smallint,boolean)`,
    `${agentAccountPressFunction}(text,text)`,
    `${agentAccountCredentialRetireFunction}(text,text,text)`,
    `${agentAccountCredentialOffFunction}(text,text,text)`,
    `${agentAccountCredentialOnFunction}(text,text,text)`,
    `${ticketUsageResumeFunction}(text,text,bigint,bigint,bigint)`,
  ])
    assert.deepEqual(await changeLogExecutors(signature), [apiRole], signature);
  assert.deepEqual(
    await changeLogExecutors(`${agentAccountPauseFunction}(text,text)`),
    [apiRole],
    "the API asks the rule of a waiting attempt's agent",
  );
  assert.deepEqual(
    await changeLogExecutors(
      `${agentAccountNamedPauseFunction}(text,text,text[])`,
    ),
    [apiRole],
    "the API asks the rule of a waiting attempt's agent for the credentials a runner named",
  );
  assert.deepEqual(
    await changeLogExecutors(
      `${agentAccountNamedCredentialPausesFunction}(text,text,text[])`,
    ),
    [],
    "only the pool plane is answered which named credentials are paused",
  );
  for (const [statement, relation] of [
    ["SELECT * FROM agent_account_usage", "agent_account_usage"],
    ["SELECT * FROM agent_account_limit", "agent_account_limit"],
    ["SELECT * FROM agent_account_setting", "agent_account_setting"],
    [
      "INSERT INTO agent_account_press(principal,agent,pressed_at) VALUES('p','Claude',now())",
      "agent_account_press",
    ],
    ["DELETE FROM agent_account_usage", "agent_account_usage"],
    ["DELETE FROM agent_account_limit", "agent_account_limit"],
    [
      "SELECT * FROM agent_account_credential_off",
      "agent_account_credential_off",
    ],
    [
      "INSERT INTO agent_account_credential_off VALUES('p','Claude','work')",
      "agent_account_credential_off",
    ],
    [
      "DELETE FROM agent_account_credential_off",
      "agent_account_credential_off",
    ],
  ] as const)
    assert.match(
      (await harness.attemptAs(apiRole, statement)) ?? "",
      postgresHarnessDenial(relation),
      statement,
    );
});

test("only the importer reads the tickets following a head and moves one, and it still accepts and revises nothing itself", async () => {
  assert.deepEqual(
    await changeLogExecutors(
      `${configurationFollowingCandidatesFunction}(text,text,text,text,text,bigint,integer)`,
    ),
    [configurationImporterRole],
  );
  assert.deepEqual(
    await changeLogExecutors(
      `${configurationFollowingMoveFunction}(text,text,bigint,bigint,text,text,text,text,bigint,bigint)`,
    ),
    [configurationImporterRole],
  );
  assert.deepEqual(
    await changeLogExecutors(
      `${acceptanceFunction}(text,text,text,text,text,text,text,text,text[],text[],text,bigint,bigint,text,text,text)`,
    ),
    [apiRole],
  );
  assert.deepEqual(
    await changeLogExecutors(
      "revise_draft(text,text,bigint,bigint,text,text,text,text,text[],text[],text[],text,text,text,text,text,text,text,text,text,text)",
    ),
    [apiRole],
  );
});

test("the scheduler cannot rewrite a settlement, a result or its own entitlement", async () => {
  for (const [statement, object] of [
    ["UPDATE execution SET outcome='Passed'", "execution"],
    ["UPDATE execution SET result_manifest='manifest'", "execution"],
    ["UPDATE execution SET completion_operation='operation'", "execution"],
    ["UPDATE execution SET account='another'", "execution"],
    ["DELETE FROM execution", "execution"],
    ["UPDATE execution_result SET verdict='Pass'", "execution_result"],
    ["DELETE FROM execution_result", "execution_result"],
    [
      "UPDATE execution_result_artifact SET bytes=0",
      "execution_result_artifact",
    ],
    ["DELETE FROM execution_result_artifact", "execution_result_artifact"],
    ["DELETE FROM execution_attempt", "execution_attempt"],
    ["UPDATE execution_attempt SET attempt_number=1", "execution_attempt"],
    ["DELETE FROM scheduler_incident", "scheduler_incident"],
    ["UPDATE capacity_account SET maximum=9001", "capacity_account"],
    [
      "INSERT INTO capacity_account (account,cluster,reserved,maximum,policy_revision) VALUES ('a','default',0,9001,1)",
      "capacity_account",
    ],
    ["UPDATE execution_cluster SET slots_max=9001", "execution_cluster"],
    ["INSERT INTO recovery_epoch (epoch) VALUES ('minted')", "recovery_epoch"],
  ] as readonly (readonly [string, string])[]) {
    const refusal = await harness.attemptAs(schedulerRole, statement);
    assert.match(refusal ?? "", postgresHarnessDenial(object));
  }
});

test("the scheduler cannot move an execution's route once it is registered", async () => {
  const refusal = await harness.attemptAs(
    schedulerRole,
    "UPDATE execution SET placement='Pool'",
  );
  assert.match(refusal ?? "", postgresHarnessDenial("execution"));
});

/** Every non-SELECT grant the scheduler role holds, which is the whole of its write surface. */
const schedulerWritePrivileges = [
  {
    table_name: "admitted_worker",
    privilege_type: "INSERT",
    columns: admittedWorkerColumns,
  },
  {
    table_name: "admitted_worker",
    privilege_type: "UPDATE",
    columns: admittedWorkerColumns,
  },
  {
    table_name: "execution",
    privilege_type: "INSERT",
    columns:
      "account,cluster,configuration_digest,configuration_revision,cpu_millis,execution,memory_mib,owner,placement,platform_default_version,project,requirement_digest,requirement_identity,requirement_source,requirement_value,source_request,task,tenant,ticket,workload_digest",
  },
  {
    table_name: "execution",
    privilege_type: "UPDATE",
    columns:
      "attempt_next,placement_backoff_from,retries_spent,status,terminal_at",
  },
  {
    table_name: "execution_attempt",
    privilege_type: "INSERT",
    columns:
      "agent,assignment,attempt,attempt_number,capability,capability_secret_digest,claimed_at,cleanup_completed_at,credential_absent,credential_absent_reason,ended_at,evidence,execution,generation,invocation,invoked,lease_expires_at,lease_owner,manifest,opened_at,personal,pool,pool_principal,pool_refusal,pool_refusal_fault,project,recovery_epoch,runner_benches_credential,runtime,state,tenant,workload",
  },
  {
    table_name: "execution_attempt",
    privilege_type: "UPDATE",
    columns:
      "cleanup_completed_at,ended_at,evidence,generation,invocation,lease_expires_at,lease_owner,state,workload",
  },
  {
    table_name: "execution_request",
    privilege_type: "UPDATE",
    columns: "claim_expires_at,claim_generation,claim_owner,state",
  },
  {
    table_name: "execution_result",
    privilege_type: "INSERT",
    columns:
      "attempt,digest,execution,manifest,manifest_ordinal,project,recorded_at,schema_version,tenant,verdict",
  },
  {
    table_name: "execution_result_artifact",
    privilege_type: "INSERT",
    columns: "bytes,digest,manifest,ordinal,path,project,role,tenant",
  },
  schedulerReportInsertPrivilege,
  schedulerSourceInsertPrivilege,
  {
    table_name: "execution_routing",
    privilege_type: "INSERT",
    columns: executionRoutingColumns,
  },
  {
    table_name: "execution_routing",
    privilege_type: "UPDATE",
    columns: executionRoutingColumns,
  },
  {
    table_name: "execution_verdict_carry",
    privilege_type: "INSERT",
    columns: "execution,project,source_execution,tenant",
  },
  {
    table_name: "project",
    privilege_type: "UPDATE",
    columns: "manifest_next",
  },
  {
    table_name: "scheduler_incident",
    privilege_type: "INSERT",
    columns:
      "attempt,evidence,execution,incident,kind,observed_at,project,tenant",
  },
  {
    table_name: "service_lease",
    privilege_type: "INSERT",
    columns: "expires_at,holder,service",
  },
  {
    table_name: "service_lease",
    privilege_type: "UPDATE",
    columns: "expires_at,holder",
  },
  {
    table_name: "session_launch",
    privilege_type: "INSERT",
    columns: sessionLaunchColumns,
  },
  {
    table_name: "session_launch",
    privilege_type: "UPDATE",
    columns: sessionLaunchColumns,
  },
  {
    table_name: "session_routing",
    privilege_type: "INSERT",
    columns: sessionRoutingColumns,
  },
  {
    table_name: "session_routing",
    privilege_type: "UPDATE",
    columns: sessionRoutingColumns,
  },
];

test("the scheduler's write surface is exactly the columns execution and capacity need, and what it publishes", async () => {
  assert.deepEqual(
    await harness.query(
      `SELECT table_name, privilege_type,
              string_agg(column_name, ',' ORDER BY column_name) AS columns
         FROM information_schema.role_column_grants
        WHERE grantee=$1 AND table_schema='public'
          AND privilege_type <> 'SELECT'
        GROUP BY table_name, privilege_type
        ORDER BY table_name, privilege_type`,
      [schedulerRole],
    ),
    schedulerWritePrivileges,
  );
});

/** Every relation the scheduler is granted a column of to read. */
const schedulerReadRelations: readonly string[] = [
  "admitted_worker",
  "capacity_account",
  "configuration_revision",
  "draft_revision",
  "execution",
  "execution_attempt",
  "execution_cluster",
  "execution_request",
  "execution_request_task",
  "execution_result",
  "execution_result_artifact",
  "execution_result_report",
  "execution_result_source",
  "execution_routing",
  "finalization_attempt",
  "input_bundle_reference",
  "personal_runner",
  "personal_runner_project",
  "project",
  "project_execution_placement",
  "recovery_epoch",
  "scheduler_incident",
  "schema_migration",
  "selector_project_settings",
  "service_lease",
  "session_launch",
  "session_routing",
  "thread_wake_cursor",
  "ticket_definition",
  "ticket_projection",
  "ticket_source",
  "ticket_take",
];

test("the scheduler reads execution and capacity, of the project only its lifecycle, of a member's runner what it declared, who first drafted a ticket and who took it, which tickets a project holds, where each project runs, why a finalization attempt failed, a project's thread standing rules, and how far the thread wake pass has read", async () => {
  const read = (await harness.query(
    `SELECT table_name AS relation,
            string_agg(column_name, ',' ORDER BY column_name) AS columns
       FROM information_schema.role_column_grants
      WHERE grantee=$1 AND table_schema='public' AND privilege_type='SELECT'
      GROUP BY table_name ORDER BY table_name`,
    [schedulerRole],
  )) as readonly { relation: string; columns: string }[];
  assert.deepEqual(
    read.map((row) => row.relation),
    schedulerReadRelations,
  );
  assert.equal(
    read.find((row) => row.relation === "ticket_projection")?.columns,
    "project,tenant,ticket",
  );
  assert.equal(
    read.find((row) => row.relation === "finalization_attempt")?.columns,
    "attempt,failure_kind,project,proposal_base_commit,proposal_base_ref,queue_failed_checks,queue_failed_checks_truncated,queue_group_commit,tenant",
  );
  assert.equal(
    read.find((row) => row.relation === "project")?.columns,
    "lifecycle,lifecycle_generation,manifest_next,project,tenant",
  );
  assert.equal(
    read.find((row) => row.relation === "personal_runner")?.columns,
    "capabilities,memory_ceiling_mib,memory_room_mib,owner,principal,tenant",
  );
  assert.equal(
    read.find((row) => row.relation === "draft_revision")?.columns,
    "authoring_version,authority_kind,authority_subject,project,tenant,ticket",
  );
});

test("of a project's selector settings the scheduler reads only its North Star and its thread standing rules", async () => {
  assert.deepEqual(
    await harness.query(
      `SELECT string_agg(column_name, ',' ORDER BY column_name) AS columns
         FROM information_schema.role_column_grants
        WHERE grantee=$1 AND table_schema='public' AND privilege_type='SELECT'
          AND table_name='selector_project_settings'`,
      [schedulerRole],
    ),
    [{ columns: "north_star,project,tenant,thread_standing_rules" }],
  );
});

test("the scheduler reads the refusal a pool writes on an attempt, and the image fault beside it", async () => {
  assert.deepEqual(
    await harness.query(
      `SELECT has_column_privilege($1, 'public.execution_attempt', 'pool_refusal', 'SELECT') AS reads,
              has_column_privilege($1, 'public.execution_attempt', 'pool_refusal_fault', 'SELECT') AS reads_fault`,
      [schedulerRole],
    ),
    [{ reads: true, reads_fault: true }],
  );
});

test("the scheduler is non-login and non-escalating", async () => {
  assert.deepEqual(
    await harness.query(
      `SELECT rolcanlogin, rolsuper, rolcreaterole, rolcreatedb, rolbypassrls
       FROM pg_roles WHERE rolname=$1`,
      [schedulerRole],
    ),
    [
      {
        rolcanlogin: false,
        rolsuper: false,
        rolcreaterole: false,
        rolcreatedb: false,
        rolbypassrls: false,
      },
    ],
  );
});

/**
 * The worker plane reaches run evidence through its functions alone and holds
 * no table privilege on the relations behind them, so a bearer that got past
 * one boundary still cannot write a row the others own.
 */
test("run evidence is written through its boundary and read by the API alone", async () => {
  for (const named of [
    `${workerRunConfigurationFunction}('digest',1,'path','digest',1)`,
    `${workerRunTranscriptFunction}('digest',1,1,'path','digest',1,1)`,
    `${workerRunTurnsFunction}('digest',1,'[]'::jsonb)`,
    `${workerRunTotalFunction}('digest',1,1,1,1,1,1,1,1,1,'List',1,NULL,NULL,'[]'::jsonb)`,
    `${workerRunContextFunction}('digest',1,'[]'::jsonb)`,
    `${workerRunUsageFunction}('digest',1,'{}'::jsonb)`,
    `${workerRunLimitFunction}('digest',1,NULL,NULL)`,
  ]) {
    assert.equal(
      await harness.attemptAs(workerPlaneRole, `SELECT ${named}`),
      undefined,
    );
    for (const role of [
      apiRole,
      ticketServiceRole,
      schedulerRole,
      finalizerRole,
    ])
      assert.match(
        (await harness.attemptAs(role, `SELECT ${named}`)) ?? "",
        /permission denied for function/u,
      );
  }
  for (const relation of runEvidenceRelations) {
    assert.equal(
      await harness.attemptAs(apiRole, `SELECT tenant FROM ${relation}`),
      undefined,
    );
    assert.match(
      (await harness.attemptAs(
        workerPlaneRole,
        `SELECT tenant FROM ${relation}`,
      )) ?? "",
      postgresHarnessDenial(relation),
    );
    assert.match(
      (await harness.attemptAs(apiRole, `DELETE FROM ${relation}`)) ?? "",
      postgresHarnessDenial(relation),
    );
  }
  assert.equal(
    await harness.attemptAs(
      apiRole,
      "SELECT report FROM execution_result_report",
    ),
    undefined,
  );
});

/**
 * The API reads which artifacts an attempt's worker uploaded, which is how a
 * run's own error text is found, and writes none: a reservation is the worker
 * plane's, made through its boundary alone.
 */
test("the API reads a worker's artifact reservations and writes none", async () => {
  assert.equal(
    await harness.attemptAs(
      apiRole,
      "SELECT tenant,project,execution,attempt,path,digest,bytes FROM worker_artifact_reservation",
    ),
    undefined,
  );
  for (const write of [
    "DELETE FROM worker_artifact_reservation",
    "UPDATE worker_artifact_reservation SET bytes=0",
    "INSERT INTO worker_artifact_reservation(path) VALUES('path')",
  ])
    assert.match(
      (await harness.attemptAs(apiRole, write)) ?? "",
      postgresHarnessDenial("worker_artifact_reservation"),
      write,
    );
});

test("the API reads which execution a carried one carried from and writes no carry", async () => {
  assert.equal(
    await harness.attemptAs(
      apiRole,
      "SELECT tenant,project,execution,source_execution FROM execution_verdict_carry",
    ),
    undefined,
  );
  for (const refused of [
    "SELECT carried_at FROM execution_verdict_carry",
    "DELETE FROM execution_verdict_carry",
    "UPDATE execution_verdict_carry SET source_execution='other'",
    "INSERT INTO execution_verdict_carry(execution) VALUES('execution')",
  ])
    assert.match(
      (await harness.attemptAs(apiRole, refused)) ?? "",
      postgresHarnessDenial("execution_verdict_carry"),
      refused,
    );
});

test("the API reads an execution's route and owner and writes neither", async () => {
  assert.equal(
    await harness.attemptAs(apiRole, "SELECT placement,owner FROM execution"),
    undefined,
  );
  for (const write of [
    "UPDATE execution SET placement='Pool'",
    "UPDATE execution SET owner=NULL",
  ])
    assert.match(
      (await harness.attemptAs(apiRole, write)) ?? "",
      postgresHarnessDenial("execution"),
      write,
    );
});

test("the binding every evidence function opens with is nobody's to call", async () => {
  for (const role of [
    apiRole,
    ticketServiceRole,
    schedulerRole,
    finalizerRole,
    workerPlaneRole,
  ])
    assert.match(
      (await harness.attemptAs(
        role,
        `SELECT * FROM ${workerRunBindingFunction}('digest',1)`,
      )) ?? "",
      /permission denied for function/u,
    );
});

/**
 * The two landing doors and the retirement: writing a binding's settings and
 * ending the binding are the API's questions, asked on behalf of one project by
 * routes it already gates. Reading one is the API's too, the worker plane's,
 * which holds a repository a pod names to its project's live bindings, and the
 * finalizer's, whose mints read whether a binding allows the pipeline
 * definitions; every other runtime role reads a binding as part of a row it
 * already holds a door for, so none of them holds these.
 */
test("no runtime role but the API writes a binding's settings or retires one, and only it, the worker plane and the finalizer read one", async () => {
  const calls = [
    [
      repositoryLandingReadFunction,
      `SELECT landing_kind,landing_mode,landing_policy,pipelines_writable,pipelines_runnable FROM ${repositoryLandingReadFunction}('tenant','project','repository')`,
      [apiRole, workerPlaneRole, finalizerRole],
    ],
    [
      repositoryLandingWriteFunction,
      `SELECT outcome FROM ${repositoryLandingWriteFunction}('tenant','project','repository','GitMerge','Push','Direct','GitMerge','Push','Direct',false,false,NULL,NULL)`,
      [apiRole],
    ],
    [
      repositoryRetirementWriteFunction,
      `SELECT outcome FROM ${repositoryRetirementWriteFunction}('tenant','project','repository')`,
      [apiRole],
    ],
  ] as const;
  for (const [door, call, holders] of calls) {
    for (const role of [
      apiRole,
      ticketServiceRole,
      selectorServiceRole,
      schedulerRole,
      finalizerRole,
      workerPlaneRole,
      configurationImporterRole,
    ]) {
      const refused = await harness.attemptAs(role, call);
      if ((holders as readonly string[]).includes(role))
        assert.equal(refused, undefined, `${role} holds the door: ${call}`);
      else
        assert.match(
          refused ?? "",
          postgresHarnessDenial(door),
          `${role}: ${call}`,
        );
    }
  }
});

/** The two columns a binding's row lets an update move, and the one role holding them. */
test("only the boundary owner may move the columns the doors write", async () => {
  const granted = async (role: string, column: string): Promise<unknown> =>
    (
      await harness.query(
        "SELECT has_column_privilege($1,'project_repository',$2,'UPDATE') AS granted",
        [role, column],
      )
    )[0]?.["granted"];
  for (const role of [
    apiRole,
    ticketServiceRole,
    selectorServiceRole,
    schedulerRole,
    finalizerRole,
    workerPlaneRole,
    configurationImporterRole,
  ])
    for (const column of [
      "landing_kind",
      "landing_mode",
      "landing_policy",
      "retired_at",
      "bound_at",
    ])
      assert.equal(await granted(role, column), false, `${role}: ${column}`);
  for (const column of [
    "landing_kind",
    "landing_mode",
    "landing_policy",
    "retired_at",
  ])
    assert.equal(await granted(boundaryOwnerRole, column), true, column);
  assert.equal(await granted(boundaryOwnerRole, "bound_at"), false);
});
