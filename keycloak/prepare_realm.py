import json
import secrets
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = ROOT / ".env"
ENV_EXAMPLE = ROOT / ".env.example"
REALM_TEMPLATE = Path(__file__).with_name("realm-export.json")
GENERATED_REALM = Path(__file__).with_name("realm-export.generated.json")

SECRET_KEYS = (
    "KEYCLOAK_CLIENT_SECRET",
    "KEYCLOAK_ADMIN_PASSWORD",
    "LAB_EMPLOYEE_PASSWORD",
    "LAB_ADMIN_PASSWORD",
    "LAB_AUDITOR_PASSWORD",
    "LAB_EMPLOYEE_TOTP_SECRET",
    "LAB_ADMIN_TOTP_SECRET",
    "LAB_AUDITOR_TOTP_SECRET",
    "PEP_INTERNAL_SECRET",
    "AUDIT_INTERNAL_SECRET",
)

USER_SECRET_KEYS = {
    "aziza.karimova": ("LAB_EMPLOYEE_PASSWORD", "LAB_EMPLOYEE_TOTP_SECRET"),
    "jamshid.alimov": ("LAB_ADMIN_PASSWORD", "LAB_ADMIN_TOTP_SECRET"),
    "dilnoza.rustamova": ("LAB_AUDITOR_PASSWORD", "LAB_AUDITOR_TOTP_SECRET"),
}


def read_env(path: Path) -> tuple[list[str], dict[str, str]]:
    lines = path.read_text(encoding="utf-8").splitlines()
    values: dict[str, str] = {}
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip("\"'")
    return lines, values


def write_env(path: Path, lines: list[str], values: dict[str, str]) -> None:
    updated: set[str] = set()
    output: list[str] = []
    for line in lines:
        if "=" in line and not line.lstrip().startswith("#"):
            key = line.split("=", 1)[0].strip()
            if key in values:
                output.append(f"{key}={values[key]}")
                updated.add(key)
                continue
        output.append(line)

    for key, value in values.items():
        if key not in updated:
            output.append(f"{key}={value}")

    path.write_text("\n".join(output).rstrip() + "\n", encoding="utf-8")


def prepare_realm() -> Path:
    if not ENV_FILE.exists():
        if not ENV_EXAMPLE.exists():
            raise FileNotFoundError(f"Environment template not found: {ENV_EXAMPLE}")
        shutil.copyfile(ENV_EXAMPLE, ENV_FILE)

    lines, values = read_env(ENV_FILE)
    for key in SECRET_KEYS:
        if not values.get(key):
            values[key] = secrets.token_hex(24)
    write_env(ENV_FILE, lines, values)

    realm = json.loads(REALM_TEMPLATE.read_text(encoding="utf-8"))
    client_id = values.get("KEYCLOAK_CLIENT_ID", "zerotrust-gateway")
    client = next(
        (item for item in realm["clients"] if item.get("clientId") == client_id),
        None,
    )
    if client is None:
        raise ValueError(f"Keycloak client not found in realm template: {client_id}")
    client["secret"] = values["KEYCLOAK_CLIENT_SECRET"]

    users = {user["username"]: user for user in realm["users"]}
    for username, (password_key, totp_key) in USER_SECRET_KEYS.items():
        if username not in users:
            raise ValueError(f"Lab user not found in realm template: {username}")
        credentials = users[username]["credentials"]
        password = next(item for item in credentials if item.get("type") == "password")
        otp = next(item for item in credentials if item.get("type") == "otp")
        password["value"] = values[password_key]
        otp["secretData"] = json.dumps({"value": values[totp_key]}, separators=(",", ":"))

    GENERATED_REALM.write_text(
        json.dumps(realm, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return GENERATED_REALM


if __name__ == "__main__":
    generated = prepare_realm()
    print(f"Generated local Keycloak realm configuration: {generated.name}")
