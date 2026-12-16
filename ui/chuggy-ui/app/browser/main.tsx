import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/utilities.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { copyWordingsOf } from "../copy/copyWordings.ts";
import { copyVernaculars } from "../copy/generated/vernaculars.ts";
import { apiPortsOver } from "../core/apiPorts.ts";
import { createInviteHolder } from "../core/inviteHolder.ts";
import { themeCacheRead } from "../core/themeTokens.ts";
import { consoleQueryClient } from "../core/consoleWrite.ts";
import { App } from "./App.tsx";
import { InviteProvider } from "./InvitePage.tsx";
import {
  anchorHeard,
  apiFetch,
  cookiesRead,
  cookieWritten,
  currentAnchor,
  currentLocation,
  persistentStore,
  reloadLocation,
  replaceLocation,
  replacePath,
  sleepMs,
} from "./ports.ts";
import {
  SessionProvider,
  sessionBegin,
  sessionHolderOpened,
} from "./session.tsx";
import {
  ConsoleStoreJoinedProvider,
  consoleStoreJoined,
} from "./storeJoined.tsx";
import { consoleRouter } from "./routes.tsx";
import { schemeChoiceApply, schemeChoiceRead } from "./scheme.ts";
import { themeColorFollow } from "./themeColor.ts";
import { themeAssignmentsPut, themeScopeAt } from "./themeWorn.ts";
import { WordingProvider, wordingApply, wordingRead } from "./wording.tsx";

const queryClient = consoleQueryClient();

const holder = sessionHolderOpened();

const joined = consoleStoreJoined({
  ports: apiPortsOver(holder, apiFetch, sleepMs),
  client: queryClient,
});

const invite = createInviteHolder({
  location: currentLocation,
  anchor: currentAnchor,
  anchorHeard,
  replacePath,
  replaceLocation,
  cookies: cookiesRead,
  cookieWrite: cookieWritten,
  reload: reloadLocation,
});

schemeChoiceApply(document.documentElement, schemeChoiceRead(persistentStore));

themeAssignmentsPut(
  document.documentElement,
  themeCacheRead(
    persistentStore,
    themeScopeAt(consoleRouter.matchRoutes(currentLocation().pathname)),
  ),
);

themeColorFollow(document, window.matchMedia("(prefers-color-scheme: dark)"));

wordingApply(
  document.documentElement,
  wordingRead(persistentStore, copyWordingsOf(copyVernaculars)),
);

const container = document.getElementById("root");
if (container === null)
  throw new Error(
    "the document carries no element for the console to mount in",
  );

createRoot(container).render(
  <StrictMode>
    <WordingProvider store={persistentStore} root={document.documentElement}>
      <SessionProvider holder={holder}>
        <InviteProvider holder={invite}>
          <ConsoleStoreJoinedProvider joined={joined}>
            <App queryClient={queryClient} />
          </ConsoleStoreJoinedProvider>
        </InviteProvider>
      </SessionProvider>
    </WordingProvider>
  </StrictMode>,
);

void sessionBegin(holder);
