// The application's request handler, bundled into api/_server.js by scripts/build-function.mjs.
//
// Vercel does not run a server: it hands a Node process one request at a time and expects an
// answer. So this imports the Fastify app rather than starting it, waits for it to be ready --
// which is also when the schema has been applied and the taxonomy seeded -- and then hands the
// request to the HTTP server Fastify built but never told to listen.
//
// Only /api/* reaches here. The built pages are static files, served by Vercel's CDN, which is why
// nothing in this file knows about `dist`.
import "./timezone.ts";
import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * Anything that looks like a credential, removed.
 *
 * A failure to reach the database can quote the thing it tried to reach, and this reply is public.
 */
function redact(text: string): string {
  return text
    // Greedy to the last @ before a space: a password may itself hold "/" or "@", which the
    // narrower pattern stopped at, leaving the rest of the password in the text.
    .replace(/\/\/[^\s/:@]*:\S*@/g, "//***:***@")
    .replace(/\b(password|sslmode|pgpassword)=[^\s&;'"]*/gi, "$1=***");
}

// The import is inside the boot, not at the top, so that a module that throws while loading is
// reported rather than taking the whole invocation down with no explanation. It runs once: the
// promise is kept, so later requests reuse the same app.
let booting: Promise<typeof import("./index.ts")> | undefined;
const boot = () => (booting ??= import("./index.ts"));

export default async function handler(request: IncomingMessage, response: ServerResponse) {
  let app;
  try {
    const module = await boot();
    // Awaited on every invocation, not just the first. It resolves once and is then free, and a
    // cold start that began handling a request before the schema existed is exactly the failure
    // this avoids.
    await module.ready;
    // Its own retry: a failed start leaves the module loaded and the database promise cleared,
    // so this request runs start-up again instead of repeating the last one's error.
    await module.databaseReady();
    app = module.app;
  } catch (error) {
    // The reason goes to the runtime log, not the reply: this answer reaches anyone who asks,
    // signed in or not, and an error from a failed connection names the database's host. The
    // reply says only that it is an outage; the log, which only the owner can read, says why.
    booting = undefined; // so the next request retries rather than caching the failure
    const cause = error instanceof Error ? error : new Error(String(error));
    console.error(
      "The application could not start.",
      redact(`${cause.name}: ${cause.message} [${String((cause as NodeJS.ErrnoException).code ?? "")}]`),
      redact(String(cause.stack ?? "")).split("\n").slice(1, 6).join("\n"),
    );
    const body = { error: "The application could not start. Try again in a minute." };
    response.statusCode = 503;
    response.setHeader("content-type", "application/json; charset=utf-8");
    response.setHeader("cache-control", "no-store");
    response.end(JSON.stringify(body, null, 2));
    return;
  }
  app.server.emit("request", request, response);
}
