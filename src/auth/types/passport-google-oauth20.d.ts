declare module 'passport-google-oauth20' {
  import { Strategy as PassportStrategy } from 'passport-strategy';

  export interface Profile {
    id: string;
    displayName: string;
    name?: {
      familyName?: string;
      givenName?: string;
    };
    emails?: Array<{ value: string }>;
    photos?: Array<{ value: string }>;
    _json: {
      email?: string;
      name?: string;
      picture?: string;
    };
  }

  export type VerifyCallback = (
    error: Error | null,
    user?: Express.User | false | null,
  ) => void;

  export interface StrategyOptions {
    clientID: string;
    clientSecret: string;
    callbackURL: string;
    scope?: string[];
  }

  export class Strategy extends PassportStrategy {
    constructor(
      options: StrategyOptions,
      verify: (
        accessToken: string,
        refreshToken: string,
        profile: Profile,
        done: VerifyCallback,
      ) => void,
    );
  }
}
