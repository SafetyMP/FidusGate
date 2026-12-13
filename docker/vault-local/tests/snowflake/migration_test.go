package snowflake

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"database/sql"
	"database/sql/driver"
	"encoding/pem"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/hashicorp/vault/sdk/database/dbplugin/v5"
	sf "github.com/snowflakedb/gosnowflake/v2"
	"github.com/stretchr/testify/require"
)

func TestMigrationParameters(t *testing.T) {
	const prefix = "unit:dummy@fixture.snowflakecomputing.com/db"
	for _, tt := range []struct {
		name, query string
		disabled    bool
		telemetry   string
	}{
		{"default", "", false, ""},
		{"legacy enabled", "?insecureMode=false", false, ""},
		{"legacy disabled", "?insecureMode=true", true, ""},
		{"legacy encoded bool", "?insecureMode=%30", false, ""},
		{"modern", "?disableOCSPChecks=false", false, ""},
		{"both same", "?insecureMode=true&disableOCSPChecks=true", true, ""},
		{"legacy telemetry", "?disableTelemetry=true", false, "false"},
		{"explicit telemetry", "?disableTelemetry=false&client_telemetry_enabled=true", false, "true"},
		{"strict", "?insecureMode=false&ocspFailOpen=false", false, ""},
	} {
		t.Run(tt.name, func(t *testing.T) {
			dsn, err := driverV2URL(prefix + tt.query)
			require.NoError(t, err)
			cfg, err := sf.ParseDSN(dsn)
			require.NoError(t, err)
			require.Equal(t, tt.disabled, cfg.DisableOCSPChecks)
			if tt.name == "strict" {
				require.Equal(t, sf.OCSPFailOpenFalse, cfg.OCSPFailOpen)
			} else {
				require.Equal(t, sf.OCSPFailOpenTrue, cfg.OCSPFailOpen)
			}
			if tt.telemetry != "" {
				require.Contains(t, cfg.Params, "CLIENT_TELEMETRY_ENABLED")
				require.Equal(t, tt.telemetry, *cfg.Params["CLIENT_TELEMETRY_ENABLED"])
			}
		})
	}
	for _, q := range []string{"insecureMode=true&disableOCSPChecks=false", "insecureMode=false&disableOCSPChecks=true", "insecureMode=true&ocspFailOpen=false", "ocspFailOpen=false&ocspFailOpen=true", "disableTelemetry=true&client_telemetry_enabled=true", "insecureMode=not-bool", "insecureMode=%xx", "InsecureMode=true", "%69nsecureMode=true", "disable%4FCSPChecks=true", "insecureMode=true&disableOcspChecks=false", "disableTelemetry=true&%43LIENT_TELEMETRY_ENABLED=true"} {
		_, err := driverV2URL(prefix + "?" + q)
		require.Error(t, err, q)
		require.NotContains(t, err.Error(), "dummy")
	}
	dsn, err := driverV2URL(prefix + "?warehouse=WH%2B1&insecureMode=false&role=read%20only")
	require.NoError(t, err)
	require.Equal(t, prefix+"?warehouse=WH%2B1&role=read%20only&disableOCSPChecks=false", dsn)
}

func TestMigrationConnectionModes(t *testing.T) {
	for _, method := range []string{"password", "keypair"} {
		t.Run(method, func(t *testing.T) {
			config := map[string]any{"connection_url": "fixture.snowflakecomputing.com/db?insecureMode=false&ocspFailOpen=false", "username": "unit"}
			if method == "password" {
				config["connection_url"] = "{{username}}:{{password}}@fixture.snowflakecomputing.com/db?insecureMode=false&ocspFailOpen=false"
				config["password"] = "synthetic-value"
			} else {
				priv, err := rsa.GenerateKey(rand.Reader, 2048)
				require.NoError(t, err)
				raw, err := x509.MarshalPKCS8PrivateKey(priv)
				require.NoError(t, err)
				key := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: raw})
				config["private_key"] = key
			}
			original := config["connection_url"]
			s := new()
			response, err := s.Initialize(context.Background(), dbplugin.InitializeRequest{Config: config, VerifyConnection: true})
			require.NoError(t, err)
			require.Equal(t, original, response.Config["connection_url"])
			require.Contains(t, s.ConnectionURL, "disableOCSPChecks=false")
			require.NotNil(t, s.snowflakeDB)
			require.IsType(t, sf.SnowflakeDriver{}, s.snowflakeDB.Driver())
			require.Equal(t, 4, s.snowflakeDB.Stats().MaxOpenConnections)
			require.NoError(t, s.snowflakeDB.Close())
		})
	}
}

