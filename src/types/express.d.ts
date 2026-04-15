declare namespace Express {
  interface UserPayload {
    id: number;
    email: string;
    role: 'admin' | 'team_owner';
  }

  interface Request {
    user?: UserPayload;
  }
}
