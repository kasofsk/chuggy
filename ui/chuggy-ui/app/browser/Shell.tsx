import { Outlet, useParams, useRouterState } from "@tanstack/react-router";
import { Separator } from "radix-ui";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { AnimationEvent, ReactNode, RefObject } from "react";
import {
  Group,
  Panel,
  Separator as PanelSeparator,
  useDefaultLayout,
  useGroupRef,
  usePanelRef,
} from "react-resizable-panels";
import type {
  GroupImperativeHandle,
  Layout,
  LayoutChangedMeta,
  PanelImperativeHandle,
} from "react-resizable-panels";

import type { ConsolePage } from "../../../../src/contract/consolePage.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";

import { useCopyText } from "../copy/CopyProvider.tsx";
import {
  chatPaneBarCovered,
  chatPaneDragged,
  chatPaneKept,
  chatPaneLayoutId,
  chatPaneLayoutKept,
  chatPaneLayoutPanels,
  chatPaneLayoutShare,
  chatPaneLayoutStore,
  chatPaneNarrowed,
  chatPaneOnPage,
  chatPaneOrientation,
  chatPanePageBeside,
  chatPanePanels,
  chatPaneRestOf,
  chatPaneShareText,
  chatPaneSizes,
  chatPaneSizeStrip,
  chatPaneSlid,
  chatPaneSlideDrawn,
  chatPaneSlideLaid,
  chatPaneStripped,
} from "../core/chatPane.ts";
import type {
  ChatPaneLayout,
  ChatPaneRest,
  ChatPaneSizes,
  ChatPaneSlide,
  ChatPaneState,
} from "../core/chatPane.ts";
import { shellPageFocused, shellPageTitle } from "../core/shellPage.ts";
import {
  projectStreamCarrying,
  projectStreamNotice,
} from "../core/projectStream.ts";
import {
  clipboardWritten,
  elapsedMs,
  persistentStore,
  reloadLocation,
  syntaxWorkerOpened,
} from "./ports.ts";
import { consoleOutdatedOf } from "./consoleOutdated.ts";
import { useConsolePageNow } from "./consolePageNow.ts";
import { ConsoleWriteToasts } from "./consoleWrite.tsx";
import { DraftSaveHeld } from "./editor/draftSaveBeforeSend.tsx";
import { useProjectNamed } from "./projectNamed.ts";
import { ChatPane } from "./shell/ChatPane.tsx";
import { useChatPane } from "./shell/chatPaneHeld.ts";
import { DetailsPane, detailsPaneMainId } from "./shell/DetailsPane.tsx";
import { ProjectFavicon } from "./shell/ProjectFavicon.tsx";
import { TicketReferenceWiring } from "./ticket/TicketReferenceWiring.tsx";
import { ShellSlots } from "./shell/slots.tsx";
import { TopBar, TopBarPhone, TopBarRows } from "./shell/TopBar.tsx";
import {
  useElementAtLeastEm,
  useViewportAtLeastEm,
  useViewportMotion,
  viewportColumnAsideEm,
  ViewportColumnAsideProvider,
  viewportTwoColumnEm,
} from "./shell/viewport.ts";
import {
  useProjectFallbackExhausted,
  useProjectStreamLapsed,
  useProjectStreamStatus,
} from "./stream.tsx";
import { useConsoleSelector } from "./store.ts";
import { useWorkspaceNames } from "./workspaceNames.ts";
import { Button } from "./ui/Button.tsx";
import { CopyProvider } from "./ui/copyHeld.tsx";
import { MarkdownProvider } from "./ui/markdownHeld.ts";
import { Notice } from "./ui/Notice.tsx";
import "./shell/shell.css";

export function StreamBanner(): ReactNode {
  const text = useCopyText();
  const notice = projectStreamNotice(
    useProjectStreamStatus(),
    useProjectStreamLapsed(),
    useProjectFallbackExhausted(),
  );
  if (notice.notice === "Quiet") return null;
  return (
    <Notice
      tone="parked"
      role="status"
      heading={text(
        notice.notice === "Reconnecting"
          ? { id: "shell-stream-reconnecting" }
          : { id: "shell-stream-not-live" },
      )}
      {...(notice.notice === "NotLive" && notice.detail !== undefined
        ? { detail: text(notice.detail) }
        : {})}
    />
  );
}

