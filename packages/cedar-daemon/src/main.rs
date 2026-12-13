use std::fs;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::time::Instant;
use tiny_http::{Server, Response, Header, Method};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use cedar_policy::{
    Authorizer, Context, Decision, Entities, EntityUid, PolicySet, Request, Schema, ValidationMode,
    Validator,
};

// ==========================================
// Data Structures for JSON Serialization
// ==========================================

#[derive(Deserialize, Debug)]
struct AuthorizeRequest {
    principal: String,
    action: String,
    #[allow(dead_code)]
    resource: String,
    context: Value,
}

#[derive(Serialize, Debug)]
struct AuthorizeResponse {
    decision: String,
    diagnostics: Diagnostics,
}

#[derive(Serialize, Debug)]
struct Diagnostics {
    reason: Vec<String>,
    errors: Vec<String>,
}

#[derive(Serialize, Debug)]
struct HealthResponse {
    status: String,
    policy_file: Option<String>,
    loaded_policies_count: usize,
}

// ==========================================
// Helper Functions
// ==========================================

fn find_policy_file() -> Option<PathBuf> {
    let candidates = [
        "policy.cedar",
        "../policy.cedar",
        "../../policy.cedar",
        "../../../policy.cedar",
        "/app/policy.cedar",
    ];
    for candidate in &candidates {
        let path = Path::new(candidate);
        if path.exists() {
            return Some(path.to_path_buf());
        }
    }
    None
}

fn find_schema_file() -> Option<PathBuf> {
    let candidates = [
        "policy.cedarschema",
        "../policy.cedarschema",
        "../../policy.cedarschema",
        "../../../policy.cedarschema",
        "/app/policy.cedarschema",
    ];
    for candidate in &candidates {
        let path = Path::new(candidate);
        if path.exists() {
            return Some(path.to_path_buf());
        }
    }
    None
}

fn log_timestamp() -> String {
    time::OffsetDateTime::now_utc()
        .format(&time::format_description::well_known::Rfc3339)
        .unwrap_or_else(|_| "timestamp-unavailable".to_string())
}

fn log_info(message: &str) {
    let timestamp = log_timestamp();
    println!("[{}] [INFO] {}", timestamp, message);
}

fn log_error(message: &str) {
    let timestamp = log_timestamp();
    eprintln!("[{}] [ERROR] {}", timestamp, message);
}

// ==========================================
// Core Authorization Evaluator
// ==========================================

fn validated_schema(src: &str, policies: &PolicySet) -> Result<Schema, String> {
    // Cedar 3's FromStr accepts JSON only. The repository uses Cedar schema syntax.
    let schema = if src.trim_start().starts_with('{') {
        Schema::from_json_file(src.as_bytes()).map_err(|e| e.to_string())
    } else {
        Schema::from_cedarschema_str(src)
            .map(|(schema, _)| schema)
            .map_err(|e| e.to_string())
    }
    .map_err(|e| format!("Failed to parse Cedar schema: {}", e))?;

    let validation = Validator::new(schema.clone()).validate(policies, ValidationMode::Strict);
    if !validation.validation_passed() {
        return Err("Cedar policies failed strict schema validation".to_string());
    }
    Ok(schema)
}

