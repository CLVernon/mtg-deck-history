import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/browser';

/** Browser passkeys through WebAuthn. The native build has a stub in passkey.ts. */
export function passkeysSupported(): boolean {
  return browserSupportsWebAuthn();
}

export async function createPasskey(options: PublicKeyCredentialCreationOptionsJSON): Promise<RegistrationResponseJSON> {
  try {
    return await startRegistration({ optionsJSON: options });
  } catch (e) {
    throw friendly(e, 'create');
  }
}

export async function usePasskey(options: PublicKeyCredentialRequestOptionsJSON): Promise<AuthenticationResponseJSON> {
  try {
    return await startAuthentication({ optionsJSON: options });
  } catch (e) {
    throw friendly(e, 'use');
  }
}

export class PasskeyCancelled extends Error {
  constructor() {
    super('Passkey prompt was cancelled.');
    this.name = 'PasskeyCancelled';
  }
}

function friendly(e: unknown, action: 'create' | 'use'): Error {
  if (e instanceof WebAuthnError) {
    switch (e.code) {
      case 'ERROR_CEREMONY_ABORTED':
        return new PasskeyCancelled();
      case 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED':
        return new Error('This device already holds a passkey for the account.');
      case 'ERROR_AUTHENTICATOR_MISSING_DISCOVERABLE_CREDENTIAL_SUPPORT':
        return new Error('This authenticator cannot store passkeys. Use the phone, computer or security key that can.');
      case 'ERROR_INVALID_DOMAIN':
      case 'ERROR_INVALID_RP_ID':
        return new Error('Passkeys only work from the app’s own address over HTTPS.');
    }
    // NotAllowedError without a known cause: the prompt was dismissed or timed out.
    if (e.name === 'NotAllowedError') return new PasskeyCancelled();
    return new Error(`Could not ${action} the passkey: ${e.message}`);
  }
  if (e instanceof Error && e.name === 'NotAllowedError') return new PasskeyCancelled();
  return e instanceof Error ? e : new Error(String(e));
}
