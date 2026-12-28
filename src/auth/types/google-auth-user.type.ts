export interface GoogleAuthUser {
  id: string;
  email: string;
  role: string;
  positions: Array<{ name: string }>;
}
