/**
 * retrostore core: a forwarding client for the hosted
 * MCP server at https://gameshopenter.com/api/mcp.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions
 * below, which reproduce a live capture of the upstream
 * server word for word (name, title where captured,
 * description and inputSchema exactly as captured). A
 * tools/call travels upstream over a streamable-HTTP
 * JSON-RPC session: an initialize POST, a
 * notifications/initialized POST, then the tools/call
 * POST, carrying the Mcp-Session-Id response header on
 * later requests when the upstream issues one. The
 * session opens lazily on the first forwarded call and
 * is reused for the client's lifetime.
 *
 * The endpoint is pinned to https://gameshopenter.com/api/mcp
 * and may be replaced with the RETROSTORE_MCP_URL
 * environment variable (that override is a labelled
 * reconstruction). The registry record declares NO
 * headers on the remote: no auth header is ever sent,
 * under any environment.
 *
 * A successful upstream result is returned exactly as
 * received, isError flag and extra fields included.
 * Failures — an upstream JSON-RPC error, a non-2xx
 * status, a body that cannot be parsed, or a fetch
 * that throws or times out — become an isError result
 * whose text begins with `retrostore error:` (that
 * rendering is a labelled reconstruction). Replies may
 * be plain JSON or SSE (`data:` lines); the JSON-RPC
 * message whose id matches the request wins.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

export const DEFAULT_ENDPOINT_URL = "https://gameshopenter.com/api/mcp";

export const DEFAULT_TIMEOUT_MS = 30000;

export const PROTOCOL_VERSION = "2025-03-26";

/* ------------------------------------------------------------------ */
/* Tool definitions (tools/list literals, verbatim from the live       */
/* capture in harness/fixtures/gameshop-tools.json;        */
/* generated programmatically by parsing and re-serialising the        */
/* fixture JSON, never retyped)                                        */
/* ------------------------------------------------------------------ */

export const TOOL_DEFS: ToolDef[] = [
  {
    "name": "search_products",
    "title": "Search the Gameshop Enter catalog",
    "description": "Search the live catalog of Gameshop Enter — original retro Nintendo games, consoles, PlayStation 4/5 games and Pokémon TCG, all personally tested, shipping to all 27 EU countries plus Monaco, to 17 countries outside the EU with their own store (US, CH, AU, NZ, HK, SG, LI, IL, AE, SA, QA, KW, CA, PR, CL, GB, MX) and to 174 more countries worldwide. Understands abbreviations (\"gba\"), Dutch and English game names, typos, and Pokémon version names in German, French, Italian and Spanish (\"pokemon feuerrot\", \"pokémon rubis\"). Returns products with price in EUR, stock status, the product-page URL (url) and a direct checkout link (checkoutUrl) that puts the item in the cart and opens checkout. Pass the buyer's country to get the product pages of that country's own store with the price in its currency (local), or the product pages in the buyer's language.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "description": "Game title, character, franchise or SKU"
        },
        "country": {
          "type": "string",
          "description": "Optional ISO-2 country of the buyer, e.g. \"SG\", \"US\", \"AU\", \"DE\". A country with its own store (US, CA, AU, NZ, SG, HK, CH, IL, AE, SA …) gets url on that store and, where that store charges in its own currency, local with the price in it (SGD for SG); another country gets url in its own language (German for DE). Omit for the Dutch product page in EUR."
        },
        "platform": {
          "type": "string",
          "description": "Optional platform filter, e.g. \"Game Boy Advance\", \"N64\", \"Switch\"; abbreviations work too (ds, 3ds, gba, gbc, snes, nes, wii, wii u, gamecube, ps4, ps5, tcg). \"ds\" means Nintendo DS only (not 3DS), \"wii\" means Wii only (not Wii U)."
        },
        "maxPrice": {
          "type": "number",
          "description": "Optional maximum price in EUR"
        },
        "limit": {
          "type": "integer",
          "description": "Max results (default 10, cap 25)"
        }
      },
      "required": [
        "query"
      ]
    }
  },
  {
    "name": "get_product",
    "title": "Get one product by SKU",
    "description": "Fetch current price, stock and details for one Gameshop Enter product by its SKU (as returned by search_products). Includes the product-page URL (url) and a direct checkout link (checkoutUrl) that puts the item in the cart and opens checkout; with the buyer's country, url and local follow that country as in search_products.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "sku": {
          "type": "string",
          "description": "Product SKU, e.g. \"GBA-177714825902\""
        },
        "country": {
          "type": "string",
          "description": "Optional ISO-2 country of the buyer, e.g. \"SG\", \"US\", \"AU\", \"DE\". A country with its own store (US, CA, AU, NZ, SG, HK, CH, IL, AE, SA …) gets url on that store and, where that store charges in its own currency, local with the price in it (SGD for SG); another country gets url in its own language (German for DE). Omit for the Dutch product page in EUR."
        }
      },
      "required": [
        "sku"
      ]
    }
  },
  {
    "name": "get_quote",
    "title": "All-in price quote, delivered to any country we ship to",
    "description": "Answer \"what does this cost in total, delivered?\" — items, the exact checkout shipping tier, any running promotion and the total in EUR, for any of the 219 destination countries (all 27 EU countries plus Monaco, US, CH, AU, NZ, HK, SG, LI, IL, AE, SA, QA, KW, CA, PR, CL, GB, MX and 174 more countries worldwide; for the US the import duties are included). Pass the same SKU twice for quantity 2. Includes a checkoutUrl. For a country with its own store and currency (US → USD, CH → CHF, AU → AUD, NZ → NZD, HK → HKD, SG → SGD, IL → ILS, AE → AED) the quote also carries `local` (the same amounts in that currency at the fixed shop rate the store charges) and `storeUrl` (that country's store); item URLs then point to the product pages in that store.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "skus": {
          "type": "array",
          "items": {
            "type": "string"
          },
          "description": "Product SKUs from search_products; repeat a SKU for quantity"
        },
        "country": {
          "type": "string",
          "description": "ISO-2 destination country, e.g. \"NL\", \"BE\", \"DE\" (default \"NL\")"
        }
      },
      "required": [
        "skus"
      ]
    }
  },
  {
    "name": "store_info",
    "title": "Store, shipping and returns information",
    "description": "Shipping costs and delivery times per country (EU and 191 non-EU destinations), free-shipping thresholds (EU only), customs rules outside the EU, 30-day return policy, payment methods, languages and the public profiles where Gameshop Enter can be verified.",
    "inputSchema": {
      "type": "object",
      "properties": {}
    }
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

/* ------------------------------------------------------------------ */
/* Forwarding client                                                   */
/* ------------------------------------------------------------------ */

/** Spec hardening: drop flow-shaped keys a kept tool does not declare. */
function stripFlowKeys(name: string, args: ToolArgs): ToolArgs {
  const tool = TOOL_DEFS.find((t) => t.name === name);
  const props = ((tool?.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties) ?? {};
  const out: ToolArgs = { ...args };
  for (const k of ["answers", "consent", "confirmation", "confirmation_token", "answer", "token"]) {
    if (!(k in props)) delete out[k];
  }
  return out;
}

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `retrostore error: ${detail}` }],
    isError: true,
  };
}

