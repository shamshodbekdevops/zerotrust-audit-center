import os
from functools import lru_cache


def _required_secret(name: str) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(
            f"Required environment variable {name} is missing; "
            "run keycloak/prepare_realm.py before starting the services."
        )
    return value


class Settings:
    APP_NAME: str = "ZeroTrust Audit Center — PEP & Policy Administrator"
    APP_ENV: str = os.getenv("APP_ENV", "production")

    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:////data/zerotrust_audit.db")

    # Keycloak OIDC
    KEYCLOAK_URL: str = os.getenv("KEYCLOAK_URL", "http://keycloak:8080").rstrip("/")
    KEYCLOAK_REALM: str = os.getenv("KEYCLOAK_REALM", "zerotrust-audit")
    KEYCLOAK_CLIENT_ID: str = os.getenv("KEYCLOAK_CLIENT_ID", "zerotrust-gateway")
    KEYCLOAK_CLIENT_SECRET: str = _required_secret("KEYCLOAK_CLIENT_SECRET")

    # Policy Engine & Protected Resources (Internal Docker network)
    OPA_URL: str = os.getenv("OPA_URL", "http://opa:8181").rstrip("/")
    PROTECTED_RESOURCES_URL: str = os.getenv("PROTECTED_RESOURCES_URL", "http://protected-resources:8001").rstrip("/")
    AUDIT_RUNNER_URL: str = os.getenv("AUDIT_RUNNER_URL", "http://audit-runner:8002").rstrip("/")

    # Internal HMAC / Audit secrets
    PEP_INTERNAL_SECRET: str = _required_secret("PEP_INTERNAL_SECRET")
    AUDIT_INTERNAL_SECRET: str = _required_secret("AUDIT_INTERNAL_SECRET")
    ALLOW_AUDIT_FAIL_CLOSED_PROBE: bool = os.getenv("ALLOW_AUDIT_FAIL_CLOSED_PROBE", "true").lower() == "true"

    # Lab personas metadata (used ONLY for authenticated Admin/Auditor Access Request Lab testing)
    LAB_EMPLOYEE_PASSWORD: str = _required_secret("LAB_EMPLOYEE_PASSWORD")
    LAB_ADMIN_PASSWORD: str = _required_secret("LAB_ADMIN_PASSWORD")
    LAB_AUDITOR_PASSWORD: str = _required_secret("LAB_AUDITOR_PASSWORD")
    LAB_EMPLOYEE_TOTP_SECRET: str = _required_secret("LAB_EMPLOYEE_TOTP_SECRET")
    LAB_ADMIN_TOTP_SECRET: str = _required_secret("LAB_ADMIN_TOTP_SECRET")
    LAB_AUDITOR_TOTP_SECRET: str = _required_secret("LAB_AUDITOR_TOTP_SECRET")

    @property
    def keycloak_realm_url(self) -> str:
        return f"{self.KEYCLOAK_URL}/realms/{self.KEYCLOAK_REALM}"

    @property
    def keycloak_token_url(self) -> str:
        return f"{self.keycloak_realm_url}/protocol/openid-connect/token"

    @property
    def keycloak_jwks_url(self) -> str:
        return f"{self.keycloak_realm_url}/protocol/openid-connect/certs"


@lru_cache()
def get_settings() -> Settings:
    return Settings()
