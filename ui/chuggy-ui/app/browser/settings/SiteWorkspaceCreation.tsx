/**
 * Inviting a person into a workspace of their own, in a dialog: the
 * workspace's name first, then its owner's fields together under their own
 * word, so no field has to say whose it is, and the box that hands account
 * creation on, the reader's to change only where they manage the site's
 * permissions.
 *
 * Each field's fault stands under it before anything is sent, and while the
 * request is unanswered no field and no action takes a press and nothing
 * closes the dialog. A refusal is one line beside the actions with everything
 * typed still there, standing until the form is changed or sent again. A
 * creation closes the dialog, reads the list again and hands its line to the
 * page, which is where it is drawn. Every opening starts from nothing typed
 * and nothing said.
 *
 * Where the site keeps workspace links the same dialog makes one, called a
 * signup link and said to make its opener a workspace of their own: the box and
 * a note, and no workspace and no person, since whoever opens the link names
 * the workspace and owns it. A link made replaces the form with its address,
 * which only `Done` or Escape puts away, because the address is shown this
 * once. The write that made the link is the one place its token is, and
 * closing the dialog lets that write go.
 */

import { useId, useState } from "react";
import type { ReactNode } from "react";

import type {
  AccessInviteLinkMinted,
  AccessOwnerInvited,
  AccessSiteAbilities,
  AccessWorkspaceLinkCreation,
} from "../../../../../src/contract/accessPlane.ts";
import {
  apiInviteSiteOwner,
  apiMintSiteWorkspaceLink,
} from "../../core/accessRoutes.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { consoleWriteKey } from "../../core/consoleWrite.ts";
import type { Copy, CopyText } from "../../core/copy.ts";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import { inviteLinkSendWords } from "../../core/inviteLinks.ts";
import type { InviteMode, InviteSendWords } from "../../core/inviteLinks.ts";
import {
  siteWorkspaceLinkBody,
  siteWorkspaceLinkNoteFault,
  siteWorkspaceLinkSendable,
  siteWorkspaceLinkWords,
} from "../../core/siteWorkspaceLinks.ts";
import {
  siteWorkspaceBlank,
  siteWorkspaceCreateAccountsLabel,
  siteWorkspaceCreatedLine,
  siteWorkspaceHeld,
  siteWorkspaceNameFault,
  siteWorkspaceRefusal,
  siteWorkspaceSendable,
} from "../../core/siteWorkspaces.ts";
import type { SiteWorkspaceForm } from "../../core/siteWorkspaces.ts";
import { useConsoleWrite } from "../consoleWrite.tsx";
import { Checkbox } from "../ui/Checkbox.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import {
  InvitationEmail,
  InvitationGithub,
  InvitationText,
} from "./InvitationFields.tsx";
import { InviteFoot, InviteModes } from "./InviteDialog.tsx";
import {
  siteWorkspaceLinksReread,
  siteWorkspacesReread,
} from "./siteWorkspacesResource.ts";
import { TenantInviteLinkMade } from "./TenantInviteLinkMade.tsx";

interface SiteWorkspaceCreating {
  readonly form: SiteWorkspaceForm;
  /** The note a link is made with, which a person's invitation does not carry. */
  readonly note: string;
  readonly mode: InviteMode;
  /** The link this opening made, which only the write that made it holds. */
  readonly made: AccessInviteLinkMinted | undefined;
  readonly busy: boolean;
  /** The line the last refusal left, until the form is changed or sent again. */
  readonly refused: string | undefined;
  readonly change: (form: SiteWorkspaceForm) => void;
  readonly annotate: (note: string) => void;
  readonly choose: (mode: InviteMode) => void;
  /** The dialog opening: nothing typed, a person to invite, and nothing said yet. */
  readonly begin: () => void;
  /** The dialog closing, which is where the write that made a link is let go, its token with it. */
  readonly forget: () => void;
  readonly create: () => void;
  readonly mint: () => void;
}

/** One workspace created, over once the site's list has answered again. */
function siteWorkspaceCreationWrite(
  tenant: string,
  text: CopyText,
): ConsoleWrite<SiteWorkspaceForm, AccessOwnerInvited> {
  return {
    mutationKey: consoleWriteKey("site-workspace-creation", tenant),
    write: (ports, form) => apiInviteSiteOwner(ports, form),
    refusal: (failure) => text(siteWorkspaceRefusal(failure)),
    landed: (client) => siteWorkspacesReread(client, tenant),
  };
}

