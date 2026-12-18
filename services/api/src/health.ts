import type { APIGatewayProxyResultV2 } from "aws-lambda";

// Public, no auth: it only proves web → API Gateway → Lambda wiring works.
export async function handler(): Promise<APIGatewayProxyResultV2> {
  const region = process.env.AWS_REGION ?? "unknown";
  console.log(JSON.stringify({ msg: "health check", region }));
  return {
    statusCode: 200,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ok: true, service: "lantern-api", region, time: new Date().toISOString() }),
  };
}
