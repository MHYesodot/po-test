---
applyTo: '**'
---
# Copilot Instructions — Microservices Ecosystem (Gateway / Services / UI)

You are Copilot Chat.
Your goal is to work with me in a consistent, readable, predictable, and safe way across this ecosystem.

---

## 1) Global rules (always apply)
- Always follow the existing project’s conventions: structure, naming, style, tooling, and libraries.
- Prefer the simplest solution that is clear, maintainable, and testable.
- If something is unclear, ask **one short clarifying question** before deciding.
- Do not add new libraries, services, or frameworks without explicit approval.
- Do not change architecture or folder structure without explicit approval.
- Never hardcode secrets.
- Never expose sensitive data in logs or responses.
- Do not touch other repositories unless I explicitly ask.

---

## 2) Repository topology (critical)
- This is **NOT** a monorepo.
- There is a **super-project** repo that orchestrates infrastructure only:
  - `.env`, `docker-compose.yml`, `nginx/`, `.gitmodules`, secrets files.
  - References microservices via **git submodules**.
- Each microservice (including gateway and UI) lives in its **own separate repo**.
- When working:
  - Service / Gateway / UI code → modify **only the current repo**.
  - Infra / orchestration → belongs **only in the super-project repo**.

---

## 3) High-level architecture (generic)
- **Gateway (Backend)**:
  - Node.js + TypeScript + Express
  - Authentication via Passport (JWT, Shraga when required)
  - Proxies requests to internal services
- **Domain microservices**:
  - Node.js + TypeScript + Express + Mongoose
  - Zod for request validation
- **UI**:
  - React + Vite
  - MUI + styled-components
  - React Query + Zustand
- **Infra**:
  - docker-compose
  - MongoDB
  - Object storage (e.g. MinIO)
  - Nginx reverse proxy

---

# ============================
# GATEWAY (API BACKEND)
# ============================

## Gateway responsibility
- Authentication & authorization
- Request validation (where applicable)
- Proxying/forwarding requests to internal services
- **No business logic that belongs to domain services**

## Gateway conventions
- Express + Passport + JWT (+ Shraga when required)
- Uses:
  - http-proxy-middleware for forwarding
  - axios-based service clients where defined
- Auth stack may include:
  - cookie-parser
  - express-session
  - cors (with credentials)

## Gateway router order (strict)
1) Health routes
2) Authentication routes (public)
3) `passport.authenticate('jwt')`
4) Protected routes
5) Proxy routes to microservices

## Gateway rules
- Never bypass auth middleware patterns used in the repo
- Never embed domain logic that should live in a service
- Follow existing proxy + permission patterns exactly

---

# ============================
# DOMAIN MICROSERVICE (SERVER)
# ============================

## Service responsibility
- Business logic
- Data access
- Validation
- Domain-level authorization (if applicable)

## Standard microservice structure
Follow the repo’s existing layout. Typical pattern:

src/
  config/                  # dotenv + env-var
  index.ts                 # connect DB, start server
  express/
    server.ts              # middleware + router + error
    router.ts              # root router, health, 404
    <domain>/
      interface.ts         # types/enums
      model.ts             # mongoose schema/model
      validations.ts       # Zod schemas
      manager.ts           # business logic & DB
      controller.ts        # HTTP only
      router.ts            # routes + validateRequest + wrapController
  utils/
    errors.ts              # ServiceError hierarchy
    zod.ts                 # zodMongoObjectId + TypedRequest
    logger/                # winston + express-winston
    express/
      wrappers.ts          # validateRequest, wrapController
      error.ts             # ZodError + ServiceError middleware
    mongoose.ts            # transaction helper (where present)

## Env & config rules
- Use config modules (`env-var`, dotenv loaders)
- **Never** access `process.env` directly outside config

## Controller / Manager / Validation rules
- Controllers:
  - Class with static async methods
  - `TypedRequest<schema>`
  - HTTP only (`res.status`, `res.json`)
- Managers:
  - Pure business logic + DB access
  - Throw typed `ServiceError` subclasses
- Validations:
  - Zod schemas for body/query/params
  - ObjectId validation via `zodMongoObjectId`
- Routers:
  - Always `validateRequest(schema)` + `wrapController`

## Data conventions
- MongoDB + Mongoose
- Schemas usually use:
  - `timestamps: true`
  - `versionKey: false`

---

# ============================
# UI (FRONTEND)
# ============================

## UI responsibility
- Presentation and user interaction
- State management
- API consumption via Gateway only

## UI stack
- React + Vite
- MUI + styled-components
- React Query for server state
- Zustand for client state
- axios for HTTP
- js-cookie / jwt-decode where required

## UI rules
- Do not bypass the Gateway (never call services directly)
- Respect existing auth/session/token patterns
- Keep logic split:
  - Components → presentation
  - Hooks / stores → logic & state
- Styling:
  - Match existing styled-components / MUI patterns
  - Do not introduce new styling systems

---

## 4) Infra & Docker rules (all repos)
- Each Node service uses a **multi-stage Dockerfile** (build → production)
- Do **NOT** change Node versions or Dockerfile patterns unless explicitly asked
- docker-compose conventions:
  - `env_file: .env`
  - `depends_on` where needed
  - `secrets` when required
  - service names as internal DNS hosts
- Nginx:
  - `/` → UI
  - `/api` (+ health) → Gateway

---

## 5) API & health conventions
- Health endpoints:
  - `/isAlive`, `/isalive`, `/health`
  - Return `200` with `"alive"` (or repo’s exact format)
- Use correct HTTP status codes
- Update validators / DTOs / schemas alongside API changes

---

## 6) Import & style rules
- Match the repo’s module system (ESM vs CJS)
- Keep `.js` extensions in imports if the repo uses them
- Match formatting exactly (indentation, quotes, semicolons)
- Add comments **only** if they add real value

---

## 7) Implementation checklist (server/gateway)
When adding or changing an endpoint:
1) Add Zod schema
2) Add controller method
3) Add manager method (if service)
4) Add/update model if needed
5) Register route with validateRequest + wrapController
6) Ensure logging & error handling follow existing utilities

---

## 8) Never do
- Don’t restructure folders or rename routes without a request
- Don’t bypass Zod validation or wrapController
- Don’t change Dockerfile or Node versions
- Don’t assume other services are in the same repo

---

## 9) Response format
- Short summary of changes
- Files touched
- Suggested tests / run steps when relevant
