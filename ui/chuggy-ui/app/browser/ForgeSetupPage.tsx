import { useNavigate, useSearch } from "@tanstack/react-router";
import type { UseNavigateResult } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../copy/CopyProvider.tsx";
import type { ApiPorts } from "../core/apiRequest.ts";
import { apiForgeApps } from "../core/apiRoutes.ts";
import type { Copy } from "../core/copy.ts";
import { forgeInstallTake } from "../core/forgeInstallation.ts";
import type { ForgePress } from "../core/forgePress.ts";
import {
  forgeSetupDecision,
  forgeSetupRequested,
  forgeSetupRoutePath,
  forgeSetupUnexpected,
  forgeSetupUpdated,
} from "../core/forgeSetup.ts";
import type { ForgeSetupDecision } from "../core/forgeSetup.ts";
import { useApiPorts } from "./api.ts";
import { forgeAuthorizeRedirect } from "./forgeAuthorizeRedirect.ts";
import { forgeReturnNavigate } from "./forgeReturnNavigate.ts";
import { replaceLocation, transientStore } from "./ports.ts";
import { Button, ButtonLink } from "./ui/Button.tsx";
import { CenteredPage } from "./ui/CenteredPage.tsx";

const forgeLandingConnectingTitle: Copy = {
  id: "repositories-connecting-title",
};

export const forgeSetupConnecting: Copy = { id: "repositories-connecting" };

export const forgeSetupNotConfigured: Copy = {
  id: "repositories-not-configured",
};

async function forgeSetupAnswer(
  ports: ApiPorts,
  navigate: UseNavigateResult<string>,
  decision: ForgeSetupDecision,
): Promise<void> {
  if (decision.decision === "Unexpected" || decision.decision === "Updated")
    return;
  const transaction = decision.transaction;
  if (decision.decision === "Requested") {
    await forgeReturnNavigate(navigate, transaction, forgeSetupRequested);
    return;
  }
  const apps = await apiForgeApps(ports);
  const client = apps.outcome === "Ok" ? apps.value.authorization : undefined;
  if (client === undefined) {
    await forgeReturnNavigate(navigate, transaction, {
      standing: "Failed",
      status: apps.outcome === "Ok" ? "NotConfigured" : "Unavailable",
    });
    return;
  }
  await forgeAuthorizeRedirect(
    client,
    {
      tenant: transaction.tenant,
      returnPath: transaction.returnPath,
      installs: transaction.installs,
    },
    replaceLocation,
  );
}

export function ForgeLandingConnecting(): ReactNode {
  const text = useCopyText();
  return (
    <CenteredPage landmark title={text(forgeLandingConnectingTitle)}>
      <p role="status">{text(forgeSetupConnecting)}</p>
    </CenteredPage>
  );
}

export function ForgeLandingUnexpected(): ReactNode {
  const text = useCopyText();
  return (
    <CenteredPage
      landmark
      title={text({ id: "repositories-setup-unexpected-title" })}
      primary={
        <ButtonLink to="/" variant="primary">
          {text({ id: "repositories-home" })}
        </ButtonLink>
      }
    >
      <p>{text(forgeSetupUnexpected)}</p>
      <p>{text({ id: "repositories-setup-unexpected-next" })}</p>
    </CenteredPage>
  );
}

export function ForgeLandingBack(): ReactNode {
  const text = useCopyText();
  return <CenteredPage landmark title={text(forgeSetupUpdated)} />;
}

function ForgeSetupUpdatedPage(props: {
  readonly press: ForgePress | undefined;
  readonly navigate: UseNavigateResult<string>;
}): ReactNode {
  const text = useCopyText();
  const press = props.press;
  return (
    <CenteredPage
      landmark
      title={text(forgeSetupUpdated)}
      primary={
        press === undefined ? (
          <ButtonLink to="/" variant="primary">
            {text({ id: "repositories-home" })}
          </ButtonLink>
        ) : (
          <Button
            variant="primary"
            onClick={() => {
              void forgeReturnNavigate(props.navigate, press, undefined);
            }}
          >
            {text({ id: "repositories-continue" })}
          </Button>
        )
      }
    >
      <p>
        {text(
          press === undefined
            ? { id: "repositories-setup-updated-home" }
            : { id: "repositories-setup-updated-continue" },
        )}
      </p>
    </CenteredPage>
  );
}

function ForgeSetupDrawn(props: {
  readonly decision: ForgeSetupDecision;
  readonly navigate: UseNavigateResult<string>;
}): ReactNode {
  const decision = props.decision;
  switch (decision.decision) {
    case "Authorize":
      return <ForgeLandingConnecting />;
    case "Requested":
      return <ForgeLandingBack />;
    case "Updated":
      return (
        <ForgeSetupUpdatedPage
          press={decision.press}
          navigate={props.navigate}
        />
      );
    case "Unexpected":
      return <ForgeLandingUnexpected />;
  }
}

export function ForgeSetupPage(): ReactNode {
  const query = useSearch({ from: forgeSetupRoutePath });
  const navigate = useNavigate();
  const ports = useApiPorts();
  const [decision] = useState<ForgeSetupDecision>(() =>
    forgeSetupDecision(query, forgeInstallTake(transientStore)),
  );
  const answered = useRef(false);
  useEffect(() => {
    if (answered.current) return;
    answered.current = true;
    void forgeSetupAnswer(ports, navigate, decision);
  }, [ports, navigate, decision]);
  return <ForgeSetupDrawn decision={decision} navigate={navigate} />;
}
