import type { AgreementsCopy } from "./generated/agreementsCopy.ts";
import type { ApiCopy } from "./generated/apiCopy.ts";
import type { ChatCopy } from "./generated/chatCopy.ts";
import type { CodesCopy } from "./generated/codesCopy.ts";
import type { ConfigurationCatalogCopy } from "./generated/configurationCatalogCopy.ts";
import type { ConfigurationStepsCopy } from "./generated/configurationStepsCopy.ts";
import type { ConnectorsCopy } from "./generated/connectorsCopy.ts";
import type { ContextCopy } from "./generated/contextCopy.ts";
import type { ConversationCopy } from "./generated/conversationCopy.ts";
import type { DraftsCopy } from "./generated/draftsCopy.ts";
import type { EpicsCopy } from "./generated/epicsCopy.ts";
import type { FailureCopy } from "./generated/failureCopy.ts";
import type { FiguresCopy } from "./generated/figuresCopy.ts";
import type { InboxCopy } from "./generated/inboxCopy.ts";
import type { OperationCopy } from "./generated/operationCopy.ts";
import type { PagesCopy } from "./generated/pagesCopy.ts";
import type { PanelCopy } from "./generated/panelCopy.ts";
import type { PermissionsCopy } from "./generated/permissionsCopy.ts";
import type { ProjectCopy } from "./generated/projectCopy.ts";
import type { RepositoriesCopy } from "./generated/repositoriesCopy.ts";
import type { RepositoryFinalizationCopy } from "./generated/repositoryFinalizationCopy.ts";
import type { RunnersCopy } from "./generated/runnersCopy.ts";
import type { SentencesCopy } from "./generated/sentencesCopy.ts";
import type { SessionCopy } from "./generated/sessionCopy.ts";
import type { SettingsCopy } from "./generated/settingsCopy.ts";
import type { SetupCopy } from "./generated/setupCopy.ts";
import type { SetupRunnerCopy } from "./generated/setupRunnerCopy.ts";
import type { ShellCopy } from "./generated/shellCopy.ts";
import type { StandingCopy } from "./generated/standingCopy.ts";
import type { StreamCopy } from "./generated/streamCopy.ts";
import type { TicketCopy } from "./generated/ticketCopy.ts";
import type { TicketAuthoringCopy } from "./generated/ticketAuthoringCopy.ts";
import type { TonesCopy } from "./generated/tonesCopy.ts";
import type { UiCopy } from "./generated/uiCopy.ts";
import type { UsageCopy } from "./generated/usageCopy.ts";

type CopyVariables = AgreementsCopy &
  ApiCopy &
  ChatCopy &
  CodesCopy &
  ConfigurationCatalogCopy &
  ConfigurationStepsCopy &
  ConnectorsCopy &
  ContextCopy &
  ConversationCopy &
  DraftsCopy &
  EpicsCopy &
  FailureCopy &
  FiguresCopy &
  InboxCopy &
  OperationCopy &
  PagesCopy &
  PanelCopy &
  PermissionsCopy &
  ProjectCopy &
  RepositoriesCopy &
  RepositoryFinalizationCopy &
  RunnersCopy &
  SentencesCopy &
  SessionCopy &
  SettingsCopy &
  SetupCopy &
  SetupRunnerCopy &
  ShellCopy &
  StandingCopy &
  StreamCopy &
  TicketCopy &
  TicketAuthoringCopy &
  TonesCopy &
  UiCopy &
  UsageCopy;

type CopyCatalog = {
  readonly [Id in keyof CopyVariables]: {
    readonly [Name in keyof CopyVariables[Id]]: CopyArgument;
  };
};

export type CopyId = keyof CopyCatalog;

type CopyIdBare = {
  readonly [Id in CopyId]: keyof CopyCatalog[Id] extends never ? Id : never;
}[CopyId];

export type Copy =
  | { readonly id: CopyIdBare }
  | {
      readonly [Id in Exclude<CopyId, CopyIdBare>]: {
        readonly id: Id;
        readonly args: CopyCatalog[Id];
      };
    }[Exclude<CopyId, CopyIdBare>];

export type CopyArgument = string | number | CopyHanded;

export interface CopyHanded {
  readonly id: CopyId;
  readonly args?: object;
}

export type CopyText = (copy: Copy) => string;

export type CopyOrData = Copy | string;

export function copyOrDataText(text: CopyText, line: CopyOrData): string {
  return typeof line === "string" ? line : text(line);
}
