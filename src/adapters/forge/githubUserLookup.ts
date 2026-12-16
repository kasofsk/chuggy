import { z } from "zod";

import { accessGithubLoginSchema } from "../../contract/accessPlane.ts";
import type {
  AccessGithubAccounts,
  AccessGithubLookup,
} from "../../interpreter/accessInvitation.ts";
import {
  githubAppRead,
  githubPublicSend,
  githubRequestBounds,
  type GithubRequestOptions,
} from "./githubAppRequest.ts";

const githubUserFoundStatus = 200;
const githubUserUnknownStatus = 404;

const githubUserKindCharsMax = 64;

const githubUserSchema = z.object({
  id: z.number().int().positive(),
  login: accessGithubLoginSchema,
  type: z.string().min(1).max(githubUserKindCharsMax),
});

export function githubUserLookup(
  options: GithubRequestOptions,
): AccessGithubAccounts {
  const bounds = githubRequestBounds(options);
  return {
    lookup: async (login): Promise<AccessGithubLookup> => {
      const answered = await githubPublicSend(bounds, {
        url: new URL(`/users/${encodeURIComponent(login)}`, bounds.apiUrl),
        method: "GET",
        okStatus: githubUserFoundStatus,
      });
      if (answered.answered === "Denied")
        return answered.evidence?.status === githubUserUnknownStatus
          ? { looked: "Unknown" }
          : { looked: "Unavailable" };
      if (answered.answered === "Unavailable") return { looked: "Unavailable" };
      const user = await githubAppRead(
        bounds,
        answered.response,
        githubUserSchema,
      );
      return user === undefined
        ? { looked: "Unavailable" }
        : {
            looked: "Found",
            account: { id: String(user.id), login: user.login },
            kind: user.type,
          };
    },
  };
}