type fixtureDriver struct {
	sent               []string
	commits, rollbacks int
	fail               bool
}

func (d *fixtureDriver) Connect(context.Context) (driver.Conn, error) { return d, nil }
func (d *fixtureDriver) Driver() driver.Driver                        { return d }
func (d *fixtureDriver) Open(string) (driver.Conn, error)             { return d, nil }
func (d *fixtureDriver) Prepare(string) (driver.Stmt, error) {
	return nil, errors.New("unexpected prepare")
}
func (d *fixtureDriver) Close() error              { return nil }
func (d *fixtureDriver) Begin() (driver.Tx, error) { return d, nil }
func (d *fixtureDriver) Commit() error             { d.commits++; return nil }
func (d *fixtureDriver) Rollback() error           { d.rollbacks++; return nil }
func (d *fixtureDriver) ExecContext(_ context.Context, q string, _ []driver.NamedValue) (driver.Result, error) {
	if d.fail {
		return nil, errors.New("synthetic failure")
	}
	d.sent = append(d.sent, q)
	return driver.RowsAffected(1), nil
}
func TestMigrationLifecycle(t *testing.T) {
	ctx := context.Background()
	for _, kind := range []dbplugin.CredentialType{dbplugin.CredentialTypePassword, dbplugin.CredentialTypeRSAPrivateKey} {
		t.Run(kind.String(), func(t *testing.T) {
			s := new()
			cfg := map[string]any{"connection_url": "fixture.snowflakecomputing.com/db", "username_template": "synthetic_user"}
			_, err := s.Initialize(ctx, dbplugin.InitializeRequest{Config: cfg})
			require.NoError(t, err)
			d := &fixtureDriver{}
			s.snowflakeDB = sql.OpenDB(d)
			defer s.snowflakeDB.Close()
			req := dbplugin.NewUserRequest{CredentialType: kind, Expiration: time.Now().Add(48 * time.Hour), Password: "synthetic-password", PublicKey: []byte("synthetic-public")}
			req.Statements.Commands = []string{"create {{username}} {{expiration}} {{password}}"}
			if kind == dbplugin.CredentialTypeRSAPrivateKey {
				req.Statements.Commands = []string{"create {{username}} {{expiration}} {{public_key}}"}
			}
			created, err := s.NewUser(ctx, req)
			require.NoError(t, err)
			require.Equal(t, "synthetic_user", created.Username)
			update := dbplugin.UpdateUserRequest{CredentialType: kind, Username: created.Username, Expiration: &dbplugin.ChangeExpiration{NewExpiration: time.Now().Add(72 * time.Hour)}}
			if kind == dbplugin.CredentialTypePassword {
				update.Password = &dbplugin.ChangePassword{NewPassword: "synthetic-rotation"}
			} else {
				update.PublicKey = &dbplugin.ChangePublicKey{NewPublicKey: []byte("synthetic-rotation")}
			}
			_, err = s.UpdateUser(ctx, update)
			require.NoError(t, err)
			_, err = s.DeleteUser(ctx, dbplugin.DeleteUserRequest{Username: created.Username})
			require.NoError(t, err)
			require.Len(t, d.sent, 4)
			require.Contains(t, d.sent[0], "synthetic_user")
			require.Contains(t, d.sent[1], "synthetic-rotation")
			require.Contains(t, d.sent[3], "drop user")
			require.NotContains(t, strings.Join(d.sent, " "), "{{")
			require.Equal(t, 3, d.commits)
			d.fail = true
			_, err = s.UpdateUser(ctx, update)
			require.Error(t, err)
			require.Equal(t, 1, d.rollbacks)
		})
	}
}

// v2 recognizes an explicit process-level setting. In fail-closed mode the
// driver must ignore it and preserve certificate revocation checks.
func TestMigrationStrictRevocation(t *testing.T) {
	t.Setenv("SF_DISABLE_OCSP_CHECKS", "true")
	raw, err := driverV2URL("unit:dummy@fixture.snowflakecomputing.com/db?insecureMode=false&ocspFailOpen=false")
	require.NoError(t, err)
	cfg, err := sf.ParseDSN(raw)
	require.NoError(t, err)
	require.Equal(t, sf.OCSPFailOpenFalse, cfg.OCSPFailOpen)
	require.False(t, cfg.DisableOCSPChecks)
}
