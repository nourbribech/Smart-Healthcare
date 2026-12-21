# Smart Healthcare: a service-oriented hospital platform

A connected-hospital platform where **one business process crosses four protocols**.
When a home sensor detects a medical emergency, the platform automatically checks the
patient's insurance (SOAP), books an urgent appointment and sends an ambulance (REST),
and publishes an emergency brief to the doctor's dashboard (GraphQL), starting from a
live sensor stream (gRPC). Everything goes through a single API gateway and runs with
one `docker compose` command.

![Live incidents: a critical alert handled across gRPC, SOAP, REST and GraphQL](docs/screenshots/07-admin-incidents.png)

---

## Contents

- [Architecture](#architecture)
- [The services](#the-services)
- [The business process](#the-business-process)
- [Getting started](#getting-started)
- [Screenshots](#screenshots)
- [Tests](#tests)
- [Project structure](#project-structure)
- [Limits](#limits)

---

## Architecture

```
                    ┌────────────── Docker network ───────────────────────────────┐
 Browser ──:3000──► │ client (nginx: static React app)                            │
    │               │                                                             │
    └──────:8090──► │ gateway ──► rest-portal        (REST)     patient portal    │
                    │   JWT       soap-ehr           (SOAP)     insurance         │
                    │   roles     graphql-dashboard  (GraphQL)  medical records   │
                    │   rate      orchestrator       (HTTP+SSE) business process  │
                    │   limit     grpc-telemetry     (gRPC)     sensors, alerts   │
                    │                                                             │
                    │ sensor-sim ──gRPC stream──► grpc-telemetry ──alerts──►      │
                    │                               orchestrator ──► SOAP, REST,  │
                    │                                                GraphQL      │
                    └─────────────────────────────────────────────────────────────┘
```

- **One entry point.** The browser only talks to the **gateway** (port 8090). The gateway
  checks the JWT, applies the role rules, limits the request rate, and forwards each request
  to the right service. It also translates gRPC into JSON for the browser (`/telemetry`).
- **One database per service.** Each service owns its data; when GraphQL needs
  appointments, it asks the REST service instead of reading its data.
- **Contracts first.** Every service publishes its contract in [`contracts/`](contracts):
  `ehr.wsdl`, `openapi.yaml`, `schema.graphql`, `telemetry.proto`.

### Who can reach what

| Gateway route | Service | Roles |
|---|---|---|
| `/auth/login` | gateway (demo login, returns a JWT) | public |
| `/rest/...` | rest-portal | patient, doctor, admin |
| `/soap/...` | soap-ehr | doctor, admin |
| `/graphql` | graphql-dashboard | doctor, admin |
| `/orchestrator/...` | orchestrator | doctor, admin |
| `/telemetry/:patientId/latest` | grpc-telemetry (translated to JSON) | doctor, admin |

---

## The services

| Service | Protocol | Port | Role |
|---|---|---|---|
| [`soap-ehr`](services/soap-ehr) | SOAP / XML | 8001 | Insurance (CNAM): check rights, issue care sheets, history, compare coverage |
| [`rest-portal`](services/rest-portal) | REST / JSON | 8002 | Patient portal: slots, appointments, profile, prescriptions, ambulance dispatch |
| [`graphql-dashboard`](services/graphql-dashboard) | GraphQL | 8003 | Doctor dashboard: patients, records, emergency briefs. Consolidates REST and gRPC data |
| [`grpc-telemetry`](services/grpc-telemetry) | gRPC / Protobuf | 50051 | Receives sensor streams, detects alerts, pushes them to subscribers |
| [`orchestrator`](services/orchestrator) | HTTP + SSE | 8004 | Runs the emergency business process; streams incidents live |
| [`gateway`](services/gateway) | HTTP | **8090** | Single entry point: JWT, roles, rate limiting, routing, gRPC → JSON |
| [`client`](client) | React + nginx | **3000** | Web app for patients, doctors and administrators |
| [`sensor-sim`](services/sensor-sim) | gRPC client | – | Simulated home sensor (started on demand) |

### Alert rules (gRPC telemetry)

| Alert | Condition | Severity |
|---|---|---|
| TACHYCARDIA | heart rate > 140 | CRITICAL |
| BRADYCARDIA | 0 < heart rate < 40 | CRITICAL |
| HYPOXIA | SpO2 < 90 / 90–93 | CRITICAL / WARNING |
| HYPERTENSION | systolic > 180 | WARNING |
| FEVER | temperature > 39.5 °C | WARNING |
| FALL | fall detected | CRITICAL |

The same alert type for the same patient is raised at most once every 30 seconds.

---

## The business process

The orchestrator subscribes to the gRPC alert stream. For each alert:

| Severity | Steps |
|---|---|
| **INFO** | logged only |
| **WARNING** | ① alert received (gRPC) → ② check insurance (SOAP) → ③ book an urgent slot (REST) → ④ publish an emergency brief (GraphQL) |
| **CRITICAL** | same as WARNING **+ dispatch an ambulance** to the patient's home (REST) |

**Resilience:**
- Each call is retried up to 3 times (300 ms, then 600 ms) with a 4 s timeout.
  Temporary errors (5xx, network) are retried; permanent ones (4xx, SOAP client faults) are not.
- If the insurance service is down, care **continues**: the brief says "not covered / unknown"
  and the incident ends **DEGRADED** instead of COMPLETED.
- The same alert received twice creates **one** incident and **one** ambulance (idempotency).

Incident statuses: `COMPLETED`, `DEGRADED`, `FAILED`, `LOGGED`.

---

## Getting started

**Requirements:** Docker Desktop. Node.js 22 is only needed to run the tests or a service outside Docker.

Start the whole platform:

```bash
docker compose up --build
```

Then open **http://localhost:3000** and sign in. The login is a demo: no password,
just pick a role (patient P001 to P005, doctor or administrator).

Trigger the emergency scenario. A simulated sensor sends normal readings for Amine Ben Salah
(P001), then a tachycardia after 10 seconds:

```bash
docker compose --profile demo up sensor-sim
```

You can also send an alert by hand from the administrator's **Live incidents** page.

**Useful addresses**

| What | Where |
|---|---|
| Web app | http://localhost:3000 |
| Gateway health (all services) | http://localhost:8090/health |
| REST API docs (Swagger) | http://localhost:8002/docs |
| SOAP contract | http://localhost:8001/ehr?wsdl |
| GraphQL | http://localhost:8003/graphql |

---

## Screenshots

### Login
Demo login: choose a role, the gateway returns a signed JWT.

![Login](docs/screenshots/01-login.png)

### Patient: appointments (REST)
Booked appointments, free slots by doctor, book, reschedule or cancel.
The urgent appointment here was booked automatically by the orchestrator.

![Patient appointments](docs/screenshots/02-patient-appointments.png)

### Patient: profile (REST)
Contact details (editable) and prescriptions.

![Patient profile](docs/screenshots/03-patient-profile.png)

### Doctor: medical dashboard (GraphQL)
Patient list with filters by ward and risk. One GraphQL query fills the whole record:
vital signs (from gRPC), alerts, treatment, and appointments (from REST).

![Doctor dashboard](docs/screenshots/04-doctor-dashboard.png)

### Doctor: emergency briefs (GraphQL)
Briefs published by the orchestrator after an alert: insurance, urgent appointment,
ambulance. The doctor acknowledges them.

![Emergency briefs](docs/screenshots/05-emergency-briefs.png)

### Doctor: insurance check (SOAP)
Checks a patient's rights for a medical act. The raw SOAP request and response can be displayed.

![Insurance check](docs/screenshots/06-insurance-check.png)

### Administrator: live incidents (orchestrator, SSE)
Health of every service, a form to simulate an alert, and every incident step by step,
updated live.

![Live incidents](docs/screenshots/07-admin-incidents.png)

---

## Tests

Both suites use Node's built-in test runner (`node:test`), so there is nothing extra to install.

**Unit tests:** the orchestrator's business rules, with the other services replaced by fakes.
No service needs to be running.

```bash
cd services/orchestrator
npm test
```

| Checked |
|---|
| CRITICAL alert: 5 steps, ambulance to the patient's address, COMPLETED |
| WARNING alert: no ambulance · INFO alert: logged only |
| SOAP down: care continues, DEGRADED · GraphQL down: FAILED |
| Same alert twice: one incident, one ambulance |
| Retry policy: 5xx retried, 4xx not retried |

**End-to-end tests:** the real platform, called only through the gateway, like the web client.
Start the stack first (`docker compose up --build`), then from the repository root:

```bash
node --test tests/e2e.test.mjs
```

| Checked |
|---|
| Gateway: every service is reachable |
| Security: no token or forged token → 401, patient on GraphQL → 403 |
| REST: book (201), book the same slot again (409), cancel (204) |
| SOAP: P001 covered at 80 %, P004 rights expired (rate 0) |
| GraphQL: one query returns the patient and the treatment |
| Process: a real CRITICAL alert ends COMPLETED; a duplicate alert creates one incident |

Each end-to-end test cancels what it booked, so the suite can be run again and again.

---

## Project structure

```
smart-healthcare/
├── contracts/                 service contracts (WSDL, OpenAPI, GraphQL schema, Protobuf)
├── services/
│   ├── soap-ehr/              SOAP insurance service
│   ├── rest-portal/           REST patient portal
│   ├── graphql-dashboard/     GraphQL doctor dashboard
│   ├── grpc-telemetry/        gRPC telemetry and alert detection
│   ├── orchestrator/          business process (+ unit tests in test/)
│   ├── gateway/               API gateway
│   └── sensor-sim/            simulated home sensor
├── client/                    React web app (Vite), served by nginx in Docker
├── tests/                     end-to-end tests through the gateway
├── docs/screenshots/          screenshots used in this README
└── docker-compose.yml         the whole platform in one command
```

---

## Limits

This is a prototype that demonstrates service integration. A production version would need:

| Today | In production |
|---|---|
| Data in memory (reset on restart) | One database per service |
| Demo login (choose a role) | A real identity provider |
| Doctor and admin have the same rights at the gateway; no per-patient check | Fine-grained, per-patient authorization |
| Care-sheet "signature" is a SHA-256 fingerprint | WS-Security and certificates |
| Internal traffic in clear text | TLS everywhere |
| Tests run by hand; the web interface is not tested | Continuous integration and UI tests |
