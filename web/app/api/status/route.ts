import { NextResponse } from "next/server";
import { WebMandateService } from "@/lib/stellar";

export async function GET() {
  try {
    const svc = new WebMandateService();
    const status = await svc.getStatus();
    return NextResponse.json(status);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : String(err) },
      { status: 500 }
    );
  }
}
