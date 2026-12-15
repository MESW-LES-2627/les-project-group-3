import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { Pool } from "pg";

import {
  BackendEmailSender,
  deliverEmail,
  type EmailSender,
} from "./email-sender";
import {
  buildPasswordResetEmail,
  RESET_TOKEN_TTL_SECONDS,
} from "./password-reset";

export type CreateAuthOptions = {
  readonly database: Pool;
  readonly baseURL?: string;
  readonly secret?: string;
  readonly emailSender: EmailSender;
  readonly resetPasswordTokenExpiresIn?: number;
  readonly extraPlugins?: BetterAuthPlugin[];
  readonly isUserSuspended?: (userId: string) => Promise<boolean>;
};

export function createAuth({
  database,
  baseURL,
  secret,
  emailSender,
  resetPasswordTokenExpiresIn = RESET_TOKEN_TTL_SECONDS,
  extraPlugins = [],
  isUserSuspended,
}: CreateAuthOptions) {
  return betterAuth({
    baseURL,
    secret,
    database,
    databaseHooks: isUserSuspended
      ? {
          session: {
            create: {
              before: async (session) => {
                if (await isUserSuspended(session.userId)) {
                  throw new APIError("FORBIDDEN", {
                    message: "This account has been suspended.",
                  });
                }
              },
            },
          },
        }
      : undefined,
    emailAndPassword: {
      enabled: true,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn,
      async sendResetPassword({ user, url }) {
        const message = buildPasswordResetEmail({
          to: user.email,
          name: user.name,
          url,
          expiresInSeconds: resetPasswordTokenExpiresIn,
        });
        await deliverEmail(emailSender, message);
      },
    },
    // Real UUID ids, so the JWT `sub` can be the primary key of patas.users.
    advanced: { database: { generateId: "uuid" } },
    plugins: [
      jwt({
        jwt: {
          // Only identity goes in the token. Authority (e.g. admin) is never a claim.
          definePayload: ({ user }) => ({ email: user.email, name: user.name }),
        },
      }),
      ...extraPlugins,
    ],
  });
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Better-Auth tables live in their own schema, isolated from the domain's `patas`.
  options: "-c search_path=patas_auth",
});

const backendUrl =
  process.env.BACKEND_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:8000";

async function isDomainUserSuspended(userId: string): Promise<boolean> {
  const result = await pool.query<{ is_suspended: boolean }>(
    "SELECT is_suspended FROM patas.users WHERE id = $1",
    [userId],
  );
  return result.rows[0]?.is_suspended === true;
}

export const auth = createAuth({
  database: pool,
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  emailSender: new BackendEmailSender({
    backendUrl,
    secret: process.env.INTERNAL_EMAIL_SECRET ?? "",
  }),
  isUserSuspended: isDomainUserSuspended,
  extraPlugins: [nextCookies()], // must stay the last plugin
});