export function VersionBanner(): ReactNode {
  const text = useCopyText();
  if (!useConsoleSelector(consoleOutdatedOf)) return null;
  return (
    <Notice
      tone="info"
      role="status"
      heading={text({ id: "shell-version" })}
      detail={text({ id: "shell-version-detail" })}
    >
      <div className="flex">
        <Button size="sm" onClick={reloadLocation}>
          {text({ id: "shell-reload" })}
        </Button>
      </div>
    </Notice>
  );
}

export function ShellFrame(props: { readonly children: ReactNode }): ReactNode {
  const carrying = projectStreamCarrying(useProjectStreamStatus());
  return (
    <div
      data-stream={carrying ? "live" : "not-live"}
      className="bg-surface-0 relative grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden"
    >
      {props.children}
    </div>
  );
}

function shellMainFocused(): void {
  document.getElementById(detailsPaneMainId)?.focus({ preventScroll: true });
}

function ShellSkip(): ReactNode {
  const text = useCopyText();
  return (
    <a
      href={`#${detailsPaneMainId}`}
      className="shell-skip"
      onClick={(event) => {
        event.preventDefault();
        shellMainFocused();
      }}
    >
      {text({ id: "shell-skip" })}
    </a>
  );
}

function ShellPageFollowed(props: {
  readonly pathname: string;
  readonly title: string;
}): null {
  const { pathname, title } = props;
  const before = useRef<string>(undefined);
  useEffect(() => {
    const was = document.title;
    document.title = title;
    return () => {
      document.title = was;
    };
  }, [title]);
  useEffect(() => {
    const chatFocused =
      (document.activeElement?.closest("[data-chat-pane]") ?? null) !== null;
    const moved = shellPageFocused(before.current, pathname, chatFocused);
    before.current = pathname;
    if (moved) shellMainFocused();
  }, [pathname]);
  return null;
}

function ShellHeader(props: {
  readonly partition: PartitionIdentity;
}): ReactNode {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)]">
      <div className="shell-banner">
        <StreamBanner />
        <VersionBanner />
      </div>
      <TopBar partition={props.partition} />
    </div>
  );
}

function ShellBarRows(props: {
  readonly partition: PartitionIdentity;
  readonly covered: boolean;
}): ReactNode {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)]">
      {props.covered ? null : (
        <>
          <TopBarRows partition={props.partition} />
          <Separator.Root decorative className="h-px bg-edge" />
        </>
      )}
    </div>
  );
}

const ShellBodyPages = memo(function ShellBodyPages(props: {
  readonly sizes: ChatPaneSizes;
  readonly title: string;
}): ReactNode {
  const [columnHeld, columnAside] = useElementAtLeastEm(viewportColumnAsideEm);
  return (
    <Panel
      id={chatPanePanels.pages}
      minSize={props.sizes.pagesMin}
      elementRef={columnHeld}
      className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)]"
    >
      <ViewportColumnAsideProvider value={columnAside}>
        <DetailsPane label={props.title}>
          <Outlet />
        </DetailsPane>
      </ViewportColumnAsideProvider>
    </Panel>
  );
});

function shellBodyFollowed(
  group: GroupImperativeHandle | null,
  panel: PanelImperativeHandle | null,
  along: {
    readonly stripped: boolean;
    readonly opened: ChatPaneLayout | undefined;
    readonly stored: ChatPaneLayout | undefined;
    readonly sizes: ChatPaneSizes;
  },
): void {
  if (group === null || panel === null) return;
  if (along.stripped === panel.isCollapsed()) return;
  if (along.stripped) {
    panel.collapse();
    return;
  }
  const open = along.opened ?? along.stored;
  if (open === undefined) panel.resize(along.sizes.chatDefault);
  else group.setLayout(open);
  if (panel.isCollapsed()) panel.resize(along.sizes.chatMin);
}

const ShellBodyChat = memo(function ShellBodyChat(props: {
  readonly id: string;
  readonly partition: PartitionIdentity;
  readonly chat: ChatPaneState;
  readonly stripped: boolean;
  readonly page: ConsolePage | undefined;
  readonly sizes: ChatPaneSizes;
  readonly panelRef: RefObject<PanelImperativeHandle | null>;
}): ReactNode {
  return (
    <Panel
      id={props.id}
      panelRef={props.panelRef}
      collapsible
      collapsedSize={chatPaneSizeStrip}
      defaultSize={props.sizes.chatDefault}
      minSize={props.sizes.chatMin}
      groupResizeBehavior={chatPaneKept(props.sizes, props.stripped)}
      data-chat-pane
      className="chat-panel @container grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)]"
    >
      <ChatPane
        partition={props.partition}
        chat={props.chat}
        page={props.page}
      />
    </Panel>
  );
});

