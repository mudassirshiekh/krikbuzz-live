// Verifies Google Identity Services ID tokens (signature, audience, issuer, expiry).
import { OAuth2Client } from 'google-auth-library';

export function createGoogleVerifier({ clientId, client = new OAuth2Client() }) {
  return async (credential) => (await client.verifyIdToken({ idToken: credential, audience: clientId })).getPayload();
}
