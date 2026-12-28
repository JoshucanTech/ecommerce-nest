import type { UserRole } from '@prisma/client';

// Shape returned by JwtStrategy.validate() and injected via @CurrentUser()
export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  vendorId?: string;
}
