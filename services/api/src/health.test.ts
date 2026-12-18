import { expect, test } from "vitest";
import { handler } from "./health";

test("health returns 200 with ok and the Lambda region", async () => {
  process.env.AWS_REGION = "ap-south-1";
  const res = await handler();
  if (typeof res === "string") throw new Error("expected a structured response");
  expect(res.statusCode).toBe(200);
  const body = JSON.parse(res.body!);
  expect(body).toMatchObject({ ok: true, service: "lantern-api", region: "ap-south-1" });
  expect(Number.isNaN(Date.parse(body.time))).toBe(false);
});
