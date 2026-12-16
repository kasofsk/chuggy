import { useNavigate, useSearch } from "@tanstack/react-router";
import type { UseNavigateResult } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import type {
  ForgeAuthorizationResponse,
  ForgeRepositoriesResponse,
} from "../../../../src/contract/responses.ts";
import type { ForgeAppName } from "../../../../src/contract/rosters.ts";
import type { ApiPorts } from "../core/apiRequest.ts";
import {
  apiForgeApps,
  apiForgeAuthorization,
  apiForgeInstallationRepositories,
  apiForgeInstallations,
} from "../core/apiRoutes.ts";
import { consoleWriteKey } from "../core/consoleWrite.ts";
import type { ConsoleWrite } from "../core/consoleWrite.ts";
import {
  forgeAuthorizationDeclined,
  forgeAuthorizationInstall,
  forgeAuthorizationRefusal,
  forgeAuthorizationWord,
  forgeAuthorizationWorkerless,
  forgeAuthorizeTake,
  forgeCallbackDecision,
  forgeCallbackQueryOf,
  forgeCallbackRedirectUri,
  forgeCallbackRoutePath,
} from "../core/forgeAuthorization.ts";
import type { ForgeCallbackDecision } from "../core/forgeAuthorization.ts";
import {
  forgeAccountInstallationId,
  forgeInstallBegin,
  forgeInstallOffered,
  forgeInstallState,
  forgeInstallSuggestedUrl,
  forgeInstallUrl,
} from "../core/forgeInstallation.ts";
import { forgePressSentOn } from "../core/forgePress.ts";
import { forgeReturnStatusLabel } from "../core/forgeReturn.ts";
import type { ForgePress } from "../core/forgePress.ts";
import { useApiPorts } from "./api.ts";
import { useConsoleWrite } from "./consoleWrite.tsx";
import { forgeReturnNavigate } from "./forgeReturnNavigate.ts";
import {
  ForgeLandingBack,
  ForgeLandingConnecting,
  ForgeLandingUnexpected,
} from "./ForgeSetupPage.tsx";
import {
  currentOrigin,
  drawBytes,
  replaceLocation,
  transientStore,
} from "./ports.ts";

async function forgeCallbackPortalGranted(
  ports: ApiPorts,
  tenant: string,
  account: string | undefined,
): Promise<ForgeRepositoriesResponse | undefined> {
  if (account === undefined) return undefined;
  const claims = await apiForgeInstallations(ports, tenant);
  if (claims.outcome !== "Ok") return undefined;
  const installationId = forgeAccountInstallationId(
    claims.value.installations,
    account,
    "portal",
  );
  if (installationId === undefined) return undefined;
  const granted = await apiForgeInstallationRepositories(
    ports,
    tenant,
    installationId,
  );
  return granted.outcome === "Ok" ? granted.value : undefined;
}

async function forgeCallbackInstallUrl(
  ports: ApiPorts,
  press: ForgePress,
  app: ForgeAppName,
  answered: ForgeAuthorizationResponse,
  sent: { readonly installUrl: string; readonly state: string },
): Promise<string> {
  if (app !== "worker") return forgeInstallUrl(sent.installUrl, sent.state);
  const granted = await forgeCallbackPortalGranted(
    ports,
    press.tenant,
    forgeAuthorizationWorkerless(answered),
  );
  return granted === undefined
    ? forgeInstallUrl(sent.installUrl, sent.state)
    : forgeInstallSuggestedUrl(sent.installUrl, sent.state, granted);
}

async function forgeCallbackSentOn(
  ports: ApiPorts,
  press: ForgePress,
  app: ForgeAppName,
  answered: ForgeAuthorizationResponse,
): Promise<boolean> {
  const apps = await apiForgeApps(ports);
  const held =
    apps.outcome === "Ok" ? forgeInstallOffered(apps.value, app) : undefined;
  if (held === undefined) return false;
  const state = forgeInstallState(drawBytes);
  const url = await forgeCallbackInstallUrl(ports, press, app, answered, {
    installUrl: held.installUrl,
    state,
  });
  forgeInstallBegin(transientStore, {
    ...forgePressSentOn(press, app),
    state,
  });
  replaceLocation(url);
  return true;
}

