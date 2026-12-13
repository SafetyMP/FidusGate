package compat

import (
	"context"
	"fmt"
	"github.com/okta/okta-sdk-golang/v6/okta"
	"io"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"
)

const host = "unit.example.invalid"
const base = "https://" + host
const fake = "synthetic"

type mock func(*http.Request) (*http.Response, error)

func (f mock) RoundTrip(r *http.Request) (*http.Response, error) {
	if r.URL.Host != host || r.URL.Scheme != "https" || r.Header.Get("Authorization") != "SSWS "+fake {
		return nil, fmt.Errorf("unexpected host, protocol or credentials")
	}
	return f(r)
}
func stub(t *testing.T, f mock) {
	orig := http.DefaultTransport
	http.DefaultTransport = f
	t.Cleanup(func() { http.DefaultTransport = orig })
}
func jsonReply(r *http.Request, status int, json string) *http.Response {
	return &http.Response{Request: r, StatusCode: status, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(json))}
}
func configForTest(t *testing.T) *okta.Configuration {
	cfg, err := okta.NewConfiguration(okta.WithToken(fake), okta.WithOrgUrl(base), okta.WithCache(false))
	if err != nil {
		t.Fatal(err)
	}
	return cfg
}
func TestMFA(t *testing.T) {
	for _, tc := range []struct {
		name, first, want string
		polls             int
	}{
		{"accepted", `{"factorResult":"SUCCESS"}`, "", 1},
		{"waiting", `{"factorResult":"WAITING"}`, "", 2},
		{"numberMatching", `{"factorResult":"WAITING (with number matching challenge)"}`, "", 2},
		{"rejected", `{"factorResult":"REJECTED"}`, "rejected", 1},
		{"timeout", `{"factorResult":"TIMEOUT"}`, "timed out", 1},
		{"unknown", `{"factorResult":"UNKNOWN"}`, "deny", 1},
		{"missing", `{}`, "deny", 1},
		{"null", `null`, "deny", 1},
		{"wrongType", `{"factorResult":1}`, "deny", 1},
		{"canceled", `{"factorResult":"WAITING"}`, "canceled", 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
			defer cancel()
			polls := 0
			stub(t, func(r *http.Request) (*http.Response, error) {
				switch r.Method + " " + r.URL.Path {
				case "GET /api/v1/users":
					if r.URL.Query().Get("filter") != `profile.login eq "test"` {
						t.Fatal("unexpected filter")
					}
					return jsonReply(r, 200, `[{"id":"user1"}]`), nil
				case "GET /api/v1/users/user1/factors":
					return jsonReply(r, 200, `[{"id":"push1","factorType":"push","provider":"OKTA"}]`), nil
				case "POST /api/v1/users/user1/factors/push1/verify":
					return jsonReply(r, 200, `{"factorResult":"WAITING","_links":{"poll":{"href":"https://unit.example.invalid/api/v1/users/user1/factors/push1/transactions/tx1"}}}`), nil
				case "GET /api/v1/users/user1/factors/push1/transactions/tx1":
					polls++
					if tc.name == "canceled" {
						cancel()
					}
					if polls == 1 {
						return jsonReply(r, 200, tc.first), nil
					}
					return jsonReply(r, 200, `{"factorResult":"SUCCESS"}`), nil
				}
				return nil, fmt.Errorf("unexpected %s %s", r.Method, r.URL)
			})
			err := (&Core{}).validateOkta(ctx, &config{OrgName: "unit", BaseURL: "example.invalid", APIToken: fake}, "test")
			if polls != tc.polls || (err == nil) != (tc.want == "") || (err != nil && tc.want != "deny" && !strings.Contains(err.Error(), tc.want)) {
				t.Fatalf("polls=%d err=%v", polls, err)
			}
		})
	}
}
func TestGroups(t *testing.T) {
	for _, tc := range []struct {
		name, page string
		status     int
		valid      bool
	}{
		{"userAndAD", `[{"profile":{"name":"beta","samAccountName":"ad"}}]`, 200, true},
		{"empty", `[]`, 200, true},
		{"nullPage", `null`, 200, false},
		{"missing", `[{}]`, 200, false},
		{"missingName", `[{"profile":{"description":"unnamed"}}]`, 200, false},
		{"badJSON", `[`, 200, false},
		{"forbidden", `{"errorCode":"E0000006","errorSummary":"denied"}`, 403, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			stub(t, func(r *http.Request) (*http.Response, error) {
				calls++
				if r.Method != "GET" || r.URL.Path != "/api/v1/users/user1/groups" {
					t.Fatalf("unexpected lookup %s", r.URL)
				}
				if calls == 1 {
					resp := jsonReply(r, 200, `[{"profile":{"name":"alpha"}}]`)
					resp.Header.Set("Link", `<https://unit.example.invalid/api/v1/users/user1/groups?after=p2>; rel="next"`)
					return resp, nil
				}
				if calls != 2 || r.URL.Query().Get("after") != "p2" {
					t.Fatalf("unexpected page %s", r.URL)
				}
				return jsonReply(r, tc.status, tc.page), nil
			})
			groups, err := (&backend{}).getOktaGroups(context.Background(), okta.NewAPIClient(configForTest(t)), &okta.User{Id: okta.PtrString("user1")})
			if calls != 2 || (err == nil) != tc.valid || (err != nil && groups != nil) {
				t.Fatalf("calls=%d groups=%v err=%v", calls, groups, err)
			}
			if tc.valid {
				want := []string{"alpha", "beta"}
				if tc.name == "empty" {
					want = want[:1]
				}
				if !reflect.DeepEqual(groups, want) {
					t.Fatalf("groups=%v", groups)
				}
			}
		})
	}
}
func TestSSWS(t *testing.T) {
	shim := &oktaShimNew{cfg: configForTest(t)}
	req, err := shim.NewRequest("POST", "authn", map[string]string{"username": "test"})
	if err != nil || req.URL.String() != base+"/api/v1/authn" || req.Header.Get("Authorization") != "SSWS "+fake {
		t.Fatal("unexpected authorization mode")
	}
	shim.cfg.Okta.Client.AuthorizationMode = "unknown"
	if _, err := shim.NewRequest("POST", "authn", nil); err == nil {
		t.Fatal("accepted unsupported auth mode")
	}
}
func TestMissingUser(t *testing.T) {
	calls := 0
	stub(t, func(r *http.Request) (*http.Response, error) {
		calls++
		return jsonReply(r, 200, `[{"profile":{"name":"never"}}]`), nil
	})
	groups, err := (&backend{}).getOktaGroups(context.Background(), okta.NewAPIClient(configForTest(t)), &okta.User{})
	if calls != 0 || err == nil || groups != nil {
		t.Fatalf("calls=%d groups=%v err=%v", calls, groups, err)
	}
}
func TestFirstPage(t *testing.T) {
	for _, tc := range []struct {
		name, body string
		valid      bool
	}{
		{"emptyList", `[]`, true},
		{"missingList", `null`, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			stub(t, func(r *http.Request) (*http.Response, error) { return jsonReply(r, 200, tc.body), nil })
			groups, err := (&backend{}).getOktaGroups(context.Background(), okta.NewAPIClient(configForTest(t)), &okta.User{Id: okta.PtrString("user1")})
			if (err == nil) != tc.valid || len(groups) != 0 {
				t.Fatalf("groups=%v err=%v", groups, err)
			}
		})
	}
}
