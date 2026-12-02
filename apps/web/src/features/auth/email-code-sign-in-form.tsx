import { useEffect, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { useLastAuthMethod } from "./auth-methods";
import { safeReturnPath } from "./safe-return-path";

export function EmailCodeSignInForm({ returnTo }: { returnTo?: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const { rememberAuthMethod } = useLastAuthMethod();

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const sendCode = async () => {
    const parsed = z.email("Enter a valid email address").safeParse(email.trim().toLowerCase());
    if (!parsed.success) return toast.error(parsed.error.issues[0]?.message);
    setPending(true);
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({ email: parsed.data, type: "sign-in" });
      if (error) return toast.error(error.message || "Could not send a sign-in code");
      setEmail(parsed.data);
      setCode("");
      setSent(true);
      setResendIn(60);
      toast.success("If this email has an account, a sign-in code is on its way.");
    } catch {
      toast.error("Could not send a sign-in code. Please try again.");
    } finally { setPending(false); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!sent) return sendCode();
    if (!/^\d{6}$/.test(code)) return toast.error("Enter the six-digit code from your email");
    setPending(true);
    try {
      const { data, error } = await authClient.signIn.emailOtp({ email, otp: code });
      if (error) return toast.error(error.message || "The code is invalid or has expired");
      rememberAuthMethod("email-otp");
      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return;
      window.location.assign(safeReturnPath(returnTo));
    } catch {
      toast.error("Could not sign in. Please try again.");
    } finally { setPending(false); }
  };

  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Sign in with an email code</h2>
        <p className="text-sm text-muted-foreground">Use a one-time code instead of a password. Your account must already exist.</p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="otp-email">Email</Label>
          <Input id="otp-email" type="email" autoComplete="email" placeholder="you@example.com" required value={email} readOnly={sent} disabled={pending} onChange={(event) => setEmail(event.target.value)} />
        </div>
        {sent ? <div className="space-y-2">
          <Label htmlFor="sign-in-code">Sign-in code</Label>
          <Input id="sign-in-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} disabled={pending} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} />
          <p role="status" className="text-xs text-muted-foreground">Check your inbox. The code expires in five minutes.</p>
        </div> : null}
        <Button type="submit" className="w-full" disabled={pending}>{pending ? (sent ? "Signing in..." : "Sending...") : (sent ? "Verify code and sign in" : "Email me a sign-in code")}</Button>
        {sent ? <div className="flex items-center justify-between gap-3">
          <Button type="button" variant="ghost" disabled={pending || resendIn > 0} onClick={() => void sendCode()}>{resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}</Button>
          <Button type="button" variant="ghost" disabled={pending} onClick={() => { setSent(false); setCode(""); }}>Use another email</Button>
        </div> : null}
      </form>
    </section>
  );
}