function shellBodyDrawn(props: {
  readonly partition: PartitionIdentity;
  readonly chat: ChatPaneState | undefined;
  readonly pane: ChatPaneState | undefined;
  readonly page: ConsolePage | undefined;
  readonly title: string;
  readonly sizes: ChatPaneSizes;
  readonly panelIds: readonly string[];
  readonly chatPanel: RefObject<PanelImperativeHandle | null>;
  readonly shareText: string | undefined;
  readonly chatSizeLabel: string;
}): readonly ReactNode[] {
  return props.panelIds.flatMap((id, index) => [
    ...(index === 0
      ? []
      : [
          <PanelSeparator
            key="separator"
            aria-label={props.chatSizeLabel}
            aria-valuetext={props.shareText}
            disableDoubleClick
            className="chat-separator"
          />,
        ]),
    id === chatPanePanels.pages ||
    props.chat === undefined ||
    props.pane === undefined ? (
      <ShellBodyPages key="pages" sizes={props.sizes} title={props.title} />
    ) : (
      <ShellBodyChat
        key="chat"
        id={id}
        partition={props.partition}
        chat={props.pane}
        stripped={chatPaneStripped(props.chat)}
        page={props.page}
        sizes={props.sizes}
        panelRef={props.chatPanel}
      />
    ),
  ]);
}

function useShellBodyFollowed(along: {
  readonly group: RefObject<GroupImperativeHandle | null>;
  readonly chatPanel: RefObject<PanelImperativeHandle | null>;
  readonly panelIds: readonly string[];
  readonly stripped: boolean;
  readonly stored: ChatPaneLayout | undefined;
  readonly sizes: ChatPaneSizes;
}): {
  readonly laid: (next: Layout) => void;
  readonly finished: (next: Layout, collapsed: boolean) => void;
} {
  const { group, chatPanel, panelIds, stripped, stored, sizes } = along;
  const [laid, laidAs] = useState<string>();
  const [laidStripped, laidStrippedAs] = useState<boolean>();
  const [opened] = useState(() => new Map<string, Layout>());
  useLayoutEffect(() => {
    const drawn = panelIds.join();
    if (laid !== drawn) return;
    if (stripped) opened.delete(drawn);
    shellBodyFollowed(group.current, chatPanel.current, {
      stripped,
      opened: opened.get(drawn),
      stored,
      sizes,
    });
  }, [
    group,
    chatPanel,
    laid,
    laidStripped,
    opened,
    panelIds,
    stripped,
    stored,
    sizes,
  ]);
  return {
    laid: (next) => {
      laidAs(Object.keys(next).join());
    },
    finished: (next, collapsed) => {
      laidStrippedAs(collapsed);
      if (!collapsed) opened.set(Object.keys(next).join(), next);
    },
  };
}

function ShellBody(props: {
  readonly partition: PartitionIdentity;
  readonly chat: ChatPaneState | undefined;
  readonly pane: ChatPaneState | undefined;
  readonly page: ConsolePage | undefined;
  readonly title: string;
}): ReactNode {
  const text = useCopyText();
  const held = useChatPane();
  const group = useGroupRef();
  const chatPanel = usePanelRef();
  const orientation = chatPaneOrientation(props.chat);
  const sizes = chatPaneSizes[orientation];
  const panelIds = chatPaneLayoutPanels(props.chat);
  const [storage] = useState(() => chatPaneLayoutStore(persistentStore));
  const layout = useDefaultLayout({
    id: chatPaneLayoutId,
    panelIds: useMemo(() => [...panelIds], [panelIds]),
    storage,
  });
  const stored = chatPaneLayoutKept(layout.defaultLayout, panelIds);
  const followed = useShellBodyFollowed({
    group,
    chatPanel,
    panelIds,
    stripped: props.chat !== undefined && chatPaneStripped(props.chat),
    stored,
    sizes,
  });
  const [shareText, sharedAs] = useState<string>();
  const change = (next: Layout): void => {
    followed.laid(next);
    sharedAs(chatPaneShareText(chatPaneLayoutShare(next)));
  };
  const changed = (next: Layout, meta: LayoutChangedMeta): void => {
    const panel = chatPanel.current;
    if (panel === null) return;
    const collapsed = panel.isCollapsed();
    followed.finished(next, collapsed);
    if (!meta.isUserInteraction) return;
    if (!collapsed) layout.onLayoutChanged(next, meta);
    const moved = chatPaneDragged(held.state, collapsed);
    if (moved !== held.state) held.moveTo(moved);
  };
  return (
    <Group
      id={chatPaneLayoutId}
      groupRef={group}
      orientation={orientation}
      defaultLayout={stored}
      onLayoutChange={change}
      onLayoutChanged={changed}
      data-chat={props.chat?.presentation.toLowerCase() ?? "none"}
      className="min-h-0 min-w-0"
    >
      {shellBodyDrawn({
        partition: props.partition,
        chat: props.chat,
        pane: props.pane,
        page: props.page,
        title: props.title,
        sizes,
        panelIds,
        chatPanel,
        shareText,
        chatSizeLabel: text({ id: "shell-chat-size" }),
      })}
    </Group>
  );
}

