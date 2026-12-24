import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import { createHash } from "node:crypto";

const json = (body: unknown, status = 200, origin = "*") =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    },
  });

const md5 = (value: string) => createHash("md5").update(value, "utf8").digest("hex").toUpperCase();

Deno.serve(async (req: Request) => {
  const siteUrl = Deno.env.get("SITE_URL") ?? "";
  const siteOrigin = siteUrl ? new URL(siteUrl).origin : "";
  const origin = req.headers.get("origin") ?? siteOrigin;

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": siteOrigin || "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
      },
    });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, siteOrigin || "*");
  if (!siteOrigin || origin !== siteOrigin) return json({ error: "Origin not allowed." }, 403, siteOrigin || "*");

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const merchantId = Deno.env.get("PAYHERE_MERCHANT_ID");
  const merchantSecret = Deno.env.get("PAYHERE_MERCHANT_SECRET");
  if (!supabaseUrl || !anonKey || !serviceKey || !merchantId || !merchantSecret) {
    return json({ error: "Payment gateway is not configured yet." }, 503, siteOrigin);
  }

  const authorization = req.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) {
    return json({ error: "Please sign in before purchasing." }, 401, siteOrigin);
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(authorization.slice(7));
    const user = authData.user;
    if (authError || !user) return json({ error: "Your sign-in session is invalid. Please sign in again." }, 401, siteOrigin);

    const input = await req.json();
    const purchaseKind = input.purchase_kind;
    if (!["product", "plan"].includes(purchaseKind)) {
      return json({ error: "Choose a valid product or pricing plan." }, 400, siteOrigin);
    }

    const firstName = String(input.first_name ?? "").trim().slice(0, 50);
    const lastName = String(input.last_name ?? "").trim().slice(0, 50);
    const phone = String(input.phone ?? "").trim().replace(/[\s()-]/g, "");
    const address = String(input.address ?? "").trim().slice(0, 100);
    const city = String(input.city ?? "").trim().slice(0, 50);
    const country = String(input.country ?? "Sri Lanka").trim().slice(0, 50);
    if (!firstName || !lastName || !/^\+?[0-9]{7,15}$/.test(phone) || !address || !city || !country || !user.email) {
      return json({ error: "Enter your first name, last name, valid phone number, address and city." }, 400, siteOrigin);
    }

    const service = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let amount = 0;
    let title = "";
    let currency = "LKR";
    let metadata: Record<string, unknown>;

    if (purchaseKind === "product") {
      const productId = String(input.product_id ?? "");
      const { data: product, error } = await service
        .from("products")
        .select("id,title,description,target_type,target_id,price,currency,status")
        .eq("id", productId)
        .maybeSingle();
      if (error || !product || product.status !== "active") {
        return json({ error: "This product is unavailable." }, 404, siteOrigin);
      }
      amount = Number(product.price);
      currency = product.currency;
      title = product.title;
      if (!(amount > 0) || currency !== "LKR" || !Number.isFinite(amount)) {
        return json({ error: "This product cannot currently be purchased online." }, 400, siteOrigin);
      }
      metadata = {
        purchase_kind: "product",
        product_id: product.id,
        item_title: product.title,
        target_type: product.target_type,
        target_id: product.target_id,
      };
    } else {
      const planId = String(input.plan_id ?? "");
      const { data: plan, error } = await service
        .from("pricing_plans")
        .select("id,name,description,plan_type,price,currency,duration_days,status")
        .eq("id", planId)
        .maybeSingle();
      if (error || !plan || plan.status !== "active") {
        return json({ error: "This pricing plan is unavailable." }, 404, siteOrigin);
      }
      amount = Number(plan.price);
      currency = plan.currency;
      title = plan.name;
      if (!(amount > 0) || currency !== "LKR" || !Number.isFinite(amount)) {
        return json({ error: "This plan cannot currently be purchased online." }, 400, siteOrigin);
      }
      const { data: links, error: linksError } = await service
        .from("plan_products")
        .select("product_id")
        .eq("plan_id", plan.id);
      if (linksError || !links?.length) {
        return json({ error: "This plan has no products assigned yet." }, 400, siteOrigin);
      }
      const productIds = links.map((item: { product_id: string }) => item.product_id);
      const { data: activeProducts, error: productsError } = await service
        .from("products")
        .select("id")
        .in("id", productIds)
        .eq("status", "active");
      if (productsError || !activeProducts || activeProducts.length !== productIds.length) {
        return json({ error: "One or more products in this plan are unavailable. Please contact Curiosity Lab." }, 400, siteOrigin);
      }
      metadata = {
        purchase_kind: "plan",
        plan_id: plan.id,
        plan_name: plan.name,
        plan_type: plan.plan_type,
        duration_days: plan.duration_days,
        product_ids: productIds,
      };
    }

    const amountText = amount.toFixed(2);
    const { data: payment, error: paymentError } = await service
      .from("payments")
      .insert({
        user_id: user.id,
        provider: "payhere",
        amount: amountText,
        currency,
        status: "pending",
        metadata,
      })
      .select("id")
      .single();
    if (paymentError || !payment) {
      return json({ error: "We could not create your payment. Please try again." }, 500, siteOrigin);
    }

    const orderId = payment.id;
    const hash = md5(merchantId + orderId + amountText + currency + md5(merchantSecret));
    const sandbox = (Deno.env.get("PAYHERE_SANDBOX") ?? "true").toLowerCase() !== "false";
    const checkoutUrl = sandbox
      ? "https://sandbox.payhere.lk/pay/checkout"
      : "https://www.payhere.lk/pay/checkout";

    return json({
      checkout_url: checkoutUrl,
      fields: {
        merchant_id: merchantId,
        return_url: siteOrigin + "/?payment=return&order_id=" + encodeURIComponent(orderId),
        cancel_url: siteOrigin + "/?payment=cancel&order_id=" + encodeURIComponent(orderId),
        notify_url: supabaseUrl.replace(/\/$/, "") + "/functions/v1/payhere-notify",
        first_name: firstName,
        last_name: lastName,
        email: user.email,
        phone,
        address,
        city,
        country,
        order_id: orderId,
        items: title.slice(0, 100),
        currency,
        amount: amountText,
        hash,
      },
    }, 200, siteOrigin);
  } catch (error) {
    console.error("PayHere checkout error:", error);
    return json({ error: "Unable to start checkout right now. Please try again." }, 500, siteOrigin);
  }
});
