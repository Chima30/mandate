import { NextResponse } from "next/server";
import {
  WebMandateService,
  isPayoutServiceConfigured,
  sanitizePublicError,
} from "@/lib/stellar";

export async function GET() {
  try {
    if (!isPayoutServiceConfigured()) {
      return NextResponse.json({ events: [], payoutServiceAvailable: false });
    }
    const svc = new WebMandateService();
    const events = await svc.fetchOnChainEvents();
    return NextResponse.json({ events, payoutServiceAvailable: true });
  } catch (err) {
    return NextResponse.json(
      { events: [], error: sanitizePublicError(err) },
      { status: 200 }
    );
  }
}
