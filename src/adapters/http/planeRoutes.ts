import fastify, {
  errorCodes,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";

import { nativeHttpBodyBytesMax } from "../../contract/http.ts";

export const planeBodyBytesDefault = nativeHttpBodyBytesMax;

export function planeApp(
  options: { readonly pathSegmentCharsMax?: number } = {},
): FastifyInstance {
  const app = fastify({
    logger: false,
    bodyLimit: planeBodyBytesDefault,
    ...(options.pathSegmentCharsMax === undefined
      ? {}
      : { routerOptions: { maxParamLength: options.pathSegmentCharsMax } }),
  });
  app.addContentTypeParser(
    "*",
    { parseAs: "buffer" },
    (request, body, done) => {
      if (request.headers["content-type"] === undefined && body.length === 0)
        done(null, undefined);
      else done(new errorCodes.FST_ERR_CTP_INVALID_MEDIA_TYPE());
    },
  );
  return app;
}

export function planeHealthRoutes(
  app: FastifyInstance,
  ready: () => Promise<boolean>,
): void {
  app.get("/health/live", () => ({ status: "live" }));
  app.get("/health/ready", async (_request, reply) =>
    (await ready())
      ? { status: "ready" }
      : reply.code(503).send({ status: "unready" }),
  );
}

const jsonEscapedCharBytesMax = 12;

const jsonObjectFixedBytesMax = 1_024;

export function planeJsonTextBytesMax(chars: number): number {
  return chars * jsonEscapedCharBytesMax + 3;
}

export function planeJsonObjectBytesMax(...texts: readonly number[]): number {
  return texts.reduce(
    (bytes, chars) => bytes + planeJsonTextBytesMax(chars),
    jsonObjectFixedBytesMax,
  );
}

export interface PlaneRoute {
  readonly method: "GET" | "POST" | "PUT" | "DELETE";
  readonly url: string;
  readonly bodyBytesMax: number;
  readonly released?: (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => Promise<FastifyReply | undefined>;
  readonly oversized?: (reply: FastifyReply) => FastifyReply;
}

export function planeRouteServed<Caller extends object>(
  app: FastifyInstance,
  route: PlaneRoute,
  admitted: (
    request: FastifyRequest,
    reply: FastifyReply,
  ) => Promise<Caller | undefined>,
  handler: (
    request: FastifyRequest,
    reply: FastifyReply,
    caller: Caller,
  ) => Promise<unknown>,
): void {
  const callers = new WeakMap<FastifyRequest, Caller>();
  const oversized = route.oversized;
  app.route({
    method: route.method,
    url: route.url,
    bodyLimit: route.bodyBytesMax,
    onRequest: [
      ...(route.released === undefined ? [] : [route.released]),
      async (request: FastifyRequest, reply: FastifyReply) => {
        const caller = await admitted(request, reply);
        if (caller === undefined) return reply;
        callers.set(request, caller);
        return undefined;
      },
    ],
    ...(oversized === undefined
      ? {}
      : {
          errorHandler: (error, _request, reply) => {
            if (!(error instanceof errorCodes.FST_ERR_CTP_BODY_TOO_LARGE))
              throw error;
            void oversized(reply);
          },
        }),
    handler: async (request, reply) => {
      const caller = callers.get(request);
      if (caller === undefined)
        throw new Error("plane: a route was reached by no admitted caller");
      return handler(request, reply, caller);
    },
  });
}
