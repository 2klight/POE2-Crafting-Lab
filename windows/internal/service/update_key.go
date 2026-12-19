package service

import (
	"crypto/ed25519"
	"encoding/base64"
)

// updatePublicKeyB64 is the PUBLIC half of the release signing key (cmd/pcl-release keygen). Only latest.json files
// signed with the matching private key — kept by the publisher, never shipped — are accepted by the updater.
const updatePublicKeyB64 = "6oI3+cQY3savxgxG8y1WcidXxj+Na3jksaAykgjvtKw="

// UpdatePublicKey returns the built-in release key.
func UpdatePublicKey() ed25519.PublicKey {
	b, err := base64.StdEncoding.DecodeString(updatePublicKeyB64)
	if err != nil || len(b) != ed25519.PublicKeySize {
		return nil
	}
	return ed25519.PublicKey(b)
}