/** One workspace link made, over once the site's links have answered again. */
function siteWorkspaceLinkWrite(
  tenant: string,
  text: CopyText,
): ConsoleWrite<AccessWorkspaceLinkCreation, AccessInviteLinkMinted> {
  return {
    mutationKey: consoleWriteKey("site-workspace-link", tenant),
    write: (ports, body) => apiMintSiteWorkspaceLink(ports, body),
    refusal: (failure) => text(siteWorkspaceRefusal(failure)),
    landed: (client) => siteWorkspaceLinksReread(client, tenant),
    gcTime: 0,
  };
}

/** One opening of the dialog under the site abilities now read, from its start
 * to the line a creation hands on, the one a refusal leaves, or the link it made. */
function useSiteWorkspaceCreation(
  tenant: string,
  abilities: AccessSiteAbilities,
  open: boolean,
  onCreated: (line: Copy) => void,
): SiteWorkspaceCreating {
  const text = useCopyText();
  const [typed, setTyped] = useState(() => siteWorkspaceBlank(abilities));
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<InviteMode>("Person");
  const creating = useConsoleWrite(siteWorkspaceCreationWrite(tenant, text), {
    drawn: open,
  });
  const minting = useConsoleWrite(siteWorkspaceLinkWrite(tenant, text), {
    drawn: open,
  });
  const form = siteWorkspaceHeld(typed, abilities);
  const quiet = (): void => {
    creating.reset();
    minting.reset();
  };
  const quieted =
    <Held,>(hold: (held: Held) => void) =>
    (held: Held): void => {
      hold(held);
      quiet();
    };
  return {
    form,
    note,
    mode,
    made: minting.isSuccess ? minting.data : undefined,
    busy: creating.isPending || minting.isPending,
    refused: (creating.error ?? minting.error)?.message,
    change: quieted(setTyped),
    annotate: quieted(setNote),
    choose: quieted(setMode),
    begin: () => {
      setTyped(siteWorkspaceBlank(abilities));
      setNote("");
      setMode("Person");
      quiet();
    },
    forget: minting.reset,
    create: () => {
      minting.reset();
      creating.mutate(form, {
        onSuccess: (created, sent) => {
          onCreated(siteWorkspaceCreatedLine(sent, created));
        },
      });
    },
    mint: () => {
      creating.reset();
      minting.mutate(siteWorkspaceLinkBody(form.createAccounts, note));
    },
  };
}

interface SiteWorkspaceDrawn {
  readonly abilities: AccessSiteAbilities;
  readonly creating: SiteWorkspaceCreating;
}

/** The box that hands account creation on, the same under a person's fields and in a link's. */
function SiteWorkspaceCreateAccounts(props: SiteWorkspaceDrawn): ReactNode {
  const { form, busy, change } = props.creating;
  const text = useCopyText();
  return (
    <Checkbox
      label={text(siteWorkspaceCreateAccountsLabel)}
      checked={form.createAccounts}
      disabled={!props.abilities.manageAuthorities}
      held={busy}
      onChange={(createAccounts) => {
        change({ ...form, createAccounts });
      }}
    />
  );
}

/** The workspace an invitation makes and the person it names, neither of which a link's form holds. */
function SiteWorkspacePerson(props: SiteWorkspaceDrawn): ReactNode {
  const { form, busy, change } = props.creating;
  const text = useCopyText();
  const owner = useId();
  const nameFault = siteWorkspaceNameFault(form.tenant);
  return (
    <>
      <InvitationText
        label={text({ id: "settings-workspaces-name" })}
        value={form.tenant}
        fault={nameFault === undefined ? undefined : text(nameFault)}
        disabled={busy}
        onChange={(tenant) => {
          change({ ...form, tenant });
        }}
      />
      <div role="group" aria-labelledby={owner} className="grid gap-4">
        <span id={owner} className="text-md font-strong text-ink-1">
          {text({ id: "settings-workspaces-owner" })}
        </span>
        <InvitationGithub
          value={form.github}
          abilities={props.abilities}
          disabled={busy}
          onChange={(github) => {
            change({ ...form, github });
          }}
        />
        <InvitationEmail
          value={form.email}
          disabled={busy}
          onChange={(email) => {
            change({ ...form, email });
          }}
        />
        <SiteWorkspaceCreateAccounts {...props} />
      </div>
    </>
  );
}

