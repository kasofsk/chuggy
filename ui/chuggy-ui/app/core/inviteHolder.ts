import type { AccessInviteLinkRedeemed } from "../../../../src/contract/accessPlane.ts";

import type { ApiResult } from "./apiRequest.ts";
import { inviteRoutePath } from "./inviteLinks.ts";
import {
  inviteCookieCleared,
  inviteCookieWritten,
  inviteElsewherePath,
  inviteFlowCarried,
  invitePageDecided,
  inviteRedemption,
  inviteTokenRead,
} from "./invitePage.ts";
import type { InvitePage, InviteRedemption } from "./invitePage.ts";
import type { SessionLocation } from "./sessionHolder.ts";

export interface InvitePorts {
  readonly location: () => SessionLocation;
  readonly anchor: () => string;
  readonly anchorHeard: (heard: () => void) => void;
  readonly replacePath: (path: string) => void;
  readonly replaceLocation: (path: string) => void;
  readonly cookies: () => string;
  readonly cookieWrite: (line: string) => void;
  readonly reload: () => void;
}

type InviteAnswer = Promise<ApiResult<AccessInviteLinkRedeemed>>;

export interface InviteHolder {
  readonly opened: (signedIn: boolean) => InvitePage;
  readonly cookieClear: (domain: string | undefined) => void;
  readonly leave: (token: string, domain: string | undefined) => void;
  readonly elsewhere: () => void;
  readonly redeem: (
    token: string,
    domain: string | undefined,
    send: (token: string) => InviteAnswer,
  ) => Promise<InviteRedemption>;
  readonly retry: () => void;
}

interface InviteRedemptionHeld {
  readonly token: string;
  readonly answered: Promise<InviteRedemption>;
}

function inviteArrived(ports: InvitePorts): string | undefined {
  const { pathname, search } = ports.location();
  if (pathname !== inviteRoutePath) return undefined;
  const fragment = ports.anchor();
  if (fragment === "") return undefined;
  ports.replacePath(`${pathname}${search}`);
  return inviteTokenRead(fragment);
}

function inviteRearrived(ports: InvitePorts): void {
  if (ports.location().pathname !== inviteRoutePath) return;
  if (ports.anchor() !== "") ports.reload();
}

export function createInviteHolder(ports: InvitePorts): InviteHolder {
  let tokenKept = inviteArrived(ports);
  let redemption: InviteRedemptionHeld | undefined;
  ports.anchorHeard(() => {
    inviteRearrived(ports);
  });
  const cookieClear = (domain: string | undefined): void => {
    ports.cookieWrite(inviteCookieCleared(domain));
  };
  const performed = (
    came: InviteRedemption,
    domain: string | undefined,
  ): InviteRedemption => {
    if (came.cookieCleared) cookieClear(domain);
    if (came.outcome === "Redeemed") ports.replaceLocation(came.path);
    return came;
  };
  return {
    opened: (signedIn) => {
      const page = invitePageDecided({
        flow: inviteFlowCarried(ports.location().search),
        signedIn,
        tokenKept,
        cookies: ports.cookies(),
      });
      if (page.page === "Invited" || page.page === "Redeeming")
        tokenKept = page.token;
      return page;
    },
    cookieClear,
    leave: (token, domain) => {
      ports.cookieWrite(inviteCookieWritten(token, domain));
    },
    elsewhere: () => {
      ports.replaceLocation(inviteElsewherePath);
    },
    redeem: (token, domain, send) => {
      if (redemption?.token !== token)
        redemption = {
          token,
          answered: send(token).then((result) =>
            performed(inviteRedemption(result), domain),
          ),
        };
      return redemption.answered;
    },
    retry: () => {
      redemption = undefined;
    },
  };
}
