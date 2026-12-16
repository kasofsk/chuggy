import { isIP } from "node:net";

import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import {
  agreementDigestChars,
  agreementPlaneRoutes,
  agreementPoliciesChangedCode,
  agreementPoliciesMax,
  agreementPolicyCharsMax,
  agreementPrincipalSchema,
  agreementPrincipalSegmentCharsMax,
  agreementRequestSchema,
  agreementUserAgentCharsMax,
  agreementVersionCharsMax,
} from "../../contract/agreementPlane.ts";
import {
  nativeHttpError,
  nativeHttpMediaType,
  nativeHttpPathSegmentCharsMax,
} from "../../contract/http.ts";
import type {
  AgreementEvidence,
  AgreementPlane,
} from "../../interpreter/agreementPlane.ts";
import type { Principal } from "../../interpreter/principal.ts";
import { failureResponse, notFound } from "./outcomes.ts";
import {
  planeApp,
  planeHealthRoutes,
  planeJsonObjectBytesMax,
  planeRouteServed,
} from "./planeRoutes.ts";
import {
  nativeHttpBearerAuthenticated,
  nativeHttpMediaTypeServed,
  nativeHttpSend,
  type PrincipalAuthentication,
} from "./server.ts";

export interface AgreementPlaneService {
  readonly authentication: PrincipalAuthentication;
  readonly plane: AgreementPlane;
  readonly clientAddressHeader: string | undefined;
  readonly ready: () => Promise<boolean>;
}

const agreementPlaneBodyBytesMax = planeJsonObjectBytesMax();

export const agreementPlaneAgreementsBodyBytesMax =
  planeJsonObjectBytesMax() +
  agreementPoliciesMax *
    planeJsonObjectBytesMax(
      agreementPolicyCharsMax,
      agreementVersionCharsMax,
      agreementDigestChars,
    );

function agreementPlaneClientAddress(
  request: FastifyRequest,
  header: string | undefined,
): string | undefined {
  const value =
    header === undefined
      ? request.socket.remoteAddress
      : request.headers[header];
  if (typeof value !== "string") return undefined;
  const address = value.trim();
  return isIP(address) === 0 || address.includes("%") ? undefined : address;
}

function agreementPlaneUserAgent(request: FastifyRequest): string | undefined {
  const value = request.headers["user-agent"];
  if (value === undefined || value.length === 0) return undefined;
  return Array.from(value).slice(0, agreementUserAgentCharsMax).join("");
}

function agreementPlaneEvidence(
  request: FastifyRequest,
  service: AgreementPlaneService,
): AgreementEvidence {
  return {
    clientAddress: agreementPlaneClientAddress(
      request,
      service.clientAddressHeader,
    ),
    userAgent: agreementPlaneUserAgent(request),
  };
}

function agreementPlaneAnswered(
  reply: FastifyReply,
  answer: unknown,
): FastifyReply {
  if (answer === undefined) {
    nativeHttpSend(reply, notFound());
    return reply;
  }
  return reply.code(200).type(nativeHttpMediaType).send(answer);
}

function agreementPlaneSignedIn(
  app: FastifyInstance,
  service: AgreementPlaneService,
  route: { readonly method: "GET" | "POST"; readonly path: string },
  bodyBytesMax: number,
  handler: (
    request: FastifyRequest,
    reply: FastifyReply,
    caller: Principal,
  ) => Promise<unknown>,
): void {
  planeRouteServed(
    app,
    { method: route.method, url: route.path, bodyBytesMax },
    async (request, reply) => {
      const bearer = await nativeHttpBearerAuthenticated(
        service.authentication,
        request,
        reply,
      );
      return bearer === undefined ? undefined : { principal: bearer.principal };
    },
    (request, reply, caller) => handler(request, reply, caller.principal),
  );
}

function agreementPlaneCallerRoutes(
  app: FastifyInstance,
  service: AgreementPlaneService,
): void {
  const policies = agreementPlaneRoutes.policies;
  planeRouteServed(
    app,
    {
      method: policies.method,
      url: policies.path,
      bodyBytesMax: agreementPlaneBodyBytesMax,
    },
    () => Promise.resolve({}),
    (_request, reply) =>
      Promise.resolve(agreementPlaneAnswered(reply, service.plane.policies())),
  );
  agreementPlaneSignedIn(
    app,
    service,
    agreementPlaneRoutes.standing,
    agreementPlaneBodyBytesMax,
    async (_request, reply, caller) =>
      agreementPlaneAnswered(reply, await service.plane.standing(caller)),
  );
  agreementPlaneSignedIn(
    app,
    service,
    agreementPlaneRoutes.agreements,
    agreementPlaneAgreementsBodyBytesMax,
    async (request, reply, caller) => {
      const agreed = await service.plane.agreed(
        caller,
        agreementRequestSchema.parse(request.body),
        agreementPlaneEvidence(request, service),
      );
      switch (agreed.outcome) {
        case "Absent":
          return agreementPlaneAnswered(reply, undefined);
        case "PoliciesChanged":
          return reply
            .code(409)
            .type(nativeHttpMediaType)
            .send({
              ...nativeHttpError(
                agreementPoliciesChangedCode,
                "The policies have changed since they were shown.",
              ),
              policies: agreed.current.policies,
            });
        case "Agreed":
          return agreementPlaneAnswered(reply, agreed.standing);
      }
    },
  );
}

function agreementPlaneRefusals(app: FastifyInstance): void {
  app.setErrorHandler((failure, _request, reply) => {
    nativeHttpSend(reply, failureResponse(failure));
  });
  app.setNotFoundHandler((_request, reply) => {
    nativeHttpSend(reply, notFound());
  });
}

export function createAgreementPlaneApp(
  service: AgreementPlaneService,
): FastifyInstance {
  const app = planeApp({ pathSegmentCharsMax: nativeHttpPathSegmentCharsMax });
  nativeHttpMediaTypeServed(app);
  agreementPlaneRefusals(app);
  planeHealthRoutes(app, service.ready);
  agreementPlaneCallerRoutes(app, service);
  return app;
}

export function createAgreementPlaneServiceApp(
  plane: AgreementPlane,
): FastifyInstance {
  const app = planeApp({
    pathSegmentCharsMax: agreementPrincipalSegmentCharsMax,
  });
  nativeHttpMediaTypeServed(app);
  agreementPlaneRefusals(app);
  const route = agreementPlaneRoutes.personStanding;
  planeRouteServed(
    app,
    {
      method: route.method,
      url: route.path,
      bodyBytesMax: agreementPlaneBodyBytesMax,
    },
    () => Promise.resolve({}),
    async (request, reply) => {
      const principal = agreementPrincipalSchema.parse(
        (request.params as Record<string, unknown>)["principal"],
      );
      return agreementPlaneAnswered(
        reply,
        await plane.personStanding(principal),
      );
    },
  );
  return app;
}
