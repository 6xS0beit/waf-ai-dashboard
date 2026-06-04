import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";

const ANALYSIS_DIR = path.join(process.cwd(), "Analyzed Requests");

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { logEntry, analysis } = body;

    console.log("[API] Saving analysis - received request");
    console.log("[API] LogEntry:", logEntry ? "present" : "missing");
    console.log("[API] Analysis:", analysis ? "present" : "missing");

    if (!logEntry || !analysis) {
      console.log("[API] Missing required data, returning 400");
      return NextResponse.json(
        { error: "Missing logEntry or analysis in request body" },
        { status: 400 }
      );
    }

    // Create directory if it doesn't exist
    await fs.mkdir(ANALYSIS_DIR, { recursive: true });

    // Create filename: uniqueID_YYYY-MM-DD_HH-MM-SS.json
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0]; // YYYY-MM-DD
    const timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '-'); // HH-MM-SS
    const uniqueId = analysis.id.substring(0, 8);
    const filename = `${uniqueId}_${dateStr}_${timeStr}.json`;
    const filePath = path.join(ANALYSIS_DIR, filename);

    // Combine log entry and analysis result
    const record = {
      savedAt: new Date().toISOString(),
      logEntry,
      analysis,
    };

    await fs.writeFile(filePath, JSON.stringify(record, null, 2), "utf-8");

    console.log(`[API] Successfully saved analysis to: ${filename}`);
    console.log(`[API] Full path: ${filePath}`);

    return NextResponse.json({
      success: true,
      path: path.relative(process.cwd(), filePath),
      filename,
    });
  } catch (error) {
    console.error("[v0] [API] Failed to save analysis:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to save analyzed request",
      },
      { status: 500 }
    );
  }
}