fn handle_authorize(
    req_body: &str,
    authorizer: &Authorizer,
) -> Result<AuthorizeResponse, String> {
    // 1. Parse incoming JSON request
    let auth_req: AuthorizeRequest = serde_json::from_str(req_body)
        .map_err(|e| format!("Failed to parse request body as JSON: {}", e))?;

    // 2. Find and load policy.cedar and policy.cedarschema
    let policy_path = find_policy_file()
        .ok_or_else(|| "Could not locate policy.cedar file in candidates paths.".to_string())?;
    
    let policy_src = fs::read_to_string(&policy_path)
        .map_err(|e| format!("Failed to read policy file: {}", e))?;

    let policies = PolicySet::from_str(&policy_src)
        .map_err(|e| format!("Failed to parse Cedar policies: {}", e))?;

    let schema_path = find_schema_file()
        .ok_or_else(|| "Could not locate policy.cedarschema file in candidates paths.".to_string())?;
    
    let schema_src = fs::read_to_string(&schema_path)
        .map_err(|e| format!("Failed to read schema file: {}", e))?;

    let schema = validated_schema(&schema_src, &policies)?;

    // 3. Map principal, action, and resource into Cedar UIDs
    let principal_uid = EntityUid::from_str(&format!("User::\"{}\"", auth_req.principal))
        .map_err(|e| format!("Invalid principal format: {}", e))?;

    let action_uid = EntityUid::from_str("Action::\"call_tool\"")
        .map_err(|e| format!("Invalid action format: {}", e))?;

    let resource_uid = EntityUid::from_str(&format!("Tool::\"{}\"", auth_req.action))
        .map_err(|e| format!("Invalid resource format: {}", e))?;

    // 4. Extract context variables (path, commandLine)
    let context_val = &auth_req.context;
    let path = context_val.get("path")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let command_line = context_val.get("commandLine")
        .and_then(|v| v.as_str())
        .unwrap_or("");

    // 5. Build secure in-memory Cedar Entity Store with attributes
    let entities_value = serde_json::json!([
        {
            "uid": { "type": "Tool", "id": auth_req.action },
            "attrs": {
                "tool_name": auth_req.action,
                "args": {
                    "path": path,
                    "commandLine": command_line
                }
            },
            "parents": []
        }
    ]);
    
    let entities = Entities::from_json_value(entities_value, Some(&schema))
        .map_err(|e| format!("Failed to compile in-memory entity store: {}", e))?;

    // 6. Require all context fields declared by the action's schema.
    let cedar_context = Context::from_json_value(auth_req.context, Some((&schema, &action_uid)))
        .map_err(|e| format!("Schema validation failed for context: {}", e))?;

    // Build the Cedar Request
    let request = Request::new(
        Some(principal_uid),
        Some(action_uid),
        Some(resource_uid),
        cedar_context,
        Some(&schema),
    ).map_err(|e| format!("Failed to create Cedar request: {}", e))?;

    // 7. Evaluate policies
    let start_time = Instant::now();
    let response = authorizer.is_authorized(&request, &policies, &entities);
    let duration = start_time.elapsed();

    // 8. Extract diagnostics and return.
    // Evaluation errors (e.g. String.contains type errors) skip the broken
    // policy. If a permit still matches, cedar-policy returns Allow — fail closed.
    let errors: Vec<String> = response.diagnostics()
        .errors()
        .map(|e| e.to_string())
        .collect();

    let decision = if !errors.is_empty() {
        "deny".to_string()
    } else {
        match response.decision() {
            Decision::Allow => "allow".to_string(),
            Decision::Deny => "deny".to_string(),
        }
    };

    log_info(&format!(
        "Evaluation completed in {:?} | Decision: {} | Errors: {}",
        duration, decision, errors.len()
    ));

    let reason = response.diagnostics()
        .reason()
        .map(|r| r.to_string())
        .collect();

    Ok(AuthorizeResponse {
        decision,
        diagnostics: Diagnostics { reason, errors },
    })
}

fn authorization_reply(body: &str, authorizer: &Authorizer) -> AuthorizeResponse {
    // Non-success HTTP responses allow an explicitly enabled development fallback.
    // Invalid input and broken policy must instead be conclusive denials.
    handle_authorize(body, authorizer).unwrap_or_else(|_| {
        log_error("Authorization denied due to invalid input, policy or schema");
        AuthorizeResponse {
            decision: "deny".to_string(),
            diagnostics: Diagnostics {
                reason: Vec::new(),
                errors: vec!["Invalid authorization input, policy or schema".to_string()],
            },
        }
    })
}

// ==========================================
// Entrypoint Server
// ==========================================

