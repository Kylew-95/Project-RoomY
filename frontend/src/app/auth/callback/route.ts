import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next") ?? "/dashboard";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";
  const isPopup = searchParams.get("popup") === "1";

  const forwardedHost = request.headers.get("x-forwarded-host");
  const isLocal = process.env.NODE_ENV === "development";
  const baseUrl =
    !isLocal && forwardedHost ? `https://${forwardedHost}` : origin;

  const popupHtml = (payload: { type: string; next?: string; error?: string }, fallbackUrl: string) =>
    new NextResponse(
      `<!doctype html><html><head><meta charset="utf-8"><title>Signing in…</title></head><body style="background:#050505;color:#fff;font-family:system-ui;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><p style="font-size:13px;opacity:.75">Completing sign-in…</p><script>(function(){var p=${JSON.stringify(payload)};try{p.ts=Date.now();localStorage.setItem("roomy_oauth_event",JSON.stringify(p));}catch(e){}try{if(typeof BroadcastChannel!=="undefined"){var bc=new BroadcastChannel("roomy_oauth");bc.postMessage(p);bc.close();}}catch(e){}try{if(window.opener&&!window.opener.closed){window.opener.postMessage(p,window.location.origin);}}catch(e){}try{window.close();}catch(e){}setTimeout(function(){window.location.replace(${JSON.stringify(fallbackUrl)});},250);})();</script></body></html>`,
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );

  if (code) {
    const cookieStore = await cookies();
    const supabase = createClient(cookieStore);
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (isPopup) {
        return popupHtml({ type: "ROOMY_OAUTH_DONE", next }, `${baseUrl}${next}`);
      }
      return NextResponse.redirect(`${baseUrl}${next}`);
    }
    if (isPopup) {
      return popupHtml(
        { type: "ROOMY_OAUTH_ERROR", error: error.message },
        `${baseUrl}/auth/login?error=${encodeURIComponent(error.message)}`
      );
    }
    return NextResponse.redirect(
      `${baseUrl}/auth/login?error=${encodeURIComponent(error.message)}`
    );
  }

  if (isPopup) {
    return popupHtml(
      { type: "ROOMY_OAUTH_ERROR", error: "Missing authentication code." },
      `${baseUrl}/auth/login?error=${encodeURIComponent("Missing authentication code.")}`
    );
  }
  return NextResponse.redirect(
    `${baseUrl}/auth/login?error=${encodeURIComponent("Missing authentication code.")}`
  );
}
