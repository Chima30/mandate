import { NextResponse } from "next/server";
import {
  WebMandateService,
  getReadOnlyStatus,
  isPayoutServiceConfigured,
  sanitizePublicError,
} from "@/lib/stellar";

export async function GET() {
  try {
    if (!isPayoutServiceConfigured()) {
      const readOnly = await getReadOnlyStatus();
      return NextResponse.json(readOnly);
    }
    const svc = new WebMandateService();
    const status = await svc.getStatus();
    return NextResponse.json({
      ...status,
      payoutServiceAvailable: true,
      serviceMessage: null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: sanitizePublicError(err),
        payoutServiceAvailable: false,
      },
      { status: 503 }
    );
  }
}
