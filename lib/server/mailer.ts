import "server-only";

type Mail = { to: string; subject: string; html: string; text: string };

/**
 * Sends email through Resend (https://resend.com) when RESEND_API_KEY is set.
 * Without a key (local development) the message is printed to the server console instead.
 */
export async function sendMail(mail: Mail) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM ?? "FleetPulse <onboarding@resend.dev>";
  if (!key) {
    if (process.env.NODE_ENV === "production") throw new Error("Email is not configured (RESEND_API_KEY missing)");
    console.info(`\n[mail:dev] To: ${mail.to}\nSubject: ${mail.subject}\n${mail.text}\n`);
    return { delivered: false, dev: true };
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  if (!response.ok) throw new Error(`Email provider error ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return { delivered: true, dev: false };
}

/** Public base URL used in emailed links. */
export function appUrl(request: Request) {
  return (process.env.APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
}
