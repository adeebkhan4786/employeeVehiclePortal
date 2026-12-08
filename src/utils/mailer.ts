import nodemailer from 'nodemailer';
import { config } from '../config';
import { logger } from './logger';

interface MailOptions {
  to: string | string[];
  subject: string;
  html: string;
}

/**
 * Creates a reusable nodemailer transporter using SMTP configuration from environment.
 */
const transporter = nodemailer.createTransport({
  host: config.mail.host,
  port: config.mail.port,
  secure: config.mail.port === 465,
  auth: {
    user: config.mail.user,
    pass: config.mail.pass,
  },
});

/**
 * Sends an email using the configured SMTP transporter.
 */
export async function sendMail(options: MailOptions): Promise<void> {
  const recipient = Array.isArray(options.to) ? options.to.join(', ') : options.to;
  try {
    await transporter.sendMail({
      from: config.mail.from,
      to: options.to,
      subject: options.subject,
      html: options.html,
    });
    logger.info(`Email sent successfully to: ${recipient}`);
  } catch (error: any) {
    logger.error(`Failed to send email to ${recipient}`, { error: error.message });
    throw new Error(`Email delivery failed: ${error.message}`);
  }
}
