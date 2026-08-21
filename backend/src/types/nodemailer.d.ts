declare module 'nodemailer' {
  export interface MailOptions {
    from?: string;
    to?: string;
    subject?: string;
    text?: string;
  }

  export interface Transporter {
    sendMail(mailOptions: MailOptions): Promise<unknown>;
  }

  const nodemailer: {
    createTransport(options: {
      service: string;
      auth: {
        user: string;
        pass: string;
      };
    }): Transporter;
  };

  export default nodemailer;
}
