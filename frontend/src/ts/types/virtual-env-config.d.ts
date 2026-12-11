export type EnvConfig = {
  backendUrl: string;
  isDevelopment: boolean;
  clientVersion: string;
  recaptchaSiteKey: string;
  quickLoginEmail: string | undefined;
  quickLoginPassword: string | undefined;
  forceTribe: boolean;
  // off on tribedev: it signs in to live firebase and talks to the live api
  resultSaving: boolean;
};

declare module "virtual:env-config" {
  export const envConfig: EnvConfig;
}
