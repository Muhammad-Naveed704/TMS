import "server-only";
import { sendMail } from "./mailer";

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/**
 * Welcome email to a new company admin: greeting, sign-in link and the first password (they must change it).
 * Never throws: the company is already created, so a mail problem is reported back instead.
 */
export async function sendWelcomeMail(input: { to: string; name: string; company: string; loginUrl: string; password: string }) {
  const { to, name, company, loginUrl, password } = input;
  const text = [
    `Assalam-o-Alaikum ${name},`,
    "",
    `Welcome to FleetPulse! Your company workspace "${company}" is ready and you are its Company Admin.`,
    "",
    `Sign in: ${loginUrl}`,
    `Email: ${to}`,
    `Password: ${password}`,
    "",
    "For your safety you will be asked to set your own password the first time you sign in.",
    "After that you can add your team in Settings → Users & roles.",
    "",
    "Regards,",
    "FleetPulse team",
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f2f6f4;font-family:Segoe UI,Arial,sans-serif;color:#153d34">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #d8e5e0;border-radius:16px">
      <tr><td style="padding:24px 28px;border-bottom:1px solid #e8f0ed"><b style="font-size:18px;color:#0f5448">FleetPulse</b></td></tr>
      <tr><td style="padding:28px">
        <p style="margin:0 0 12px;font-size:16px">Assalam-o-Alaikum ${escape(name)},</p>
        <p style="margin:0 0 20px;line-height:1.6">Welcome to FleetPulse! Your company workspace <b>${escape(company)}</b> is ready and you are its <b>Company Admin</b>.</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:#f6faf8;border:1px solid #e3ece8;border-radius:12px;font-size:14px">
          <tr><td style="padding:12px 16px;color:#789088;width:90px">Email</td><td style="padding:12px 16px;font-weight:600">${escape(to)}</td></tr>
          <tr><td style="padding:0 16px 12px;color:#789088">Password</td><td style="padding:0 16px 12px;font-weight:600;font-family:Consolas,monospace">${escape(password)}</td></tr>
        </table>
        <p style="margin:24px 0"><a href="${escape(loginUrl)}" style="display:inline-block;background:#0f5448;color:#fff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">Sign in to FleetPulse</a></p>
        <p style="margin:0 0 8px;line-height:1.6;color:#36574e">For your safety you will be asked to set your own password the first time you sign in. After that you can add your team in <b>Settings → Users &amp; roles</b>.</p>
        <p style="margin:20px 0 0;color:#789088">Regards,<br>FleetPulse team</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`;
  try {
    const result = await sendMail({ to, subject: `Welcome to FleetPulse — ${company} is ready`, html, text });
    return { sent: result.delivered, dev: result.dev, error: null as string | null };
  } catch (error) {
    return { sent: false, dev: false, error: error instanceof Error ? error.message : "Email could not be sent" };
  }
}
