use std::str::FromStr;
use wasm_bindgen::prelude::*;
use cedar_policy::{Authorizer, Context, Request, PolicySet, Entities};
use serde_json::Value;

#[wasm_bindgen]
pub fn is_authorized(
    principal: &str,
    action: &str,
    resource: &str,
    context_json: &str,
    policy_text: &str,
) -> bool {
    let principal_entity = match principal.parse() {
        Ok(e) => e,
        Err(_) => return false,
    };
    let action_entity = match action.parse() {
        Ok(e) => e,
        Err(_) => return false,
    };
    let resource_entity = match resource.parse() {
        Ok(e) => e,
        Err(_) => return false,
    };

    let context_val: Value = match serde_json::from_str(context_json) {
        Ok(v) => v,
        Err(_) => return false,
    };
    let context = match Context::from_json_value(context_val, None) {
        Ok(c) => c,
        Err(_) => return false,
    };

    let request = match Request::new(
        Some(principal_entity),
        Some(action_entity),
        Some(resource_entity),
        context,
        None,
    ) {
        Ok(request) => request,
        Err(_) => return false,
    };

    let policies = match PolicySet::from_str(policy_text) {
        Ok(p) => p,
        Err(_) => return false,
    };

    let authorizer = Authorizer::new();
    let answer = authorizer.is_authorized(&request, &policies, &Entities::empty());

    if answer.diagnostics().errors().next().is_some() {
        return false;
    }
    answer.decision() == cedar_policy::Decision::Allow
}

#[cfg(test)]
mod tests {
    use super::*;

    fn evaluate(context: &str, policy: &str) -> bool {
        is_authorized(
            r#"User::"alice""#,
            r#"Action::"read""#,
            r#"Tool::"report""#,
            context,
            policy,
        )
    }

    #[test]
    fn malformed_context_cannot_become_an_empty_record() {
        let permit = "permit(principal, action, resource);";
        assert!(evaluate("{}", permit));
        for invalid in ["", "{", "null", "[]", "true"] {
            assert!(!evaluate(invalid, permit));
        }
    }

    #[test]
    fn invalid_or_failing_policy_denies() {
        assert!(!evaluate("{}", "invalid policy"));
        assert!(!evaluate("{}", "permit(principal, action, resource); forbid(principal, action, resource) when { context.missing };"));
    }
}
