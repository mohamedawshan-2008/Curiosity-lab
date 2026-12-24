import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import { createHash, timingSafeEqual } from "node:crypto";

const md5 = (value: string) => createHash("md5").update(value, "utf8").digest("hex").toUpperCase();
const textResponse = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return textResponse("Method not allowed", 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const merchantId = Deno.env.get("PAYHERE_MERCHANT_ID");
  const merchantSecret = Deno.env.get("PAYHERE_MERCHANT_SECRET");
  if (!supabaseUrl || !serviceKey || !merchantId || !merchantSecret) {
    console.error("PayHere notification endpoint is missing required configuration.");
    return textResponse("Payment notification endpoint is not configured", 503);
  }

  try {
    const rawBody = await req.text();
    const params = new URLSearchParams(rawBody);
    const received = {
      merchant_id: params.get("merchant_id") ?? "",
      order_id: params.get("order_id") ?? "",
      payment_id: params.get("payment_id") ?? "",
      payhere_amount: params.get("payhere_amount") ?? "",
      payhere_currency: params.get("payhere_currency") ?? "",
      status_code: params.get("status_code") ?? "",
      md5sig: (params.get("md5sig") ?? "").toUpperCase(),
      method: params.get("method") ?? "",
      status_message: params.get("status_message") ?? "",
    };

    if (received.merchant_id !== merchantId) return textResponse("Invalid merchant", 400);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(received.order_id)) {
      return textResponse("Invalid order", 400);
    }
    if (!/^-?\d+(\.\d{1,2})?$/.test(received.payhere_amount) ||
        !/^[A-Z]{3}$/.test(received.payhere_currency) ||
        !["2", "0", "-1", "-2", "-3"].includes(received.status_code) ||
        !/^[A-F0-9]{32}$/.test(received.md5sig)) {
      return textResponse("Invalid notification fields", 400);
    }

    const expected = md5(
      received.merchant_id +
      received.order_id +
      received.payhere_amount +
      received.payhere_currency +
      received.status_code +
      md5(merchantSecret),
    );
    const expectedBytes = new TextEncoder().encode(expected);
    const receivedBytes = new TextEncoder().encode(received.md5sig);
    if (expectedBytes.length !== receivedBytes.length || !timingSafeEqual(expectedBytes, receivedBytes)) {
      return textResponse("Invalid signature", 400);
    }

    const service = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const amount = Number(received.payhere_amount);
    if (!Number.isFinite(amount)) return textResponse("Invalid amount", 400);

    const { data, error } = await service.rpc("curiosity_lab_finalize_payhere_payment", {
      p_payment_id: received.order_id,
      p_provider_payment_id: received.payment_id,
      p_status_code: Number(received.status_code),
      p_amount: amount,
      p_currency: received.payhere_currency,
      p_notification: {
        status_code: received.status_code,
        status_message: received.status_message.slice(0, 300),
        method: received.method.slice(0, 40),
        payhere_amount: received.payhere_amount,
        payhere_currency: received.payhere_currency,
      },
    });
    if (error) {
      console.error("Payment finalization rejected:", error.message);
      return textResponse("Payment notification could not be processed", 400);
    }
    console.log("PayHere notification processed:", received.order_id, data);
    return textResponse("OK");
  } catch (error) {
    console.error("PayHere notification error:", error);
    return textResponse("Notification processing failed", 500);
  }
});
