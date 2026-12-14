import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';

/**
 * Native builds: passkeys are not wired up yet (the web app is what ships).
 * passkey.web.ts is the real implementation; Metro picks it on web.
 */
export function passkeysSupported(): boolean {
  return false;
}

export async function createPasskey(_options: PublicKeyCredentialCreationOptionsJSON): Promise<RegistrationResponseJSON> {
  throw new Error('Passkeys are only available in the web app for now. Sign in here with a link code from a device that is already signed in.');
}

export async function usePasskey(_options: PublicKeyCredentialRequestOptionsJSON): Promise<AuthenticationResponseJSON> {
  throw new Error('Passkeys are only available in the web app for now. Sign in here with a link code from a device that is already signed in.');
}

export class PasskeyCancelled extends Error {
  constructor() {
    super('Passkey prompt was cancelled.');
    this.name = 'PasskeyCancelled';
  }
}
