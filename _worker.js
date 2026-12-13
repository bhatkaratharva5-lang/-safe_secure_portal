export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Content-Type": "application/json"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const ADMIN_PASS = env.ADMIN_PASSWORD || "PrimeX@2026";

    if (path === "/api/login" && request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (body.password === ADMIN_PASS) {
        return new Response(JSON.stringify({ ok: true, token: ADMIN_PASS }), { headers: corsHeaders });
      }
      return new Response(JSON.stringify({ ok: false, error: "Invalid Admin Password" }), { status: 401, headers: corsHeaders });
    }

    if (path === "/api/shorten" && request.method === "POST") {
      const auth = request.headers.get("Authorization");
      if (auth !== `Bearer ${ADMIN_PASS}`) {
        return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), { status: 401, headers: corsHeaders });
      }

      const body = await request.json().catch(() => ({}));
      const targetUrl = (body.url || "").trim();
      const title = (body.title || "Untitled App / Link").trim();
      let slug = (body.alias || "").trim().replace(/[^a-zA-Z0-9_-]/g, "");

      if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
        return new Response(JSON.stringify({ ok: false, error: "Please enter a valid http/https URL" }), { status: 400, headers: corsHeaders });
      }

      if (!slug) {
        slug = Math.random().toString(36).substring(2, 8);
      }

      const existing = await env.LINKS_KV.get(`link:${slug}`);
      if (existing) {
        return new Response(JSON.stringify({ ok: false, error: "Alias already exists! Choose another." }), { status: 409, headers: corsHeaders });
      }

      const record = {
        id: slug,
        title,
        url: targetUrl,
        clicks: 0,
        createdAt: new Date().toISOString()
      };

      await env.LINKS_KV.put(`link:${slug}`, JSON.stringify(record));
      return new Response(JSON.stringify({ ok: true, link: record }), { headers: corsHeaders });
    }

    if (path === "/api/links" && request.method === "GET") {
      const auth = request.headers.get("Authorization");
      if (auth !== `Bearer ${ADMIN_PASS}`) {
        return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), { status: 401, headers: corsHeaders });
      }

      const list = await env.LINKS_KV.list({ prefix: "link:" });
      const items = [];
      for (const key of list.keys) {
        const val = await env.LINKS_KV.get(key.name);
        if (val) items.push(JSON.parse(val));
      }
      items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      return new Response(JSON.stringify({ ok: true, links: items }), { headers: corsHeaders });
    }

    if (path === "/api/delete" && request.method === "POST") {
      const auth = request.headers.get("Authorization");
      if (auth !== `Bearer ${ADMIN_PASS}`) {
        return new Response(JSON.stringify({ ok: false, error: "Unauthorized" }), { status: 401, headers: corsHeaders });
      }

      const body = await request.json().catch(() => ({}));
      if (body.id) {
        await env.LINKS_KV.delete(`link:${body.id}`);
      }
      return new Response(JSON.stringify({ ok: true }), { headers: corsHeaders });
    }

    if (path === "/api/resolve" && request.method === "GET") {
      const id = url.searchParams.get("id");
      const countClick = url.searchParams.get("count") === "1";

      if (!id) {
        return new Response(JSON.stringify({ ok: false, error: "Missing ID" }), { status: 400, headers: corsHeaders });
      }

      const raw = await env.LINKS_KV.get(`link:${id}`);
      if (!raw) {
        return new Response(JSON.stringify({ ok: false, error: "Link not found or expired" }), { status: 404, headers: corsHeaders });
      }

      const record = JSON.parse(raw);
      if (countClick) {
        record.clicks = (record.clicks || 0) + 1;
        await env.LINKS_KV.put(`link:${id}`, JSON.stringify(record));
      }

      return new Response(JSON.stringify({ ok: true, url: record.url, title: record.title }), { headers: corsHeaders });
    }

    return env.ASSETS.fetch(request);
  }
};
