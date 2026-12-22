package config

import (
	"errors"
	"fmt"
	"net/netip"
	"regexp"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/apppush"
)

const relaySecretMin = 32

var appleIDRe = regexp.MustCompile(`^[A-Z0-9]{10}$`)

// Relay is what yuva push-relay reads. APNs and FCM are nil when they are not set; one of them is.
type Relay struct {
	ListenAddr     string
	ClientIPHeader string
	TrustedProxies []netip.Prefix
	Secret         []byte
	Blocked        []uuid.UUID
	APNs           *apppush.APNs
	FCM            *apppush.ServiceAccount
}

func LoadRelay() (Relay, error) {
	c := Relay{
		ListenAddr:     env("YUVA_LISTEN_ADDR", ":8080"),
		ClientIPHeader: env("YUVA_CLIENT_IP_HEADER", ""),
		Secret:         []byte(env("YUVA_RELAY_SECRET", "")),
	}
	var err error
	if c.TrustedProxies, err = trustedProxies(); err != nil {
		return c, err
	}
	if len(c.Secret) < relaySecretMin {
		return c, fmt.Errorf("YUVA_RELAY_SECRET is required: at least %d random characters (openssl rand -base64 32)", relaySecretMin)
	}
	for _, v := range list(env("YUVA_RELAY_BLOCKED", "")) {
		id, err := uuid.Parse(v)
		if err != nil {
			return c, fmt.Errorf("YUVA_RELAY_BLOCKED: %q is not a server id", v)
		}
		c.Blocked = append(c.Blocked, id)
	}
	if c.APNs, err = relayAPNs(); err != nil {
		return c, err
	}
	if v := env("YUVA_RELAY_FCM_SERVICE_ACCOUNT", ""); v != "" {
		if c.FCM, err = apppush.ParseServiceAccount([]byte(v)); err != nil {
			return c, fmt.Errorf("YUVA_RELAY_FCM_SERVICE_ACCOUNT must be a service account's JSON key file: %w", err)
		}
		if c.FCM.ProjectID == "" {
			return c, errors.New("YUVA_RELAY_FCM_SERVICE_ACCOUNT has no project_id")
		}
	}
	if c.APNs == nil && c.FCM == nil {
		return c, errors.New("a push relay needs the YUVA_RELAY_APNS_* variables, YUVA_RELAY_FCM_SERVICE_ACCOUNT or both")
	}
	return c, nil
}

func relayAPNs() (*apppush.APNs, error) {
	key, keyID := env("YUVA_RELAY_APNS_KEY", ""), env("YUVA_RELAY_APNS_KEY_ID", "")
	teamID, bundleID := env("YUVA_RELAY_APNS_TEAM_ID", ""), env("YUVA_RELAY_APNS_BUNDLE_ID", "")
	switch countSet(key, keyID, teamID, bundleID) {
	case 0:
		return nil, nil
	case 4:
	default:
		return nil, errors.New("set YUVA_RELAY_APNS_KEY, YUVA_RELAY_APNS_KEY_ID, YUVA_RELAY_APNS_TEAM_ID and YUVA_RELAY_APNS_BUNDLE_ID together, or none of them")
	}
	k, err := apppush.ParseAPNsKey(key)
	if err != nil {
		return nil, fmt.Errorf("YUVA_RELAY_APNS_KEY must be the .p8 file's text: %w", err)
	}
	if !appleIDRe.MatchString(keyID) {
		return nil, errors.New("YUVA_RELAY_APNS_KEY_ID must be 10 capital letters and digits")
	}
	if !appleIDRe.MatchString(teamID) {
		return nil, errors.New("YUVA_RELAY_APNS_TEAM_ID must be 10 capital letters and digits")
	}
	return &apppush.APNs{KeyID: keyID, TeamID: teamID, BundleID: bundleID, Key: k}, nil
}