const shellSlideAnimations: ReadonlySet<string> = new Set([
  "chat-slide-up",
  "chat-slide-down",
]);

function useShellSlide(
  chat: ChatPaneState | undefined,
  twoColumn: boolean,
): {
  readonly slide: ChatPaneSlide | undefined;
  readonly ended: (event: AnimationEvent) => void;
} {
  const moving = useViewportMotion();
  const held = chatPaneRestOf(chat, twoColumn);
  const [rest, restAt] = useState<ChatPaneRest>(held);
  const slide = moving ? chatPaneSlid(rest, held) : undefined;
  const resting =
    rest.presentation === held.presentation &&
    rest.twoColumn === held.twoColumn;
  if (slide === undefined && !resting) restAt(held);
  return {
    slide,
    ended: (event) => {
      if (shellSlideAnimations.has(event.animationName)) restAt(held);
    },
  };
}

function ShellDrawn(props: {
  readonly partition: PartitionIdentity;
  readonly twoColumn: boolean;
}): ReactNode {
  const chat = chatPaneOnPage(
    chatPaneNarrowed(useChatPane().state, props.twoColumn),
    useParams({ strict: false }),
  );
  const { slide, ended } = useShellSlide(chat, props.twoColumn);
  const laid = chat === undefined ? undefined : chatPaneSlideLaid(chat, slide);
  const page = useConsolePageNow();
  const pathname = useRouterState({ select: (r) => r.location.pathname });
  const title = shellPageTitle(props.partition, pathname, {
    workspace: useWorkspaceNames(),
    project: useProjectNamed(),
  });
  return (
    <ShellFrame>
      <ShellSkip />
      <ShellPageFollowed pathname={pathname} title={title} />
      <ProjectFavicon partition={props.partition} />
      <ShellHeader partition={props.partition} />
      <div
        data-chat-slide={slide?.toLowerCase()}
        onAnimationEnd={ended}
        className="shell-under relative grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]"
      >
        <ShellBarRows
          partition={props.partition}
          covered={chatPaneBarCovered(laid, props.twoColumn)}
        />
        <ShellBody
          partition={props.partition}
          chat={laid}
          pane={
            chat === undefined ? undefined : chatPaneSlideDrawn(chat, slide)
          }
          page={
            chat === undefined
              ? undefined
              : chatPanePageBeside(chat, props.twoColumn, page)
          }
          title={title}
        />
      </div>
      <TopBarPhone partition={props.partition} />
    </ShellFrame>
  );
}

export function Shell(props: {
  readonly partition: PartitionIdentity;
}): ReactNode {
  const twoColumn = useViewportAtLeastEm(viewportTwoColumnEm);
  return (
    <ShellSlots>
      <CopyProvider write={clipboardWritten}>
        <MarkdownProvider clock={elapsedMs} syntax={syntaxWorkerOpened}>
          <TicketReferenceWiring partition={props.partition}>
            <DraftSaveHeld>
              <ShellDrawn partition={props.partition} twoColumn={twoColumn} />
            </DraftSaveHeld>
            <ConsoleWriteToasts />
          </TicketReferenceWiring>
        </MarkdownProvider>
      </CopyProvider>
    </ShellSlots>
  );
}
