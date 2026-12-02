import { afterAll, afterEach, describe, expect, it, mock } from "bun:test";
// Declare the small DOM-test surface locally; jsdom is already a dev dependency.
const { JSDOM } = require("jsdom") as {
  JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis };
};

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:3001" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });
const send = mock(async (_body: { email: string; type: string }) => ({ data: { success: true }, error: null }));
const verify = mock(async (_body: { email: string; otp: string }) => ({ data: null, error: { message: "Invalid code" } }));
mock.module("@/lib/auth-client", () => ({ authClient: { emailOtp: { sendVerificationOtp: send }, signIn: { emailOtp: verify } } }));
const { render, fireEvent, waitFor, cleanup } = await import("@testing-library/react");
const { EmailCodeSignInForm } = await import("./email-code-sign-in-form");
afterEach(() => { cleanup(); send.mockClear(); verify.mockClear(); });
afterAll(() => dom.window.close());

async function requestCode() {
  const view = render(<EmailCodeSignInForm returnTo="/account" />);
  fireEvent.change(view.getByLabelText("Email"), { target: { value: "Owner@Example.test" } });
  fireEvent.click(view.getByRole("button", { name: "Email me a sign-in code" }));
  await waitFor(() => expect(view.getByLabelText("Sign-in code")).toBeDefined());
  return view;
}

describe("email code sign-in form with mocked auth requests", () => {
  it("normalizes email and shows the code form and resend cooldown", async () => {
    const view = await requestCode();
    expect(send).toHaveBeenCalledWith({ email: "owner@example.test", type: "sign-in" });
    expect((view.getByLabelText("Email") as HTMLInputElement).readOnly).toBe(true);
    expect((view.getByRole("button", { name: /Resend in/ }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("submits the code against the same email and permits retry after a rejected code", async () => {
    const view = await requestCode();
    fireEvent.change(view.getByLabelText("Sign-in code"), { target: { value: "123456" } });
    fireEvent.click(view.getByRole("button", { name: "Verify code and sign in" }));
    await waitFor(() => expect(verify).toHaveBeenCalledWith({ email: "owner@example.test", otp: "123456" }));
    await waitFor(() => expect((view.getByRole("button", { name: "Verify code and sign in" }) as HTMLButtonElement).disabled).toBe(false));
    expect(view.getByLabelText("Sign-in code")).toBeDefined();
  });
  it("clears the code and unlocks the email when changing accounts", async () => {
    const view = await requestCode();
    fireEvent.change(view.getByLabelText("Sign-in code"), { target: { value: "123456" } });
    fireEvent.click(view.getByRole("button", { name: "Use another email" }));
    expect(view.queryByLabelText("Sign-in code")).toBeNull();
    expect((view.getByLabelText("Email") as HTMLInputElement).readOnly).toBe(false);
    expect(verify).not.toHaveBeenCalled();
  });
});
