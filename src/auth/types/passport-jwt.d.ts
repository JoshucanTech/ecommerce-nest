declare module 'passport-jwt' {
  import type { Request } from 'express';
  import { Strategy as PassportStrategy } from 'passport-strategy';

  export interface StrategyOptions {
    jwtFromRequest: (request: Request) => string | null;
    secretOrKey: string;
    ignoreExpiration?: boolean;
  }

  export type VerifyCallback = (
    error: Error | null,
    user?: unknown,
  ) => void;

  export class Strategy extends PassportStrategy {
    constructor(
      options: StrategyOptions,
      verify: (payload: unknown, done: VerifyCallback) => void,
    );
  }

  export const ExtractJwt: {
    fromAuthHeaderAsBearerToken(): (request: Request) => string | null;
  };
}