type ForgeCallbackRedeem = Extract<
  ForgeCallbackDecision,
  { readonly decision: "Redeem" }
>;

async function forgeCallbackRedeemed(
  ports: ApiPorts,
  navigate: UseNavigateResult<string>,
  transaction: ForgePress,
  answered: ForgeAuthorizationResponse,
): Promise<void> {
  const redeemed = { outcome: "Ok", value: answered } as const;
  const app = forgeAuthorizationInstall(redeemed, transaction.installs);
  if (
    app !== undefined &&
    (await forgeCallbackSentOn(ports, transaction, app, answered))
  )
    return;
  await forgeReturnNavigate(
    navigate,
    transaction,
    forgeAuthorizationWord(redeemed),
  );
}

function forgeCallbackRedeemWrite(
  ports: ApiPorts,
  navigate: UseNavigateResult<string>,
): ConsoleWrite<ForgeCallbackRedeem, ForgeAuthorizationResponse> {
  return {
    mutationKey: consoleWriteKey("forge-authorization"),
    write: (_ports, { code, transaction }) =>
      apiForgeAuthorization(ports, transaction.tenant, {
        forge: "github",
        code,
        redirectUri: forgeCallbackRedirectUri(currentOrigin()),
        codeVerifier: transaction.verifier,
      }),
    refusal: (failure) =>
      forgeReturnStatusLabel(forgeAuthorizationRefusal(failure).status),
    landed: (_client, redeemed, redeem) =>
      forgeCallbackRedeemed(ports, navigate, redeem.transaction, redeemed),
    refused: (refused, redeem) => {
      void forgeReturnNavigate(
        navigate,
        redeem.transaction,
        refused.failure === undefined
          ? undefined
          : forgeAuthorizationRefusal(refused.failure),
      );
    },
  };
}

function forgeCallbackAnswer(
  navigate: UseNavigateResult<string>,
  decision: ForgeCallbackDecision,
  redeem: (decision: ForgeCallbackRedeem) => void,
): void {
  if (decision.decision === "Declined") {
    void forgeReturnNavigate(
      navigate,
      decision.transaction,
      forgeAuthorizationDeclined,
    );
    return;
  }
  void navigate({
    to: forgeCallbackRoutePath,
    search: forgeCallbackQueryOf({}),
    replace: true,
  });
  if (decision.decision === "Unexpected") return;
  redeem(decision);
}

function ForgeCallbackDrawn(props: {
  readonly decision: ForgeCallbackDecision;
}): ReactNode {
  switch (props.decision.decision) {
    case "Redeem":
      return <ForgeLandingConnecting />;
    case "Declined":
      return <ForgeLandingBack />;
    case "Unexpected":
      return <ForgeLandingUnexpected />;
  }
}

export function ForgeCallbackPage(): ReactNode {
  const query = useSearch({ from: forgeCallbackRoutePath });
  const navigate = useNavigate();
  const ports = useApiPorts();
  const [decision] = useState<ForgeCallbackDecision>(() =>
    forgeCallbackDecision(query, forgeAuthorizeTake(transientStore)),
  );
  const redeeming = useConsoleWrite(forgeCallbackRedeemWrite(ports, navigate), {
    drawn: (refused) => refused.failure !== undefined,
  });
  const redeemingMutate = redeeming.mutate;
  const answered = useRef(false);
  useEffect(() => {
    if (answered.current) return;
    answered.current = true;
    forgeCallbackAnswer(navigate, decision, (redeem) => {
      redeemingMutate(redeem);
    });
  }, [ports, navigate, decision, redeemingMutate]);
  return <ForgeCallbackDrawn decision={decision} />;
}
