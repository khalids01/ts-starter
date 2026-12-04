import { expect, test } from "bun:test";
import { analyticsUrl } from "./posthog-config";

test("analytics URLs omit OTP, order lookup tokens, fragments and invalid URLs", () => {
  expect(analyticsUrl("https://shop.example/auth/callback?token=secret#otp=123456"))
    .toBe("https://shop.example/auth/callback");
  expect(analyticsUrl("https://shop.example/orders?email=private&token=secret"))
    .toBe("https://shop.example/orders");
  expect(analyticsUrl("not a URL")).toBe("");
});
