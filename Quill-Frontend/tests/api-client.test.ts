import test from "node:test";
import assert from "node:assert/strict";

import {
  apiClient,
  ApiError,
  apiRequest,
  buildApiUrl,
  createApiClient,
  isApiError,
  serializeQueryParams,
} from "../src/lib/api/index.ts";

function jsonResponse(
  body: unknown,
  init: ResponseInit = {}
): Response {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return new Response(JSON.stringify(body), {
    ...init,
    headers,
  });
}

test("buildApiUrl constructs /api/v1 URLs without duplicating prefixes and supports /api/auth/*", () => {
  assert.equal(
    buildApiUrl("/articles", undefined, { baseUrl: "http://localhost:4000/" }),
    "http://localhost:4000/api/v1/articles"
  );
  assert.equal(
    buildApiUrl("homepage", undefined, { baseUrl: "https://api.quill.example.com///" }),
    "https://api.quill.example.com/api/v1/homepage"
  );
  assert.equal(
    buildApiUrl("/api/v1/opportunities", undefined, {
      baseUrl: "http://localhost:4000",
    }),
    "http://localhost:4000/api/v1/opportunities"
  );
  assert.equal(
    buildApiUrl("/api/auth/get-session", undefined, {
      baseUrl: "http://localhost:4000",
    }),
    "http://localhost:4000/api/auth/get-session"
  );

  // Combines existing query string on path with params cleanly
  assert.equal(
    buildApiUrl(
      "/search?q=climate",
      { availability: "open", page: 2, empty: undefined, nothing: null },
      { baseUrl: "http://localhost:4000" }
    ),
    "http://localhost:4000/api/v1/search?q=climate&availability=open&page=2"
  );

  // Rejects absolute external URLs
  assert.throws(
    () =>
      buildApiUrl("https://evil.example.com/steal", undefined, {
        baseUrl: "http://localhost:4000",
      }),
    (err: unknown) => isApiError(err) && err.code === "VALIDATION_ERROR"
  );
});

test("serializeQueryParams encodes strings, numbers, booleans, and arrays while ignoring null/undefined", () => {
  const encoded = serializeQueryParams({
    q: "climate policy & aid",
    page: 2,
    featured: true,
    ignoredNull: null,
    ignoredUndefined: undefined,
    topic: ["policy", "energy"],
  });

  assert.equal(
    encoded,
    "q=climate+policy+%26+aid&page=2&featured=true&topic=policy&topic=energy"
  );

  assert.throws(
    () => serializeQueryParams({ page: Number.NaN }),
    (err: unknown) => isApiError(err) && err.code === "VALIDATION_ERROR"
  );
});

test("missing or malformed NEXT_PUBLIC_QUILL_API_URL produces clear CONFIGURATION_ERROR", async () => {
  const previous = process.env.NEXT_PUBLIC_QUILL_API_URL;
  try {
    delete process.env.NEXT_PUBLIC_QUILL_API_URL;

    await assert.rejects(
      () => apiClient.get("/health"),
      (err: unknown) =>
        isApiError(err) &&
        err.code === "CONFIGURATION_ERROR" &&
        err.status === null &&
        err.message.includes("NEXT_PUBLIC_QUILL_API_URL")
    );

    process.env.NEXT_PUBLIC_QUILL_API_URL = "invalid-url";
    await assert.rejects(
      () => apiClient.get("/health"),
      (err: unknown) =>
        isApiError(err) &&
        err.code === "CONFIGURATION_ERROR" &&
        err.message.includes("Invalid NEXT_PUBLIC_QUILL_API_URL")
    );
  } finally {
    if (previous === undefined) {
      delete process.env.NEXT_PUBLIC_QUILL_API_URL;
    } else {
      process.env.NEXT_PUBLIC_QUILL_API_URL = previous;
    }
  }
});

