import { emailOTP } from "better-auth/plugins";

export function emailCodeSignIn(sendCode: (email: string, otp: string) => Promise<void>) {
  return emailOTP({
    disableSignUp: true,
    otpLength: 6,
    expiresIn: 300,
    allowedAttempts: 5,
    storeOTP: "hashed",
    rateLimit: { window: 60, max: 3 },
    async sendVerificationOTP({ email, otp, type }) {
      if (type !== "sign-in") throw new Error("Only email OTP sign-in is enabled");
      await sendCode(email, otp);
    },
  });
}
