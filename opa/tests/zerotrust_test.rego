package zerotrust.authz_test

import rego.v1
import data.zerotrust.authz

valid_device := {
	"device_id": "DEV-EMP-001",
	"registration_status": "Registered",
	"compliance_status": "Compliant",
	"risk_level": "Low Risk",
	"antivirus_status": "Enabled",
	"is_blocked": false,
}

test_employee_allowed_on_employee_portal if {
	res := authz.decision with input as {
		"authenticated": true,
		"token_valid": true,
		"user": {"username": "aziza.karimova", "role": "employee"},
		"device": valid_device,
		"resource": "employee-portal",
		"session_status": "ACTIVE",
	}
	res.allow == true
	res.decision == "ALLOW"
}

test_employee_denied_on_admin_portal_least_privilege if {
	res := authz.decision with input as {
		"authenticated": true,
		"token_valid": true,
		"user": {"username": "aziza.karimova", "role": "employee"},
		"device": valid_device,
		"resource": "admin-portal",
		"session_status": "ACTIVE",
	}
	res.allow == false
	res.decision == "DENY"
	res.evaluated_checks.least_privilege_role == false
}

test_unauthenticated_denied if {
	res := authz.decision with input as {
		"authenticated": false,
		"token_valid": false,
		"user": {"username": "", "role": ""},
		"device": valid_device,
		"resource": "employee-portal",
		"session_status": "NONE",
	}
	res.allow == false
	res.evaluated_checks.authentication == false
}

test_non_compliant_device_denied if {
	res := authz.decision with input as {
		"authenticated": true,
		"token_valid": true,
		"user": {"username": "aziza.karimova", "role": "employee"},
		"device": object.union(valid_device, {"compliance_status": "Non-compliant"}),
		"resource": "employee-portal",
		"session_status": "ACTIVE",
	}
	res.allow == false
	res.evaluated_checks.device_compliant == false
}

test_unknown_device_denied if {
	res := authz.decision with input as {
		"authenticated": true,
		"token_valid": true,
		"user": {"username": "aziza.karimova", "role": "employee"},
		"device": object.union(valid_device, {"registration_status": "Unknown"}),
		"resource": "employee-portal",
		"session_status": "ACTIVE",
	}
	res.allow == false
	res.evaluated_checks.device_registered == false
}

test_high_risk_device_denied if {
	res := authz.decision with input as {
		"authenticated": true,
		"token_valid": true,
		"user": {"username": "aziza.karimova", "role": "employee"},
		"device": object.union(valid_device, {"risk_level": "High Risk"}),
		"resource": "employee-portal",
		"session_status": "ACTIVE",
	}
	res.allow == false
	res.evaluated_checks.device_risk_acceptable == false
}

test_revoked_session_denied if {
	res := authz.decision with input as {
		"authenticated": true,
		"token_valid": true,
		"user": {"username": "aziza.karimova", "role": "employee"},
		"device": valid_device,
		"resource": "employee-portal",
		"session_status": "REVOKED",
	}
	res.allow == false
	res.evaluated_checks.session_active == false
}

test_admin_allowed_on_admin_portal if {
	res := authz.decision with input as {
		"authenticated": true,
		"token_valid": true,
		"user": {"username": "jamshid.alimov", "role": "admin"},
		"device": valid_device,
		"resource": "admin-portal",
		"session_status": "ACTIVE",
	}
	res.allow == true
}

test_auditor_allowed_on_audit_logs if {
	res := authz.decision with input as {
		"authenticated": true,
		"token_valid": true,
		"user": {"username": "dilnoza.rustamova", "role": "auditor"},
		"device": valid_device,
		"resource": "audit-logs",
		"session_status": "ACTIVE",
	}
	res.allow == true
}
