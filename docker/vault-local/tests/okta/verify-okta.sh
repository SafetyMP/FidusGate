#!/bin/sh
# Run in the patched Vault module with the build network disabled.
# This extracts the actual functions and provides minimal type shells to skip unrelated Vault test dependencies.
set -eu
export GOPROXY=off GOWORK=off GOTOOLCHAIN=local
src=${1:-.}
fixture=$(dirname "$0")/compat_test.go
work=$(mktemp -d "${TMPDIR:-/tmp}/okta-verify.XXXXXXXX")
cp "$fixture" "$work/compat_test.go"
cat > "$work/logic.go" <<'GO'
package compat
import (
 "context"
 "fmt"
 "net/url"
 "regexp"
 "strings"
 "time"
 "github.com/mitchellh/mapstructure"
 "github.com/okta/okta-sdk-golang/v6/okta"
)
type Core struct{}
type config struct { Name, OrgName, BaseURL, APIToken string; PrimaryEmail bool }
func (c *config) GetOktaConfig() *config { return c }
type backend struct{}
func (b *backend) Logger() *backend {return b}
func (b *backend) IsDebug() bool {return false}
func (b *backend) Debug(...interface{}) {}
GO
sed -n '/^func (c \*Core) validateOkta(/,/^}/p' "$src/vault/login_mfa.go" | sed 's/\*mfa\.Config/\*config/' >> "$work/logic.go"
sed -n '/^func (b \*backend) getOktaGroups(/,/^}/p' "$src/builtin/credential/okta/backend.go" >> "$work/logic.go"
cat > "$work/shim.go" <<'GO'
package compat
import (
 "bytes"
 "context"
 "encoding/json"
 "fmt"
 "io"
 "net/http"
 "strings"
 oktanew "github.com/okta/okta-sdk-golang/v6/okta"
 gocache "github.com/patrickmn/go-cache"
)
GO
sed -n '/^type oktaShimNew struct {/,/^func (new \*oktaShimNew) Do(/{ /^func (new \*oktaShimNew) Do(/!p; }' "$src/builtin/credential/okta/path_config.go" >> "$work/shim.go"
go test -mod=readonly -count=1 -timeout=30s -v "$work/logic.go" "$work/shim.go" "$work/compat_test.go"