fn listener_config<'a>(
    bind: &str,
    port: &str,
    token: Option<&'a str>,
) -> Result<(String, Option<&'a str>), &'static str> {
    // Keep localhost on loopback without relying on DNS. Other hostnames require a token.
    let addr = if bind.eq_ignore_ascii_case("localhost") {
        format!("127.0.0.1:{port}")
    } else if let Ok(ip) = bind.parse::<std::net::Ipv6Addr>() {
        format!("[{ip}]:{port}")
    } else {
        format!("{bind}:{port}")
    };
    let token = token.map(str::trim).filter(|value| !value.is_empty());
    let loopback = addr
        .parse::<std::net::SocketAddr>()
        .is_ok_and(|address| address.ip().is_loopback());
    if !loopback && token.is_none() {
        return Err("CEDAR_DAEMON_TOKEN is required for a non-loopback CEDAR_DAEMON_BIND");
    }
    Ok((addr, token))
}

fn main() {
    let port = std::env::var("CEDAR_DAEMON_PORT").unwrap_or_else(|_| "50051".to_string());
    let bind = std::env::var("CEDAR_DAEMON_BIND").unwrap_or_else(|_| "127.0.0.1".to_string());
    let configured_token = std::env::var("CEDAR_DAEMON_TOKEN").ok();
    let (addr, token) = listener_config(&bind, &port, configured_token.as_deref())
        .unwrap_or_else(|message| {
            log_error(message);
            std::process::exit(1);
        });

    let server = match Server::http(&addr) {
        Ok(s) => s,
        Err(e) => {
            log_error(&format!("Failed to bind server on {}: {}", addr, e));
            std::process::exit(1);
        }
    };

    log_info(&format!("FidusGate Rust Cedar Policy Daemon successfully listening on http://{}", addr));
    log_info("Awaiting authorization payloads...");

    let authorizer = Authorizer::new();
    let json_header = Header::from_str("Content-Type: application/json").unwrap();

    for mut request in server.incoming_requests() {
        let path = request.url().to_string();
        let method = request.method().clone();

        match (&method, path.as_str()) {
            (&Method::Get, "/health") => {
                let policy_file = find_policy_file();
                let policy_file_str = policy_file.as_ref().map(|p| p.to_string_lossy().to_string());
                
                let loaded_policies_count = if let Some(p) = &policy_file {
                    fs::read_to_string(p)
                        .ok()
                        .and_then(|src| PolicySet::from_str(&src).ok())
                        .map(|set| set.policies().count())
                        .unwrap_or(0)
                } else {
                    0
                };

                let health = HealthResponse {
                    status: "healthy".to_string(),
                    policy_file: policy_file_str,
                    loaded_policies_count,
                };

                let json = serde_json::to_string(&health).unwrap();
                let response = Response::from_string(json)
                    .with_status_code(200)
                    .with_header(json_header.clone());
                let _ = request.respond(response);
            }
            (&Method::Post, "/authorize") => {
                if let Some(expected) = token {
                    let presented = request.headers().iter().find_map(|h| {
                        if h.field.as_str().as_str().eq_ignore_ascii_case("X-Cedar-Daemon-Token") {
                            Some(h.value.as_str())
                        } else {
                            None
                        }
                    });
                    if presented != Some(expected) {
                        log_error("Authorization handler rejected: missing or invalid daemon token");
                        let response = Response::from_string(r#"{"error":"Unauthorized"}"#)
                            .with_status_code(401)
                            .with_header(json_header.clone());
                        let _ = request.respond(response);
                        continue;
                    }
                }

                let mut body = String::new();
                if let Err(e) = request.as_reader().read_to_string(&mut body) {
                    log_error(&format!("Failed to read request stream body: {}", e));
                    let response = Response::from_string(r#"{"error":"Failed to read request body"}"#)
                        .with_status_code(400)
                        .with_header(json_header.clone());
                    let _ = request.respond(response);
                    continue;
                }

                let reply = authorization_reply(&body, &authorizer);
                let json = serde_json::to_string(&reply).unwrap();
                let response = Response::from_string(json)
                    .with_status_code(200)
                    .with_header(json_header.clone());
                let _ = request.respond(response);
            }
            _ => {
                let response = Response::from_string(r#"{"error":"Not Found"}"#)
                    .with_status_code(404)
                    .with_header(json_header.clone());
                let _ = request.respond(response);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loopback_works_locally_and_honors_configured_tokens() {
        for (bind, expected) in [
            ("localhost", "127.0.0.1:50051"),
            ("127.0.0.1", "127.0.0.1:50051"),
            ("127.0.0.2", "127.0.0.2:50051"),
            ("::1", "[::1]:50051"),
            ("[::1]", "[::1]:50051"),
        ] {
            let (addr, token) = listener_config(bind, "50051", None).unwrap();
            assert_eq!(addr, expected);
            assert_eq!(token, None);
            let (_, token) = listener_config(bind, "50051", Some("  fixture\n")).unwrap();
            assert_eq!(token, Some("fixture"));
        }
    }

    #[test]
    fn non_loopback_requires_a_nonblank_token_before_binding() {
        for bind in ["0.0.0.0", "::", "[::]", "192.0.2.1", "cedar-daemon", "localhost.example"] {
            for token in [None, Some(""), Some("  \t\r\n")] {
                assert!(listener_config(bind, "50051", token).is_err());
            }
            let (_, token) = listener_config(bind, "50051", Some("\tfixture ")).unwrap();
            assert_eq!(token, Some("fixture"));
        }
    }

    #[test]
    fn timestamp_is_rfc3339_utc() {
        let timestamp = log_timestamp();
        assert_eq!(timestamp.as_bytes().get(10), Some(&b'T'));
        assert!(timestamp.ends_with('Z'));
    }

    #[test]
    fn malformed_requests_stop_before_policy_evaluation() {
        let authorizer = Authorizer::new();
        for malformed in ["", "{", "null", "[]", "{}"] {
            let error = handle_authorize(malformed, &authorizer).unwrap_err();
            assert!(error.starts_with("Failed to parse request body as JSON"));
            let reply = authorization_reply(malformed, &authorizer);
            assert_eq!(reply.decision, "deny");
            assert!(!reply.diagnostics.errors.is_empty());
        }
    }

    fn gateway_request(tool: &str) -> Value {
        serde_json::json!({
            "principal": "fixture", "action": tool, "resource": tool,
            "context": {
                "path": "apps/example.ts", "commandLine": "",
                "quarantine": { "active": false },
                "devops": {
                    "pipeline_passed": false, "security_audited": false, "ham_drift_checked": false
                },
                "ibp": {
                    "cross_functional_synthesized": false, "budget_aligned": true,
                    "budget_exhaustion_percentage": 0
                },
                "plm": {
                    "active_requirement_id": "", "associated_tests_written": false,
                    "has_api_drift": false, "drift_verified": false, "release_version_updated": false,
                    "changelog_updated": false, "has_active_feedback": false, "feedback_aligned": false
                }
            }
        })
    }

    #[test]
    fn repository_policy_enforces_requirements_quarantine_and_subagent_budget() {
        let authorizer = Authorizer::new();
        let check = |request: &Value, expected: &str| {
            let reply = handle_authorize(&request.to_string(), &authorizer).unwrap();
            assert!(reply.diagnostics.errors.is_empty());
            assert_eq!(reply.decision, expected);
        };
        let mut read = gateway_request("read_file");
        check(&read, "allow");
        read["context"]["ibp"]["subagent_budget_aligned"] = Value::Bool(false);
        check(&read, "deny");

        let mut write = gateway_request("write_file");
        check(&write, "deny");
        write["context"]["plm"]["active_requirement_id"] = Value::String("REQ-1".into());
        check(&write, "allow");
        write["context"]["quarantine"]["active"] = Value::Bool(true);
        check(&write, "deny");
    }

    #[test]
    fn absent_or_invalid_context_returns_a_conclusive_denial() {
        let authorizer = Authorizer::new();
        let mut request = gateway_request("read_file");
        let mut wrong_type = request["context"].clone();
        wrong_type["plm"]["active_requirement_id"] = Value::Null;
        let mut missing_field = request["context"].clone();
        missing_field.as_object_mut().unwrap().remove("path");
        for context in [Value::Null, serde_json::json!({}), wrong_type, missing_field] {
            request["context"] = context;
            let reply = authorization_reply(&request.to_string(), &authorizer);
            assert_eq!(reply.decision, "deny");
            assert!(!reply.diagnostics.errors.is_empty());
        }
        request.as_object_mut().unwrap().remove("context");
        assert_eq!(authorization_reply(&request.to_string(), &authorizer).decision, "deny");
    }

    #[test]
    fn schema_parsing_preserves_json_support_and_rejects_invalid_policies() {
        let empty = PolicySet::new();
        assert!(validated_schema("{}", &empty).is_ok());
        assert!(validated_schema("{", &empty).is_err());
        let policies = PolicySet::from_str(
            "permit(principal, action, resource) when { context.unknown_flag };",
        )
        .unwrap();
        assert!(validated_schema("invalid", &policies).is_err());
        let src = fs::read_to_string(find_schema_file().unwrap()).unwrap();
        let error = validated_schema(&src, &policies).unwrap_err();
        assert!(error.contains("strict schema validation"));
    }
}