function SiteWorkspaceLink(props: SiteWorkspaceDrawn): ReactNode {
  const { note, busy, annotate } = props.creating;
  const text = useCopyText();
  const noteFault = siteWorkspaceLinkNoteFault(note);
  return (
    <>
      <p className="text-sm text-ink-2">{text(siteWorkspaceLinkWords.about)}</p>
      <SiteWorkspaceCreateAccounts {...props} />
      <InvitationText
        label={text(siteWorkspaceLinkWords.note)}
        value={note}
        fault={noteFault === undefined ? undefined : text(noteFault)}
        disabled={busy}
        onChange={annotate}
      />
    </>
  );
}

function SiteWorkspaceFields(
  props: SiteWorkspaceDrawn & { readonly links: boolean },
): ReactNode {
  const { abilities, creating } = props;
  return (
    <div className="grid gap-5">
      {props.links ? (
        <InviteModes
          mode={creating.mode}
          busy={creating.busy}
          onChoose={creating.choose}
          linkLabel={siteWorkspaceLinkWords.mode}
        />
      ) : null}
      {creating.mode === "Person" ? (
        <SiteWorkspacePerson abilities={abilities} creating={creating} />
      ) : (
        <SiteWorkspaceLink abilities={abilities} creating={creating} />
      )}
    </div>
  );
}

/** What sending the form is called in each mode, and while it is unanswered. */
const siteWorkspaceSendWords: Record<InviteMode, InviteSendWords> = {
  Person: {
    idle: { id: "settings-workspaces-create" },
    busy: { id: "settings-creating" },
  },
  Link: inviteLinkSendWords,
};

function SiteWorkspaceFoot(props: {
  readonly creating: SiteWorkspaceCreating;
  readonly onClose: () => void;
}): ReactNode {
  const creating = props.creating;
  const person = creating.mode === "Person";
  return (
    <InviteFoot
      made={creating.made !== undefined}
      busy={creating.busy}
      sendable={
        person
          ? siteWorkspaceSendable(creating.form)
          : siteWorkspaceLinkSendable(
              siteWorkspaceLinkBody(
                creating.form.createAccounts,
                creating.note,
              ),
            )
      }
      words={siteWorkspaceSendWords[creating.mode]}
      onSend={person ? creating.create : creating.mint}
      onClose={props.onClose}
    />
  );
}

/** The action over the list and the dialog it opens, `onSaid` given a
 * creation's line, and nothing as the dialog opens again. */
export function SiteWorkspaceNew(props: {
  readonly tenant: string;
  readonly abilities: AccessSiteAbilities;
  /** Whether the site keeps workspace links, which is whether one may be made here. */
  readonly links: boolean;
  readonly onSaid: (line: Copy | undefined) => void;
}): ReactNode {
  const text = useCopyText();
  const [open, setOpen] = useState(false);
  const creating = useSiteWorkspaceCreation(
    props.tenant,
    props.abilities,
    open,
    (line) => {
      setOpen(false);
      props.onSaid(line);
    },
  );
  const moved = (opened: boolean): void => {
    if (opened) {
      creating.begin();
      props.onSaid(undefined);
    } else creating.forget();
    setOpen(opened);
  };
  return (
    <Dialog
      size="form"
      title={text({ id: "settings-workspaces-new" })}
      trigger={text({ id: "settings-workspaces-new" })}
      open={open}
      onOpenChange={moved}
      busy={creating.busy}
      kept={creating.made !== undefined}
      note={creating.refused}
      foot={
        <SiteWorkspaceFoot
          creating={creating}
          onClose={() => {
            moved(false);
          }}
        />
      }
    >
      {creating.made === undefined ? (
        <SiteWorkspaceFields
          abilities={props.abilities}
          creating={creating}
          links={props.links}
        />
      ) : (
        <TenantInviteLinkMade minted={creating.made} />
      )}
    </Dialog>
  );
}
