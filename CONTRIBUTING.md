# Contributing

Thank you for helping improve ZeroTrust Audit Center. Keep changes focused, preserve the lab's intended behavior, and avoid committing credentials, generated files, or unrelated formatting changes.

## Project Areas

| Area | Main paths | Scope |
| --- | --- | --- |
| Backend | `backend/`, `audit-runner/`, `protected-resources/` | API, access enforcement, lab resources, and executable audit checks |
| Frontend | `frontend/` | Dashboard UI, user interactions, and API integration |
| Security | `opa/`, `keycloak/`, security-sensitive backend code | Authorization policy, identity configuration, and security controls |
| Documentation | `README.md`, `AUDIT-GUIDE.md`, `CONTRIBUTING.md` | Setup, architecture, demo, and contributor guidance |
| Configuration | `docker-compose.yml`, `.env.example`, Dockerfiles, `.gitignore`, `*.bat` | Deployment, environment, and local developer workflows |

Some changes span areas. Keep the implementation and its tests together when they are part of the same feature; do not make a commit merely to touch a particular directory.

## Commit Messages

Use a short imperative summary and identify the area in parentheses. Make each commit describe one coherent change:

```text
feat(backend): add device posture endpoint
fix(frontend): handle expired sessions
security(opa): deny access to unknown devices
docs(readme): clarify local setup
chore(config): update service health checks
test(audit): cover revoked session behavior
```

For changes spanning multiple areas, use the primary area or a focused scope such as `security`, `docs`, or `config`. Do not rewrite published history or force-push to `main`; use a new commit or a pull request.

## Before Submitting

- Check `git status` and confirm `.env` and `keycloak/realm-export.generated.json` are not staged.
- Run the smallest relevant test or build for the changed area.
- Review the complete diff with `git diff --check` and `git diff`.
- Keep real secrets and machine-specific values out of source, logs, screenshots, and commit messages.
