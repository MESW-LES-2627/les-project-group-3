export type EmailMessage = {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
};

/**
 * Port (Strategy) for outbound email delivery from the Next.js server.
 */
export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Test double that records outbound emails in memory without an HTTP or SMTP server.
 */
export class InMemoryEmailSender implements EmailSender {
  private readonly messages: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.messages.push(message);
  }

  get sent(): readonly EmailMessage[] {
    return this.messages;
  }

  clear(): void {
    this.messages.length = 0;
  }
}

export type BackendEmailSenderOptions = {
  readonly backendUrl: string;
  readonly secret: string;
  readonly fetchImpl?: typeof fetch;
};

/**
 * Routes outbound auth emails through the single backend email service
 * (`POST /internal/emails`), keeping SMTP and provider configuration in
 * `patas-backend` (ADR 0027, ADR 0028).
 */
export class BackendEmailSender implements EmailSender {
  private readonly endpoint: string;
  private readonly secret: string;
  private readonly fetchImpl: typeof fetch;

  constructor({
    backendUrl,
    secret,
    fetchImpl = fetch,
  }: BackendEmailSenderOptions) {
    this.endpoint = `${backendUrl.replace(/\/+$/, "")}/internal/emails`;
    this.secret = secret.trim();
    this.fetchImpl = fetchImpl;
  }

  async send(message: EmailMessage): Promise<void> {
    if (!this.secret) {
      throw new Error("INTERNAL_EMAIL_SECRET is not configured");
    }

    const response = await this.fetchImpl(this.endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-internal-email-secret": this.secret,
      },
      body: JSON.stringify(message),
    });

    if (!response.ok) {
      throw new Error(
        `Backend email delivery failed with status ${response.status}`,
      );
    }
  }
}

/**
 * Awaits email delivery (required on serverless hosts such as Vercel) while
 * catching and logging transport errors so auth endpoints never leak account
 * existence or fail with 500 on mail outages.
 */
export async function deliverEmail(
  sender: EmailSender,
  message: EmailMessage,
  onError: (error: unknown) => void = (error) => {
    console.error("Failed to send email", error);
  },
): Promise<void> {
  try {
    await sender.send(message);
  } catch (error) {
    onError(error);
  }
}