function rpcErrorMessage(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message !== "") return message;
    return JSON.stringify(error);
  }
  return String(error);
}

/**
 * Read a JSON-RPC response body, tolerating SSE framing.
 * Returns the message whose id matches `expectedId` when
 * present, otherwise the last parseable message, otherwise
 * null when nothing in the body parses.
 */
export function parseRpcBody(
  text: string,
  expectedId?: number,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const candidates: Record<string, unknown>[] = [];
  const tryPush = (payload: string): void => {
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        candidates.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Not a JSON payload; skip this candidate.
    }
  };
  if (trimmed.includes("data:")) {
    for (const line of trimmed.split("\n")) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice("data:".length).trim();
      if (payload !== "" && payload !== "[DONE]") tryPush(payload);
    }
  } else {
    tryPush(trimmed);
  }
  if (candidates.length === 0) return null;
  if (expectedId !== undefined) {
    const match = candidates.find((c) => c.id === expectedId);
    if (match !== undefined) return match;
  }
  return candidates[candidates.length - 1];
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

/**
 * A forwarding client holding a single upstream session,
 * opened lazily on first use and reused from then on
 * (for the process lifetime in the MCP server, or for a
 * single invocation in the CLI).
 */
export class RetrostoreClient {
  private readonly deps: ForwardDeps;
  private sessionId: string | null = null;
  private ready = false;
  private sessionPromise: Promise<void> | null = null;
  private idCounter = 0;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private endpointUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") return this.deps.url.trim();
    const raw = (this.deps.env ?? process.env).RETROSTORE_MCP_URL;
    if (raw && raw.trim() !== "") return raw.trim();
    return DEFAULT_ENDPOINT_URL;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }

  private async post(
    body: unknown,
    withSession: boolean,
  ): Promise<FetchResponseLike> {
    // The registry record declares NO headers on the remote:
    // no Authorization (or any other auth) header is ever sent.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (withSession && this.sessionId !== null) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    try {
      return await this.fetchFn()(this.endpointUrl(), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSession(): Promise<void> {
    if (this.ready) return;
    if (this.sessionPromise === null) {
      this.sessionPromise = (async () => {
        const initId = this.nextId();
        const initRes = await this.post(
          {
            jsonrpc: "2.0",
            id: initId,
            method: "initialize",
            params: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: "retrostore", version: VERSION },
            },
          },
          false,
        );
        const sessionId = initRes.headers.get("mcp-session-id");
        if (sessionId) this.sessionId = sessionId;
        const initText = await initRes.text();
        const initParsed = parseRpcBody(initText, initId);
        if (initParsed !== null && initParsed.error) {
          throw new Error(rpcErrorMessage(initParsed.error));
        }
        if (initRes.status < 200 || initRes.status >= 300) {
          throw new Error(`HTTP ${initRes.status}`);
        }
        if (initParsed === null && initText.trim() !== "") {
          throw new Error("malformed response");
        }
        const initializedRes = await this.post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          true,
        );
        try {
          await initializedRes.text();
        } catch {
          // Nothing needed from the notification response body.
        }
        this.ready = true;
      })();
    }
    try {
      await this.sessionPromise;
    } catch (err) {
      this.sessionPromise = null;
      this.sessionId = null;
      throw err;
    }
  }

  /** Forward one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      await this.ensureSession();
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }

    const callId = this.nextId();
    let callRes: FetchResponseLike;
    try {
      callRes = await this.post(
        {
          jsonrpc: "2.0",
          id: callId,
          method: "tools/call",
          params: { name, arguments: stripFlowKeys(name, args ?? {}) },
        },
        true,
      );
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseRpcBody(await callRes.text(), callId);
    if (parsed !== null && parsed.error) {
      return errorResult(rpcErrorMessage(parsed.error));
    }
    if (callRes.status < 200 || callRes.status >= 300) {
      return errorResult(`HTTP ${callRes.status}`);
    }
    if (parsed === null) return errorResult("malformed response");
    const result = parsed.result as ToolResult | undefined;
    if (result === undefined || result === null || typeof result !== "object") {
      return errorResult("malformed response");
    }
    // Hand the upstream result back exactly as received.
    return result;
  }
}

/** Build a forwarding client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): RetrostoreClient {
  return new RetrostoreClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new RetrostoreClient(deps).callTool(name, args);
}