test("apiClient extracts { ok: true, data } envelopes and handles non-envelope JSON, 204, and text responses", async () => {
  const client = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/health")) {
        return jsonResponse({ ok: true, data: { status: "healthy" } });
      }
      if (url.endsWith("/api/auth/get-session")) {
        return jsonResponse({ user: { id: "usr_1", role: "reader" } });
      }
      if (url.endsWith("/api/v1/no-content")) {
        return new Response(null, { status: 204 });
      }
      if (url.endsWith("/api/v1/csv")) {
        return new Response("id,email\n1,reader@example.com", {
          status: 200,
          headers: { "Content-Type": "text/csv" },
        });
      }
      return jsonResponse("bad json {", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  const health = await client.get<{ status: string }>("/health");
  assert.deepEqual(health, { status: "healthy" });

  const session = await client.get<{ user: { id: string } }>("/api/auth/get-session");
  assert.equal(session.user.id, "usr_1");

  const empty = await client.delete<void>("/no-content");
  assert.equal(empty, undefined);

  const csv = await client.get<string>("/csv");
  assert.equal(csv, "id,email\n1,reader@example.com");

  const brokenJsonClient = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response("{invalid-json", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  });
  await assert.rejects(
    () => brokenJsonClient.get("/broken"),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
});

test("HTTP error envelopes map 400, 401, 403, 404, 429, 500, and non-JSON 502 cleanly into ApiError", async () => {
  const scenarios: Array<{
    status: number;
    body: unknown;
    expectedCode: string;
    expectedRetryable: boolean;
    contentType?: string;
  }> = [
    {
      status: 400,
      body: {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid page parameter.",
          details: { fieldErrors: { page: ["Must be >= 1"] } },
        },
      },
      expectedCode: "VALIDATION_ERROR",
      expectedRetryable: false,
    },
    {
      status: 401,
      body: {
        ok: false,
        error: { code: "UNAUTHORIZED", message: "Sign in required." },
      },
      expectedCode: "UNAUTHORIZED",
      expectedRetryable: false,
    },
    {
      status: 403,
      body: {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient permissions." },
      },
      expectedCode: "FORBIDDEN",
      expectedRetryable: false,
    },
    {
      status: 404,
      body: {
        ok: false,
        error: { code: "NOT_FOUND", message: "Article not found." },
      },
      expectedCode: "NOT_FOUND",
      expectedRetryable: false,
    },
    {
      status: 429,
      body: {
        ok: false,
        error: { code: "RATE_LIMITED", message: "Rate limit exceeded." },
      },
      expectedCode: "RATE_LIMITED",
      expectedRetryable: true,
    },
    {
      status: 500,
      body: {
        ok: false,
        error: { code: "INTERNAL_ERROR", message: "Unexpected server error." },
      },
      expectedCode: "INTERNAL_ERROR",
      expectedRetryable: true,
    },
    {
      status: 502,
      body: "<html><body><h1>502 Bad Gateway</h1></body></html>",
      contentType: "text/html",
      expectedCode: "INTERNAL_ERROR",
      expectedRetryable: true,
    },
  ];

  for (const scenario of scenarios) {
    const client = createApiClient({
      baseUrl: "http://localhost:4000",
      fetchImpl: async () => {
        if (scenario.contentType === "text/html") {
          return new Response(String(scenario.body), {
            status: scenario.status,
            headers: { "Content-Type": "text/html" },
          });
        }
        return jsonResponse(scenario.body, { status: scenario.status });
      },
    });

    await assert.rejects(
      () => client.get("/test"),
      (err: unknown) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.status, scenario.status);
        assert.equal(err.code, scenario.expectedCode);
        assert.equal(err.isRetryable, scenario.expectedRetryable);
        assert.equal(err.url, "http://localhost:4000/api/v1/test");
        assert.equal(err.message.includes("<html>"), false);
        return true;
      }
    );
  }
});

