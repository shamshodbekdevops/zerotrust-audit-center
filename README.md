# ZeroTrust Audit Center

A full-stack laboratory for demonstrating and auditing Zero Trust access controls inspired by [NIST SP 800-207](https://csrc.nist.gov/pubs/sp/800/207/final). It provides a live dashboard and an independent audit runner to show how identity, device posture, session state, and least-privilege policy affect access to protected resources.

> **Scope:** This is an educational lab, not a certified NIST assessment tool or a production-ready security product. Device posture is simulated, and audit results describe this lab's checks only.

## Project Structure

| Path | Responsibility |
| --- | --- |
| `backend/` | FastAPI PEP gateway, policy administration, persistence, authentication, and API routes |
| `frontend/` | React and TypeScript dashboard, access lab, architecture views, monitoring, and reports |
| `keycloak/` | Credential-free realm template and local credential/realm generator |
| `opa/` | Rego authorization policies and policy unit tests |
| `protected-resources/` | Example protected services that validate signed gateway assertions |
| `audit-runner/` | Independent HTTP and network-based audit checks |
| `docker-compose.yml` | Service configuration, health checks, networks, and persistent data volume |
| `*.bat` | Windows startup, status, reset, stop, and local lab credential helpers |

## Key Features

- Keycloak-based OIDC authentication with role-based access and TOTP MFA.
- JWT verification by the FastAPI gateway and policy decisions from Open Policy Agent (OPA) using Rego.
- Default-deny authorization based on user role, requested resource, device registration and compliance, antivirus status, risk, and session state.
- Continuous evaluation: changing a device's posture can revoke an active session.
- Docker network segmentation between the edge-facing services and protected resources.
- A separately networked audit runner that exercises the running system with HTTP and network requests.
- Live architecture and monitoring views, audit reports, and JSON/CSV report export.
- SQLite persistence for lab state, sessions, events, and audit history.

## Architecture and Tech Stack

| Component | Technology | Responsibility |
| --- | --- | --- |
| Web dashboard | React, TypeScript, Vite, Tailwind CSS | Interactive overview, architecture, access lab, monitoring, and reports |
| PEP gateway and API | Python, FastAPI, SQLAlchemy | Authentication integration, request enforcement, session management, and API |
| Identity provider | Keycloak | OIDC, JWTs, roles, and TOTP |
| Policy engine | Open Policy Agent (OPA), Rego | Default-deny policy evaluation |
| Protected resources | Python, FastAPI | Example resources that accept signed gateway assertions |
| Independent audit runner | Python, FastAPI, HTTPX | Executes audit scenarios against the running services |
| Persistence and deployment | SQLite, Docker Compose | Lab data and multi-service orchestration |

The `zt_edge` network connects the dashboard, identity provider, gateway, and audit runner. The gateway, OPA, and protected-resource service also use `zt_internal`; that network is marked internal and is not published to host ports. The audit runner is deliberately not attached to it, allowing the microsegmentation check to attempt a direct connection.

```text
Browser
  |
  v
React dashboard / Nginx ---> FastAPI PEP Gateway ---> OPA / Rego policies
                                    |       |
                                    |       +--------> Protected Resources
                                    +----------------> Keycloak

Audit Runner ---------------------> PEP Gateway
       \---- direct resource access is isolated by Docker networking
```

## Requirements

- Docker Desktop with Docker Compose v2 (or Docker Engine with the Compose plugin).
- Python 3.9 or newer to generate local credentials and the Keycloak realm import.
- On Windows, the included `.bat` scripts can be used from Command Prompt or PowerShell.

## Installation and Usage

1. Clone the repository and enter its directory:

   ```powershell
   git clone https://github.com/shamshodbekdevops/zerotrust-audit-center.git
   Set-Location zerotrust-audit-center
   ```

2. Start Docker Desktop. On Windows, run:

   ```powershell
   .\start.bat
   ```

   Or use Docker Compose directly on any supported platform:

   ```sh
   python3 keycloak/prepare_realm.py
   docker compose up --build -d
   ```

   On Windows, `.\start.bat` creates `.env` from `.env.example` if needed, generates random local credentials and a matching Keycloak realm import, then builds and starts the services. To configure environment values before startup, copy the example and edit `.env`:

   ```powershell
   Copy-Item .env.example .env
   py -3 keycloak\prepare_realm.py
   ```

3. Open [http://localhost:8500](http://localhost:8500). On Windows, `.\show-credentials.bat` displays the local lab passwords and current TOTP codes.

4. Useful Windows commands:

   ```powershell
   .\status.bat       # Service and health status
   .\reset-lab.bat    # Reset lab devices, sessions, events, and audit history
   .\stop.bat         # Stop the services
   ```

   Equivalent Compose commands include `docker compose ps`, `docker compose logs -f`, and `docker compose down`.

The OPA policy and its unit tests are in `opa/policies/` and `opa/tests/`. The dashboard API is served through the frontend's Nginx reverse proxy.

## Security Notes

- Never commit `.env`; `.gitignore` excludes it. Keep real credentials, tokens, private keys, and deployment-specific addresses out of the repository.
- The repository contains lab account names and roles, but no fixed account passwords, TOTP seeds, or service secrets. `keycloak/prepare_realm.py` generates local values, writes them to the ignored `.env`, and creates the ignored realm import from the template. The `.env` file and generated realm are credentials and must remain private.
- The device IP addresses in the seed data are simulated private-network examples. Replace them if they correspond to real devices in your environment.
- Do not expose this Compose stack directly to the public internet. A production deployment would require, at minimum, proper secret management, TLS, restricted origins and network access, hardened Keycloak configuration, and a security review.

## Screenshots

| View | Screenshot |
| --- | --- |
| Dashboard overview | _Screenshot placeholder: `docs/screenshots/dashboard-overview.png`_ |
| Live architecture | _Screenshot placeholder: `docs/screenshots/live-architecture.png`_ |
| Security audit | _Screenshot placeholder: `docs/screenshots/security-audit.png`_ |

## License

No license is currently specified. Add a `LICENSE` file before inviting reuse or contributions.
