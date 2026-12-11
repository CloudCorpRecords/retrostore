# retrostore

Retro games storefront catalogue search, product details and all-in quotes, rebuilt. retrostore is a local forwarding client for the hosted MCP service at gameshopenter.com: it answers `tools/list` on your own machine from the captured tool definitions and forwards every call to the service, returning the answers exactly as they come back. Catalogue search, details and quotes only; the vendor's checkoutUrl data field is not checkout through the tool.

## The tools

- **`search_products`** — Search the live catalog of Gameshop Enter — original retro Nintendo games, consoles, PlayStation 4/5 games and Pokémon TCG, all personally tested, shipping to all 27 EU countries plus Monaco, to 17 countries outside the EU with their own store (US, CH, AU, NZ, HK, SG, LI, IL, AE, SA, QA, KW, CA, ... Required: `query`.
- **`get_product`** — Fetch current price, stock and details for one Gameshop Enter product by its SKU (as returned by search_products). Required: `sku`.
- **`get_quote`** — Answer "what does this cost in total, delivered?" — items, the exact checkout shipping tier, any running promotion and the total in EUR, for any of the 219 destination countries (all 27 EU countries plus Monaco, US, CH, AU, NZ, HK, SG, LI, IL, AE, SA, QA, KW, CA, PR, CL, GB, MX and 174 more count... Required: `skus`.
- **`store_info`** — Shipping costs and delivery times per country (EU and 191 non-EU destinations), free-shipping thresholds (EU only), customs rules outside the EU, 30-day return policy, payment methods, languages and the public profiles where Gameshop Enter can be verified.

## Install and run

As an MCP server via npm:

```bash
npx -y @reneturcios/retrostore mcp
```

MCP client configuration:

```json
{
  "mcpServers": {
    "retrostore": {
      "command": "npx",
      "args": ["-y", "@reneturcios/retrostore", "mcp"]
    }
  }
}
```

As a container:

```bash
docker run -i ghcr.io/cloudcorprecords/retrostore
docker run --rm ghcr.io/cloudcorprecords/retrostore search_products '<json-args>'
```

## CLI

One binary serves both the command line and the MCP server. Each tool is a subcommand taking a single JSON string with that tool's arguments:

```bash
retrostore search_products '{"query":"test query"}'
retrostore get_product '{"sku":"test sku"}'
retrostore --version
```

Exit codes: `0` when the forwarded call succeeds, `1` when the upstream result is an error, and `2` for usage problems such as an unknown subcommand or a malformed JSON argument.

## Configuration

- `RETROSTORE_MCP_URL` — Overrides the upstream endpoint. The default is the pinned hosted endpoint, `https://gameshopenter.com/api/mcp`. (The override variable is a reconstruction added by this rebuild.)

The upstream registry record declares no headers on its remote, so retrostore sends no authentication header of any kind — the calls are keyless.

Upstream failures — a JSON-RPC error from the service, a non-2xx response, an unreadable body, or a request that fails outright — are reported to the caller as an error result whose text starts with `retrostore error:`.

## How forwarding works

The first forwarded call opens a session: an `initialize` request (protocol version `2025-03-26`), followed by a `notifications/initialized` notification, then the `tools/call` itself. If the service answers the initialize request with an `Mcp-Session-Id` header, that value is carried on every later request, and the open session is reused for the rest of the process. Replies are accepted either as plain JSON or as server-sent events. Successful results pass through verbatim, including any `isError` flag and any extra fields the service includes. The kept captured surface is 4 tools.

## Development

```bash
npm install
npm run build   # tsc -> dist/ (dist/cli.js is the bin)
npm test        # tsx --test test/*.test.ts — stubbed upstream, no network
npm run dev     # run the CLI from source
```

The test suite checks the served tool list against the captured fixture, exercises the session handshake and its reuse, asserts that no `Authorization` header is sent under any environment, and verifies that arguments go upstream untouched and results come back untouched.

## License

MIT — see `LICENSE`. Copyright (c) 2026 Rene Turcios.