test("supports all HTTP methods, safe headers, and request credentials", async () => {
  const captured: Array<{
    method: string;
    url: string;
    credentials: RequestCredentials | undefined;
    contentType: string | null;
    customHeader: string | null;
    body: unknown;
  }> = [];

  const client = createApiClient({
    baseUrl: "http://localhost:4000",
    headers: { "X-Quill-Client": "web" },
    fetchImpl: async (input, init) => {
      const headers = new Headers(init?.headers);
      captured.push({
        method: init?.method ?? "GET",
        url: String(input),
        credentials: init?.credentials,
        contentType: headers.get("Content-Type"),
        customHeader: headers.get("X-Quill-Client"),
        body: init?.body,
      });
      return jsonResponse({ ok: true, data: { received: true } });
    },
  });

  await client.get("/articles", {
    params: { page: 1 },
    headers: { "X-Request-Trace": "t1" },
  });
  await client.post("/contact", { name: "Ada" });
  await client.post("/ping"); // POST without body must not force Content-Type
  await client.put("/item/1", { title: "Updated" }, { credentials: "same-origin" });
  await client.patch("/item/1", { title: "Patched" });
  await client.delete("/item/1");

  assert.equal(captured.length, 6);
  assert.deepEqual(
    captured.map((entry) => entry.method),
    ["GET", "POST", "POST", "PUT", "PATCH", "DELETE"]
  );
  assert.equal(captured[0].contentType, null);
  assert.equal(captured[0].credentials, "include");
  assert.equal(captured[0].customHeader, "web");

  assert.equal(captured[1].contentType, "application/json");
  assert.equal(captured[1].body, JSON.stringify({ name: "Ada" }));

  assert.equal(captured[2].contentType, null);
  assert.equal(captured[2].body, undefined);

  assert.equal(captured[3].credentials, "same-origin");
  assert.equal(captured[4].contentType, "application/json");
  assert.equal(captured[5].contentType, null);
});

test("handles network failures, request timeouts, and external abort signals distinctly", async () => {
  // Network failure
  await assert.rejects(
    () =>
      apiRequest("/health", {
        baseUrl: "http://localhost:4000",
        fetchImpl: async () => {
          throw new TypeError("fetch failed");
        },
      }),
    (err: unknown) =>
      isApiError(err) &&
      err.code === "NETWORK_ERROR" &&
      err.isNetworkError === true &&
      err.isTimeout === false &&
      err.isRetryable === true
  );

  // Timeout failure
  await assert.rejects(
    () =>
      apiRequest("/slow", {
        baseUrl: "http://localhost:4000",
        timeoutMs: 25,
        fetchImpl: (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("The operation was aborted", "AbortError"));
            });
          }),
      }),
    (err: unknown) =>
      isApiError(err) &&
      err.code === "TIMEOUT_ERROR" &&
      err.isTimeout === true &&
      err.isNetworkError === false &&
      err.isRetryable === true
  );

  // Pre-aborted external signal
  const preAborted = new AbortController();
  preAborted.abort();
  await assert.rejects(
    () =>
      apiRequest("/articles", {
        baseUrl: "http://localhost:4000",
        signal: preAborted.signal,
        fetchImpl: async () => {
          throw new Error("Should not invoke fetch when already aborted");
        },
      }),
    (err: unknown) =>
      isApiError(err) && err.code === "ABORTED" && err.isTimeout === false
  );

  // Mid-flight external abort
  const midFlightController = new AbortController();
  setTimeout(() => midFlightController.abort(), 15);
  await assert.rejects(
    () =>
      apiRequest("/articles", {
        baseUrl: "http://localhost:4000",
        timeoutMs: 5_000,
        signal: midFlightController.signal,
        fetchImpl: (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
          }),
      }),
    (err: unknown) =>
      isApiError(err) && err.code === "ABORTED" && err.isTimeout === false
  );

  // Timeout firing during response.text() body streaming must classify as TIMEOUT_ERROR
  await assert.rejects(
    () =>
      apiRequest("/streaming-timeout", {
        baseUrl: "http://localhost:4000",
        timeoutMs: 25,
        fetchImpl: async (_url, init) =>
          ({
            ok: true,
            status: 200,
            headers: new Headers({ "Content-Type": "application/json" }),
            text: () =>
              new Promise<string>((_resolve, reject) => {
                init?.signal?.addEventListener("abort", () => {
                  reject(new DOMException("Aborted during body read", "AbortError"));
                });
              }),
          }) as unknown as Response,
      }),
    (err: unknown) =>
      isApiError(err) &&
      err.code === "TIMEOUT_ERROR" &&
      err.isTimeout === true
  );
});
