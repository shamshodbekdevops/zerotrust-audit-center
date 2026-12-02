package zerotrust.authz

import rego.v1

# Zero Trust Policy Engine (NIST SP 800-207)
# Default Deny principle: all access is denied unless every verification rule passes.

default allow := false

# Least Privilege RBAC resource mapping
allowed_resources_by_role := {
	"employee": {"employee-portal"},
	"admin": {"admin-portal"},
	"auditor": {"audit-logs"},
}

# Individual policy verification checks (default false so evaluated_checks is never undefined)
default auth_valid := false
default session_valid := false
default device_registered := false
default device_not_blocked := false
default device_compliant := false
default antivirus_enabled := false
default device_risk_acceptable := false
default role_resource_allowed := false

auth_valid if {
	input.authenticated == true
	input.token_valid == true
	input.user.username != ""
	input.user.role != ""
}

session_valid if {
	input.session_status != "REVOKED"
	input.session_status != "EXPIRED"
}

device_registered if {
	input.device.registration_status == "Registered"
}

device_not_blocked if {
	input.device.is_blocked == false
}

device_compliant if {
	input.device.compliance_status == "Compliant"
}

antivirus_enabled if {
	input.device.antivirus_status == "Enabled"
}

device_risk_acceptable if {
	input.device.risk_level != "High Risk"
}

role_resource_allowed if {
	allowed_set := allowed_resources_by_role[input.user.role]
	input.resource in allowed_set
}

# Master ALLOW rule: ALL checks must pass
allow if {
	auth_valid
	session_valid
	device_registered
	device_not_blocked
	device_compliant
	antivirus_enabled
	device_risk_acceptable
	role_resource_allowed
}

# Collect ordered denial reasons for clear auditability
deny_reasons contains msg if {
	not auth_valid
	msg := "Foydalanuvchi autentifikatsiyadan o'tmagan yoki JWT token yaroqsiz"
}

deny_reasons contains msg if {
	auth_valid
	input.session_status == "REVOKED"
	msg := "Sessiya Policy Administrator tomonidan bekor qilingan (Continuous Evaluation)"
}

deny_reasons contains msg if {
	auth_valid
	input.session_status == "EXPIRED"
	msg := "Sessiya muddati tugagan"
}

deny_reasons contains msg if {
	auth_valid
	not device_registered
	msg := "Qurilma tizimda ro'yxatdan o'tmagan (Unknown device)"
}

deny_reasons contains msg if {
	auth_valid
	device_registered
	not device_not_blocked
	msg := "Qurilma administrator tomonidan bloklangan"
}

deny_reasons contains msg if {
	auth_valid
	not device_compliant
	msg := "Qurilma xavfsizlik talablariga javob bermaydi (Non-compliant)"
}

deny_reasons contains msg if {
	auth_valid
	not antivirus_enabled
	msg := "Qurilmada antivirus himoyasi o'chirilgan"
}

deny_reasons contains msg if {
	auth_valid
	not device_risk_acceptable
	msg := "Qurilma xavf darajasi yuqori (High Risk)"
}

deny_reasons contains msg if {
	auth_valid
	not role_resource_allowed
	msg := sprintf("Least Privilege buzilishi: '%s' roli '%s' resursiga kirish huquqiga ega emas", [input.user.role, input.resource])
}

decision_label := "ALLOW" if {
	allow
} else := "DENY"

primary_reason := "Barcha Zero Trust xavfsizlik tekshiruvlari muvaffaqiyatli o'tdi" if {
	allow
} else := concat("; ", sort([r | some r in deny_reasons])) if {
	count(deny_reasons) > 0
} else := "Default Deny: kirish shartlari bajarilmadi"

evaluated_checks := {
	"authentication": auth_valid,
	"session_active": session_valid,
	"device_registered": device_registered,
	"device_not_blocked": device_not_blocked,
	"device_compliant": device_compliant,
	"antivirus_enabled": antivirus_enabled,
	"device_risk_acceptable": device_risk_acceptable,
	"least_privilege_role": role_resource_allowed,
}

decision := {
	"allow": allow,
	"decision": decision_label,
	"reason": primary_reason,
	"reasons": sort([r | some r in deny_reasons]),
	"policy_version": "1.0.0",
	"evaluated_checks": evaluated_checks,
}
