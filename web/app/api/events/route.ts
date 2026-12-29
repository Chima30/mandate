import { NextResponse } from "next/server";
import { WebMandateService } from "@/lib/stellar";

export async function GET() {
  try {
    const svc = new WebMandateService();
    const events = await svc.fetchOnChainEvents();
    return NextResponse.json({ events });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err), events: [] },
      { status: 500 }
    );
  }
}
