# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Overview

This is the `oidc-provider` project - a certified OpenID Connect and OAuth 2.0 Authorization Server implementation for Node.js. It supports numerous OAuth 2.0 and OpenID Connect specifications including FAPI, CIBA, DPoP, and many others.

## Key Commands

### Running Tests
- **Run all tests**: `npm test` or `node ./test/run`
- **Run tests in CI mode**: `npm run test-ci`
- Tests are located in the `test/` directory with `.test.js` files
- Test configuration files use `.config.js` suffix
- Tests can be run with different mounting strategies via env vars: `MOUNT_VIA` and `MOUNT_TO`

### Code Quality
- **Format/lint code**: `npm run format`
- Uses ESLint with airbnb-base config
- Configuration in `.eslintrc`
- Max line length: 100 chars (ignoring URLs, comments, regexes, strings, templates)

### Development
- This is an ES modules project (`"type": "module"` in package.json)
- Main entry point: `lib/index.js`
- Example implementations in `example/` directory (standalone, express, koa)
- Default server port: 3000 (configurable via PORT env var)

## Architecture

### Core Components

1. **Provider Class** (`lib/provider.js`)
   - Main class that creates the authorization server instance
   - Takes issuer URL and configuration object
   - Can be mounted to Express, Koa, Fastify, Hapi, or run standalone

2. **Actions** (`lib/actions/`)
   - Authorization flows in `lib/actions/authorization/`
   - Grant type handlers in `lib/actions/grants/`
   - Token endpoint, introspection, revocation, userinfo, etc.

3. **Models** (`lib/models/`)
   - Base token models and specialized tokens (AccessToken, AuthorizationCode, RefreshToken, etc.)
   - Client model for OAuth/OIDC client configuration

4. **Adapters** (`lib/adapters/`)
   - Memory adapter for development (not for production)
   - Interface for persistent storage implementations

5. **Helpers** (`lib/helpers/`)
   - JWT handling, client authentication methods
   - Interaction policy for user consent/login flows
   - Error classes and configuration defaults

### Key Concepts

- **Accounts**: Must implement `findAccount(ctx, id)` returning object with `accountId` and `claims()` function
- **Interactions**: User consent/login flows are handled via interaction URLs
- **Adapters**: Persistence layer must be implemented for production (memory adapter only for dev)
- **Configuration**: Extensive configuration options in provider constructor

### Example Implementation Pattern

```javascript
import * as oidc from "oidc-provider";

const provider = new oidc.Provider("http://localhost:3000", {
  clients: [/* client configurations */],
  findAccount: async (ctx, id) => {
    return {
      accountId: id,
      async claims(use, scope) {
        return { sub: id };
      },
    };
  },
  // Additional configuration...
});
```

## Important Notes

- Requires Node.js v22.x LTS or later
- Extensive event emitter system for monitoring and metrics
- Supports both opaque and JWT access tokens
- Built-in CORS support configurable per endpoint
- External TypeScript definitions available via @types/oidc-provider