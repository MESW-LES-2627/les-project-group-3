import {
  type AuthContext,
  betterAuth,
  type BetterAuthPlugin,
} from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { Pool } from "pg";

import { ChosenUsernames } from "./chosen-username";
import { UsedConfirmationLinkGuard } from "./confirmation-link-guard";
import {
  BackendEmailSender,
  deliverEmail,
  type EmailSender,
} from "./email-sender";
import {
  buildConfirmationEmail,
  CONFIRM_TOKEN_TTL_SECONDS,
  toConfirmationLink,
  usernameInCallback,
} from "./email-verification";
import {
  buildPasswordResetEmail,
  RESET_TOKEN_TTL_SECONDS,
} from "./password-reset";
import {
  passwordResetRateLimitFromEnv,
  type PasswordResetRateLimit,
} from "./rate-limit";
import { type Accounts, SignUpTakeover } from "./sign-up-takeover";

export type CreateAuthOptions = {
  readonly database: Pool;
  readonly baseURL?: string;
  readonly secret?: string;
  readonly emailSender: EmailSender;
  readonly resetPasswordTokenExpiresIn?: number;
  readonly confirmEmailTokenExpiresIn?: number;
  readonly passwordResetRateLimit?: PasswordResetRateLimit;
  readonly extraPlugins?: BetterAuthPlugin[];
  readonly isUserSuspended?: (userId: string) => Promise<boolean>;
};

export function createAuth({
  database,
  baseURL,
  secret,
  emailSender,
  resetPasswordTokenExpiresIn = RESET_TOKEN_TTL_SECONDS,
  confirmEmailTokenExpiresIn = CONFIRM_TOKEN_TTL_SECONDS,
  passwordResetRateLimit,
  extraPlugins = [],
  isUserSuspended,
}: CreateAuthOptions) {
  return betterAuth({
    baseURL,
    secret,
    database,
    rateLimit: passwordResetRateLimit
      ? {
          enabled: true,
          storage: "memory",
          customRules: {
            "/request-password-reset": {
              window: passwordResetRateLimit.windowSeconds,
              max: passwordResetRateLimit.max,
            },
          },
        }
      : undefined,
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
      // US-45 (ADR 0051): no session until the address is confirmed. Signing up with
      // an address that has a confirmed account answers like a new one and sends
      // nothing.
      requireEmailVerification: true,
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
    emailVerification: {
      sendOnSignUp: true,
      // A blocked sign-in sends a fresh link, so a lost or expired one is replaced.
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: confirmEmailTokenExpiresIn,
      async sendVerificationEmail({ user, url }) {
        const message = buildConfirmationEmail({
          to: user.email,
          name: user.name,
          url: toConfirmationLink(url),
          expiresInSeconds: confirmEmailTokenExpiresIn,
        });
        await deliverEmail(emailSender, message);
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // An address nobody has confirmed goes to the newest sign-up, which also
        // leaves the username it chose waiting for the confirmed account.
        if (ctx.path === "/sign-up/email") {
          const { email, callbackURL } = (ctx.body ?? {}) as Record<string, unknown>;
          if (typeof email === "string") {
            const takeover = new SignUpTakeover(
              accountsOf(ctx.context),
              new ChosenUsernames(ctx.context.internalAdapter),
            );
            await takeover.prepare(email.toLowerCase(), usernameInCallback(callbackURL));
          }
          return;
        }
        // A link that was already used is refused rather than passed on as a success.
        if (ctx.path === "/verify-email") {
          const guard = new UsedConfirmationLinkGuard(ctx.context.secret, {
            async isConfirmed(email) {
              const found = await ctx.context.internalAdapter.findUserByEmail(email);
              return found?.user.emailVerified === true;
            },
          });
          const target = await guard.redirectFor(ctx.query);
          if (target) {
            throw ctx.redirect(target);
          }
        }
      }),
      // US-36: a suspended account's session reads as signed out.
      after: isUserSuspended
        ? createAuthMiddleware(async (ctx) => {
            if (ctx.path !== "/get-session") {
              return;
            }
            const returned = ctx.context.returned;
            if (
              typeof returned === "object" &&
              returned !== null &&
              "user" in returned &&
              typeof returned.user === "object" &&
              returned.user !== null &&
              "id" in returned.user &&
              typeof returned.user.id === "string" &&
              (await isUserSuspended(returned.user.id))
            ) {
              return ctx.json(null);
            }
          })
        : undefined,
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

function accountsOf(context: AuthContext): Accounts {
  return {
    async findByEmail(email) {
      const found = await context.internalAdapter.findUserByEmail(email);
      return found
        ? { id: found.user.id, emailVerified: found.user.emailVerified }
        : null;
    },
    async hasSignedIn(userId) {
      // Any session row, expired or not: only accounts from before US-45 have one.
      const sessions = await context.adapter.count({
        model: "session",
        where: [{ field: "userId", value: userId }],
      });
      return sessions > 0;
    },
    remove: (userId) => context.internalAdapter.deleteUser(userId),
  };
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

export function createDomainUserSuspensionChecker(
  database: Pool,
): (userId: string) => Promise<boolean> {
  return async (userId: string): Promise<boolean> => {
    const result = await database.query<{ is_suspended: boolean }>(
      "SELECT is_suspended FROM patas.users WHERE id = $1",
      [userId],
    );
    return result.rows[0]?.is_suspended === true;
  };
}

export const auth = createAuth({
  database: pool,
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  emailSender: new BackendEmailSender({
    backendUrl,
    secret: process.env.INTERNAL_EMAIL_SECRET ?? "",
  }),
  passwordResetRateLimit: passwordResetRateLimitFromEnv(),
  isUserSuspended: createDomainUserSuspensionChecker(pool),
  extraPlugins: [nextCookies()], // must stay the last plugin
});

// The usernames chosen at sign-up, for the pages that claim them (US-45).
export async function chosenUsernames(): Promise<ChosenUsernames> {
  const context = await auth.$context;
  return new ChosenUsernames(context.internalAdapter);
}
